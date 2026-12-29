// Join by phone, the host's side, on every surface: the presenter's page (Meteor methods), /api/v1, exec scripts,
// the MCP tools and the CLI. A room lets people answer from their phones: they scan the QR or type the short code
// (K7Q-4MZ) and get a seat, never an account. The phones' own routes are /j/api (server/rooms/http.mjs).
//
//   rooms.open             someone who may edit (so present) the slate: opens its room. Answers the code and the
//                          link for the QR once (only their hashes are kept). The slate is read here, once; phones
//                          never get the slate.
//   rooms.get, rooms.results
//   rooms.lock, rooms.unlock, rooms.rotateCode, rooms.removeSeat, rooms.end
//   rooms.openActivity, rooms.closeActivity, rooms.moderateQuestion
//                          the host who opened the room (the person, or their agents).
//   rooms.reveal, rooms.showJoinCard, rooms.ask, rooms.asks, rooms.removeAsk, rooms.people, rooms.questions
//                          what a room draws on its slate and the host's panel (rooms-drawing.mjs).
//
// Off (SLATEBOX_ROOMS / settings.rooms.on, flag.mjs), every rooms.* refuses with ROOMS_OFF and is left out of what
// a surface lists (index.mjs roomsGate). The store: server/rooms/core.mjs (deps.rooms).
import { defineAction } from './registry.mjs'
import { problem } from './errors.mjs'
import { loadSlate } from './slate-access.mjs'
import { shareIdInput } from './slate-schemas.mjs'
import { ENDED_CLASS_SHARING } from '../sharing/ended-class.mjs'
import { visibleLiveSession } from '../methods/live-presentation.mjs'
import { DEFAULT_MAX_SEATS, IDENTITIES, MAX_SEATS } from '../../imports/api/common/rooms/lifetime.mjs'
import { POLL_OPTIONS, QUESTION_TEXT_MAX, OPTION_TEXT_MAX } from '../../imports/api/common/rooms/activity.mjs'
import drawingActions, { drawJoinCard, editableSlate } from './rooms-drawing.mjs'

const TOOLSET = 'presenting'
const ROOM_ID = { type: 'string', pattern: '^[A-Za-z0-9_-]{8,64}$', description: 'The room, as rooms.open answered.' }
const roomOnly = { type: 'object', properties: { roomId: ROOM_ID }, required: ['roomId'], additionalProperties: false }
const AUDIT = { off: 'a room changes no note of the slate; a token\'s call is recorded as agent.write' }
const host = { toolset: TOOLSET, principals: ['person', 'agent'] }
// A repeat with the same Idempotency-Key runs again (replay 'rerun') rather than answering a stored copy: rooms.open
// and rooms.rotateCode answer a code and link secret, which are never kept anywhere but their hashes. Every host
// action is safe to repeat: the same state again, or (rooms.open) 409 room_open naming the room.
const write = { ...host, kind: 'write', scope: 'slates:write', changesNoSlate: true, audit: AUDIT, idempotency: 'optional', replay: 'rerun' }
const read = { ...host, kind: 'read', scope: 'slates:read' }

