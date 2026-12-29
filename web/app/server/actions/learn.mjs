// Knowledge checks (Slatebox Learn) on every surface: the canvas (Meteor methods over DDP), /api/v1, exec scripts,
// the MCP tools and the CLI. One set of rules for people and agents alike:
//   learn.startAttempt  anyone who may open the slate: their open attempt at a check, or a new one (n + 1)
//   learn.answer        the learner: where they put their chips, all at once, on the attempt's revision. Theirs
//                       alone: never on the board, never shown to anyone else
//   learn.submit        the learner: graded on the server with the answers from the key store, which never reach the
//                       learner. Answers the score ("3 of 4"), each question's marks and sentence; try again with
//                       learn.startAttempt
//   learn.attempts      the learner's own attempts; people who may edit the slate may list everyone's scores (never
//                       their placements)
//   learn.setKey, learn.getKey
//                       people who may edit the slate, and their agents: the check's answers, kept apart from the
//                       board (server/learn/keys.mjs) so no read of the slate carries them
// An attempt an agent started, answered or submitted says via 'agent': practice that never earns a certificate.
// The stores: server/learn/keys.mjs and server/learn/attempts.mjs (deps.learn); the engine grades (gradeQuiz).
import { validateWorkshop, gradeQuiz, readPlacements, readQuizKey, quizAnswerRule } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { boardIdInput, shareIdInput } from './slate-schemas.mjs'
import { slateTarget } from '../audit/action-specs.mjs'
import { MAIN_BOARD, firstBoard, slateAsBoard } from '../../imports/api/common/slate-boards.mjs'
import { forEqualWords } from '../../imports/api/common/learn/opaque-chips.mjs'
import { scoreText } from '../../imports/api/common/learn/quiz.mjs'
import { learnerOf } from '../learn/attempts.mjs'

const TOOLSET = 'learning'

const learnOf = (deps) => {
  if (!deps.learn?.keys || !deps.learn?.attempts) throw problem(501, 'not_available', 'Knowledge checks are not available on this server.')
  return deps.learn
}
const asProblem = (error) => (error?.name === 'LearnError' ? problem(error.status, error.code, error.message, error.details && { details: error.details, ...(error.details.retryAfter && { retryAfter: error.details.retryAfter }) }) : error)
// The engine's refusals are sentences: a learner's or an editor's input that does not fit the board.
const asInvalid = (fn) => {
  try { return fn() } catch (error) {
    if (error?.status) throw error
    throw problem(400, 'invalid_request', String(error?.message || 'That does not fit this knowledge check.').slice(0, 300))
  }
}
const viaOf = (principal) => (principal.kind === 'agent' ? 'agent' : 'app')

// Who may do what. need: 'take' (open the slate: anyone who may read it takes its checks) or 'edit'.
const loadFor = (need) => async (principal, input, ctx) => {
  let slate
  let canEdit
  if (principal.kind === 'person' || principal.kind === 'guest') {
    const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, { inPage: ctx.inPage === true })
    if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    slate = found.slate
    canEdit = Boolean(found.canEdit)
  } else {
    // (graded as it is stored, as a person's is above: what a reader is given has no reason beside its questions)
    const read = await loadSlate(false)(principal, input, ctx)
    slate = ctx.stored ?? read
    canEdit = Boolean(ctx.access?.canEdit)
  }
  ctx.access = { ...(ctx.access || {}), canEdit }
  if (need === 'edit' && !canEdit) throw problem(403, 'edit_role_required', 'Only people who can edit this slate read or change its answers.')
  return slate
}

// Round 2's question types: a timeline (place), an estimate, a ranking, a tree and a flow (slot). Their boards are
// answered on a line, in an order, in a tree or in slots, so they carry no quiz stages; their answers are kept here all
// the same, under the keyRef their answer rule names.
const ROUND2_TYPES = new Set(['place', 'estimate', 'rank', 'tree', 'slot'])

