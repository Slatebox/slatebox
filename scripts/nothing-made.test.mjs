// Nothing made, nothing charged (web/app/server/metering/nothing-made.mjs), with the real meter on an in-memory store:
// a drawing on a new slate that ends empty gives back every charge, its first call's too; one that drew keeps them all.
import test from 'node:test'
import assert from 'node:assert/strict'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { DEFAULT_METERING, dayKey, monthKey } from '../web/app/server/metering/policy.mjs'
import { chargeProviderCall, giveBackOpening, keepActionOpen, markEmptyDrawing, mayTryAgain, rememberOpening, runAIAction, takeUpOpening } from '../web/app/server/metering/context.mjs'
import { GIVE_BACKS_PER_DAY, GIVE_BACK_MICROS_PER_DAY, giveBackDrawing, giveBackTry, givenBackMost } from '../web/app/server/metering/nothing-made.mjs'
import { readFileSync } from 'node:fs'
import { givenBackAlert } from '../web/app/server/metering/absorbed.mjs'

const source = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const who = { userId: 'u1', shareId: 's1' }
let refs = 0
const spend = (costMicros) => chargeProviderCall({ ref: `call-${refs++}`, costMicros, usage: { totalTokens: 10 }, model: 'm' })
const settle = () => new Promise((resolve) => setTimeout(resolve, 40))
const first = (at = who) => runAIAction({ feature: 'welcome' }, async () => { await spend(400); rememberOpening(at) })
const drawing = (calls, { made, at = who }) => runAIAction({ feature: 'generation' }, async () => {
  takeUpOpening(at)
  keepActionOpen((async () => { for (const cost of calls) await spend(cost); if (!made) markEmptyDrawing() })())
  return 'started'
})
const onBalance = () => {
  const settings = structuredClone(DEFAULT_METERING)
  settings.free.aiMicrosPerMonth = 0
  return meterWorld({ settings, wallet: { balanceMicros: 5_000_000, refundableMicros: 5_000_000, firstTopUpAt: NOW - 90 * 86_400_000 } })
}
const slateboxs = (w) => w.stores.counters.get(`global:${dayKey(NOW)}`)?.absorbedMicros || 0

test('balance: a slate that stays empty costs nothing, the first call that chose its kind included', async () => {
  const w = await onBalance()
  await first()
  assert.ok(w.wallet().balanceMicros < 5_000_000, 'charged when it was answered')
  await drawing([20_000, 21_000], { made: false })
  await settle()
  assert.deepEqual([w.wallet().balanceMicros, w.wallet().refundableMicros, w.wallet().heldMicros || 0], [5_000_000, 5_000_000, 0])
  assert.equal(slateboxs(w), 41_400, 'the cost is Slatebox\'s, once, under the day\'s ceiling')
  assert.deepEqual([...new Set([...w.events.values()].map((event) => `${event.route} ${event.absorbedFrom} ${event.chargeMicros}`))], ['absorbed balance 0'])
})

test('included amount: the day, the month, the shared budget and the use of the day all come back', async () => {
  const w = await meterWorld()
  await first()
  await drawing([20_000, 21_000, 22_000], { made: false })
  await settle()
  assert.deepEqual(w.spent(), { drafts: 0, todayMicros: 0, monthMicros: 0, heldDay: 0, heldMonth: 0 })
  assert.deepEqual([w.global().monthFreeMicros, w.global().todayFreeMicros, w.global().heldMicros], [0, 0, 0])
  assert.equal(w.stores.counters.get(`global:${monthKey(NOW)}`)['freeByKind.ai'], 0)
  assert.equal(slateboxs(w), 63_400)
})

