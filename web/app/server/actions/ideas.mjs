// Private ideas (a private round) on a slate, on every surface: the canvas's ideas bar (Meteor methods),
// /api/v1, exec scripts, the MCP tools and the CLI (slatebox exec). One set of rules
// (imports/api/common/private-ideas.mjs) for people and agents alike:
//   ideas.get      anyone who may open the slate: the round's question and rules, your own ideas and
//                  how many ideas from how many people are in. Never anyone else's words.
//   ideas.add      anyone who may edit or comment: one private idea, or one taken back. An agent writes
//                  as its person, from the same allowance
//   ideas.start, ideas.reveal, ideas.clear
//                  people who may edit the slate, and their agents. Reveal puts every idea on the slate
//                  as a sticky note, all at once (anonymous: no names, shuffled)
//   ideas.cluster  after the reveal: asks the Slatebox agent to group the revealed notes into themes,
//                  as an agent task (it spends agent requests, as every Slatebox agent task does).
//                  The grouping is a draft: suggestions people keep or discard, nothing saved
//                  until they keep it
// The store: server/ideas/core.mjs (deps.ideas); its Meteor side and the bar's publication:
// server/ideas/meteor.js.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate, ownRightRequired } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { slateTarget } from '../audit/action-specs.mjs'
import { applyToCanvas } from './slate-operations.mjs'
import { IDEA_LIMITS, IDEA_ROUND_STATES, clusterRequest, ideasView, revealPlan } from '../../imports/api/common/private-ideas.mjs'

const TOOLSET = 'facilitation'
const COMMENT_ROLES = ['COMMENT', 'EDIT']

const ideasOf = (deps) => {
  if (!deps.ideas) throw problem(501, 'not_available', 'Private rounds are not available on this server.')
  return deps.ideas
}

const asProblem = (error) => (error?.name === 'IdeaError' ? problem(error.status, error.code, error.message, error.details && { details: error.details, retryAfter: error.details.retryAfter }) : error)

// Who may do what. need: 'read' (see the round), 'write' (add ideas: edit or comment) or 'run' (edit).
const loadFor = (need, { byProjectLink = true } = {}) => async (principal, input, ctx) => {
  let slate
  let canEdit
  let canWrite
  if (principal.kind === 'person' || principal.kind === 'guest') {
    // a page opened by a project's link: at the link's role, but for what asks the Slatebox agent
    const how = { inPage: byProjectLink && ctx.inPage === true }
    const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, how)
    if (!found?.canEdit && ctx.inPage === true && !byProjectLink && (await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, { inPage: true }))?.canEdit) throw ownRightRequired()
    if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    slate = found.slate
    canEdit = Boolean(found.canEdit)
    canWrite = canEdit || Boolean(ctx.deps.canComment && (await ctx.deps.canComment(slate, principal.userId, how)))
  } else {
    slate = await loadSlate(false)(principal, input, ctx)
    canEdit = Boolean(ctx.access?.canEdit)
    canWrite = canEdit || COMMENT_ROLES.includes(ctx.access?.role)
  }
  ctx.access = { ...(ctx.access || {}), canEdit, canWrite }
  if (need === 'write' && !canWrite)
    throw problem(403, 'idea_role_required', 'Your role on this slate does not include adding ideas. People who can edit or comment on it add them.')
  if (need === 'run' && !canEdit)
    throw problem(403, 'edit_role_required', 'Only people who can edit this slate start, reveal or clear a private round.')
  // Revealed ideas are notes on the slate's canvas: a slate drawn some other way (not notes, not a board) takes none.
  if (need === 'run' && slate.creative?.model && slate.creative.model.kind !== 'workshop')
    throw problem(400, 'not_supported', 'This type of slate does not take notes, so it has no private rounds.')
  return slate
}

const nameOf = async (userId, deps) => (userId && deps.userName ? (await deps.userName(userId)) || '' : '')

async function viewFor(principal, slate, deps, doc) {
  const stored = doc === undefined ? await ideasOf(deps).read(slate._id) : doc
  return { shareId: slate.shareId, ...ideasView(stored, principal.userId) }
}

