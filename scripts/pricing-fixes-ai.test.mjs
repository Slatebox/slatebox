// Fixes for the hostile review of feat/pricing (pricing-attack-app): the AI meter.
// C1 own key and Slatebox-paid images, C2 the meter fails closed, H1 parallel requests,
// M3 failed requests, M5 fake accounts, L3 the provider's cost figure.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { runAIAction, chargeProviderCall, chargeFixed, installMeter, aiRequestGate } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, route, meteringEnabled, budgetLevel } from '../web/app/server/metering/policy.mjs'
import { aiCostMicros } from '../web/app/server/metering/prices.mjs'

const app = new URL('../web/app/', import.meta.url).pathname
const source = path => readFileSync(join(app, path), 'utf8')
const QWEN = 'Qwen/Qwen3-235B-A22B-Instruct-2507'
const CALL = 6200 // 20k in + 8k out on Qwen
let seq = 0
// One legacy-generation request: the provider is called until the action's ceiling stops it.
const generation = () => runAIAction({ feature: 'generation' }, async () => {
  for (;;) {
    await new Promise(resolve => setImmediate(resolve))
    const r = await chargeProviderCall({ ref: 'audit' + seq++, model: QWEN, usage: { inputTokens: 20000, outputTokens: 8000 } })
    if (r.stop) return 'stopped'
  }
})
const person = { id: 'u1', anonymous: false, emailVerified: true }
// own keys pay where they are on (settings.ownKeys), Cloud included: own-keys-cloud.test.mjs
const selfHostedMeter = { ...DEFAULT_METERING, ownKeys: true }
const base = { person, teamId: null, usage: {}, wallets: {}, global: {}, settings: selfHostedMeter, now: NOW }

test('C1: an own AI key never pays for image search or image generation, which use Slatebox keys', () => {
  for (const kind of ['imageSearch', 'imageGeneration']) {
    const d = route({ ...base, kind, keys: { personal: { ai: true }, team: { ai: true } }, teamId: 't1', estimateMicros: 5000 })
    assert.equal(d.route, 'free', kind)
  }
  assert.equal(route({ ...base, kind: 'ai', keys: { personal: { ai: true } }, estimateMicros: 5000 }).route, 'byok')
})

test('C1: 1,000 searches and 1,000 images by someone with an own key are counted and capped', async () => {
  const w = await meterWorld({ keys: { ai: true }, settings: structuredClone(selfHostedMeter) })
  let refused = 0
  for (let i = 0; i < 1000; i++) {
    await runAIAction({ feature: 'image-search', kind: 'imageSearch' }, () => chargeFixed({ ref: 's' + i, kind: 'imageSearch', costMicros: 5000, model: 'google-cse' })).catch(() => refused++)
    await runAIAction({ feature: 'image-generation', kind: 'imageGeneration' }, () => chargeFixed({ ref: 'g' + i, kind: 'imageGeneration', costMicros: 30000, model: 'stability' })).catch(() => refused++)
  }
  assert.ok(refused > 1900, `most were refused once the free amount ran out (${refused})`)
  assert.ok(w.paid() <= 500_000, `Slatebox paid at most the daily free amount, not $35 (${w.paid()})`)
  assert.equal(w.global().monthFreeMicros, w.paid(), 'every cent is in the global budget')
})

test('C1: an image search inside an own-key AI chat is charged to the free amount, not the own key', async () => {
  const w = await meterWorld({ keys: { ai: true }, settings: structuredClone(selfHostedMeter) })
  await runAIAction({ feature: 'workshop' }, async action => {
    assert.equal(action.route, 'byok')
    await chargeFixed({ ref: 'search-in-chat', kind: 'imageSearch', costMicros: 5000, model: 'google-cse' })
  })
  assert.equal(w.events.get('search-in-chat').route, 'free')
  assert.equal(w.global().monthFreeMicros, 5000)
  assert.equal(w.paid(), 5000)
})

