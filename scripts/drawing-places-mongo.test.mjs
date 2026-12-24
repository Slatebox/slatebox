// The hourly limit on drawings with a real MongoDB and as many server processes as Slatebox Cloud runs: requests made at
// the same moment on 24 servers never ask a model more often than one person may. (The same limit in one process:
// scripts/describe-drawing.test.mjs.)
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { once } from 'node:events'
import { after, before, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { DRAWINGS_PER_HOUR } from '../web/app/server/shapes/shape-core.mjs'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'

const skip = mongoUnavailable()
const SERVERS = 24
const HOUR = 60 * 60 * 1000
const NOW = Date.UTC(2026, 11, 21, 12)
let mongo
let servers = []

const tell = async (server, words) => { const heard = once(server, 'message'); server.send(words); return (await heard)[0] }
const everyone = async (words) => {
  const said = await Promise.all(servers.map((server) => tell(server, words)))
  return { asked: said.reduce((n, { asked }) => n + asked, 0), ends: said.flatMap(({ all }) => all) }
}

before(async () => {
  if (skip) return
  mongo = await openDatabase('slatebox_draw_')
  const { host, port } = mongo.db.client.options.hosts[0]
  servers = Array.from({ length: SERVERS }, () => fork(fileURLToPath(new URL('./fixtures/drawing-places-server.mjs', import.meta.url)), [`mongodb://${host}:${port}`, mongo.db.databaseName], { stdio: ['ignore', 'inherit', 'inherit', 'ipc'] }))
  await Promise.all(servers.map((server) => once(server, 'message')))
})
after(async () => {
  await Promise.all(servers.filter((server) => server.connected).map((server) => { const gone = once(server, 'exit'); server.send({ stop: true }); return gone }))
  await mongo?.close()
})

test(`${SERVERS} servers, five requests each at the same moment: twenty reach a model`, { skip }, async () => {
  const first = await everyone({ at: NOW, each: 5 })
  assert.equal(first.asked, DRAWINGS_PER_HOUR)
  assert.deepEqual([first.ends.filter((end) => end === 'drawn').length, first.ends.filter((end) => end === 'rate_limited').length], [DRAWINGS_PER_HOUR, SERVERS * 5 - DRAWINGS_PER_HOUR])
  assert.equal((await everyone({ at: NOW + HOUR - 1, each: 1 })).asked, 0, 'the hour is not up')
  assert.equal((await everyone({ at: NOW + HOUR, each: 5 })).asked, DRAWINGS_PER_HOUR, 'and then a new one')
  assert.equal(await mongo.db.collection('drawingPlaces').countDocuments(), 1, 'one small document a person')
})

test('whether a place is free is read without taking one, by the same hour', { skip }, async () => {
  const look = async (at) => (await tell(servers[0], { at, each: 0, userId: 'cy' })).room
  await tell(servers[0], { at: NOW, each: DRAWINGS_PER_HOUR - 1, userId: 'cy' })
  assert.deepEqual([await look(NOW), await look(NOW)], [true, true])
  await tell(servers[1], { at: NOW, each: 1, userId: 'cy' })
  assert.deepEqual([await look(NOW), await look(NOW + HOUR - 1), await look(NOW + HOUR)], [false, false, true])
})

test('a server that dies holding places keeps them for the hour and no longer', { skip }, async () => {
  const dying = servers.pop()
  const gone = once(dying, 'exit')
  await tell(dying, { at: NOW, each: 1, userId: 'bo', die: true })
  dying.kill('SIGKILL')
  await gone
  const later = await everyone({ at: NOW + 1000, each: 2, userId: 'bo' })
  assert.equal(later.asked, DRAWINGS_PER_HOUR - 1, 'the place it took still counts: it may have been paid for')
  assert.equal((await everyone({ at: NOW + 1000 + HOUR, each: 2, userId: 'bo' })).asked, DRAWINGS_PER_HOUR)
})
