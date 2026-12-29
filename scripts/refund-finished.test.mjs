// What isn't made costs nothing, also when the refund itself fails or its server stops in the middle: it is finished by the app, once,
// on any server (web/app/server/metering/refunds.mjs). The real meter; every call to the database is made to fail, or its server to
// stop, before and after it is carried out.
import assert from 'node:assert/strict'
import test, { afterEach, beforeEach } from 'node:test'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { mongoSkip, mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import sweeps from '../web/app/server/indexes/sweeps.mjs'
import { DEFAULT_METERING, dayKey, monthKey } from '../web/app/server/metering/policy.mjs'
import { chargeProviderCall, giveBackRequest, installMeter, runAIAction } from '../web/app/server/metering/context.mjs'
import { REFUND_QUIET_MS, REMEMBERED_MS, REFUND_WAITS_MS, createRefundRows, finishRefund, finishRefunds } from '../web/app/server/metering/refunds.mjs'

const START = 5_000_000, SAID = 'a letter to my doctor'
const PAYERS = {
  'a balance': { free: 0, wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 } },
  'their credits': { free: null },
}
const { error: loud, warn } = console
let logged
beforeEach(() => { logged = []; for (const how of ['error', 'warn']) console[how] = (...said) => logged.push(said.map(String).join(' ')) })
afterEach(() => { installMeter(null); Object.assign(console, { error: loud, warn }) })

async function charged(who, fault = null) {
  const settings = structuredClone(DEFAULT_METERING), { free, wallet = null } = PAYERS[who]
  if (free !== null) settings.free.aiMicrosPerMonth = free
  const at = { now: NOW, fault: null }
  const w = await meterWorld({ settings, wallet, clock: () => at.now, fault: (...call) => at.fault?.(...call) })
  let request
  await runAIAction({ feature: 'generation', userId: 'u1' }, async (action) => {
    request = action
    for (const [ref, costMicros] of [['one', 20_000], ['two', 30_000]]) await chargeProviderCall({ ref, costMicros, usage: { totalTokens: 10 }, model: 'm', prompt: SAID })
  })
  assert.notDeepEqual(theirs(w), NOTHING[who], 'it was charged')
  at.fault = fault
  return { w, at, request }
}
/** What the person has paid, wherever it is counted. */
const theirs = (w) => {
  const row = (key) => w.stores.counters.get(`user:u1:${key}`) ?? {}
  return [w.wallet()?.balanceMicros ?? null, w.wallet()?.refundableMicros ?? null, row(monthKey(NOW)).aiMicros || 0, row(dayKey(NOW)).freeMicros || 0]
}
const NOTHING = { 'a balance': [START, START, 0, 0], 'their credits': [null, null, 0, 0] }
const ours = (w) => ['global:' + monthKey(NOW)].map((key) => w.stores.counters.get(key)?.absorbedMicros || 0)[0]
const lines = (w) => [...w.ledger.values()].filter(({ type }) => type === 'giveback').length
const open = (w) => [...w.events.values()].filter((event) => event.backOpen).length
const within = (promise, ms = 60) => Promise.race([promise, new Promise((resolve) => { setTimeout(resolve, ms, 'its server stopped') })])
/** What the app does by itself afterwards: its own later tries, then the tick of some server. */
async function later({ w, at }) {
  at.fault = null
  while (w.waiting.length) await w.waiting.shift().fn()
  at.now += REFUND_QUIET_MS + 1
  return finishRefunds(w.io, at.now)
}