test('C1: stabilityai and images.search run as their own kinds', () => {
  assert.match(source('server/methods/stabilityai.js'), /runAIAction\(\{ feature: 'image-generation', kind: 'imageGeneration', userId: who\.user\._id, apart: true, whenMade: WHEN_MADE \}/)
  // both image services, the chosen connection's and the built-in one, go through that one place
  assert.equal(source('server/methods/stabilityai.js').match(/: countedPicture\(|return countedPicture\(/g).length, 2)
  assert.match(source('server/methods/stabilityai.js'), /kind: 'imageGeneration', costMicros: FIXED_PRICES\.imageGeneration/)
  assert.match(source('server/methods/images.js'), /kind: 'imageSearch'/)
})

test('C2: Slatebox Cloud refuses to start without the meter; dev and self-host default to off', () => {
  assert.throws(() => meteringEnabled({ public: { env: 'prod' } }), /metering\.enabled/)
  assert.throws(() => meteringEnabled({ public: { env: 'prod' }, metering: { enabled: false } }), /metering\.enabled/)
  assert.throws(() => meteringEnabled({ public: { env: 'test' } }), /metering\.enabled/)
  assert.throws(() => meteringEnabled({ public: { env: 'stage' }, metering: {} }), /metering\.enabled/)
  // Restated (owner decision 2026-11-24): the meter runs only on Slatebox Cloud by its Cloud key
  // (cloud-lock.mjs); production without the key does not start either
  assert.equal(meteringEnabled({ public: { env: 'prod' }, metering: { enabled: true } }, { cloud: true }), true)
  assert.throws(() => meteringEnabled({ public: { env: 'prod' }, metering: { enabled: true } }), /Slatebox Cloud key/)
  assert.equal(meteringEnabled({ public: { env: 'test' }, metering: { enabled: false } }), false)
  assert.equal(meteringEnabled({ public: { env: 'dev' } }), false)
  assert.equal(meteringEnabled({ public: { env: 'selfhost' } }), false)
  // Restated: a self-hosted server has no meter, whatever its settings say
  assert.equal(meteringEnabled({ public: { env: 'selfhost' }, metering: { enabled: true } }), false)
  assert.equal(meteringEnabled({ public: { env: 'selfhost' }, metering: { enabled: true } }, { cloud: false }), false)
  // decided once at startup, so a bad setting stops the server instead of the first request
  // Restated (owner decision 2026-11-24): with the Cloud lock's answer beside the settings
  assert.match(source('server/metering/meteor.js'), /const METERED = meteringEnabled\(Meteor\.settings, \{ cloud: cloudOn\(\) \}\)/)
})

test('H1: 200 parallel requests from one account stay within 30 drafts, $0.50 a day and $1.00 a month', async () => {
  const w = await meterWorld()
  const results = await Promise.allSettled(Array.from({ length: 200 }, generation))
  const s = w.spent()
  assert.ok(results.some(r => r.status === 'rejected'), 'later requests are refused')
  assert.ok(s.drafts <= 30, `drafts ${s.drafts}`)
  // each running request may finish one provider call past its hold
  assert.ok(s.todayMicros <= 500_000 + 3 * CALL, `today ${s.todayMicros}`)
  assert.ok(s.monthMicros <= 1_000_000, `month ${s.monthMicros}`)
  assert.equal(s.heldDay, 0, 'every hold is released')
  assert.equal(s.heldMonth, 0)
})

test('H1: a $0.05 balance buys at most $0.05 of AI, however many requests run at once', async () => {
  const w = await meterWorld({ wallet: { balanceMicros: 50_000, refundableMicros: 50_000 }, globalMonth: 1_200_000_000 })
  await Promise.allSettled(Array.from({ length: 200 }, generation))
  assert.ok(w.paid() <= 50_000 + CALL, `provider spend ${w.paid()}`)
  assert.equal(w.wallet().heldMicros || 0, 0)
  assert.ok(w.wallet().balanceMicros >= 0)
})

test('H1: one account cannot push the month past the 110% ceiling', async () => {
  const w = await meterWorld({ globalMonth: 1_099_000_000 })
  await Promise.allSettled(Array.from({ length: 200 }, generation))
  const { percent } = budgetLevel({ monthFreeMicros: w.global().monthFreeMicros, budget: w.settings.budget })
  assert.ok(percent <= 110.01, `month at ${percent.toFixed(3)}%`)
})

test('H1: a request started inside a running action after it finished is refused (fire-and-forget chains are held open)', async () => {
  const w = await meterWorld()
  const { keepActionOpen } = await import('../web/app/server/metering/context.mjs')
  let release
  const chain = new Promise(resolve => { release = resolve })
  let late = null
  await runAIAction({ feature: 'generation' }, async () => {
    keepActionOpen(chain.then(async () => chargeProviderCall({ ref: 'late-1', model: QWEN, usage: { inputTokens: 1000, outputTokens: 100 } })))
  })
  assert.ok(w.spent().heldDay > 0, 'the hold stays while the chain runs')
  release()
  await new Promise(resolve => setTimeout(resolve, 20))
  assert.equal(w.spent().heldDay, 0, 'and is released when it ends')
  assert.ok(w.events.has('late-1'))
  // after the action is finished, nothing more can be sent in its name (a timer that was not held open)
  await runAIAction({ feature: 'workshop' }, async () => { late = new Promise(resolve => setTimeout(() => resolve(aiRequestGate()), 10)) })
  assert.equal((await late)?.abort, true)
  installMeter(null)
})

test('H1: the openai.chat chain and its rerun keep their action open', () => {
  assert.match(source('server/methods/openai.js'), /keepActionOpen\(processConversation\(aiOpts\)/)
  assert.match(source('server/methods/ai/processConversation.js'), /keepActionOpen\(/)
})

test('M3: a timeout, network error or 5xx after sending is absorbed: Slatebox pays, the person is charged nothing', async () => {
  // a paid request (a balance): an absorbed attempt never reaches the wallet
  const w = await meterWorld({ wallet: { balanceMicros: 1_000_000 }, person: { freeStopped: true } })
  const before = { ...w.wallet() }
  await runAIAction({ feature: 'workshop' }, async action => {
    assert.equal(action.route, 'balance')
    const spent = action.spentMicros || 0
    // no usage came back: the feature's estimate
    assert.equal((await chargeProviderCall({ ref: 'timeout-1', model: QWEN, usage: null, absorbed: true })).stop, false)
    // the error body reported usage: that usage
    await chargeProviderCall({ ref: 'err-usage-1', model: QWEN, usage: { inputTokens: 20000, outputTokens: 8000 }, absorbed: true })
    assert.equal(action.spentMicros || 0, spent, 'absorbed cost never counts toward the request ceiling')
  })
  const timeout = w.events.get('timeout-1')
  assert.equal(timeout.route, 'absorbed')
  assert.equal(timeout.absorbedFrom, 'balance')
  assert.equal(timeout.costMicros, 5000)
  assert.equal(timeout.chargeMicros, 0)
  assert.equal(w.events.get('err-usage-1').costMicros, CALL)
  assert.equal(w.events.get('err-usage-1').chargeMicros, 0)
  assert.equal(w.wallet().balanceMicros, before.balanceMicros, 'the wallet is not debited')
  const month = w.stores.counters.get('global:' + timeout.month)
  assert.equal(month.absorbedMicros, 5000 + CALL)
  assert.equal(month['absorbedByRoute.balance'], 5000 + CALL)
  assert.equal(month['absorbedByKind.ai'], 5000 + CALL)
  assert.equal(w.global().monthFreeMicros, 0, 'outside the shared budget')

  // on the included amount: nothing lands on the person's day or month, and nothing moves out of their hold
  const f = await meterWorld()
  await runAIAction({ feature: 'workshop' }, async action => {
    assert.equal(action.route, 'free')
    const left = action.hold.leftMicros
    await chargeProviderCall({ ref: 'free-5xx', model: QWEN, usage: null, absorbed: true })
    assert.equal(action.hold.leftMicros, left)
  })
  assert.equal(f.events.get('free-5xx').route, 'absorbed')
  assert.equal(f.spent().monthMicros, 0)
  assert.equal(f.spent().todayMicros, 0)
  assert.equal(f.global().monthFreeMicros, 0)
  assert.equal(f.global().monthProMicros, 0)

  // an own key's failed attempt stays the person's own (byok: Slatebox paid nothing)
  const k = await meterWorld({ keys: { ai: true }, settings: structuredClone(selfHostedMeter) })
  await runAIAction({ feature: 'workshop' }, () => chargeProviderCall({ ref: 'byok-5xx', model: QWEN, usage: null, absorbed: true }))
  assert.equal(k.events.get('byok-5xx').route, 'byok')

  const req = source('server/methods/ai/req.js')
  assert.doesNotMatch(req, /chargeUnansweredAttempt/)
  assert.match(req, /async function absorbFailedAttempt/)
  assert.match(req, /absorbed: true/)
  // the thrown-error branch: a retried attempt gets its own audit row and is absorbed before it is retried
  const thrown = req.slice(req.indexOf('} catch (err) {'))
  const retry = thrown.slice(thrown.indexOf('if (retryable && !(await absorbedCapReached()))'))
  assert.ok(retry.indexOf("status: 'retried'") < retry.indexOf('continue'))
  assert.ok(retry.indexOf('absorb: true') < retry.indexOf('continue'))
  // the error-body branch: the same, with the usage the body reported
  const body = req.slice(req.indexOf('const errorCode = responseError.code'))
  const bodyRetry = body.slice(body.indexOf('isRetryableProviderFailure'))
  assert.ok(bodyRetry.indexOf("status: 'retried'") < bodyRetry.indexOf('continue'))
  assert.match(bodyRetry.slice(0, bodyRetry.indexOf('continue')), /usage: errorUsage/)
  // a 4xx is refused before any work: nothing is absorbed unless the body reported usage
  assert.match(req, /const mayHaveBilled = \(usage, responseStatus\) => billedUsage\(usage\) \|\| typeof responseStatus !== 'number' \|\| responseStatus >= 500/)
  // admin shows it apart
  assert.match(source('server/metering/meteor.js'), /absorbedMicros: totals\.absorbedMicros/)
  assert.match(source('imports/ui/pages/admin/FreeBudget.jsx'), /we paid, not charged/)
  assert.match(source('imports/ui/pages/admin/AdminOverview.jsx'), /we paid, not charged/)
})

test('M5: an administrator can stop free use for one account, and metered methods are rate limited', async () => {
  const d = route({ ...base, kind: 'ai', person: { ...person, freeStopped: true }, estimateMicros: 5000 })
  assert.equal(d.ok, false)
  assert.equal(d.code, 'free-stopped')
  const { METER_RATE_LIMITS } = await import('../web/app/server/metering/limits.mjs')
  const constants = source('imports/api/common/constants.js')
  for (const name of ['openai.chat', 'workshops.draft', 'images.search', 'stabilityai.generate', 'daily.join', 'wallet.refund', 'wallet.createTopUp']) {
    assert.ok(METER_RATE_LIMITS.some(rule => rule.method === name && rule.per === 'user'), name + ' per person')
    assert.ok(METER_RATE_LIMITS.some(rule => rule.method === name && rule.per === 'address'), name + ' per address')
  }
  assert.ok(constants.length > 0)
  assert.match(source('server/metering/meteor.js'), /DDPRateLimiter\.addRule/)
  assert.match(source('server/metering/meteor.js'), /'meter\.setFreeStopped'/)
  assert.match(source('imports/ui/pages/admin/FreeBudget.jsx'), /meter\.setFreeStopped/)
})

test('L3: DeepInfra estimated_cost never lowers the table price', () => {
  const usage = { inputTokens: 20000, outputTokens: 8000, providerCostUsd: 0.000001 }
  assert.equal(aiCostMicros({ model: QWEN, usage }).costMicros, CALL)
  assert.equal(aiCostMicros({ model: QWEN, usage: { ...usage, providerCostUsd: 1 } }).costMicros, 1_000_000)
})
