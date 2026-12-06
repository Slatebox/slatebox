// Conversational parity for the Present mode room badge's New code (rooms.rotateCode; audit 2026-12-06, it was on
// KNOWN_GAPS in conversational-guard.test.mjs). Ask Slatebox now takes the words ("new room code", "change the join
// code") and answers with the room card showing the new code:
//   1. a room this chat opened: rooms.rotateCode on it at once
//   2. a room opened elsewhere (the Present menu, another tab): taken up from rooms.open's 409 room_open, as the badge
//      does (room-codes.mjs), then rooms.rotateCode; the old code stops working on the server
//   3. no room on the slate: one is opened, and the card says so with its code
// Run: node --test scripts/rooms-chat-new-code.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { SHARE, roomsWorld } from './rooms-test-world.mjs'
import { createConversation } from './chat-transcripts/share-present-harness.mjs'
import { matchSharePresent } from '../web/app/imports/api/common/chat-intents/share-present.mjs'
import { openCard, roomIdOfOpenError } from '../web/app/imports/api/common/chat-intents/share-present-cards.mjs'

const ON = { rooms: true, live: true, places: true }
const intentOf = (words, here = ON) => matchSharePresent(words, here)?.intent ?? null
const roomOpenError = (roomId) => Object.assign(new Error('This slate has a room open already.'), { error: 'room_open', details: { details: { roomId } } })

test('the ways people ask for a new code reach rooms.rotateCode; opening a room and other words do not', () => {
  for (const words of ['new room code', 'make a new join code', 'give me a new room code', 'change the room code', 'rotate the join code',
    'reset the room code', 'get a new code for the room', 'new code for join by phone', 'Regenerate the room\'s code'])
    assert.equal(intentOf(words), 'rooms.rotateCode', `"${words}"`)
  for (const words of ['let people join by phone', 'open a room', 'show the qr code']) assert.equal(intentOf(words), 'rooms.open', `"${words}"`)
  assert.equal(intentOf('new room code', { rooms: false, live: true, places: true }), null, 'quiet where Join by phone is off')
  assert.notEqual(intentOf('draw a diagram of how room codes rotate'), 'rooms.rotateCode')
})

test('the row names its action, card and agent tool', () => {
  const { row } = matchSharePresent('new room code', ON)
  assert.deepEqual([row.actionId, row.card, row.mcpTool, row.needs], ['rooms.rotateCode', 'room', 'rotate_room_code', 'rooms'])
})

test('1. a room this chat opened gets a new code at once', async () => {
  const w = roomsWorld()
  const real = (id) => (input) => w.run(id, input)
  const chat = createConversation({ shareId: SHARE, answers: Object.fromEntries(['rooms.open', 'rooms.rotateCode'].map((id) => [id, real(id)])) })
  const opened = await chat.say('let people join by phone')
  const { roomId } = opened.data.room
  const card = await chat.say('new room code')
  assert.equal(card.error ?? null, null)
  assert.deepEqual(chat.calls.at(-1), { actionId: 'rooms.rotateCode', input: { roomId } })
  assert.notEqual(card.data.code, opened.data.code)
  assert.match(card.words, new RegExp(`^New code ${card.data.code}\\. The old one stopped working\\.`))
  assert.equal(card.kind, 'room')
  assert.ok(card.buttons.some((b) => b.id === 'joinCard'), 'the room card, with Show join card')
  assert.equal(chat.session.room.roomId, roomId)
})

test('2. a room opened elsewhere is taken up (409 room_open), then given a new code', async () => {
  const w = roomsWorld()
  const elsewhere = await w.run('rooms.open', { shareId: SHARE })
  const real = (id) => (input) => w.run(id, input)
  const chat = createConversation({ shareId: SHARE, answers: Object.fromEntries(['rooms.open', 'rooms.rotateCode'].map((id) => [id, real(id)])) })
  const card = await chat.say('change the join code')
  assert.deepEqual(chat.actions(), ['rooms.open', 'rooms.rotateCode'])
  assert.equal(chat.calls.at(-1).input.roomId, elsewhere.room.roomId)
  assert.notEqual(card.data.code, elsewhere.code)
  assert.equal(card.data.room.roomId, elsewhere.room.roomId)
  assert.equal(chat.session.room.roomId, elsewhere.room.roomId, 'the chat now knows the room (End the room works after)')
})

test('2. the take-up reads the error as the browser runner gives it; any other failure is shown, not swallowed', async () => {
  assert.equal(roomIdOfOpenError(roomOpenError('room-x')), 'room-x')
  assert.equal(roomIdOfOpenError({ code: 'room_open', details: { roomId: 'room-y' } }), 'room-y')
  assert.equal(roomIdOfOpenError(new Error('nope')), null)
  const chat = createConversation({ answers: { 'rooms.open': Object.assign(new Error('Only an editor can open a room.'), { error: 'forbidden' }) } })
  const card = await chat.say('new room code')
  assert.equal(card.error, 'Only an editor can open a room.')
  assert.deepEqual(chat.actions(), ['rooms.open'])
})

test('3. no room on the slate: one is opened and the card says so', async () => {
  const chat = createConversation({ answers: { 'rooms.open': { room: { roomId: 'room1', status: 'open', seatCount: 0 }, code: 'K7Q-4MZ', link: 'https://app.example/j/K7Q4MZ#k=x' } } })
  const card = await chat.say('new room code')
  assert.deepEqual(chat.actions(), ['rooms.open'])
  assert.match(card.words, /^No room was open on this slate, so this opened one with code K7Q-4MZ\./)
  assert.equal(card.data.code, 'K7Q-4MZ')
  assert.equal(chat.session.room.roomId, 'room1')
})

test('words that did not come from the person never rotate on open: the card waits for a click', () => {
  const match = matchSharePresent('new room code', ON)
  const card = openCard(match, { shareId: 'share1', typed: false })
  assert.equal(card.autoRun, null)
  assert.deepEqual(card.buttons[0], { id: 'go', label: 'Make a new code', primary: true, run: { actionId: 'rooms.rotateCode', input: { shareId: 'share1' } } })
})
