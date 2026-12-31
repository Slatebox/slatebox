// Join by phone, what a room draws on its slate, on every surface (DDP, /api/v1, exec, MCP, the CLI). Phones never
// write to a slate: only these host actions do, each one save through the save core (applyToCanvas), credited to the
// host as "Audience results" (a reveal), "Join card" or "Ask the room".
//
//   rooms.ask, rooms.asks, rooms.removeAsk
//                  Ask the room: a step of the slate's presentation becomes a poll, rating or pace check. Two notes
//                  on that step (the question card, an empty results area); the activity is kept with the slate as
//                  data (server/rooms/asks.mjs). Opening it in a room: rooms.openActivity with askId.
//   rooms.showJoinCard
//                  the join card on a step: the QR (a PNG the server draws and stores), the short link and the
//                  typed code beside it. Needs the code and link rooms.open or rooms.rotateCode answered (only
//                  their hashes are kept). rooms.rotateCode draws it again with the new code.
//   rooms.reveal   claim (twice at once draws once), count every answer again, lay it out
//                  (imports/api/common/rooms/layout.mjs: bars from rectangle and label notes, or the questions as a
//                  list), one save, finish (phones and followers see the same result).
//   rooms.people, rooms.questions
//                  the host's panel: who is in (by nickname, when the room names seats) and the question queue.
//
// All refuse with ROOMS_OFF while the switch is off (index.mjs roomsGate).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { applyToCanvas } from './slate-operations.mjs'
import { ASK_CARD, JOIN_CARD, RESULTS_AREA, askCardHeight, askCardPlan, askPanelId, boxOf, clearSpot, joinCardPlan, placeBeside, questionsPlan, removeNotes, resultsPlan, resultsPrefix, revealedAreaChanges } from '../../imports/api/common/rooms/layout.mjs'
import { boardBoxes } from '../../imports/api/common/slate-boards.mjs'
import { boardRoom } from '../board-room.mjs'
import { POLL_OPTIONS, OPTION_TEXT_MAX, QUESTION_TEXT_MAX, askOf } from '../../imports/api/common/rooms/activity.mjs'
import { addToStep, deckFor, stepBox, stepHolding } from '../rooms/steps.mjs'
import { qrPng, shortLinkOf } from '../rooms/join-card.mjs'

const TOOLSET = 'presenting'
const ROOM_ID = { type: 'string', pattern: '^[A-Za-z0-9_-]{8,64}$', description: 'The room, as rooms.open answered.' }
const DRAWS = 'the save core records the slate edit (server/audit/slate-entries.mjs)'
const host = { toolset: TOOLSET, principals: ['person', 'agent'] }
// These change the slate: a repeat runs again (a reveal twice draws once; a card drawn again replaces itself).
const slateWrite = { ...host, kind: 'write', scope: 'slates:write', idempotency: 'optional', replay: 'rerun', audit: { inside: DRAWS } }
const read = { ...host, kind: 'read', scope: 'slates:read' }

const roomsOf = (deps) => {
  if (!deps.rooms) throw problem(501, 'not_available', 'Join by phone is not available on this server.')
  return deps.rooms
}
const asksOf = (deps) => {
  if (!deps.roomAsks) throw problem(501, 'not_available', 'Ask the room is not available on this server.')
  return deps.roomAsks
}
const asProblem = (error) =>
  error?.name === 'RoomError'
    ? problem(error.status, error.code, error.message, error.details && { details: error.details, ...(error.details.retryAfter && { retryAfter: error.details.retryAfter }) })
    : error
const call = async (fn) => {
  try {
    return await fn()
  } catch (error) {
    throw asProblem(error)
  }
}
const poke = (deps, roomId) => deps.roomFeeds?.poke?.(roomId)

/**
 * What a drawing must not cover: every note on the slate (less `without`, the ones it replaces) and the room each
 * board keeps (a board's lanes are drawn by the page from its model, so they are not among the stored notes).
 */
export function takenOn(slate, { without = [] } = {}) {
  const skip = new Set(without.map(String))
  const notes = (slate?.nodes || []).filter((node) => !skip.has(String(node?.options?.id))).map((node) => boxOf([node])).filter(Boolean)
  let boards = []
  try { boards = boardBoxes(slate, boardRoom) } catch { /* a board whose room cannot be read is left out */ }
  return [...notes, ...boards]
}