/**
 * The check: the board named (main by default), read by the engine, with its questions and its answer rule. With
 * keys: true (learn.setKey, learn.getKey) a round 2 board (an answer rule whose questions are place, estimate, rank,
 * tree or slot) counts too, quiz stages or none.
 */
function checkOf(slate, boardId = firstBoard(slate)?.id ?? MAIN_BOARD, { keys = false } = {}) {
  const record = slateAsBoard(slate, boardId)
  const stored = record?.creative?.model?.kind === 'workshop' ? record.creative.model.workshop : null
  if (!stored) throw problem(404, 'not_found', 'That slate has no board by that boardId (slates.get boards[]).')
  let board
  try { board = validateWorkshop(structuredClone(stored)) } catch { throw problem(409, 'board_unreadable', 'That board could not be read.') }
  const rule = quizAnswerRule(board)
  const round2 = keys && rule?.questions?.length && rule.questions.every((q) => ROUND2_TYPES.has(q.type))
  if ((!board.quiz && !round2) || !rule) throw problem(409, 'not_a_check', 'That board is not a knowledge check: it has no questions and answer rule.')
  return { board, rule, boardId }
}

const attemptView = (doc, slate) => ({
  attemptId: doc._id,
  shareId: slate.shareId,
  boardId: doc.boardId,
  n: doc.n,
  state: doc.state,
  rev: doc.rev,
  via: doc.via,
  placements: doc.placements ?? [],
  score: doc.score ?? null,
  max: doc.max ?? null,
  scoreText: doc.state === 'submitted' ? scoreText(doc.score, doc.max) : null,
  perQuestion: doc.perQuestion ?? null,
  startedAt: doc.startedAt ? new Date(doc.startedAt).toISOString() : null,
  submittedAt: doc.submittedAt ? new Date(doc.submittedAt).toISOString() : null,
})

const placementSchema = {
  type: 'object',
  properties: {
    cardId: { type: 'string', maxLength: 64, description: 'An answer chip (a card of the check).' },
    laneId: { type: 'string', maxLength: 64, description: 'The column it is in: one of its question\'s columns, or the tray (not answered).' },
    index: { type: 'integer', minimum: 0, maximum: 24, description: 'Its place in that column, from 0.' },
  },
  required: ['cardId', 'laneId'],
  additionalProperties: false,
}
const questionResult = {
  type: 'object',
  properties: {
    qid: { type: 'string' },
    type: { type: 'string', enum: ['single', 'multi', 'truefalse', 'order', 'match', 'sort'] },
    correct: { type: 'boolean' },
    points: { type: 'integer' },
    max: { type: 'integer' },
    sentence: { type: 'string', description: 'What the learner is told: right or not quite, and the author\'s explanation. Never the answer.' },
    marks: { type: 'object', additionalProperties: { type: 'boolean' }, description: 'Each placed chip: right (true) or not (false), drawn as a green or red ring on the learner\'s own view.' },
  },
  required: ['qid', 'type', 'correct', 'points', 'max', 'sentence', 'marks'],
}
const attemptOutput = {
  type: 'object',
  properties: {
    attemptId: { type: 'string' },
    shareId: { type: 'string' },
    boardId: { type: 'string' },
    n: { type: 'integer', description: 'Which attempt this is: 1 for the first, n + 1 for each try again.' },
    state: { type: 'string', enum: ['open', 'submitted'] },
    rev: { type: 'integer', description: 'The attempt\'s revision: learn.answer names it.' },
    via: { type: 'string', enum: ['app', 'agent'], description: 'agent once an agent touched it: practice, never a certificate.' },
    placements: { type: 'array', items: placementSchema, description: 'Where you put your chips. Yours alone.' },
    score: { type: ['integer', 'null'] },
    max: { type: ['integer', 'null'] },
    scoreText: { type: ['string', 'null'], description: 'The score as the board says it, such as "3 of 4".' },
    perQuestion: { type: ['array', 'null'], items: questionResult },
    startedAt: { type: ['string', 'null'] },
    submittedAt: { type: ['string', 'null'] },
  },
  required: ['attemptId', 'shareId', 'boardId', 'n', 'state', 'rev', 'via', 'placements', 'score', 'max', 'scoreText', 'perQuestion'],
}
const onCheck = (more = {}, required = []) => ({
  type: 'object',
  properties: { shareId: shareIdInput, boardId: boardIdInput, ...more },
  required: ['shareId', ...required],
  additionalProperties: false,
})

