// A request that is whole or nothing (web/app/server/metering/context.mjs allOrNothing), with the real meter on an in-memory
// store: made, it is charged once; not made, it costs its person nothing, whoever pays, and the words say so. Then every place
// that asks a model on the meter, by file: a new one has to say here what happens when it makes nothing.
import { DEFAULT_ABSORBED } from '../web/app/server/metering/absorbed.mjs'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import test, { afterEach } from 'node:test'
import { NOW, meterWorld } from './fixtures/meter-world.mjs'
import { DEFAULT_METERING, dayKey, monthKey } from '../web/app/server/metering/policy.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'
import { QUIET_MS, createHoldLeases, sweepDeadHolds } from '../web/app/server/metering/hold-leases.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE, giveBackAgentHold } from '../web/app/server/metering/agent-allowance.mjs'
import { lineShare } from '../web/app/server/metering/absorbed.mjs'
import {
  absorbedCapReached,
  chargeMade, chargeProviderCall, chargedNothing, drewNothing, freeWords, giveBackRequest, giveBackSearches, installMeter, markEmptyDrawing, markNothingMade, paidWhenWhole, partMade, runAIAction, runSearches, secondTry, showsAnswer, workShown,
} from '../web/app/server/metering/context.mjs'
import { RunStopped } from '../enterprise/server/recipes/runner.mjs'
import { chatUnavailableWords } from '../web/app/imports/api/common/chat-words.mjs'
import { ChatUnavailable } from '../web/app/server/methods/ai/exec-chat.mjs'
import { PROPOSE_TOOL_NAME, createProfileImport } from '../web/app/server/profile/import-core.mjs'
import { createProfileSources } from '../web/app/server/profile/sources-core.mjs'
import { toolSwitchKey } from '../web/app/imports/api/common/profile-sources.mjs'

afterEach(() => installMeter(null))
let refs = 0
const spend = (costMicros) => chargeProviderCall({ ref: `w-${refs++}`, costMicros, usage: { totalTokens: 10 }, model: 'm' })
const START = 5_000_000
const onBalance = (more) => {
  const settings = structuredClone(DEFAULT_METERING)
  settings.free.aiMicrosPerMonth = 0
  settings.ownKeys = true
  return meterWorld({ settings, wallet: { balanceMicros: START, refundableMicros: START, firstTopUpAt: NOW - 90 * 86_400_000 }, ...more })
}
const paid = (w) => START - w.wallet().balanceMicros
const slateboxs = (w) => w.stores.counters.get(`global:${dayKey(NOW)}`)?.absorbedMicros || 0
const day = (w) => w.stores.counters.get(`user:u1:${dayKey(NOW)}`) || {}
const refusal = (words = 'The agent could not do it.') => Object.assign(new Error(words + ' [no]'), { error: 'no', reason: words })
const whole = (fn, opts) => runAIAction({ feature: 'workshop', ...opts, allOrNothing: true }, fn)
const failing = (costs, error = refusal()) => whole(async () => { for (const cost of costs) await spend(cost); throw error }).catch((wrong) => wrong)

test('a balance: made is charged once and in full, not made costs nothing and says so', async () => {
  const w = await onBalance()
  const failed = await failing([20_000, 30_000])
  assert.equal(paid(w), 0)
  assert.equal(w.wallet().heldMicros || 0, 0)
  assert.equal(slateboxs(w), 50_000, 'it is Slatebox\'s own cost, once')
  assert.equal(failed.reason, 'The agent could not do it. Nothing was charged.')
  assert.equal(failed.message, 'The agent could not do it. Nothing was charged. [no]')
  assert.equal(await whole(async () => { await spend(20_000); await spend(10_000); return 'made' }), 'made')
  assert.ok(paid(w) >= 30_000)
  assert.equal(paid(w), [...w.events.values()].reduce((sum, event) => sum + event.chargeMicros, 0))
  assert.equal(slateboxs(w), 50_000)
})

test('the included amount: the day, the month and the draft come back', async () => {
  const w = await meterWorld()
  const failed = await failing([20_000])
  assert.deepEqual(w.spent(), { drafts: 0, todayMicros: 0, monthMicros: 0, heldDay: 0, heldMonth: 0 })
  assert.deepEqual([w.global().monthFreeMicros, w.global().todayFreeMicros, w.global().heldMicros], [0, 0, 0])
  assert.match(failed.reason, /didn't use any of your included agent use\.$/)
})

test('the free agent requests: the use comes back, and what it cost stays on the person\'s day', async () => {
  const w = await meterWorld({ person: { included: false }, settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE } } })
  const failed = await failing([20_000])
  assert.equal(day(w)[AGENT_FIELD] || 0, 0)
  assert.equal(day(w).agentMicros, 20_000, 'which bounds asks that keep failing')
  assert.match(failed.reason, /didn't use any of today's free requests\.$/)
  await whole(async () => { await spend(20_000) })
  assert.equal(day(w)[AGENT_FIELD], 1)
})

test('nothing made without an error: an abort says it cost nothing, and so does a caller that says so itself', async () => {
  const w = await onBalance()
  const aborted = await whole(async () => { await spend(9_000); return { abort: true, abortMessage: 'No answer came' } })
  assert.deepEqual(aborted, { abort: true, abortMessage: 'No answer came. Nothing was charged.' })
  assert.equal(await whole(async () => { await spend(9_000); markNothingMade(); return null }), null)
  assert.equal(paid(w), 0)
})

