// Microsoft (SharePoint and OneDrive) as a recipe vendor (enterprise/server/recipes/vendors/microsoft):
// Graph change notifications on a drive's root, made with the owner's own token, validated, signed
// with clientState and checked against the owner's tenant; renewed before they end; their lifecycle
// events heard; a poll behind them. And the recipe that keeps a slate in sync with a diagram file
// (enterprise/recipes/sharepoint-diagram). Against a faked Microsoft Graph.
// Run: node --import ./scripts/enterprise-resolve.mjs --test scripts/recipe-microsoft-vendor.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createVendor, shareIdOfLink } from '../enterprise/server/recipes/vendors/microsoft/index.mjs'
import { microsoftVendorFactory, microsoftWatchSecret } from '../enterprise/server/recipes/vendors/microsoft/factory.mjs'
import { clientStateOf, memoryGraphWatchStores, validationTokenOf, verifyClientState, LIFECYCLE_PATH, NOTIFY_PATH, WATCH_LIMITS } from '../enterprise/server/recipes/vendors/microsoft/watch.mjs'
import { createMicrosoftRecipeSession, parseRef, refOf } from '../enterprise/server/recipes/vendors/microsoft/session.mjs'
import { validateManifest, INTEGRATIONS } from '../enterprise/common/recipes/manifest.mjs'
import { CATALOG } from '../enterprise/common/recipes/catalog.mjs'
import { RECIPE_MODULES, VENDOR_FACTORIES } from '../enterprise/server/recipes/index.mjs'
import { matchFor } from '../enterprise/server/recipes/service.mjs'
import { layoutGraph } from '../enterprise/server/recipes/reconcile.mjs'
import sharepointDiagram from '../enterprise/recipes/sharepoint-diagram/index.mjs'
import { graphFromImport } from '../enterprise/recipes/sharepoint-diagram/model.mjs'
import { isRawBodyPath } from '../web/app/server/raw-body-paths.mjs'

const DAY = 86400000
const T0 = Date.UTC(2026, 10, 30)
const TENANT = '72f988bf-86f1-41af-91ab-2d7cd011db47'
const DRIVE = 'b!driveOne_1'
const OTHER_DRIVE = 'b!driveTwo_2'
const VISIO = refOf(DRIVE, '01VISIO')
const DRAWIO = refOf(DRIVE, '01DRAWIO')
const ELSEWHERE = refOf(OTHER_DRIVE, '01MM')
const SECRET = 'a-long-enough-test-secret'
const visio = readFileSync(new URL('./fixtures/diagram-import/architecture.vsdx', import.meta.url))
const drawio = readFileSync(new URL('./fixtures/diagram-import/order-flow.drawio', import.meta.url))
const json = (status, body) => ({ status, ok: status < 300, arrayBuffer: async () => Buffer.from(JSON.stringify(body)) })

