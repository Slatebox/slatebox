// Slatebox Live's listening minutes and Cloud's daily budget (enterprise/server/live/allowance.mjs),
// over the real counters' io (store.mjs) on an in-memory collection, and liveConfig's numbers
// (enterprise/live/config.mjs: settings.live, then the administrator's stored overrides).
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  admitSession, afterCallMinutes, allowanceFor, budgetState, monthUsage, nextMinute, sessionStop, socketLimits, spendBudget, takeMinute, usageKeys,
} from '../enterprise/server/live/allowance.mjs'
import { createLiveStore, createLiveUsageIo, USAGE_KEEP_DAYS } from '../enterprise/server/live/store.mjs'
import { LIVE_DEFAULTS, LIVE_HOLDS, STORED_KEYS, liveConfig } from '../enterprise/live/config.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const NOW = Date.parse('2026-11-29T12:00:00Z')
const fresh = () => createLiveUsageIo(createMemoryCollection('liveUsage'))
const config = liveConfig({})

test('counter keys: a person\'s month, a team\'s month and Cloud\'s day', () => {
  assert.equal(usageKeys.user('ana', NOW), 'live:user:ana:2026-11')
  assert.equal(usageKeys.org('team1', NOW), 'live:org:team1:2026-11')
  assert.equal(usageKeys.global(NOW), 'live:global:2026-11-29')
})

test('taking a minute is atomic: many at once never pass the cap', async () => {
  const io = fresh()
  const key = usageKeys.user('ana', NOW)
  const results = await Promise.all(Array.from({ length: 60 }, () => takeMinute(io, { key, cap: 25, now: NOW })))
  assert.equal(results.filter((r) => r.ok).length, 25)
  assert.ok(results.filter((r) => !r.ok).every((r) => r.code === 'allowance-used'))
  assert.equal((await io.get(key)).milli, 25_000)
  // the same with fractional takes racing whole ones
  const mixed = fresh()
  const out = await Promise.all(Array.from({ length: 40 }, (_, i) => takeMinute(mixed, { key, cap: 10, minutes: i % 2 ? 1 : 0.25, now: NOW })))
  const taken = out.reduce((sum, r, i) => sum + (r.ok ? (i % 2 ? 1000 : 250) : 0), 0)
  assert.equal((await mixed.get(key)).milli, taken)
  assert.ok(taken <= 10_000)
})

test('Pro: proMinutesPerMonth of the person\'s own; Business: the per-seat amount × seats, pooled', async () => {
  const proAllowance = allowanceFor({ access: { on: true, plan: 'pro', pool: null }, userId: 'ana', config, now: NOW })
  assert.deepEqual(proAllowance, { metered: true, plan: 'pro', key: 'live:user:ana:2026-11', cap: LIVE_DEFAULTS.allowances.proMinutesPerMonth, personKey: null })
  assert.equal(proAllowance.cap, 600, 'the owner\'s default: 10 hours a month')
  const biz = allowanceFor({ access: { on: true, plan: 'business', pool: { id: 'team1', members: 3 } }, userId: 'bo', config, now: NOW })
  assert.equal(biz.cap, 1200 * 3, 'the owner\'s default: 20 hours a seat, pooled')
  assert.equal(biz.key, 'live:org:team1:2026-11')
  assert.equal(biz.personKey, 'live:user:bo:2026-11')
  assert.deepEqual(allowanceFor({ access: { on: true, plan: 'self-host', pool: null }, userId: 'x', config, now: NOW }), { metered: false, plan: 'self-host' })
  assert.equal(allowanceFor({ access: { on: false, code: 'needs-plan' }, userId: 'x', config, now: NOW }), null)

  // two members draw on one pool; each one's share is noted, never capped
  const io = fresh()
  const cy = allowanceFor({ access: { on: true, plan: 'business', pool: { id: 'team1', members: 3 } }, userId: 'cy', config, now: NOW })
  for (let i = 0; i < 5; i++) assert.equal((await nextMinute(io, { allowance: biz, config, now: NOW })).ok, true)
  for (let i = 0; i < 2; i++) assert.equal((await nextMinute(io, { allowance: cy, config, now: NOW })).ok, true)
  assert.deepEqual(await monthUsage(io, biz), { metered: true, plan: 'business', minutesPerMonth: 3600, minutesUsed: 7, minutesLeft: 3593, yourMinutes: 5 })
  assert.equal((await monthUsage(io, cy)).yourMinutes, 2)
  // the pool runs out for everyone at once
  const small = { ...biz, cap: 8 }
  assert.equal((await nextMinute(io, { allowance: small, config, now: NOW })).ok, true)
  assert.deepEqual(await nextMinute(io, { allowance: small, config, now: NOW }), { ok: false, close: 'allowance' })
  // a new month is a new counter
  const december = Date.parse('2026-12-01T00:00:01Z')
  assert.equal(allowanceFor({ access: { on: true, plan: 'pro', pool: null }, userId: 'ana', config, now: december }).key, 'live:user:ana:2026-12')
})