test('the agent\'s own words in an error are an answer, and are charged', async () => {
  const w = await onBalance()
  const said = await failing([20_000], showsAnswer(refusal('There is no card called Plan.')))
  assert.equal(said.reason, 'There is no card called Plan.')
  assert.ok(paid(w) >= 20_000)
})

test('several things made one after another: each one that is there is charged, what failed after them is not', async () => {
  const w = await onBalance()
  const failed = await whole(async () => { await spend(20_000); await partMade(); await spend(30_000); throw refusal() }).catch((error) => error)
  const events = [...w.events.values()]
  assert.deepEqual(events.map(({ costMicros, route }) => [costMicros, route]), [[20_000, 'balance'], [30_000, 'absorbed']])
  assert.equal(paid(w), events[0].chargeMicros)
  assert.equal(failed.reason, 'The agent could not do it.', 'something was charged, so nothing is said of it')
})

test('a picture found in a request that made nothing waits with the rest of it', async () => {
  const w = await onBalance()
  await whole(async () => { await chargeMade({ ref: 'pic', kind: 'imageSearch', costMicros: 5_000, model: 'google-cse' }, async () => ['a picture']); throw refusal() }).catch(() => {})
  assert.equal(paid(w), 0)
  await whole(async () => { await chargeMade({ ref: 'pic-2', kind: 'imageSearch', costMicros: 5_000, model: 'google-cse' }, async () => ['a picture']) })
  assert.ok(paid(w) >= 5_000)
})

test('a picture nobody got is not charged, and its words say so', async () => {
  const w = await onBalance()
  const draw = (made) => runAIAction({ feature: 'image-generation', kind: 'imageGeneration' }, async () => {
    const rows = await chargeMade({ ref: `image-${refs++}`, kind: 'imageGeneration', costMicros: 20_000, model: 'stability' }, async () => made, { usable: (rows) => rows.some((one) => !one.error) })
    return [rows, freeWords()]
  })
  assert.deepEqual((await draw([{ error: true, message: 'Not that.' }]))[1], 'Nothing was charged.')
  assert.equal(paid(w), 0)
  assert.equal((await draw(['https://files/a.png']))[1], '')
  assert.ok(paid(w) >= 20_000)
})

test('refused before anything was sent, on an own key, or inside another request: no words about money', async () => {
  const w = await onBalance()
  assert.equal((await failing([])).reason, 'The agent could not do it.')
  // inside a running request it is part of that one, which is charged for itself
  const inside = await runAIAction({ feature: 'workshop' }, () => failing([20_000]))
  assert.equal(inside.reason, 'The agent could not do it.')
  assert.ok(paid(w) >= 20_000)
  const own = await onBalance({ keys: { ai: true } })
  const theirs = await failing([20_000])
  assert.equal(theirs.reason, 'The agent could not do it.')
  assert.equal(slateboxs(own), 0, 'their provider charged them: it is not Slatebox\'s to take over')
})

test('an error of ours is given no words it does not have; whoever catches it can ask', async () => {
  await onBalance()
  const broke = await failing([1_000], new TypeError('x is undefined'))
  assert.equal(broke.message, 'x is undefined')
  assert.equal(chargedNothing(broke), 'Nothing was charged.')
  assert.equal(chargedNothing(new Error('another')), '')
})

