// A large request body is read only once it is known who sends it, that they may, and that there is a place for it
// (server/actions/http.mjs, body-places.mjs), over real connections.
// Run: node --test scripts/body-places.test.mjs
import assert from 'node:assert/strict'
import http from 'node:http'
import { connect } from 'node:net'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { Worker } from 'node:worker_threads'
import { gzipSync } from 'node:zlib'
import { BODY_PLACES, announced, answerUnread, createBodyPlaces, limitBytes, timeFor } from '../web/app/server/actions/body-places.mjs'
import { problem } from '../web/app/server/actions/errors.mjs'
import { mountHttp } from '../web/app/server/actions/http.mjs'
import { slatesAddPhoto } from '../web/app/server/actions/photos.mjs'
import { createRegistry } from '../web/app/server/actions/registry.mjs'

const express = createRequire(new URL('../web/app/package.json', import.meta.url))('express')
const MB = 1024 * 1024
const later = (ms) => new Promise((next) => { setTimeout(next, ms) })
const until = async (what) => { for (const end = Date.now() + 30_000; Date.now() < end && !what();) await later(5); assert.ok(what(), String(what)) }
const body = (mb) => Buffer.from(JSON.stringify({ photo: 'A'.repeat(Math.round(mb * MB / 4) * 4) }))

/** The photo route on a server of its own. clean(): what a photo's turn is here. */
async function world(t, { places = {}, clean = async () => { throw Object.assign(new Error('done'), { name: 'PhotoRefused', status: 415, code: 'read' }) } } = {}) {
  const loads = []
  const registry = createRegistry({
    actions: [slatesAddPhoto], scopes: ['slates:add-photo'],
    deps: {
      photos: { clean, store: async () => ({}), remove: async () => {}, limit: { take: () => true } },
      authorizeTokenForSlate: async (token, shareId) => { loads.push(shareId); return { slate: { shareId }, authorized: shareId === 'mine', access: {} } },
      // (a person's own check, since slates.addPhoto is Ask Slatebox's too: the same answers)
      resolveSlateForUser: async (shareId) => { loads.push(shareId); return { slate: { shareId }, canRead: true, canEdit: shareId === 'mine' } },
    },
  })
  const app = express()
  mountHttp(app, registry, {
    express, forwardedCount: 0, withPlace: createBodyPlaces(places),
    authenticate: async (req) => { const who = (req.get('authorization') || '').slice(7); return who ? { kind: 'person', userId: who, scopes: who === 'reader' ? [] : ['slates:add-photo'] } : null },
  })
  const server = http.createServer(app)
  await new Promise((done) => { server.listen(0, '127.0.0.1', done) })
  t.after(() => { server.closeAllConnections(); server.close() })
  /** A request with its headers sent and its body still to come: { req, answer, gone }. */
  const open = (who, { slate = 'mine', size, chunked = false, packed } = {}) => {
    const req = http.request({ port: server.address().port, host: '127.0.0.1', method: 'POST', agent: false, path: `/api/v1/slates/${slate}/photos`, headers: { 'content-type': 'application/json', ...(chunked ? { 'transfer-encoding': 'chunked' } : { 'content-length': size }), ...(packed && { 'content-encoding': packed }), ...(who && { authorization: `Bearer ${who}` }) } })
    const it = { req, gone: false }
    req.on('close', () => { it.gone = true })
    it.answer = new Promise((done) => {
      req.on('error', () => done({ status: 0 }))
      req.on('response', (res) => { let said = ''; res.on('data', (d) => { said += d }); res.on('end', () => done({ status: res.statusCode, retry: res.headers['retry-after'], code: JSON.parse(said).error?.code ?? JSON.parse(said).code })) })
    })
    req.flushHeaders()
    return it
  }
  const send = (who, bytes, more) => { const it = open(who, { size: bytes.length, ...more }); it.req.end(bytes); return it.answer }
  return { open, send, loads, port: server.address().port }
}

test('who sends it and whether they may is answered before a byte of the body is read', async (t) => {
  const { open, loads, port } = await world(t)
  const size = 11 * MB
  for (const [who, slate, status] of [[null, 'mine', 401], ['reader', 'mine', 403], ['ann', 'not-mine', 403]]) {
    const it = open(who, { slate, size }) // (no body is sent at all)
    assert.equal((await it.answer).status, status, `${who} on ${slate}`)
  }
  // and nothing goes on coming in: the connection ends, though its sender would go on
  const sender = connect(port, '127.0.0.1')
  let said = '', ended = false
  sender.on('data', (d) => { said += d }).on('error', () => {}).on('close', () => { ended = true })
  const from = Date.now()
  sender.write(`POST /api/v1/slates/mine/photos HTTP/1.1\r\nhost: x\r\ncontent-type: application/json\r\ncontent-length: ${size}\r\n\r\n`)
  await until(() => said.startsWith('HTTP/1.1 401'))
  const more = setInterval(() => { if (!sender.destroyed) sender.write(Buffer.alloc(1000)) }, 5)
  await until(() => ended)
  assert.ok(Date.now() - from >= 1900, 'after the answer has had time to arrive')
  clearInterval(more)
  assert.deepEqual(loads, ['not-mine'])
})

