// Install registrations (opt-in): Slatebox Cloud's store and routes (registrations-core.mjs), the
// self-hosted server's own record (registration-local.mjs), the removal call from Admin ›
// Registration (registration-view.mjs), and the glue's guards.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import { test } from 'node:test'
import {
  ADMIN_ROWS, API_PATH, CONFIRM_PAGE, REGISTER_PER_HOUR, REMOVE_PAGE, RETENTION_MS, RegistrationError, createLimiter, createRegistrations, isInstallId, readFields, registrationRoutes,
} from '../web/app/server/installs/registrations-core.mjs'
import { REGISTRATION_ID, forgetRegistration, registrationView } from '../web/app/server/installs/registration-local.mjs'
import { MethodRefusal, registrationMethods, registrationQuery } from '../web/app/server/installs/registration-methods.mjs'
import { removeAtCloud } from '../web/app/imports/ui/pages/admin/registration-view.mjs'
import { SELF_HOST_SECTIONS, adminLinksFor } from '../web/app/imports/api/common/server-admin.mjs'

const read = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const T0 = Date.parse('2026-11-29T12:00:00Z')
const DAY = 86_400_000
const ID = '0b7f3c4e-2d1a-4c5b-9e8f-1a2b3c4d5e6f'
const ID2 = '1c8a4d5f-3e2b-4d6c-af90-2b3c4d5e6f70'
const fields = (extra = {}) => ({ installId: ID, email: 'Ops@Example.com', company: 'Acme', version: '0.4.0', method: 'local', os: 'darwin', arch: 'arm64', teamSize: 'small', ...extra })

// The store's filters as registration-methods.mjs registrationQuery writes them for MongoDB.
const pass = (row, filter = {}) => {
  const query = registrationQuery(filter)
  return Object.entries(query).every(([key, want]) => {
    const have = row[key]
    if (want === null) return have === null || have === undefined
    if (want.$ne === null) return have !== null && have !== undefined
    if (want.$gte) return have >= want.$gte
    if (want.$nin) return !want.$nin.includes(have ?? null)
    throw new Error(`memoryStore: ${key}`)
  })
}
function memoryStore() {
  const rows = new Map()
  return {
    rows,
    get: async (id) => (rows.has(id) ? structuredClone(rows.get(id)) : null),
    insert: async (doc) => { if (rows.has(doc._id)) throw Object.assign(new Error('dup'), { code: 11000 }); rows.set(doc._id, structuredClone(doc)) },
    update: async (id, set) => { if (!rows.has(id)) return false; rows.set(id, { ...rows.get(id), ...structuredClone(set) }); return true },
    remove: async (id) => rows.delete(id),
    list: async (limit, filter) => [...rows.values()].filter((r) => pass(r, filter)).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit).map((r) => structuredClone(r)),
    count: async (filter) => [...rows.values()].filter((r) => pass(r, filter)).length,
    tally: async (field, filter) => {
      const map = new Map()
      for (const r of rows.values()) if (pass(r, filter)) map.set(r[field] ?? 'other', (map.get(r[field] ?? 'other') || 0) + 1)
      return [...map].map(([value, count]) => ({ value, count }))
    },
    removeSeenBefore: async (date) => { let n = 0; for (const [id, r] of rows) if (r.lastSeenAt < date) { rows.delete(id); n++ } return n },
    removeUnconfirmedBefore: async (date) => { let n = 0; for (const [id, r] of rows) if (Object.hasOwn(r, 'confirmedAt') && r.confirmedAt === null && r.confirmAskedAt < date) { rows.delete(id); n++ } return n },
  }
}

function service({ now = () => T0, mail = null } = {}) {
  const store = memoryStore()
  const sent = []
  const svc = createRegistrations({ store, key: async () => Buffer.alloc(32, 7), origin: 'https://app.slatebox.com/', now, mail: mail ?? (async (m) => sent.push(m)) })
  // The confirmation link in the last email sent for an install.
  const confirmLink = (id) => new URL(sent.map((m) => m.text.match(/https:\/\/\S+\/installs\/confirm\/\S+/)?.[0]).filter((u) => u && u.includes(id)).at(-1))
  const confirmToken = (id) => confirmLink(id).searchParams.get('t')
  const confirmAll = async () => { for (const [id, row] of store.rows) if (!row.confirmedAt) await svc.confirm(id, confirmToken(id)) }
  return { store, svc, sent, confirmToken, confirmAll }
}

