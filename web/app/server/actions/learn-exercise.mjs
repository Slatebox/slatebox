// Group exercises as lessons (Slatebox Learn U5b) on every surface: the canvas's course bar (Meteor methods), /api/v1,
// exec scripts, the MCP tools and the CLI. An exercise step is run on its slate with the slate's own private rounds,
// dot votes and timer (server/ideas, server/voting): these actions wrap them, so the facilitator's Start, Next inject,
// Reveal and End are one control each (the Timer is the slate's own, timer.set), and a participant's idea or dot counts
// toward their credit.
//   learn.exercise.start   the facilitator (an editor): opens a run of the step, or starts the one open
//   learn.exercise.join    a learner (anyone who may open the course, a guest with its link too)
//   learn.exercise.get     the run as the caller may read it: an inject not yet revealed carries no words
//   learn.exercise.next    the facilitator: the next inject, as a note on the slate, and a private round on it
//   learn.exercise.reveal  the facilitator: the round's ideas revealed as notes, then a dot vote on them
//   learn.exercise.close   the facilitator: ends it; each participant who joined and took part is credited with the step
//   learn.exercise.idea    a participant: a private idea in the open round
//   learn.exercise.vote    a participant: a dot in the open vote
// The run is kept in learnSessions (server/learn/sessions.mjs); its injects stay there until revealed.
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { projectIdInput } from './project-schemas.mjs'
import { applyToCanvas } from './slate-operations.mjs'
import { ideasReveal } from './ideas.mjs'
import { stickyPlan } from '../../imports/api/common/sticky-plan.mjs'
import { atLeast } from '../../imports/api/common/project-roles.mjs'
import { EXERCISE_TEMPLATES, SESSION_STATES, decisionKey, rehearsalProgress, sessionView, voteChoices } from '../../imports/api/common/learn/exercises.mjs'
import { IDEA_LIMITS } from '../../imports/api/common/private-ideas.mjs'
import { dotsLeft, dotsOf, tallies, turnout, voteView } from '../../imports/api/common/voting.mjs'
import { isVotable, votableNotes } from '../voting/notes.mjs'
import { ideaCounts, validateResolution, voteCounts } from '../learn/sessions.mjs'

const TOOLSET = 'learning'
const asProblem = (error) => (['LearnError', 'IdeaError', 'VoteError'].includes(error?.name)
  ? problem(error.status, error.code, error.message, error.details && { details: error.details, ...(error.details.retryAfter && { retryAfter: error.details.retryAfter }) })
  : error)
const guarded = async (fn) => {
  try { return await fn() } catch (error) { throw asProblem(error) }
}
const need = (deps) => {
  if (!deps.learn?.sessions || !deps.learn?.courses || !deps.ideas || !deps.voting) throw problem(501, 'not_available', 'Group exercises are not available on this server.')
  return deps.learn
}

const stepIdInput = { type: 'string', minLength: 1, maxLength: 64, pattern: '^[A-Za-z0-9][A-Za-z0-9_-]*$', description: 'The exercise step, by its stepId in the course\'s path.' }
const linkKeyInput = { type: 'string', minLength: 16, maxLength: 64, pattern: '^[A-Za-z0-9_-]+$', description: 'The key of a link to the project (/p/<key>), for someone who opens it by link. Not used by tokens.' }
const where = { projectId: projectIdInput, stepId: stepIdInput }
const ideaRoundId = { type: 'string', minLength: 1, maxLength: 128, description: 'For a rehearsal, bind the request to the private round you saw.' }
const resolutionInput = {
  type: 'object', additionalProperties: false, required: ['sessionId', 'injectId', 'text'],
  description: 'Optional for a team rehearsal. Record the team decision and rationale for the current vote in the after-action report.',
  properties: { sessionId: { type:'string', minLength:1, maxLength:128 }, injectId:stepIdInput, text:{ type:'string', minLength:1, maxLength:500 } },
}
const path = (end) => `/projects/{projectId}/course/steps/{stepId}/exercise${end}`