function rig({ now = T0, refuseSubscribe = false, tokenFails = false, unauthorizedOnce = false } = {}) {
  let clock = now
  const calls = []
  const triggers = []
  const tokens = []
  const subscriptions = new Map()
  const files = {
    '01VISIO': { name: 'Architecture.vsdx', cTag: 'c1', body: visio, webUrl: 'https://contoso.sharepoint.com/sites/eng/Architecture.vsdx', driveId: DRIVE },
    '01DRAWIO': { name: 'Order flow.drawio', cTag: 'd1', body: drawio, webUrl: 'https://contoso.sharepoint.com/sites/eng/Order%20flow.drawio', driveId: DRIVE },
    '01MM': { name: 'Plan.docx', cTag: 'm1', body: Buffer.from('not a diagram'), driveId: OTHER_DRIVE },
  }
  let deny = unauthorizedOnce
  let n = 0
  const fetch = async (url, init = {}) => {
    calls.push({ url, init })
    const u = new URL(url)
    if (deny && u.pathname.includes('/items/')) {
      deny = false
      return json(401, {})
    }
    const path = decodeURIComponent(u.pathname)
    if (path === '/v1.0/subscriptions' && init.method === 'POST') {
      if (refuseSubscribe) return json(400, { error: { code: 'ValidationError' } })
      const body = JSON.parse(init.body)
      const id = `sub-${++n}`
      subscriptions.set(id, body)
      return json(201, { id, ...body })
    }
    const sub = /^\/v1\.0\/subscriptions\/(.+)$/.exec(path)
    if (sub) {
      if (!subscriptions.has(sub[1])) return json(404, {})
      if (init.method === 'DELETE') {
        subscriptions.delete(sub[1])
        return { status: 204, ok: true, arrayBuffer: async () => Buffer.alloc(0) }
      }
      const body = JSON.parse(init.body)
      Object.assign(subscriptions.get(sub[1]), body)
      return json(200, { id: sub[1], ...subscriptions.get(sub[1]) })
    }
    const share = /^\/v1\.0\/shares\/(u![A-Za-z0-9_-]+)\/driveItem$/.exec(path)
    if (share) {
      const link = Buffer.from(share[1].slice(2).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
      const [id, f] = Object.entries(files).find(([, file]) => file.webUrl === link) || []
      return f ? json(200, { id, name: f.name, file: {}, parentReference: { driveId: f.driveId } }) : json(404, {})
    }
    const item = /^\/v1\.0\/drives\/([^/]+)\/items\/([^/]+)(\/content)?$/.exec(path)
    if (item) {
      const f = files[item[2]]
      if (!f || f.driveId !== item[1]) return json(404, {})
      if (item[3]) return { status: 200, ok: true, arrayBuffer: async () => f.body }
      return json(200, { id: item[2], name: f.name, size: f.body.length, file: {}, cTag: f.cTag, webUrl: f.webUrl, parentReference: { driveId: f.driveId } })
    }
    return json(404, {})
  }
  const tokenFor = async (userId, { force = false } = {}) => {
    tokens.push({ userId, force })
    if (tokenFails) throw Object.assign(new Error('x'), { code: 'needs_sign_in' })
    return `token-${userId}`
  }
  const accounts = new Map([['ana', { tenantId: TENANT, status: 'active' }], ['bo', { tenantId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', status: 'active' }]])
  const instanceRows = new Map()
  const instances = {
    get: async (id) => instanceRows.get(id) || null,
    active: async () => [...instanceRows.values()].filter((i) => i.state === 'active' && i.match?.microsoft?.items?.length),
    forOwnerDrive: async (ownerId, driveId) => [...instanceRows.values()].filter((i) => i.state === 'active' && i.ownerId === ownerId && (i.match?.microsoft?.drives || []).includes(driveId)),
  }
  const store = memoryGraphWatchStores()
  const logs = []
  const vendor = createVendor({
    accountOf: async (userId) => accounts.get(userId) || null,
    tokenFor,
    fetch,
    watch: { store, instances, secret: () => SECRET, origin: () => 'https://app.example' },
    trigger: async (instanceId, event) => triggers.push({ instanceId, event }),
    log: (entry) => logs.push(entry),
    now: () => clock,
  })
  const add = (instance) => instanceRows.set(instance._id, { state: 'active', ...instance })
  return { vendor, fetch, calls, triggers, tokens, subscriptions, files, store, instanceRows, add, logs, accounts, tick: (ms) => { clock += ms }, at: () => clock }
}
const anaRecipe = (items = [VISIO, DRAWIO]) => ({ _id: 'r1', ownerId: 'ana', recipeId: 'sharepoint-diagram', match: { microsoft: { tenantId: TENANT, items, drives: [...new Set(items.map((r) => parseRef(r).driveId))] } } })
const route = (vendor, path) => vendor.routes().find((r) => r.path === path)
const res = () => {
  const out = { headers: {}, statusCode: 0, body: undefined }
  out.setHeader = (k, v) => { out.headers[k] = v }
  out.end = (body = '') => { out.body = body }
  return out
}
const notify = (rows) => Buffer.from(JSON.stringify({ value: rows }))

test('the vendor, its recipe and its routes are registered; Microsoft is an integration recipes may name', () => {
  assert.ok(INTEGRATIONS.includes('microsoft'))
  assert.equal(validateManifest(sharepointDiagram.manifest), null)
  assert.ok(CATALOG.some((m) => m.id === 'sharepoint-diagram'))
  assert.ok(RECIPE_MODULES.some((m) => m.manifest.id === 'sharepoint-diagram'))
  assert.ok(VENDOR_FACTORIES.includes(microsoftVendorFactory))
  assert.deepEqual(microsoftVendorFactory.routes(), [
    { method: 'POST', path: NOTIFY_PATH, raw: true, vendor: 'microsoft' },
    { method: 'POST', path: LIFECYCLE_PATH, raw: true, vendor: 'microsoft' },
  ])
  assert.ok(isRawBodyPath(NOTIFY_PATH) && isRawBodyPath(LIFECYCLE_PATH))
  assert.deepEqual(sharepointDiagram.manifest.writes, [], 'it changes nothing in Microsoft 365')
  const vendor = rig().vendor
  assert.equal(vendor.writesOffered(), false)
  assert.equal(vendor.checkHardLimits({ kind: 'anything' }), 'refused')
  assert.deepEqual(matchFor(sharepointDiagram.manifest, { files: ['https://contoso.sharepoint.com/a', 'https://contoso.sharepoint.com/a'] }), { microsoft: { files: ['https://contoso.sharepoint.com/a'] } })
})

test('setup: pasted links become the files a recipe reads, each read once as the owner; the owner\'s tenant is kept', async () => {
  const r = rig()
  const match = await r.vendor.resolveMatch({ microsoft: { files: [r.files['01VISIO'].webUrl, DRAWIO, r.files['01VISIO'].webUrl] } }, 'ana')
  assert.deepEqual(match.microsoft, { tenantId: TENANT, items: [VISIO, DRAWIO], drives: [DRIVE] })
  assert.ok(r.calls.every((c) => c.init.headers.authorization === 'Bearer token-ana'), 'as the owner')
  await assert.rejects(r.vendor.resolveMatch({ microsoft: { files: ['https://evil.example/file'] } }, 'ana'), { code: 'microsoft_file' })
  await assert.rejects(r.vendor.resolveMatch({ microsoft: { files: ['https://contoso.sharepoint.com/nope'] } }, 'ana'), { code: 'microsoft_file', message: /can't open/ })
  await assert.rejects(r.vendor.resolveMatch({ microsoft: { files: [VISIO] } }, 'nobody'), { status: 409, code: 'microsoft_not_connected' })
  assert.equal(shareIdOfLink('https://contoso.sharepoint.com.evil.example/x'), null)
})

test('watching: one subscription per person and drive, on the drive\'s root, updated only, signed with clientState, at most 28 days', async () => {
  const r = rig()
  r.add(anaRecipe([VISIO, DRAWIO, ELSEWHERE]))
  assert.equal(await r.vendor.activated(r.instanceRows.get('r1')), 2)
  assert.equal(r.subscriptions.size, 2)
  const rows = [...r.store.subs._rows.values()]
  for (const row of rows) {
    const sent = r.subscriptions.get(row.subscriptionId)
    assert.equal(sent.resource, `/drives/${row.driveId}/root`)
    assert.equal(sent.changeType, 'updated')
    assert.equal(sent.notificationUrl, 'https://app.example' + NOTIFY_PATH)
    assert.equal(sent.lifecycleNotificationUrl, 'https://app.example' + LIFECYCLE_PATH)
    assert.equal(sent.clientState, clientStateOf(SECRET, row._id))
    assert.ok(sent.clientState.length <= 128, 'Graph keeps at most 128 characters')
    assert.ok(Date.parse(sent.expirationDateTime) - T0 <= 42300 * 60000, 'within the drive item limit')
    assert.equal(row.tenantId, TENANT)
  }
  // Every file's tag noted when its subscription was made, so the first change is seen.
  assert.equal(r.store.tags._rows.get(`r1:${VISIO}`).tag, 'c1')
  // Activated again (every minute while pushable): nothing new is made.
  assert.equal(await r.vendor.activated(r.instanceRows.get('r1')), 0)
  assert.equal(r.subscriptions.size, 2)
  // Another recipe of Ana's on the same drive shares the subscription.
  r.add({ ...anaRecipe([DRAWIO]), _id: 'r2' })
  assert.equal(await r.vendor.activated(r.instanceRows.get('r2')), 0)
})

test('Graph\'s validation request is answered with its token as plain text, on both addresses; anything odd is refused', async () => {
  const r = rig()
  for (const path of [NOTIFY_PATH, LIFECYCLE_PATH]) {
    const out = res()
    await route(r.vendor, path).handler({ query: { validationToken: 'Validation: Testing client application reachability for subscription Request-Id: 1234' } }, out)
    assert.equal(out.statusCode, 200)
    assert.equal(out.body, 'Validation: Testing client application reachability for subscription Request-Id: 1234')
    assert.match(out.headers['Content-Type'], /^text\/plain/)
    assert.equal(out.headers['X-Content-Type-Options'], 'nosniff')
  }
  assert.equal(validationTokenOf({ url: '/integrations/microsoft/notify?validationToken=abc%20def' }), 'abc def')
  const bad = res()
  await route(r.vendor, NOTIFY_PATH).handler({ query: { validationToken: '<script>alert(1)</script>' } }, bad)
  assert.equal(bad.statusCode, 400)
  const long = res()
  await route(r.vendor, NOTIFY_PATH).handler({ query: { validationToken: 'x'.repeat(WATCH_LIMITS.validationChars + 1) } }, long)
  assert.equal(long.statusCode, 400)
})

test('a notification is acted on only when its subscription, clientState and tenant are Slatebox\'s own; then each watched file\'s tag is read and a change triggers the recipe', async () => {
  const r = rig()
  r.add(anaRecipe())
  await r.vendor.activated(r.instanceRows.get('r1'))
  const [row] = [...r.store.subs._rows.values()]
  const handler = route(r.vendor, NOTIFY_PATH).handler
  // A forged clientState: 401, nothing read, nothing triggered.
  const forged = res()
  const before = r.calls.length
  await handler({ query: {} }, forged, { rawBody: notify([{ subscriptionId: row.subscriptionId, clientState: 'f'.repeat(64), tenantId: TENANT, changeType: 'updated' }]) })
  assert.equal(forged.statusCode, 401)
  assert.equal(r.calls.length, before)
  assert.deepEqual(r.logs.at(-1), { kind: 'graph_notify_unsigned' })
  assert.equal(verifyClientState(SECRET, row._id, clientStateOf('another-secret', row._id)), false)
  // The right clientState from another organization's tenant: not this row's, ignored.
  const otherTenant = res()
  await handler({ query: {} }, otherTenant, { rawBody: notify([{ subscriptionId: row.subscriptionId, clientState: clientStateOf(SECRET, row._id), tenantId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', changeType: 'updated' }]) })
  assert.equal(otherTenant.statusCode, 401)
  assert.equal(r.triggers.length, 0)
  // An unknown subscription, and a body that is not JSON.
  const unknown = res()
  await handler({ query: {} }, unknown, { rawBody: notify([{ subscriptionId: 'sub-999', clientState: clientStateOf(SECRET, row._id), tenantId: TENANT }]) })
  assert.equal(unknown.statusCode, 401)
  const garbage = res()
  await handler({ query: {} }, garbage, { rawBody: Buffer.from('not json') })
  assert.equal(garbage.statusCode, 400)
  // A real one, nothing changed yet: 202, tags read, no trigger.
  const quiet = res()
  await handler({ query: {} }, quiet, { rawBody: notify([{ subscriptionId: row.subscriptionId, clientState: clientStateOf(SECRET, row._id), tenantId: TENANT.toUpperCase(), changeType: 'updated' }]) })
  assert.equal(quiet.statusCode, 202)
  assert.equal(r.triggers.length, 0)
  // The Visio file saved in SharePoint: its content tag changes, the recipe is triggered for that file only.
  r.files['01VISIO'].cTag = 'c2'
  const changed = res()
  const valid = { subscriptionId: row.subscriptionId, clientState: clientStateOf(SECRET, row._id), tenantId: TENANT, changeType: 'updated' }
  await handler({ query: {} }, changed, { rawBody: notify([valid, valid, valid]) })
  assert.equal(changed.statusCode, 202)
  assert.deepEqual(r.triggers, [{ instanceId: 'r1', event: { kind: 'vendor', event: 'microsoft.file_changed', items: [VISIO] } }], 'one check per drive however many notifications named it')
  // Bo's recipe on the same drive id is never checked for Ana's notification (each person their own rows).
  assert.ok(r.calls.every((c) => c.init.headers.authorization === 'Bearer token-ana'))
})

test('lifecycle: reauthorizationRequired renews at once, subscriptionRemoved makes it again while needed, missed checks every file', async () => {
  const r = rig()
  r.add(anaRecipe())
  await r.vendor.activated(r.instanceRows.get('r1'))
  const [row] = [...r.store.subs._rows.values()]
  const handler = route(r.vendor, LIFECYCLE_PATH).handler
  const signed = (event) => ({ subscriptionId: row.subscriptionId, clientState: clientStateOf(SECRET, row._id), tenantId: TENANT, lifecycleEvent: event })
  r.tick(10 * DAY)
  const reauth = res()
  await handler({ query: {} }, reauth, { rawBody: notify([signed('reauthorizationRequired')]) })
  assert.equal(reauth.statusCode, 202)
  const patch = r.calls.find((c) => c.init.method === 'PATCH')
  assert.match(patch.url, new RegExp(`/v1\\.0/subscriptions/${row.subscriptionId}$`))
  assert.equal(Date.parse(JSON.parse(patch.init.body).expirationDateTime), r.at() + WATCH_LIMITS.lifetimeMs)
  r.files['01DRAWIO'].cTag = 'd2'
  const missed = res()
  await handler({ query: {} }, missed, { rawBody: notify([signed('missed')]) })
  assert.deepEqual(r.triggers.map((t) => t.event.items), [[DRAWIO]])
  const removed = res()
  r.subscriptions.delete(row.subscriptionId)
  await handler({ query: {} }, removed, { rawBody: notify([signed('subscriptionRemoved')]) })
  const rows = [...r.store.subs._rows.values()]
  assert.equal(rows.length, 1)
  assert.notEqual(rows[0]._id, row._id, 'made again, with a new clientState')
  assert.equal(r.subscriptions.get(rows[0].subscriptionId).clientState, clientStateOf(SECRET, rows[0]._id))
  const forged = res()
  await handler({ query: {} }, forged, { rawBody: notify([{ ...signed('subscriptionRemoved'), clientState: 'nope' }]) })
  assert.equal(forged.statusCode, 401)
})

test('renewal: subscriptions ending within 3 days are renewed; one gone at Microsoft is made again; one nobody needs is deleted', async () => {
  const r = rig()
  r.add(anaRecipe([VISIO, ELSEWHERE]))
  await r.vendor.activated(r.instanceRows.get('r1'))
  assert.equal(await r.vendor._graph.renew(), 0, 'nothing ends soon')
  r.tick(26 * DAY)
  const rows = [...r.store.subs._rows.values()]
  r.subscriptions.delete(rows.find((row) => row.driveId === OTHER_DRIVE).subscriptionId)
  assert.equal(await r.vendor._graph.renew(), 2)
  const after = [...r.store.subs._rows.values()]
  assert.equal(after.length, 2)
  for (const row of after) assert.ok(row.endsAt.getTime() > r.at() + 27 * DAY)
  for (const row of after) assert.equal(row.expiresAt, undefined, 'never the ledger\'s TTL field')
  // The recipe paused: its subscriptions are deleted at Microsoft and here.
  r.instanceRows.get('r1').state = 'paused'
  await r.vendor.deactivated('r1')
  assert.equal(r.store.subs._rows.size, 0)
  assert.equal(r.subscriptions.size, 0)
  assert.ok(r.calls.some((c) => c.init.method === 'DELETE'))
})

test('pausing one recipe keeps a subscription another active recipe of the same person still needs', async () => {
  const r = rig()
  r.add(anaRecipe([VISIO]))
  r.add({ ...anaRecipe([DRAWIO]), _id: 'r2' })
  await r.vendor.activated(r.instanceRows.get('r1'))
  await r.vendor.activated(r.instanceRows.get('r2'))
  assert.equal(r.subscriptions.size, 1)
  r.instanceRows.get('r1').state = 'paused'
  await r.vendor.deactivated('r1')
  assert.equal(r.subscriptions.size, 1)
  r.instanceRows.get('r2').state = 'paused'
  await r.vendor.deactivated('r2')
  assert.equal(r.subscriptions.size, 0)
})

test('the poll: where Graph cannot reach this server (no subscription), each recipe\'s files are checked every 5 minutes', async () => {
  const r = rig({ refuseSubscribe: true })
  r.add(anaRecipe())
  assert.equal(await r.vendor.activated(r.instanceRows.get('r1')), 0)
  assert.equal(r.logs.at(-1).kind, 'graph_subscribe_refused')
  assert.equal(await r.vendor._graph.poll(), 0, 'the first look notes each tag')
  r.files['01VISIO'].cTag = 'c9'
  assert.equal(await r.vendor._graph.poll(), 0, 'not again within 5 minutes')
  r.tick(WATCH_LIMITS.pollMs)
  assert.equal(await r.vendor._graph.poll(), 1)
  assert.deepEqual(r.triggers[0].event, { kind: 'vendor', event: 'microsoft.file_changed', items: [VISIO] })
})

test('the poll reaches every recipe however many there are: those waiting longest first, 50 a minute', async () => {
  const r = rig({ refuseSubscribe: true })
  for (let i = 0; i < 120; i++) r.add({ ...anaRecipe([VISIO]), _id: `p${String(i).padStart(3, '0')}` })
  const checked = () => new Set([...r.store.tags._rows.keys()].filter((k) => k.endsWith(':poll')).map((k) => k.split(':')[0]))
  await r.vendor._graph.poll()
  assert.equal(checked().size, 50)
  r.tick(60000)
  await r.vendor._graph.poll()
  assert.equal(checked().size, 100)
  r.tick(60000)
  await r.vendor._graph.poll()
  assert.equal(checked().size, 120, 'recipe 51 and on are reached too')
  // Five minutes after the first round, the first 50 are due again before the later ones.
  r.tick(3 * 60000)
  const before = new Map([...r.store.tags._rows].filter(([k]) => k.endsWith(':poll')).map(([k, v]) => [k, v.checkedAt]))
  await r.vendor._graph.poll()
  const again = [...r.store.tags._rows].filter(([k, v]) => k.endsWith(':poll') && v.checkedAt !== before.get(k)).map(([k]) => k.split(':')[0])
  assert.equal(again.length, 50)
  assert.ok(again.every((id) => Number(id.slice(1)) < 50), 'the ones waiting longest')
})

test('a POST full of made-up subscription ids stops being looked up after a few; each id is looked up once', async () => {
  const r = rig()
  r.add(anaRecipe([VISIO]))
  await r.vendor.activated(r.instanceRows.get('r1'))
  const [row] = [...r.store.subs._rows.values()]
  let lookups = 0
  const real = r.store.subs.bySubscription
  r.store.subs.bySubscription = async (id) => (lookups++, real(id))
  const handler = route(r.vendor, NOTIFY_PATH).handler
  const flood = res()
  await handler({ query: {} }, flood, { rawBody: notify(Array.from({ length: 100 }, (_, i) => ({ subscriptionId: `made-up-${i}`, clientState: 'x', tenantId: TENANT }))) })
  assert.equal(flood.statusCode, 401)
  assert.equal(lookups, WATCH_LIMITS.unknownLookups)
  lookups = 0
  const valid = { subscriptionId: row.subscriptionId, clientState: clientStateOf(SECRET, row._id), tenantId: TENANT, changeType: 'updated' }
  const ok = res()
  await handler({ query: {} }, ok, { rawBody: notify(Array.from({ length: 40 }, () => valid)) })
  assert.equal(ok.statusCode, 202)
  assert.equal(lookups, 1, 'the same subscription is looked up once')
})

test('a refused subscription waits longer each time before the next try, and two processes never make two for one drive', async () => {
  const r = rig({ refuseSubscribe: true })
  r.add(anaRecipe([VISIO]))
  const posts = () => r.calls.filter((c) => c.init.method === 'POST' && c.url.endsWith('/v1.0/subscriptions')).length
  await r.vendor.activated(r.instanceRows.get('r1'))
  assert.equal(posts(), 1)
  await r.vendor.activated(r.instanceRows.get('r1'))
  r.tick(60000)
  await r.vendor.activated(r.instanceRows.get('r1'))
  assert.equal(posts(), 1, 'not every minute')
  r.tick(60000)
  await r.vendor.activated(r.instanceRows.get('r1'))
  assert.equal(posts(), 2, 'after 2 minutes')
  r.tick(2 * 60000)
  await r.vendor.activated(r.instanceRows.get('r1'))
  assert.equal(posts(), 2, 'then 4 minutes')
  r.tick(2 * 60000)
  await r.vendor.activated(r.instanceRows.get('r1'))
  assert.equal(posts(), 3)
  assert.equal(r.store.attempts._rows.get(`ana:${DRIVE}`).failures, 3)
  // Two processes at once (one shared store): one subscription.
  const two = rig()
  two.add(anaRecipe([VISIO]))
  const other = createVendor({ accountOf: async (u) => two.accounts.get(u), tokenFor: async (u) => `token-${u}`, fetch: two.fetch, watch: { store: two.store, instances: { get: async () => null, active: async () => [], forOwnerDrive: async () => [two.instanceRows.get('r1')] }, secret: () => SECRET, origin: () => 'https://app.example' }, now: () => two.at() })
  await Promise.all([two.vendor.activated(two.instanceRows.get('r1')), other.activated(two.instanceRows.get('r1'))])
  assert.equal(two.subscriptions.size, 1)
  assert.equal(two.store.subs._rows.size, 1)
  assert.equal(two.store.attempts._rows.size, 0, 'a made subscription clears its attempt')
})

test('a deleted recipe\'s file tags are forgotten with it', async () => {
  const r = rig()
  r.add(anaRecipe([VISIO, DRAWIO]))
  r.add({ ...anaRecipe([VISIO]), _id: 'r2' })
  await r.vendor.activated(r.instanceRows.get('r1'))
  await r.vendor._graph.poll()
  assert.ok([...r.store.tags._rows.values()].some((t) => t.instanceId === 'r1'))
  r.instanceRows.delete('r1')
  await r.vendor.forget('r1')
  assert.ok(![...r.store.tags._rows.values()].some((t) => t.instanceId === 'r1'))
  assert.ok([...r.store.tags._rows.values()].some((t) => t.instanceId === 'r2'), 'another recipe\'s stay')
})

test('tokens: a 401 renews the owner\'s token once (forced), then the call goes through; a sign-in that ended asks to connect again', async () => {
  const r = rig({ unauthorizedOnce: true })
  const session = createMicrosoftRecipeSession({ userId: 'ana', tokenFor: async (u, o) => (r.tokens.push({ u, ...o }), 'tok'), fetch: async (url, init) => (r.calls.length === 0 ? (r.calls.push(1), json(401, {})) : json(200, { id: '01VISIO', name: 'Architecture.vsdx', file: {}, cTag: 'c1', parentReference: { driveId: DRIVE } })) })
  const item = await session.item(VISIO)
  assert.equal(item.name, 'Architecture.vsdx')
  assert.deepEqual(r.tokens.map((t) => t.force), [false, true])
  const ended = rig({ tokenFails: true })
  ended.add(anaRecipe())
  await assert.rejects(ended.vendor.session({ ownerId: 'nobody' }), { code: 'needs_sign_in' })
  const s = await ended.vendor.session(ended.instanceRows.get('r1'))
  await assert.rejects(s.item(VISIO), { code: 'needs_sign_in' })
  await assert.rejects(s.item('not a ref'), { code: 'bad_ref' })
  // Each call counts against the run's budget.
  let spent = 0
  const budgeted = createMicrosoftRecipeSession({ userId: 'ana', tokenFor: async () => 'tok', fetch: async () => json(200, { id: '01VISIO', name: 'a.vsdx', file: {}, parentReference: { driveId: DRIVE } }), budget: { take: () => ++spent <= 1 } })
  await budgeted.item(VISIO)
  await assert.rejects(budgeted.item(VISIO), { code: 'budget' })
})

test('the run: a Visio file drawn where its shapes are, a draw.io file too, a Word document gets a note saying why; a changed file says so', async () => {
  const r = rig()
  const instance = { ...anaRecipe([VISIO, DRAWIO, ELSEWHERE]), config: { files: ['x'] } }
  const session = await r.vendor.session(instance)
  const emitted = []
  let cursor = null
  const ctx = (inst) => ({ instance: inst, vendor: { microsoft: session }, emit: (name, data) => emitted.push([name, data]), log: () => {}, setCursor: (c) => { cursor = c } })
  const first = await sharepointDiagram.run(ctx(instance))
  const [visioSlate, drawioSlate, docSlate] = first.desired.slates
  assert.equal(visioSlate.key, VISIO)
  assert.ok(visioSlate.graph.nodes.length > 0)
  assert.equal(visioSlate.graph.layout, 'positioned', 'a Visio drawing keeps where its shapes were')
  assert.ok(visioSlate.graph.nodes.every((n) => Number.isFinite(n.at.x) && Number.isFinite(n.at.y)))
  assert.equal(visioSlate.notes[0].link, r.files['01VISIO'].webUrl, 'the legend links back to the file')
  assert.ok(drawioSlate.graph.nodes.length > 0 && drawioSlate.graph.edges.length > 0)
  assert.deepEqual(docSlate.graph.nodes, [])
  assert.match(docSlate.notes[1].text, /was not drawn: not a diagram Slatebox reads/)
  assert.match(first.summary, /^2 diagrams from SharePoint and OneDrive$/)
  assert.deepEqual(emitted, [], 'nothing changed on the first run')
  r.files['01VISIO'].cTag = 'c2'
  await sharepointDiagram.run(ctx({ ...instance, cursor }))
  assert.equal(emitted.length, 1)
  assert.equal(emitted[0][0], 'sharepoint_diagram.updated')
  // Keys come from the file's own shape ids: the same file lands on the same notes.
  const again = await sharepointDiagram.run(ctx({ ...instance, cursor }))
  assert.deepEqual(again.desired.slates[0].graph.nodes.map((n) => n.key), visioSlate.graph.nodes.map((n) => n.key))
})

test('the model: shapes inside a drawn frame are its members; groups become frames; lines need both ends; a positioned layout keeps places', () => {
  const graph = graphFromImport({
    type: 'graph', positioned: true,
    notes: [
      { key: 'lane', text: 'Checkout', frame: true, x: 0, y: 0, width: 400, height: 200 },
      { key: 'a', text: 'Cart', shape: 'rectangle', x: 20, y: 40, width: 100, height: 60, fill: '#ffcc00' },
      { key: 'b', text: 'Pay', shape: 'diamond', x: 600, y: 40, width: 100, height: 60, link: 'javascript:alert(1)' },
    ],
    lines: [{ from: 'a', to: 'b', label: 'next' }, { from: 'a', to: 'missing' }, { from: 'a', to: 'b' }],
  }, { scope: 'f' })
  assert.deepEqual(graph.nodes.map((n) => [n.key, n.at, n.size]), [['f/a', { x: 20, y: 40 }, { width: 100, height: 60 }], ['f/b', { x: 600, y: 40 }, { width: 100, height: 60 }]])
  assert.deepEqual(graph.nodes[0].colors, { background: '#ffcc00' })
  assert.equal(graph.nodes[1].link, undefined, 'only https links')
  assert.deepEqual(graph.edges, [{ from: 'f/a', to: 'f/b', label: 'next' }])
  assert.deepEqual(graph.frames, [{ key: 'f/frame:lane', text: 'Checkout', members: ['f/a'] }])
  const places = layoutGraph(graph)
  assert.deepEqual([places.get('f/a').x, places.get('f/a').y, places.get('f/b').x], [0, 0, 580], 'from the drawing\'s top-left')
  assert.equal(places.get('f/a').width, 100)
  const grouped = graphFromImport({ type: 'graph', notes: [{ key: 'x', text: 'X' }, { key: 'y', text: 'Y' }], lines: [], groups: [{ key: 'g', title: 'Cluster', members: ['x', 'nope'] }] })
  assert.equal(grouped.layout, 'layered')
  assert.deepEqual(grouped.frames, [{ key: 'group:g', text: 'Cluster', members: ['x'] }])
  assert.deepEqual(graphFromImport(null), { nodes: [], edges: [], frames: [], layout: 'layered' })
})

test('the watch secret: its own setting, else derived from Google\'s (never Google\'s itself), else none (poll only)', () => {
  assert.equal(microsoftWatchSecret({ recipes: { microsoftWatchSecret: 'x'.repeat(32) } }), 'x'.repeat(32))
  const derived = microsoftWatchSecret({ recipes: { googleWatchSecret: 'google-secret' } })
  assert.match(derived, /^[0-9a-f]{64}$/)
  assert.notEqual(derived, 'google-secret')
  assert.equal(microsoftWatchSecret({}), null)
})

test('the factory starts the vendor over the runtime\'s ledger and stops its timers', async () => {
  const rows = new Map()
  const ledger = {
    updateOne: async ({ _id }, { $set }) => rows.set(_id, { ...(rows.get(_id) || {}), ...$set }),
    findOne: async (q) => (q._id ? rows.get(q._id) || null : [...rows.values()].find((r) => Object.entries(q).every(([k, v]) => r[k] === v)) || null),
    find: (q) => ({ toArray: async () => [...rows.values()].filter((r) => r.kind === q.kind && (!q.ownerId || r.ownerId === q.ownerId) && (!q.driveId || r.driveId === q.driveId)) }),
    deleteOne: async ({ _id }) => rows.delete(_id),
    deleteMany: async () => {},
    createIndex: async (spec) => { indexes.push(['ledger', spec]) },
  }
  const indexes = []
  const timers = { set: [], cleared: [] }
  const vendor = microsoftVendorFactory({
    store: { ledger, instances: { findOne: async () => null, find: () => ({ toArray: async () => [] }), createIndex: async (spec) => { indexes.push(['instances', spec]) } } },
    trigger: async () => {},
    settings: { recipes: { googleWatchSecret: 's' }, public: { siteUrl: 'https://app.example/' } },
    timers: { setInterval: (fn, ms) => (timers.set.push(ms), { unref() {} }), clearInterval: (t) => timers.cleared.push(t) },
  })
  assert.equal(vendor.name, 'microsoft')
  assert.deepEqual(timers.set, [60000, 15 * 60000])
  // A notification's subscription and a person's drive are looked up by index, never a scan.
  assert.deepEqual(indexes, [['ledger', { kind: 1, subscriptionId: 1 }], ['ledger', { kind: 1, ownerId: 1, driveId: 1 }], ['instances', { state: 1, ownerId: 1, 'match.microsoft.drives': 1 }]])
  await vendor.tick()
  await vendor.tidy()
  vendor.stop()
  assert.equal(timers.cleared.length, 2)
  assert.deepEqual(vendor.routes().map((r) => r.path), [NOTIFY_PATH, LIFECYCLE_PATH])
})