const roomsOf = (deps) => {
  if (!deps.rooms) throw problem(501, 'not_available', 'Join by phone is not available on this server.')
  return deps.rooms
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
// A host action on this pod: its phones see the change at once, not at the next observe.
const poke = (deps, roomId) => deps.roomFeeds?.poke?.(roomId)

// Opening a room: the slate read once, for the host, and only someone who may edit it (who may present it) opens it.
async function loadHostSlate(principal, input, ctx) {
  if (principal.kind === 'person') {
    const found = await ctx.deps.resolveSlateForUser(input.shareId, principal.userId, { inPage: ctx.inPage === true })
    if (!found?.slate || !found.canRead) throw problem(404, 'not_found', 'Slate not found or unavailable.')
    if (!found.canEdit) throw problem(403, 'edit_role_required', 'Only people who can edit or present this slate open a room on it.')
    return found.slate
  }
  return loadSlate(true)(principal, input, ctx)
}

const settingsSchema = {
  type: 'object',
  properties: {
    use: { type: 'string', enum: ['presentation', 'workshop'], description: 'presentation (the default): anonymous seats. workshop: nicknames.' },
    identity: { type: 'string', enum: [...IDENTITIES], description: 'How seats are named; by default anonymous for a presentation and a nickname for a workshop.' },
    maxSeats: { type: 'integer', minimum: 1, maximum: MAX_SEATS, description: `Most seats (${DEFAULT_MAX_SEATS} by default).` },
    moderated: { type: 'boolean', description: 'Questions wait for the host before the room sees them (true by default; always in classroom mode).' },
    qa: { type: 'boolean', description: 'Take questions from the room (true by default).' },
    reactions: { type: 'boolean', description: 'Take reactions from the room (true by default).' },
    classroom: { type: 'boolean', description: 'Classroom mode (under 13): made-up nicknames only, typed text waits for the teacher, data deleted when the room ends.' },
    freeText: { type: 'boolean', description: 'Phones may type questions (true by default; false by default in classroom mode, where the teacher turns it on).' },
  },
  additionalProperties: false,
}

const activityView = {
  type: ['object', 'null'],
  properties: {
    id: { type: 'string' },
    kind: { type: 'string', enum: ['poll', 'rating', 'pulse'] },
    stepIndex: { type: 'integer' },
    publicPart: { type: 'object', description: 'What every phone sees: the question, and the options of a poll.' },
    status: { type: 'string', enum: ['open', 'closed', 'revealed'] },
    closesAt: { type: ['number', 'null'] },
  },
}
const roomView = {
  type: 'object',
  properties: {
    roomId: { type: 'string' },
    shareId: { type: 'string' },
    status: { type: 'string', enum: ['open', 'locked', 'ended'], description: 'open: people join and answer. locked: no new seats; seats already in keep answering. ended: nothing more.' },
    mode: { type: 'string', enum: ['present', 'workshop'] },
    classroom: { type: 'boolean' },
    settings: { type: 'object' },
    sessionId: { type: ['string', 'null'], description: 'The live presentation the room follows: it ends 10 minutes after that session ends.' },
    seatCount: { type: 'integer' },
    activity: activityView,
    createdAt: { type: 'number' },
    endedAt: { type: ['number', 'null'] },
  },
  required: ['roomId', 'status', 'seatCount'],
}
const joinWays = {
  code: { type: 'string', description: 'The short code people type, like K7Q-4MZ. Shown once: only its hash is kept.' },
  link: { type: 'string', description: 'The link the QR carries (…/j/CODE#k=…). Shown once.' },
}
const resultsView = {
  type: ['object', 'null'],
  properties: {
    responders: { type: 'integer' },
    rows: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, count: { type: 'integer' }, percent: { type: 'integer' } } } },
    average: { type: ['number', 'null'] },
  },
}