test('readFields: only the fields Slatebox takes, checked and cleaned', () => {
  const out = readFields(fields({ company: '  Acme <b>Labs</b>\u0007 ' }))
  assert.deepEqual(out, { email: 'ops@example.com', company: 'Acme bLabs/b', version: '0.4.0', method: 'local', os: 'darwin', arch: 'arm64', teamSize: 'small' })
  assert.throws(() => readFields(fields({ hostname: 'box' })), /hostname: is not a field/)
  assert.throws(() => readFields(fields({ ip: '1.2.3.4' })), /ip: is not a field/)
  assert.throws(() => readFields(fields({ email: 'nope' })), /email/)
  assert.throws(() => readFields(fields({ method: 'export' })), /method/)
  assert.throws(() => readFields(fields({ version: 'x'.repeat(41) })), /version/)
  assert.throws(() => readFields(fields({ company: 'x'.repeat(121) })), /company/)
  assert.equal(readFields(fields({ os: 'plan9' })).os, 'other')
  assert.equal(readFields(fields({ teamSize: 'huge' })).teamSize, 'custom')
  assert.equal(readFields(fields({ email: undefined }), { requireEmail: false }).email, undefined)
  assert.equal(isInstallId(ID), true)
  assert.equal(isInstallId('abc'), false)
})

test('register, update, remove: the token is the only credential, and stores no IP or host', async () => {
  const { store, svc } = service()
  const made = await svc.register(fields())
  assert.equal(made.status, 201)
  assert.match(made.body.removeToken, /^[A-Za-z0-9_-]{43}$/)
  assert.equal(made.body.removeUrl, `https://app.slatebox.com${REMOVE_PAGE}/${ID}?t=${made.body.removeToken}`)
  assert.equal(made.body.retentionDays, 730)
  const row = store.rows.get(ID)
  assert.deepEqual(Object.keys(row).sort(), ['_id', 'arch', 'company', 'confirmAskedAt', 'confirmedAt', 'createdAt', 'email', 'lastSeenAt', 'method', 'os', 'teamSize', 'updatedAt', 'upgrades', 'version'])
  assert.equal(row.email, 'ops@example.com')

  // the same id again, without its token, is refused; with it, it is changed
  await assert.rejects(svc.register(fields()), (e) => e instanceof RegistrationError && e.status === 409)
  assert.equal((await svc.register(fields({ company: 'Acme 2' }), { token: made.body.removeToken })).status, 200)
  assert.equal(store.rows.get(ID).company, 'Acme 2')

  await assert.rejects(svc.update(ID, 'x'.repeat(43), { version: '0.5.0', method: 'local', os: 'darwin', arch: 'arm64', teamSize: 'small' }), (e) => e.status === 401)
  const updated = await svc.update(ID, made.body.removeToken, { version: '0.5.0', method: 'ssh', os: 'linux', arch: 'x64', teamSize: 'team' })
  assert.equal(updated.status, 200)
  assert.equal(store.rows.get(ID).version, '0.5.0')
  assert.equal(store.rows.get(ID).upgrades, 1)
  assert.equal(store.rows.get(ID).email, 'ops@example.com', 'an update never changes the email')

  // another install's token does not remove this one
  const other = await svc.register(fields({ installId: ID2 }))
  await assert.rejects(svc.remove(ID, other.body.removeToken), (e) => e.status === 401)
  assert.equal((await svc.remove(ID, made.body.removeToken)).status, 204)
  assert.equal(store.rows.has(ID), false)
  assert.equal((await svc.remove(ID, made.body.removeToken)).status, 204, 'removing one already gone is fine')
  await assert.rejects(svc.update(ID, made.body.removeToken, { version: '0.6.0', method: 'local', os: 'darwin', arch: 'arm64' }), (e) => e.status === 404)
  assert.equal(await svc.removalLink(ID2), other.body.removeUrl, 'the link for an email is the same removal link')
})

