// Join by phone: the room the presenter's screen shows (RoomChrome.jsx), and the codes this screen was shown. Pure
// (the actions are called through `call`), so scripts/rooms-present-badge.test.mjs runs it without a browser.
//
// A room's code is answered once (rooms.open, rooms.rotateCode): only its hash is kept. A room opened from Ask
// Slatebox's card on this screen keeps the code that card showed, so the presenter's badge shows the same code and
// never makes a new one under people already typing it. Codes are kept in memory only: a reload forgets them, and
// the presenter's chrome then asks for a new code (people already in keep their seats).

const codes = new Map()
const MOST = 20

/** Keeps the code an answer of rooms.open or rooms.rotateCode carries ({ room: { roomId }, code, link }). → answer */
export function rememberRoomCode(answer) {
  const roomId = answer?.room?.roomId
  if (typeof roomId !== 'string' || typeof answer.code !== 'string' || !answer.code) return answer
  codes.delete(roomId)
  codes.set(roomId, { code: answer.code, link: typeof answer.link === 'string' ? answer.link : null })
  while (codes.size > MOST) codes.delete(codes.keys().next().value)
  return answer
}

/** The code this screen was shown for a room ({ code, link }), or null. */
export const knownRoomCode = (roomId) => codes.get(roomId) || null

/**
 * rooms.showJoinCard from Ask Slatebox's card: the newest code this screen was shown for the room (the presenter's
 * New code changes it after the card showed its own), else the one the card sends. → input
 */
export function withRoomCode(actionId, input) {
  if (actionId !== 'rooms.showJoinCard' || typeof input?.roomId !== 'string') return input
  const known = knownRoomCode(input.roomId)
  return known?.code && known.link ? { ...input, code: known.code, link: known.link } : input
}

/** The actions whose answer carries a room's code. */
export const ROOM_CODE_ACTIONS = new Set(['rooms.open', 'rooms.rotateCode'])

/**
 * Whether the presenter's screen takes up a room already open on the slate (opened from Ask Slatebox, by an agent,
 * in another tab, or before a reload): while presenting, when its chrome is not up yet, once per room (a room the
 * presenter ended or closed is not taken up again).
 */
export function adoptsRoom({ presenting, roomOpen, liveRoom, adopted = new Set() } = {}) {
  return Boolean(presenting && !roomOpen && typeof liveRoom === 'string' && liveRoom && !adopted.has(liveRoom))
}

/**
 * The room the presenter's chrome shows, with a code to show. `adoptId`: a room already open on the slate (taken up
 * when presenting started): it is never opened again (rooms.open would open a new room once it ended). Otherwise the
 * slate's room is opened, or, when it has one (409 room_open), taken up. A room taken up shows the code this screen
 * was shown for it (read again with rooms.get), else a new code (rooms.rotateCode, which draws the slate's join card
 * again with it). → { room, code, link, card?, known? }
 */
export async function roomForPresenter(call, shareId, adoptId = null) {
  let roomId = adoptId
  if (!roomId) {
    try {
      return rememberRoomCode(await call('rooms.open', { shareId }))
    } catch (err) {
      roomId = err?.error === 'room_open' ? err?.details?.details?.roomId : null
      if (!roomId) throw err
    }
  }
  const known = knownRoomCode(roomId)
  if (known) return { room: await call('rooms.get', { roomId }), code: known.code, link: known.link, known: true }
  return rememberRoomCode(await call('rooms.rotateCode', { roomId }))
}