export const roomsOpen = defineAction({
  ...write,
  id: 'rooms.open',
  title: 'Open a room for phones',
  description:
    'Open Join by phone on a slate: people scan the QR or type the short code and answer polls, ratings and pace checks, ask questions and react from their phones, with no account. Answers the code and the QR link once (keep them; rooms.rotateCode makes new ones). One room per slate: 409 room_open when it has one (details.roomId). Only someone who may edit (present) the slate opens one. A room opened while the slate is presented live follows that session and ends 10 minutes after it ends; otherwise after 2 idle hours (12 at most).',
  mounts: { ddp: true, http: { method: 'POST', path: '/rooms', operationId: 'openRoom' } },
  input: {
    type: 'object',
    properties: {
      shareId: shareIdInput,
      settings: settingsSchema,
      caption: { type: 'string', maxLength: 140, description: 'A line the phones show while nothing is open.' },
    },
    required: ['shareId'],
    additionalProperties: false,
  },
  output: { type: 'object', properties: { room: roomView, ...joinWays }, required: ['room', 'code', 'link'] },
  load: loadHostSlate,
  tool: { name: 'open_room', title: 'Open a room for phones', description: 'Open Join by phone on a slate: answers a short code and a QR link people use to answer from their phones.' },
  async handler(principal, input, { deps, resource: slate, now, inPage }) {
    const t = now ? now() : Date.now()
    const live = visibleLiveSession(slate, t)
    const settings = input.settings || {}
    const over = async () => Boolean(await deps.goesWithEndedClass?.(slate._id))
    if (await over()) throw problem(409, 'class_ended', ENDED_CLASS_SHARING)
    const opened = await call(() =>
      roomsOf(deps).open({
        slate,
        hostUserId: principal.userId,
        settings,
        mode: settings.use === 'workshop' ? 'workshop' : 'present',
        sessionId: live?.sessionId || null,
        caption: input.caption ?? null,
        inPage: inPage === true,
      }))
    // its class was ended meanwhile: the end may have looked for rooms before this one was open
    if (await over()) {
      await roomsOf(deps).end(opened.room.roomId, principal.userId)
      throw problem(409, 'class_ended', ENDED_CLASS_SHARING)
    }
    return opened
  },
})

export const roomsGet = defineAction({
  ...read,
  id: 'rooms.get',
  title: 'Read a room',
  description: 'A room you opened: its status, seats, settings and the open activity. Never the code (rooms.rotateCode makes a new one) and never who answered what.',
  mounts: { ddp: true, http: { method: 'GET', path: '/rooms/{roomId}', operationId: 'getRoom' } },
  input: roomOnly,
  output: roomView,
  tool: { name: 'get_room', title: 'Read a room', description: 'Read a Join by phone room you opened: status, seat count and the open activity.' },
  handler: (principal, input, { deps }) => call(() => roomsOf(deps).get(input.roomId, principal.userId)),
})

const hostWrite = (id, title, description, path, operationId, toolName, run, extra = {}) =>
  defineAction({
    ...write,
    id,
    title,
    description,
    mounts: { ddp: true, http: { method: 'POST', path, operationId } },
    input: extra.input || roomOnly,
    output: extra.output || roomView,
    // Taking someone out, or ending the room, is destructive (a host asks first); it still changes no slate.
    ...(extra.destructive && { destructive: true, changesNoSlate: false }),
    tool: { name: toolName, title, description: extra.toolDescription || description },
    async handler(principal, input, { deps, mayChange }) {
      await mayChange(() => call(() => roomsOf(deps).hostRoom(input.roomId, principal.userId)))
      const answer = await call(() => run(roomsOf(deps), input, principal.userId, deps))
      poke(deps, input.roomId)
      return answer
    },
  })

export const roomsLock = hostWrite('rooms.lock', 'Lock a room', 'No new seats; people already in keep answering. rooms.unlock opens it again.', '/rooms/{roomId}/lock', 'lockRoom', 'lock_room', (rooms, input, userId) => rooms.lock(input.roomId, userId))

export const roomsUnlock = hostWrite('rooms.unlock', 'Unlock a room', 'Let new people join a locked room again.', '/rooms/{roomId}/unlock', 'unlockRoom', 'unlock_room', (rooms, input, userId) => rooms.unlock(input.roomId, userId))