test('retention: no contact for two years deletes the row', async () => {
  let now = T0
  const { store, svc, confirmAll } = service({ now: () => now })
  await svc.register(fields())
  await confirmAll()
  now = T0 + RETENTION_MS - DAY
  assert.equal(await svc.prune(), 0)
  now = T0 + RETENTION_MS + DAY
  assert.equal(await svc.prune(), 1)
  assert.equal(store.rows.size, 0)
})

test('the admin view: counts by method, size, version and computer, newest first', async () => {
  let now = T0 - 40 * DAY
  const { svc, confirmAll } = service({ now: () => now })
  await svc.register(fields({ installId: ID2, method: 'k8s', company: '' }))
  now = T0
  await svc.register(fields())
  await confirmAll()
  const view = await svc.view()
  assert.equal(view.on, true)
  assert.equal(view.total, 2)
  assert.equal(view.last7, 1)
  assert.equal(view.last30, 1)
  assert.equal(view.withCompany, 1)
  assert.deepEqual(view.byMethod, [{ value: 'k8s', count: 1 }, { value: 'local', count: 1 }])
  assert.deepEqual(view.byTeamSize, [{ value: 'small', count: 2 }])
  assert.equal(view.rows[0].installId, ID)
  assert.equal(view.rows[0].email, 'ops@example.com')
  assert.equal(ADMIN_ROWS, 500)
  assert.deepEqual(await svc.adminRemove(ID), { removed: true })
})

test('the limiter counts each address in its hour', () => {
  let now = T0
  const allow = createLimiter({ limit: 2, now: () => now })
  assert.equal(allow('a'), true)
  assert.equal(allow('a'), true)
  assert.equal(allow('a'), false)
  assert.equal(allow('b'), true)
  now += 3_600_000
  assert.equal(allow('a'), true)
})

// ---------- the routes, with a fake request and response ----------
function request(method, { params = {}, query = {}, headers = {}, body = '', address = '203.0.113.9' } = {}) {
  const req = new EventEmitter()
  Object.assign(req, { method, params, query, headers, socket: { remoteAddress: address } })
  setImmediate(() => { if (body) req.emit('data', Buffer.from(body)); req.emit('end') })
  return req
}
function response() {
  const res = { statusCode: 200, headers: {}, body: '' }
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v }
  res.end = (text = '') => { res.body = String(text); res.ended = true }
  return res
}
const routesFor = (gate = () => true) => {
  const world = service()
  const routes = registrationRoutes({ gate, service: () => world.svc })
  const find = (method, path) => routes.find((r) => r.method === method && r.path === path).handler
  return { ...world, find }
}

test('routes: off Slatebox Cloud every one is the unknown route, and nothing is stored', async () => {
  const { store, find } = routesFor(() => false)
  const res = response()
  await find('POST', API_PATH)(request('POST', { body: JSON.stringify(fields()) }), res)
  assert.equal(res.statusCode, 404)
  assert.match(res.body, /unknown_route/)
  assert.equal(store.rows.size, 0)
  const page = response()
  await find('GET', `${REMOVE_PAGE}/:id`)(request('GET', { params: { id: ID }, query: { t: 'x' } }), page)
  assert.equal(page.statusCode, 404)
})

