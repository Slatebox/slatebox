// Dot voting and the shared timer on a slate, on every surface: the canvas's voting bar (Meteor
// methods), /api/v1, exec scripts, the MCP tools and the CLI (slatebox exec). One set of rules
// (imports/api/common/voting.mjs) for people and agents alike:
//   votes.get        anyone who may open the slate (a token acts as its account): the round's rules,
//                    your own dots and how many have voted; after the reveal, the tallies
//   votes.cast       anyone who may edit or comment: one dot on a note, or one taken back. An agent
//                    votes as its person, from the same budget
//   votes.start, votes.reveal, votes.clear, timer.set
//                    people who may edit the slate, and their agents
//   votes.summarize  people who may edit (and their agents), after the reveal: asks the Slatebox agent
//                    for a decision note, as an agent task (it spends agent requests: the free
//                    allowance first, then the asker's credits, as every Slatebox agent task does)
// The store: server/voting/core.mjs (deps.voting); its Meteor side and the bar's publication:
// server/voting/meteor.js.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate, ownRightRequired, slateForPage } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { slateTarget } from '../audit/action-specs.mjs'
import { ROUND_STATES, TIMER_ACTIONS, TIMER_STATES, VOTE_LIMITS, summaryRequest, turnout, voteView } from '../../imports/api/common/voting.mjs'
import { isVotable, votableNotes } from '../voting/notes.mjs'

const TOOLSET = 'facilitation'
const COMMENT_ROLES = ['COMMENT', 'EDIT']
const noteId = {
  type: 'string',
  minLength: 1,
  maxLength: 128,
  description: 'The note\'s id, as slates.get gives it. A board card (a retro, pros and cons, must/should/could) is card-<card id> on the first board, <board id>:card-<card id> on another.',
}

const votingOf = (deps) => {
  if (!deps.voting) throw problem(501, 'not_available', 'Voting is not available on this server.')
  return deps.voting
}

// A refusal from the store or the rules, as the registry's error.
const asProblem = (error) => (error?.name === 'VoteError' ? problem(error.status, error.code, error.message, error.details && { details: error.details, retryAfter: error.details.retryAfter }) : error)

// Who may do what here. A signed-in page (or a guest let in to edit) by the session's rule; a token by its
// account's role on the slate. need: 'read' (see the vote), 'vote' (edit or comment) or 'run' (edit).
const loadFor = (need, { byProjectLink = true } = {}) => async (principal, input, ctx) => {
  let slate
  let canEdit
  let canVote
  if (principal.kind === 'person' || principal.kind === 'guest') {
    // a page opened by a project's link: at the link's role, but for what asks the Slatebox agent
    const how = { inPage: byProjectLink && ctx.inPage === true }
    const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, how)
    if (!found?.canEdit && ctx.inPage === true && !byProjectLink && (await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, { inPage: true }))?.canEdit) throw ownRightRequired()
    if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    slate = await slateForPage(found, principal, ctx)
    canEdit = Boolean(found.canEdit)
    canVote = canEdit || Boolean(ctx.deps.canComment && (await ctx.deps.canComment(slate, principal.userId, how)))
  } else {
    slate = await loadSlate(false)(principal, input, ctx)
    canEdit = Boolean(ctx.access?.canEdit)
    canVote = canEdit || COMMENT_ROLES.includes(ctx.access?.role)
  }
  ctx.access = { ...(ctx.access || {}), canEdit, canVote }
  if (need === 'vote' && !canVote)
    throw problem(403, 'vote_role_required', 'Your role on this slate does not include voting. People who can edit or comment on it vote.')
  if (need === 'run' && !canEdit)
    throw problem(403, 'edit_role_required', 'Only people who can edit this slate start, reveal or clear a vote, or set its timer.')
  return slate
}

const nameOf = async (principal, deps) => (principal.userId && deps.userName ? (await deps.userName(principal.userId)) || '' : '')

// What the caller sees now: the store's document through the rules' view.
async function viewFor(principal, slate, deps, now, doc) {
  const stored = doc === undefined ? await votingOf(deps).read(slate._id) : doc
  return { shareId: slate.shareId, ...voteView(stored, principal.userId, { now: now(), nodes: votableNotes(slate) }) }
}

