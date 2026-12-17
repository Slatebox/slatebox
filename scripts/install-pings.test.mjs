// The anonymous install count: Slatebox Cloud's route and store (pings-core.mjs), a self-hosted
// server's weekly ping and its off switches (telemetry-core.mjs), the image's settings
// (self-host/.../settings.mjs telemetrySetting), and the glue's guards.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import {
  ACTIVE_DEDUPE_MS, DISKS, EVENTS, FIELDS, PING_PATH, REASONS, PINGS_PER_HOUR, PingError, RETENTION_DAYS, countryOf, createPings, pingQuery, pingRoutes, readPing, seatBucket,
} from '../web/app/server/installs/pings-core.mjs'
import {
  ACTIVE_EVERY_MS, CENTRAL_ORIGIN, RETRY_AFTER_MS, ROW_ID, createHeartbeat, doNotTrack, heartbeatBody, methodOf, originOf, telemetryState, telemetryView,
} from '../web/app/server/installs/telemetry-core.mjs'
import { TELEMETRY_WORDS, telemetryNote } from '../web/app/imports/ui/pages/admin/registration-view.mjs'
import { SETTINGS, telemetrySetting } from '../self-host/rootfs/opt/slatebox/lib/settings.mjs'
import { AUDIT_ACTIONS } from '../web/app/server/audit/events.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const T0 = Date.parse('2026-12-09T12:00:00Z')
const DAY = 86_400_000
const ID = '0b7f3c4e-2d1a-4c5b-9e8f-1a2b3c4d5e6f'
const ID2 = '1c8a4d5f-3e2b-4d6c-af90-2b3c4d5e6f70'
const started = (extra = {}) => ({ event: 'install_started', version: '2.17.12', installerVersion: '0.5.7', method: 'npx', os: 'darwin', arch: 'arm64', installId: ID, ...extra })
const active = (extra = {}) => ({ event: 'active', version: '2.17.14', method: 'docker', os: 'linux', arch: 'x64', installId: ID, seats: '2-10', ...extra })

// ---------- an in-memory store with the filters pingQuery writes for MongoDB ----------
const pass = (row, filter = {}) => Object.entries(pingQuery(filter)).every(([key, want]) => {
  const have = row[key]
  if (want && typeof want === 'object' && !(want instanceof Date)) {
    if (want.$in) return want.$in.includes(have)
    if (want.$gte) return have >= want.$gte
  }
  return have === want
})
function memoryStore() {
  const rows = []
  return {
    rows,
    insert: async (doc) => { rows.push(structuredClone(doc)) },
    recentActive: async (installId, since) => rows.some((r) => r.event === 'active' && r.installId === installId && r.at >= since),
    count: async (filter) => rows.filter((r) => pass(r, filter)).length,
    tally: async (field, filter) => {
      const counts = new Map()
      for (const r of rows.filter((x) => pass(x, filter) && x[field] !== undefined)) counts.set(r[field], (counts.get(r[field]) || 0) + 1)
      return [...counts].map(([value, count]) => ({ value, count }))
    },
    distinct: async (field, filter) => new Set(rows.filter((r) => pass(r, filter)).map((r) => r[field])).size,
  }
}

// ---------- a fake request and response ----------
function request({ headers = {}, body, parsed, address = '203.0.113.9' } = {}) {
  const req = new EventEmitter()
  Object.assign(req, { method: 'POST', headers, socket: { remoteAddress: address } })
  if (parsed !== undefined) req.body = parsed
  setImmediate(() => { if (body) req.emit('data', Buffer.from(body)); req.emit('end') })
  return req
}
function response() {
  const res = { statusCode: 200, headers: {}, body: '' }
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v }
  res.end = (text = '') => { res.body = String(text); res.ended = true }
  return res
}

