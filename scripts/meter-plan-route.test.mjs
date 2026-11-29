// The meter's plan route (metering/policy.mjs PLAN_PAID_FEATURES): Slatebox Live's listening and
// building are part of Slatebox Pro and Business on Cloud, paid by Slatebox on its own bindings. Its
// server code checks the plan and the plan's own allowance of listening minutes, then sets planPaid;
// the meter pays from the shared budget, never from a person's own key, their Pro credits or their
// balance, and charges them nothing. The shared budget's AI pause still stops it. A feature that is
// not listed ignores planPaid, and only server code sets it (never a browser's input).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { chargeProviderCall, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, PLAN_PAID_FEATURES, dayKey, monthKey, route } from '../web/app/server/metering/policy.mjs'
import { recordUsage } from '../web/app/server/metering/record.mjs'
import { holdPlan, releaseHold, takeFromHold } from '../web/app/server/metering/holds.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const cloud = (over = {}) => ({ ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true, ...over })
const person = (over = {}) => ({ id: 'u1', anonymous: false, emailVerified: true, included: true, pro: true, ...over })
const ownKeys = { personal: { ai: true, daily: true }, team: { ai: true } }
const wallets = { personal: { balanceMicros: 50_000_000, heldMicros: 0, recentTopUpMicros: 0 } }
const budget = DEFAULT_METERING.budget
const pausedGlobal = { monthFreeMicros: Math.ceil(budget.monthlyMicros * budget.pauseAiAt / 100), todayFreeMicros: 0 }
test.afterEach(() => installMeter(null))

test('planPaid with a listed feature is route plan, before own keys, Pro credits and a balance', () => {
  assert.deepEqual([...PLAN_PAID_FEATURES], ['call-build', 'call-listen'])
  for (const feature of PLAN_PAID_FEATURES) {
    const decision = route({ kind: 'ai', feature, planPaid: true, person: person(), teamId: 'team1', keys: ownKeys, wallets, settings: cloud(), now: NOW })
    assert.deepEqual(decision, { ok: true, route: 'plan', payer: { type: 'user', id: 'u1' }, kind: 'ai' }, feature)
  }
  // a free account (no Pro) with a balance too: the server code checked the plan, so the meter pays Slatebox's way
  assert.equal(route({ kind: 'ai', feature: 'call-build', planPaid: true, person: person({ included: false, pro: false }), keys: {}, wallets, settings: cloud(), now: NOW }).route, 'plan')
  // and where the meter's settings are not given (a test of the route alone)
  assert.equal(route({ kind: 'ai', feature: 'call-listen', planPaid: true, person: person() }).route, 'plan')
})

test('an unlisted feature ignores planPaid; a listed one without it takes the meter\'s own route', () => {
  const withKey = route({ kind: 'ai', feature: 'chat', planPaid: true, person: person(), keys: ownKeys, wallets, settings: cloud(), now: NOW })
  assert.equal(withKey.route, 'byok', 'their own key pays for the conversation, as before')
  const free = route({ kind: 'ai', feature: 'workshop', planPaid: true, person: person(), keys: {}, wallets, settings: cloud(), now: NOW })
  assert.equal(free.route, 'free', 'Pro credits pay for a board draft, as before')
  const notSet = route({ kind: 'ai', feature: 'call-build', person: person(), keys: ownKeys, wallets, settings: cloud(), now: NOW })
  assert.equal(notSet.route, 'byok', 'without planPaid a listed feature is like any other')
  // only true counts
  assert.notEqual(route({ kind: 'ai', feature: 'call-build', planPaid: 'yes', person: person(), keys: ownKeys, wallets, settings: cloud(), now: NOW }).route, 'plan')
})

test('the shared budget\'s AI pause still refuses it, and so do a guest and an administrator\'s stop', () => {
  const paused = route({ kind: 'ai', feature: 'call-listen', planPaid: true, person: person(), keys: ownKeys, wallets, global: pausedGlobal, settings: cloud(), now: NOW })
  assert.equal(paused.ok, false)
  assert.equal(paused.code, 'ai-paused')
  assert.match(paused.message, /paused/)
  const held = route({ kind: 'ai', feature: 'call-build', planPaid: true, person: person(), global: { monthFreeMicros: 0 }, settings: cloud({ budget: { ...budget, hold: 'pause-ai' } }), now: NOW })
  assert.equal(held.code, 'ai-paused', 'an administrator\'s pause of the shared budget stops it too')
  // just under the pause it runs: the stages below it (smaller AI, calls paused) are not its
  const busy = route({ kind: 'ai', feature: 'call-build', planPaid: true, person: person(), global: { monthFreeMicros: budget.monthlyMicros, todayFreeMicros: 0 }, settings: cloud(), now: NOW })
  assert.equal(busy.route, 'plan')
  assert.equal(route({ kind: 'ai', feature: 'call-build', planPaid: true, person: person({ anonymous: true }), settings: cloud(), now: NOW }).code, 'guest')
  assert.equal(route({ kind: 'ai', feature: 'call-build', planPaid: true, person: person({ freeStopped: true }), settings: cloud(), now: NOW }).code, 'free-stopped')
})