export const learnStartAttempt = defineAction({
  id: 'learn.startAttempt',
  title: 'Start a knowledge check',
  description:
    'Start (or carry on) a knowledge check on a slate: your open attempt at it, or a new one when your last was submitted (n + 1, a try again). You answer with learn.answer and get your score with learn.submit. An attempt an agent starts or answers is practice: it never earns a certificate. Anyone who may open the slate takes its checks.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  replay: 'rerun',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/checks/attempts', operationId: 'startCheckAttempt' } },
  input: onCheck(),
  output: attemptOutput,
  successStatus: 200,
  load: loadFor('take'),
  audit: { off: 'a learner\'s own attempt at a knowledge check: their practice, kept to themselves', agentWrite: false },
  tool: { name: 'start_check_attempt', title: 'Start a knowledge check', description: 'Start or carry on a knowledge check on a slate (a quiz board): your open attempt, or a new one after a submitted attempt.' },
  async handler(principal, input, { deps, resource: slate }) {
    const { boardId } = checkOf(slate, input.boardId)
    try {
      const doc = await learnOf(deps).attempts.start(slate, boardId, learnerOf(principal), { via: viaOf(principal) })
      return attemptView(doc, slate)
    } catch (error) { throw asProblem(error) }
  },
})

export const learnAnswer = defineAction({
  id: 'learn.answer',
  title: 'Answer a knowledge check',
  description:
    'Say where your answer chips are in your open attempt: every chip you placed, each in one of its question\'s columns (or back in the tray), with its place in that column. It replaces your placements, on the attempt\'s revision (rev): a stale rev is refused with 409 stale. Your placements are yours alone: the board everyone sees does not move.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotency: 'optional',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/checks/attempts/{attemptId}/answers', operationId: 'answerCheck' } },
  input: onCheck({
    attemptId: { type: 'string', minLength: 1, maxLength: 64 },
    rev: { type: 'integer', minimum: 1, description: 'The attempt\'s revision you answered on (learn.startAttempt or the last learn.answer).' },
    placements: { type: 'array', maxItems: 24, items: placementSchema },
  }, ['attemptId', 'rev', 'placements']),
  output: attemptOutput,
  successStatus: 200,
  load: loadFor('take'),
  audit: { off: 'a learner\'s own answers: kept to themselves, never logged', agentWrite: false },
  tool: { name: 'answer_check', title: 'Answer a knowledge check', description: 'Place answer chips in a knowledge check attempt: each chip in one of its question\'s columns.' },
  async handler(principal, input, { deps, resource: slate }) {
    const { board, boardId } = checkOf(slate, input.boardId)
    try {
      const learner = learnerOf(principal)
      const store = learnOf(deps).attempts
      const doc = await store.answer(slate, learner, { attemptId: input.attemptId, boardId, rev: input.rev, placements: input.placements, via: viaOf(principal) },
        (placements) => asInvalid(() => readPlacements(board, placements)))
      return attemptView(doc, slate)
    } catch (error) { throw asProblem(error) }
  },
})