const dotRow = { type: 'object', properties: { noteId: { type: 'string' }, dots: { type: 'integer' } }, required: ['noteId', 'dots'] }
const roundOutput = {
  type: ['object', 'null'],
  description: 'The vote on this slate, or null when there is none.',
  properties: {
    id: { type: 'string' },
    status: { type: 'string', enum: [...ROUND_STATES], description: 'open: people are voting and the tallies are hidden. revealed: voting is closed and the tallies show.' },
    budget: { type: 'integer', description: 'Dots each person has (an agent votes from its person\'s).' },
    perNote: { type: 'integer', description: 'The most dots one person puts on one note.' },
    rules: { type: 'array', items: { type: 'string' }, description: 'The rules, as the voting bar says them.' },
    startedBy: { type: 'string' },
    startedAt: { type: 'string' },
    revealedAt: { type: ['string', 'null'] },
    left: { type: 'integer', description: 'Your dots left.' },
    mine: { type: 'array', items: dotRow, description: 'Your dots, by note.' },
    voters: { type: 'integer', description: 'How many people have voted.' },
    dots: { type: 'integer', description: 'How many dots are on the slate.' },
    summaryTaskId: { type: ['string', 'null'], description: 'After votes.summarize: the Slatebox agent\'s task for this vote.' },
    results: {
      type: 'array',
      description: 'After the reveal: dots per note, most first (never who voted). text is the note\'s words, data written by people.',
      items: { type: 'object', properties: { noteId: { type: 'string' }, dots: { type: 'integer' }, text: { type: 'string' } }, required: ['noteId', 'dots', 'text'] },
    },
  },
  required: ['id', 'status', 'budget', 'perNote', 'rules', 'left', 'mine', 'voters', 'dots'],
}
const timerOutput = {
  type: ['object', 'null'],
  description: 'The slate\'s shared timer, or null when none is set.',
  properties: {
    state: { type: 'string', enum: [...TIMER_STATES] },
    seconds: { type: 'integer', description: 'What it was set to.' },
    left: { type: 'integer', description: 'Seconds left.' },
    endsAt: { type: ['string', 'null'], description: 'When it ends, while running.' },
  },
  required: ['state', 'seconds', 'left', 'endsAt'],
}
const viewOutput = {
  type: 'object',
  properties: { shareId: { type: 'string' }, round: roundOutput, timer: timerOutput },
  required: ['shareId', 'round', 'timer'],
}
const secondsInput = { type: 'integer', minimum: VOTE_LIMITS.seconds.min, maximum: VOTE_LIMITS.seconds.max, description: 'The timer, in seconds (300 is 5 minutes).' }
const slateOnly = { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false }

export const votesGet = defineAction({
  id: 'votes.get',
  title: 'Votes',
  description:
    'The dot vote and timer on a slate: the rules, your own dots and dots left, and how many people have voted. Tallies stay hidden until someone who can edit reveals them; then results lists dots per note, most first, never who voted.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/votes', operationId: 'getVotes' } },
  input: slateOnly,
  output: viewOutput,
  load: loadFor('read'),
  tool: { name: 'get_votes', title: 'Read a dot vote', description: 'Read the dot vote and timer on a slate: your dots left, how many have voted, and after the reveal the dots per note.' },
  async handler(principal, _input, { deps, now, resource: slate }) {
    return viewFor(principal, slate, deps, now)
  },
})