test('a metered fold: only the shared budget is held and spent; the person\'s counters, Pro credits, balance and own key are untouched', async () => {
  const w = await meterWorld({ keys: { ai: true }, wallet: { balanceMicros: 9_000_000 }, person: { included: true, pro: true }, settings: cloud() })
  const before = w.wallet().balanceMicros
  let seen = null
  const routeTaken = await runAIAction({ feature: 'call-build', planPaid: true, countsAsDraft: false }, async (action) => {
    seen = { route: action.route, hold: action.hold.holdMicros, global: w.global().heldMicros }
    await chargeProviderCall({ ref: 'fold-1', provider: 'meta', model: 'muse-spark-1.3', usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 }, costMicros: 1500 })
    return action.route
  })
  assert.equal(routeTaken, 'plan')
  assert.equal(seen.route, 'plan')
  assert.equal(seen.hold, 50_000, 'the build ceiling is held on the shared budget')
  assert.equal(seen.global, 50_000)
  const month = w.stores.counters.get(`global:${monthKey(NOW)}`)
  assert.equal(month.freeMicros, 1500)
  assert.equal(month['freeByKind.ai'], 1500)
  assert.equal(month.planMicros, 1500)
  assert.equal(month['planByFeature.call_build'], 1500)
  assert.equal(month.heldMicros, 0, 'what was not spent went back')
  assert.equal(month.proMicros, undefined, 'Pro credits are not spent')
  const day = w.stores.counters.get(`global:${dayKey(NOW)}`)
  assert.equal(day.freeMicros, 1500)
  assert.equal(day.planMicros, 1500)
  assert.equal(w.stores.counters.get(`user:u1:${dayKey(NOW)}`), undefined, 'nothing on the person\'s day')
  assert.equal(w.stores.counters.get(`user:u1:${monthKey(NOW)}`), undefined, 'nothing on the person\'s month')
  assert.equal(w.wallet().balanceMicros, before, 'their balance is not charged')
  assert.equal(w.paid(), 1500, 'Slatebox paid the provider')
  const event = w.events.get('fold-1')
  assert.equal(event.route, 'plan')
  assert.equal(event.chargeMicros, 0)

  // the same person's conversation still goes their own way
  const chat = await runAIAction({ feature: 'chat', planPaid: true }, async (action) => action.route)
  assert.equal(chat, 'byok')
})

test('the hold stops at the AI pause, and a refused hold says so', async () => {
  const w = await meterWorld({ person: { included: true, pro: true }, settings: cloud(), globalMonth: Math.ceil(budget.monthlyMicros * budget.pauseAiAt / 100) - 10 })
  await assert.rejects(runAIAction({ feature: 'call-build', planPaid: true, estimateMicros: 2000 }, async () => 'ran'), (error) => error.error === 'ai-paused')
  assert.equal(w.global().heldMicros, 0)
  // pure: the hold is the ceiling or what is left, whichever is less, and is given back
  const counters = new Map([['global:2026-11', { freeMicros: 100 }]])
  const io = {
    async get(_store, key) { return counters.get(key) || null },
    async incIf(_store, key, inc) { const row = { ...(counters.get(key) || {}) }; for (const [k, v] of Object.entries(inc)) row[k] = (row[k] || 0) + v; counters.set(key, row); return true },
    async add(_store, key, inc) { const row = { ...(counters.get(key) || {}) }; for (const [k, v] of Object.entries(inc)) row[k] = (row[k] || 0) + v; counters.set(key, row) },
  }
  const hold = await holdPlan(io, { keys: { global: 'global:2026-11' }, ceilingMicros: 20_000, estimateMicros: 8000, globalCap: 15_100, now: NOW })
  assert.deepEqual({ ok: hold.ok, route: hold.route, holdMicros: hold.holdMicros }, { ok: true, route: 'plan', holdMicros: 15_000 })
  assert.equal(takeFromHold(hold, { costMicros: 4000, chargeMicros: 0 }), 4000)
  await releaseHold(io, hold, { ok: true }, NOW)
  assert.equal(counters.get('global:2026-11').heldMicros, 4000, 'what was left of the hold went back')
  assert.deepEqual(await holdPlan(io, { keys: { global: 'global:2026-11' }, ceilingMicros: 20_000, estimateMicros: 20_000, globalCap: 15_100, now: NOW }), { ok: false, code: 'ai-paused' })
})

test('record.mjs counts a plan use on the global keys only: freeMicros, planMicros and planByFeature, the person is charged nothing', async () => {
  const incs = []
  const io = { insertEvent: async () => true, inc: async (key, fields) => incs.push([key, fields]), debitWallet: async () => { throw new Error('no wallet is charged') } }
  const out = await recordUsage(io, {
    ref: 'listen-1:3', payer: { type: 'user', id: 'u1' }, actorId: 'u1', kind: 'ai', route: 'plan', feature: 'call-listen',
    model: 'nova-3', units: 1, costMicros: 7700, now: NOW, settings: { marginPercent: 20 },
  })
  assert.deepEqual(out, { costMicros: 7700, chargeMicros: 0, debit: null })
  assert.deepEqual(incs, [
    [`global:${monthKey(NOW)}`, { freeMicros: 7700, 'freeByKind.ai': 7700, planMicros: 7700, 'planByFeature.call_listen': 7700 }],
    [`global:${dayKey(NOW)}`, { freeMicros: 7700, planMicros: 7700 }],
  ])
  assert.ok(incs.every(([key]) => key.startsWith('global:')), 'nothing of the person\'s')
})

test('only server code sets planPaid: the meter glue passes it from the action, never from a browser\'s input', () => {
  const glue = read('web/app/server/metering/meteor.js')
  assert.match(glue, /planPaid: opts\.planPaid === true/)
  assert.match(glue, /allowanceTaken, planPaid: planPaid === true,/)
  // no action schema, method or route takes it from what a browser sends
  for (const path of ['web/app/server/actions/ai-schemas.mjs', 'web/app/server/actions/ai-control-schemas.mjs']) assert.doesNotMatch(read(path), /planPaid/, path)
  assert.doesNotMatch(read('web/app/server/actions/generated/contract.json'), /planPaid/)
})
