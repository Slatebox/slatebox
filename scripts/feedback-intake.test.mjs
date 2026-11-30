// Slatebox Cloud's feedback intake (web/app/server/feedback/intake.mjs, core.mjs intake): the one route a
// self-hosted server relays a person's feedback to. Off Cloud it is the API's unknown route; on Cloud it
// takes one application/json object of at most 1.5 MB (no cookies, no CORS: servers call it, web pages
// cannot), checks its fields and links, checks a registered install's proof (a confirmed registration
// only), limits by install and by address, and keeps the same words from the same sender once a day.
// Run: node --test scripts/feedback-intake.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import express from 'express'
import { INTAKE_PATH, LIMITS } from '../web/app/imports/api/common/feedback.mjs'
import { intakeRoutes } from '../web/app/server/feedback/intake.mjs'
import { installProof } from '../web/app/server/feedback/relay.mjs'
import { DAILY_CAPS, DEDUPE_MS, INTAKE_CAPS } from '../web/app/server/feedback/core.mjs'
import { createRegistrations } from '../web/app/server/installs/registrations-core.mjs'
import { jpegBase64, makeFeedback } from './feedback-test-stores.mjs'

const INSTALL = '3f1c2a4b-5d6e-4f70-8a9b-0c1d2e3f4a5b'
const UNCONFIRMED = '7a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d'
const regRows = new Map()
const registrations = createRegistrations({
  store: {
    get: async (id) => regRows.get(id) ?? null,
    insert: async (row) => { regRows.set(row._id, { ...row }) },
    update: async (id, fields) => { const row = regRows.get(id); if (row) Object.assign(row, fields); return Boolean(row) },
  },
  key: async () => Buffer.alloc(32, 9),
  origin: 'https://app.slatebox.test',
})
const registerOne = async (installId) => (await registrations.register({ installId, email: 'ops@example.test', version: '0.5.0', method: 'local', os: 'linux', arch: 'x64', teamSize: 'team' })).body.removeToken
const removeToken = await registerOne(INSTALL)
// INSTALL's owner pressed Confirm; UNCONFIRMED's never did (anyone can register a throwaway address).
regRows.get(INSTALL).confirmedAt = new Date('2026-11-01T00:00:00Z')
const unconfirmedToken = await registerOne(UNCONFIRMED)

async function serve(t, { cloud = true } = {}) {
  const world = makeFeedback({ cloud, proofOk: registrations.proofOk })
  const app = express()
  for (const route of intakeRoutes({
    gate: () => cloud,
    service: () => world.service,
    address: (req) => req.headers['x-test-address'] || null,
    proxy: (address) => address.startsWith('10.'),
  })) app[route.method.toLowerCase()](route.path, route.handler)
  const server = app.listen(0, '127.0.0.1')
  await new Promise((resolve) => server.once('listening', resolve))
  t.after(() => new Promise((resolve) => server.close(resolve)))
  const base = `http://127.0.0.1:${server.address().port}`
  const post = async (body, { address = '203.0.113.7', raw = null, method = 'POST', type = 'application/json' } = {}) => {
    const response = await fetch(base + INTAKE_PATH, {
      method,
      headers: { 'content-type': type, 'x-test-address': address, origin: 'https://boards.example.test' },
      body: method === 'POST' ? raw ?? JSON.stringify(body) : undefined,
    })
    const text = await response.text()
    const json = /json/.test(response.headers.get('content-type') || '')
    return { status: response.status, headers: response.headers, body: text && json ? JSON.parse(text) : text || null }
  }
  return { ...world, post }
}

const message = (extra = {}) => ({
  v: 1, kind: 'idea', text: 'Please add PDF export', contact: null, screenshot: null,
  app: { version: '2.2.1', build: 'abcdef012345', edition: 'selfhost' }, browser: 'Firefox 133 on Linux', page: 'canvas', install: null, ...extra,
})

test('off Slatebox Cloud the intake is the unknown route, and keeps nothing', async (t) => {
  const { post, store } = await serve(t, { cloud: false })
  const answer = await post(message())
  assert.equal(answer.status, 404)
  assert.deepEqual(answer.body, { ok: false, error: 'unknown_route' })
  assert.equal(store.rows.length, 0)
})