export const learnSubmit = defineAction({
  id: 'learn.submit',
  title: 'Submit a knowledge check',
  description:
    'Submit your open attempt: it is graded on the server against the check\'s answers, which you never receive. Answers your score (scoreText, such as "3 of 4") and, for each question, whether it is right, its points, the chips that are right or not (marks) and a sentence with the author\'s explanation, never the right answer. Submitting again answers the same result. To try again, learn.startAttempt opens attempt n + 1.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/checks/attempts/{attemptId}/submit', operationId: 'submitCheck' } },
  input: onCheck({ attemptId: { type: 'string', minLength: 1, maxLength: 64 } }, ['attemptId']),
  output: {
    ...attemptOutput,
    properties: {
      ...attemptOutput.properties,
      retry: { type: 'boolean', description: 'true: start a new attempt to try again.' },
      credential: {
        type: 'object',
        description: 'Present when this submit finished a course and earned its certificate just now: its id and the address anyone checks it at (/verify/<id>).',
        properties: { certificateId: { type: 'string' }, verifyUrl: { type: 'string' }, expiresAt: { type: ['string', 'null'] } },
      },
    },
  },
  successStatus: 200,
  load: loadFor('take'),
  audit: { off: 'a learner\'s own score at a knowledge check: kept to themselves (Learn U4 records certificates)', agentWrite: false },
  tool: { name: 'submit_check', title: 'Submit a knowledge check', description: 'Submit a knowledge check attempt: graded on the server; answers the score, each question\'s marks and a sentence. Never the answers.' },
  async handler(principal, input, { deps, resource: slate }) {
    const { board, rule, boardId } = checkOf(slate, input.boardId)
    const learn = learnOf(deps)
    try {
      const { doc } = await learn.attempts.submit(slate, learnerOf(principal), { attemptId: input.attemptId, boardId, via: viaOf(principal) }, async (attempt) => {
        const { keys, rev } = await learn.keys.boardKeys(slate._id, boardId)
        const missing = rule.questions.filter((question) => !keys[question.keyRef])
        if (missing.length) throw problem(409, 'no_key', 'This check has no answers kept for ' + missing.length + (missing.length === 1 ? ' question' : ' questions') + ' yet. Ask someone who can edit the slate to set them.')
        const grade = asInvalid(() => gradeQuiz(board, attempt.placements ?? [], forEqualWords(board, keys, attempt.placements)))
        return { ...grade, keyRev: rev }
      })
      // a check that is a course step counts toward the learner's progress (Learn U3)
      const after = await learn.courses?.afterSubmit(slate, principal)
      const earned = after?.credential?.issuedNow ? after.credential : null
      return { ...attemptView(doc, slate), retry: true, ...(earned && { credential: { certificateId: earned.certificateId, verifyUrl: earned.verifyUrl, expiresAt: earned.expiresAt } }) }
    } catch (error) { throw asProblem(error) }
  },
})