const sessionOutput = {
  type: 'object',
  properties: {
    sessionId: { type: 'string' },
    shareId: { type: 'string' },
    projectId: { type: 'string' },
    stepId: { type: 'string' },
    format: { type: 'string', enum: Object.keys(EXERCISE_TEMPLATES) },
    title: { type: 'string' },
    prompt: { type: 'string' },
    mode: { type: 'string', enum: ['live', 'async'] },
    state: { type: 'string', enum: [...SESSION_STATES] },
    phase: { type: 'string', description: 'idle, waiting (for the next inject), round (people add private ideas), vote (people put dots on the revealed notes) or closed.' },
    facilitator: { type: 'boolean', description: 'You run it.' },
    open: { type: 'boolean' },
    opensAt: { type: ['string', 'null'] },
    closesAt: { type: ['string', 'null'], description: 'An exercise people do in their own time: when it ends.' },
    injects: { type: 'array', description: 'In order; text is null until the facilitator reveals it.', items: { type: 'object', properties: { id: { type: 'string' }, text: { type: ['string', 'null'] }, revealedAt: { type: ['string', 'null'] } }, required: ['id', 'text'] } },
    injectsLeft: { type: 'integer' },
    roles: { type: 'array', items: { type: 'object', properties: { role: { type: 'string' }, mine: { type: 'boolean' } } } },
    participants: { type: 'integer' },
    joined: { type: 'boolean' },
    myRole: { type: ['string', 'null'] },
    rehearsal: { type: 'object', properties: {
      ideaRoundId, voted: { type: 'integer' }, contributors: { type: 'integer' }, ready: { type: 'boolean' },
      ballot: { type: 'object', properties: {
        roundId: { type: 'string' }, open: { type: 'boolean' }, left: { type: 'integer' }, voters: { type: 'integer' },
      } },
    } },
    myContributions: { type: ['object', 'null'], properties: { ideas: { type: 'integer' }, votes: { type: 'integer' }, moves: { type: 'integer' } } },
    credited: { type: 'boolean', description: 'This exercise counts for you (you joined and took part, and it ended).' },
    closedAt: { type: ['string', 'null'] },
    creditedCount: { type: 'integer' },
    choices: { type: 'array', description: 'While people vote: the notes the round\'s ideas became, to put dots on (learn.exercise.vote).', items: { type: 'object', properties: { noteId: { type: 'string' }, text: { type: 'string' }, mine: { type: 'boolean' }, dots: { type: 'integer', description: 'Total for this choice after voting closes.' } }, required: ['noteId', 'text'] } },
  },
  required: ['sessionId', 'projectId', 'stepId', 'state', 'phase', 'injects', 'participants', 'joined', 'credited'],
}
const answerOutput = { type: 'object', properties: { session: { anyOf: [sessionOutput, { type: 'null' }] } }, required: ['session'] }

// The step, its slate and the caller's role in the course (anyone who may open the project; a guest with its link).
async function stepOf(principal, input, ctx) {
  const learn = need(ctx.deps)
  const found = await guarded(() => learn.courses.stepFor(principal, { projectId: input.projectId, stepId: input.stepId, linkKey: input.linkKey || null }))
  if (found.step.kind !== 'exercise') throw problem(400, 'not_an_exercise', 'That step is not a group exercise.')
  if (!found.slate) throw problem(409, 'no_slate', 'That exercise\'s slate is not in the course any more.')
  ctx.access = { role: found.role }
  return found
}

// A run past its closing time (one people do in their own time) ends, and credits, the first time anyone reads it.
async function settle(found, ctx) {
  const learn = ctx.deps.learn
  const session = await learn.sessions.current(found.slate._id, found.step.stepId)
  if (session?.closesAt && new Date(session.closesAt).getTime() <= ctx.now()) {
    await closeRun(session, found, ctx, { by: null })
    return learn.sessions.get(session._id)
  }
  return session
}

const runOf = async (found, ctx) => {
  const session = await settle(found, ctx)
  if (session) return session
  const last = await ctx.deps.learn.sessions.latest(found.slate._id, found.step.stepId)
  if (last?.state === 'closed') throw problem(409, 'closed', 'This exercise has ended.')
  throw problem(404, 'no_session', 'This exercise has not started. The facilitator starts it.')
}

function needFacilitator(principal, session, role) {
  if (session.facilitatorId === principal.userId || atLeast(role, 'manager')) return
  throw problem(403, 'facilitator_only', 'Only the person running this exercise can do that.')
}

const view = (session, principal, ctx) => ({ session: sessionView(session, { userId: principal.userId, now: ctx.now() }) })