test('a body waits for its place, and is refused when none opens; a small one needs none', async (t) => {
  let end
  const reading = new Promise((done) => { end = done })
  let read = 0
  const { send } = await world(t, {
    places: { room: 5 * MB, waitMs: 400 },
    clean: async () => { read += 1; await reading; throw Object.assign(new Error('read'), { name: 'PhotoRefused', status: 415, code: 'read' }) },
  })
  const photo = body(2), first = [send('ann', photo), send('ben', photo)]
  await until(() => read === 2)
  assert.deepEqual(await send('cat', photo), { status: 503, retry: '5', code: 'busy' })
  const small = send('dan', body(0.25))
  await until(() => read === 3)
  const waiting = send('eve', photo) // a place opens in time
  await later(100)
  assert.equal(read, 3)
  end()
  assert.deepEqual((await Promise.all([...first, small, waiting])).map((a) => a.code), ['read', 'read', 'read', 'read'])
})

test('a photo that finds no turn is told when to come again', async (t) => {
  const { send } = await world(t, { clean: async () => { throw Object.assign(new Error('busy'), { name: 'PhotoRefused', status: 503, code: 'busy' }) } })
  assert.deepEqual(await send('ann', body(2)), { status: 503, retry: '5', code: 'busy' })
})

test('a packed body takes the place of the most it may be', async (t) => {
  let end
  const reading = new Promise((done) => { end = done })
  let read = 0
  const { open } = await world(t, { places: { room: 24 * MB, waitMs: 200 }, clean: async () => { read += 1; await reading; throw Object.assign(new Error('read'), { name: 'PhotoRefused', status: 415, code: 'read' }) } })
  const small = gzipSync(body(2))
  assert.ok(small.length < BODY_PLACES.smallBytes)
  const send = (who) => { const it = open(who, { size: small.length, packed: 'gzip' }); it.req.end(small); return it.answer }
  const two = [send('ann'), send('ben')]
  await until(() => read === 2)
  assert.equal((await send('cat')).code, 'busy')
  end()
  assert.deepEqual((await Promise.all(two)).map((a) => a.code), ['read', 'read'])
})

test('one person never has every place', async (t) => {
  let end
  const reading = new Promise((done) => { end = done })
  let read = 0
  const { send } = await world(t, { places: { room: 10 * MB, waitMs: 200 }, clean: async () => { read += 1; await reading; throw Object.assign(new Error('read'), { name: 'PhotoRefused', status: 415, code: 'read' }) } })
  const photo = body(2), mine = [send('ann', photo), send('ann', photo)]
  await until(() => read === 2)
  assert.equal((await send('ann', photo)).code, 'busy')
  const other = send('ben', photo)
  end()
  assert.deepEqual((await Promise.all([...mine, other])).map((a) => a.code), ['read', 'read', 'read'])
  assert.equal((await send('ann', photo)).code, 'read', 'and given back')
})

test('a caller who stops, or leaves, gives the place back; one who sends without saying how much counts as the most', async (t) => {
  const { open, send } = await world(t, { places: { room: 12 * MB, waitMs: 1000, lookMs: 150, bytesPerSecond: 8 * 1024 } })
  const photo = body(2)
  const stops = open('ann', { size: photo.length })
  stops.req.write(photo.subarray(0, MB))
  const leaves = open('ben', { chunked: true }) // (12 MB: it waits for ann's place)
  assert.equal((await stops.answer).status, 408)
  await until(() => stops.gone)
  leaves.req.write(photo.subarray(0, MB))
  const next = send('cat', photo)
  await later(50)
  leaves.req.destroy()
  assert.equal((await next).code, 'read')
  assert.equal((await send('dan', photo)).code, 'read')
})