test('on Cloud: servers only (application/json, no CORS, no cookies); one item kept as from a self-hosted install, with no account', async (t) => {
  const { post, store } = await serve(t)
  // A web page can post text/plain or a form without a preflight: refused, and kept nowhere.
  for (const type of ['text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x']) {
    const refused = await post(message({ text: `from a page ${type}` }), { type })
    assert.equal(refused.status, 415, type)
    assert.deepEqual(refused.body, { ok: false, error: 'json_only' })
  }
  // and no preflight is answered: there are no CORS headers, so a page's application/json post is never sent
  const preflight = await post(null, { method: 'OPTIONS' })
  assert.notEqual(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), null)
  assert.equal(store.rows.length, 0)
  const answer = await post(message({ contact: { email: 'Ops@Example.test' }, screenshot: { type: 'image/jpeg', data: jpegBase64(500) } }), { type: 'application/json; charset=utf-8' })
  assert.equal(answer.status, 201)
  assert.deepEqual(answer.body, { ok: true, id: 'fb2' })
  assert.equal(answer.headers.get('access-control-allow-origin'), null)
  assert.equal(answer.headers.get('cache-control'), 'no-store')
  const [row] = store.rows
  assert.equal(row.source, 'selfhost')
  assert.equal(row.userId, null)
  assert.equal(row.status, 'new')
  // an address a self-hosted person typed is never checked: a reply leaves out what they wrote
  assert.deepEqual(row.contact, { ok: true, email: 'ops@example.test', verified: false })
  assert.deepEqual(row.app, { version: '2.2.1', build: 'abcdef012345', edition: 'selfhost' })
  assert.equal(row.install, null)
  assert.equal(row.addressHash, 'h:203.0.113.7', 'a keyed hash of the address, never the address')
  assert.ok(!JSON.stringify(row).includes('"203.0.113.7"'))
  assert.equal(row.shotId, 'fb1')
})

test('fields: one JSON object of the declared fields, version 1, at most 4000 characters and 5 links, a JPEG of at most 1 MB', async (t) => {
  const { post, store } = await serve(t)
  const fields = async (body) => (await post(body)).body.fields
  assert.deepEqual(Object.keys(await fields(message({ slateId: 'abc' }))), ['slateId'], 'a slate id is not a field Slatebox takes')
  assert.deepEqual(Object.keys(await fields(message({ userId: 'u1', hostname: 'acme' }))), ['userId', 'hostname'])
  assert.deepEqual(Object.keys(await fields(message({ v: 2 }))), ['v'])
  assert.deepEqual(Object.keys(await fields(message({ text: '' }))), ['text'])
  assert.deepEqual(Object.keys(await fields(message({ text: 'x'.repeat(LIMITS.text + 1) }))), ['text'])
  assert.deepEqual(Object.keys(await fields(message({ text: Array.from({ length: 6 }, (_, i) => `https://spam${i}.test`).join(' ') }))), ['text'])
  assert.deepEqual(Object.keys(await fields(message({ kind: 'rant' }))), ['kind'])
  assert.deepEqual(Object.keys(await fields(message({ contact: { email: 'ops@example.test', phone: '1' } }))), ['contact'])
  assert.deepEqual(Object.keys(await fields(message({ app: { version: '2.2.1', build: 'abcdef0', edition: 'cloud' } }))), ['app'])
  assert.deepEqual(Object.keys(await fields(message({ screenshot: { type: 'image/jpeg', data: Buffer.from('<svg/>').toString('base64') } }))), ['screenshot'], 'the bytes must be a JPEG')
  assert.equal((await post(null, { raw: '[1,2]' })).status, 400)
  assert.equal((await post(null, { raw: '{not json' })).status, 400)
  assert.equal(store.rows.length, 0)
})

test('a body over 1.5 MB is refused as too large, and nothing of it is kept', async (t) => {
  const { post, store } = await serve(t)
  const big = message({ screenshot: { type: 'image/jpeg', data: 'A'.repeat(LIMITS.bodyBytes) } })
  const answer = await post(big)
  assert.equal(answer.status, 413)
  assert.deepEqual(answer.body, { ok: false, error: 'too_large' })
  assert.equal(store.rows.length, 0)
})

test('a registered install\'s proof (signed with its removal token) verifies it; a wrong or stale one does not', async (t) => {
  const { post, store, clock } = await serve(t)
  const ts = clock.now()
  const good = installProof({ state: 'registered', installId: INSTALL, removeToken }, 'Please add PDF export', ts)
  assert.equal((await post(message({ install: good }))).status, 201)
  assert.deepEqual(store.rows[0].install, { id: INSTALL, verified: true })
  const forged = installProof({ state: 'registered', installId: INSTALL, removeToken: 'x'.repeat(43) }, 'Another idea', ts)
  assert.equal((await post(message({ text: 'Another idea', install: forged }))).status, 201)
  assert.deepEqual(store.rows[1].install, { id: INSTALL, verified: false })
  // a proof for other words does not carry over
  const copied = { ...good }
  assert.equal((await post(message({ text: 'Third idea', install: copied }))).status, 201)
  assert.equal(store.rows[2].install.verified, false)
  const stale = installProof({ state: 'registered', installId: INSTALL, removeToken }, 'Old idea', ts - 11 * 60_000)
  const answer = await post(message({ text: 'Old idea', install: stale }))
  assert.equal(answer.status, 400)
  assert.deepEqual(Object.keys(answer.body.fields), ['install'])
  assert.equal((await post(message({ text: 'Bad id', install: { id: 'not-a-uuid', ts, proof: 'p' } }))).status, 400)
})