// While people vote, what they vote on: the notes the round's ideas became (their words are on the slate for everyone).
async function withChoices(session, principal, found, ctx) {
  const { deps } = ctx
  const answer = view(session, principal, ctx)
  if (session.phase !== 'vote') return answer
  const ids = await choiceIds(session, found.slate, deps)
  const slate = (await deps.learn.courses.slateById(found.slate._id)) || found.slate
  const choices = (slate.nodes || []).filter((node) => ids.has(node?.options?.id)).map((node) => ({ noteId: node.options.id, text: String(node.options.text || '').slice(0, 280) }))
  const raw = (await deps.voting.read(slate._id))?.round
  if (session.teamDrill) {
    const vote = rehearsalBallots(session, raw, ids)
    if (!vote) return answer
    const open = vote.status === 'open'
    const mine = dotsOf(vote, principal.userId)
    // A learner sees their own ballot and turnout while voting. Team totals only appear after the reveal.
    const totals = new Map(open ? [] : tallies(vote).map(row => [row.noteId, row.dots]))
    // A participant can also cast or undo through the canvas. Show the current
    // ballot here without writing a tally on a read or disclosing anyone's dots.
    const direct = rehearsalBallots(session, raw, ids, true)
    answer.session.rehearsal = rehearsalProgress({
      ...session,
      voteRounds: { ...session.voteRounds, [vote.id]: voteCounts(direct) },
      decisions: { ...session.decisions, [decisionKey(session)]: voteChoices(vote, slate.nodes) },
    })
    answer.session.rehearsal.ballot = { roundId: vote.id, open, left: dotsLeft(raw, principal.userId), voters: turnout(vote).voters }
    for (const choice of choices) {
      choice.mine = Boolean(mine[choice.noteId])
      if (!open) choice.dots = totals.get(choice.noteId) || 0
    }
  } else {
    // whoever asks sees which notes hold their own dot (a second press takes it back), and nothing of anyone else's
    const mine = dotsOf(raw, principal.userId)
    for (const choice of choices) choice.mine = Boolean(mine[choice.noteId])
  }
  return { session: { ...answer.session, choices } }
}
const byOf = async (principal, deps) => ({ userId: principal.userId, label: principal.userId && deps.userName ? (await deps.userName(principal.userId)) || '' : '' })

// The round on the slate, counted before it is replaced or revealed (the ideas' authors go at the reveal).
async function tallyIdeas(session, slate, deps) {
  const doc = await deps.ideas.read(slate._id)
  const round = doc?.round
  if (round && round.status !== 'revealed') await deps.learn.sessions.tally(session._id, 'ideas', round.id, ideaCounts(round), { rev: doc.rev })
  return round
}
// A separate brainstorm may have replaced this exercise's round on the slate.
function expectedRound(session, input) {
  if (!session.teamDrill) return undefined
  const id = session.ownRounds?.at(-1)
  if (!id || (input.ideaRoundId && input.ideaRoundId !== id))
    throw problem(409, 'wrong_update', 'This round has changed. Check the current update.')
  return id
}

// Restrict the report to votes from participants on this update's revealed
// responses. The general slate voting controls can also vote on other notes.
async function choiceIds(session, slate, deps) {
  if (session.teamDrill && session.voteNoteIds) return new Set(session.voteNoteIds)
  const ideas = (await deps.ideas.read(slate._id))?.round
  return new Set(ideas?.status === 'revealed' && (!session.teamDrill || session.ownRounds?.includes(ideas.id)) ? ideas.noteIds || [] : [])
}

function rehearsalBallots(session, round, notes, directOnly = false) {
  if (session.phase !== 'vote' || !round || session.ownRounds?.at(-1) !== round.id) return null
  const ballots = {}
  for (const [userId, ballot] of Object.entries(round.ballots || {})) {
    if (!session.participants?.[userId]?.joinedAt) continue
    ballots[userId] = { notes: (ballot.notes || []).filter((id, i) => notes.has(id) && !(directOnly && ballot.agentDots?.[i])) }
  }
  return { ...round, ballots }
}

// The revision returned by reveal includes every ballot accepted before the vote closed.
// The vote on a replacement slate round belongs to someone else and must stay open.
async function tallyVotes(session, slate, deps, { finish, snapshot } = {}) {
  if (session.teamDrill && session.phase !== 'vote') return null
  let doc = snapshot || await deps.voting.read(slate._id)
  if (session.teamDrill && (!doc?.round || session.ownRounds?.at(-1) !== doc.round.id)) {
    if (finish === 'next') throw problem(409, 'wrong_update', 'The vote has changed. Check the current update.')
    return null
  }
  if (!doc?.round) return null
  const notes = session.teamDrill && await choiceIds(session, slate, deps)
  const fresh = (await deps.learn.courses.slateById(slate._id)) || slate
  if (session.teamDrill && finish && doc.round.status === 'open') {
    try {
      doc = await deps.voting.reveal(slate, {
        roundId: doc.round.id,
        beforeReveal(current) {
          if (finish === 'next' && !voteChoices(rehearsalBallots(session, current, notes), fresh.nodes).length)
            throw problem(409, 'missing_vote', 'Vote on a response before moving on.')
        },
      })
    } catch (error) {
      if (finish === 'close' && error?.code === 'wrong_update') return null
      throw error
    }
  }
  // Someone may have joined while the vote was open. Use current membership for the tally.
  const members = session.teamDrill ? await deps.learn.sessions.get(session._id) : session
  const round = session.teamDrill ? rehearsalBallots(members, doc.round, notes) : doc.round
  if (!round) return null
  // Agents can contribute to preferences. Credit is for the learner's own activity.
  const direct = session.teamDrill ? rehearsalBallots(members, doc.round, notes, true) : round
  await deps.learn.sessions.tally(session._id, 'votes', round.id, voteCounts(direct), {
    rev: doc.rev, key: decisionKey(session), choices: voteChoices(round, fresh.nodes),
  })
  return round
}