for (const who of Object.keys(PAYERS)) {
  test(`${who}: a refund that goes well is through at once, and nothing is left to finish`, async () => {
    const one = await charged(who)
    assert.match(await giveBackRequest(one.request), who === 'a balance' ? /Nothing was charged/ : /included agent use/)
    assert.deepEqual([theirs(one.w), open(one.w), ours(one.w)], [NOTHING[who], 0, 50_000])
    assert.deepEqual(await later(one), { done: 0, failed: 0 })
    assert.deepEqual([theirs(one.w), ours(one.w), lines(one.w)], [NOTHING[who], 50_000, who === 'a balance' ? 2 : 0])
  })

  for (const [how, wrong] of Object.entries({
    'fails before it is carried out': () => { throw new Error('the database was away') },
    'is carried out, and its answer is lost': () => ({ after: new Error('no answer') }),
    'is carried out, and the server stops': () => ({ stop: true }),
  })) {
    test(`${who}: each write or read of a refund ${how}: it is through in the end, once, and nobody was told so before it was`, async () => {
      for (let n = 1, reached = true; reached; n += 1) {
        assert.ok(n < 60)
        let calls = 0
        reached = false
        const one = await charged(who, () => { calls += 1; if (calls !== n) return null; reached = true; return wrong() })
        const told = await within(giveBackRequest(one.request))
        if (told && !/stopped/.test(told)) assert.deepEqual(theirs(one.w), NOTHING[who], `call ${n}: told "${told}"`)
        await later(one)
        assert.deepEqual([theirs(one.w), open(one.w)], [NOTHING[who], 0], `call ${n}`)
        if (who === 'a balance') assert.equal(lines(one.w), 2, `call ${n}: one line for each charge`)
        assert.ok(ours(one.w) <= 50_000, 'never counted twice among our costs')
        await later(one)
        assert.deepEqual(theirs(one.w), NOTHING[who], `call ${n}: and not once more`)
      }
    })
  }

  test(`${who}: twenty-four servers finish the same refund at one moment, and one comes long after: it is back once`, async () => {
    const one = await charged(who)
    const { w } = one, { giveOnce, creditBack } = w.io
    Object.assign(w.io, { giveOnce: async () => { throw new Error('the database was away') }, creditBack: async () => { throw new Error('the database was away') } })
    assert.equal(await giveBackRequest(one.request), '')
    assert.equal(open(w), 2)
    Object.assign(w.io, { giveOnce, creditBack })
    const stale = [...w.events.values()].map((event) => structuredClone(event))
    one.at.now += REFUND_QUIET_MS + 1
    await Promise.all(Array.from({ length: 24 }, () => finishRefunds(w.io, one.at.now)))
    for (const event of stale) await finishRefund(w.io, event, one.at.now)
    assert.deepEqual([theirs(w), open(w), ours(w)], [NOTHING[who], 0, 50_000])
  })
}

test('the database can\'t take the note: the log says at once what is owed to whom, and nothing of what was asked for; the server tries again, and says so when it gives up', async () => {
  const one = await charged('a balance'), { w } = one
  w.io.takeEventBack = async () => { throw new Error('the database was away') }
  assert.equal(await giveBackRequest(one.request), '')
  for (const [ref, costMicros] of [['one', 20_000], ['two', 30_000]]) assert.equal(logged.filter((line) => line.includes(JSON.stringify({ person: 'u1', ref, costMicros }))).length, 1)
  const waits = []
  while (w.waiting.length) { const { fn, ms } = w.waiting.shift(); waits.push(ms); await fn() }
  assert.deepEqual([...new Set(waits)], [...REFUND_WAITS_MS])
  assert.equal(logged.filter((line) => /has to be done by hand/.test(line)).length, 2)
  assert.ok(!logged.join('\n').includes(SAID))
  // and back in time
  const two = await charged('a balance')
  const kept = two.w.io.takeEventBack
  two.w.io.takeEventBack = async () => { throw new Error('the database was away') }
  await giveBackRequest(two.request)
  await two.w.waiting.shift().fn()
  assert.equal(two.w.stores.counters.get(`global:${dayKey(NOW)}`).givenBackOpen, 1, 'counted as open')
  two.w.io.takeEventBack = kept
  while (two.w.waiting.length) await two.w.waiting.shift().fn()
  assert.deepEqual([theirs(two.w), two.w.stores.counters.get(`global:${dayKey(NOW)}`).givenBackOpen], [NOTHING['a balance'], 0])
})

test('one that fails every time doesn\'t keep the others from being finished, and is told of in the log', async () => {
  const one = await charged('a balance'), { w, at } = one, { creditBack } = w.io
  w.io.creditBack = async () => { throw new Error('the database was away') }
  await giveBackRequest(one.request)
  w.io.creditBack = async (event, now) => { if (event.ref === 'one') throw new Error('never'); return creditBack(event, now) }
  at.now += REFUND_QUIET_MS + 1
  assert.deepEqual(await finishRefunds(w.io, at.now, { most: 1 }), { done: 0, failed: 1 })
  assert.deepEqual(await finishRefunds(w.io, at.now, { most: 1 }), { done: 1, failed: 0 })
  assert.ok(logged.some((line) => line.includes('"ref":"one"') && line.includes('"person":"u1"')))
})

