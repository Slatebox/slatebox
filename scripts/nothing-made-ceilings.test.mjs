// What infographics that came to nothing may cost Slatebox, and whom that touches: with free previews nobody keeps switched off,
// as every server starts (metering/unmade-limit.mjs). Several people at once, on several servers, for a whole day of trying.
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import test, { afterEach } from 'node:test'
import { meterWorld } from './fixtures/meter-world.mjs'
import { chargeProviderCall, installMeter, raiseAction, runAIAction } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, budgetLevel, dayKey, monthKey } from '../web/app/server/metering/policy.mjs'
import { DEFAULT_AGENT_ALLOWANCE } from '../web/app/server/metering/agent-allowance.mjs'
import { givenBackMost } from '../web/app/server/metering/nothing-made.mjs'
import { givenBackAlert } from '../web/app/server/metering/absorbed.mjs'
import { DEFAULT_NOTHING_MADE, PAYER_MICROS } from '../web/app/server/metering/unmade-limit.mjs'
import { KEEP_MS, createKeptPlans } from '../web/app/server/infographics/kept.mjs'
import { createPreviewPlans } from '../web/app/server/methods/preview-plans.mjs'
import { shownCharged } from '../web/app/server/infographics/budget.mjs'

const START = Date.UTC(2026, 10, 19, 0, 1), LAST = Date.UTC(2026, 10, 19, 23, 50), DAY = dayKey(START), MONTH = monthKey(START)
const ADDRESS = '203.0.113.9', COST = 200_000, RICH = 90_000_000
const off = { ...structuredClone(DEFAULT_METERING), ownKeys: true }
const paying = { ...off, agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, memberPerDay: 0 } }
const { error: told } = console
afterEach(() => { installMeter(null); console.error = told })

/** A day of Cloud's, on two servers: people ask for infographics that cost $0.20, which end as `end` says. */
async function cloud(options) {
  console.error = () => {}
  const at = { now: START }, on = new AsyncLocalStorage()
  const w = await meterWorld({ settings: off, address: ADDRESS, clock: () => at.now, madeCheck: async () => false, billsNow: () => on.getStore()?.bills, ...options })
  const servers = [w.newServer(), w.newServer()]
  let n = 0
  const plansOf = (server) => createKeptPlans({ plans: () => server.coll('plans'), bills: () => server.bills, made: async () => false, newId: () => `p${n++}`, now: () => at.now })
  const row = (key) => w.stores.counters.get(key) || {}
  const it = Object.assign(w, {
    at, row, servers, plans: servers.map(plansOf), onServer: (server, fn) => on.run(servers[server], fn),
    /** 'failed' | a planId, or throws the refusal */
    ask: (userId, { fails = false, server = 0 } = {}) => on.run(servers[server], () => runAIAction({ feature: 'infographic', kind: 'ai', userId, estimateMicros: 280_000, ceilingMicros: 450_000, fitsHold: true, whenMade: { keepMs: KEEP_MS, what: `t${n++}` } }, async (action) => {
      for (const costMicros of [70_000, 130_000]) await chargeProviderCall({ ref: `x${n++}`, provider: 'p', model: 'm', usage: { totalTokens: 2 }, costMicros })
      if (fails) throw new Error('unusable')
      return it.plans[server].put(userId, { title: 'Bread' }, { bill: action.bill?.id })
    })).catch((error) => { if (error.message === 'unusable') return 'failed'; throw error }),
    balance: (id) => w.stores.wallets.get(`user:${id}`),
  })
  return it
}
/** They ask all day, a minute after each answer, and wait as they are told. → how many ran, and the last refusal */
async function allDay(w, people, one) {
  let ran = 0, last = ''
  while (w.at.now < LAST) {
    await Promise.all(people.map((id, i) => one(id, i % 2).then(() => { ran += 1 }, (error) => { last = error.message })))
    w.at.now += 60_000
  }
  return { ran, last }
}

