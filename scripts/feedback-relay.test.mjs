// A self-hosted server's feedback (web/app/server/feedback/relay.mjs, core.mjs submit): it goes to its own
// admin unless the person picks Slatebox; only then does the server send one POST to Slatebox Cloud, and
// never while the admin (or the server's settings) turned that off. What goes is the allowed fields only:
// no slate id, no account, no host name, the picture only when attached, an address only when the person
// ticked "OK to contact me", and the install's proof only while it is registered.
// Run: node --test scripts/feedback-relay.test.mjs
import assert from 'node:assert/strict'
import { createHash, createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { FEEDBACK_WORDS, INTAKE_PATH, proofMessage } from '../web/app/imports/api/common/feedback.mjs'
import { RELAY_FIELDS, RELAY_TIMEOUT_MS, createRelay } from '../web/app/server/feedback/relay.mjs'
import { DAILY_CAPS, centralOn } from '../web/app/server/feedback/core.mjs'
import { jpegBase64, makeFeedback } from './feedback-test-stores.mjs'

const INSTALL = '3f1c2a4b-5d6e-4f70-8a9b-0c1d2e3f4a5b'
const TOKEN = 'r'.repeat(43)
const ada = { kind: 'person', userId: 'ada' }

function selfHosted({ central = true, registration = null, answer = { status: 201, body: { ok: true, id: 'cloud-1' } }, fails = false } = {}) {
  const calls = []
  const relay = createRelay({
    fetch: async (url, init) => {
      calls.push({ url, init, body: JSON.parse(init.body) })
      if (fails) throw new Error('getaddrinfo ENOTFOUND')
      return { status: answer.status, json: async () => answer.body }
    },
    registration: async () => registration,
    version: '2.2.1',
    origin: 'https://app.slatebox.test',
    now: () => 1_764_504_000_000,
  })
  return { ...makeFeedback({ cloud: false, central, relay }), calls }
}

test('to the admin (the default on a self-hosted server): kept here, and nothing is sent anywhere', async () => {
  const { service, store, calls } = selfHosted()
  const sent = await service.submit(ada, { text: 'The sidebar is too narrow', kind: 'problem' })
  assert.deepEqual(sent, { id: 'fb1', to: 'admin', received: true })
  const explicit = await service.submit(ada, { text: 'And the font is small', to: 'admin' })
  assert.equal(explicit.to, 'admin')
  assert.equal(calls.length, 0, 'no network call')
  assert.deepEqual(store.rows.map((row) => row.source), ['local', 'local'])
})

test('when the admin turned sending to Slatebox off: refused, and nothing is sent', async () => {
  const { service, store, calls } = selfHosted({ central: false })
  await assert.rejects(service.submit(ada, { text: 'Please add Gantt charts', to: 'slatebox' }), { status: 403, code: 'central_off' })
  assert.equal(calls.length, 0)
  assert.equal(store.rows.length, 0)
  assert.deepEqual((await service.destination('slatebox')).refusal?.code, 'central_off')
  assert.equal((await service.destination('admin')).refusal, null)
})

test('the server\'s settings can keep it off for good: the admin\'s switch cannot turn it on', () => {
  assert.equal(centralOn({}), true, 'on by default')
  assert.equal(centralOn({ row: { central: false } }), false, 'the admin turned it off')
  assert.equal(centralOn({ hardOff: true, row: { central: true } }), false, 'settings win')
  const glue = readFileSync(new URL('../web/app/server/feedback/meteor.js', import.meta.url), 'utf8')
  assert.match(glue, /const hardOff = \(\) => Meteor\.settings\.selfHosted\?\.feedback\?\.central === false/)
  assert.match(glue, /if \(hardOff\(\)\) throw new Meteor\.Error\('locked'/)
  assert.match(glue, /await admin\(this\.userId\)\s*\n\s*if \(!selfHosted\(\)\) throw/, 'only the server administrator changes it')
})

test('to Slatebox: one POST with exactly the allowed fields, kept nowhere here', async () => {
  const { service, store, calls } = selfHosted()
  const sent = await service.submit({ kind: 'person', userId: 'ada' }, {
    text: 'Export to PDF please', kind: 'idea', to: 'slatebox', page: 'canvas', browser: 'Firefox 133 on Linux',
  })
  assert.deepEqual(sent, { id: 'cloud-1', to: 'slatebox', received: true })
  assert.equal(store.rows.length, 0, 'what went to Slatebox is not in this server\'s queue')
  assert.equal(calls.length, 1)
  const [{ url, init, body }] = calls
  assert.equal(url, 'https://app.slatebox.test' + INTAKE_PATH)
  assert.equal(init.method, 'POST')
  assert.equal(init.redirect, 'error')
  assert.equal(init.credentials, 'omit')
  assert.ok(init.signal, `times out (${RELAY_TIMEOUT_MS} ms)`)
  assert.deepEqual(init.headers, { 'content-type': 'application/json', 'user-agent': 'Slatebox/2.2.1 (self-hosted)' })
  assert.deepEqual(Object.keys(body).sort(), [...RELAY_FIELDS].sort())
  assert.deepEqual(body, {
    v: 1, kind: 'idea', text: 'Export to PDF please', contact: null, screenshot: null,
    app: { version: '2.2.1', build: 'abcdef012345', edition: 'selfhost' }, browser: 'Firefox 133 on Linux', page: 'canvas', install: null,
  })
  const raw = init.body
  for (const leak of ['ada', 'userId', 'shareId', 'slateId', 'orgId', 'hostname', 'boards.example', '203.0.113']) assert.ok(!raw.includes(leak), `no ${leak}`)
})

test('the address goes only when the person ticked "OK to contact me"; the picture only when they attached it', async () => {
  const { service, calls } = selfHosted()
  await service.submit(ada, { text: 'One', to: 'slatebox' })
  assert.equal(calls[0].body.contact, null, 'their account address does not go unasked')
  await service.submit(ada, { text: 'Two', to: 'slatebox', contactOk: true })
  assert.deepEqual(calls[1].body.contact, { email: 'ada@example.test' })
  await service.submit(ada, { text: 'Three', to: 'slatebox', contactOk: true, email: 'me@example.test' })
  assert.deepEqual(calls[2].body.contact, { email: 'me@example.test' })
  const picture = jpegBase64(300)
  await service.submit(ada, { text: 'Four', to: 'slatebox', screenshot: { type: 'image/jpeg', data: picture } })
  assert.deepEqual(calls[3].body.screenshot, { type: 'image/jpeg', data: picture })
  assert.equal(calls[0].body.screenshot, null, 'nothing from the slate without the picture')
})

test('the install\'s proof goes only while it is registered: its id, the time, and an HMAC under its removal token', async () => {
  const text = 'Signed idea'
  const registered = selfHosted({ registration: { state: 'registered', installId: INSTALL, removeToken: TOKEN, email: 'ops@example.test' } })
  await registered.service.submit(ada, { text, to: 'slatebox' })
  const { install } = registered.calls[0].body
  const want = createHmac('sha256', TOKEN).update(proofMessage(INSTALL, 1_764_504_000_000, createHash('sha256').update(text).digest('hex'))).digest('base64url')
  assert.deepEqual(install, { id: INSTALL, ts: 1_764_504_000_000, proof: want })
  assert.ok(!registered.calls[0].init.body.includes(TOKEN), 'the removal token itself never goes')
  assert.ok(!registered.calls[0].init.body.includes('ops@example.test'), 'nor the registration\'s address')
  for (const registration of [null, { state: 'removed', installId: INSTALL, removeToken: TOKEN }, { state: 'registered', installId: INSTALL }]) {
    const world = selfHosted({ registration })
    await world.service.submit(ada, { text, to: 'slatebox' })
    assert.equal(world.calls[0].body.install, null, JSON.stringify(registration))
  }
})

test('when Slatebox cannot be reached: the person is offered their admin instead', async () => {
  const down = selfHosted({ fails: true })
  await assert.rejects(down.service.submit(ada, { text: 'Hello', to: 'slatebox' }), { status: 503, code: 'unreachable', message: FEEDBACK_WORDS.unreachable })
  const broken = selfHosted({ answer: { status: 502, body: null } })
  await assert.rejects(broken.service.submit(ada, { text: 'Hello', to: 'slatebox' }), { code: 'unreachable' })
  const busy = selfHosted({ answer: { status: 429, body: { ok: false, error: 'rate_limited', retryAfter: 60 } } })
  await assert.rejects(busy.service.submit(ada, { text: 'Hello', to: 'slatebox' }), { status: 429, code: 'rate_limited', retryAfter: 60 })
  const dialog = readFileSync(new URL('../web/app/imports/ui/components/feedback/FeedbackDialog.jsx', import.meta.url), 'utf8')
  assert.match(dialog, /if \(e\?\.error === 'unreachable' && options && !options\.cloud\) setUnreachable\(true\)/)
  assert.match(dialog, /action=\{<Button[^>]*onClick=\{\(\) => send\('admin'\)\}>\{admin \? FEEDBACK_WORDS\.keepHere : FEEDBACK_WORDS\.toAdmin\}<\/Button>\}/)
})

test('a send that never reached Slatebox gives its count back: a guest retrying while offline is not locked out', async () => {
  let up = false
  const calls = []
  const relay = createRelay({
    fetch: async (_url, init) => {
      calls.push(JSON.parse(init.body))
      if (!up) throw new Error('getaddrinfo ENOTFOUND')
      return { status: 201, json: async () => ({ ok: true, id: `cloud-${calls.length}` }) }
    },
    registration: async () => null,
    version: '2.2.1',
    origin: 'https://app.slatebox.test',
  })
  const { service } = makeFeedback({ cloud: false, relay })
  const guest = { kind: 'guest', userId: 'g1' }
  for (let i = 0; i < DAILY_CAPS.guest + 3; i += 1) await assert.rejects(service.submit(guest, { text: 'offline', to: 'slatebox' }), { code: 'unreachable' })
  up = true
  for (let i = 0; i < DAILY_CAPS.guest; i += 1) assert.equal((await service.submit(guest, { text: `online ${i}`, to: 'slatebox' })).to, 'slatebox')
  await assert.rejects(service.submit(guest, { text: 'over', to: 'slatebox' }), { status: 429 })
})

test('a guest sends 3 a day and a person 20, counted before anything leaves the server', async () => {
  const { service, calls } = selfHosted()
  const guest = { kind: 'guest', userId: 'g1' }
  for (let i = 0; i < DAILY_CAPS.guest; i += 1) await service.submit(guest, { text: `guest ${i}`, to: 'slatebox' })
  await assert.rejects(service.submit(guest, { text: 'guest over', to: 'slatebox' }), { status: 429, code: 'rate_limited' })
  assert.equal(calls.length, DAILY_CAPS.guest)
})
