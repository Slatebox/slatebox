// The guest route has its own daily ceiling, free.guestMicrosPerDay ($0.50), apart from Pro's included
// day, free.perPersonMicrosPerDay. Owner, 2026-12-03: Pro's day goes to $1.00 by config; guests, signed-in
// members without Pro (once Pro is needed) and unconfirmed emails stay at $0.50 for the presentation plan.
// Raising Pro's day also raises Pro's call-start ceiling (policy.mjs freeCheck 'calls-today'): in scope,
// and Pro-only, since guests have no calls.
import test from 'node:test'
import assert from 'node:assert/strict'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { runAIAction, installMeter } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, allowanceSummary, dayKey, resolveMetering, route } from '../web/app/server/metering/policy.mjs'
import { guardsPass, holdFree } from '../web/app/server/metering/holds.mjs'

const quiet = { monthFreeMicros: 0, todayFreeMicros: 0 }
// Cloud after the switch, with Pro's day raised to $1.00 and the guest day left at its default
const raised = () => {
  const s = structuredClone(DEFAULT_METERING)
  s.free.proRequiredFrom = 'now'
  s.free.perPersonMicrosPerDay = 1_000_000
  return s
}
const guest = { id: 'g1', anonymous: true, emailVerified: false }
const unconfirmed = { id: 'u2', anonymous: false, emailVerified: false }
const noPro = { id: 'p1', anonymous: false, emailVerified: true, included: false, pro: false, proPastDue: false }
const withPro = { id: 'p2', anonymous: false, emailVerified: true, included: true, pro: true, proPastDue: false }
const ask = (person, overrides = {}) => route({
  kind: 'ai', person, teamId: null, keys: {}, usage: {}, wallets: {}, global: quiet,
  estimateMicros: 10_000, settings: raised(), now: NOW, feature: 'presentation', ...overrides,
})

test('the defaults: both days are $0.50 in code; Pro\'s $1.00 is config', () => {
  assert.equal(DEFAULT_METERING.free.perPersonMicrosPerDay, 500_000)
  assert.equal(DEFAULT_METERING.free.guestMicrosPerDay, 500_000)
  // an administrator's stored day for Pro leaves the guest day alone, and the guest day can be stored on its own
  const pro = resolveMetering({ stored: { free: { perPersonMicrosPerDay: 1_000_000 } } }).free
  assert.deepEqual([pro.perPersonMicrosPerDay, pro.guestMicrosPerDay], [1_000_000, 500_000])
  assert.equal(resolveMetering({ stored: { free: { guestMicrosPerDay: 250_000 } } }).free.guestMicrosPerDay, 250_000)
})

test('with Pro\'s day at $1.00, a guest, a member without Pro and an unconfirmed email stay at $0.50 for the presentation plan', () => {
  for (const person of [guest, noPro, unconfirmed]) {
    const under = ask(person, { usage: { freeMicrosToday: 490_000 } })
    assert.deepEqual([under.ok, under.route, under.guest], [true, 'free', true], JSON.stringify(person))
    assert.equal(ask(person, { usage: { freeMicrosToday: 495_000 } }).code, person === noPro ? 'pro' : 'ai-today', JSON.stringify(person))
    assert.equal(ask(person, { usage: { freeMicrosToday: 600_000 } }).ok, false, JSON.stringify(person))
  }
})

test('with Pro\'s day at $1.00, Pro\'s AI runs past $0.50 up to $1.00, and its call-start ceiling follows', () => {
  const ai = (freeMicrosToday) => ask(withPro, { feature: 'workshop', usage: { freeMicrosToday } })
  assert.deepEqual([ai(600_000).ok, ai(600_000).route], [true, 'free'])
  assert.equal(ai(990_000).ok, true)
  assert.equal(ai(995_000).code, 'ai-today')
  // a Pro call may start past $0.50 of today's included spend, never past $1.00 (Pro-only: guests have no calls)
  const call = (freeMicrosToday) => ask(withPro, { kind: 'voice', feature: undefined, minutes: 1, usage: { freeMicrosToday } })
  assert.equal(call(600_000).ok, true)
  assert.equal(call(1_000_000).code, 'calls-today')
  // and Profile shows Pro's day as used up only at $1.00
  const left = (freeMicrosToday) => allowanceSummary({ person: { ...withPro, creditShare: 1 }, usage: { freeMicrosToday }, settings: raised(), now: NOW }).aiLeftToday
  assert.ok(left(600_000) > 0)
  assert.equal(left(1_000_000), 0)
})

// holdFree on its own counters: what the meter sets aside is bounded by the day it is given
function counters(seed = {}) {
  const rows = new Map(Object.entries(seed))
  const add = (key, fields) => { const row = { ...(rows.get(key) || {}) }; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v; rows.set(key, row) }
  return {
    rows,
    async get(_store, key) { const row = rows.get(key); return row ? { ...row } : null },
    async incIf(_store, key, inc, guards) { if (!guardsPass(rows.get(key) || {}, guards)) return false; add(key, inc); return true },
    async add(_store, key, fields) { add(key, fields) },
  }
}

test('the hold: a guest\'s day is the guest day ($0.50) and Pro\'s is Pro\'s ($1.00)', async () => {
  const settings = raised()
  const dayId = payerId => `user:${payerId}:${dayKey(NOW)}`
  const hold = (io, payerId, extra) => holdFree(io, { payerId, kind: 'ai', countsAsDraft: true, draftsPerDay: 10, estimateMicros: 10_000, ceilingMicros: 2_000_000, settings, now: NOW, ...extra })
  // the guest has $0.45 spent: $0.05 is left of the guest day, never $0.55 of Pro's
  const g = counters({ [dayId('g1')]: { freeMicros: 450_000 } })
  const gh = await hold(g, 'g1', { dayMicros: settings.free.guestMicrosPerDay })
  assert.deepEqual([gh.ok, gh.holdMicros], [true, 50_000])
  const full = counters({ [dayId('g1')]: { freeMicros: 495_000 } })
  assert.equal((await hold(full, 'g1', { dayMicros: settings.free.guestMicrosPerDay })).code, 'ai-today')
  // Pro with the same $0.45 spent may set aside up to $0.55
  const p = counters({ [dayId('p2')]: { freeMicros: 450_000 } })
  const ph = await hold(p, 'p2', { enforceGlobal: false })
  assert.deepEqual([ph.ok, ph.holdMicros], [true, 550_000])
})

test('through the meter: a guest\'s presentation plan is refused past $0.50 even with Pro\'s day at $1.00; Pro runs on', async () => {
  const settings = raised()
  const g = await meterWorld({ person: { anonymous: true, emailVerified: false }, settings: structuredClone(settings) })
  g.stores.counters.set(`user:u1:${dayKey(NOW)}`, { freeMicros: 499_000 })
  await assert.rejects(runAIAction({ feature: 'presentation' }, async () => 'planned'), error => error.error === 'ai-today')
  installMeter(null)
  const p = await meterWorld({ person: { included: true, pro: true }, settings: structuredClone(settings) })
  p.stores.counters.set(`user:u1:${dayKey(NOW)}`, { freeMicros: 600_000 })
  assert.equal(await runAIAction({ feature: 'workshop' }, async () => 'drafted'), 'drafted')
  installMeter(null)
})