test('a change on the canvas that did not come keeps its cause, and says after it that it cost nothing', async () => {
  const CAUSES = [
    [new ChatUnavailable('x', 'no_change'), /^I found nothing to change on this slate for that\./],
    [new ChatUnavailable('x', 'placeholder'), /^I came up with only placeholder notes for that/],
    [new ChatUnavailable('The note "Launch" is not there.', 'failed'), /^I couldn't make that change: The note "Launch" is not there\./],
    [new ChatUnavailable('x is not a function', 'failed', { program: true }), /^I made a mistake while drafting that change/],
    [new ChatUnavailable('boom', 'failed', { server: true }), /^Something went wrong on our side/],
    [new ChatUnavailable('x'), /^I couldn't turn that into a change on this slate\./],
  ]
  for (const [error, words] of CAUSES) {
    const w = await onBalance(), { reason } = error
    const got = await failing([1_000], error)
    assert.equal(got.reason, reason, 'the cause is a code and stays one')
    const said = chatUnavailableWords(got)
    assert.match(said, words)
    assert.ok(said.endsWith(' Nothing was charged.'), said)
    assert.equal(said.split('Nothing was charged.').length, 2, 'said once')
    assert.match(chatUnavailableWords(got, { design: 'flyer' }), /^I couldn't finish the flyer .* Nothing was charged\.$/)
    assert.equal(paid(w), 0)
  }
  // words of its own (a model they chose that can't do this) are said as they are, then the same
  await onBalance()
  const own = await failing([1_000], new ChatUnavailable('My model cannot draw.', 'no_answer', { said: true }))
  assert.equal(own.message, 'My model cannot draw. Nothing was charged.')
  // an infographic inside it has spoken for itself, and one that may be on the slate is never said to cost nothing
  for (const words of ['The infographic could not be made. The infographic was not charged. Try again in a minute.', 'It is on your slate, though the answer to saving it was lost. Reload the slate to see it.',
    'The answer to saving it was lost, so look at your slate before you try again. If it is not there, the infographic was not charged.']) {
    await onBalance()
    assert.ok(!chatUnavailableWords(await failing([1_000], new ChatUnavailable(words, 'failed'))).includes('Nothing was charged.'), words)
  }
  // nobody would have been charged (an own key): no words about money
  assert.equal(chatUnavailableWords(new ChatUnavailable('x', 'no_change')).includes('charged'), false)
})

test('a code in an error\'s reason is the same after the meter, whoever paid: causes are told apart by it', async () => {
  const CODES = ['failed', 'no_change', 'placeholder', 'no_answer', 'blocked_access', 'not-there', 'E11000', 'tooLong']
  for (const world of [() => onBalance(), () => meterWorld({}), () => meterWorld({ person: { included: false }, settings: { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE } } })]) {
    for (const code of CODES) {
      await world()
      const got = await failing([1_000], Object.assign(new Error('It could not be done.'), { reason: code }))
      assert.equal(got.reason, code)
    }
    // a recipe whose person lost access after it asked its agent: the runner blocks it by this very code (recipes/runner.mjs)
    await world()
    const stopped = await failing([1_000], new RunStopped('blocked_access'))
    assert.deepEqual([stopped.reason, stopped.code], ['blocked_access', 'blocked_access'])
  }
  // words are words, with or without a code beside them
  await onBalance()
  assert.equal((await failing([1_000])).reason, 'The agent could not do it. Nothing was charged.')
})

test('what made nothing is never charged, however much of it there was today, theirs or anybody\'s', async () => {
  const w = await onBalance()
  // everybody's day is full, on every total there is
  w.stores.counters.set(`global:${dayKey(NOW)}`, { absorbedMicros: 50_000_000, givenBackMicros: 50_000_000, unmadeMicros: 50_000_000 })
  for (let i = 0; i < 30; i += 1) assert.equal((await failing([1_000])).reason, 'The agent could not do it. Nothing was charged.', String(i))
  assert.equal(paid(w), 0)
  // one that costs more than all their day so far, and many at one moment
  assert.match((await failing([900_000])).reason, /Nothing was charged\.$/)
  await Promise.all(Array.from({ length: 8 }, () => failing([100_000])))
  assert.deepEqual([paid(w), day(w).givenBack, day(w).givenBackMicros, w.wallet().heldMicros || 0], [0, 39, 1_730_000, 0])
})

test('past $2 of their own in a day they start no more, are told so, and pay nothing; others go on, and so do they the next day', async () => {
  for (const [route, words, options] of [
    ['a balance', /Nothing was charged\.$/, {}],
    ['Slatebox Pro', /This didn't use any of your included agent use\.$/, { wallet: null, settings: structuredClone(DEFAULT_METERING), person: { pro: true } }],
  ]) {
    let at = NOW
    const w = await onBalance({ clock: () => at, ...options })
    w.stores.wallets.set('user:u2', { balanceMicros: START, refundableMicros: START })
    const before = w.stores.wallets.get('user:u1')?.balanceMicros ?? null
    await w.io.inc(`user:u1:${dayKey(NOW)}`, { givenBackMicros: 1_990_000 })
    assert.match((await failing([20_000])).reason, words, `${route}: the one that passes it`)
    let asked = 0
    for (const opts of [{ allOrNothing: true }, { untilShown: true }]) {
      await assert.rejects(runAIAction({ feature: 'workshop', ...opts }, async () => { asked += 1 }), (error) => /Too many of your requests to the agent today came to nothing\. Nothing was charged\. Try again tomorrow\./.test(error.reason || error.message))
    }
    assert.equal(asked, 0, `${route}: nothing is asked of a model`)
    assert.equal(await runAIAction({ feature: 'workshop', userId: 'u2', allOrNothing: true }, async () => 'made'), 'made', 'a stranger')
    at += 24 * 60 * 60_000
    assert.equal(await whole(async () => 'made'), 'made', 'the next day')
    assert.deepEqual([w.stores.wallets.get('user:u1')?.balanceMicros ?? null, w.stores.wallets.get('user:u1')?.heldMicros || 0], [before, 0])
  }
})

test('what one person can lose us in a day stays under $3, however many they start at one moment: the rest wait, and pay nothing', async () => {
  const rich = { wallet: { balanceMicros: 500_000_000, refundableMicros: 500_000_000, firstTopUpAt: NOW - 90 * 86_400_000 } }
  for (const [how, opts, end] of [
    ['whole or nothing', { feature: 'presentation', allOrNothing: true }, () => { throw refusal() }],
    ['a drawing that drew nothing', { feature: 'generation', untilShown: true }, async () => { await drewNothing(); return 'nothing' }],
    ['a drawing known empty only at its end', { feature: 'generation', untilShown: true }, async () => { markEmptyDrawing(); return 'nothing' }],
  ]) {
    const w = await onBalance(rich)
    const refused = []
    // 200 at a time, three times over, and every one of them comes to nothing
    for (let round = 0; round < 3; round += 1) {
      let open
      const all = new Promise((resolve) => { open = resolve })
      const running = Array.from({ length: 200 }, () => runAIAction(opts, async () => { await all; await spend(200_000); return end() }).catch((error) => { if (error.error !== 'no') refused.push(error.reason || error.message) }))
      setTimeout(open, 30)
      await Promise.all(running)
    }
    const lost = day(w).givenBackMicros
    assert.ok(lost <= 3_000_000 && lost >= 2_000_000, `${how}: ${lost}`)
    assert.deepEqual([500_000_000 - w.wallet().balanceMicros, w.wallet().heldMicros || 0, day(w).couldLoseMicros || 0], [0, 0, 0], how)
    assert.ok(refused.some((words) => /^You have many requests to the agent running right now\. Nothing was charged\. Try again when one of them is done\./.test(words)), how)
    assert.ok(refused.every((words) => /Nothing was charged\./.test(words)), how)
  }
})

test('what a request may cost stays held until it is counted what came to nothing: no other one starts in between', async () => {
  for (const [how, opts, fn] of [
    ['whole or nothing', { allOrNothing: true }, async () => { await spend(20_000); throw refusal() }],
    ['a drawing known empty only at its end', { untilShown: true }, async () => { await spend(20_000); markEmptyDrawing() }],
  ]) {
    const w = await onBalance()
    const { inc } = w.io
    const held = []
    w.io.inc = async (key, fields) => { if (key.startsWith('user:') && fields.givenBackMicros) held.push(day(w).couldLoseMicros); return inc.call(w.io, key, fields) }
    await runAIAction({ feature: 'generation', ...opts }, fn).catch(() => {})
    assert.deepEqual([held, day(w).couldLoseMicros, day(w).givenBackMicros], [[200_000], 0, 20_000], how)
  }
})

test('many at once that all make something are all made and charged, and one that is refused, stopped or twice ended leaves nothing held', async () => {
  const w = await onBalance({ wallet: { balanceMicros: 50_000_000, refundableMicros: 50_000_000, firstTopUpAt: NOW - 90 * 86_400_000 } })
  const made = await Promise.all(Array.from({ length: 15 }, () => runAIAction({ feature: 'presentation', allOrNothing: true }, async () => { await spend(20_000); return 'made' })))
  assert.equal(made.filter((one) => one === 'made').length, 15)
  assert.equal(50_000_000 - w.wallet().balanceMicros, [...w.events.values()].reduce((sum, event) => sum + event.chargeMicros, 0))
  assert.equal(day(w).couldLoseMicros, 0)
  // its server stopped, and the clearing of old holds came first: ending late never makes room that is not there
  await runAIAction({ feature: 'presentation', allOrNothing: true }, async () => { w.stores.counters.get(`user:u1:${dayKey(NOW)}`).couldLoseMicros = 0 })
  assert.equal(day(w).couldLoseMicros, 0)
  // no money: refused before anything is held for it
  w.wallet().balanceMicros = 0
  await assert.rejects(whole(async () => 'made'))
  assert.equal(day(w).couldLoseMicros, 0)
  const sweep = readFileSync(new URL('../web/app/server/metering/meteor.js', import.meta.url), 'utf8').split('async function sweepStaleHolds')[1].split('\n}\n')[0]
  assert.match(sweep, /couldLoseMicros: \{ \$ne: 0, \$exists: true \}[\s\S]*\$set: \{[^}]*couldLoseMicros: 0/, 'what a stopped server left is cleared with the other holds')
})

test('one person\'s failures fill a tenth of the day\'s ceiling at most, and so do one address\'s: nobody else loses a retry', async () => {
  const w = await onBalance()
  for (let i = 0; i < 25; i += 1) await failing([190_000]).catch(() => {}).then(() => w.stores.counters.set(`user:u1:${dayKey(NOW)}`, {}))
  assert.ok(day(w).givenBackMicros === undefined)
  assert.ok(slateboxs(w) <= 1_000_000 && slateboxs(w) > 800_000, String(slateboxs(w)))
  assert.equal(await absorbedCapReached(), false)
  assert.equal(w.stores.counters.get(`global:${monthKey(NOW)}`).absorbedMicros, 25 * 190_000, 'the month knows all of it')
  // many at one moment, and an address many people share
  const one = { day: dayKey(NOW), now: NOW, costMicros: 300_000 }
  assert.deepEqual((await Promise.all(Array.from({ length: 9 }, () => lineShare(w.io, { ...one, person: 'p1' })))).reduce((a, b) => a + b, 0), 900_000)
  assert.deepEqual((await Promise.all(Array.from({ length: 9 }, (_, i) => lineShare(w.io, { ...one, person: `q${i}`, address: 'address:x' })))).reduce((a, b) => a + b, 0), 900_000)
  assert.equal(w.stores.counters.get(`user:q8:unmade:${dayKey(NOW)}`).lineMicros, 0, 'what the address did not take is not theirs either')
})

test('a request that ended well and could not be saved comes back, once; one still running never', async () => {
  const w = await onBalance()
  let request
  await whole(async (action) => { request = action; await spend(20_000); assert.equal(await giveBackRequest(action), '') })
  assert.ok(paid(w) >= 20_000)
  assert.equal(await giveBackRequest(request), 'Nothing was charged.')
  assert.equal(paid(w), 0)
  assert.equal(await giveBackRequest(request), '')
  assert.equal(slateboxs(w), 20_000)
})

test('a turn that drew nothing comes back before its words are said, and only once', async () => {
  const w = await onBalance()
  await runAIAction({ feature: 'generation' }, async () => {
    await spend(20_000)
    assert.equal(await drewNothing(), 'Nothing was charged.')
    assert.equal(paid(w), 0)
  })
  assert.equal(paid(w), 0)
  assert.equal(slateboxs(w), 20_000)
})

test('its server stops in the middle: nothing was charged, and the free request comes back; a drawing has its own until something of it is shown', async () => {
  const settings = { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE } }
  const w = await meterWorld({ person: { included: false }, settings })
  let at = NOW, ids = 0
  const holds = createMemoryCollection('leases', new Map())
  w.io.leases = createHoldLeases({ coll: () => holds, newId: () => `l${ids += 1}`, now: () => at })
  const stops = () => new Promise(() => {})
  const begun = (opts, work) => new Promise((resolve) => { runAIAction({ feature: 'workshop', ...opts }, async () => { await spend(20_000); await work?.(); resolve(); await stops() }) })
  await begun({ allOrNothing: true })
  await begun({ allOrNothing: true }, partMade)
  await begun({ feature: 'generation', untilShown: true })
  await begun({ feature: 'generation', untilShown: true }, workShown)
  assert.equal(day(w)[AGENT_FIELD], 4)
  at += QUIET_MS + 1
  await sweepDeadHolds(w.io.leases, (lease) => giveBackAgentHold(w.io, lease, NOW))
  assert.equal(day(w)[AGENT_FIELD], 2, 'the one that had made a part, and the drawing that had begun to show')
  assert.equal(day(w).agentHeldMicros, 0)
  const own = await onBalance()
  await begun({ allOrNothing: true })
  assert.equal(paid(own), 0)
})

test('an infographic made inside a request whose own calls still wait for their charge is not lent the money they need', async () => {
  // who pays, what they have left, and what they were charged in the end with what is still held
  const payers = {
    balance: [100_000, () => onBalance({ wallet: { balanceMicros: 100_000, refundableMicros: 100_000, firstTopUpAt: NOW - 90 * 86_400_000 } }), (w) => [100_000 - w.wallet().balanceMicros, w.wallet().heldMicros || 0]],
    included: [100_000, () => {
      const settings = structuredClone(DEFAULT_METERING)
      settings.free.aiMicrosPerMonth = 100_000
      return meterWorld({ settings })
    }, (w) => [w.spent().monthMicros, w.spent().heldMonth]],
  }
  for (const [who, [most, world, now]] of Object.entries(payers)) {
    const w = await world()
    let lent = 0
    await whole(async () => {
      await spend(30_000)
      let bill
      await runAIAction({ feature: 'infographic', kind: 'ai', estimateMicros: 20_000, ceilingMicros: 500_000, fitsHold: true, whenMade: { keepMs: 60_000 } }, async (action) => {
        bill = action.bill.id
        lent = action.ceilingMicros
        await spend(lent)
      })
      await w.bills.settle(bill, true)
    }, { estimateMicros: 25_000, ceilingMicros: 400_000 })
    const charged = [...w.events.values()].reduce((sum, event) => sum + event.chargeMicros, 0)
    assert.ok(lent > 20_000, `${who}: the infographic has the rest`)
    if (who === 'balance') assert.deepEqual(now(w), [charged, 0], 'both are paid for in full')
    assert.ok(now(w)[0] <= most, `${who}: ${now(w)[0]} of ${most}`)
    assert.equal(now(w)[1], 0, who)
  }
})

// (learning about a person: what the agent proposes, from an export they upload or from a connected tool)
const learning = (facts) => ({
  loadUser: async (id) => ({ _id: id }), surfaceOff: async () => null, modelMissing: async () => false, allowed: async () => {}, lock: async () => async () => {},
  profile: { getSettings: async () => ({ on: true, sources: { [toolSwitchKey({ ref: 'linear', name: 'Linear' })]: true } }), list: async () => ({ facts: [] }), forPrompt: async () => '' },
  run: (userId, fn) => whole(fn, { userId }),
  request: async () => { await spend(20_000); return { toolCall: { name: PROPOSE_TOOL_NAME, arguments: { facts: facts() } } } },
  parse: () => ({ kind: 'linkedin', label: 'LinkedIn', sample: 'Headline: Senior product manager' }),
  sources: async () => [{ ref: 'linear', name: 'Linear' }], lookAround: async () => ({ name: 'Linear', sample: [{ tool: 'list_projects', text: 'Project: Offline mode' }] }),
})

test('an export the agent found nothing in to learn from costs nothing, and says so', async () => {
  const w = await onBalance()
  const upload = await createProfileImport(learning(() => [])).read('u1', { data: new Uint8Array([1, 2, 3]) })
  assert.equal(upload.say, 'Slatebox found nothing in your LinkedIn export to learn from. Nothing was charged.')
  assert.equal(paid(w), 0)
})

test('searches that only served what came to nothing: they alone come back, a late one too, and count on the person\'s day', async () => {
  const search = (ref, ms = 0) => chargeMade({ ref, kind: 'imageSearch', costMicros: 5_000 }, async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }); return ['one'] })
  const charged = (w) => [...w.events.values()].filter(({ route }) => route === 'balance').map(({ ref }) => ref).sort()
  for (const [how, opts, keys] of [['whole or nothing', { allOrNothing: true }, {}], ['charged as it goes', { untilShown: true }, {}], ['their own key', { allOrNothing: true }, { ai: true }]]) {
    const w = await onBalance({ keys })
    const answers = await runAIAction({ feature: 'generation', ...opts }, async () => {
      await search('before')
      let group, late
      await runSearches({ feature: 'image-search', kind: 'imageSearch' }, async (one) => { group = one; await search('mine'); late = search('late', 40) })
      const given = [await giveBackSearches(group), (await late, await giveBackSearches(group))]
      await search('after')
      return given
    })
    assert.deepEqual(answers, [false, true], `${how}: not yet while one still runs`)
    assert.deepEqual(charged(w), ['after', 'before'], how)
    assert.deepEqual([day(w).givenBackMicros, w.wallet().heldMicros || 0, day(w).couldLoseMicros || 0], [10_000, 0, 0], how)
    assert.equal(paid(w), [...w.events.values()].reduce((sum, event) => sum + (event.chargeMicros || 0), 0), how)
  }
  // nobody waits for the late one: it comes back by itself
  const w = await onBalance()
  await whole(async () => {
    let group, late
    await runSearches({ feature: 'image-search', kind: 'imageSearch' }, async (one) => { group = one; late = search('late', 40) })
    await giveBackSearches(group)
    await late
    return 'made'
  })
  assert.deepEqual([charged(w), paid(w), day(w).givenBackMicros], [[], 0, 5_000])
})

