// Join by phone: a room opened BEFORE presenting started shows its badge and code in Present mode (launch video, PROD
// 2026-12-05). The room was opened outside the Present menu (Ask Slatebox's card, an agent's rooms.open, another tab,
// a reload), so the presenter's screen never had its room chrome, and presenting showed no badge.
//   1. Once a presentation is on the screen, the toolbar takes up the presenter's own live room on the slate
//      (rooms.liveForHost), once per room.
//   2. A room taken up is never opened again (rooms.open would open a new room once it ended); it shows the code this
//      screen was shown for it (Ask Slatebox's card), else a new code, and a join card drawn again with that code is
//      sent to the running presentation, which plays a copy of the slate.
// Run: node --test scripts/rooms-present-badge.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ROOM_CODE_ACTIONS, adoptsRoom, knownRoomCode, rememberRoomCode, roomForPresenter } from '../web/app/imports/ui/components/rooms/room-codes.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')

// The actions as the chrome calls them, answered from a script, every call kept.
function fakeCall(answers) {
  const calls = []
  const call = async (name, input) => {
    calls.push({ name, input })
    const answer = answers[name]
    if (answer instanceof Error) throw answer
    if (typeof answer === 'function') return answer(input)
    if (answer === undefined) throw new Error(`unexpected ${name}`)
    return structuredClone(answer)
  }
  return { call, calls, names: () => calls.map((c) => c.name) }
}
const roomOpenError = (roomId) => Object.assign(new Error('This slate has a room open already.'), { error: 'room_open', details: { details: { roomId } } })

test('presenting takes up the live room once: not before presenting, not while the chrome is up, never one ended or closed', () => {
  const adopted = new Set()
  assert.equal(adoptsRoom({ presenting: false, roomOpen: false, liveRoom: 'room-aaaaaaaa', adopted }), false)
  assert.equal(adoptsRoom({ presenting: true, roomOpen: false, liveRoom: null, adopted }), false)
  assert.equal(adoptsRoom({ presenting: true, roomOpen: true, liveRoom: 'room-aaaaaaaa', adopted }), false)
  assert.equal(adoptsRoom({ presenting: true, roomOpen: false, liveRoom: 'room-aaaaaaaa', adopted }), true)
  adopted.add('room-aaaaaaaa')
  assert.equal(adoptsRoom({ presenting: true, roomOpen: false, liveRoom: 'room-aaaaaaaa', adopted }), false, 'the presenter closed or ended it')
  assert.equal(adoptsRoom({ presenting: true, roomOpen: false, liveRoom: 'room-bbbbbbbb', adopted }), true, 'a room opened since')
})

test('a room opened from Ask Slatebox shows the code its card showed: read again, never a new code, never opened again', async () => {
  // Ask Slatebox's card runs rooms.open through runChatAction, which keeps the code
  assert.ok(ROOM_CODE_ACTIONS.has('rooms.open') && ROOM_CODE_ACTIONS.has('rooms.rotateCode'))
  rememberRoomCode({ room: { roomId: 'room-chat-0001' }, code: 'K7Q-4MZ', link: 'https://app.example/j/K7Q4MZ#k=x' })
  assert.deepEqual(knownRoomCode('room-chat-0001'), { code: 'K7Q-4MZ', link: 'https://app.example/j/K7Q4MZ#k=x' })
  const f = fakeCall({ 'rooms.get': { roomId: 'room-chat-0001', status: 'open', seatCount: 3 } })
  const shown = await roomForPresenter(f.call, 'share1', 'room-chat-0001')
  assert.deepEqual(f.names(), ['rooms.get'])
  assert.equal(shown.code, 'K7Q-4MZ')
  assert.equal(shown.room.roomId, 'room-chat-0001')
  assert.equal(shown.room.seatCount, 3)
})