export const roomsRotateCode = defineAction({
  ...write,
  // It draws the join card again when the slate shows one: a slate edit, through the save core.
  changesNoSlate: false,
  audit: { inside: 'the save core records the join card drawn again (server/audit/slate-entries.mjs)' },
  id: 'rooms.rotateCode',
  title: 'New room code',
  description: 'A new short code and QR link for a room: the old ones stop working at once (a code that got out), and people already in keep their seats. Answers the new code and link once. When the slate shows the room\'s join card (rooms.showJoinCard), the card is drawn again with the new code.',
  mounts: { ddp: true, http: { method: 'POST', path: '/rooms/{roomId}/code', operationId: 'rotateRoomCode' } },
  input: roomOnly,
  output: { type: 'object', properties: { room: roomView, ...joinWays, card: { type: ['object', 'null'], description: 'The join card drawn again: { stepIndex, noteIds }, or null when the slate shows none.' }, cardProblem: { type: 'string', description: 'Why the card could not be drawn again (draw it with rooms.showJoinCard and the new code).' } }, required: ['room', 'code', 'link'] },
  tool: { name: 'rotate_room_code', title: 'New room code', description: 'A new short code and QR link for a room: the old ones stop working at once (a code that got out), and people already in keep their seats. Answers the new code and link once.' },
  async handler(principal, input, ctx) {
    const { deps } = ctx
    const rooms = roomsOf(deps)
    await ctx.mayChange(() => call(() => rooms.hostRoom(input.roomId, principal.userId)))
    const rotated = await call(() => rooms.rotateCode(input.roomId, principal.userId))
    poke(deps, input.roomId)
    const stored = await call(() => rooms.hostRoom(input.roomId, principal.userId))
    let card = null
    if (stored.card?.noteIds?.length) {
      // The new code is answered whatever happens to the card: it is shown only now (only its hash is kept).
      try {
        const slate = await editableSlate(principal, stored.shareId, ctx)
        card = await call(() => drawJoinCard(principal, ctx, { room: stored, slate, code: rotated.code, link: rotated.link, stepIndex: stored.card.stepIndex ?? 0 }))
      } catch (error) {
        return { ...rotated, card: null, cardProblem: error?.message || 'The join card could not be drawn again.' }
      }
    }
    return { ...rotated, card }
  },
})

export const roomsRemoveSeat = hostWrite(
  'rooms.removeSeat',
  'Remove someone from a room',
  'Take one seat out of a room: its next answer, question or reaction is refused. Seat ids come from the presenter\'s room panel.',
  '/rooms/{roomId}/seats/{seatId}/remove',
  'removeRoomSeat',
  'remove_room_seat',
  (rooms, input, userId) => rooms.removeSeat(input.roomId, userId, input.seatId),
  {
    input: { type: 'object', properties: { roomId: ROOM_ID, seatId: { type: 'string', pattern: '^[A-Za-z0-9_-]{8,64}$' } }, required: ['roomId', 'seatId'], additionalProperties: false },
    output: { type: 'object', properties: { removed: { type: 'boolean' } }, required: ['removed'] },
    destructive: true,
  },
)

export const roomsEnd = hostWrite(
  'rooms.end',
  'End a room',
  'End a room: no more answers, the code stops working, phones show that it ended. Its answers and questions are deleted a day later (at once in classroom mode).',
  '/rooms/{roomId}/end',
  'endRoom',
  'end_room',
  (rooms, input, userId) => rooms.end(input.roomId, userId),
  { destructive: true },
)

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