/** The slate, for someone who may edit (present) it: a person by their access, an agent by its token's. */
export async function editableSlate(principal, shareId, ctx) {
  if (principal.kind === 'person') {
    const found = await ctx.deps.resolveSlateForUser(shareId, principal.userId, { inPage: ctx.inPage === true })
    if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    if (!found.canEdit) throw problem(403, 'edit_role_required', 'Only people who can edit or present this slate draw on it.')
    return found.slate
  }
  return loadSlate(true)(principal, { shareId }, ctx)
}

// A room's slate, for its host: the room first (only its host gets past), then the slate as they may edit it.
const loadRoomSlate = async (principal, input, ctx) => {
  const room = await call(() => roomsOf(ctx.deps).hostRoom(input.roomId, principal.userId))
  ctx.room = room
  return editableSlate(principal, room.shareId, ctx)
}

// One save of a plan on the slate as read (adding notes never conflicts), by the host.
const save = (principal, slate, ctx, { message, operations }, userMessage, source = 'operations') =>
  applyToCanvas(principal, { shareId: slate.shareId, plan: { message, operations }, userMessage, expectedRevision: slate.revision ?? 0 }, { ...ctx, resource: slate, mode: 'save', idempotencyKey: null, source })

// ── The join card ──────────────────────────────────────────────────────────────────────────────────────────

/**
 * Draws (or draws again) a room's join card on a step: the QR picture stored, one save adding the card and taking
 * the last one off, the step's notes joined. → { noteIds, stepIndex }.
 */
export async function drawJoinCard(principal, ctx, { room, slate, code, link, stepIndex = 0 }) {
  const { deps } = ctx
  if (!deps.photos?.store) throw problem(501, 'not_available', 'This server cannot store the join card\'s QR picture.')
  const rooms = roomsOf(deps)
  const previous = room.card || null
  const deck = await deckFor(deps, principal, slate)
  const png = await qrPng(link)
  const stored = await deps.photos.store({ userId: principal.userId, bytes: png.bytes, type: png.type, ext: png.ext })
  const plan = joinCardPlan({
    roomId: room._id,
    code,
    shortLink: shortLinkOf(link),
    qr: { url: stored.url, width: png.width, height: png.height },
    // Drawn again on the same step: where it was. Else beside the step's own notes, on free space.
    at: (previous?.stepIndex === stepIndex && boxOf(slate.nodes || [], previous.noteIds))
      || clearSpot(placeBeside(slate.nodes || [], stepBox(slate, deck, stepIndex, { without: previous?.noteIds || [] })), JOIN_CARD, takenOn(slate, { without: previous?.noteIds || [] })),
    nodes: slate.nodes || [],
  })
  // The card drawn before goes in the same save (its ids are the same: they are taken off, then added again).
  const operations = [...removeNotes(slate.nodes, previous?.noteIds || []), ...plan.operations]
  try {
    await save(principal, slate, ctx, { message: plan.message, operations }, 'Join card')
  } catch (error) {
    await Promise.resolve(deps.photos.remove?.(stored.key)).catch(() => {})
    throw error
  }
  await addToStep(deps, { slate, deck, stepIndex, add: plan.noteIds })
  // Drawn on another step than before: the step it left lets go of its ids.
  if (previous && previous.stepIndex !== stepIndex) await addToStep(deps, { slate, deck: await deckFor(deps, principal, slate), stepIndex: previous.stepIndex, remove: plan.noteIds })
  await rooms.setCard(room._id, { noteIds: plan.noteIds, stepIndex, pictureKey: stored.key })
  if (previous?.pictureKey && previous.pictureKey !== stored.key) await Promise.resolve(deps.photos.removeAtOnce?.(previous.pictureKey)).catch(() => {})
  return { noteIds: plan.noteIds, stepIndex }
}

const joinWays = {
  code: { type: 'string', maxLength: 20, description: 'The short code, as rooms.open or rooms.rotateCode answered it (K7Q-4MZ).' },
  link: { type: 'string', maxLength: 500, description: 'The QR link they answered with it (…/j/CODE#k=…).' },
}