test('a room opened elsewhere (an agent, another tab, a reload) gets a new code to show, and is never opened again', async () => {
  const f = fakeCall({
    'rooms.rotateCode': ({ roomId }) => ({ room: { roomId, status: 'open', seatCount: 2 }, code: 'P2X-9QA', link: 'https://app.example/j/P2X9QA#k=y', card: { stepIndex: 0, noteIds: ['rjabc-card'] } }),
  })
  const shown = await roomForPresenter(f.call, 'share1', 'room-agent-001')
  assert.deepEqual(f.names(), ['rooms.rotateCode'], 'no rooms.open: a room taken up that ended is never opened again')
  assert.equal(shown.code, 'P2X-9QA')
  assert.deepEqual(shown.card.noteIds, ['rjabc-card'])
  // kept: taken up again on this screen (presenting a second time), the same code shows
  const again = fakeCall({ 'rooms.get': { roomId: 'room-agent-001', status: 'open', seatCount: 2 } })
  assert.equal((await roomForPresenter(again.call, 'share1', 'room-agent-001')).code, 'P2X-9QA')
  assert.deepEqual(again.names(), ['rooms.get'])
  // a room taken up that ended meanwhile: the refusal is the chrome's to close quietly
  const ended = fakeCall({ 'rooms.rotateCode': Object.assign(new Error('This room has ended.'), { error: 'room_ended' }) })
  await assert.rejects(roomForPresenter(ended.call, 'share1', 'room-ended-01'), (err) => err.error === 'room_ended')
  assert.deepEqual(ended.names(), ['rooms.rotateCode'])
})

test('Let people join: a new room opens; on a slate with a room, the known code shows, else a new one', async () => {
  const opened = fakeCall({ 'rooms.open': { room: { roomId: 'room-new-0001', status: 'open', seatCount: 0 }, code: 'AAA-111', link: 'l1' } })
  assert.equal((await roomForPresenter(opened.call, 'share1')).code, 'AAA-111')
  assert.deepEqual(opened.names(), ['rooms.open'])
  assert.equal(knownRoomCode('room-new-0001').code, 'AAA-111')

  rememberRoomCode({ room: { roomId: 'room-known-01' }, code: 'BBB-222', link: 'l2' })
  const known = fakeCall({ 'rooms.open': roomOpenError('room-known-01'), 'rooms.get': { roomId: 'room-known-01', status: 'open', seatCount: 1 } })
  assert.equal((await roomForPresenter(known.call, 'share1')).code, 'BBB-222')
  assert.deepEqual(known.names(), ['rooms.open', 'rooms.get'])

  const unknown = fakeCall({ 'rooms.open': roomOpenError('room-other-01'), 'rooms.rotateCode': { room: { roomId: 'room-other-01' }, code: 'CCC-333', link: 'l3', card: null } })
  assert.equal((await roomForPresenter(unknown.call, 'share1')).code, 'CCC-333')
  assert.deepEqual(unknown.names(), ['rooms.open', 'rooms.rotateCode'])
})

test('wired: the server publishes the host\'s live room by share id; the toolbar takes it up while presenting; the chrome shows it', () => {
  const server = read('server/rooms/meteor.js')
  const publish = server.slice(server.indexOf("Meteor.publish('rooms.liveForHost'"))
  assert.ok(publish.length > 0, 'rooms.liveForHost is published')
  assert.match(publish.slice(0, 600), /hostUserId: this\.userId, live: true/, 'only the host\'s own live room')
  assert.match(publish.slice(0, 600), /fields: HOST_ROOM_FIELDS/, 'never the code hashes')

  const toolbar = read('imports/ui/components/CanvasToolbar.jsx')
  assert.match(toolbar, /useAtomValue\(presentersOnScreen\) > 0/, 'presenting: a presentation is on the screen')
  assert.match(toolbar, /Meteor\.subscribe\('rooms\.liveForHost', route\)/)
  assert.match(toolbar, /adoptsRoom\(\{ presenting, roomOpen, liveRoom, adopted: adoptedRooms\.current \}\)/)
  assert.match(toolbar, /<RoomChrome shareId=\{route\} adopt=\{roomAdopted\}/)

  const chrome = read('imports/ui/components/rooms/RoomChrome.jsx')
  assert.match(chrome, /roomForPresenter\(call, shareId, adopt\)/)
  assert.match(chrome, /if \(!opened\.card && !adopt\) await call\('rooms\.showJoinCard'/, 'a room taken up while presenting adds no card')
  assert.match(chrome, /cardDrawn\(shareId, opened\.card\)/, 'a card drawn again with the new code reaches the running presentation')
  assert.match(chrome, /import \{ HostRooms \} from '\.\/host-rooms'/, 'one client collection for the chrome and the toolbar')
  assert.doesNotMatch(chrome, /new Mongo\.Collection\('rooms'\)/)

  const chat = read('imports/api/client/chatActions.js')
  assert.match(chat, /ROOM_CODE_ACTIONS\.has\(actionId\) \? rememberRoomCode\(body\) : body/, 'Ask Slatebox keeps the code its card showed')
})