test('a balance many people share: a refund whose server stopped half way is known after hundreds of others, and forgotten after days', async () => {
  const one = await charged('a balance', (name, method) => (name === 'wallets' && method === 'updateOne' ? { stop: true } : null)), { w, at } = one
  const paid = theirs(w)[0]
  await within(giveBackRequest(one.request))
  at.fault = null
  assert.ok(theirs(w)[0] > paid, 'the balance has changed')
  assert.deepEqual([open(w), lines(w)], [2, 0], 'and nothing says so but the row itself')
  const [half] = w.wallet().gaveBack
  for (let i = 0; i < 400; i += 1) await w.io.giveOnce('wallets', w.wallet()._id, `other-${i}`, { balanceMicros: 0 }, at.now)
  assert.ok(w.wallet().gaveBack.some(({ id }) => id === half.id))
  await later(one)
  assert.deepEqual([theirs(w), open(w)], [NOTHING['a balance'], 0], 'once')
  await w.io.giveOnce('wallets', w.wallet()._id, 'days later', { balanceMicros: 0 }, at.now + REMEMBERED_MS + 1)
  assert.deepEqual(w.wallet().gaveBack.map(({ id }) => id), ['days later'])
})

test('the charges of one request are noted at once, and the balance is corrected for one after another', async () => {
  let now = 0, most = 0
  const one = await charged('a balance'), { w } = one, { creditBack } = w.io
  w.io.creditBack = async (...args) => { now += 1; most = Math.max(most, now); try { return await creditBack(...args) } finally { now -= 1 } }
  await giveBackRequest(one.request)
  assert.deepEqual([most, theirs(w)], [1, NOTHING['a balance']])
})

test('in a real database: four servers mark and finish the same twenty refunds at once', { skip: mongoSkip(mongoUnavailable()) }, async (t) => {
  const { db, close } = await openDatabase('slatebox_refunds_')
  t.after(close)
  const coll = (name) => db.collection(name)
  for (const [, spec, options] of sweeps.filter(([name]) => name === 'meterEvents')) await coll('events').createIndex(spec, options)
  await coll('ledger').createIndex({ idempotencyKey: 1 }, { unique: true })
  await coll('events').createIndex({ ref: 1 }, { unique: true })
  await coll('wallets').insertOne({ _id: 'user:u1', balanceMicros: START - 20 * 1050, refundableMicros: START - 20 * 1050 })
  const refs = Array.from({ length: 20 }, (_, i) => `call-${i}`), day = dayKey(NOW), month = monthKey(NOW)
  await coll('events').insertMany(refs.map((ref) => ({ ref, payerType: 'user', payerId: 'u1', kind: 'ai', route: 'balance', costMicros: 1000, chargeMicros: 1050, day, month })))
  await coll('ledger').insertMany(refs.map((ref) => ({ walletId: 'user:u1', type: 'spend', idempotencyKey: `spend:${ref}`, amountMicros: -1050, refundableDeltaMicros: -1050 })))
  const inc = (_id, fields) => coll('counters').updateOne({ _id }, { $inc: fields }, { upsert: true })
  const servers = Array.from({ length: 4 }, () => ({ ...createRefundRows({ coll }), inc }))
  await coll('counters').updateOne({ _id: `global:${month}` }, { $set: { absorbedMicros: 0 } }, { upsert: true })
  await Promise.all(servers.flatMap((io) => refs.map(async (ref) => { const event = await io.takeEventBack(ref, NOW); if (event) await finishRefund(io, event, NOW) })))
  const wallet = await coll('wallets').findOne({ _id: 'user:u1' })
  assert.deepEqual([wallet.balanceMicros, wallet.refundableMicros, wallet.gaveBack.length], [START, START, 20])
  assert.deepEqual([await coll('ledger').countDocuments({ type: 'giveback' }), await coll('events').countDocuments({ backOpen: { $exists: true } })], [20, 0])
  assert.equal((await coll('counters').findOne({ _id: `global:${month}` })).absorbedMicros, 20_000)
})