// The words are the course's or the people's, not the caller's: the save names itself, so a sign-off never takes it for
// the caller's own work (server/attestations/core.mjs ownWorkOnly).
async function note(principal, slate, ctx, text, message) {
  const fresh = (await ctx.deps.learn.courses.slateById(slate._id)) || slate
  const placed = (fresh.nodes || []).map((n) => n?.options).filter((o) => o && Number.isFinite(o.xPos) && Number.isFinite(o.yPos))
  const x = placed.length ? Math.max(...placed.map((o) => o.xPos + (Number(o.width) || 0))) + 120 : 120
  const y = placed.length ? Math.min(...placed.map((o) => o.yPos)) : 120
  await applyToCanvas(principal, {
    plan: stickyPlan({ message, operations: [{ kind: 'add_nodes', count: 1, shape: 'stickynote', text, x: Math.round(x), y: Math.round(y), width: 280, height: 160 }] }),
    userMessage: message,
    expectedRevision: fresh.revision ?? 0,
  }, { ...ctx, mode: 'save', idempotencyKey: null, resource: fresh, source: 'exercise' })
}

function recordedResolution(resolution, principal) {
  return resolution && { ...resolution, agent: principal?.kind === 'agent' }
}

async function saveCredits(session, credited, learn) {
  const saved = new Set()
  for (const { userId, guest } of credited) {
    const learner = guest ? { userId: null, guestId: userId, key: 'guest:' + userId } : { userId, guestId: null, key: 'user:' + userId }
    const progress = await learn.courses.creditExercise(session.projectId, session.stepId, learner)
    if (progress?.steps?.[session.stepId]?.credited) saved.add(userId)
  }
  if (!session.creditSync || !saved.size) return session
  return learn.sessions.confirmCredits(session._id, saved)
}

// A closed rehearsal can outlive a progress database outage. A participant's
// normal refresh or the facilitator repeating End can settle the missing entries.
// No request supplies learner ids, and no new decision or debrief is written here.
async function recoverCredits(session, principal, ctx) {
  if (!session?.creditSync || session.creditSync.retryAt > ctx.now() || principal.kind !== 'person' ||
      (principal.userId !== session.facilitatorId && !session.participants?.[principal.userId]?.joinedAt)) return session
  const learn = ctx.deps.learn
  const { session: current, claimed } = await learn.sessions.claimCredits(session._id)
  if (!claimed) return current
  const missing = current.creditSync.pending.filter(id => current.participants[id]?.credited)
    .map(userId => ({ userId, guest: current.participants[userId].guest }))
  return saveCredits(current, missing, learn)
}

async function closeRun(session, found, ctx, { by, principal = null, debrief = false, resolution }) {
  const { deps } = ctx
  const learn = deps.learn
  validateResolution(session, resolution, by)
  await tallyIdeas(session, found.slate, deps)
  const vote = await tallyVotes(session, found.slate, deps, { finish: 'close' })
  const since = session.startedAt || session.opensAt
  const moves = learn.moveCounts ? await learn.moveCounts(found.slate._id, since) : {}
  const { session: closed, credited, closedNow } = await learn.sessions.close(session._id, {
    moves, by, resolution: recordedResolution(resolution, principal),
    expected: { phase: session.phase, key: decisionKey(session) },
  })
  if (!closedNow) return closed
  const saved = await saveCredits(closed, credited, learn)
  // the course may be a copy of a library course: whoever takes that one is credited there too
  await learn.enrollments?.creditTeam?.({ projectId: found.drive._id, stepId: found.step.stepId, credited })
  if (debrief && principal) {
    const people = Object.values(closed.participants || {}).filter((p) => p.joinedAt).length
    // the vote ends with the exercise: its tallies (dots per note, never who) name what was chosen most
    const slate = (await learn.courses.slateById(found.slate._id)) || found.slate
    const ended = vote && !closed.teamDrill ? (vote.status === 'open' ? await deps.voting.reveal(slate) : await deps.voting.read(slate._id)) : null
    const results = ended ? voteView(ended, principal.userId, { now: ctx.now(), nodes: votableNotes(slate) }).round?.results || [] : []
    const top = closed.teamDrill ? [] : results.filter((row) => row.dots > 0).slice(0, 3).map((row) => row.text.split('\n')[0].slice(0, 80))
    const outcome = closed.teamDrill ? [credited.length
      ? 'Rehearsal complete. Ask a team admin to review Compliance evidence under Team settings → Data.'
      : 'Incomplete rehearsal. Credit requires two people contributing ideas or votes and a vote on every update.'] : []
    const text = [`Debrief: ${closed.title || 'the exercise'}`, ...outcome, `${people} ${people === 1 ? 'person' : 'people'} took part; ${credited.length} earned credit.`, ...(top.length ? [`Chosen most: ${top.join('; ')}.`] : [])].join('\n')
    await note(principal, found.slate, ctx, text, 'Added the exercise debrief.')
  }
  return saved
}