export const roomsShowJoinCard = defineAction({
  ...slateWrite,
  id: 'rooms.showJoinCard',
  title: 'Show the join card',
  description:
    'Draw a room\'s join card on its slate, as native notes on a step of the presentation (the first step unless you name one): the QR code, the short link and the typed code in large letters beside it. Send the code and link rooms.open (or rooms.rotateCode) answered: the server keeps only their hashes, so 409 stale_code when they are not the room\'s current ones. Drawing it again (on another step too) replaces the card; rooms.rotateCode draws it again with the new code.',
  mounts: { ddp: true, http: { method: 'POST', path: '/rooms/{roomId}/join-card', operationId: 'showRoomJoinCard' } },
  input: {
    type: 'object',
    properties: { roomId: ROOM_ID, ...joinWays, stepIndex: { type: 'integer', minimum: 0, maximum: 999, description: 'The presentation step it goes on (0, the first, by default).' } },
    required: ['roomId', 'code', 'link'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: { roomId: { type: 'string' }, stepIndex: { type: 'integer' }, noteIds: { type: 'array', items: { type: 'string' } } },
    required: ['roomId', 'stepIndex', 'noteIds'],
  },
  load: loadRoomSlate,
  tool: { name: 'show_room_join_card', title: 'Show the join card', description: 'Draw a Join by phone room\'s QR code and typed code on a step of its slate, as notes.' },
  async handler(principal, input, ctx) {
    const { deps, resource: slate } = ctx
    const checked = await call(() => roomsOf(deps).checkJoinWay(input.roomId, principal.userId, input.code, input.link))
    const drawn = await call(() => drawJoinCard(principal, ctx, { room: checked.room, slate, code: input.code.trim().toUpperCase(), link: input.link, stepIndex: input.stepIndex ?? 0 }))
    return { roomId: input.roomId, ...drawn }
  },
})

// ── Ask the room ───────────────────────────────────────────────────────────────────────────────────────────

const publicPartInput = {
  type: 'object',
  properties: {
    question: { type: 'string', maxLength: QUESTION_TEXT_MAX },
    options: { type: 'array', minItems: POLL_OPTIONS.min, maxItems: POLL_OPTIONS.max, items: { type: 'string', maxLength: OPTION_TEXT_MAX } },
    multi: { type: 'boolean', description: 'A poll where people may pick more than one option.' },
    low: { type: 'string', maxLength: 40, description: 'A rating: what 1 means.' },
    high: { type: 'string', maxLength: 40, description: 'A rating: what 5 means.' },
  },
  additionalProperties: false,
}
const askView = {
  type: 'object',
  properties: {
    askId: { type: 'string', description: 'Open it in a room with rooms.openActivity askId.' },
    stepIndex: { type: 'integer' },
    kind: { type: 'string' },
    publicPart: { type: 'object' },
    noteIds: { type: 'object', properties: { card: { type: 'string' }, results: { type: 'string' } } },
    createdAt: { type: 'number' },
  },
  required: ['askId', 'stepIndex', 'kind', 'publicPart', 'noteIds'],
}
const loadEditable = async (principal, input, ctx) => editableSlate(principal, input.shareId, ctx)
// Anyone who may open the slate sees which steps ask the room something.
const loadReadable = async (principal, input, ctx) => {
  if (principal.kind !== 'person') return loadSlate(false)(principal, input, ctx)
  const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, { inPage: ctx.inPage === true })
  if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
  return found.slate
}

export const roomsAsk = defineAction({
  ...slateWrite,
  id: 'rooms.ask',
  title: 'Ask the room',
  description:
    'Turn a step of a slate\'s presentation into a question for the room: a poll (2 to 10 options), a rating (1 to 5) or a pace check. Adds two notes on that step, the question card and an empty results area, and keeps the question with the slate. Open it in a room with rooms.openActivity askId (the presenter\'s screen opens it on that step); rooms.reveal draws the results into the area. Needs edit access.',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/room-asks', operationId: 'askTheRoom' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      stepIndex: { type: 'integer', minimum: 0, maximum: 999, description: 'The presentation step (0 is the first).' },
      kind: { type: 'string', enum: ['poll', 'rating', 'pulse'] },
      publicPart: publicPartInput,
    },
    required: ['shareId', 'kind'],
    additionalProperties: false,
  },
  output: askView,
  load: loadEditable,
  tool: { name: 'ask_the_room', title: 'Ask the room', description: 'Make a step of a slate\'s presentation a poll, rating or pace check people answer from their phones.' },
  async handler(principal, input, ctx) {
    const { deps, resource: slate } = ctx
    const asks = asksOf(deps)
    const ask = await call(() => asks.check({ stepIndex: input.stepIndex ?? 0, kind: input.kind, publicPart: input.publicPart || {} }))
    const deck = await deckFor(deps, principal, slate)
    const box = stepBox(slate, deck, ask.stepIndex)
    // Under the step's notes, so the step frames the question with them; on free space (never over a board's
    // lanes or another note: the nearest clear spot).
    const wanted = box ? { x: Math.round(box.x), y: Math.round(box.y + box.height + 60) } : placeBeside(slate.nodes || [])
    const at = clearSpot(wanted, { width: ASK_CARD.width, height: askCardHeight(ask.kind, ask.publicPart) + ASK_CARD.gap + RESULTS_AREA.height }, takenOn(slate))
    const plan = askCardPlan({ askId: ask.askId, kind: ask.kind, publicPart: ask.publicPart, at, nodes: slate.nodes || [] })
    await save(principal, slate, ctx, plan, 'Ask the room')
    await addToStep(deps, { slate, deck, stepIndex: ask.stepIndex, add: plan.noteIds })
    return call(() => asks.add(slate, ask, { noteIds: plan.ids, by: principal.userId }))
  },
})