test('only a confirmed registration verifies: a new unconfirmed one, or one since removed, proves nothing', async (t) => {
  const { post, store, clock } = await serve(t)
  const fresh = installProof({ state: 'registered', installId: UNCONFIRMED, removeToken: unconfirmedToken }, 'From a throwaway address', clock.now())
  assert.equal((await post(message({ text: 'From a throwaway address', install: fresh }))).status, 201)
  assert.deepEqual(store.rows[0].install, { id: UNCONFIRMED, verified: false }, 'kept, under the unverified limits')
  const kept = regRows.get(INSTALL)
  regRows.delete(INSTALL)
  t.after(() => regRows.set(INSTALL, kept))
  const removed = installProof({ state: 'registered', installId: INSTALL, removeToken }, 'After removal', clock.now())
  assert.equal((await post(message({ text: 'After removal', install: removed }))).status, 201)
  assert.deepEqual(store.rows[1].install, { id: INSTALL, verified: false })
})

test('limits: a verified install by its id, 60 a day; anything else by address, 10 an hour, and 200 a day together', async (t) => {
  const { post, clock } = await serve(t)
  for (let i = 0; i < INTAKE_CAPS.verifiedPerDay; i += 1) {
    const text = `verified ${i}`
    assert.equal((await post(message({ text, install: installProof({ state: 'registered', installId: INSTALL, removeToken }, text, clock.now()) }), { address: '10.0.0.5' })).status, 201, text)
  }
  const over = await post(message({ text: 'one more', install: installProof({ state: 'registered', installId: INSTALL, removeToken }, 'one more', clock.now()) }), { address: '10.0.0.5' })
  assert.equal(over.status, 429)
  assert.equal(over.body.error, 'rate_limited')
  assert.equal(over.headers.get('retry-after'), '3600')
  // an unverified sender is counted by its address: the same install's address is not the limit's key
  for (let i = 0; i < INTAKE_CAPS.unverifiedPerHour; i += 1) assert.equal((await post(message({ text: `plain ${i}` }), { address: '198.51.100.9' })).status, 201)
  assert.equal((await post(message({ text: 'plain over' }), { address: '198.51.100.9' })).status, 429)
  assert.equal((await post(message({ text: 'someone else' }), { address: '198.51.100.10' })).status, 201, 'another address is its own count')
  clock.advance(61 * 60_000)
  assert.equal((await post(message({ text: 'next hour' }), { address: '198.51.100.9' })).status, 201, 'the hour passes')
})

test('unverified senders together: 200 a day, proxies included (a proxy address is not counted on its own)', async (t) => {
  const { post } = await serve(t)
  for (let i = 0; i < INTAKE_CAPS.unverifiedPerDay; i += 1) assert.equal((await post(message({ text: `proxy ${i}` }), { address: '10.1.1.1' })).status, 201)
  assert.equal((await post(message({ text: 'proxy over' }), { address: '10.1.1.1' })).status, 429)
  assert.equal((await post(message({ text: 'direct over' }), { address: '203.0.113.50' })).status, 429)
})

test('the same words from the same sender within a day are answered as received and kept once; someone else\'s are their own', async (t) => {
  const { post, store, clock } = await serve(t)
  const first = await post(message())
  const again = await post(message())
  assert.equal(again.status, 201)
  assert.equal(again.body.id, first.body.id)
  assert.equal(store.rows.length, 1)
  // the same short words from another address, with their own email: kept, with that email, under their own id
  const other = await post(message({ contact: { email: 'bo@example.test' } }), { address: '198.51.100.20' })
  assert.equal(other.status, 201)
  assert.notEqual(other.body.id, first.body.id)
  assert.equal(store.rows.length, 2)
  assert.equal(store.rows[1].contact.email, 'bo@example.test')
  clock.advance(DEDUPE_MS + 1000)
  const later = await post(message())
  assert.notEqual(later.body.id, first.body.id)
  assert.equal(store.rows.length, 3)
})

test('every verified install together: at most 1000 a day; pictures: at most 300 a day, then the words go without one', async (t) => {
  const { post, store, clock } = await serve(t)
  // fill the day's counts directly (the verified ones from many installs, and pictures)
  const at = new Date(clock.now())
  for (let i = 0; i < INTAKE_CAPS.verifiedAllPerDay; i += 1) store.rows.push({ _id: `v${i}`, source: 'selfhost', install: { id: `other-${i % 40}`, verified: true }, createdAt: at, shotId: null })
  const over = await post(message({ text: 'one more verified', install: installProof({ state: 'registered', installId: INSTALL, removeToken }, 'one more verified', clock.now()) }))
  assert.equal(over.status, 429)
  store.rows.length = 0
  for (let i = 0; i < DAILY_CAPS.shots; i += 1) store.rows.push({ _id: `s${i}`, source: 'cloud', createdAt: at, shotId: `p${i}` })
  const noPicture = await post(message({ text: 'with a picture', screenshot: { type: 'image/jpeg', data: jpegBase64(500) } }))
  assert.equal(noPicture.status, 201)
  assert.equal(store.rows.at(-1).shotId, null, 'kept without the picture')
})

test('a failure inside answers 503 unavailable, never the error', async (t) => {
  const world = await serve(t)
  world.store.insert = async () => { throw new Error('database down: mongodb://secret@db') }
  const answer = await world.post(message({ text: 'when the database is down' }))
  assert.equal(answer.status, 503)
  assert.deepEqual(answer.body, { ok: false, error: 'unavailable' })
})