test('an after-call import counts afterCallWeight of each minute', async () => {
  assert.equal(afterCallMinutes(60, config), 60 * LIVE_DEFAULTS.allowances.afterCallWeight)
  assert.equal(afterCallMinutes(-5, config), 0)
  const io = fresh()
  const key = usageKeys.user('ana', NOW)
  const out = await takeMinute(io, { key, cap: 600, minutes: afterCallMinutes(45, config), now: NOW })
  assert.equal(out.ok, true)
  assert.equal(out.usedMinutes, 11.25)
  assert.equal((await io.get(key)).milli, 11_250)
  // weight 0: an import counts nothing, and still succeeds
  const free = liveConfig({ live: { allowances: { afterCallWeight: 0 } } })
  const none = await takeMinute(io, { key, cap: 600, minutes: afterCallMinutes(90, free), now: NOW })
  assert.equal(none.ok, true)
  assert.equal((await io.get(key)).milli, 11_250)
  // too long for what is left: all or nothing
  assert.deepEqual(await takeMinute(io, { key, cap: 20, minutes: afterCallMinutes(60, config), now: NOW }), { ok: false, code: 'allowance-used' })
  assert.equal((await io.get(key)).milli, 11_250)
})

test('the daily budget refuses new sessions; running ones go on', async () => {
  const io = fresh()
  const allowance = allowanceFor({ access: { on: true, plan: 'pro', pool: null }, userId: 'ana', config, now: NOW })
  assert.deepEqual(await admitSession(io, { allowance, config, cloud: true, now: NOW }), { ok: true })
  await spendBudget(io, { micros: config.dailyBudgetMicros - 1, now: NOW })
  assert.equal((await budgetState(io, { config, now: NOW })).reached, false)
  await spendBudget(io, { micros: 1.4, now: NOW })
  assert.deepEqual(await budgetState(io, { config, now: NOW }), { spentMicros: config.dailyBudgetMicros, budgetMicros: config.dailyBudgetMicros, reached: true })
  assert.deepEqual(await admitSession(io, { allowance, config, cloud: true, now: NOW }), { ok: false, code: 'budget' })
  assert.equal((await nextMinute(io, { allowance, config, now: NOW })).ok, true, 'a running session finishes')
  // the next day starts over
  assert.deepEqual(await admitSession(io, { allowance, config, cloud: true, now: NOW + 86400_000 }), { ok: true })
  // a self-hosted server has no budget
  assert.deepEqual(await admitSession(io, { allowance: { metered: false, plan: 'self-host' }, config, cloud: false, now: NOW }), { ok: true })
  assert.equal(await spendBudget(io, { micros: -3, now: NOW }), 0)
})

test('the administrator\'s hold: new-sessions refuses new ones; all closes running ones at the minute boundary', async () => {
  const io = fresh()
  const allowance = allowanceFor({ access: { on: true, plan: 'pro', pool: null }, userId: 'ana', config, now: NOW })
  const newOnly = liveConfig({}, { hold: 'new-sessions' })
  assert.deepEqual(await admitSession(io, { allowance, config: newOnly, cloud: true, now: NOW }), { ok: false, code: 'held' })
  assert.equal((await nextMinute(io, { allowance, config: newOnly, now: NOW })).ok, true, 'running sessions go on')
  const all = liveConfig({}, { hold: 'all' })
  assert.deepEqual(await admitSession(io, { allowance, config: all, cloud: false, now: NOW }), { ok: false, code: 'held' }, 'the hold works on a self-hosted server too')
  const before = (await io.get(allowance.key)).milli
  assert.deepEqual(await nextMinute(io, { allowance, config: all, now: NOW }), { ok: false, close: 'budget' })
  assert.equal((await io.get(allowance.key)).milli, before, 'no minute is taken for a session that closes')
  assert.deepEqual(await nextMinute(io, { allowance: { metered: false, plan: 'self-host' }, config: all, now: NOW }), { ok: false, close: 'budget' })
})