export const roomsAsks = defineAction({
  ...read,
  id: 'rooms.asks',
  title: 'List Ask the room steps',
  description: 'The steps of a slate\'s presentation that ask the room something (rooms.ask): kind, step and what the phones see, and how many steps your presentation has. Never an answer.',
  mounts: { ddp: true, http: { method: 'GET', path: '/slates/{shareId}/room-asks', operationId: 'listRoomAsks' } },
  input: { type: 'object', properties: { shareId: shareIdInput }, required: ['shareId'], additionalProperties: false },
  output: {
    type: 'object',
    properties: { asks: { type: 'array', items: askView }, steps: { type: 'integer', description: 'How many steps your presentation of the slate has (0: none yet).' } },
    required: ['asks', 'steps'],
  },
  load: loadReadable,
  tool: { name: 'list_room_asks', title: 'List questions for the room', description: 'List the steps of a slate\'s presentation that ask the room a poll, rating or pace check.' },
  async handler(principal, _input, { deps, resource: slate }) {
    const deck = await deckFor(deps, principal, slate)
    // The step that shows each question now: a deck made after the ask places it where its notes fell.
    const asks = (await asksOf(deps).list(slate._id)).map((ask) => ({ ...ask, stepIndex: stepHolding(deck, [ask.noteIds?.card, ask.noteIds?.results], ask.stepIndex) }))
    return { asks, steps: deck?.viewpoints?.length || 0 }
  },
})

export const roomsRemoveAsk = defineAction({
  ...slateWrite,
  id: 'rooms.removeAsk',
  title: 'Remove Ask the room',
  description: 'Take a question for the room off a slate: its question card and results area go too (results already revealed stay as notes). Needs edit access.',
  mounts: { ddp: true, http: { method: 'POST', path: '/slates/{shareId}/room-asks/{askId}/remove', operationId: 'removeRoomAsk' } },
  input: { type: 'object', properties: { shareId: shareIdInput, askId: { type: 'string', pattern: '^[A-Za-z0-9_-]{8,64}$' } }, required: ['shareId', 'askId'], additionalProperties: false },
  output: { type: 'object', properties: { removed: { type: 'boolean' } }, required: ['removed'] },
  load: loadEditable,
  // destructiveHint true (tool-hint audit, 2026-12-08): the question card and results area go, and answers not yet
  // revealed go with them. The exec gate is unchanged.
  tool: { name: 'remove_room_ask', title: 'Remove Ask the room', description: 'Take a poll, rating or pace check for the room off a slate, with its question card and results area (results not yet revealed are lost).', annotations: { destructiveHint: true } },
  async handler(principal, input, ctx) {
    const { deps, resource: slate } = ctx
    const asks = asksOf(deps)
    const ask = await asks.get(slate._id, input.askId)
    if (!ask) return { removed: false }
    const operations = removeNotes(slate.nodes, [askPanelId(ask.askId), ask.noteIds.card, ask.noteIds.results])
    if (operations.length) await save(principal, slate, ctx, { message: 'Removed a question for the room.', operations }, 'Ask the room')
    return { removed: await asks.remove(slate._id, input.askId) }
  },
})

// ── Reveal ─────────────────────────────────────────────────────────────────────────────────────────────────

const resultsView = {
  type: ['object', 'null'],
  properties: {
    responders: { type: 'integer' },
    rows: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, count: { type: 'integer' }, percent: { type: 'integer' } } } },
    average: { type: ['number', 'null'] },
  },
}