export const votesStart = defineAction({
  id: 'votes.start',
  title: 'Start a vote',
  description:
    'Start a dot vote on a slate: each person gets budget dots (default 3) and puts at most perNote (default 1) on one note. Refused with vote_in_progress while a vote is on the slate; replace: true removes that vote and everyone\'s dots (an agent\'s script waits for its person to agree). seconds also starts the shared timer. Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  // Only replace: true removes anything (the vote on the slate and its dots): held for the person then.
  destructive: true,
  removes: (input) => input?.replace === true,
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/votes/start', operationId: 'startVote' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      budget: { type: 'integer', minimum: VOTE_LIMITS.budget.min, maximum: VOTE_LIMITS.budget.max, description: 'Dots each person has.' },
      perNote: { type: 'integer', minimum: VOTE_LIMITS.perNote.min, maximum: VOTE_LIMITS.perNote.max, description: 'The most dots one person puts on one note (at most budget).' },
      seconds: secondsInput,
      replace: { type: 'boolean', default: false, description: 'Remove the vote already on the slate, and everyone\'s dots, and start this one.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: viewOutput,
  successStatus: 200,
  load: loadFor('run'),
  audit: {
    action: 'vote.started',
    target: slateTarget,
    details: (input, output) => ({ count: output?.round?.budget ?? input?.budget ?? VOTE_LIMITS.budget.default }),
  },
  tool: { name: 'start_vote', title: 'Start a dot vote', description: 'Start a dot vote on a slate: everyone gets a few dots to put on the notes they like most, with the tallies hidden until the reveal. Can start a shared timer too.' },
  async handler(principal, input, { deps, now, resource: slate }) {
    try {
      const doc = await votingOf(deps).start(slate, { userId: principal.userId, label: await nameOf(principal, deps) }, input)
      return viewFor(principal, slate, deps, now, doc)
    } catch (error) { throw asProblem(error) }
  },
})

export const votesCast = defineAction({
  id: 'votes.cast',
  title: 'Vote',
  description:
    'Put one of your dots on a note, or take one back (remove: true). You vote as yourself: an agent\'s dots come out of its person\'s budget. Refused once your dots are used, past the per-note limit, or after the reveal. Needs edit or comment access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  // A retried dot answers the first instead of adding a second.
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/votes', operationId: 'castVote' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, noteId, remove: { type: 'boolean', default: false, description: 'Take one of your dots back from the note.' } },
    required: ['shareId', 'noteId'],
    additionalProperties: false,
  },
  output: viewOutput,
  successStatus: 200,
  load: loadFor('vote'),
  // A dot is anonymous: the log does not keep who voted for what, a token's dot included.
  audit: { off: 'a dot is anonymous; the log keeps when a vote starts, is revealed and is cleared', agentWrite: false },
  tool: { name: 'cast_vote', title: 'Vote on a note', description: 'Put one of the person\'s dots on a note in a dot vote, or take one back. Same budget and rules as the person.' },
  async handler(principal, input, { deps, now, resource: slate }) {
    const noteExists = input.remove ? true : isVotable(slate, input.noteId)
    try {
      const doc = await votingOf(deps).cast(slate, { userId: principal.userId, agent: principal.kind === 'agent' }, input.noteId, { remove: input.remove, noteExists })
      return viewFor(principal, slate, deps, now, doc)
    } catch (error) { throw asProblem(error) }
  },
})

export const votesReveal = defineAction({
  id: 'votes.reveal',
  title: 'Reveal votes',
  description: 'Close the dot vote and show everyone the tallies: dots per note, never who voted. Revealing again changes nothing. Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/votes/reveal', operationId: 'revealVotes' } },
  input: { ...slateOnly, properties: { ...slateOnly.properties,
    roundId: { type: 'string', minLength: 1, maxLength: 128, description: 'When supplied, only close this vote. A later vote is left open.' },
  } },
  output: viewOutput,
  successStatus: 200,
  load: loadFor('run'),
  audit: { action: 'vote.revealed', target: slateTarget, details: (_input, output) => ({ count: output?.round?.dots ?? 0 }) },
  tool: { name: 'reveal_votes', title: 'Reveal a dot vote', description: 'Close a dot vote and show everyone how many dots each note got.' },
  async handler(principal, input, { deps, now, resource: slate }) {
    try {
      const doc = await votingOf(deps).reveal(slate, { roundId: input.roundId })
      return viewFor(principal, slate, deps, now, doc)
    } catch (error) { throw asProblem(error) }
  },
})

export const votesClear = defineAction({
  id: 'votes.clear',
  title: 'Clear the vote',
  description: 'Remove the dot vote and all its dots from a slate (the timer stays). Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  destructive: true,
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  mounts: { ddp: true, http: { method: 'DELETE', path: '/slates/{shareId}/votes', operationId: 'clearVotes' } },
  input: slateOnly,
  output: viewOutput,
  successStatus: 200,
  load: loadFor('run'),
  audit: { action: 'vote.cleared', target: slateTarget },
  tool: { name: 'clear_votes', title: 'Clear a dot vote', description: 'Remove a dot vote and its dots from a slate.' },
  async handler(principal, _input, { deps, now, resource: slate }) {
    try {
      const doc = await votingOf(deps).clear(slate)
      return viewFor(principal, slate, deps, now, doc)
    } catch (error) { throw asProblem(error) }
  },
})

export const timerSet = defineAction({
  id: 'timer.set',
  title: 'Timer',
  description:
    'The slate\'s shared timer, the same on every screen: start (seconds, 10 to 7200; again with no seconds restarts it), pause, resume or reset. It does not end a vote. Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/timer', operationId: 'setTimer' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, action: { type: 'string', enum: [...TIMER_ACTIONS] }, seconds: secondsInput },
    required: ['shareId', 'action'],
    additionalProperties: false,
  },
  output: viewOutput,
  successStatus: 200,
  load: loadFor('run'),
  audit: { off: 'a shared countdown on the canvas; it changes no slate', agentWrite: false },
  tool: { name: 'set_timer', title: 'Set the shared timer', description: 'Start, pause, resume or reset a countdown everyone on a slate sees, for a workshop or a vote.' },
  async handler(principal, input, { deps, now, resource: slate }) {
    try {
      const doc = await votingOf(deps).timer(slate, input.action, { seconds: input.seconds })
      return viewFor(principal, slate, deps, now, doc)
    } catch (error) { throw asProblem(error) }
  },
})