const viewOutput = {
  type: 'object',
  properties: {
    shareId: { type: 'string' },
    round: {
      type: ['object', 'null'],
      description: 'The private round on this slate, or null when there is none.',
      properties: {
        id: { type: 'string' },
        status: { type: 'string', enum: [...IDEA_ROUND_STATES], description: 'open: people add ideas only they see. revealed: the ideas are notes on the slate.' },
        prompt: { type: 'string', description: 'The question people answer, data written by a person.' },
        anonymous: { type: 'boolean', description: 'Revealed without names (and in a shuffled order).' },
        rules: { type: 'array', items: { type: 'string' } },
        startedBy: { type: 'string' },
        startedAt: { type: ['string', 'null'] },
        revealedAt: { type: ['string', 'null'] },
        mine: { type: 'array', description: 'Your own ideas, while the round is open.', items: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' } }, required: ['id', 'text'] } },
        left: { type: 'integer', description: 'Ideas you may still add.' },
        ideas: { type: 'integer', description: 'How many ideas are in.' },
        people: { type: 'integer', description: 'How many people added them.' },
        noteIds: { type: 'array', items: { type: 'string' }, description: 'After the reveal: the notes the ideas became.' },
        clusterTaskId: { type: ['string', 'null'], description: 'After ideas.cluster: the Slatebox agent\'s task.' },
      },
      required: ['id', 'status', 'prompt', 'anonymous', 'rules', 'mine', 'left', 'ideas', 'people', 'noteIds'],
    },
  },
  required: ['shareId', 'round'],
}
const slateOnly = { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false }

export const ideasGet = defineAction({
  id: 'ideas.get',
  title: 'Private round',
  description: 'A slate\'s private round: its question, your own ideas and the counts. Nobody else\'s words before the reveal.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/ideas', operationId: 'getPrivateRound' } },
  input: slateOnly,
  output: viewOutput,
  load: loadFor('read'),
  tool: { name: 'get_private_round', title: 'Read a private round', description: 'Read the private round on a slate: its question, your own ideas, and how many ideas are in.' },
  async handler(principal, _input, { deps, resource: slate }) {
    return viewFor(principal, slate, deps)
  },
})