test('routes: register, then remove from another origin with the token (CORS, no cookies)', async () => {
  const { store, find } = routesFor()
  const res = response()
  await find('POST', API_PATH)(request('POST', { body: JSON.stringify(fields()) }), res)
  assert.equal(res.statusCode, 201)
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.equal(res.headers['access-control-allow-origin'], '*')
  const { removeToken } = JSON.parse(res.body)
  const pre = response()
  await find('OPTIONS', `${API_PATH}/:id`)(request('OPTIONS'), pre)
  assert.equal(pre.statusCode, 204)
  assert.match(pre.headers['access-control-allow-methods'], /DELETE/)
  assert.equal(pre.headers['access-control-allow-credentials'], undefined)
  const del = response()
  await find('DELETE', `${API_PATH}/:id`)(request('DELETE', { params: { id: ID }, headers: { authorization: `Bearer ${removeToken}` } }), del)
  assert.equal(del.statusCode, 204)
  assert.equal(del.body, '')
  assert.equal(store.rows.size, 0)
})

test('routes: bad JSON, a bad field and too many registrations from one address', async () => {
  const { find } = routesFor()
  const bad = response()
  await find('POST', API_PATH)(request('POST', { body: '{nope' }), bad)
  assert.equal(bad.statusCode, 400)
  assert.match(bad.body, /invalid_json/)
  const field = response()
  await find('POST', API_PATH)(request('POST', { body: JSON.stringify(fields({ email: 'x' })) }), field)
  assert.equal(field.statusCode, 400)
  let last
  for (let i = 0; i < REGISTER_PER_HOUR; i++) {
    last = response()
    await find('POST', API_PATH)(request('POST', { body: '{}', address: '198.51.100.1' }), last)
  }
  const limited = response()
  await find('POST', API_PATH)(request('POST', { body: '{}', address: '198.51.100.1' }), limited)
  assert.equal(limited.statusCode, 429)
  assert.equal(limited.headers['retry-after'], '3600')
})