test('something drawn is charged whole, the answers before it that could not be used included', async () => {
  const w = await onBalance()
  await first()
  await drawing([20_000, 21_000], { made: true })
  await settle()
  assert.equal(5_000_000 - w.wallet().balanceMicros, [...w.events.values()].reduce((sum, event) => sum + event.chargeMicros, 0))
  assert.ok(5_000_000 - w.wallet().balanceMicros >= 41_400)
  assert.equal(slateboxs(w), 0)
  // and a later drawing that ends empty never takes back what that one was charged
  const before = w.wallet().balanceMicros
  await drawing([20_000], { made: false, at: { userId: 'u1', shareId: 's2' } })
  await settle()
  assert.equal(w.wallet().balanceMicros, before)
  // nor does a refusal later on that slate: the drawing took its first call up
  await giveBackOpening(who)
  assert.equal(w.wallet().balanceMicros, before)
})

test('a drawing refused before it began gives the first call back, once', async () => {
  const w = await onBalance()
  await first()
  await Promise.all([giveBackOpening(who), giveBackOpening(who)])
  await giveBackOpening(who)
  assert.equal(w.wallet().balanceMicros, 5_000_000)
  assert.equal(slateboxs(w), 400)
})

test('a first call that failed itself is given back when it ends', async () => {
  const w = await onBalance()
  await runAIAction({ feature: 'welcome' }, async () => { await spend(400); markEmptyDrawing() })
  assert.equal(w.wallet().balanceMicros, 5_000_000)
  assert.equal(slateboxs(w), 400)
})

test('a person\'s day gives back a set number of drawings; the next is charged as any request', async () => {
  const w = await onBalance()
  for (let i = 0; i < GIVE_BACKS_PER_DAY; i++) await runAIAction({ feature: 'generation' }, async () => { await spend(1000); markEmptyDrawing() })
  assert.equal(w.wallet().balanceMicros, 5_000_000)
  await runAIAction({ feature: 'generation' }, async () => { await spend(1000); markEmptyDrawing() })
  assert.ok(w.wallet().balanceMicros < 5_000_000)
})

const empty = (costMicros) => runAIAction({ feature: 'generation' }, async () => { await spend(costMicros); markEmptyDrawing() })
const today = (w, key) => w.stores.counters.get(`${key}:${dayKey(NOW)}`) ?? {}

test('a person\'s day gives back $1 at most, side by side too', async () => {
  const w = await onBalance()
  await Promise.all(Array.from({ length: 9 }, () => empty(190_000)))
  assert.equal(today(w, 'user:u1').givenBackMicros, 950_000)
  assert.equal(today(w, 'user:u1').givenBack, 5)
  assert.ok(today(w, 'user:u1').givenBackMicros <= GIVE_BACK_MICROS_PER_DAY)
  assert.ok(5_000_000 - w.wallet().balanceMicros >= 4 * 190_000, 'the other four are charged')
})

test('everybody\'s day gives back half the absorbed ceiling at most, inside it, side by side too', async () => {
  assert.equal(givenBackMost(), 5_000_000)
  const w = await onBalance()
  w.stores.counters.set(`global:${dayKey(NOW)}`, { absorbedMicros: 6_000_000, givenBackMicros: 4_700_000 })
  await Promise.all([empty(100_000), empty(100_000), empty(100_000), empty(100_000), empty(100_000)])
  assert.deepEqual([today(w, 'global').givenBackMicros, today(w, 'global').absorbedMicros, today(w, 'global').givenBackOpen], [5_000_000, 6_300_000, 0])
  assert.deepEqual([today(w, 'user:u1').givenBack, today(w, 'user:u1').givenBackMicros], [3, 300_000], 'one that was not given back is not counted')
  // the ceiling itself does not grow for it
  w.stores.counters.set(`global:${dayKey(NOW)}`, { absorbedMicros: 9_950_000 })
  const before = w.wallet().balanceMicros
  await empty(100_000)
  assert.ok(w.wallet().balanceMicros < before)
  assert.equal(today(w, 'global').absorbedMicros, 9_950_000)
})