test('0 turns an allowance off', async () => {
  const io = fresh()
  const off = liveConfig({ live: { allowances: { proMinutesPerMonth: 0 } } })
  const allowance = allowanceFor({ access: { on: true, plan: 'pro', pool: null }, userId: 'ana', config: off, now: NOW })
  assert.equal(allowance.cap, 0)
  assert.deepEqual(await admitSession(io, { allowance, config: off, cloud: true, now: NOW }), { ok: false, code: 'allowance-off' })
  assert.deepEqual(await takeMinute(io, { key: allowance.key, cap: 0, now: NOW }), { ok: false, code: 'allowance-off' })
  assert.equal(await io.get(allowance.key), null, 'nothing is written')
  const noBudget = liveConfig({}, { dailyBudgetMicros: 0 })
  assert.deepEqual(await admitSession(io, { allowance: { metered: false }, config: noBudget, cloud: true, now: NOW }), { ok: false, code: 'budget' })
  // a month with less than a whole minute left lets no new session start
  const io2 = fresh()
  const pro = allowanceFor({ access: { on: true, plan: 'pro', pool: null }, userId: 'ana', config, now: NOW })
  await takeMinute(io2, { key: pro.key, cap: pro.cap, minutes: pro.cap - 0.5, now: NOW })
  assert.deepEqual(await admitSession(io2, { allowance: pro, config, cloud: true, now: NOW }), { ok: false, code: 'allowance-used' })
})

test('a session\'s own limits: sessionMinutes and the idle stop', () => {
  const { limits } = config
  assert.equal(sessionStop({ startedAt: NOW, now: NOW + 5 * 60_000, lastSpeechAt: NOW + 4 * 60_000, limits }), null)
  assert.equal(sessionStop({ startedAt: NOW, now: NOW + limits.sessionMinutes * 60_000, lastSpeechAt: NOW + limits.sessionMinutes * 60_000 - 1000, limits }), 'session-limit')
  assert.equal(sessionStop({ startedAt: NOW, now: NOW + limits.idleMinutes * 60_000, lastSpeechAt: null, limits }), 'idle', 'nothing said since the start')
  assert.equal(sessionStop({ startedAt: NOW, now: NOW + 30 * 60_000, lastSpeechAt: NOW + 20 * 60_000 - 1, limits }), 'idle')
  let current = liveConfig({ live: { limits: { perPod: 7, perPerson: 2 } } })
  const socket = socketLimits(() => current)
  assert.deepEqual([socket.perPod(), socket.perPerson()], [7, 2])
  current = liveConfig({}, { limits: { perPod: 3 } })
  assert.deepEqual([socket.perPod(), socket.perPerson()], [3, LIVE_DEFAULTS.limits.perPerson], 'read fresh')
})