test('a free person whose infographics fail, or are canceled, all day costs us what any free request may: $0.60, and not a cent of it is theirs again', async () => {
  for (const how of ['failed', 'canceled']) {
    const w = await cloud({ person: { included: false } })
    const { ran, last } = await allDay(w, ['m'], async (id, server) => {
      const planId = await w.ask(id, { fails: how === 'failed', server })
      if (how === 'canceled') assert.equal(await w.plans[server].drop(planId, { userId: id, canceled: true }), true)
    })
    assert.ok(ran >= 2 && w.paid() <= DEFAULT_AGENT_ALLOWANCE.personMicrosPerDay, `${how}: ${ran} ran, ${w.paid()}`)
    assert.match(last, /free agent use/, how)
    const day = w.row(`user:m:${DAY}`)
    assert.deepEqual([day.agentMicros, day.agentHeldMicros || 0, day.allowance_agent || 0], [w.paid(), 0, 0], `${how}: the money stays on their day, the request came back`)
    assert.equal(w.row(`global:${DAY}`).agentMicros, w.paid())
  }
})

test('guests made again and again behind one network address stop at its $2, whatever becomes of what they ask for', async () => {
  for (const how of ['failed', 'canceled']) {
    const w = await cloud({ person: { anonymous: true, emailVerified: false, included: false } })
    const cap = DEFAULT_AGENT_ALLOWANCE.guestMicrosPerAddressPerDay
    for (let group = 0; group < 10; group += 1) {
      const guests = Array.from({ length: 6 }, (_, i) => `g${group}-${i}`)
      for (let i = 0; i < 4; i += 1) {
        await Promise.all(guests.map((id, k) => w.ask(id, { fails: how === 'failed', server: k % 2 }).then((planId) => how === 'canceled' && w.plans[k % 2].drop(planId, { userId: id, canceled: true }), () => {})))
        w.at.now += 60_000
      }
    }
    const place = w.row(`address:agent-guest:${ADDRESS}:${DAY}`)
    assert.ok(w.paid() > cap / 2 && w.paid() <= cap, `${how}: ${w.paid()}`)
    assert.deepEqual([place.agentMicros, place.agentHeldMicros || 0, w.row(`global:${DAY}`).agentGuestMicros], [w.paid(), 0, w.paid()], how)
  }
})