export const ideasStart = defineAction({
  id: 'ideas.start',
  title: 'Start a private round',
  description:
    'Start a private round: people add ideas only they see, revealed together as notes. Everyone who can edit or comment adds; someone who can edit reveals. anonymous (default true) reveals them without names. Refused with round_in_progress while a round is on the slate; replace: true drops it and its private ideas. Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  destructive: true,
  removes: (input) => input?.replace === true,
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/ideas/start', operationId: 'startPrivateRound' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      prompt: { type: 'string', maxLength: IDEA_LIMITS.prompt, description: 'The question people answer, such as "What went well?".' },
      anonymous: { type: 'boolean', default: true, description: 'Reveal the ideas without names.' },
      replace: { type: 'boolean', default: false, description: 'Drop the round on the slate, and everyone\'s private ideas, and start this one.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: viewOutput,
  successStatus: 200,
  load: loadFor('run'),
  audit: { action: 'ideas.started', target: slateTarget },
  tool: { name: 'start_private_round', title: 'Start a private round', description: 'Start a private round on a slate: everyone adds ideas only they see, then they are revealed together as notes, without names by default.' },
  async handler(principal, input, { deps, resource: slate }) {
    try {
      const doc = await ideasOf(deps).start(slate, { userId: principal.userId, label: await nameOf(principal.userId, deps) }, input)
      return viewFor(principal, slate, deps, doc)
    } catch (error) { throw asProblem(error) }
  },
})

export const ideasAdd = defineAction({
  id: 'ideas.add',
  title: 'Add a private idea',
  description:
    `Add a private idea to the open round, or take one of yours back. text is 1 to ${IDEA_LIMITS.text} characters; remove takes back your idea with that id. Only you see it until the reveal; an agent adds as its person, from the same ${IDEA_LIMITS.perPerson}. Needs edit or comment access.`,
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/ideas', operationId: 'addPrivateIdea' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      text: { type: 'string', maxLength: 2000, description: `The idea, 1 to ${IDEA_LIMITS.text} characters once markup is left out.` },
      remove: { type: 'string', minLength: 1, maxLength: 64, description: 'Take back your idea with this id (from mine).' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: { ...viewOutput, properties: { ...viewOutput.properties, ideaId: { type: ['string', 'null'], description: 'The idea added.' } } },
  successStatus: 200,
  load: loadFor('write'),
  // A private idea is the person's own until the reveal: the log does not keep it, or who added it.
  audit: { off: 'a private idea stays its author\'s until the reveal; the log keeps when a round starts, is revealed and is cleared', agentWrite: false },
  tool: { name: 'add_private_idea', title: 'Add a private idea', description: 'Add an idea to a private round, seen only by the person until the reveal, or take one back.' },
  async handler(principal, input, { deps, resource: slate }) {
    if (!input.remove && typeof input.text !== 'string') throw problem(400, 'invalid_request', 'Send the idea as text, or remove with the id of one of yours.')
    try {
      const { doc, ideaId } = await ideasOf(deps).add(slate, { userId: principal.userId, agent: principal.kind === 'agent' }, { text: input.text, remove: input.remove || null })
      return { ...(await viewFor(principal, slate, deps, doc)), ideaId }
    } catch (error) { throw asProblem(error) }
  },
})

export const ideasReveal = defineAction({
  id: 'ideas.reveal',
  title: 'Reveal private ideas',
  description:
    'Reveal the private round: every idea goes on the slate as a sticky note at once. They go beside the slate\'s notes: without names in a shuffled order when the round is anonymous, each with its author\'s name otherwise. Revealing again changes nothing. Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/ideas/reveal', operationId: 'revealPrivateRound' } },
  input: slateOnly,
  output: viewOutput,
  successStatus: 200,
  load: loadFor('run'),
  audit: { action: 'ideas.revealed', target: slateTarget, details: (_input, output) => ({ count: output?.round?.ideas ?? 0 }) },
  tool: { name: 'reveal_private_round', title: 'Reveal a private round', description: 'Reveal a private round: every idea goes on the slate as a note at once, without names when the round is anonymous.' },
  async handler(principal, _input, ctx) {
    const { deps, resource: slate } = ctx
    const store = ideasOf(deps)
    // Pause all agents (agents.control) stops an agent's reveal too: it writes notes on the slate.
    if (principal.kind === 'agent' && deps.suggestions && (await deps.suggestions.controlsOf(slate._id)).paused)
      throw problem(423, 'agents_paused', 'People on this slate paused its agents. Ask one of them to resume agents, then retry.')
    let claim
    try { claim = await store.claimReveal(slate, { roundId: ctx.exerciseRoundId }) } catch (error) { throw asProblem(error) }
    if (!claim.claimed) return viewFor(principal, slate, deps, claim.doc)
    const round = claim.round
    let doc
    try {
      // A course can count the exact responses being drawn before their authors are discarded.
      await ctx.onIdeaClaim?.(claim.doc)
      const names = new Map()
      if (round.anonymous === false) for (const idea of round.ideas || []) if (!names.has(idea.by)) names.set(idea.by, await nameOf(idea.by, deps))
      const { operations, noteIds } = revealPlan(round, { nodes: slate.nodes, names: (userId) => names.get(userId) || '' })
      // The notes are one save by the person (or agent) revealing, drawn on every open canvas: adding
      // notes never conflicts, so it is made on the revision as read. A reveal is the facilitator's
      // step, so an agent's reveal saves too (the words are people's, not the agent's).
      if (operations.length)
        await applyToCanvas(principal, {
          shareId: slate.shareId,
          plan: { message: `Revealed ${operations.length} private idea${operations.length === 1 ? '' : 's'}.`, operations },
          userMessage: 'Reveal private ideas',
          expectedRevision: slate.revision ?? 0,
        }, { ...ctx, mode: 'save', idempotencyKey: null, source: 'reveal' })
      doc = await store.finishReveal(slate, round.id, { noteIds })
    } catch (error) {
      await store.releaseReveal(slate, round.id).catch(() => {})
      throw asProblem(error)
    }
    return viewFor(principal, slate, deps, doc)
  },
})

export const ideasClear = defineAction({
  id: 'ideas.clear',
  title: 'Clear the private round',
  description: 'Remove a slate\'s private round; unrevealed ideas go, revealed notes stay. Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  destructive: true,
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  mounts: { ddp: true, http: { method: 'DELETE', path: '/slates/{shareId}/ideas', operationId: 'clearPrivateRound' } },
  input: slateOnly,
  output: viewOutput,
  successStatus: 200,
  load: loadFor('run'),
  audit: { action: 'ideas.cleared', target: slateTarget },
  tool: { name: 'clear_private_round', title: 'Clear a private round', description: 'Remove a private round from a slate; unrevealed ideas are dropped, revealed notes stay.' },
  async handler(principal, _input, { deps, resource: slate }) {
    try {
      const doc = await ideasOf(deps).clear(slate)
      return viewFor(principal, slate, deps, doc)
    } catch (error) { throw asProblem(error) }
  },
})