// The times and speeds of BODY_PLACES, a hundred times as fast.
const FAST = { bytesPerSecond: BODY_PLACES.bytesPerSecond * 100, lookMs: BODY_PLACES.lookMs / 100, leastMs: BODY_PLACES.leastMs / 100, mostMs: BODY_PLACES.mostMs / 100 }
/** Sends it at so many KB a second (as fast again). */
async function slowly(it, bytes, kb) {
  const from = Date.now()
  for (let sent = 0; sent < bytes.length && !it.gone;) {
    const due = Math.min(bytes.length, Math.ceil((Date.now() - from) * kb * 1024 / 10))
    if (due > sent) it.req.write(bytes.subarray(sent, due))
    sent = Math.max(sent, due)
    await later(5)
  }
  it.req.end()
  return it.answer
}

test('a large photo has the time a slow connection needs; one that hardly moves, or takes too long, is stopped', async (t) => {
  const { open } = await world(t, { places: FAST })
  const photo = body(10), from = Date.now()
  const slow = slowly(open('ann', { size: photo.length }), photo, 40)
  assert.deepEqual(await slowly(open('ben', { size: photo.length }), photo, 1), { status: 408, retry: undefined, code: 'too_slow' })
  assert.ok(Date.now() - from < 1000)
  assert.equal((await slow).code, 'read')
  assert.ok(Date.now() - from > FAST.leastMs, 'longer than a small one may take')
  const { open: hurried } = await world(t, { places: { ...FAST, leastMs: 300, mostMs: 600 } })
  assert.equal((await slowly(hurried('ann', { size: photo.length }), photo, 40)).status, 408)
  assert.deepEqual([1, 5, 12].map((mb) => Math.round(timeFor(mb * MB) / 1000)), [120, 205, 360])
})

/** Sends it from a thread of its own, so it goes on while this one stands still: at so many KB a second (FAST's as fast again). */
function fromOutside(t, port, bytes, kb) {
  const worker = new Worker(`
    const { workerData: { port, bytes, kb }, parentPort } = require('node:worker_threads')
    const req = require('node:http').request({ port, host: '127.0.0.1', method: 'POST', agent: false, path: '/api/v1/slates/mine/photos', headers: { 'content-type': 'application/json', 'content-length': bytes.length, authorization: 'Bearer ann' } })
    let over = false, sent = 0
    const say = (said) => { if (!over) { over = true; parentPort.postMessage(said) } }
    req.on('error', () => say({ status: 0 })).on('response', (res) => { let said = ''; res.on('data', (d) => { said += d }).on('end', () => say({ status: res.statusCode, code: JSON.parse(said).error?.code ?? JSON.parse(said).code })) })
    const from = Date.now()
    const more = setInterval(() => {
      const due = Math.min(bytes.length, Math.ceil((Date.now() - from) * kb * 1024 / 10))
      if (due > sent && !over) req.write(bytes.subarray(sent, due))
      sent = Math.max(sent, due)
      if (over || sent === bytes.length) { clearInterval(more); if (!over) req.end() }
    }, 5)
  `, { eval: true, workerData: { port, bytes, kb } })
  t.after(() => worker.terminate())
  return new Promise((done, failed) => { worker.once('message', done).once('error', failed) })
}
/** From when the body is waited for, this server stands still again and again, each time for several looks, until answer is there. */
async function standingStill(answer, began, ms) {
  let said = null, pauses = 0
  answer.then((one) => { said = one }, () => { said = {} })
  await until(began)
  while (!said) {
    // (at first with hardly a moment between: too little is read in one to pass as arriving)
    await (pauses < 4 ? new Promise((next) => { setImmediate(next) }) : later(20))
    if (said) break
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms)
    pauses += 1
  }
  return { ...(await answer), pauses }
}

test('a pause of the server itself is not the sender\'s: an honest photo arrives, one sent slowly on purpose is still stopped', async (t) => {
  const { port, loads } = await world(t, { places: FAST })
  const photo = body(3)
  const honest = await standingStill(fromOutside(t, port, photo, 40), () => loads.length === 1, FAST.lookMs * 3)
  assert.equal(honest.code, 'read')
  assert.ok(honest.pauses >= 2, `the server stood still ${honest.pauses} times`)
  const slow = await standingStill(fromOutside(t, port, photo, 1), () => loads.length === 2, FAST.lookMs * 3)
  assert.deepEqual([slow.status, slow.code], [408, 'too_slow'])
})