export const learnExerciseStart = defineAction({
  id: 'learn.exercise.start',
  title: 'Start a group exercise',
  description:
    'Run a course\'s group exercise step on its slate. You become its facilitator (an editor of the project). A private round, a dot-vote decision or a retro opens a private round on the step\'s prompt with the shared timer. An incident tabletop waits for Next inject. Team rehearsals run live only. schedule async (with closesAt) leaves it open for people to take part in their own time, until then; live runs while you present or huddle. Starting a run that is open already carries on with it.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: path('/start'), operationId: 'startExercise' } },
  input: {
    type: 'object',
    properties: { ...where, schedule: { type: 'string', enum: ['live', 'async'], description: 'live (by default: the step\'s own) or async (people take part in their own time until closesAt).' }, closesAt: { type: 'string', format: 'date-time', description: 'async: when it ends.' } },
    required: ['projectId', 'stepId'],
    additionalProperties: false,
  },
  output: answerOutput,
  audit: { action: 'learn.exercise_started', target: (input, output) => ({ type: 'project', id: output?.session?.projectId || input.projectId }), details: (input) => ({ mode: input.schedule || 'live' }) },
  tool: { name: 'start_exercise', title: 'Start a group exercise', description: 'Start (facilitate) a course\'s group exercise on its slate: a private round on its prompt, or an incident tabletop ready for its first inject.' },
  async handler(principal, input, ctx) {
    const found = await stepOf(principal, input, ctx)
    const { deps } = ctx
    if (principal.kind === 'guest' || !atLeast(found.role, 'editor')) throw problem(403, 'forbidden', 'Only an editor of this course runs its group exercises.')
    const exercise = (await deps.learn.builder?.exerciseOf(found.drive._id, found.step.stepId)) || {}
    if (exercise.teamDrill && input.schedule === 'async') throw problem(400, 'invalid_request', 'This rehearsal requires a live session.')
    const format = exercise.template || found.step.exercise?.format
    const template = EXERCISE_TEMPLATES[format] || EXERCISE_TEMPLATES['private-round']
    return guarded(async () => {
      const opened = await deps.learn.sessions.open({
        slate: found.slate, projectId: found.drive._id, stepId: found.step.stepId, format: template.id,
        title: exercise.title || found.step.title || template.title, prompt: exercise.prompt || '', injects: exercise.injects || [], roles: exercise.roles || template.roles,
        teamDrill: exercise.teamDrill === true, facilitatorId: principal.userId, mode: input.schedule || found.step.exercise?.mode || 'live', closesAt: input.closesAt || null,
      })
      let session = opened.session
      needFacilitator(principal, session, found.role)
      if (session.state === 'open') {
        if (template.flow === 'round') {
          await tallyIdeas(session, found.slate, deps)
          const opened = await deps.ideas.start(found.slate, await byOf(principal, deps), { prompt: session.prompt || 'What would you do?', anonymous: true, replace: true })
          await deps.learn.sessions.own(session._id, opened?.round?.id)
          await deps.voting.timer(found.slate, 'start', { seconds: template.seconds })
          session = await deps.learn.sessions.start(session._id, 'round')
        } else {
          session = await deps.learn.sessions.start(session._id, 'waiting')
        }
      }
      return view(session, principal, ctx)
    })
  },
})

export const learnExerciseJoin = defineAction({
  id: 'learn.exercise.join',
  title: 'Join a group exercise',
  description: 'Take part in a course\'s group exercise: anyone who may open the course (a guest with its link too). You get the next role of a tabletop. In a team rehearsal two people must contribute personally and every update needs a vote. Agents may join the discussion, but their contributions earn no participation credit. In other exercises, moving a card can also count.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  changesNoSlate: true,
  mounts: { ddp: true, http: { method: 'POST', path: path('/join'), operationId: 'joinExercise' } },
  input: { type: 'object', properties: { ...where, linkKey: linkKeyInput }, required: ['projectId', 'stepId'], additionalProperties: false },
  output: answerOutput,
  audit: { off: 'a learner joining a run is kept on the run itself, never in the team log' },
  tool: { name: 'join_exercise', title: 'Join a group exercise', description: 'Join a course\'s running group exercise as a participant.' },
  async handler(principal, input, ctx) {
    const found = await stepOf(principal, input, ctx)
    const session = await runOf(found, ctx)
    return guarded(async () => view(await ctx.deps.learn.sessions.join(session._id, { userId: principal.userId, guest: principal.kind === 'guest' }), principal, ctx))
  },
})

