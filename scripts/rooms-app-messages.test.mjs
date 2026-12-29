// A live session's page, open in the Slatebox phone app (a WebView): it tells the app which room it is in, when a question
// opens or the results come in, and when the room ends. Never the seat token, an answer, a question or a name.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import express from 'express'
import { createRooms } from '../web/app/server/rooms/core.mjs'
import { createRoomFeeds, pollWatch, ROOM_FEED_TIMING } from '../web/app/server/rooms/feed.mjs'
import { createRoomsRouter, ROOMS_PATH } from '../web/app/server/rooms/http.mjs'
import { mountPhonePage, phoneScript, PHONE_SCRIPT_FILES } from '../web/app/server/rooms/phone-page.mjs'
import * as logic from '../web/app/private/rooms/phone-logic.mjs'
import { roomCollections } from './rooms-test-stores.mjs'
import { fakeStorage, runPhonePage, waitFor } from './rooms-phone-dom.mjs'

const SCRIPT = phoneScript(...PHONE_SCRIPT_FILES.map((file) => readFileSync(new URL(`../web/app/private/${file}`, import.meta.url), 'utf8')))
const HOST = 'host-user'
const SLATE = { _id: 'slate1', shareId: 'share1', orgId: null }
const kOf = (opened) => opened.link.split('#k=')[1]
const codeOf = (opened) => opened.code.replace('-', '')
const poll = (id = 'q1') => ({ activity: { id, kind: 'poll', publicPart: { question: 'Which first?', options: ['Red', 'Blue'] } } })

test('logic: appMoment (open, revealed, once each); appMessage carries ids and flags, never anything else', () => {
  const v = (id, status) => ({ status: 'open', activity: id ? { id, status } : null })
  assert.equal(logic.appMoment(v(null), v('a', 'open')), 'open')
  assert.equal(logic.appMoment(v('a', 'open'), v('a', 'open')), null)
  assert.equal(logic.appMoment(v('a', 'open'), v('a', 'closed')), null)
  assert.equal(logic.appMoment(v('a', 'closed'), v('a', 'revealed')), 'revealed')
  assert.equal(logic.appMoment(v('a', 'revealed'), v('a', 'revealed')), null)
  assert.equal(logic.appMoment(v('a', 'revealed'), v('b', 'open')), 'open')
  assert.equal(logic.appMoment(v('a', 'open'), { status: 'ended', activity: { id: 'a', status: 'revealed' } }), null)
  const msg = JSON.parse(logic.appMessage('room', { roomId: 'r1', code: 'K7Q4MZ', push: true, seatToken: 'secret', nickname: 'Bea', answer: 'x' }))
  assert.deepEqual(msg, { source: 'slatebox-room', type: 'room', roomId: 'r1', code: 'K7Q4MZ' })
  assert.deepEqual(JSON.parse(logic.appMessage('moment', { moment: 'other' })), { source: 'slatebox-room', type: 'moment' })
})

test('phone page in the app: tells the app its room, its moments and its end; outside the app, nothing changes', async (t) => {
  const collections = roomCollections(), w = { collections, rooms: createRooms({ collections, serverKey: 'test-server-key', origin: () => 'https://app.example' }) }
  const feeds = createRoomFeeds({
    store: w.rooms,
    watch: pollWatch(async (roomId) => (await w.collections.rooms.findOne({ _id: roomId }, { projection: { rev: 1 } }))?.rev ?? null, { intervalMs: 20 }),
    timing: { ...ROOM_FEED_TIMING, batchMs: 20, tallyMs: 20 },
  })
  const app = express()
  app.use(ROOMS_PATH, createRoomsRouter({ store: w.rooms, feeds, on: () => true }))
  mountPhonePage(app, { on: () => true, script: () => SCRIPT, nonce: () => 'pageNonce' })
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => { feeds.stop(); server.closeAllConnections?.(); server.close(resolve) }))
  const base = `http://127.0.0.1:${server.address().port}`

  const opened = await w.rooms.open({ slate: SLATE, hostUserId: HOST })
  const roomId = opened.room.roomId
  const code = codeOf(opened)
  const html = await (await fetch(`${base}/j/${code}`)).text()
  const said = []
  const bridge = { postMessage: (text) => said.push(JSON.parse(text)) }
  const p = runPhonePage({ html, script: SCRIPT, base, path: `/j/${code}`, hash: `#k=${kOf(opened)}`, storage: fakeStorage(), app: bridge })
  t.after(() => p.close())
  await waitFor(p, () => said.some((m) => m.type === 'room'), 'the room message')
  assert.deepEqual(said.find((m) => m.type === 'room'), { source: 'slatebox-room', type: 'room', roomId, code })
  for (const m of said) assert.ok(!JSON.stringify(m).includes('.'), 'no token travels to the app')

  await w.rooms.openActivity(roomId, HOST, poll('q1'))
  await waitFor(p, () => said.some((m) => m.type === 'moment' && m.moment === 'open'), 'the open moment')
  await w.rooms.reveal(roomId, HOST)
  await waitFor(p, () => said.some((m) => m.type === 'moment' && m.moment === 'revealed'), 'the revealed moment')
  await w.rooms.end(roomId, HOST)
  await waitFor(p, () => said.some((m) => m.type === 'ended'), 'the end')
  assert.deepEqual(said.at(-1), { source: 'slatebox-room', type: 'ended', roomId, code })

  // In a plain browser there is no bridge: the page runs the same and says nothing.
  const other = await w.rooms.open({ slate: { ...SLATE, _id: 's3', shareId: 'share3' }, hostUserId: HOST })
  const plain = runPhonePage({ html, script: SCRIPT, base, path: `/j/${codeOf(other)}`, hash: `#k=${kOf(other)}`, storage: fakeStorage() })
  t.after(() => plain.close())
  await waitFor(plain, () => plain.text().includes('Look up at the screen'), 'the waiting screen')
})