async function revealActivity(principal, ctx) {
  const { deps, resource: slate, room: stored } = ctx
  const rooms = roomsOf(deps)
  const claim = await call(() => rooms.claimReveal(stored._id, principal.userId))
  const { activity } = claim
  if (!claim.claimed) return { room: claim.room, results: claim.results, noteIds: activity.noteIds || [], drawn: false }
  let room
  let plan
  try {
    const ask = deps.roomAsks ? await deps.roomAsks.get(slate._id, askOf(activity)) : null
    // What an earlier reveal of the same question drew (in this room, or in one before it: opened again, the activity
    // starts with no noteIds) is taken off in the same save, so the bars are drawn again in place, never twice.
    const prefix = resultsPrefix(askOf(activity))
    const before = [...new Set([...(activity.noteIds || []), ...(slate.nodes || []).map((node) => String(node?.options?.id ?? '')).filter((id) => id.startsWith(prefix))])]
    const area = ask ? boxOf(slate.nodes || [], [ask.noteIds.results]) : null
    // No results area: where it was drawn before, else beside the slate's notes, on free space.
    const drawnAt = boxOf(slate.nodes || [], before)
    const others = (slate.nodes || []).filter((node) => !before.includes(String(node?.options?.id)))
    const at = area || { ...RESULTS_AREA, ...(drawnAt ? { x: drawnAt.x, y: drawnAt.y } : clearSpot(placeBeside(others), RESULTS_AREA, takenOn(slate, { without: before }))) }
    plan = resultsPlan({ activity, results: claim.results, earlier: claim.earlier, area: at, nodes: slate.nodes || [] })
    const operations = [
      ...removeNotes(slate.nodes, before),
      // The results area's words make way for the bars drawn in it, and its dashed placeholder edge becomes a panel.
      ...(area ? [{ kind: 'update_nodes', target: { ids: [ask.noteIds.results] }, changes: revealedAreaChanges() }] : []),
      ...plan.operations,
    ]
    await save(principal, slate, ctx, { message: plan.message, operations }, 'Audience results', 'reveal')
    const deck = await deckFor(deps, principal, slate)
    // The step that shows the question now: a deck made after the ask places it where its notes fell.
    const asked = ask?.stepIndex ?? activity.stepIndex ?? 0
    const stepIndex = ask ? stepHolding(deck, [ask.noteIds.card, ask.noteIds.results], asked) : asked
    await addToStep(deps, { slate, deck, stepIndex, add: plan.noteIds, remove: before })
    room = await rooms.finishReveal(stored._id, activity, { noteIds: plan.noteIds })
  } catch (error) {
    await rooms.releaseReveal(stored._id, activity.id).catch(() => {})
    throw asProblem(error)
  }
  return { room, results: claim.results, noteIds: plan.noteIds, drawn: true }
}

async function revealQuestions(principal, ctx) {
  const { deps, resource: slate, room: stored } = ctx
  const rooms = roomsOf(deps)
  const claim = await call(() => rooms.claimQuestionsReveal(stored._id, principal.userId))
  if (!claim.claimed) return { room: claim.room, results: null, noteIds: claim.noteIds, drawn: false }
  let plan
  try {
    const deck = await deckFor(deps, principal, slate)
    const stepIndex = Number.isInteger(stored.stepIndex) ? stored.stepIndex : 0
    const previous = boxOf(slate.nodes || [], claim.noteIds)
    const at = previous || placeBeside(slate.nodes || [], stepBox(slate, deck, stepIndex))
    plan = questionsPlan({ roomId: stored._id, questions: claim.questions, area: at, nodes: slate.nodes || [] })
    await save(principal, slate, ctx, { message: plan.message, operations: [...removeNotes(slate.nodes, claim.noteIds), ...plan.operations] }, 'Audience results', 'reveal')
    // (whose they are, for a sign-off; not kept, they are signed like any other note)
    await deps.drawnQuestions?.drew(slate._id, { before: claim.noteIds, notes: plan.asked }).catch((error) => console.error('[rooms] drawn questions', error?.message)) // eslint-disable-line no-console
    await addToStep(deps, { slate, deck, stepIndex, add: plan.noteIds, remove: claim.noteIds })
    await rooms.finishQuestionsReveal(stored._id, { questionRev: claim.questionRev, noteIds: plan.noteIds })
  } catch (error) {
    await rooms.releaseQuestionsReveal(stored._id).catch(() => {})
    throw asProblem(error)
  }
  return { room: claim.room, results: null, noteIds: plan.noteIds, drawn: true }
}