export const learnExerciseGet = defineAction({
  id: 'learn.exercise.get',
  title: 'Group exercise',
  description: 'A course\'s group exercise as you may read it: whether it runs, its phase, your role, how many take part, the injects revealed so far (one not yet revealed has no words for anyone), your contributions and whether it counts for you. session is null before it first starts.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: path(''), operationId: 'getExercise' } },
  input: { type: 'object', properties: { ...where, linkKey: linkKeyInput }, required: ['projectId', 'stepId'], additionalProperties: false },
  output: answerOutput,
  tool: { name: 'get_exercise', title: 'Read a group exercise', description: 'Read a course\'s group exercise: its phase, the injects revealed so far, how many take part and whether it counts for you.' },
  async handler(principal, input, ctx) {
    const found = await stepOf(principal, input, ctx)
    const session = (await settle(found, ctx)) || (await ctx.deps.learn.sessions.latest(found.slate._id, found.step.stepId))
    if (!session) return { session: null }
    return withChoices(await recoverCredits(session, principal, ctx), principal, found, ctx)
  },
})

export const learnExerciseNext = defineAction({
  id: 'learn.exercise.next',
  title: 'Next inject',
  description: 'The facilitator reveals the next inject of an incident tabletop: it goes on the slate as a note, and a private round opens on it with the timer. The round before is counted first. In a team rehearsal vote before advancing, then optionally record the decision and reason for the report.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: path('/next'), operationId: 'nextInject' } },
  input: { type: 'object', properties: { ...where, resolution:resolutionInput }, required: ['projectId', 'stepId'], additionalProperties: false },
  output: answerOutput,
  audit: { off: 'an inject revealed is a note on the slate, kept by the slate\'s own history' },
  tool: { name: 'next_inject', title: 'Reveal the next inject', description: 'Reveal the next inject of a running incident tabletop as a note, with a private round and the timer.' },
  async handler(principal, input, ctx) {
    const found = await stepOf(principal, input, ctx)
    const { deps } = ctx
    const session = await runOf(found, ctx)
    needFacilitator(principal, session, found.role)
    if (session.state === 'closed') throw problem(409, 'closed', 'This exercise has ended.')
    return guarded(async () => {
      if (!session.injects.some((inject) => !inject.revealedAt)) throw problem(409, 'no_injects_left', 'Every inject is out. Reveal the round, or end the exercise.')
      validateResolution(session, input.resolution, principal.userId)
      const ideas = await tallyIdeas(session, found.slate, deps)
      if (session.teamDrill && ideas && ideas.status !== 'revealed' && !session.ownRounds?.includes(ideas.id))
        throw problem(409, 'round_in_progress', 'Finish the separate private round on this slate before starting an update.')
      await tallyVotes(session, found.slate, deps, { finish: 'next' })
      const { session: next, inject } = await deps.learn.sessions.revealNextInject(session._id, {
        resolution: recordedResolution(input.resolution, principal), by: principal.userId,
      })
      if (!inject) throw problem(409, 'no_injects_left', 'All updates have been revealed.')
      const n = next.injects.findIndex((item) => item.id === inject.id) + 1
      await note(principal, found.slate, ctx, `Inject ${n}: ${inject.text}`, `Revealed inject ${n}.`)
      const opened = await deps.ideas.start(found.slate, await byOf(principal, deps), { prompt: inject.text.slice(0, IDEA_LIMITS.prompt), anonymous: true, replace: true, keepOpen: session.teamDrill, teamDrill: session.teamDrill })
      await deps.learn.sessions.own(session._id, opened?.round?.id)
      await deps.voting.timer(found.slate, 'start', { seconds: (EXERCISE_TEMPLATES[next.format] || {}).seconds || 300 })
      return view(await deps.learn.sessions.get(session._id), principal, ctx)
    })
  },
})