test('a ping holds exactly these fields; anything else is refused', () => {
  assert.deepEqual(FIELDS, ['event', 'version', 'installerVersion', 'method', 'os', 'arch', 'installId', 'outcome', 'step', 'reason', 'docker', 'disk', 'seats'])
  // install_previewed (adoption metrics 2026-12-11): the plan shown, before anyone approved it
  assert.deepEqual(EVENTS, ['install_previewed', 'install_started', 'install_completed', 'upgrade_completed', 'active'])
  assert.deepEqual(readPing(started({ event: 'install_previewed' })), started({ event: 'install_previewed' }))
  assert.throws(() => readPing(started({ event: 'install_previewed', outcome: 'ok' })), (e) => e instanceof PingError && e.message.startsWith('outcome:'))
  assert.deepEqual(readPing(started()), started())
  assert.deepEqual(readPing(active()), active())
  assert.deepEqual(readPing(started({ event: 'install_completed', outcome: 'fail', step: 'health' })), started({ event: 'install_completed', outcome: 'fail', step: 'health' }))
  assert.equal(readPing(started({ os: 'plan9' })).os, 'other')
  const refused = (body, field) => assert.throws(() => readPing(body), (e) => e instanceof PingError && e.status === 400 && e.message.startsWith(`${field}:`), field)
  refused(started({ email: 'ops@example.com' }), 'email')
  refused(started({ hostname: 'box.example.com' }), 'hostname')
  refused(started({ ip: '203.0.113.9' }), 'ip')
  refused(started({ event: 'opened' }), 'event')
  refused(started({ method: 'k8s' }), 'method')
  refused(started({ installId: 'mac-address-00:11:22' }), 'installId')
  refused(started({ version: '<script>' }), 'version')
  refused(started({ arch: 'X64; rm -rf' }), 'arch')
  refused(started({ outcome: 'ok' }), 'outcome')
  refused(started({ seats: '1' }), 'seats')
  refused(started({ event: 'install_completed' }), 'outcome')
  refused(started({ event: 'install_completed', outcome: 'ok', step: 'pull' }), 'step')
  refused(started({ event: 'install_completed', outcome: 'fail', step: 'Not A Step!' }), 'step')
  refused(active({ seats: '7' }), 'seats')
  refused(active({ seats: undefined }), 'seats')
  assert.throws(() => readPing([]), PingError)
  assert.throws(() => readPing(null), PingError)
  assert.deepEqual(['0', 1, 2, 10, 11, 50, 51, 5000].map(seatBucket), ['1', '1', '2-10', '2-10', '11-50', '11-50', '51+', '51+'])
})