// The person pays for one answer, never for two tries.
const twice = (one, two, { made = true, on = {}, at = who } = {}) => { let may = null; return runAIAction({ feature: 'generation', ...on }, async () => {
  takeUpOpening(at); await spend(one); may = await mayTryAgain(); if (may) await spend(two); if (!may || !made) markEmptyDrawing() }).then(() => may) }
const paidBy = (w) => 5_000_000 - w.wallet().balanceMicros

test('a second try that draws: the first one goes back, the slate counts once', async () => {
  const w = await onBalance()
  await first()
  const opening = paidBy(w)
  assert.equal(await twice(20_000, 30_000), true)
  const kept = [...w.events.values()].filter((event) => event.route === 'balance')
  assert.deepEqual(kept.map((event) => event.costMicros), [400, 30_000])
  assert.equal(paidBy(w), kept.reduce((sum, event) => sum + event.chargeMicros, 0))
  assert.ok(paidBy(w) > opening)
  assert.deepEqual([today(w, 'user:u1').givenBack, today(w, 'user:u1').givenBackMicros, slateboxs(w), today(w, 'global').givenBackOpen], [1, 20_000, 20_000, 0])
})

test('a second try that is empty too: all of it goes back once, still one slate of the day', async () => {
  const w = await onBalance()
  await first()
  assert.equal(await twice(20_000, 30_000, { made: false }), true)
  assert.equal(paidBy(w), 0)
  assert.deepEqual([today(w, 'user:u1').givenBack, today(w, 'user:u1').givenBackMicros, slateboxs(w), today(w, 'global').givenBackMicros, today(w, 'global').givenBackOpen], [1, 50_400, 50_400, 50_400, 0])
  // the day's last slate too: its second try is not one more
  w.stores.counters.set(`user:u1:${dayKey(NOW)}`, { ...today(w, 'user:u1'), givenBack: GIVE_BACKS_PER_DAY - 1 })
  await twice(1000, 1000, { made: false })
  assert.equal(paidBy(w), 0)
  assert.equal(today(w, 'user:u1').givenBack, GIVE_BACKS_PER_DAY)
})

test('a second try that never answers: the first went back once, and nothing stays open', async () => {
  const w = await onBalance()
  await assert.rejects(runAIAction({ feature: 'generation' }, async () => { await spend(20_000); await mayTryAgain(); throw new Error('no answer') }))
  assert.equal(paidBy(w), 0)
  assert.deepEqual([slateboxs(w), today(w, 'global').givenBackOpen, today(w, 'user:u1').givenBack], [20_000, 0, 1])
})

test('past a limit there is no second try, and one drawing never gets a third', async () => {
  for (const [key, row] of [[`user:u1:${dayKey(NOW)}`, { givenBack: GIVE_BACKS_PER_DAY }], [`user:u1:${dayKey(NOW)}`, { givenBackMicros: GIVE_BACK_MICROS_PER_DAY }],
    [`global:${dayKey(NOW)}`, { givenBackMicros: givenBackMost() }], [`global:${dayKey(NOW)}`, { absorbedMicros: 10_000_000 }]]) {
    const w = await onBalance()
    w.stores.counters.set(key, { ...row })
    assert.equal(await twice(20_000, 30_000), false, JSON.stringify(row))
    assert.equal([...w.events.values()].length, 1)
    assert.ok(paidBy(w) >= 20_000)
    for (const [name, value] of Object.entries(row)) assert.equal(w.stores.counters.get(key)[name], value, 'nothing counted for a refusal')
  }
  const w = await onBalance()
  await runAIAction({ feature: 'generation' }, async () => { await spend(1000); assert.equal(await mayTryAgain(), true); await spend(1000); assert.equal(await mayTryAgain(), false) })
  assert.equal(today(w, 'user:u1').givenBack, 1)
})