export const learnAttempts = defineAction({
  id: 'learn.attempts',
  title: 'Knowledge check attempts',
  description:
    'Your attempts at a knowledge check on a slate, first to last, with their scores. everyone: true (people who can edit the slate) lists every learner\'s attempts, scores only: never anyone\'s placements.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'slates:read',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/checks/attempts', operationId: 'listCheckAttempts' } },
  input: onCheck({ everyone: { type: 'boolean', default: false, description: 'Every learner\'s scores (people who can edit the slate).' } }),
  output: {
    type: 'object',
    properties: {
      shareId: { type: 'string' },
      boardId: { type: 'string' },
      attempts: { type: 'array', items: attemptOutput, description: 'Yours, with your placements.' },
      everyone: {
        type: ['array', 'null'],
        description: 'With everyone: true, every learner\'s attempts: scores only.',
        items: {
          type: 'object',
          properties: {
            learner: { type: 'object', properties: { userId: { type: ['string', 'null'] }, guest: { type: 'boolean' } } },
            n: { type: 'integer' }, state: { type: 'string' }, via: { type: 'string' },
            score: { type: ['integer', 'null'] }, max: { type: ['integer', 'null'] }, submittedAt: { type: ['string', 'null'] },
          },
        },
      },
    },
    required: ['shareId', 'boardId', 'attempts', 'everyone'],
  },
  load: loadFor('take'),
  tool: { name: 'list_check_attempts', title: 'List knowledge check attempts', description: 'List your attempts at a knowledge check with their scores; editors may list every learner\'s scores.' },
  async handler(principal, input, ctx) {
    const { deps, resource: slate } = ctx
    const { boardId } = checkOf(slate, input.boardId)
    const store = learnOf(deps).attempts
    if (input.everyone && !ctx.access?.canEdit) throw problem(403, 'edit_role_required', 'Only people who can edit this slate see everyone\'s scores.')
    try {
      const mine = await store.mine(slate._id, boardId, learnerOf(principal))
      const all = input.everyone ? await store.everyone(slate._id, boardId) : null
      return {
        shareId: slate.shareId,
        boardId,
        attempts: mine.map((doc) => attemptView(doc, slate)),
        everyone: all && all.map((doc) => ({
          learner: { userId: doc.userId ?? null, guest: Boolean(doc.guestId) }, n: doc.n, state: doc.state, via: doc.via,
          score: doc.score ?? null, max: doc.max ?? null, submittedAt: doc.submittedAt ? new Date(doc.submittedAt).toISOString() : null,
        })),
      }
    } catch (error) { throw asProblem(error) }
  },
})

const keyEntry = {
  type: 'object',
  description: 'One question\'s answer: { lane } (single, truefalse), { lanes } (multi: the right columns; sort: { chipId: laneId }, each chip\'s group), { order: chip ids first to last } (order, rank) or { pairs: { chipId: laneId } } (match); a timeline\'s { at: { chipId: value }, tolerance?: { full, half } }, an estimate\'s { value, tolerance?: { kind: ratio | abs, full, half } }, a tree\'s { parent: { cardId: parentId } }, a flow\'s { slot: { slotId: cardId }, captions?: { slotId: words shown after checking } }.',
  properties: {
    lane: { type: 'string', maxLength: 64 },
    lanes: { anyOf: [{ type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 5 }, { type: 'object', additionalProperties: { type: 'string', maxLength: 64 }, maxProperties: 8 }] },
    order: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 8 },
    pairs: { type: 'object', additionalProperties: { type: 'string', maxLength: 64 } },
    at: { type: 'object', additionalProperties: { type: 'number' }, maxProperties: 12 },
    value: { type: 'number' },
    tolerance: { type: 'object', properties: { kind: { type: 'string', enum: ['ratio', 'abs'] }, full: { type: 'number', minimum: 0 }, half: { type: 'number', minimum: 0 } }, required: ['full', 'half'], additionalProperties: false },
    parent: { type: 'object', additionalProperties: { type: ['string', 'null'], maxLength: 64 }, maxProperties: 40 },
    slot: { type: 'object', additionalProperties: { type: 'string', maxLength: 64 }, maxProperties: 6 },
    captions: { type: 'object', additionalProperties: { type: 'string', maxLength: 160 }, maxProperties: 6 },
  },
  additionalProperties: false,
}
const keyOutput = {
  type: 'object',
  properties: {
    shareId: { type: 'string' },
    boardId: { type: 'string' },
    keyRefs: { type: 'array', items: { type: 'string' }, description: 'The questions\' keyRefs that have an answer kept.' },
    missing: { type: 'array', items: { type: 'string' }, description: 'The keyRefs the answer rule names with no answer kept yet: the check can\'t be submitted until they are set.' },
    rev: { type: 'integer' },
  },
  required: ['shareId', 'boardId', 'keyRefs', 'missing', 'rev'],
}
const keySummary = (slate, boardId, rule, keys, rev) => ({
  shareId: slate.shareId, boardId, keyRefs: Object.keys(keys).sort(), missing: rule.questions.map((q) => q.keyRef).filter((ref) => !keys[ref]), rev,
})