test('a failure says why: a reason code, the Docker version as major.minor and a disk range; only with a fail', async () => {
  // The installer's list (packages/slatebox/src/failure.mjs), the same codes in the same order.
  const installer = await import('../packages/slatebox/src/failure.mjs')
  assert.deepEqual(REASONS, installer.REASONS)
  assert.deepEqual(DISKS, installer.DISK_BUCKETS)
  const fail = (extra = {}) => started({ event: 'install_completed', outcome: 'fail', step: 'image', ...extra })
  assert.deepEqual(readPing(fail({ reason: 'pull_timeout', docker: '29.4', disk: '5-20' })), fail({ reason: 'pull_timeout', docker: '29.4', disk: '5-20' }))
  assert.deepEqual(readPing(fail({ event: 'upgrade_completed', reason: 'disk_full' })), fail({ event: 'upgrade_completed', reason: 'disk_full' }))
  // A code a newer installer sends is counted as other, never refused (the count is never lost).
  assert.equal(readPing(fail({ reason: 'gremlins' })).reason, 'other')
  const refused = (body, field) => assert.throws(() => readPing(body), (e) => e instanceof PingError && e.status === 400 && e.message.startsWith(`${field}:`), field)
  refused(fail({ reason: '/home/ana/.slatebox: no space left' }), 'reason')
  refused(fail({ reason: 'x'.repeat(40) }), 'reason')
  refused(fail({ docker: '29.4.0' }), 'docker')
  refused(fail({ docker: 'ana@box' }), 'docker')
  refused(fail({ disk: '12 GB' }), 'disk')
  refused(started({ event: 'install_completed', outcome: 'ok', reason: 'network' }), 'reason')
  refused(started({ event: 'install_completed', outcome: 'ok', docker: '29.4' }), 'docker')
  refused(started({ reason: 'network' }), 'reason')
  refused(started({ disk: '0-5' }), 'disk')
  refused(active({ docker: '29.4' }), 'docker')
  // The view: failures by reason next to failures by step; older pings without a reason are not counted there.
  let now = T0
  const store = memoryStore()
  const pings = createPings({ store, now: () => now })
  now = T0 - 60_000
  await pings.record(fail({ reason: 'pull_timeout', docker: '29.4', disk: '5-20' }))
  await pings.record(fail({ installId: ID2, reason: 'pull_timeout' }))
  await pings.record(fail({ installId: ID2, step: 'health', reason: 'unknown' }))
  await pings.record(fail({ step: 'preflight' }))
  now = T0
  const view = await pings.view()
  assert.deepEqual(view.week.failedReasons, [{ value: 'pull_timeout', count: 2 }, { value: 'unknown', count: 1 }])
  assert.deepEqual(view.week.failedSteps, [{ value: 'image', count: 2 }, { value: 'health', count: 1 }, { value: 'preflight', count: 1 }])
  for (const row of store.rows) for (const key of Object.keys(row)) assert.ok([...FIELDS, 'country', 'at'].includes(key), key)
  assert.match(read('imports/ui/pages/admin/Installs.jsx'), /Why, 7 days: \$\{steps\(data\.week\.failedReasons/)
})

test('the country is Cloudflare\'s two letters or nothing', () => {
  assert.equal(countryOf({ 'cf-ipcountry': 'us' }), 'US')
  for (const value of [undefined, '', 'XX', 'T1', 'USA', '12', '<x>']) assert.equal(countryOf({ 'cf-ipcountry': value }), null, String(value))
})

test('stored: the fields, a country, a time; never an address. A second weekly ping from the same install is dropped', async () => {
  let now = T0
  const store = memoryStore()
  const pings = createPings({ store, now: () => now })
  assert.deepEqual(await pings.record(started(), { country: 'DE' }), { stored: true })
  assert.deepEqual(store.rows[0], { ...started(), country: 'DE', at: new Date(T0) })
  assert.deepEqual(await pings.record(active()), { stored: true })
  now += DAY
  assert.deepEqual(await pings.record(active()), { stored: false }, 'one a week')
  now = T0 + ACTIVE_DEDUPE_MS + 1
  assert.deepEqual(await pings.record(active()), { stored: true })
  for (const row of store.rows) for (const key of Object.keys(row)) assert.ok([...FIELDS, 'country', 'at'].includes(key), key)
})

test('the view: counts only, today and 7 days, failures by step, running installs counted once', async () => {
  let now = T0
  const store = memoryStore()
  const pings = createPings({ store, now: () => now })
  now = T0 - 3 * DAY
  await pings.record(started({ installId: ID2 }))
  await pings.record(started({ installId: ID2, event: 'install_completed', outcome: 'fail', step: 'pull' }))
  await pings.record(active({ installId: ID2, seats: '1' }), { country: 'US' })
  now = T0 - 10 * DAY
  await pings.record(started())
  now = T0 - 60_000
  await pings.record(started({ event: 'install_previewed' }))
  await pings.record(started({ installId: ID2, event: 'install_previewed' }))
  await pings.record(started())
  await pings.record(started({ event: 'install_completed', outcome: 'ok' }))
  await pings.record(started({ event: 'upgrade_completed', outcome: 'fail', step: 'health' }))
  await pings.record(active(), { country: 'US' })
  now = T0
  const view = await pings.view()
  assert.equal(view.on, true)
  assert.deepEqual(view.today, { previewed: 2, started: 1, completed: 1, failed: 0, upgrades: 0, upgradeFailed: 1, failedSteps: [{ value: 'health', count: 1 }], failedReasons: [] })
  assert.equal(view.week.previewed, 2, 'plans shown: two looked, one went on')
  assert.equal(view.week.started, 2, 'the one 10 days ago is not in the week')
  assert.equal(view.week.failed, 1)
  assert.deepEqual(view.week.failedSteps, [{ value: 'health', count: 1 }, { value: 'pull', count: 1 }])
  assert.equal(view.week.active, 2)
  assert.deepEqual(view.bySeats, [{ value: '1', count: 1 }, { value: '2-10', count: 1 }])
  assert.deepEqual(view.byCountry, [{ value: 'US', count: 2 }])
  assert.equal(view.retentionDays, RETENTION_DAYS)
  assert.ok(!JSON.stringify(view).includes(ID), 'no install id is read out')
})

test('the route: Cloud only, 204, schema errors 400, rate limited per address, the address never stored', async () => {
  const store = memoryStore()
  const service = createPings({ store, now: () => T0 })
  let cloud = false
  const [route] = pingRoutes({ gate: () => cloud, service: () => service, now: () => T0 })
  assert.deepEqual([route.method, route.path], ['POST', PING_PATH])
  assert.equal(PING_PATH, '/api/install-ping')
  let res = response()
  await route.handler(request({ body: JSON.stringify(started()) }), res)
  assert.equal(res.statusCode, 404, 'off Slatebox Cloud')
  assert.equal(store.rows.length, 0)
  cloud = true
  res = response()
  await route.handler(request({ body: JSON.stringify(started()), headers: { 'cf-ipcountry': 'NL' } }), res)
  assert.equal(res.statusCode, 204)
  assert.equal(store.rows[0].country, 'NL')
  assert.ok(!JSON.stringify(store.rows).includes('203.0.113.9'), 'no IP address is stored')
  // Parsed already by express.json: the same.
  res = response()
  await route.handler(request({ parsed: started({ installId: ID2 }) }), res)
  assert.equal(res.statusCode, 204)
  res = response()
  await route.handler(request({ body: JSON.stringify(started({ email: 'a@b.co' })) }), res)
  assert.equal(res.statusCode, 400)
  assert.match(JSON.parse(res.body).error.message, /^email:/)
  res = response()
  await route.handler(request({ body: '{not json' }), res)
  assert.equal(res.statusCode, 400)
  res = response()
  await route.handler(request({ body: 'x'.repeat(5000) }), res)
  assert.equal(res.statusCode, 413)
  // Past PINGS_PER_HOUR from one address: 429; another address is not affected.
  for (let i = 0; i < PINGS_PER_HOUR; i++) await route.handler(request({ body: JSON.stringify(started()), address: '198.51.100.7' }), response())
  res = response()
  await route.handler(request({ body: JSON.stringify(started()), address: '198.51.100.7' }), res)
  assert.equal(res.statusCode, 429)
  assert.equal(res.headers['retry-after'], '3600')
  res = response()
  await route.handler(request({ body: JSON.stringify(started()), address: '198.51.100.8' }), res)
  assert.equal(res.statusCode, 204)
  // A store that fails: 500, nothing about the request in the answer.
  const broken = pingRoutes({ gate: () => true, service: () => ({ record: async () => { throw new Error('mongo down') } }) })[0]
  res = response()
  await broken.handler(request({ body: JSON.stringify(started()) }), res)
  assert.equal(res.statusCode, 500)
  assert.doesNotMatch(res.body, /mongo down/)
})

test('the server\'s switch: off for good by SLATEBOX_TELEMETRY or DO_NOT_TRACK, off by an admin, never on Cloud or in development', () => {
  const settings = (on) => ({ public: { env: 'selfhost' }, selfHosted: { telemetry: { on, method: 'npx' } } })
  assert.deepEqual(telemetryState({ settings: settings(true) }), { on: true, locked: false, why: null })
  assert.deepEqual(telemetryState({ settings: settings(false) }), { on: false, locked: true, why: 'setting' })
  assert.deepEqual(telemetryState({ settings: settings(true), env: { SLATEBOX_TELEMETRY: '0' } }), { on: false, locked: true, why: 'setting' })
  assert.deepEqual(telemetryState({ settings: settings(true), env: { DO_NOT_TRACK: '1' } }), { on: false, locked: true, why: 'setting' })
  assert.deepEqual(telemetryState({ settings: settings(true), row: { off: true } }), { on: false, locked: false, why: 'admin' })
  assert.deepEqual(telemetryState({ settings: settings(true), cloud: true }), { on: false, locked: true, why: 'cloud' })
  assert.deepEqual(telemetryState({ settings: settings(true), selfHosted: false }), { on: false, locked: true, why: 'not-self-hosted' })
  assert.deepEqual(telemetryState({ settings: settings(true), development: true }), { on: false, locked: true, why: 'development' })
  assert.equal(telemetryState({ settings: settings(true), development: true, env: { SLATEBOX_TELEMETRY: '1' } }).on, true)
  // An admin cannot turn on what the settings turned off.
  assert.equal(telemetryState({ settings: settings(false), row: { off: false } }).on, false)
  assert.equal(doNotTrack('0'), false)
  assert.equal(doNotTrack('false'), false)
  assert.equal(doNotTrack('yes'), true)
  assert.equal(methodOf(settings(true)), 'npx')
  assert.equal(methodOf({}), 'docker')
  assert.equal(methodOf({ selfHosted: { telemetry: { method: 'k8s' } } }), 'docker')
  assert.equal(originOf({}), CENTRAL_ORIGIN)
  assert.equal(originOf({ selfHosted: { telemetry: { origin: 'https://test.slatebox.com/' } } }), 'https://test.slatebox.com')
  assert.equal(originOf({ selfHosted: { telemetry: { origin: 'http://evil.example' } } }), CENTRAL_ORIGIN, 'https only')
})

test('the weekly ping: exactly the body, once in 7 days, a failure tried a day later, never thrown', async () => {
  let now = T0
  let row = null
  const sent = []
  let answer = async () => ({ status: 204 })
  const heartbeat = createHeartbeat({
    fetch: async (url, init) => { sent.push({ url, init, body: JSON.parse(init.body) }); return answer() },
    row: { read: async () => row, update: async (fields) => { row = { _id: ROW_ID, ...row, ...fields } } },
    seats: async () => 12,
    state: (current) => telemetryState({ settings: { selfHosted: { telemetry: { on: true, method: 'npx' } } }, row: current }),
    version: '2.17.14',
    settings: () => ({ selfHosted: { telemetry: { on: true, method: 'npx' } } }),
    now: () => now,
    platform: 'linux',
    arch: 'arm64',
  })
  assert.equal(await heartbeat.tick(), 'sent')
  assert.equal(sent.length, 1)
  assert.equal(sent[0].url, `${CENTRAL_ORIGIN}${PING_PATH}`)
  assert.deepEqual(sent[0].body, { event: 'active', version: '2.17.14', method: 'npx', os: 'linux', arch: 'arm64', installId: row.installId, seats: '11-50' })
  assert.match(row.installId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.deepEqual(readPing(sent[0].body), sent[0].body, 'Slatebox Cloud takes it')
  assert.ok(sent[0].init.signal, 'a short timeout')
  now += ACTIVE_EVERY_MS - 1
  assert.equal(await heartbeat.tick(), 'not-due')
  now += 1
  answer = async () => { throw new Error('offline') }
  assert.equal(await heartbeat.tick(), 'failed')
  now += RETRY_AFTER_MS - 1
  assert.equal(await heartbeat.tick(), 'not-due', 'tried again a day later, not hourly')
  now += 1
  answer = async () => ({ status: 500 })
  assert.equal(await heartbeat.tick(), 'failed')
  now += RETRY_AFTER_MS
  answer = async () => ({ status: 204 })
  assert.equal(await heartbeat.tick(), 'sent')
  assert.equal(new Set(sent.map((s) => s.body.installId)).size, 1, 'the same id each week')
  // Turned off by an admin: nothing is sent, ever.
  row.off = true
  now += 30 * DAY
  const before = sent.length
  assert.equal(await heartbeat.tick(), 'off')
  assert.equal(sent.length, before)
  // A broken row store never throws.
  const shaky = createHeartbeat({ fetch: async () => ({ status: 204 }), row: { read: async () => { throw new Error('x') }, update: async () => { throw new Error('y') } }, seats: async () => 1, state: () => ({ on: true }), version: '1', settings: () => ({}) })
  assert.equal(await shaky.tick(), 'failed')
  assert.deepEqual(Object.keys(heartbeatBody({ version: '1', method: 'docker', installId: ID, seats: 1 })), ['event', 'version', 'method', 'os', 'arch', 'installId', 'seats'])
})

test('the admin card: what is sent, why it is off, and the time it was last sent', () => {
  assert.deepEqual(telemetryView({ on: true, locked: false, why: null }, { installId: ID, lastActiveAt: new Date(T0) }), { on: true, locked: false, why: null, installId: ID, lastActiveAt: new Date(T0).toISOString() })
  assert.match(telemetryNote({ why: null, lastActiveAt: new Date(T0).toISOString() }), /Last sent 2026-12-09\./)
  assert.equal(telemetryNote({ why: 'setting' }), TELEMETRY_WORDS.locked)
  assert.match(TELEMETRY_WORDS.detail, /No email, host name, address or slate/)
  assert.doesNotMatch(Object.values(TELEMETRY_WORDS).join(' '), /\b(colour|behaviour|organis\w*|licence)\b/i)
})

test('the image: SLATEBOX_TELEMETRY and SLATEBOX_INSTALL_METHOD are settings; DO_NOT_TRACK is honored', () => {
  assert.ok(SETTINGS.includes('SLATEBOX_TELEMETRY'))
  assert.ok(SETTINGS.includes('SLATEBOX_INSTALL_METHOD'))
  assert.deepEqual(telemetrySetting({}), { on: true, method: 'docker', why: null })
  assert.deepEqual(telemetrySetting({ telemetry: '0' }), { on: false, method: 'docker', why: 'SLATEBOX_TELEMETRY' })
  assert.deepEqual(telemetrySetting({ telemetry: 'off', method: 'npx' }), { on: false, method: 'npx', why: 'SLATEBOX_TELEMETRY' })
  assert.deepEqual(telemetrySetting({ doNotTrack: '1', method: 'compose' }), { on: false, method: 'compose', why: 'DO_NOT_TRACK' })
  assert.equal(telemetrySetting({ doNotTrack: '0' }).on, true)
  assert.match(telemetrySetting({ telemetry: 'maybe' }).problem, /SLATEBOX_TELEMETRY is on or off/)
  assert.match(telemetrySetting({ method: 'helm' }).problem, /SLATEBOX_INSTALL_METHOD/)
  const configure = readFileSync(new URL('../self-host/rootfs/opt/slatebox/lib/configure.mjs', import.meta.url), 'utf8')
  assert.match(configure, /settings\.selfHosted\.telemetry = \{[^\n]*on: telemetry\.on, method: telemetry\.method \}/, 'SLATEBOX_SETTINGS cannot turn it back on')
  assert.match(readFileSync(new URL('../self-host/tests/lib.mjs', import.meta.url), 'utf8'), /DO_NOT_TRACK: '1'/, 'test containers send nothing')
})

test('the glue: Cloud-gated route before the API 404, TTL index, admin-only methods, the switch audited, docs say it', () => {
  const pingsGlue = read('server/installs/pings-meteor.js')
  assert.match(pingsGlue, /gate: \(\) => cloudOn\(\)/)
  assert.match(pingsGlue, /expireAfterSeconds: RETENTION_DAYS \* 86_400/)
  assert.match(pingsGlue, /isInstanceAdmin\(this\.userId\)\) !== true/)
  assert.doesNotMatch(pingsGlue, /fetch\(|safeFetch/, 'Cloud only receives')
  const main = read('server/main.js')
  for (const file of ['pings-meteor', 'telemetry-meteor']) {
    assert.ok(main.includes(`import './installs/${file}'`), file)
    assert.ok(main.indexOf(`import './installs/${file}'`) < main.indexOf("import './apiHooks'"), `${file} before the API 404`)
  }
  const heartbeatGlue = read('server/installs/telemetry-meteor.js')
  assert.match(heartbeatGlue, /development: Meteor\.isDevelopment/)
  assert.match(heartbeatGlue, /cloud: cloudOn\(\)/)
  assert.match(heartbeatGlue, /action: 'telemetry\.changed'/)
  assert.match(heartbeatGlue, /if \(before\.locked\) throw/)
  assert.ok(AUDIT_ACTIONS['telemetry.changed'])
  // The one thing the server sends: no email, host, address or slate in the body.
  const core = read('server/installs/telemetry-core.mjs')
  assert.match(core, /return \{ event: 'active', version: String\(version\), method, os: platform, arch, installId, seats: seatBucket\(seats\) \}/)
  assert.match(read('imports/ui/pages/admin/Registration.jsx'), /CONSTANTS\.methods\.telemetry/)
  assert.match(read('imports/ui/pages/admin/Installs.jsx'), /CONSTANTS\.methods\.admin\.installPings/)
  const doc = readFileSync(new URL('../docs/install-telemetry.md', import.meta.url), 'utf8')
  for (const words of ['--no-telemetry', 'SLATEBOX_TELEMETRY=0', 'DO_NOT_TRACK=1', 'Admin › Registration', '/api/install-ping', `${RETENTION_DAYS} days`, 'CF-IPCountry']) assert.ok(doc.includes(words), words)
  assert.doesNotMatch(readFileSync(new URL('../docs/install-registration.md', import.meta.url), 'utf8'), /there is no anonymous ping/i)
})