test('the removal page: a confirm button, then removed; a wrong token removes nothing', async () => {
  const { store, svc, find } = routesFor()
  const { body } = await svc.register(fields())
  const wrong = response()
  await find('GET', `${REMOVE_PAGE}/:id`)(request('GET', { params: { id: ID }, query: { t: 'A'.repeat(43) } }), wrong)
  assert.equal(wrong.statusCode, 404)
  assert.match(wrong.body, /This link does not work/)
  const ask = response()
  await find('GET', `${REMOVE_PAGE}/:id`)(request('GET', { params: { id: ID }, query: { t: body.removeToken } }), ask)
  assert.equal(ask.statusCode, 200)
  assert.match(ask.body, /<form method="post" action="\/installs\/remove\/0b7f3c4e/)
  assert.match(ask.headers['content-security-policy'], /form-action 'self'/)
  assert.equal(ask.headers['referrer-policy'], 'no-referrer')
  assert.equal(store.rows.size, 1, 'opening the link removes nothing (link previews)')
  const done = response()
  await find('POST', `${REMOVE_PAGE}/:id`)(request('POST', { params: { id: ID }, body: `t=${body.removeToken}` }), done)
  assert.equal(done.statusCode, 200)
  assert.match(done.body, /Removed/)
  assert.equal(store.rows.size, 0)
})

test('the self-hosted record: shown as sent, cleared on Remove', () => {
  assert.deepEqual(registrationView(null), { state: 'none' })
  const doc = { _id: REGISTRATION_ID, state: 'registered', installId: ID, cloud: 'https://app.slatebox.com', removeToken: 't', removeUrl: 'u', email: 'a@b.co', company: 'Acme', version: '0.4.0', method: 'local', os: 'linux', arch: 'x64', teamSize: 'small', registeredAt: new Date(T0), lastSentAt: new Date(T0) }
  const view = registrationView(doc)
  assert.equal(view.state, 'registered')
  assert.equal(view.sent.email, 'a@b.co')
  assert.equal(view.removeToken, 't')
  const gone = forgetRegistration(doc, { removedAtCloud: true, now: new Date(T0) })
  assert.deepEqual(Object.keys(gone).sort(), ['_id', 'removedAt', 'removedAtCloud', 'state'])
  const pending = forgetRegistration(doc, { removedAtCloud: false, now: new Date(T0) })
  assert.equal(pending.removeToken, 't', 'kept so the installer finishes the removal')
  assert.equal(pending.email, undefined, 'what was sent is dropped here')
  assert.equal(registrationView(pending).sent.email, '')
})

test('Remove in Admin › Registration: DELETE from the browser, no cookies; false when it cannot reach Cloud', async () => {
  const calls = []
  const fetch = async (url, init) => { calls.push({ url, init }); return { status: 204 } }
  const view = { cloud: 'https://app.slatebox.com', installId: ID, removeToken: 'tok' }
  assert.equal(await removeAtCloud(view, { fetch }), true)
  assert.equal(calls[0].url, `https://app.slatebox.com${API_PATH}/${ID}`)
  assert.equal(calls[0].init.method, 'DELETE')
  assert.equal(calls[0].init.credentials, 'omit')
  assert.equal(calls[0].init.headers.authorization, 'Bearer tok')
  assert.equal(await removeAtCloud(view, { fetch: async () => { throw new Error('offline') } }), false)
  assert.equal(await removeAtCloud(view, { fetch: async () => ({ status: 500 }) }), false)
  assert.equal(await removeAtCloud({ ...view, cloud: 'http://evil.example' }, { fetch }), false, 'https only')
})

test('the glue: Cloud-gated routes, admin-only methods, self-host page, the server sends nothing', () => {
  const glue = read('server/installs/registrations-meteor.js')
  assert.match(glue, /gate: \(\) => cloudOn\(\)/)
  assert.match(glue, /registrationMethods\(\{\s*isAdmin: isInstanceAdmin,\s*cloudOn,/)
  assert.doesNotMatch(glue, /fetch\(|safeFetch|http\.request|https\.request/, 'the server itself never sends a registration')
  assert.match(read('server/main.js'), /import '\.\/installs\/registrations-meteor'/)
  assert.ok(read('server/main.js').indexOf("import './installs/registrations-meteor'") < read('server/main.js').indexOf("import './apiHooks'"), 'routes before the API 404')
  assert.deepEqual(SELF_HOST_SECTIONS.map((s) => s.id), ['updates', 'registration', 'phones'])
  assert.ok(adminLinksFor(true, { selfHosted: true }).some((s) => s.to === '/admin/registration'))
  assert.ok(!adminLinksFor(true).some((s) => s.to === '/admin/registration'), 'not on Cloud')
  assert.match(read('imports/ui/SBRoutes.jsx'), /selfHostedServer\(Meteor\.settings\) && <Route path="\/admin\/registration"/)
  const copy = ['imports/ui/pages/admin/Registration.jsx', 'imports/ui/pages/admin/registration-view.mjs', 'server/installs/registrations-core.mjs', 'server/installs/registration-local.mjs'].map(read).join('\n')
  assert.doesNotMatch(copy, /\b(colour|behaviour|organis\w*|authoris\w*|favourite|centre|licence)\b/i)
  assert.doesNotMatch(read('imports/ui/pages/admin/Registration.jsx'), /\$\d|price|payment|stripe|billing/i, 'no prices on a self-host page')
  assert.match(read('imports/ui/pages/admin/Installs.jsx'), /CONSTANTS\.methods\.admin\.installRegistrations/)
})

test('a registration is confirmed by its email\'s owner: one email with a link, a button, then counted; never confirmed, it leaves after a week', async () => {
  let now = T0
  const { store, svc, sent, confirmToken } = service({ now: () => now })
  const made = await svc.register(fields())
  assert.equal(made.body.confirmation, 'sent')
  assert.equal(sent.length, 1)
  assert.equal(sent[0].to, 'ops@example.com')
  assert.match(sent[0].text, /confirm it here: https:\/\/app\.slatebox\.com\/installs\/confirm\//)
  assert.match(sent[0].text, /remove it now: https:\/\/app\.slatebox\.com\/installs\/remove\//)
  assert.equal(store.rows.get(ID).confirmedAt, null)
  // Unconfirmed: not counted, not listed.
  let view = await svc.view()
  assert.equal(view.total, 0)
  assert.equal(view.unconfirmed, 1)
  assert.equal(view.rows.length, 0)
  // The removal token is not a confirmation token, and a token for another address confirms nothing.
  await assert.rejects(svc.confirm(ID, made.body.removeToken), (e) => e.status === 404)
  // Its owner confirms.
  const token = confirmToken(ID)
  assert.equal(await svc.confirmTokenOk(ID, token), true)
  assert.deepEqual(await svc.confirm(ID, token), { confirmed: true })
  view = await svc.view()
  assert.equal(view.total, 1)
  assert.equal(view.unconfirmed, 0)
  // A new address on the same install is confirmed again; the old link confirms nothing.
  await svc.register(fields({ email: 'other@example.com' }), { token: made.body.removeToken })
  assert.equal(store.rows.get(ID).confirmedAt, null)
  assert.equal(await svc.confirmTokenOk(ID, token), false)
  assert.equal(sent.at(-1).to, 'other@example.com')
  // Another install, never confirmed: deleted a week after its email, not before.
  await svc.register(fields({ installId: ID2, email: 'not-mine@example.com' }))
  now = T0 + 6 * DAY
  await svc.prune()
  assert.ok(store.rows.has(ID2))
  now = T0 + 8 * DAY
  await svc.prune()
  assert.equal(store.rows.has(ID2), false, 'unconfirmed: pruned')
  assert.equal(store.rows.has(ID), false, 'the changed address was never confirmed either')
})

test('a registration from before confirmation existed is kept, and asked to confirm at its next upgrade', async () => {
  let now = T0
  const { store, svc, sent } = service({ now: () => now })
  const made = await svc.register(fields())
  const legacy = { ...store.rows.get(ID) }
  delete legacy.confirmedAt
  delete legacy.confirmAskedAt
  store.rows.set(ID, legacy)
  now = T0 + 30 * DAY
  await svc.prune()
  assert.ok(store.rows.has(ID), 'not deleted by the confirmation sweep')
  assert.equal((await svc.view()).total, 0, 'not counted until confirmed')
  const before = sent.length
  const up = await svc.update(ID, made.body.removeToken, { version: '0.5.0', method: 'local', os: 'darwin', arch: 'arm64', teamSize: 'small' })
  assert.equal(up.body.confirmation, 'sent')
  assert.equal(sent.length, before + 1)
  assert.equal(store.rows.get(ID).confirmedAt, null)
})

test('the confirmation page: a button (a link scanner confirms nothing), then confirmed; a wrong token says so', async () => {
  const { store, svc, find, confirmToken } = routesFor()
  await svc.register(fields())
  const token = confirmToken(ID)
  const wrong = response()
  await find('GET', `${CONFIRM_PAGE}/:id`)(request('GET', { params: { id: ID }, query: { t: 'A'.repeat(43) } }), wrong)
  assert.equal(wrong.statusCode, 404)
  assert.match(wrong.body, /This link does not work/)
  const ask = response()
  await find('GET', `${CONFIRM_PAGE}/:id`)(request('GET', { params: { id: ID }, query: { t: token } }), ask)
  assert.equal(ask.statusCode, 200)
  assert.match(ask.body, /<form method="post" action="\/installs\/confirm\/0b7f3c4e/)
  assert.match(ask.headers['content-security-policy'], /form-action 'self'/)
  assert.equal(store.rows.get(ID).confirmedAt, null, 'opening the link confirms nothing')
  const done = response()
  await find('POST', `${CONFIRM_PAGE}/:id`)(request('POST', { params: { id: ID }, body: `t=${token}` }), done)
  assert.equal(done.statusCode, 200)
  assert.match(done.body, /Confirmed/)
  assert.ok(store.rows.get(ID).confirmedAt instanceof Date)
  // Off Slatebox Cloud the page is not there.
  const off = registrationRoutes({ gate: () => false, service: () => svc }).find((r) => r.method === 'GET' && r.path === `${CONFIRM_PAGE}/:id`).handler
  const gone = response()
  await off(request('GET', { params: { id: ID }, query: { t: token } }), gone)
  assert.equal(gone.statusCode, 404)
})

test('Cloud Admin › Installs counts every confirmed registration, past the 500 rows it lists', async () => {
  const { store, svc } = service()
  for (let i = 0; i < 620; i += 1) {
    const id = `${String(i).padStart(8, '0')}-2d1a-4c5b-9e8f-1a2b3c4d5e6f`
    store.rows.set(id, { _id: id, email: `p${i}@example.com`, company: i % 2 ? 'Acme' : '', version: i < 600 ? '0.4.0' : '0.5.0', method: i % 3 ? 'local' : 'k8s', os: 'linux', arch: 'x64', teamSize: 'small', createdAt: new Date(T0 - (i % 40) * DAY), lastSeenAt: new Date(T0), upgrades: 0, confirmedAt: new Date(T0), confirmAskedAt: new Date(T0) })
  }
  const view = await svc.view()
  assert.equal(view.total, 620)
  assert.equal(view.shown, ADMIN_ROWS)
  assert.equal(view.withCompany, 310)
  assert.equal(view.byVersion.find((v) => v.value === '0.4.0').count, 600)
  assert.equal(view.byVersion.find((v) => v.value === '0.5.0').count, 20)
  assert.equal(view.byMethod.reduce((n, m) => n + m.count, 0), 620)
  assert.equal(view.last7, [...store.rows.values()].filter((r) => T0 - r.createdAt.getTime() <= 7 * DAY).length)
  assert.equal(view.last30, [...store.rows.values()].filter((r) => T0 - r.createdAt.getTime() <= 30 * DAY).length)
  assert.ok(view.last30 > ADMIN_ROWS / 2)
})

test('an upgrade without a company clears the one stored; a re-registration with its token too', async () => {
  const { store, svc } = service()
  const made = await svc.register(fields({ company: 'Acme' }))
  await svc.update(ID, made.body.removeToken, { version: '0.5.0', method: 'local', os: 'darwin', arch: 'arm64', teamSize: 'small' })
  assert.equal(store.rows.get(ID).company, '')
  await svc.register(fields({ company: 'Acme' }), { token: made.body.removeToken })
  assert.equal(store.rows.get(ID).company, 'Acme')
  await svc.register(fields({ company: undefined }), { token: made.body.removeToken })
  assert.equal(store.rows.get(ID).company, '')
})

test('the methods: an administrator only; Cloud registrations off while Cloud is off; the self-hosted record only on a self-hosted server', async () => {
  let cloud = true
  let selfHosted = false
  let row = { _id: REGISTRATION_ID, state: 'registered', installId: ID, cloud: 'https://app.slatebox.com', removeToken: 't', email: 'a@b.co', registeredAt: new Date(T0), lastSentAt: new Date(T0) }
  const { svc } = service()
  const methods = registrationMethods({
    isAdmin: async (userId) => userId === 'boss',
    cloudOn: () => cloud,
    selfHosted: () => selfHosted,
    registrations: svc,
    settings: { read: async () => row, replace: async (next) => { row = next } },
    now: () => new Date(T0),
  })
  for (const call of [() => methods.installRegistrations('someone'), () => methods.removeInstallRegistration(null, ID), () => methods.status('someone'), () => methods.forget('someone', true)]) {
    await assert.rejects(call(), (e) => e instanceof MethodRefusal && e.code === 'denied')
  }
  assert.equal((await methods.installRegistrations('boss')).on, true)
  cloud = false
  assert.deepEqual(await methods.installRegistrations('boss'), { on: false })
  await assert.rejects(methods.removeInstallRegistration('boss', ID), (e) => e.code === 'not-found')
  // Off a self-hosted server there is no record to read or clear.
  assert.deepEqual(await methods.status('boss'), { selfHosted: false })
  await assert.rejects(methods.forget('boss', true), (e) => e.code === 'not-found')
  selfHosted = true
  assert.equal((await methods.status('boss')).state, 'registered')
  const after = await methods.forget('boss', false)
  assert.equal(after.state, 'removed')
  assert.equal(row.removeToken, 't', 'kept for the installer to finish the removal')
})