export const learnSetKey = defineAction({
  id: 'learn.setKey',
  title: 'Set a knowledge check\'s answers',
  description:
    'Set the answers of a knowledge check, by the keyRef its answer rule names for each question. They are kept apart from the board, so no read of the slate (the board, exports, the library, versions) carries them; learn.submit grades with them on the server. Each answer is checked against its question: { lane } for single and truefalse, { lanes } for multi, { order } for order (every chip, first to last), { pairs } for match, { lanes: { chipId: laneId } } for sort (the group of every chip); for a timeline { at, tolerance? }, an estimate { value, tolerance? }, a ranking { order }, a tree { parent } and a flow { slot, captions? }. null takes an answer away. Needs edit access.',
  toolset: TOOLSET,
  kind: 'write',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  changesNoSlate: true,
  idempotent: true,
  idempotency: 'optional',
  replay: 'rerun',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/checks/key', operationId: 'setCheckKey' } },
  input: onCheck({ keys: { type: 'object', additionalProperties: { anyOf: [keyEntry, { type: 'null' }] }, description: 'Answers by keyRef.' } }, ['keys']),
  output: keyOutput,
  successStatus: 200,
  load: loadFor('edit'),
  audit: { action: 'learn.keySet', target: slateTarget },
  // destructiveHint true (reviewed with the OpenAI rescan, 2026-12-04): answers sent replace the kept ones and null
  // removes one, which changes how learners are graded.
  tool: { name: 'set_check_key', title: 'Set a knowledge check\'s answers', description: 'Set the answers of a knowledge check (kept apart from the board; only editors read them). Answers sent replace the kept ones; null removes one.', annotations: { destructiveHint: true } },
  async handler(principal, input, { deps, resource: slate }) {
    const { board, rule, boardId } = checkOf(slate, input.boardId, { keys: true })
    const given = input.keys || {}
    const clear = Object.keys(given).filter((ref) => given[ref] === null)
    const read = asInvalid(() => readQuizKey(board, Object.fromEntries(Object.entries(given).filter(([, entry]) => entry !== null))))
    for (const ref of clear) if (!rule.questions.some((q) => q.keyRef === ref)) throw problem(400, 'invalid_request', 'No question on this board keeps its answer under ' + ref + '.')
    try {
      const { keys, rev } = await learnOf(deps).keys.set(slate._id, boardId, { ...read, ...Object.fromEntries(clear.map((ref) => [ref, null])) }, { by: principal.userId ?? null })
      return keySummary(slate, boardId, rule, keys, rev)
    } catch (error) { throw asProblem(error) }
  },
})

export const learnGetKey = defineAction({
  id: 'learn.getKey',
  title: 'Read a knowledge check\'s answers',
  description: 'Read the answers of a knowledge check, by keyRef, and which questions have none yet. Only people who can edit the slate, and their agents.',
  toolset: TOOLSET,
  kind: 'read',
  scope: 'slates:write',
  principals: ['person', 'guest', 'agent'],
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/checks/key', operationId: 'getCheckKey' } },
  input: onCheck(),
  output: { ...keyOutput, properties: { ...keyOutput.properties, keys: { type: 'object', additionalProperties: keyEntry } }, required: [...keyOutput.required, 'keys'] },
  load: loadFor('edit'),
  tool: { name: 'get_check_key', title: 'Read a knowledge check\'s answers', description: 'Read the answers of a knowledge check (editors only).' },
  async handler(_principal, input, { deps, resource: slate }) {
    const { rule, boardId } = checkOf(slate, input.boardId, { keys: true })
    try {
      const { keys, rev } = await learnOf(deps).keys.boardKeys(slate._id, boardId)
      return { ...keySummary(slate, boardId, rule, keys, rev), keys }
    } catch (error) { throw asProblem(error) }
  },
})

export default [learnStartAttempt, learnAnswer, learnSubmit, learnAttempts, learnSetKey, learnGetKey]