test('config: defaults, out-of-range values are the default, stored overrides win through the same checks', () => {
  assert.deepEqual(liveConfig({}).hold, 'none')
  assert.deepEqual([...LIVE_HOLDS], ['none', 'new-sessions', 'all'])
  assert.deepEqual([...STORED_KEYS], ['allowances', 'limits', 'dailyBudgetMicros', 'hold', 'retentionDays', 'on', 'zoom'])
  const file = { live: { allowances: { proMinutesPerMonth: 300 }, limits: { sessionMinutes: 120 }, dailyBudgetMicros: 5_000_000, retentionDays: 14 } }
  const merged = liveConfig(file, { allowances: { businessMinutesPerSeatPerMonth: 900 }, limits: { idleMinutes: 5 }, hold: 'new-sessions', retentionDays: 0 })
  assert.equal(merged.allowances.proMinutesPerMonth, 300, 'the file, where nothing is stored')
  assert.equal(merged.allowances.businessMinutesPerSeatPerMonth, 900, 'stored wins')
  assert.equal(merged.limits.sessionMinutes, 120)
  assert.equal(merged.limits.idleMinutes, 5)
  assert.equal(merged.dailyBudgetMicros, 5_000_000)
  assert.equal(merged.hold, 'new-sessions')
  assert.equal(merged.retentionDays, 0)
  assert.deepEqual([...merged.problems], [])
  // a wrong stored value keeps the file's, and says so
  const wrong = liveConfig(file, { allowances: { proMinutesPerMonth: -1, afterCallWeight: 2 }, limits: { perPerson: 9, sessionMinutes: 2.5 }, dailyBudgetMicros: 'lots', hold: 'everything', retentionDays: 400 })
  assert.equal(wrong.allowances.proMinutesPerMonth, 300)
  assert.equal(wrong.allowances.afterCallWeight, LIVE_DEFAULTS.allowances.afterCallWeight)
  assert.equal(wrong.limits.perPerson, LIVE_DEFAULTS.limits.perPerson)
  assert.equal(wrong.limits.sessionMinutes, 120)
  assert.equal(wrong.dailyBudgetMicros, 5_000_000)
  assert.equal(wrong.hold, 'none')
  assert.equal(wrong.retentionDays, 14)
  assert.equal(wrong.problems.length, 7)
  assert.ok(wrong.problems.every((line) => line.startsWith('stored live:')))
  // the stored document cannot turn Live off (enabled is the deployment's; its own switch is on) nor
  // a Zoom piece on: a stored Zoom flag only turns off what the settings file turned on
  const deploy = liveConfig({}, { enabled: false, zoom: { rtms: true } })
  assert.equal(deploy.enabled, true)
  assert.equal(deploy.on, true)
  assert.equal(deploy.zoom.rtms, false)
  const zoomOn = { live: { zoom: { rtms: true, panel: true } } }
  const offHere = liveConfig(zoomOn, { on: false, zoom: { rtms: false } })
  assert.equal(offHere.on, false, 'the administrator\'s install switch')
  assert.deepEqual({ ...offHere.zoom }, { rtms: false, panel: true, import: true })
  assert.deepEqual({ ...offHere.zoomFile }, { rtms: true, panel: true, import: true })
  // a frozen answer
  assert.throws(() => { 'use strict'; merged.allowances.proMinutesPerMonth = 5 }, TypeError)
})

test('the counters expire, and the indexes say so', async () => {
  const collections = {}
  const store = createLiveStore((name) => (collections[name] ||= createMemoryCollection(name)))
  const made = []
  store.usage.createIndex = async (fields, options) => { made.push([fields, options]) }
  await store.ensureIndexes()
  assert.deepEqual(made, [[{ expiresAt: 1 }, { expireAfterSeconds: 0 }]])
  await store.usageIo.add('live:user:ana:2026-11', { milli: 1000 }, NOW)
  const doc = await store.usageIo.get('live:user:ana:2026-11')
  assert.equal(doc.expiresAt.getTime(), NOW + USAGE_KEEP_DAYS * 86400_000)
  await store.usageIo.add('live:user:ana:2026-11', { milli: 1000 }, NOW + 5000)
  assert.equal((await store.usageIo.get('live:user:ana:2026-11')).expiresAt.getTime(), NOW + USAGE_KEEP_DAYS * 86400_000, 'set once, when made')
})

test('the allowance and budget numbers are written only in config.mjs and settings.example.json', () => {
  const root = new URL('..', import.meta.url).pathname
  const dirs = ['enterprise/live', 'enterprise/server/live', 'enterprise/client/live', 'enterprise/common/live']
  const files = dirs.flatMap(function walk(dir) {
    return readdirSync(join(root, dir)).flatMap((name) => {
      const path = join(dir, name)
      return statSync(join(root, path)).isDirectory() ? walk(path) : [path]
    })
  })
  for (const file of files) {
    if (file === 'enterprise/live/config.mjs') continue
    const text = readFileSync(join(root, file), 'utf8')
    // requests.mjs's maxTokens: 1200 is a model's answer length, not a minute
    const stripped = text.replace(/maxTokens: \d+/g, '')
    assert.doesNotMatch(stripped, /\b(600|1_?200|25_?000_?000)\b/, relative(root, join(root, file)))
  }
  const example = JSON.parse(readFileSync(join(root, 'web/app/settings.example.json'), 'utf8')).live
  assert.deepEqual(example.allowances, { ...LIVE_DEFAULTS.allowances })
  assert.equal(example.dailyBudgetMicros, LIVE_DEFAULTS.dailyBudgetMicros)
})
