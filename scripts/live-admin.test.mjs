// Admin › Listening to calls (enterprise/server/live/admin.mjs, actions live.admin.*): server
// administrators only; a self-hosted server's view has no money and no plan allowances; values the
// servers would not take are refused; the hold and the install switch stop live.open; a Zoom piece
// can only be turned off here; every change is in the server's activity log.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createLiveAdmin, AI_CONTROL_LINK } from '../enterprise/server/live/admin.mjs'
import { createLiveOpen, LiveError } from '../enterprise/server/live/open.mjs'
import { liveActions } from '../enterprise/server/live/actions.mjs'
import { createListenTickets, memoryTicketStore } from '../enterprise/server/live/tickets.mjs'
import { createLiveUsageIo } from '../enterprise/server/live/store.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { adminFields, dollars, microsOf, zoomLine } from '../enterprise/client/live/controls-model.mjs'
import { SETTINGS_WORDS } from '../enterprise/common/live/words.mjs'
import { createRegistry } from '../web/app/server/actions/registry.mjs'
// the scopes live.zoom.pairings and live.zoom.unpair need (an agent may list and remove Zoom sign-ins)
const LIVE_SCOPES = ['profile:read', 'profile:write', 'slates:write', 'live:read', 'live:write']
import { audit } from '../web/app/server/audit/recorder.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const NOW = Date.parse('2026-11-29T12:00:00Z')
const TOLD = new Date(NOW - 60_000).toISOString()
const person = (userId) => ({ kind: 'person', userId, tokenId: null, tokenName: null, scopes: [] })
const MONEY = /micros|budget|spend|allowance|price|cost|dollar/i

function setup({ cloud = false, settings = {} } = {}) {
  let doc = null
  let current = liveConfig(settings)
  const sets = []
  const admin = createLiveAdmin({
    settings,
    cloud,
    stored: { get: async () => doc, set: async (next, by) => { sets.push(by); doc = next } },
    refresh: async () => { current = liveConfig(settings, doc); return current },
    isServerAdmin: async (userId) => userId === 'root',
    today: async () => ({ minutes: 42, sessions: 3, spentMicros: 1_250_000, planMicros: 400_000 }),
    listen: async () => ({ ready: true, label: 'Deepgram' }),
    now: () => NOW,
  })
  const users = { ana: { _id: 'ana', emails: [{ address: 'a@x.example', verified: true }] } }
  const open = createLiveOpen({
    config: () => current, cloud: false, io: createLiveUsageIo(createMemoryCollection('u')),
    person: async (id) => ({ user: users[id] || null, org: null, members: 1 }),
    findSlate: async () => ({ _id: 'slate-1', shareId: 'share-1' }), canEdit: async () => true,
    resolveListen: async () => ({ provider: 'deepgram', connection: { protocol: 'deepgram-listen', baseUrl: 'wss://x', apiKey: 'k', model: 'nova-3' } }),
    tickets: createListenTickets({ store: memoryTicketStore(), now: () => NOW }), now: () => NOW,
  })
  return { admin, open, sets, stored: () => doc, config: () => current }
}
const keysDeep = (value, out = []) => {
  if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { out.push(k); keysDeep(v, out) }
  return out
}

test('server administrators only: anyone else is refused, reading or changing', async () => {
  const { admin, sets } = setup()
  for (const who of [person('ana'), { kind: 'agent', userId: 'root', tokenId: 't' }, null]) {
    const read = await admin.get(who).catch((e) => e)
    assert.ok(read instanceof LiveError && read.status === 403)
    assert.ok((await admin.set(who, { hold: 'all' }).catch((e) => e)) instanceof LiveError)
  }
  assert.deepEqual(sets, [])
  const view = await admin.get(person('root'))
  assert.equal(view.on, true)
  assert.equal(view.provider.link, AI_CONTROL_LINK)
  assert.deepEqual(view.today, { minutes: 42, sessions: 3 })
  // through the registry: a person only, and the same refusal
  const registry = createRegistry({ actions: liveActions(() => ({ admin })), scopes: LIVE_SCOPES, logFailure: () => {} })
  await assert.rejects(registry.run(person('ana'), 'live.admin.get', {}), { status: 403, code: 'forbidden' })
})

test('the self-hosted view has no money fields and no plan allowances; Slatebox Cloud\'s has them', async () => {
  const self = await setup().admin.get(person('root'))
  assert.deepEqual(keysDeep(self).filter((k) => MONEY.test(k)), [])
  assert.equal(self.cloud, false)
  assert.equal(adminFields(self).some((f) => MONEY.test(f)), false)
  // a self-hosted server takes no money values either
  for (const change of [{ dailyBudgetMicros: 1 }, { allowances: { proMinutesPerMonth: 10 } }]) {
    const error = await setup().admin.set(person('root'), change).catch((e) => e)
    assert.equal(error.status, 400, JSON.stringify(change))
  }
  const cloud = await setup({ cloud: true }).admin.get(person('root'))
  assert.deepEqual(cloud.allowances, { proMinutesPerMonth: 300, businessMinutesPerSeatPerMonth: 600, tryMinutes: 10 })
  assert.equal(cloud.dailyBudgetMicros, 25_000_000)
  assert.deepEqual(cloud.spend, { todayMicros: 1_250_000, planTodayMicros: 400_000 })
  assert.equal(dollars(cloud.dailyBudgetMicros), '25.00')
  assert.equal(microsOf('$12.50'), 12_500_000)
  assert.equal(microsOf('lots'), null)
  // the settings words both editions show name no money
  assert.doesNotMatch(Object.values(SETTINGS_WORDS).filter((v) => typeof v === 'string').join(' '), /\$|\bbudget\b|\bprice/i)
})