test('what people who pay ask for in vain is ours, never in the budget free use shares, and has ceilings of its own', async () => {
  const people = ['a', 'b', 'c', 'd', 'e']
  for (const how of ['failed', 'canceled']) {
    const w = await cloud({ person: { included: false }, settings: paying })
    for (const id of people) w.stores.wallets.set(`user:${id}`, { balanceMicros: RICH, refundableMicros: 0 })
    const { last } = await allDay(w, people, async (id, server) => {
      const planId = await w.ask(id, { fails: how === 'failed', server })
      if (how === 'canceled') await w.plans[server].drop(planId, { userId: id, canceled: true })
    })
    for (const id of people) {
      assert.deepEqual([w.balance(id).balanceMicros, w.balance(id).heldMicros || 0], [RICH, 0], `${how}: nobody is ever charged for it`)
      assert.ok((w.row(`user:${id}:unmade:${DAY}`).oursMicros || 0) <= PAYER_MICROS, `${how}: ${id}`)
    }
    const [day, month] = [w.row(`global:${DAY}`), w.row(`global:${MONTH}`)]
    // (the last one needs its usual cost free to start, so it ends a little under, never over)
    assert.ok(w.paid() <= givenBackMost() && w.paid() > givenBackMost() - 2 * COST, `${how}: ${w.paid()}`)
    assert.deepEqual([day.freeMicros || 0, month.freeMicros || 0], [0, 0], how)
    assert.deepEqual([day.absorbedMicros, day.unmadeMicros, day.unchargedMicros, month.absorbedMicros, month['absorbedByRoute.balance'] ?? month.absorbedByRoute?.balance], Array(5).fill(w.paid()), how)
    assert.equal(budgetLevel({ monthFreeMicros: month.freeMicros || 0, todayFreeMicros: day.freeMicros || 0, budget: DEFAULT_METERING.budget }).level, 0, `${how}: free use goes on for everybody`)
    assert.match(last, /^Infographics can't be made right now\. Nothing was charged\. Try again tomorrow\.$/)
  }
  // one person alone stops at their own
  const w = await cloud({ person: { included: false }, settings: paying })
  w.stores.wallets.set('user:a', { balanceMicros: RICH, refundableMicros: 0 })
  const { last } = await allDay(w, ['a'], (id) => w.ask(id, { fails: true }))
  assert.ok(w.paid() > PAYER_MICROS - 2 * COST && w.paid() <= PAYER_MICROS, String(w.paid()))
  assert.match(last, /^Too many of your infographics today were canceled or could not be made\. Nothing was charged\. Try again tomorrow\.$/)
  // and the next day they go on
  w.at.now += 24 * 60 * 60_000
  assert.equal(await w.ask('a', { fails: true }), 'failed')
})

test('past the $5 somebody who pays and had nothing back today still starts; whoever pays nothing waits, and so does one of those who used it up', async () => {
  const used = ['a', 'b', 'c']
  // on a balance, on Slatebox Pro, in a Business team
  for (const [name, payer] of [['balance', { person: { included: false }, settings: paying }], ['Pro', { person: { pro: true } }], ['Business', { person: { pro: true, pool: { id: 't1', members: 3 } } }]]) {
    const w = await cloud(payer)
    for (const id of [...used, 'd']) w.stores.wallets.set(`user:${id}`, { balanceMicros: name === 'balance' ? RICH : 0, refundableMicros: 0 })
    w.stores.counters.set(`global:${DAY}`, { unmadeMicros: givenBackMost(), absorbedMicros: givenBackMost() })
    for (const id of used) w.stores.counters.set(`user:${id}:unmade:${DAY}`, { oursMicros: COST })
    for (const id of used) await assert.rejects(w.ask(id), /^Error: Infographics can't be made right now\. Nothing was charged\. Try again tomorrow\.$/, `${name}: ${id}`)
    // the fourth did nothing: theirs is made, and paid for, as ever
    const planId = await w.ask('d')
    assert.match(planId, /^p\d+$/, name)
    assert.equal((await w.plans[1].shown(planId)).route, name === 'balance' ? 'balance' : 'free', name)
    if (name === 'balance') assert.ok(w.balance('d').balanceMicros < RICH)
    // and one of theirs that fails is not charged either; from then on they wait like the others
    const before = JSON.stringify(w.stores.wallets.get('user:d'))
    assert.equal(await w.ask('d', { fails: true }), 'failed')
    assert.equal(JSON.stringify(w.stores.wallets.get('user:d')), before, name)
    assert.equal(w.row(`user:d:unmade:${DAY}`).oursMicros, COST, name)
    await assert.rejects(w.ask('d'), /Infographics can't be made right now/, name)
  }
  // somebody on included use nobody paid for (a server before its switch to Slatebox Pro) waits, with nothing of ours back
  const w = await cloud({ person: {} })
  w.stores.counters.set(`global:${DAY}`, { unmadeMicros: givenBackMost() })
  await assert.rejects(w.ask('m'), /Infographics can't be made right now\. Nothing was charged\. Try again tomorrow\./)
  // the free agent allowance has a budget of its own, which the $5 is no part of: a guest there goes on
  const free = await cloud({ person: { anonymous: true, emailVerified: false, included: false } })
  free.stores.counters.set(`global:${DAY}`, { unmadeMicros: givenBackMost() })
  assert.match(await free.ask('g'), /^p\d+$/)
})

test('three who pay use up the $5 by canceling, one after the other: a fourth who pays is not stopped, and costs us $2 at most', async () => {
  const w = await cloud({ person: { included: false }, settings: paying })
  for (const id of ['a', 'b', 'c', 'd']) w.stores.wallets.set(`user:${id}`, { balanceMicros: RICH, refundableMicros: 0 })
  const cancel = async (id, server) => assert.equal(await w.plans[server].drop(await w.ask(id, { server }), { userId: id, canceled: true }), true)
  const { last } = await allDay(w, ['a', 'b', 'c'], cancel)
  assert.match(last, /right now|Too many of your/)
  assert.ok(w.row(`global:${DAY}`).unmadeMicros > givenBackMost() - 2 * COST && w.row(`global:${DAY}`).unmadeMicros <= givenBackMost())
  const ours = w.paid()
  assert.match(await w.ask('d'), /^p\d+$/)
  await assert.rejects(w.ask('a'), /Try again tomorrow/)
  // nor does it take anything from people's other requests that made nothing: they are given back as on any day
  const before = w.balance('d').balanceMicros
  await assert.rejects(runAIAction({ feature: 'workshop', kind: 'ai', userId: 'd', estimateMicros: 25_000, ceilingMicros: 150_000, allOrNothing: true }, async () => {
    await chargeProviderCall({ ref: 'other', provider: 'p', model: 'm', usage: { totalTokens: 2 }, costMicros: 90_000 })
    throw new Error('nothing')
  }))
  assert.deepEqual([w.balance('d').balanceMicros, w.row(`global:${DAY}`).givenBackMicros], [before, 90_000])
  // many at once from somebody with nothing back yet: their own $2 holds
  w.stores.wallets.set('user:e', { balanceMicros: RICH, refundableMicros: 0 })
  await Promise.all(Array.from({ length: 30 }, (_, i) => w.ask('e', { fails: true, server: i % 2 }).catch(() => {})))
  assert.ok(w.row(`user:e:unmade:${DAY}`).oursMicros <= PAYER_MICROS)
  assert.equal(w.balance('e').balanceMicros, RICH)
  assert.ok(w.paid() - ours <= PAYER_MICROS + COST + 90_000)
})

test('the ceilings are taken before the work starts, in one step: however many begin at one moment, and however dear they get, none is passed', async () => {
  const held = (w, id) => [w.row(`user:${id}:unmade:${DAY}`).unmadeHeldMicros || 0, w.row(`global:${DAY}`).unmadeHeldMicros || 0]
  // each spends all it may, asks for more in the middle as a real run does, and comes to nothing
  const dear = (w, id, server) => w.onServer(server, () => runAIAction({ feature: 'infographic', kind: 'ai', userId: id, estimateMicros: 280_000, ceilingMicros: 450_000, mostMicros: 1_200_000, fitsHold: true, whenMade: { keepMs: KEEP_MS, what: `d${Math.random()}` } }, async (action) => {
    const turn = () => new Promise((resolve) => setImmediate(resolve))
    await turn()
    const { micros } = await raiseAction(action, { wantMicros: 300_000, leastMicros: 50_000 })
    await turn()
    const spend = action.ceilingMicros
    for (const costMicros of [spend / 2, spend / 2]) await chargeProviderCall({ ref: `dear${Math.random()}`, provider: 'p', model: 'm', usage: { totalTokens: 2 }, costMicros: Math.floor(costMicros) })
    throw Object.assign(new Error('unusable'), { micros })
  })).then(() => 'made', (error) => error)
  for (const [payer, least] of [[{ person: { included: false }, settings: paying }, 3], [{ person: { pro: true } }, 1]]) {
    const w = await cloud(payer)
    w.stores.wallets.set('user:a', { balanceMicros: RICH, refundableMicros: 0 })
    const outs = await Promise.all(Array.from({ length: 40 }, (_, i) => dear(w, 'a', i % 2)))
    const ran = outs.filter((out) => out.message === 'unusable')
    assert.ok(ran.length >= least && ran.length < 8, String(ran.length))
    assert.ok(outs.every((out) => out.message === 'unusable' || (payer.person.pro && /^You have used today's Pro credits/.test(out.message)) || /^You have several infographics that are being made or wait to be kept\. Nothing was charged\. Try again when one of them is done\.$/.test(out.message)), outs.find((out) => out.message !== 'unusable')?.message)
    const ours = w.row(`user:a:unmade:${DAY}`).oursMicros
    assert.ok(ours > least * COST && ours <= PAYER_MICROS, String(ours))
    assert.deepEqual(held(w, 'a'), [0, 0], 'nothing stays taken when they are over')
  }
  // two at one moment with $0.80 of the $2 left: both run, the second with what the first left it, and it spends no more than that
  const near = await cloud({ person: { included: false }, settings: paying })
  near.stores.wallets.set('user:a', { balanceMicros: RICH, refundableMicros: 0 })
  near.stores.counters.set(`user:a:unmade:${DAY}`, { oursMicros: PAYER_MICROS - 800_000 })
  assert.deepEqual((await Promise.all([dear(near, 'a', 0), dear(near, 'a', 1)])).map((out) => out.message), ['unusable', 'unusable'])
  assert.ok(near.row(`user:a:unmade:${DAY}`).oursMicros <= PAYER_MICROS, String(near.row(`user:a:unmade:${DAY}`).oursMicros))
  // fifty people who had something back today already, two each at one moment, with $2 of the $5 left
  const w = await cloud({ person: { included: false }, settings: paying })
  const people = Array.from({ length: 50 }, (_, i) => `p${i}`)
  w.stores.counters.set(`global:${DAY}`, { unmadeMicros: givenBackMost() - 2_000_000 })
  for (const id of people) {
    w.stores.wallets.set(`user:${id}`, { balanceMicros: RICH, refundableMicros: 0 })
    w.stores.counters.set(`user:${id}:unmade:${DAY}`, { oursMicros: 1 })
  }
  const outs = await Promise.all([...people, ...people].map((id, i) => dear(w, id, i % 2)))
  assert.ok(outs.some((out) => out.message === 'unusable'))
  assert.ok(outs.some((out) => /^Many infographics are being made right now\. Nothing was charged\. Try again in a few minutes\.$/.test(out.message)), 'those who only wait for a place are not sent away for the day')
  assert.ok(w.row(`global:${DAY}`).unmadeMicros <= givenBackMost(), String(w.row(`global:${DAY}`).unmadeMicros))
  assert.deepEqual(held(w, 'p0'), [0, 0])
  // what waits to be kept has taken what it cost, no more, and a server that stopped in the middle gives all of it back
  const one = await cloud({ person: { included: false }, settings: paying })
  one.stores.wallets.set('user:a', { balanceMicros: RICH, refundableMicros: 0 })
  const planId = await one.ask('a')
  assert.ok(held(one, 'a').every((micros) => micros >= COST && micros <= COST * 1.1), held(one, 'a').join())
  assert.ok(await one.plans[1].shown(planId))
  assert.deepEqual(held(one, 'a'), [0, 0], 'charged: it is theirs, and nothing of ours')
  assert.equal(one.row(`user:a:unmade:${DAY}`).oursMicros || 0, 0)
  one.onServer(0, () => runAIAction({ feature: 'infographic', kind: 'ai', userId: 'a', estimateMicros: 280_000, ceilingMicros: 450_000, fitsHold: true, whenMade: { keepMs: KEEP_MS, what: 'stops' } }, async () => {
    await chargeProviderCall({ ref: 'stops', provider: 'p', model: 'm', usage: { totalTokens: 2 }, costMicros: 70_000 })
    await new Promise(() => {})
  }))
  while (!one.row(`user:a:unmade:${DAY}`).unmadeHeldMicros || ![...one.holds.values()].some((bill) => bill.costMicros)) await new Promise((resolve) => setImmediate(resolve))
  one.at.now += 60 * 60_000
  await one.servers[1].bills.sweep()
  assert.deepEqual([...held(one, 'a'), one.row(`user:a:unmade:${DAY}`).oursMicros, one.balance('a').balanceMicros - RICH + Math.ceil(COST * 1.05)], [0, 0, 70_000, 0])
})

test('free previews are off as every server starts: one that was shown is charged, kept or not, and says so in its own words', async () => {
  for (const [route, payer] of [['balance', { person: { included: false }, settings: paying }], ['allowance', { person: { included: false } }]]) {
    const w = await cloud(payer)
    w.stores.wallets.set('user:u1', { balanceMicros: RICH, refundableMicros: 0 })
    const charge = () => (route === 'balance' ? RICH - w.balance('u1').balanceMicros : w.row(`user:u1:${DAY}`).allowance_agent || 0)
    const planId = await w.ask('u1')
    const seen = await w.plans[0].shown(planId)
    assert.equal(seen.route, route)
    assert.match(shownCharged(seen), /, whether you keep it or not\.$/)
    const paid = charge()
    assert.ok(paid > 0, route)
    // Discard gives nothing back, and a second look costs nothing more
    assert.equal(await w.plans[1].drop(planId, { userId: 'u1' }), false)
    assert.deepEqual([await w.plans[1].shown(planId), charge(), w.holds.size, w.row(`user:u1:unmade:${DAY}`).discarded || 0], [null, paid, 0, 0])
    // never shown: free, and a page can't have it any more
    const other = await w.ask('u1')
    assert.equal(await w.plans[1].drop(other, { userId: 'u1', canceled: true }), true)
    assert.deepEqual([await w.plans[0].shown(other), charge()], [{ gone: true }, paid], route)
  }
  assert.match(shownCharged({ route: 'balance', free: true }), /whether you keep it or not: today's free previews that were not kept are used up\.$/)
})

test('free previews stay off until everybody\'s together have a ceiling, and we are told when they get near it', async () => {
  const w = await cloud({ person: { included: false }, settings: { ...paying, nothingMade: { ...DEFAULT_NOTHING_MADE, freePreviews: true } } })
  const people = Array.from({ length: 10 }, (_, i) => `q${i}`)
  for (const id of people) w.stores.wallets.set(`user:${id}`, { balanceMicros: RICH, refundableMicros: 0 })
  let free = 0
  for (let i = 0; i < DEFAULT_NOTHING_MADE.perPayer; i += 1) {
    for (const id of people) {
      const planId = await w.ask(id).catch(() => null)
      if (planId && !(await w.plans[0].shown(planId))?.route && await w.plans[1].drop(planId, { userId: id })) free += COST
    }
    w.at.now += 60_000
  }
  assert.ok(free > 0, 'the switch does something')
  const day = w.row(`global:${DAY}`), sent = []
  await givenBackAlert({ ...day, day: DAY, once: async () => true, send: async (text) => sent.push(text) })
  assert.ok(!DEFAULT_NOTHING_MADE.freePreviews || (free <= givenBackMost() && sent.length > 0), `free previews are on: ten people cost us ${free} micros in a day of ${givenBackMost()}, and ${sent.length} alerts were sent`)
})

test('a page that is closed before its preview was sent is charged nothing; asked for all day that way, it ends as canceled ones do', async () => {
  const w = await cloud({ person: { included: false }, settings: paying })
  w.stores.wallets.set('user:u1', { balanceMicros: RICH, refundableMicros: 0 })
  const laters = []
  const pages = createPreviewPlans({ giveBack: async (userId, ids, options) => { for (const id of ids) await w.plans[0].drop(id, { userId, ...options }) }, now: () => w.at.now, later: (fn) => laters.push(fn) })
  await allDay(w, ['u1'], async (id) => {
    const planId = await w.ask(id)
    let close
    const page = { onClose: (fn) => { close = fn } }
    pages.watch(page)
    await pages.hold(page, { uid: id, planIds: [planId] })
    close()
    w.at.now += 61_000
    for (const fn of laters.splice(0)) fn()
    for (let i = 0; i < 40; i += 1) await new Promise((resolve) => { setImmediate(resolve) })
  })
  assert.equal(w.balance('u1').balanceMicros, RICH)
  assert.ok(w.paid() <= PAYER_MICROS, String(w.paid()))
})

test('two infographics of one message, one of them canceled on another page at that very moment: both are shown and charged, or neither', async () => {
  const seen = { both: 0, neither: 0 }
  for (let i = 0; i < 90; i += 1) {
    const w = await cloud({ person: { included: false }, settings: paying })
    w.stores.wallets.set('user:u1', { balanceMicros: RICH, refundableMicros: 0 })
    const ids = [await w.ask('u1'), await w.ask('u1')]
    const wait = async (ticks) => { for (let k = 0; k < ticks; k += 1) await new Promise((resolve) => { setImmediate(resolve) }) }
    const [shown] = await Promise.all([wait(i % 9).then(() => w.plans[0].shownAll(ids)), wait(Math.floor(i / 9)).then(() => w.plans[1].drop(ids[1], { userId: 'u1', canceled: true }))])
    if (shown) {
      assert.deepEqual(shown.map((one) => one?.route), ['balance', 'balance'], String(i))
      const paid = RICH - w.balance('u1').balanceMicros
      assert.ok(paid > COST, `${i}: ${paid}`)
      seen.both += 1
      continue
    }
    // (its page gives the other one back)
    assert.equal(await w.plans[0].drop(ids[0], { userId: 'u1', canceled: true }), true, String(i))
    assert.deepEqual([w.balance('u1').balanceMicros, w.balance('u1').heldMicros || 0, w.holds.size, w.row(`user:u1:unmade:${DAY}`).discarded || 0], [RICH, 0, 0, 0], String(i))
    seen.neither += 1
  }
  assert.ok(seen.both > 5 && seen.neither > 5, JSON.stringify(seen))
  // the bill of one settled before, its plan's document still there: the person saw nothing, so their failures in a row go on counting
  const w = await cloud({ person: { included: false }, settings: paying })
  w.stores.wallets.set('user:u1', { balanceMicros: RICH, refundableMicros: 0 })
  await w.ask('u1', { fails: true })
  const [first, second] = [await w.ask('u1'), await w.ask('u1')]
  await w.servers[1].bills.giveUp(await w.plans[1].billOf(second), { canceled: true })
  const failures = () => w.row(`user:u1:unmade:${DAY}`).failedInARow
  assert.deepEqual([failures(), await w.plans[0].shownAll([first, second]), failures()], [1, null, 1])
})

test('Discard at the very moment a preview is shown: shown first it is charged, discarded first nobody has it; never both, never neither', async () => {
  const seen = { charged: 0, gone: 0 }
  for (let i = 0; i < 60; i += 1) {
    const w = await cloud({ person: { included: false }, settings: paying })
    w.stores.wallets.set('user:u1', { balanceMicros: RICH, refundableMicros: 0 })
    const planId = await w.ask('u1')
    const wait = async (ticks) => { for (let k = 0; k < ticks; k += 1) await new Promise((resolve) => { setImmediate(resolve) }) }
    const [shown, dropped] = await Promise.all([wait(i % 6).then(() => w.plans[0].shown(planId)), wait(Math.floor(i / 6)).then(() => w.plans[1].drop(planId, { userId: 'u1', canceled: true }))])
    w.at.now += 40 * 60_000
    for (const server of w.servers) await server.bills.sweep()
    const charged = RICH - w.balance('u1').balanceMicros
    assert.equal(charged > 0, shown?.gone !== true, `${i}: ${JSON.stringify(shown)}, dropped ${dropped}`)
    assert.equal(dropped, shown?.gone === true, `${i}`)
    seen[shown?.gone ? 'gone' : 'charged'] += 1
  }
  assert.ok(seen.charged > 5 && seen.gone > 5, JSON.stringify(seen))
})

test('a refund asked for as an infographic is settled makes nothing free: it is charged a moment later, here or by the call tick', async () => {
  for (const ends of ['at once', 'later']) {
    const w = await cloud({ person: { included: false }, settings: paying })
    w.stores.wallets.set('user:u1', { balanceMicros: RICH, refundableMicros: 0 })
    const planId = await w.ask('u1')
    const lock = (refunding) => w.stores.wallets.set('user:u1', { ...w.balance('u1'), refunding })
    lock('r1')
    if (ends === 'at once') setTimeout(() => lock(null), 40)
    await w.plans[0].shown(planId)
    if (ends === 'later') { assert.equal(w.balance('u1').balanceMicros, RICH); lock(null) }
    w.at.now += 5 * 60_000
    await w.servers[1].bills.sweep()
    assert.ok(w.balance('u1').balanceMicros < RICH, ends)
    assert.deepEqual([w.balance('u1').heldMicros || 0, w.holds.size], [0, 0], ends)
  }
})