export const learnExerciseReveal = defineAction({
  id: 'learn.exercise.reveal',
  title: 'Reveal the round',
  description: 'The facilitator reveals the open private round: every idea goes on the slate as a note (without names), and a dot vote opens on the notes. Each person\'s ideas are counted for their credit first (counts only, never the words).',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotency: 'optional',
  replay: 'stored',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: path('/reveal'), operationId: 'revealExerciseRound' } },
  input: { type: 'object', properties: { ...where, ideaRoundId }, required: ['projectId', 'stepId'], additionalProperties: false },
  output: answerOutput,
  audit: { action: 'ideas.revealed', target: (input, output) => ({ type: 'slate', id: output?.session?.shareId || input.stepId }) },
  tool: { name: 'reveal_exercise_round', title: 'Reveal an exercise round', description: 'Reveal a running exercise\'s private round as notes and open a dot vote on them.' },
  async handler(principal, input, ctx) {
    const found = await stepOf(principal, input, ctx)
    const { deps } = ctx
    const session = await runOf(found, ctx)
    needFacilitator(principal, session, found.role)
    if (session.state === 'closed') throw problem(409, 'closed', 'This exercise has ended.')
    if (session.teamDrill && session.phase !== 'round') throw problem(409, 'wrong_phase', 'Wait for a new round before revealing responses.')
    const round = await guarded(() => tallyIdeas(session, found.slate, deps))
    if (!round) throw problem(409, 'no_round', 'There is no round to reveal. Start the exercise, or reveal the next inject.')
    const exerciseRoundId = expectedRound(session, input)
    if (exerciseRoundId && round.id !== exerciseRoundId)
      throw problem(409, 'wrong_update', 'A different private round is running on the slate.')
    if (session.teamDrill && (await deps.voting.read(found.slate._id))?.round?.status === 'open')
      throw problem(409, 'vote_in_progress', 'Finish the vote on the slate before revealing this update.')
    if (session.teamDrill && round.status !== 'revealed' && !round.ideas?.length)
      throw problem(409, 'missing_idea', 'Add at least one response before revealing the round.')
    const revealed = await ideasReveal.handler(principal, { shareId: found.slate.shareId }, {
      ...ctx, resource: found.slate, exerciseRoundId,
      async onIdeaClaim({ round, rev }) {
        await deps.learn.sessions.tally(session._id, 'ideas', round.id, ideaCounts(round), { rev })
        if (session.teamDrill && !round.ideas?.length)
          throw problem(409, 'missing_idea', 'Add at least one response before revealing the round.')
      },
    })
    return guarded(async () => {
      await tallyVotes(session, found.slate, deps)
      const slate = (await deps.learn.courses.slateById(found.slate._id)) || found.slate
      const vote = await deps.voting.start(slate, await byOf(principal, deps), { replace: true, keepOpen: session.teamDrill, teamDrill: session.teamDrill })
      const voting = await deps.learn.sessions.own(session._id, vote.round.id, { voteOn: revealed.round.noteIds || [] })
      return withChoices(voting, principal, found, ctx)
    })
  },
})

export const learnExerciseClose = defineAction({
  id: 'learn.exercise.close',
  title: 'End a group exercise',
  description: 'The facilitator ends the exercise. A team rehearsal credits those who submitted an idea or vote only if at least two people contributed and every update received a vote. In other exercises a card move also counts. Set debrief to add a note on the slate. Ending it again changes nothing.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:write',
  principals: ['person', 'agent'],
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  successStatus: 200,
  mounts: { ddp: true, http: { method: 'POST', path: path('/close'), operationId: 'closeExercise' } },
  input: { type: 'object', properties: { ...where, resolution:resolutionInput, debrief: { type: 'boolean', default: false, description: 'Add a debrief note to the slate.' } }, required: ['projectId', 'stepId'], additionalProperties: false },
  output: answerOutput,
  audit: { action: 'learn.exercise_closed', target: (input, output) => ({ type: 'project', id: output?.session?.projectId || input.projectId }), details: (_input, output) => ({ count: output?.session?.creditedCount ?? 0 }) },
  tool: { name: 'end_exercise', title: 'End a group exercise', description: 'End a running group exercise: participants who took part are credited with the step, and a debrief note can be added.' },
  async handler(principal, input, ctx) {
    const found = await stepOf(principal, input, ctx)
    // ending it again answers the run as it ended
    const session = (await settle(found, ctx)) || (await ctx.deps.learn.sessions.latest(found.slate._id, found.step.stepId))
    if (!session) throw problem(404, 'no_session', 'This exercise has not started. The facilitator starts it.')
    needFacilitator(principal, session, found.role)
    if (session.state === 'closed') return view(await recoverCredits(session, principal, ctx), principal, ctx)
    return guarded(async () => view(await closeRun(session, found, ctx, { by: principal.userId, principal, debrief: input.debrief === true, resolution: input.resolution }), principal, ctx))
  },
})

async function participantRun(principal, input, ctx, phase) {
  const found = await stepOf(principal, input, ctx)
  const session = await runOf(found, ctx)
  if (session.state === 'closed') throw problem(409, 'closed', 'This exercise has ended.')
  if (!session.participants?.[principal.userId]?.joinedAt) throw problem(403, 'join_first', 'Join the exercise first.')
  if (session.phase !== phase) throw problem(409, 'wrong_phase', phase === 'round' ? 'There is no open round right now. Wait for the facilitator.' : 'There is no vote right now. Wait for the facilitator to reveal the round.')
  return { found, session }
}