export const roomsOpenActivity = hostWrite(
  'rooms.openActivity',
  'Ask the room',
  'Open a question on the phones: a poll (2 to 10 options, one or several picks), a rating (1 to 5) or a pace check (too slow, just right, too fast), or a question kept with the slate (askId, from rooms.ask). The one open before it closes. Answers stay hidden from the room until you reveal them; rooms.results shows you the counts.',
  '/rooms/{roomId}/activity',
  'openRoomActivity',
  'open_room_activity',
  async (rooms, input, userId, deps) => {
    // A question kept with the slate (rooms.ask): its kind, words and step. Opened again it goes on with its last round
    // until that was revealed; an activityId no round has yet starts a new one. message says which (core.mjs roundToOpen).
    let ask = null
    if (input.askId) {
      const room = await rooms.hostRoom(input.roomId, userId)
      ask = deps.roomAsks ? await deps.roomAsks.get(room.slateId, input.askId) : null
      if (!ask) throw problem(404, 'ask_not_found', 'That question for the room is not on this slate.')
    } else if (!input.kind) throw problem(400, 'invalid_request', 'Name the kind (poll, rating or pulse), or an askId from rooms.ask.')
    return rooms.openActivity(input.roomId, userId, {
      activity: {
        ...(ask && { askId: ask.askId }),
        ...(input.activityId && { id: input.activityId }),
        kind: ask ? ask.kind : input.kind,
        stepIndex: ask ? ask.stepIndex : (input.stepIndex ?? 0),
        publicPart: ask ? ask.publicPart : input.publicPart || {},
        closesAt: input.seconds ? Date.now() + input.seconds * 1000 : null,
      },
      ...(input.caption !== undefined && { caption: input.caption }),
    })
  },
  {
    input: {
      type: 'object',
      properties: {
        roomId: ROOM_ID,
        kind: { type: 'string', enum: ['poll', 'rating', 'pulse'] },
        publicPart: publicPartInput,
        activityId: { type: 'string', pattern: '^[A-Za-z0-9_-]{1,64}$', description: 'Your own id for it (the same id opens it again rather than a new one).' },
        askId: { type: 'string', pattern: '^[A-Za-z0-9_-]{8,64}$', description: 'A question kept with the slate (rooms.ask): it opens with its own kind, words and step (kind and publicPart are then not needed).' },
        stepIndex: { type: 'integer', minimum: 0, description: 'The presentation step it belongs to.' },
        seconds: { type: 'integer', minimum: 5, maximum: 3600, description: 'Close answers after this many seconds.' },
        caption: { type: 'string', maxLength: 140 },
      },
      required: ['roomId'],
      additionalProperties: false,
    },
  },
)

export const roomsCloseActivity = hostWrite(
  'rooms.closeActivity',
  'Close answers',
  'Stop answers to the open question and count them again from every seat\'s answer: that count is the result.',
  '/rooms/{roomId}/activity/close',
  'closeRoomActivity',
  'close_room_activity',
  (rooms, input, userId) => rooms.closeActivity(input.roomId, userId),
  { output: { type: 'object', properties: { room: roomView, results: resultsView }, required: ['room', 'results'] } },
)

export const roomsResults = defineAction({
  ...read,
  id: 'rooms.results',
  title: 'Room results',
  description: 'The counts for the open (or last) question in a room you opened: live while answers are open, the final count once closed. Never who answered what.',
  mounts: { ddp: true, http: { method: 'GET', path: '/rooms/{roomId}/results', operationId: 'getRoomResults' } },
  input: roomOnly,
  output: { type: 'object', properties: { room: roomView, results: resultsView }, required: ['room', 'results'] },
  tool: { name: 'get_room_results', title: 'Read room results', description: 'Read the counts for the question open in a Join by phone room.' },
  handler: (principal, input, { deps }) => call(() => roomsOf(deps).results(input.roomId, principal.userId)),
})

export const roomsModerateQuestion = hostWrite(
  'rooms.moderateQuestion',
  'Moderate a question',
  'Show a question from the room to everyone (shown), mark it answered, or hide it. In a moderated room (the default) questions wait as pending until you show them.',
  '/rooms/{roomId}/questions/{questionId}',
  'moderateRoomQuestion',
  'moderate_room_question',
  (rooms, input, userId) => rooms.moderateQuestion(input.roomId, userId, input.questionId, input.status),
  {
    input: {
      type: 'object',
      properties: {
        roomId: ROOM_ID,
        questionId: { type: 'string', pattern: '^[A-Za-z0-9_-]{8,64}$' },
        status: { type: 'string', enum: ['shown', 'answered', 'hidden'] },
      },
      required: ['roomId', 'questionId', 'status'],
      additionalProperties: false,
    },
    output: { type: 'object', properties: { id: { type: 'string' }, status: { type: 'string' } }, required: ['id', 'status'] },
  },
)

export default [
  roomsOpen,
  roomsGet,
  roomsLock,
  roomsUnlock,
  roomsRotateCode,
  roomsRemoveSeat,
  roomsEnd,
  roomsOpenActivity,
  roomsCloseActivity,
  roomsResults,
  roomsModerateQuestion,
  ...drawingActions,
]