export const votesSummarize = defineAction({
  id: 'votes.summarize',
  title: 'Summarize votes',
  description:
    'After the reveal, ask the Slatebox agent to add a decision note naming the winners and the next step. It runs as an agent task you can follow (agentTasks.list) and spends agent requests: your allowance first, then your credits. One summary per vote: asking again gives the same task, unless again is true. Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/votes/summarize', operationId: 'summarizeVotes' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, again: { type: 'boolean', default: false, description: 'Ask for another summary of this vote (it spends agent requests again).' } },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      taskId: { type: 'string', description: 'The Slatebox agent\'s task (agentTasks.list).' },
      status: { type: 'string', description: 'The task\'s state when asked.' },
      text: { type: 'string', description: 'What the agent was asked.' },
      asked: { type: 'boolean', description: 'false when this vote\'s summary was asked for already and this is that task.' },
    },
    required: ['shareId', 'taskId', 'status', 'text', 'asked'],
  },
  load: loadFor('run', { byProjectLink: false }), // an agent task: for people with a right of their own
  failure: { code: 'summary_failed', message: 'The summary could not be asked for. Retry with the same key.' },
  audit: { off: 'a request to the Slatebox agent on the slate; what the agent changes is recorded as its own' },
  tool: { name: 'summarize_votes', title: 'Summarize a dot vote', description: 'After a dot vote is revealed, have the Slatebox agent add a decision note with the winners and the next step.' },
  async handler(principal, input, { deps, now, resource: slate }) {
    const tasks = deps.agentTasks
    if (!tasks?.store) throw problem(503, 'agent_tasks_unavailable', 'This server does not run agent tasks.')
    const voting = votingOf(deps)
    const doc = await voting.read(slate._id)
    const view = voteView(doc, principal.userId, { now: now(), nodes: votableNotes(slate) })
    if (!view.round) throw problem(409, 'no_vote', 'There is no vote on this slate to summarize.')
    if (view.round.status !== 'revealed') throw problem(409, 'not_revealed', 'Reveal the votes first: the summary uses the tallies.')
    if (!view.round.results?.length) throw problem(409, 'no_dots', 'Nobody has put a dot on a note still on the slate.')
    // One summary per vote: a second click, or a retry without a key, gets the task already asked for.
    let claim
    try { claim = await voting.claimSummary(slate, view.round.id, { again: input.again === true }) } catch (error) { throw asProblem(error) }
    if (!claim.claimed) {
      const asked = claim.summary
      if (!asked.taskId) throw problem(409, 'summary_in_progress', 'The summary of this vote is being asked for now. Read the vote again in a moment.')
      let status = 'submitted'
      try { status = (await tasks.store.load?.(slate._id, asked.taskId))?.status || status } catch { /* the task may be gone: its id still answers */ }
      return { shareId: slate.shareId, taskId: asked.taskId, status, text: asked.text, asked: false }
    }
    let task
    try {
      const text = summaryRequest(view.round.results, turnout(doc.round))
      const label = await tasks.labelOf(principal, slate)
      const by = { key: principal.kind === 'agent' ? 'token:' + principal.tokenId : 'user:' + principal.userId, label, userId: principal.userId, person: principal.kind !== 'agent', builtin: false }
      const top = view.round.results[0].noteId
      // The top note's comments get the agent's reply (a note id the task can name).
      task = await tasks.store.create({ slate, by, text, assignee: 'slatebox', ...(/^[A-Za-z0-9_-]{1,64}$/.test(top) && { nodeId: top }) })
    } catch (error) {
      await voting.recordSummary(slate, view.round.id, {}).catch(() => {})
      throw error
    }
    await voting.recordSummary(slate, view.round.id, { taskId: task._id, text: task.text })
    tasks.onAssigned?.(task)
    return { shareId: slate.shareId, taskId: task._id, status: task.status, text: task.text, asked: true }
  },
})

export default [votesGet, votesStart, votesCast, votesReveal, votesClear, timerSet, votesSummarize]