test('searches given back in the very moment their request ends and is charged: they alone come back, whenever that is', async () => {
  const search = (ref) => chargeMade({ ref, kind: 'imageSearch', costMicros: 5_000 }, async () => ['one'])
  for (const [how, opts] of [['whole or nothing', { allOrNothing: true }], ['charged as it goes', { untilShown: true }]]) for (let ticks = 0; ticks < 60; ticks += 1) {
    const w = await onBalance()
    let back
    await runAIAction({ feature: 'generation', ...opts }, async () => {
      await search('before')
      let group
      await runSearches({ feature: 'image-search', kind: 'imageSearch' }, async (one) => { group = one; await search('mine'); await search('mine too') })
      await search('after')
      back = (async () => { for (let i = 0; i < ticks; i += 1) await new Promise((resolve) => { setImmediate(resolve) }); await giveBackSearches(group) })()
    })
    await back
    const label = `${how}, ${ticks}`
    assert.deepEqual([...w.events.values()].filter(({ route }) => route === 'balance').map(({ ref }) => ref).sort(), ['after', 'before'], label)
    assert.deepEqual([day(w).givenBackMicros, w.wallet().heldMicros || 0], [10_000, 0], label)
    assert.equal(paid(w), [...w.events.values()].reduce((sum, event) => sum + (event.chargeMicros || 0), 0), label)
  }
})