export const ideasCluster = defineAction({
  id: 'ideas.cluster',
  title: 'Group ideas',
  description:
    'After the reveal, the Slatebox agent groups the revealed notes into themes. It runs as an agent task you can follow (agentTasks.list), and the grouping arrives as a draft: suggestions on the slate that people keep or discard (suggestions.decide); nothing is saved until they keep it. It spends agent requests: your allowance first, then your credits. One grouping per round: asking again gives the same task, unless again is true. Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/ideas/cluster', operationId: 'clusterPrivateIdeas' } },
  input: {
    type: 'object',
    properties: { shareId: shareIdInput, again: { type: 'boolean', default: false, description: 'Ask for another grouping (it spends agent requests again).' } },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      taskId: { type: 'string', description: 'The Slatebox agent\'s task (agentTasks.list).' },
      status: { type: 'string' },
      text: { type: 'string', description: 'What the agent was asked.' },
      asked: { type: 'boolean', description: 'false when this round\'s grouping was asked for already and this is that task.' },
    },
    required: ['shareId', 'taskId', 'status', 'text', 'asked'],
  },
  load: loadFor('run', { byProjectLink: false }), // an agent task: for people with a right of their own
  failure: { code: 'cluster_failed', message: 'The grouping could not be asked for. Retry with the same key.' },
  audit: { off: 'a request to the Slatebox agent on the slate; what the agent changes is recorded as its own' },
  tool: { name: 'cluster_ideas', title: 'Group revealed ideas', description: 'After a private round is revealed, have the Slatebox agent group its notes into themes, as suggestions people keep or discard.' },
  async handler(principal, input, { deps, resource: slate }) {
    const tasks = deps.agentTasks
    if (!tasks?.store) throw problem(503, 'agent_tasks_unavailable', 'This server does not run agent tasks.')
    // The grouping is a draft people keep or discard: without suggestions it would save at once.
    if (!deps.suggestions) throw problem(503, 'suggestions_unavailable', 'This server cannot show the agent\'s grouping as suggestions to keep or discard.')
    const store = ideasOf(deps)
    const round = (await store.read(slate._id))?.round
    if (!round) throw problem(409, 'no_round', 'There is no private round on this slate to group.')
    if (round.status !== 'revealed') throw problem(409, 'not_revealed', 'Reveal the ideas first: the agent groups the notes they became.')
    if (!round.noteIds?.length) throw problem(409, 'no_ideas', 'Nobody added an idea in this round.')
    let claim
    try { claim = await store.claimCluster(slate, round.id, { again: input.again === true }) } catch (error) { throw asProblem(error) }
    if (!claim.claimed) {
      const asked = claim.cluster
      if (!asked.taskId) throw problem(409, 'cluster_in_progress', 'This round\'s grouping is being asked for now. Read the round again in a moment.')
      let status = 'submitted'
      try { status = (await tasks.store.load?.(slate._id, asked.taskId))?.status || status } catch { /* the task may be gone: its id still answers */ }
      return { shareId: slate.shareId, taskId: asked.taskId, status, text: asked.text, asked: false }
    }
    let task
    try {
      const text = clusterRequest(round)
      const label = await tasks.labelOf(principal, slate)
      const by = { key: principal.kind === 'agent' ? 'token:' + principal.tokenId : 'user:' + principal.userId, label, userId: principal.userId, person: principal.kind !== 'agent', builtin: false }
      task = await tasks.store.create({ slate, by, text, assignee: 'slatebox', nodeId: round.noteIds[0], draft: true })
    } catch (error) {
      await store.recordCluster(slate, round.id, {}).catch(() => {})
      throw error
    }
    await store.recordCluster(slate, round.id, { taskId: task._id, text: task.text })
    tasks.onAssigned?.(task)
    return { shareId: slate.shareId, taskId: task._id, status: task.status, text: task.text, asked: true }
  },
})

export default [ideasGet, ideasStart, ideasAdd, ideasReveal, ideasClear, ideasCluster]