export const roomsReveal = defineAction({
  ...slateWrite,
  idempotent: true,
  id: 'rooms.reveal',
  title: 'Reveal room results',
  description:
    'Draw the room\'s answers on the slate as native notes, in one save credited to you as "Audience results". what "activity" (the default): answers to the open (or last) question stop, every answer is counted again, and the counts are drawn as a bar chart (rectangle and label notes) in the question\'s results area (rooms.ask), or beside the slate\'s notes; the phones show the result too. Revealing again draws nothing more. what "questions": the questions you showed or answered, as a list of notes (answered ones struck through), drawn again in place when they changed. An anonymous room keeps no seat on any answer after the reveal; no note names anyone. 409 reveal_in_progress while another reveal of it is drawing.',
  mounts: { ddp: true, http: { method: 'POST', path: '/rooms/{roomId}/reveal', operationId: 'revealRoom' } },
  input: {
    type: 'object',
    properties: { roomId: ROOM_ID, what: { type: 'string', enum: ['activity', 'questions'], description: 'activity (the default) or questions.' } },
    required: ['roomId'],
    additionalProperties: false,
  },
  output: {
    type: 'object',
    properties: {
      room: { type: 'object' },
      results: resultsView,
      noteIds: { type: 'array', items: { type: 'string' }, description: 'The notes the reveal drew.' },
      drawn: { type: 'boolean', description: 'false: revealed already (or the questions had not changed); nothing was drawn again.' },
    },
    required: ['room', 'noteIds', 'drawn'],
  },
  load: loadRoomSlate,
  tool: { name: 'reveal_room', title: 'Reveal room results', description: 'Draw a Join by phone room\'s results (or its questions) on the slate as notes, once.' },
  async handler(principal, input, ctx) {
    const answer = input.what === 'questions' ? await revealQuestions(principal, ctx) : await revealActivity(principal, ctx)
    poke(ctx.deps, input.roomId)
    return answer
  },
})

// ── The host's panel ───────────────────────────────────────────────────────────────────────────────────────

const roomOnly = { type: 'object', properties: { roomId: ROOM_ID }, required: ['roomId'], additionalProperties: false }

export const roomsPeople = defineAction({
  ...read,
  id: 'rooms.people',
  title: 'People in a room',
  description: 'The seats in a room you opened, to take one out (rooms.removeSeat): each seat\'s id and its nickname when the room names seats (null in an anonymous room). Never an account, never an answer.',
  mounts: { ddp: true, http: { method: 'GET', path: '/rooms/{roomId}/people', operationId: 'listRoomPeople' } },
  input: roomOnly,
  output: {
    type: 'object',
    properties: {
      seatCount: { type: 'integer' },
      people: { type: 'array', items: { type: 'object', properties: { seatId: { type: 'string' }, nickname: { type: ['string', 'null'] }, joinedAt: { type: ['number', 'null'] } } } },
    },
    required: ['seatCount', 'people'],
  },
  tool: { name: 'list_room_people', title: 'List people in a room', description: 'List the seats in a Join by phone room you opened, by nickname when it names seats.' },
  handler: async (principal, input, { deps }) => {
    const { seatCount, seats } = await call(() => roomsOf(deps).hostSeats(input.roomId, principal.userId))
    return { seatCount, people: seats }
  },
})

export const roomsQuestions = defineAction({
  ...read,
  id: 'rooms.questions',
  title: 'Questions from a room',
  description: 'The questions people asked in a room you opened, most upvoted first: pending ones wait for you (rooms.moderateQuestion shows, answers or hides them). Never who asked or who upvoted.',
  mounts: { ddp: true, http: { method: 'GET', path: '/rooms/{roomId}/questions', operationId: 'listRoomQuestions' } },
  input: roomOnly,
  output: {
    type: 'object',
    properties: {
      questions: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, text: { type: 'string' }, status: { type: 'string', enum: ['pending', 'shown', 'answered'] }, upvotes: { type: 'integer' }, at: { type: 'number' } } } },
    },
    required: ['questions'],
  },
  tool: { name: 'list_room_questions', title: 'List questions from a room', description: 'List the questions asked in a Join by phone room you opened, with their status and upvotes.' },
  handler: async (principal, input, { deps }) => ({ questions: await call(() => roomsOf(deps).hostQuestions(input.roomId, principal.userId)) }),
})

export default [roomsShowJoinCard, roomsAsk, roomsAsks, roomsRemoveAsk, roomsReveal, roomsPeople, roomsQuestions]