// any order: searches of several groups and other work beside them, some groups given back while they run, while the request ends or after it
test('random rounds of searches given back and kept: exactly those that were kept are charged', async () => {
  for (let seed = 1; seed <= 150; seed += 1) {
    let state = seed
    const random = (n) => { state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0; return (state >>> 8) % n } // eslint-disable-line no-loop-func
    const wait = async (n) => { for (let i = 0; i < n; i += 1) await new Promise((resolve) => { setImmediate(resolve) }) } // eslint-disable-line no-await-in-loop
    const search = (ref, ticks) => chargeMade({ ref, kind: 'imageSearch', costMicros: 5_000 }, async () => { await wait(ticks); return ['one'] })
    const whole = seed % 2 === 0, label = `round ${seed}, ${whole ? 'whole or nothing' : 'charged as it goes'}`
    const w = await onBalance() // eslint-disable-line no-await-in-loop
    const kept = ['first'], backs = []
    let given = 0
    await runAIAction({ feature: 'generation', ...(whole ? { allOrNothing: true } : { untilShown: true }) }, async () => { // eslint-disable-line no-await-in-loop, no-loop-func
      await search('first', 0)
      await Promise.all(Array.from({ length: 1 + random(3) }, async (_, g) => {
        const count = 1 + random(3), back = random(3) > 0, inside = random(2) === 0, ticks = Array.from({ length: count }, () => random(6)), pause = random(40)
        let group
        await wait(random(5))
        await runSearches({ feature: 'image-search', kind: 'imageSearch' }, async (one) => {
          group = one
          const all = Promise.all(ticks.map((n, i) => search(`${g}-${i}`, n)))
          // (given back while its searches run: the late ones come back by themselves)
          if (back && inside) await giveBackSearches(group)
          await all
        })
        if (!back) { kept.push(...ticks.map((n, i) => `${g}-${i}`)); return }
        given += count
        backs.push(wait(pause).then(() => giveBackSearches(group)))
      }))
    })
    await Promise.all(backs) // eslint-disable-line no-await-in-loop
    assert.deepEqual([...w.events.values()].filter(({ route }) => route === 'balance').map(({ ref }) => ref).sort(), kept.sort(), label)
    assert.deepEqual([day(w).givenBackMicros || 0, w.wallet().heldMicros || 0, day(w).couldLoseMicros || 0], [given * 5_000, 0, 0], label)
    assert.equal(paid(w), [...w.events.values()].reduce((sum, event) => sum + (event.chargeMicros || 0), 0), label)
  }
})