// The guards of a pause, each by itself, on a clock the test moves by hand (no real time passes).
const STEP = 100 // lookMs / 10
/** One body being received. tick(took, bytes): the next step's timer fires `took` ms after the last one, with so many bytes in. */
async function receiving(t, places) {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  let now = 0, end
  t.mock.method(performance, 'now', () => now)
  const req = { socket: { bytesRead: 0 }, headers: { 'content-length': '9000000' } }
  const it = { said: null, end: () => end() }
  createBodyPlaces({ lookMs: STEP * 10, bytesPerSecond: 1000, ...places })(req, { who: 'ann', size: 9000000 }, () => new Promise((done) => { end = done }), () => 'read')
    .then((said) => { it.said = said }, (error) => { it.said = error.code })
  const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise((next) => { setImmediate(next) }) }
  await settle()
  it.tick = async (took, bytes) => { now += took; req.socket.bytesRead += bytes; t.mock.timers.tick(STEP); await settle() }
  it.finish = async () => { end(); await settle(); return it.said }
  return it
}

test('the time this server stood still does not count toward the time a body may take', async (t) => {
  const it = await receiving(t, { leastMs: 3000, mostMs: 3000 })
  // 8 pauses of a second each (8 s, far past the 3 s), a normal step after each: 1.6 s of the sender's own time
  for (let i = 0; i < 8; i += 1) { await it.tick(1000, 5000); await it.tick(STEP, 5000) }
  assert.equal(it.said, null, 'still being received')
  assert.equal(await it.finish(), 'read')
})

test('only one pause in a row is excused: a server that stands still at every step still stops who sends nothing', async (t) => {
  const it = await receiving(t, { leastMs: 60000, mostMs: 60000 })
  for (let i = 0; i < 12 && !it.said; i += 1) await it.tick(1000, 0)
  assert.equal(it.said, 'too_slow')
})

test('what came in during a pause is read a step later: a look that ends in the pause is judged only then', async (t) => {
  const it = await receiving(t, { leastMs: 60000, mostMs: 60000 })
  for (let i = 0; i < 9; i += 1) await it.tick(STEP, 90)
  await it.tick(1000, 0) // the look ends here, 810 of 1,000 bytes in, the rest not read yet
  assert.equal(it.said, null)
  await it.tick(STEP, 1500)
  assert.equal(it.said, null)
  assert.equal(await it.finish(), 'read')
})

test('many slow ones of one person leave room for others', async (t) => {
  const { open, send } = await world(t, { places: { ...FAST, room: 31 * MB, waitMs: 3000 } })
  const photo = body(10)
  const mine = Array.from({ length: 6 }, () => slowly(open('ann', { size: photo.length }), photo, 40))
  await later(200)
  const from = Date.now()
  assert.equal((await send('ben', photo)).code, 'read')
  assert.ok(Date.now() - from < 1000)
  await Promise.all(mine)
})

test('an answer in words, as an upload gets it, goes out at once when nothing more is to come', async (t) => {
  let finished = 0
  const server = http.createServer(async (req, res) => {
    res.status = (code) => { res.statusCode = code; return res }
    res.on('finish', () => { finished += 1 })
    if (req.url === '/read') { for await (const _ of req); }
    answerUnread(req, res, 401, 'Sign in to upload.')
  })
  await new Promise((done) => { server.listen(0, '127.0.0.1', done) })
  t.after(() => server.close())
  for (const path of ['/', '/read']) {
    const from = Date.now()
    const res = await fetch(`http://127.0.0.1:${server.address().port}${path}`, { method: 'POST', body: 'words' })
    assert.deepEqual([res.status, res.headers.get('content-type'), await res.text()], [401, 'text/plain; charset=utf-8', 'Sign in to upload.'])
    await later(50)
    assert.ok(Date.now() - from < 1000, path)
    assert.equal(finished, path === '/' ? 1 : 2, 'nothing is left open here')
  }
})

test('a size is what the request says, and every limit an action names can be read', () => {
  const limit = limitBytes('12mb')
  assert.deepEqual([limit, limitBytes('100kb'), limitBytes('5')], [12 * MB, 100 * 1024, 5])
  assert.throws(() => limitBytes('lots'))
  assert.equal(announced({ headers: { 'content-length': String(3 * MB) } }, limit), 3 * MB)
  assert.equal(announced({ headers: { 'transfer-encoding': 'chunked' } }, limit), limit)
  assert.equal(announced({ headers: { 'content-length': '900' } }, limit), 0)
  assert.equal(announced({ headers: { 'content-length': '900', 'content-encoding': 'identity' } }, limit), 0)
  assert.equal(announced({ headers: { 'content-length': '900', 'content-encoding': 'gzip' } }, limit), limit, 'packed, it may be as large as any')
  assert.equal(announced({ headers: { 'content-length': String(13 * MB) } }, limit), 0, 'refused by its size alone')
  assert.equal(problem(503, 'busy', 'x', { retryAfter: 5 }).retryAfter, 5)
})