export const learnExerciseIdea = defineAction({
  id: 'learn.exercise.idea',
  title: 'Add an exercise idea',
  description: `A participant adds a private idea to the exercise's open round (or takes one back with remove): only they see it until the facilitator reveals the round. text is 1 to ${IDEA_LIMITS.text} characters. Join first.`,
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  idempotency: 'optional',
  successStatus: 200,
  changesNoSlate: true,
  mounts: { ddp: true, http: { method: 'POST', path: path('/ideas'), operationId: 'addExerciseIdea' } },
  input: { type: 'object', properties: { ...where, linkKey: linkKeyInput, ideaRoundId, text: { type: 'string', maxLength: 2000 }, remove: { type: 'string', minLength: 1, maxLength: 64 } }, required: ['projectId', 'stepId'], additionalProperties: false },
  output: { type: 'object', properties: { ...answerOutput.properties, ideaId: { type: ['string', 'null'] }, mine: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' } } } } }, required: ['session'] },
  audit: { off: 'a private idea stays its author\'s until the reveal', agentWrite: false },
  tool: { name: 'add_exercise_idea', title: 'Add an idea to an exercise', description: 'Add a private idea to a running exercise\'s round as a participant, or take one back.' },
  async handler(principal, input, ctx) {
    if (!input.remove && typeof input.text !== 'string') throw problem(400, 'invalid_request', 'Send the idea as text, or remove with the id of one of yours.')
    const { found, session } = await participantRun(principal, input, ctx, 'round')
    return guarded(async () => {
      const { doc, ideaId } = await ctx.deps.ideas.add(found.slate, { userId: principal.userId, agent: principal.kind === 'agent' }, { text: input.text, remove: input.remove || null, roundId: expectedRound(session, input) })
      await ctx.deps.learn.sessions.tally(session._id, 'ideas', doc.round.id, ideaCounts(doc.round), { rev: doc.rev })
      const mine = (doc.round.ideas || []).filter((idea) => idea.by === principal.userId).map((idea) => ({ id: idea.id, text: idea.text }))
      return { ...view(await ctx.deps.learn.sessions.get(session._id), principal, ctx), ideaId: ideaId ?? null, mine }
    })
  },
})

export const learnExerciseVote = defineAction({
  id: 'learn.exercise.vote',
  title: 'Vote in an exercise',
  description: 'A participant puts one of their dots on a revealed note in the exercise\'s vote, or takes one back (remove). The vote\'s own budget and rules. Join first.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'projects:read',
  principals: ['person', 'guest', 'agent'],
  idempotency: 'optional',
  successStatus: 200,
  changesNoSlate: true,
  mounts: { ddp: true, http: { method: 'POST', path: path('/votes'), operationId: 'castExerciseVote' } },
  input: { type: 'object', properties: { ...where, linkKey: linkKeyInput, noteId: { type: 'string', minLength: 1, maxLength: 128 }, remove: { type: 'boolean', default: false } }, required: ['projectId', 'stepId', 'noteId'], additionalProperties: false },
  output: answerOutput,
  audit: { off: 'a dot is anonymous', agentWrite: false },
  tool: { name: 'cast_exercise_vote', title: 'Vote in an exercise', description: 'Put a dot on a revealed note in a running exercise\'s vote as a participant, or take one back.' },
  async handler(principal, input, ctx) {
    const { found, session } = await participantRun(principal, input, ctx, 'vote')
    return guarded(async () => {
      const slate = (await ctx.deps.learn.courses.slateById(found.slate._id)) || found.slate
      let roundId
      if (session.teamDrill) {
        roundId = (await ctx.deps.voting.read(slate._id))?.round?.id
        if (!session.ownRounds?.includes(roundId) || !(await choiceIds(session, slate, ctx.deps)).has(input.noteId))
          throw problem(409, 'wrong_update', 'Vote on a response from the current update.')
      }
      const doc = await ctx.deps.voting.cast(slate, { userId: principal.userId, agent: principal.kind === 'agent' }, input.noteId, { roundId, remove: input.remove === true, noteExists: input.remove ? true : isVotable(slate, input.noteId) })
      if (session.teamDrill) await tallyVotes(session, slate, ctx.deps, { snapshot: doc })
      else await ctx.deps.learn.sessions.tally(session._id, 'votes', doc.round.id, voteCounts(doc.round))
      return withChoices(await ctx.deps.learn.sessions.get(session._id), principal, found, ctx)
    })
  },
})

export default [learnExerciseStart, learnExerciseJoin, learnExerciseGet, learnExerciseNext, learnExerciseReveal, learnExerciseClose, learnExerciseIdea, learnExerciseVote]