test('a connected tool the agent found nothing in to learn from costs nothing, and says so; what it found is charged', async () => {
  const w = await onBalance()
  let facts = []
  const look = () => createProfileSources(learning(() => facts)).read('u1', { ref: 'linear' })
  assert.equal((await look()).say, 'Slatebox found nothing in Linear to learn from. Nothing was charged.')
  assert.equal(paid(w), 0)
  facts = [{ kind: 'project', text: 'Works on Offline mode' }]
  const found = await look()
  assert.equal(found.proposed.length, 1)
  assert.equal(found.say, undefined)
  assert.ok(paid(w) > 0, 'what it found is charged')
})

test('a reply that stands for nothing made says it cost nothing', async () => {
  await onBalance()
  assert.deepEqual(await whole(async () => { await spend(9_000); markNothingMade(); return { reply: 'Slatebox looks for pictures only when you ask.' } }), { reply: 'Slatebox looks for pictures only when you ask. Nothing was charged.' })
  assert.deepEqual(await whole(async () => { await spend(9_000); return { reply: 'Three notes name a date.' } }), { reply: 'Three notes name a date.' })
})

// ---- every place ----------------------------------------------------------------------------------------------------
// what: whole (allOrNothing), made (whenMade: charged once it is on a slate), held (holdCharges by hand), drawing (given back
// when it drew nothing: drewNothing), result (chargeMade: charged only for what it gave), ours (Slatebox pays, a plan's own
// feature), admin (an administrator's own check of a model).
const PLACES = {
  'enterprise/server/live/meteor.js': ['ours'],
  'enterprise/server/meteor.js': ['whole'],
  'enterprise/server/recipes/meteor.js': ['whole'],
  'enterprise/server/recipes/metering.mjs': ['whole'],
  'web/app/server/agents/meteor.js': ['whole'],
  'web/app/server/ai-control/index.mjs': ['admin'],
  'web/app/server/design/meteor.js': ['held', 'held'],
  'web/app/server/diagram-import/reader-meteor.js': ['whole'],
  'web/app/server/infographics/meteor.js': ['made', 'made'],
  'web/app/server/learn/meteor.js': ['whole'],
  'web/app/server/learn/public-caps-meteor.js': ['ours'],
  'web/app/server/library/meteor.js': ['whole'],
  'web/app/server/methods/canvas-conversation.js': ['whole', 'whole'],
  'web/app/server/methods/design-swap.js': ['held'],
  'web/app/server/methods/images.js': ['result', 'result'],
  'web/app/server/methods/interview.js': ['whole'],
  'web/app/server/methods/openai.js': ['drawing'],
  'web/app/server/methods/presentations.js': ['result', 'whole', 'whole', 'whole', 'whole', 'whole'],
  'web/app/server/methods/profile-import.js': ['whole'],
  'web/app/server/methods/profile-sources.js': ['whole'],
  'web/app/server/methods/stabilityai.js': ['made'],
  'web/app/server/methods/workshops.js': ['whole', 'whole', 'whole', 'whole', 'whole', 'whole', 'whole', 'whole'],
  'web/app/server/personal/meteor.js': ['whole'],
  'web/app/server/projects/meteor.js': ['whole'],
  'web/app/server/roster/meteor.js': ['whole'],
  'web/app/server/shapes/meteor.js': ['whole', 'whole'],
  'web/app/server/sound/meter.mjs': ['after'],
  'web/app/server/start/meteor.js': ['whole', 'whole', 'whole'],
  'web/app/server/walkthroughs/meteor.js': ['whole', 'whole'],
}
const root = new URL('../', import.meta.url)
const files = (dir) => readdirSync(new URL(dir, root), { recursive: true }).map((name) => `${dir}/${name}`).filter((name) => /\.m?js$/.test(name) && !/\.(test|spec)\./.test(name))
const code = (path) => readFileSync(new URL(path, root), 'utf8').split('\n').filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line)).join('\n')
// one call, from its name to the end of its options (the function it runs, or a variable that holds them)
const callsIn = (text) => [...text.matchAll(/\brun(?:AIAction|Searches)\(/g)].map(({ index }) => text.slice(index, index + 420).split(/(?:async )?\((?:\w*)\) =>|, (?:fn|make|turn|kept)\)|\n\n/)[0])
const KINDS = {
  // charged by hand once the piece is on the slate (scripts/sound-server.test.mjs)
  after: (call) => /presentation-music/.test(call),
  whole: (call) => /allOrNothing: true|CANVAS_ASK_METER|\(opts$/.test(call),
  made: (call) => /whenMade/.test(call), held: (call) => /feature: 'design'|SWAP_TAKES \* actionCeilingMicros/.test(call), drawing: (call) => /\(options/.test(call),
  result: (call) => /imageSearch|imageGeneration/.test(call), ours: (call) => /planPaid/.test(call), admin: (call) => /admin\.test/.test(call),
}

test('what makes designs and their drawings tells the meter so: what came to nothing brakes the next (metering/unmade-limit.mjs freeDesignsMicros)', () => {
  assert.match(code('web/app/server/design/meteor.js'), /metered: \(opts, fn\) => runAIAction\(\{[^}]*designs: true/)
  assert.match(code('web/app/server/methods/design-swap.js'), /metered: \(userId, fn\) => runAIAction\(\{[^}]*designs: true/)
})

test('a question for what only the person knows costs nothing, and no sentence about the bill is put behind it', async () => {
  const w = await onBalance(), reply = 'Welche Aufgaben sind es? Schreib sie hier hinein.'
  assert.deepEqual(await whole(async () => { await spend(9_000); markNothingMade({ asks: true }); return { reply, nothingMade: true } }), { reply, nothingMade: true })
  assert.deepEqual([paid(w), slateboxs(w)], [0, 9_000])
})

test('a design in a whole request: the second try is Slatebox\'s own, and one with a page missing costs nothing', async () => {
  const w = await onBalance()
  const design = (short) => whole(() => paidWhenWhole(async () => { await spend(20_000); assert.equal(await secondTry(), true); await spend(30_000); return { short, tell: 'Page 2 is missing.' } }))
  assert.deepEqual(await design(true), { short: true, tell: 'Page 2 is missing.', free: true })
  assert.deepEqual([paid(w), slateboxs(w)], [0, 50_000], 'nothing charged, and counted once as ours')
  assert.deepEqual([day(w).givenBack, day(w).givenBackMicros], [1, 50_000], 'and once on their day')
  const before = slateboxs(w)
  assert.equal((await design(false)).free, undefined)
  const first = [...w.events.values()].reduce((sum, event) => sum + event.chargeMicros, 0)
  assert.ok(first >= 20_000 && first < 30_000, 'the first try, once')
  assert.deepEqual([paid(w), slateboxs(w) - before], [first, 30_000])
  assert.deepEqual([day(w).givenBack, day(w).givenBackMicros], [2, 80_000], 'what the second try took, not what the first did')
  assert.equal(w.wallet().heldMicros || 0, 0)
})

test('a second try is asked for first: past twenty or $1 of theirs in a day, or everybody\'s ceiling, what there is stands, and is paid once', async () => {
  const round = async (w, first, second) => {
    const before = paid(w)
    let may = null
    await whole(() => paidWhenWhole(async () => { await spend(first); may = await secondTry(); assert.equal(await secondTry(), may, 'asked twice, counted once'); if (may) await spend(second); return { tell: 'Here it is.' } }), { estimateMicros: 25_000, ceilingMicros: 400_000 })
    return { may, paid: paid(w) - before }
  }
  const many = await onBalance()
  let tries = 0
  for (let i = 0; i < 40; i++) { const one = await round(many, 5_000, 5_000); if (one.may) tries += 1; assert.ok(one.paid >= 5_000 && one.paid < 10_000, 'one drawing each') }
  assert.deepEqual([tries, slateboxs(many), day(many).givenBack, day(many).givenBackMicros], [20, 100_000, 20, 100_000])
  const dear = await onBalance()
  tries = 0
  for (let i = 0; i < 14; i++) if ((await round(dear, 120_000, 100_000)).may) tries += 1
  assert.ok(tries >= 8 && tries <= 10, String(tries))
  assert.ok(day(dear).givenBackMicros <= 1_000_000)
  // everybody's ceiling of the day
  const full = await onBalance()
  full.stores.counters.set(`global:${dayKey(NOW)}`, { absorbedMicros: DEFAULT_ABSORBED.dailyMicros })
  assert.equal((await round(full, 5_000, 5_000)).may, false)
  // on their own key it goes on as any repair does, and nothing of ours is counted
  await runAIAction({ feature: 'workshop', allOrNothing: true }, async (action) => { action.route = 'byok'; assert.equal(await secondTry(), true) })
  assert.equal(day(full).givenBack ?? 0, 0)
})

test('every place that asks a model on the meter says what happens when it makes nothing', () => {
  const found = {}
  for (const path of [...files('web/app/server'), ...files('enterprise/server')]) {
    if (path === 'web/app/server/metering/context.mjs') continue
    const calls = callsIn(code(path))
    if (calls.length) found[path] = calls
  }
  assert.deepEqual(Object.keys(found).sort(), Object.keys(PLACES).sort())
  for (const [path, kinds] of Object.entries(PLACES)) {
    assert.equal(found[path].length, kinds.length, `${path}: ${found[path].length} places`)
    kinds.forEach((kind, i) => assert.ok(KINDS[kind](found[path][i]), `${path}, place ${i + 1}, is ${kind}: ${found[path][i].slice(0, 200)}`))
  }
})

test('what is charged outside such a request is charged by the minute, for what was there: talking with the agent, and listening to a call', () => {
  const found = [...files('web/app/server'), ...files('enterprise/server')].filter((path) => path !== 'web/app/server/metering/context.mjs' && /\binstalledMeter\(/.test(code(path)))
  assert.deepEqual(found.sort(), ['enterprise/server/live/meteor.js', 'web/app/server/voice/meteor.js']) // scripts/voice-meter.test.mjs, scripts/live-session.integration.test.mjs
})