test('on the free allowance too there is no second try once Slatebox\'s own share of the day is used up', async () => {
  for (const [absorbedMicros, may] of [[9_000_000, true], [10_000_000, false]]) {
    const w = await meterWorld({ settings: { ...structuredClone(DEFAULT_METERING), ownKeys: true }, person: { included: false } })
    w.stores.counters.set(`global:${dayKey(NOW)}`, { absorbedMicros })
    assert.equal(await twice(20_000, 30_000), may, String(absorbedMicros))
    assert.equal(w.events.size, may ? 2 : 1)
  }
})

test('side by side, second tries never pass a person\'s $1', async () => {
  const w = await onBalance()
  const may = await Promise.all(Array.from({ length: 9 }, () => twice(190_000, 100)))
  assert.equal(may.filter(Boolean).length, 5)
  assert.equal(today(w, 'user:u1').givenBackMicros, 950_000)
})

test('an own key is never asked twice by itself', async () => {
  for (const own of [{ route: 'byok' }, { route: 'balance', ownServed: true }]) assert.equal(await giveBackTry({}, { action: { refs: [], ...own }, now: NOW }), false)
  assert.equal(await giveBackTry({}, { action: { route: 'allowance' }, now: NOW }), true, 'the free allowance: its cost is Slatebox\'s already')
})

test('one that a stopping server leaves unfinished stays counted', async () => {
  const counters = new Map()
  const inc = (key, fields) => { const row = counters.get(key) ?? {}; for (const [k, v] of Object.entries(fields)) row[k] = (row[k] ?? 0) + v; counters.set(key, row) }
  const io = { incIf: async (store, key, fields) => { inc(key, fields); return true }, inc: async (key, fields) => inc(key, fields), takeEventBack: async () => { throw new Error('stopped') } }
  await assert.rejects(giveBackDrawing(io, { action: { userId: 'u1', route: 'balance', refs: [{ ref: 'a', costMicros: 5 }] }, now: NOW }))
  assert.equal(counters.get(`global:${dayKey(NOW)}`).givenBackOpen, 1)
})

test('administrators are told once a day when empty drawings have cost $3', async () => {
  const sent = [], seen = new Set()
  const run = (givenBackMicros) => givenBackAlert({ givenBackMicros, dailyMicros: 10_000_000, day: 'd', once: async (key) => !seen.has(key) && Boolean(seen.add(key)), send: async (text) => sent.push(text) })
  await run(2_999_999)
  assert.equal(sent.length, 0)
  await run(3_000_000)
  await run(4_000_000)
  assert.equal(sent.length, 1)
  assert.match(sent[0], /\$3\.00 today.*At \$5\.00/)
  // infographics that failed or were canceled have a count and an alert of their own, which says what happens past it
  const theirs = (unmadeMicros) => givenBackAlert({ givenBackMicros: 4_000_000, unmadeMicros, dailyMicros: 10_000_000, day: 'd', once: async (key) => !seen.has(key) && Boolean(seen.add(key)), send: async (text) => sent.push(text) })
  await theirs(2_999_999)
  assert.equal(sent.length, 1)
  await theirs(3_000_000)
  await theirs(4_900_000)
  assert.equal(sent.length, 2)
  assert.match(sent[1], /^Infographics that failed or were canceled have cost \$3\.00 today.*At \$5\.00 nobody starts another today, except whoever pays and had none of them\.$/)
  assert.doesNotMatch(sent[1], /charged as any request/)
  assert.match(source('server/metering/meteor.js'), /givenBackAlert\(\{ givenBackMicros: absorbedToday\?\.givenBackMicros \|\| 0, unmadeMicros: absorbedToday\?\.unmadeMicros \|\| 0,/)
})

test('the server: a charge is taken back by one conditional write, and the balance by its own ledger row', () => {
  const meteor = source('server/metering/meteor.js')
  assert.match(meteor, /\{ ref, route: \{ \$in: \['free', 'balance'\] \} \}/)
  assert.match(meteor, /idempotencyKey: 'giveback:' \+ event\.ref/)
  assert.match(source('server/methods/wallet.js'), /giveback: 'Given back: nothing was made'/)
})