test('the hold switch blocks live.open (new sessions or all), and the install switch turns it off', async () => {
  const s = setup()
  assert.ok((await s.open.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD })).ticket, 'open before the hold')
  for (const hold of ['new-sessions', 'all']) {
    await s.admin.set(person('root'), { hold })
    const error = await s.open.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }).catch((e) => e)
    assert.ok(error instanceof LiveError, hold)
    assert.equal(error.code, 'held')
    assert.match(error.message, /paused on this server by its administrator/)
  }
  await s.admin.set(person('root'), { hold: 'none' })
  assert.ok((await s.open.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD })).ticket)
  await s.admin.set(person('root'), { on: false })
  assert.equal((await s.open.open(person('ana'), { shareId: 'share-1', source: 'device', toldAt: TOLD }).catch((e) => e)).code, 'turned-off')
  assert.deepEqual(await s.open.allowed({ userId: 'ana', slateId: 'slate-1' }), { reason: 'blocked', code: 'turned-off' }, 'running sessions stop within a minute')
  assert.deepEqual(s.sets, ['root', 'root', 'root', 'root'])
})

test('values the servers would not take are refused; what was not named stays', async () => {
  const s = setup()
  for (const change of [{ hold: 'everything' }, { on: 'no' }, { retentionDays: 31 }, { limits: { sessionMinutes: 2 } }, { limits: { perPod: 0 } }, { limits: { idleMinutes: 3 } }, { zoom: { rtms: 'yes' } }, { zoom: { phone: true } }]) {
    const error = await s.admin.set(person('root'), change).catch((e) => e)
    assert.ok(error instanceof LiveError && error.status === 400, JSON.stringify(change))
  }
  await s.admin.set(person('root'), { limits: { sessionMinutes: 90 } })
  const view = await s.admin.set(person('root'), { limits: { perPod: 8 }, retentionDays: 0 })
  assert.deepEqual(view.limits, { sessionMinutes: 90, perPod: 8 })
  assert.equal(view.retentionDays, 0)
  assert.equal(s.config().retentionDays, 0, 'this server takes it at once')
})

test('a Zoom piece can only be turned off here; one the settings file has off says it waits on Zoom', async () => {
  const waiting = await setup().admin.get(person('root'))
  assert.deepEqual(waiting.zoom.rtms, { on: false, status: 'waiting' })
  assert.deepEqual(waiting.zoom.import, { on: true, status: 'on' })
  const line = zoomLine('rtms', waiting.zoom.rtms, { cloud: true })
  assert.equal(line.switchable, false, 'no switch that does nothing')
  assert.match(line.text, /Waiting on Zoom/)
  // a self-hosted server registers its own Zoom app: never told it waits on Zoom's review
  const selfHost = zoomLine('rtms', waiting.zoom.rtms)
  assert.equal(selfHost.switchable, false)
  assert.doesNotMatch(selfHost.text, /review|Waiting on Zoom/)
  assert.match(selfHost.text, /settings file/)
  // the import needs no review: off in the settings file, in either edition
  for (const cloud of [true, false]) assert.match(zoomLine('import', { on: false, status: 'waiting' }, { cloud }).text, /^Turned off in this server's settings file\.$/)
  const s = setup({ settings: { live: { zoom: { rtms: true } } } })
  const off = await s.admin.set(person('root'), { zoom: { rtms: false } })
  assert.deepEqual(off.zoom.rtms, { on: false, status: 'off-here' })
  assert.equal(zoomLine('rtms', off.zoom.rtms).switchable, true)
  const early = await setup().admin.set(person('root'), { zoom: { rtms: true } })
  assert.deepEqual(early.zoom.rtms, { on: false, status: 'waiting' }, 'a stored flag never turns a piece on before the deployment does')
})

test('every change is recorded live.settings.changed in the server\'s log', async () => {
  const s = setup()
  const written = []
  audit.configure(async (entry) => { written.push(entry) })
  try {
    const registry = createRegistry({ actions: liveActions(() => ({ admin: s.admin })), scopes: LIVE_SCOPES, logFailure: () => {} })
    await registry.run(person('root'), 'live.admin.set', { hold: 'new-sessions', retentionDays: 14 })
  } finally {
    audit.configure(null)
  }
  assert.equal(written.length, 1)
  assert.equal(written[0].action, 'live.settings.changed')
  assert.equal(written[0].scope, 'server')
  assert.deepEqual(written[0].details, { retentionDays: 14, reason: 'hold retentionDays' })
})
