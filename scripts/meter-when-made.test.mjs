// The bill of a request whose person is charged only when something was made (metering/when-made.mjs): settled exactly once
// when a server stops, a database answer is lost or two servers do it, at every step there is, and in any order. The
// endings of a real infographic request, in the person's words: infographic-nothing-made.test.mjs.
import assert from 'node:assert/strict'
import { AsyncLocalStorage } from 'node:async_hooks'
import test, { after, afterEach } from 'node:test'
import { meterWorld, NOW } from './fixtures/meter-world.mjs'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { chargeProviderCall, currentAIAction, installMeter, raiseAction, runAIAction, triesOf } from '../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey, monthKey, resolveMetering } from '../web/app/server/metering/policy.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE } from '../web/app/server/metering/agent-allowance.mjs'
import { DEFAULT_NOTHING_MADE, resolveNothingMade } from '../web/app/server/metering/unmade-limit.mjs'
import { billTerms, createBills } from '../web/app/server/metering/when-made.mjs'
import { WAITING_WORDS } from '../web/app/server/metering/waiting-plans.mjs'
import { createKeptPlans, KEEP_MS, landAndSettle, onSlate } from '../web/app/server/infographics/kept.mjs'

const ADDRESS = '203.0.113.9'
const DAY = dayKey(NOW), MONTH = monthKey(NOW)
const MINUTE = 60_000
const MARGIN = (micros) => Math.ceil(micros * (100 + DEFAULT_METERING.marginPercent) / 100)
const MONEY = { balanceMicros: 900_000, refundableMicros: 400_000 }
const PAYERS = {
  guest: { person: { anonymous: true, emailVerified: false, included: false } },
  'unconfirmed member': { person: { emailVerified: false, included: false } },
  'confirmed member': { person: { included: false } },
  Pro: { person: { pro: true, included: true } },
  'Business pool': { person: { pro: true, included: true, pool: { id: 't1', members: 3 } } },
  'own balance': { person: { included: false }, wallet: MONEY, freeUsed: true },
  'team wallet': { person: { included: false }, team: MONEY, freeUsed: true },
}
const settingsFor = (extra = {}) => ({
  ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now', perPersonMicrosPerDay: 3_000_000, aiMicrosPerMonth: 5_000_000 },
  agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE }, ...extra,
  // no wait after many failures: that is infographic-nothing-made.test.mjs's
  nothingMade: { freePreviews: true, ...(extra.nothingMade || { perPerson: 500, perAddress: 500, perPayer: 500, failuresInARow: 1000, pauseMinutes: 10 }) },
})
const quiet = async (fn) => { const { error, warn } = console; console.error = () => {}; console.warn = () => {}; try { return await fn() } finally { console.error = error; console.warn = warn } }
const lost = () => new Error('connection closed')
const never = () => new Promise(() => {})
afterEach(() => installMeter(null))

/** The world, with requests on servers of their own that can stop. */
async function world(payer, { settings, clock } = {}) {
  const at = { now: NOW }
  const servers = new AsyncLocalStorage()
  const slate = new Set() // the marks of the infographics on it
  const w = await meterWorld({
    ...payer, settings: settingsFor({ ...payer.settings, ...settings }), address: ADDRESS, clock: clock || (() => at.now),
    madeCheck: async ({ mark }) => slate.has(mark), billsNow: () => servers.getStore()?.bills,
  })
  let refs = 0, marks = 0
  /** fault(step, name, method): what happens at this server's step: 'stop' (it stops there), 'stop-after' (once it is written), 'refused' or 'lost' (an error, before or after). */
  const server = (fault = () => null) => {
    const it = { steps: 0, stopped: false }
    it.end = new Promise((resolve) => { it.stop = () => { it.stopped = true; resolve() } })
    const step = async (name, method, args) => {
      if (it.stopped) return never()
      const what = await fault(++it.steps, name, method, args)
      if (what === 'stop') { it.stop(); return never() }
      if (what === 'refused') throw lost()
      if (what === 'lost') return { after: lost() }
      if (what === 'stop-after') { it.stop(); return { stop: true } }
      return null
    }
    const { bills, coll } = w.newServer(step)
    const plans = createKeptPlans({ plans: () => coll('plans'), bills: () => bills, made: async ({ mark }) => slate.has(mark), newId: () => `p${refs++}`, now: () => at.now })
    return Object.assign(it, { bills, plans, write: async (mark) => { const wrong = await step('slates', 'updateOne'); slate.add(mark); if (wrong?.after) throw wrong.after; if (wrong?.stop) return never() } })
  }
  const pay = (costMicros) => chargeProviderCall({ ref: `r${refs++}`, provider: 'p', model: 'm', usage: { totalTokens: 2 }, costMicros })
  /** One infographic on a server: its calls, then `then`: 'land' | 'throw' | 'keep' (planned, never used, never shown) | 'shown' (its preview was shown, and nobody kept it) | 'refused' (the slate will not have it) */
  const request = (srv, { costs = [20_000, 30_000], then = 'land', estimateMicros = 100_000, pause = async () => {} } = {}) => servers.run(srv, async () => {
    const mark = `made-${marks++}`
    const planId = await runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', estimateMicros, whenMade: { keepMs: KEEP_MS } }, async (action) => {
      for (const cost of costs) { await pause(); await pay(cost) }
      if (then === 'throw') throw new Error('cut off')
      return srv.plans.put('u1', { title: mark }, { bill: action.bill.id })
    })
    if (then === 'keep') return { mark }
    if (then === 'shown') return { mark, charged: await srv.plans.shown(planId) }
    await landAndSettle(await srv.plans.landing({ userId: 'u1', planId, shareId: 'board', mark }), async () => { if (then === 'refused') throw new Error('409'); await srv.write(mark) }, () => new Error('gone'))
    return { mark }
  })
  /** Later, the call ticks of two servers. */
  const later = async (minutes = 36) => {
    at.now += minutes * MINUTE
    await quiet(async () => { const [a, b] = [server(), server()]; await Promise.all([a.bills.sweep(), b.bills.sweep()]); await a.bills.sweep() })
  }
  return Object.assign(w, { who: Object.keys(PAYERS).find((name) => PAYERS[name] === payer), at, slate, server, request, later, pay, servers })
}

const row = (w, key) => w.stores.counters.get(key) || {}
/** What made nothing, as its events say: Slatebox's own. */
const oursIn = (w) => [...w.events.values()].filter((event) => event.route === 'absorbed').reduce((n, event) => n + event.costMicros, 0)
/**
 * What everybody was charged, and what is held. On the free agent allowance what made nothing stays under the caps it was
 * asked under: the person's day, and a guest's network address, hold it on top (a row that let it go is under zero here).
 */
function charged(w) {
  const stays = FREE.includes(w.who) ? oursIn(w) : 0
  const day = row(w, `user:u1:${DAY}`)
  const places = [row(w, `address:agent:${ADDRESS}:${DAY}`), row(w, `address:agent-guest:${ADDRESS}:${DAY}`)]
  const wallets = [...w.stores.wallets.values()].filter((wallet) => wallet.balanceMicros !== undefined)
  const rows = [...w.stores.counters.values(), ...w.stores.wallets.values()]
  return {
    micros: (day.agentMicros || 0) + (day.freeMicros || 0) - stays, uses: (day[AGENT_FIELD] || 0) + (day.aiActions || 0) - w.freeBefore,
    month: (row(w, `user:u1:${MONTH}`).aiMicros || 0) + (row(w, `org:t1:${MONTH}`).aiMicros || 0),
    network: places.reduce((n, place) => n + (place.agentMicros || 0), w.who === 'confirmed member' ? 0 : -stays), networkUses: places.reduce((n, place) => n + (place[AGENT_FIELD] || 0), 0),
    wallets: wallets.reduce((n, wallet) => n + MONEY.balanceMicros - wallet.balanceMicros, 0), refundable: wallets.reduce((n, wallet) => n + MONEY.refundableMicros - wallet.refundableMicros, 0),
    ledger: [...w.ledger.values()].reduce((n, line) => n - line.amountMicros, 0), lines: w.ledger.size,
    held: rows.flatMap((doc) => Object.entries(doc)).filter(([key]) => /held.*micros/i.test(key)).reduce((n, [, micros]) => n + Math.abs(micros), 0),
    open: w.holds.size + rows.reduce((n, doc) => n + (doc.bills?.length || 0) + (doc.unwritten?.length || 0), 0),
  }
}
const FREE = ['guest', 'unconfirmed member', 'confirmed member']
/** What the person is charged for the requests whose costs are given (one number each). */
const owed = (who, costs) => {
  const micros = costs.reduce((n, cost) => n + cost, 0)
  const onBalance = ['own balance', 'team wallet'].includes(who)
  const charge = onBalance ? costs.reduce((n, cost) => n + MARGIN(cost), 0) : 0
  return {
    micros: onBalance ? 0 : micros, uses: onBalance ? 0 : costs.length, month: ['Pro', 'Business pool'].includes(who) ? micros : 0,
    network: ['guest', 'unconfirmed member'].includes(who) ? micros : 0, networkUses: FREE.includes(who) ? costs.length : 0,
    wallets: charge, refundable: charge, ledger: charge, lines: onBalance ? costs.length : 0, held: 0, open: 0,
  }
}
const paidIn = (w) => [...w.events.values()].reduce((n, event) => n + event.costMicros, 0)
/** Cloud's day and month against what the provider was paid; what is left out of them is on people's balances, as it was. */
function cloud(w, label) {
  const events = [...w.events.values()]
  const sum = (list) => list.reduce((n, event) => n + event.costMicros, 0)
  const ours = oursIn(w)
  const free = FREE.includes(w.who)
  for (const key of [`global:${DAY}`, `global:${MONTH}`]) {
    const doc = row(w, key)
    // what a paying person's made nothing of never touches the budget free use shares
    assert.equal((doc.freeMicros || 0) + (doc.proMicros || 0) + sum(events.filter((event) => event.route === 'balance')), paidIn(w) - (free ? 0 : ours), `${label}: ${key}`)
    assert.equal(doc.unchargedMicros || 0, ours, `${label}: ours on ${key}`)
  }
  assert.equal(row(w, `global:${MONTH}`).absorbedMicros || 0, free ? 0 : ours, `${label}: absorbed, as a failed attempt is`)
  const given = row(w, `global:${DAY}`).unmadeMicros || 0
  // (a call answered after its bill was settled is on the day only)
  assert.ok(free ? given === 0 : given >= (row(w, `user:u1:unmade:${DAY}`).oursMicros || 0), `${label}: the day's ceiling holds what the person's count does`)
  assert.ok(given <= ours, `${label}: ${given} of ${ours}`)
  // a free request also counts on the day's free agent spend, and a guest's on the guests' part of it
  const day = row(w, `global:${DAY}`)
  assert.equal(day.agentMicros || 0, FREE.includes(w.who) ? paidIn(w) : 0, `${label}: the day's free agent spend`)
  assert.equal(day.agentGuestMicros || 0, ['guest', 'unconfirmed member'].includes(w.who) ? paidIn(w) : 0, `${label}: the guests' part of it`)
  return ours
}

// ---------- every step there is ----------
const COST = 50_000
const ENDS = { land: true, throw: false, keep: false, shown: false, refused: false }
for (const [who, payer] of Object.entries(PAYERS)) {
  test(`${who}: a database answer lost, or a write refused once, at any step changes nothing about who is charged`, async () => {
    for (const [then, made] of Object.entries(ENDS)) {
      const clean = await world(payer)
      const first = clean.server()
      await quiet(() => clean.request(first, { then }).catch(() => {}))
      const steps = first.steps
      assert.ok(steps > 15, 'the bill is written on every row')
      for (let n = 1; n <= steps; n++) for (const what of ['lost', 'refused']) {
        const label = `${who}, ${then}: step ${n} ${what}`
        const w = await world(payer)
        let on = ''
        const srv = w.server((step, name, method) => { if (step === n) { on = `${name}.${method}`; return what } return null })
        const out = await quiet(() => w.request(srv, { then }).then(() => 'done', () => 'refused'))
        await w.later()
        // the slate's and the plans' own answers are not tried again: the slate says what was made
        const there = w.slate.size > 0
        if (!/^(slates|plans)/.test(on)) assert.equal(there, made, `${label} ${on}`)
        if (made && out === 'done') assert.ok(there)
        const calls = paidIn(w)
        assert.deepEqual(charged(w), owed(who, there ? [calls] : []), `${label} ${on}`)
        assert.equal(cloud(w, label), there ? 0 : calls, label)
      }
    }
  })

  test(`${who}: a server that stops at any step, and one that stops while settling what it left`, async () => {
    for (const then of Object.keys(ENDS)) {
      const clean = await world(payer)
      const first = clean.server()
      await quiet(() => clean.request(first, { then }).catch(() => {}))
      for (let n = 1; n <= first.steps; n++) for (const what of ['stop', 'stop-after']) {
        const label = `${who}, ${then}: ${what} at step ${n}`
        const w = await world(payer)
        const srv = w.server((step) => (step === n ? what : null))
        w.request(srv, { then }).catch(() => {})
        await settled()
        // another server settles it, and stops half way too, at a step that moves along
        w.at.now += 36 * MINUTE
        const second = w.server((step) => (step === 1 + (n % 14) ? what : null))
        second.bills.sweep().catch(() => {})
        await settled()
        await w.later(4)
        const there = w.slate.size > 0
        const calls = paidIn(w)
        assert.deepEqual(charged(w), owed(who, there ? [calls] : []), label)
        assert.equal(cloud(w, label), there ? 0 : calls, label)
      }
    }
  })
}
test('a preview past the day\'s free ones, with a lost answer, a refused write or a stop at any step: charged once when it was shown, never when it was not', async () => {
  let charges = 0, free = 0
  for (const [who, payer] of Object.entries(PAYERS)) {
    const settings = { ...payer.settings, nothingMade: { perPerson: 0, perAddress: 0, perPayer: 0, failuresInARow: 1000 } }
    const clean = await world(payer, { settings })
    const first = clean.server()
    await clean.request(first, { then: 'shown' })
    assert.deepEqual(charged(clean), owed(who, [50_000]), who)
    for (let n = 1; n <= first.steps; n++) for (const what of ['lost', 'refused', 'stop', 'stop-after']) {
      const label = `${who}: step ${n} ${what}`
      const w = await world(payer, { settings })
      const srv = w.server((step) => (step === n ? what : null))
      let out = null
      await quiet(() => Promise.race([w.request(srv, { then: 'shown' }).then((it) => { out = it }, () => {}), stopped(srv)]))
      const [one] = w.holds.values()
      const seen = one ? one.state === 'made' || (one.shown === true && one.past === true) : charged(w).uses + charged(w).lines > 0
      if (out?.charged) assert.ok(seen, `${label}: it was said`)
      // the plan can be kept once more meanwhile, for nothing more; then the ticks of two servers
      await w.later()
      await w.later(4)
      const calls = paidIn(w)
      assert.deepEqual(charged(w), owed(who, seen ? [calls] : []), label)
      assert.equal(cloud(w, label), seen ? 0 : calls, label)
      if (seen) charges += 1; else free += 1
    }
  }
  assert.ok(charges > 100 && free > 100, `${charges} ${free}`)
})
/** Lets everything that can still go on do so. */
async function settled(turns = 260) { for (let i = 0; i < turns; i++) await new Promise((resolve) => setImmediate(resolve)) }

// ---------- any order ----------
const rng = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
const ASK = { feature: 'workshop', kind: 'ai', userId: 'u1', estimateMicros: 25_000, ceilingMicros: 150_000 }

/** One day of requests at random: some inside an ask, some on servers that stop or lose answers, on several servers at once. */
async function randomDay(who, seed) {
  const random = rng(seed)
  const pick = (list) => list[Math.floor(random() * list.length)]
  const between = (low, high) => low + Math.floor(random() * (high - low))
  const frozen = seed % 2 === 1 // time also jumps while requests run, so another server settles them under their feet
  const caps = { day: 600_000, place: 500_000, cloud: 550_000, monthly: 1_000_000_000 }
  const perPerson = pick([2, 4, 50])
  const payer = PAYERS[who]
  const w = await world(payer, { settings: {
    ...payer.settings, nothingMade: { perPerson, perAddress: 50, perPayer: perPerson, failuresInARow: pick([6, 1000]), pauseMinutes: 10 },
    ...(FREE.includes(who) && { agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, personMicrosPerDay: caps.day, guestMicrosPerAddressPerDay: caps.place, cloudMicrosPerDay: caps.cloud } }),
  } })
  const label = `${who}, seed ${seed}`
  const settings = w.settings
  const asks = []
  const uses = new Map() // bill → whether it took a request
  const marks = new Map() // bill → its mark on the slate
  const past = new Set(), shown = new Set() // bills: over the day's free previews; shown to their person
  const said = new Set() // and said to be charged for it
  const over = []
  const check = () => {
    const day = row(w, `user:u1:${DAY}`), cloudDay = row(w, `global:${DAY}`)
    const within = (name, value, cap) => { if (value > cap) over.push(`${label}: ${name} ${value} > ${cap}`) }
    if (FREE.includes(who)) {
      within('the day', (day.agentMicros || 0) + (day.agentHeldMicros || 0), caps.day)
      within('the network', (row(w, `address:agent-guest:${ADDRESS}:${DAY}`).agentMicros || 0) + (row(w, `address:agent-guest:${ADDRESS}:${DAY}`).agentHeldMicros || 0), caps.place)
      // a call answered after its server was frozen is counted whatever is left (it was paid)
      if (!frozen) within('Cloud\'s day', (cloudDay.agentMicros || 0) + (cloudDay.agentHeldMicros || 0), caps.cloud)
      within('the requests', day[AGENT_FIELD] || 0, 15)
    }
    within('credits today', (day.freeMicros || 0) + (day.heldMicros || 0), settings.free.perPersonMicrosPerDay)
    within('credits this month', charged(w).month, settings.free.aiMicrosPerMonth)
    // previews nobody kept, and those that may still become one: never more than the free ones (those past them are marked)
    const mine = row(w, `user:u1:unmade:${DAY}`)
    within('free previews', (mine.discarded || 0) + (mine.bills || []).map(({ id }) => w.holds.get(id)).filter((one) => one?.state === 'waiting' && !one.past).length, perPerson)
    for (const wallet of w.stores.wallets.values()) if (wallet.balanceMicros !== undefined) { within('held', wallet.heldMicros || 0, wallet.balanceMicros); within('refundable', wallet.refundableMicros, wallet.balanceMicros) }
    for (const doc of [...w.stores.counters.values(), ...w.stores.wallets.values()]) for (const [field, value] of Object.entries(doc)) if (typeof value === 'number' && value < 0) over.push(`${label}: ${field} is ${value}`)
  }
  const faulty = () => {
    const at = random() < 0.45 ? between(1, 46) : 0
    const what = pick(['stop', 'stop-after', 'lost', 'refused'])
    return w.server((step) => { check(); return step === at ? what : null })
  }
  const one = async (srv) => {
    const costs = Array.from({ length: between(1, 4) }, () => between(1, 40_000))
    const then = pick(['land', 'land', 'land', 'throw', 'keep', 'shown', 'shown', 'refused'])
    await w.servers.run(srv, async () => {
      const mark = `m${uses.size}-${random()}`
      let billId = null
      const planId = await runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', estimateMicros: between(40_000, 130_000), whenMade: { keepMs: KEEP_MS } }, async (action) => {
        const { id, terms } = action.bill
        uses.set(id, Boolean(terms.counted || terms.draft))
        marks.set(id, mark)
        if (w.holds.get(id)?.past) past.add(id)
        billId = id
        for (const cost of costs) { await w.pay(cost); if (frozen && random() < 0.1) w.at.now += 5 * MINUTE }
        if (then === 'throw') throw new Error('cut off')
        return srv.plans.put('u1', { title: mark }, { bill: id })
      })
      if (then === 'keep' || !planId) return
      if (then === 'shown') { shown.add(billId); if (await srv.plans.shown(planId)) said.add(billId); return }
      const put = async () => landAndSettle(await srv.plans.landing({ userId: 'u1', planId, shareId: 'board', mark }), async () => { if (then === 'refused') throw new Error('409'); await srv.write(mark) }, () => new Error('gone'))
      await put()
      if (random() < 0.3) await put() // the same plan again: free
    })
  }
  await quiet(async () => {
    for (let round = 0; round < 6; round++) {
      const running = Array.from({ length: between(1, 4) }, async () => {
        const srv = faulty()
        if (random() < 0.4) {
          await runAIAction({ ...ASK }, async () => {
            const cost = between(1, 9_000)
            await w.pay(cost)
            asks.push(cost)
            await Promise.race([one(srv).catch(() => {}), stopped(srv)])
          }).catch(() => {})
        } else await Promise.race([one(srv).catch(() => {}), stopped(srv)])
      })
      if (frozen) { const srv = faulty(); running.push(Promise.race([srv.bills.sweep().catch(() => {}), stopped(srv)])) }
      await Promise.all(running)
      w.at.now += between(0, 40) * MINUTE
      const sweepers = [faulty(), faulty()]
      for (const srv of sweepers) await Promise.race([srv.bills.sweep().catch(() => {}), stopped(srv)])
    }
    await settled(50)
    await w.later(40)
    await w.later(10)
  })
  check()
  assert.deepEqual(over, [], label)

  // what each bill became, by its events
  const events = [...w.events.values()]
  const byBill = Map.groupBy(events.filter((event) => event.billId), (event) => event.billId)
  const costs = []
  let made = 0, gifts = 0, overFree = 0
  for (const [id, mark] of marks) {
    const calls = byBill.get(id) || []
    const charge = calls.some((event) => event.route !== 'absorbed')
    if (charge) {
      assert.ok(calls.every((event) => event.route !== 'absorbed') || frozen, label)
      const seen = past.has(id) && shown.has(id)
      assert.ok(w.slate.has(mark) || seen, `${label}: charged with nothing made, and nothing shown past the free previews`)
      if (seen) overFree += 1
      made += 1
      costs.push(calls.filter((event) => event.route !== 'absorbed'))
    } else if (w.slate.has(mark) && calls.length) gifts += 1
    else assert.ok(!said.has(id) || !calls.length, `${label}: said to be charged, and was not`)
  }
  if (!frozen) assert.equal(gifts, 0, `${label}: made, and not charged`)
  const total = charged(w)
  const micros = costs.flat().reduce((n, event) => n + event.costMicros, 0) + asks.reduce((n, cost) => n + cost, 0)
  const charges = costs.flat().reduce((n, event) => n + event.chargeMicros, 0)
  const asked = events.filter((event) => !event.billId).reduce((n, event) => n + event.chargeMicros, 0)
  const onBalance = ['own balance', 'team wallet'].includes(who)
  assert.equal(total.micros, onBalance ? 0 : micros, `${label}: the day`)
  assert.equal(total.month, ['Pro', 'Business pool'].includes(who) ? micros : 0, `${label}: the month`)
  assert.equal(total.network, ['guest', 'unconfirmed member'].includes(who) ? micros : 0, `${label}: the network`)
  assert.equal(total.wallets, onBalance ? charges + asked : 0, `${label}: the wallet`)
  assert.equal(total.ledger, onBalance ? charges + asked : 0, `${label}: the ledger says what left the balance, the asks too`)
  assert.equal(total.refundable, Math.min(total.wallets, MONEY.refundableMicros), label)
  assert.equal(total.lines, onBalance ? made + asks.length : 0, `${label}: one line each`)
  assert.deepEqual([total.held, total.open], [0, 0], `${label}: nothing left over`)
  if (!onBalance) assert.equal(total.uses, asks.length + [...uses].filter(([id, took]) => took && (byBill.get(id) || []).some((event) => event.route !== 'absorbed')).length, `${label}: the requests`)
  cloud(w, label)
  return { made, failed: marks.size - made, asks: asks.length, gifts, past: overFree }
}
/** Ends when a server has stopped, and what it was doing with it. */
const stopped = async (srv) => { await srv.end; await settled(20) }

test('in any order, with servers that stop, answers lost, asks around them and time passing: nobody charged for nothing, nothing given back twice, Cloud\'s totals what the provider was paid, no cap passed', async () => {
  const seen = { made: 0, failed: 0, asks: 0, gifts: 0, past: 0 }
  for (const who of Object.keys(PAYERS)) for (let seed = 1; seed <= 40; seed++) {
    const day = await randomDay(who, seed * 7919 + who.length)
    for (const key of Object.keys(seen)) seen[key] += day[key]
  }
  assert.ok(seen.made > 200 && seen.failed > 200 && seen.asks > 200 && seen.past > 100, JSON.stringify(seen))
})

// ---------- one thing at a time ----------
test('a call answered after its bill was settled (its server was frozen) is Slatebox\'s own cost: counted by Cloud, charged to nobody, and nothing more is sent for it', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) {
    const w = await world(payer)
    const srv = w.server()
    const words = []
    await quiet(() => w.request(srv, { costs: [20_000, 20_000, 10_000], pause: async () => {
      if (w.events.size === 1) await w.later(4)
      words.push(currentAIAction().ceilingMicros)
    } }).catch((error) => words.push(error.message)))
    assert.deepEqual(charged(w), owed(who, []), who)
    assert.equal(cloud(w, who), 50_000, who)
    assert.equal(w.slate.size, 0, `${who}: a plan nobody holds money for is not put on a slate`)
    assert.equal(words[2], 0, `${who}: nothing more may be spent`)
    assert.equal(words.at(-1), 'gone', who)
  }
})

test('a request running on a live server is never settled by another: its bill is marked as running', async () => {
  const w = await world(PAYERS['own balance'])
  const srv = w.server()
  await w.request(srv, { pause: async () => {
    for (let i = 0; i < 4; i++) { w.at.now += 2 * MINUTE; await srv.bills.beat(); await w.server().bills.sweep() }
  } })
  assert.deepEqual(charged(w), owed('own balance', [50_000]))
  assert.equal(srv.bills.live.size, 0)
})

test('a server heard from just as another takes it for stopped keeps its bill', async () => {
  const w = await world(PAYERS['own balance'])
  const srv = w.server()
  await w.request(srv, { pause: async () => {
    if (!w.events.size) return
    w.at.now += 4 * MINUTE
    // the other has read that it is quiet; its mark is written before the other settles it
    await w.server(async (_step, name, method) => { if (name === 'holds' && method === 'updateOne') await srv.bills.beat(); return null }).bills.sweep()
  } })
  assert.deepEqual(charged(w), owed('own balance', [50_000]))
})

test('decided once: what was settled as made half way stays made, whoever settles the rest and whatever they say', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) for (const first of [true, false]) {
    const w = await world(payer)
    const { mark } = await w.request(w.server(), { then: 'keep' })
    if (first) w.slate.add(mark)
    const [id] = w.holds.keys()
    const srv = w.server((step) => (step === 6 ? 'stop' : null))
    srv.bills.settle(id, first).catch(() => {})
    await settled()
    assert.ok(srv.stopped, 'it stopped before it was done')
    await w.server().bills.settle(id, !first)
    assert.deepEqual(charged(w), owed(who, first ? [50_000] : []), `${who}, ${first ? 'made' : 'nothing'}`)
  }
})

test('setting more aside in the middle: a lost answer is not a refusal, and all of it is charged or goes back', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) for (const then of ['land', 'throw']) for (let nth = 0; nth < 5; nth++) {
    const w = await world(payer)
    let raising = false, seen = 0, got = null
    const srv = w.server((_step, _name, method) => (raising && method === 'updateOne' && seen++ === nth ? 'lost' : null))
    await quiet(() => w.servers.run(srv, async () => {
      const planId = await runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', estimateMicros: 20_000, ceilingMicros: 40_000, freeHoldMicros: 40_000, fitsHold: true, mostMicros: 2_000_000, whenMade: { keepMs: KEEP_MS } }, async (action) => {
        await w.pay(20_000)
        raising = true
        got = await raiseAction(action, { wantMicros: 60_000, leastMicros: 30_000 })
        raising = false
        await w.pay(30_000)
        if (then === 'throw') throw new Error('cut off')
        return srv.plans.put('u1', {}, { bill: action.bill.id })
      })
      await landAndSettle(await srv.plans.landing({ userId: 'u1', planId, shareId: 'board', mark: 'x' }), () => srv.write('x'), () => new Error('gone'))
    }).catch(() => {}))
    assert.ok(got.micros >= 30_000, `${who}: set aside (${JSON.stringify(got)})`)
    assert.deepEqual(charged(w), owed(who, then === 'land' ? [50_000] : []), `${who}, ${then}`)
    cloud(w, who)
  }
})

test('a plan waiting to be used holds what it cost and no more, so the person can go on', async () => {
  for (const [who, fields] of [['confirmed member', 3], ['Pro', 3 + 2], ['own balance', 1 + 2]]) { // + the two ceilings of ours, for who pays
    const w = await world(PAYERS[who])
    await w.request(w.server(), { then: 'keep' })
    assert.equal(charged(w).held, fields * (who === 'own balance' ? MARGIN(50_000) : 50_000), who)
  }
})

test('a plan can be used while its bill waits: not while its request still runs, and not once nobody holds money for it', async () => {
  const w = await world(PAYERS.Pro)
  const srv = w.server()
  let planId = null, early
  await w.servers.run(srv, () => runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', estimateMicros: 50_000, whenMade: { keepMs: KEEP_MS } }, async (action) => {
    await w.pay(20_000)
    planId = await srv.plans.put('u1', { title: 'T' }, { key: 'same', bill: action.bill.id })
    early = await srv.plans.find('u1', 'same')
  }))
  assert.equal(early, null)
  assert.deepEqual(await srv.plans.find('u1', 'same'), { planId, plan: { title: 'T' } })
  assert.equal(await srv.plans.get('u2', planId), null, 'another person\'s')
  const [id] = w.holds.keys()
  // half given back by a server that stopped, then all of it
  const half = w.server((step) => (step === 6 ? 'stop' : null))
  half.bills.settle(id, false).catch(() => {})
  await half.end
  assert.equal(w.holds.size, 1)
  assert.equal(await srv.plans.get('u1', planId), null)
  await w.server().bills.settle(id, false)
  assert.equal(await srv.plans.find('u1', 'same'), null, 'so the same ask is planned again, not refused')
  assert.equal(await srv.plans.get('u1', planId), null)
})

test('inside a request nobody pays Slatebox for (staff, an own key), an infographic is part of it, with no bill of its own', async () => {
  for (const [payer, keys] of [[{ person: { staff: true, included: false } }, null], [{ ...PAYERS['own balance'], keys: { ai: true } }, true]]) {
    const w = await world(payer, { settings: { ...payer.settings, ...(keys && { ownKeys: true }) } })
    await runAIAction({ ...ASK }, (outer) => runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', estimateMicros: 50_000, whenMade: { keepMs: KEEP_MS } }, async (inner) => {
      assert.equal(inner, outer)
      assert.equal(inner.bill, undefined)
    }))
    assert.equal(w.holds.size, 0)
  }
})

test('two at once with money for one: the other is refused, and leaves nothing open', async () => {
  const w = await world({ ...PAYERS['own balance'], wallet: { balanceMicros: 150_000, refundableMicros: 150_000 } })
  const outs = await Promise.allSettled([1, 2].map(() => w.request(w.server(), { then: 'keep' })))
  assert.equal(outs.filter((out) => out.status === 'rejected').length, 1)
  assert.equal(w.holds.size, 1)
  assert.equal(row(w, `user:u1:unmade:${DAY}`).unmadeRunning, 1)
})

test('one that is told its bill was settled stops spending', async () => {
  const w = await world(PAYERS['own balance'])
  const srv = w.server()
  let left = null
  await quiet(() => w.request(srv, { costs: [1000, 1000], pause: async () => {
    if (!w.events.size) return
    w.at.now += 4 * MINUTE
    await w.server().bills.sweep()
    await srv.bills.beat()
    left = [...srv.bills.live.keys()]
  } }).catch(() => {}))
  assert.deepEqual(left, [])
  assert.deepEqual(charged(w), owed('own balance', []))
})

test('answered by the person\'s own connection: nothing spent, and no request taken, made or not', async () => {
  for (const then of ['land', 'throw']) {
    const w = await world(PAYERS['confirmed member'])
    const srv = w.server()
    await quiet(() => w.servers.run(srv, async () => {
      const planId = await runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', estimateMicros: 50_000, whenMade: { keepMs: KEEP_MS } }, async (action) => {
        action.hold.ownServed = true
        if (then === 'throw') throw new Error('cut off')
        return srv.plans.put('u1', {}, { bill: action.bill.id })
      })
      await landAndSettle(await srv.plans.landing({ userId: 'u1', planId, shareId: 'board', mark: 'x' }), () => srv.write('x'), () => new Error('gone'))
    }).catch(() => {}))
    assert.deepEqual(charged(w), owed('confirmed member', []), then)
    assert.equal(row(w, `user:u1:unmade:${DAY}`).unmade, undefined, 'nothing was paid for, so it is not one of the day\'s failures')
  }
})

test('a wallet being refunded is charged once the refund has ended, and its hold goes back: asking for one makes nothing free', async () => {
  const w = await world(PAYERS['own balance'])
  const { mark } = await w.request(w.server(), { then: 'keep' })
  w.stores.wallets.get('user:u1').refunding = 'r1'
  w.slate.add(mark)
  const [bill] = w.holds.values()
  await assert.rejects(w.bills.settle(bill._id, true), /the balance is being refunded/)
  assert.deepEqual([charged(w).wallets, charged(w).lines], [0, 0], 'not while the refund runs')
  delete w.stores.wallets.get('user:u1').refunding
  await w.later()
  assert.deepEqual(charged(w), owed('own balance', [50_000]))
})

test('the last request of the day: an infographic inside an ask that took it still runs, and takes no other', async () => {
  const w = await world(PAYERS.guest, { settings: { agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, guestPerDay: 1 } } })
  const srv = w.server()
  await runAIAction({ ...ASK, ceilingMicros: 400_000 }, async () => { await w.pay(1_000); await w.request(srv, { estimateMicros: 90_000 }) })
  assert.equal(charged(w).uses, 1)
  assert.equal(charged(w).micros, 51_000)
})

test('the limit: the server\'s settings, then an administrator\'s; a wrong setting stops the start, a wrong stored one is left out', () => {
  const usual = { freePreviews: false, perPerson: 5, perAddress: 5, perPayer: 20, failuresInARow: 6, canceledInARow: 10, pauseMinutes: 10, freePicturesMicros: 600_000, freePicturesMicrosPerAddress: 2_000_000, designsFailed: 5, freeDesignsMicros: 1_000_000, freeDesignsMicrosPerAddress: 5_000_000 }
  assert.deepEqual(resolveMetering({}).nothingMade, usual)
  assert.deepEqual(DEFAULT_NOTHING_MADE, usual)
  assert.deepEqual(resolveMetering({ deploy: { nothingMade: { perPerson: 3, failuresInARow: 4 } } }).nothingMade, { ...usual, perPerson: 3, failuresInARow: 4 })
  assert.deepEqual(resolveMetering({ deploy: { nothingMade: { perPerson: 3 } }, stored: { nothingMade: { perPerson: 8, perAddress: 20, perPayer: 30, pauseMinutes: 2 } } }).nothingMade, { ...usual, perPerson: 8, perAddress: 20, perPayer: 30, pauseMinutes: 2 })
  for (const wrong of [0, -1, 1.5, '5', 5000]) {
    for (const key of Object.keys(usual).filter((name) => name !== 'freePreviews' && !(/Micros/.test(name) && wrong === 5000))) assert.throws(() => resolveNothingMade({ deploy: { [key]: wrong } }), new RegExp(`metering\\.nothingMade\\.${key} .* whole number`))
    assert.deepEqual(resolveNothingMade({ stored: { perPerson: wrong } }), DEFAULT_NOTHING_MADE)
  }
  assert.throws(() => resolveNothingMade({ deploy: { freePicturesMicros: 1_000_000_001 } }), /freePicturesMicros .* whole number/)
  assert.equal(resolveNothingMade({ deploy: { freePicturesMicros: 5000 }, stored: { freePicturesMicros: 7000 } }).freePicturesMicros, 7000)
  // free previews nobody keeps: off, until a server says so
  assert.equal(resolveMetering({ deploy: { nothingMade: { freePreviews: true } } }).nothingMade.freePreviews, true)
  assert.equal(resolveNothingMade({ deploy: { freePreviews: true }, stored: { freePreviews: false } }).freePreviews, false)
  for (const wrong of ['true', 1, null]) {
    assert.throws(() => resolveNothingMade({ deploy: { freePreviews: wrong } }), /metering\.nothingMade\.freePreviews .* true or false/)
    assert.equal(resolveNothingMade({ stored: { freePreviews: wrong } }).freePreviews, false)
  }
})

test('the slate is asked whether an infographic got there: by its mark, on the slate, in a suggestion for it, or among the person\'s new slates', async () => {
  const doc = { shareId: 'board', userId: 'u1', nodes: [{ options: { id: 'n"1' } }], options: { infographic: { provenance: { builtAt: '2026-12-21T10:00:00.000Z' } } } }
  const rows = [{ shareId: 'other', items: [{ set: { builtAt: 'held' } }] }]
  const there = (landing) => onSlate({
    slates: { findOne: async (query) => ((query.shareId ? query.shareId === doc.shareId : query.userId === doc.userId && query['options.infographic.provenance.builtAt'] === doc.options.infographic.provenance.builtAt) ? doc : null) },
    suggestions: { find: ({ shareId }) => ({ toArray: async () => rows.filter((one) => one.shareId === shareId) }) },
  }, landing)
  assert.equal(await there({ userId: 'u1', shareId: 'board', mark: '2026-12-21T10:00:00.000Z' }), true)
  assert.equal(await there({ userId: 'u1', shareId: 'board', mark: 'n"1' }), true, 'a picture, by its note')
  assert.equal(await there({ userId: 'u1', shareId: 'board', mark: 'n"' }), false, 'never part of another id')
  assert.equal(await there({ userId: 'u1', shareId: 'board', mark: '2026-12-21T10:00:01.000Z' }), false)
  assert.equal(await there({ userId: 'u1', shareId: 'other', mark: 'held' }), true)
  assert.equal(await there({ userId: 'u1', shareId: null, mark: '2026-12-21T10:00:00.000Z' }), true)
  assert.equal(await there({ userId: 'u2', shareId: null, mark: '2026-12-21T10:00:00.000Z' }), false)
  assert.equal(await there({ userId: 'u1', shareId: 'deleted', mark: 'x' }), false)
})

// ---------- what the first reviews found (2026-12-21) ----------
/** Every count under zero, and every row whose held money is less than its open bills hold there. */
function short(w) {
  const wrong = []
  for (const doc of [...w.stores.counters.values(), ...w.stores.wallets.values()]) {
    for (const [field, value] of Object.entries(doc)) if (typeof value === 'number' && value < 0) wrong.push(`${doc._id} ${field} ${value}`)
    for (const field of new Set((doc.bills || []).flatMap((bill) => bill.on))) {
      const held = doc.bills.reduce((n, bill) => n + (bill.on.includes(field) ? bill.held : 0), 0)
      if ((doc[field] || 0) < held) wrong.push(`${doc._id} ${field} ${doc[field] || 0}, its bills ${held}`)
    }
  }
  return wrong
}
const HELD = ['heldMicros', 'heldAiMicros', 'heldProMicros', 'agentHeldMicros', 'agentGuestHeldMicros']
/** The call tick of the release before this one: it clears held money after 15 minutes, whoever holds it. */
const oldTick = (w) => { for (const doc of [...w.stores.counters.values(), ...w.stores.wallets.values()]) for (const field of HELD) if (doc[field]) doc[field] = 0 }

test('a server of the release before clears what a plan holds: no count goes under zero, and what the others hold stays held', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) for (const made of [true, false]) {
    const label = `${who}, ${made ? 'made' : 'nothing made'}`
    const w = await world(payer)
    const srv = w.server()
    const first = await w.request(srv, { then: 'keep' })
    oldTick(w)
    await w.request(srv, { then: 'keep', costs: [10_000] })
    const [one, two] = [...w.holds.keys()]
    if (made) w.slate.add(first.mark)
    await srv.bills.settle(one, made)
    assert.deepEqual(short(w), [], `${label}: the first is settled`)
    assert.ok(charged(w).held > 0, `${label}: the second still holds its own`)
    await srv.bills.settle(two, false)
    assert.deepEqual(charged(w), owed(who, made ? [50_000] : []), label)
    // and cleared while one runs: it is parked, then given back
    await w.request(srv, { then: 'keep', pause: async () => { oldTick(w) } })
    assert.deepEqual(short(w), [], `${label}: parked`)
    await w.later()
    assert.deepEqual(charged(w), owed(who, made ? [50_000] : []), `${label}: and given back`)
  }
})

test('a server that stands still while a request starts, long enough for another to settle it: the request is refused and leaves nothing', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) {
    // its steps before the agent is asked anything
    const clean = await world(payer)
    const srv = clean.server()
    let opening = 0
    await clean.request(srv, { costs: [1], pause: async () => { opening ||= srv.steps } })
    assert.ok(opening > 8)
    for (let n = 2; n <= opening; n++) {
      const w = await world(payer)
      const slow = w.server(async (step) => { if (step === n) { w.at.now += 4 * MINUTE; await w.server().bills.sweep() } return null })
      const out = await quiet(() => w.request(slow, { then: 'land' }).then(() => 'made', () => 'refused'))
      await w.later()
      assert.deepEqual(charged(w), owed(who, out === 'made' ? [50_000] : []), `${who}, step ${n}: ${out}`)
      cloud(w, `${who}, step ${n}`)
      if (n < opening) assert.equal(out, 'refused', `${who}, step ${n}`)
    }
  }
})

test('a call answered after its bill was settled, on a server that stops while it records it: Cloud\'s day and month agree with what is on record', async () => {
  for (const who of ['guest', 'Pro']) for (let n = 1; n <= 14; n++) {
    const w = await world(PAYERS[who])
    let from = 0
    const srv = w.server(async (step) => (from && step === from + n ? 'stop' : null))
    await quiet(() => Promise.race([w.request(srv, { costs: [20_000], pause: async () => { w.at.now += 5 * MINUTE; await w.server().bills.sweep(); from = srv.steps } }).catch(() => {}), stopped(srv)]))
    await w.later(4)
    await w.later()
    assert.deepEqual(charged(w), owed(who, []), `${who}, stopped ${n} steps on`)
    cloud(w, `${who}, stopped ${n} steps on`)
  }
})

test('a server that stands still at any step while a call is written down, and once more after it: every total holds that call once, and one that made nothing is a failure', async () => {
  for (const who of ['guest', 'Pro', 'own balance']) {
    const clean = await world(PAYERS[who])
    const first = clean.server()
    let opening = 0
    await clean.request(first, { costs: [20_000], pause: async () => { opening ||= first.steps } })
    for (let n = opening + 1; n <= first.steps; n++) for (let more = 0; more <= 12; more++) {
      const w = await world(PAYERS[who])
      const still = async () => { w.at.now += 4 * MINUTE; await w.server().bills.sweep() }
      const srv = w.server(async (step) => { if (step === n || (more && step === n + more)) await still(); return null })
      const made = await quiet(() => w.request(srv, { costs: [20_000] }).then(() => true, () => false))
      await w.later()
      const label = `${who}, still at step ${n}${more ? ` and ${more} later` : ''}`
      assert.deepEqual(charged(w), owed(who, made ? [20_000] : []), label)
      cloud(w, label)
      assert.deepEqual(failures(w), counts(w, made ? 0 : 1), label)
    }
  }
})

test('and when that server stops again before it has cleaned up, nothing of the request stays held on any count', async () => {
  for (const who of ['guest', 'Pro', 'Business pool', 'own balance']) {
    let opening = 0
    const clean = await world(PAYERS[who])
    const srv = clean.server()
    await clean.request(srv, { costs: [1], pause: async () => { opening ||= srv.steps } })
    for (let n = 2; n <= opening; n++) for (let more = 1; more <= 12; more++) {
      const w = await world(PAYERS[who])
      const slow = w.server(async (step) => { if (step === n) { w.at.now += 4 * MINUTE; await w.server().bills.sweep() } return step === n + more ? 'stop' : null })
      await quiet(() => Promise.race([w.request(slow, { then: 'throw' }).catch(() => {}), stopped(slow)]))
      await w.later(4)
      await w.later()
      assert.deepEqual(charged(w), owed(who, []), `${who}, still at step ${n}, stopped ${more} later`)
      assert.deepEqual(short(w), [])
    }
  }
})

test('a call whose adding to the bill failed until it gave up is on it all the same, made or not: Cloud counts what the provider was paid', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) for (const then of ['throw', 'keep']) {
    const w = await world(payer)
    let left = 3
    const srv = w.server((_step, name, method, args) => (name === 'holds' && method === 'updateOne' && args[1].$push?.refs && w.events.size === 2 && left-- > 0 ? 'refused' : null))
    // the second call's; 'keep': the run went on without it
    await quiet(() => w.servers.run(srv, () => runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', estimateMicros: 100_000, whenMade: { keepMs: KEEP_MS } }, async (action) => {
      await w.pay(20_000)
      await w.pay(30_000).catch((error) => { if (then === 'throw') throw error })
      return srv.plans.put('u1', {}, { bill: action.bill.id })
    })).catch(() => {}))
    assert.equal(left <= 0, true)
    if (then === 'keep') assert.equal([...w.holds.values()][0].costMicros, 50_000, `${who}: a waiting plan holds all of it`)
    else assert.equal(cloud(w, who), 50_000, who)
    await w.later()
    assert.deepEqual(charged(w), owed(who, []), `${who}, ${then}`)
    assert.equal(cloud(w, who), 50_000, `${who}, ${then}`)
  }
})

/** One Ask Slatebox message whose infographic is tried again: thens, one after another. */
const ask = (w, srv, thens) => runAIAction({ ...ASK }, async () => {
  await w.pay(1_000)
  for (const then of thens) await w.request(srv, { then, costs: [5_000], estimateMicros: 20_000 }).catch(() => {})
})
/** The day's failures: the person's own, and never their network's. */
const counts = (_w, n) => [n, 0]
/** The day's previews nobody kept, of the person and of their network, where only those on the free agent allowance count. */
const discards = (w) => [row(w, `user:u1:unmade:${DAY}`), row(w, `address:unmade:${ADDRESS}:${DAY}`)].map((doc) => doc.discarded || 0)
const looked = (w, n) => [n, FREE.includes(w.who) ? n : 0]
const failures = (w) => [row(w, `user:u1:unmade:${DAY}`), row(w, `address:unmade:${ADDRESS}:${DAY}`)].map((doc) => doc.unmade || 0)

test('one Ask Slatebox message is one failure and one unused preview at most, however often it tries: and no failure when a try is made', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) for (const [thens, counted, unused = 0] of [
    [['throw'], 1], [['throw', 'throw', 'throw', 'throw'], 1], [['throw', 'throw', 'land'], 0], [['throw', 'keep'], 1], [['land', 'throw'], 1],
    // a program that asks in a loop
    [Array(9).fill('throw'), 1],
    // looked at, and not kept
    [['shown'], 0, 1], [['throw', 'shown'], 0, 1], [['shown', 'throw'], 1, 1], [['shown', 'shown', 'shown'], 0, 1],
  ]) {
    const w = await world(payer)
    const srv = w.server()
    await quiet(() => ask(w, srv, thens))
    await w.later()
    assert.deepEqual([failures(w), discards(w)], [counts(w, counted), looked(w, unused)], `${who}: ${thens}`)
    assert.equal(row(w, `user:u1:unmade:${DAY}`).unmadeRunning, 0)
    cloud(w, who)
  }
  // two messages are two
  const w = await world(PAYERS.Pro)
  const srv = w.server()
  await quiet(() => ask(w, srv, ['throw', 'throw']))
  await quiet(() => ask(w, srv, ['throw', 'throw']))
  assert.deepEqual(failures(w), counts(w, 2))
  // whatever the day's limit is, a message that fails costs only what it cost itself, and starts four at most
  for (const who of ['confirmed member', 'Pro', 'own balance']) {
    const last = await world(PAYERS[who], { settings: { ...PAYERS[who].settings, nothingMade: { perPerson: 1, perAddress: 1, perPayer: 1 } } })
    await quiet(() => ask(last, last.server(), ['throw', 'throw', 'land']))
    assert.equal(last.slate.size, 1, who)
    assert.deepEqual(failures(last), [0, 0], who)
    await quiet(() => ask(last, last.server(), ['throw', 'throw']))
    const [before, paid] = [charged(last), paidIn(last)]
    await quiet(() => ask(last, last.server(), Array(9).fill('throw')))
    assert.equal(paidIn(last) - paid, 1_000 + 4 * 5_000, `${who}: four, and no more`)
    const now = charged(last)
    assert.equal(who === 'own balance' ? now.wallets - before.wallets : now.micros - before.micros, who === 'own balance' ? MARGIN(1_000) : 1_000, who)
    assert.deepEqual([failures(last), now.held, now.open], [[2, 0], 0, 0], `${who}: one failure each`)
    // those made are no tries: five of one message all run
    const five = paidIn(last)
    await quiet(() => runAIAction({ ...ASK }, async () => { for (let i = 0; i < 5; i++) await runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', estimateMicros: 20_000, whenMade: { keepMs: KEEP_MS } }, () => last.pay(5_000)) }))
    assert.equal(paidIn(last) - five, 5 * 5_000, who)
  }
})

test('one message that asks for several at once, or in a loop, is one failure at most, and starts four that fail and no more', async () => {
  const { triesWords } = await import('../web/app/server/metering/unmade-limit.mjs')
  const one = { costs: [5_000], estimateMicros: 20_000 }
  for (const [who, payer] of Object.entries(PAYERS)) {
    const settings = { nothingMade: { perPerson: 5, perAddress: 5, perPayer: 5 } }
    const together = await world(payer, { settings })
    const srv = together.server()
    await quiet(() => runAIAction({ ...ASK }, () => Promise.all(['throw', 'throw', 'throw'].map((then) => together.request(srv, { ...one, then }).catch(() => {})))))
    assert.deepEqual(failures(together), counts(together, 1), `${who}: three at once`)
    // looked at two, and discarded once the message was over, or never used
    for (const discarded of [true, false]) {
      const w = await world(payer, { settings })
      const at = w.server()
      await runAIAction({ ...ASK }, async () => { for (const then of ['shown', 'shown']) await w.request(at, { ...one, then }) })
      if (discarded) for (const planId of [...w.plans.keys()]) assert.equal(await at.plans.drop(planId, { userId: 'u1' }), true)
      else await w.later()
      assert.deepEqual([failures(w), discards(w)], [counts(w, 0), looked(w, 1)], `${who}: two looked at, ${discarded ? 'discarded' : 'left'}`)
      const { uses: _uses, networkUses: _network, ...rest } = charged(w) // the message itself takes one of the day's
      assert.ok(Object.values(rest).every((n) => n === 0), `${who}: ${JSON.stringify(rest)}`)
      cloud(w, who)
    }
    const loop = await world(payer, { settings })
    const words = []
    await quiet(() => runAIAction({ ...ASK }, async () => { for (let i = 0; i < 9; i++) await loop.request(loop.server(), { ...one, then: 'throw' }).catch(() => {}) }))
    await quiet(() => runAIAction({ ...ASK }, async () => { for (let i = 0; i < 5; i++) await loop.request(loop.server(), { ...one, then: 'throw' }).catch((error) => words.push(error.message)) }))
    assert.deepEqual(failures(loop), counts(loop, 2), `${who}: two messages`)
    assert.equal(paidIn(loop), 8 * 5_000, `${who}: four each`)
    assert.equal(words.at(-1), triesWords(4))
  }
  // over midnight it is still one
  const w = await world(PAYERS.Pro)
  const srv = w.server()
  await quiet(() => runAIAction({ ...ASK }, async () => { for (let i = 0; i < 2; i++) { await w.request(srv, { ...one, then: 'throw' }).catch(() => {}); w.at.now += 24 * 60 * MINUTE } }))
  assert.equal([...w.stores.counters].filter(([key]) => key.startsWith('user:u1:unmade:')).reduce((n, [, doc]) => n + (doc.unmade || 0), 0), 1)
})

test('a try that takes a failure\'s place, stopped or refused at any step: the failure is never lost, nor counted twice', async () => {
  const run = async (fault) => {
    const w = await world(PAYERS.guest)
    let again = false, at = 0
    const srv = w.server((_step, name, method, args) => (again ? fault(++at, name, method, args) : null))
    const running = runAIAction({ ...ASK }, async () => {
      await w.request(srv, { then: 'throw', costs: [5_000], estimateMicros: 20_000 }).catch(() => {})
      again = true
      await w.request(srv, { then: 'throw', costs: [5_000], estimateMicros: 20_000 }).catch(() => {})
    }).catch(() => {})
    await Promise.race([running, stopped(srv)])
    await w.later()
    return { w, steps: at }
  }
  await quiet(async () => {
    const { steps } = await run(() => null)
    for (let n = 1; n <= steps; n++) for (const what of ['stop', 'stop-after', 'lost', 'refused']) {
      const { w } = await run((step) => (step === n ? what : null))
      assert.deepEqual(failures(w), counts(w, 1), `step ${n} ${what}`)
      assert.equal(w.holds.size, 0)
    }
  })
})

test('two of a message that fail almost together: the tries after them take one failure off, not two, and it is never under what happened', async () => {
  const one = { costs: [5_000], estimateMicros: 20_000 }
  const least = (w) => Math.min(...failures(w).slice(0, FREE.includes(w.who) ? 2 : 1))
  for (const [who, payer] of Object.entries(PAYERS)) for (const [thens, counted] of [[['throw', 'throw'], 1], [['land', 'throw'], 1], [['throw', 'land'], 1], [['land', 'land'], 0]]) {
    const w = await world(payer)
    let slow = null
    const srv = w.server(async (_step, name, method) => { if (slow && name === 'events' && method === 'updateMany') await slow() })
    const gate = () => { let open; const shut = new Promise((resolve) => { open = resolve }); return { open, shut } }
    const [first, second, third, held, reached] = Array.from({ length: 5 }, gate)
    const run = (then, wait = null) => w.request(srv, { ...one, then, ...(wait && { pause: () => wait.shut }) }).catch(() => {})
    await quiet(() => runAIAction({ ...ASK }, async () => {
      const a = run('throw', first), b = run('throw', second)
      first.open()
      await a
      // the second fails too, and the answer to it comes late: its failure is on the rows already
      slow = () => { slow = null; reached.open(); return held.shut }
      second.open()
      await reached.shut
      const c = run(thens[0], third)
      while (triesOf(currentAIAction()).failed) await new Promise((resolve) => setImmediate(resolve))
      for (let i = 0; i < 50; i++) await new Promise((resolve) => setImmediate(resolve))
      held.open()
      await b
      const d = run(thens[1])
      for (let i = 0; i < 50; i++) await new Promise((resolve) => setImmediate(resolve))
      assert.ok(least(w) >= 0, `${who}, ${thens}: never under none`)
      third.open()
      await Promise.all([c, d])
    }))
    assert.deepEqual(failures(w), counts(w, counted), `${who}: ${thens}`)
    assert.equal(row(w, `user:u1:unmade:${DAY}`).unmadeRunning, 0)
    await w.later()
    cloud(w, who)
  }
})

test('two workers in one message, every try failing at a moment of its own: one failure, on the person and the network', async () => {
  let seed = 7
  const some = (n) => { seed = (seed * 48271) % 2147483647; return seed % n }
  const breathe = async () => { for (let i = some(6); i > 0; i--) await new Promise((resolve) => setImmediate(resolve)) }
  for (let round = 0; round < 60; round++) {
    const w = await world(PAYERS.Pro)
    const srv = w.server(async () => { await breathe(); return null })
    const worker = async () => { for (let i = 0; i < 2; i++) await w.request(srv, { costs: [5_000], estimateMicros: 20_000, then: 'throw', pause: breathe }).catch(() => {}) }
    await quiet(() => runAIAction({ ...ASK }, () => Promise.all([worker(), worker()])))
    assert.deepEqual(failures(w), counts(w, 1), `round ${round}`)
  }
})

test('a plan refused in a message is given back when the message plans another, and stays when its numbers get their yes', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) {
    const w = await world(payer)
    const srv = w.server()
    await quiet(() => runAIAction({ ...ASK }, async () => {
      for (let i = 0; i < 3; i++) {
        await w.request(srv, { then: 'keep', costs: [5_000], estimateMicros: 20_000 })
        triesOf(currentAIAction()).refused.push([...w.holds.keys()].at(-1))
      }
    }))
    assert.equal(w.holds.size, 1, `${who}: one waits for a yes, not three`)
    assert.equal(row(w, `user:u1:unmade:${DAY}`).unmadeRunning, 1, who)
    await w.later()
    assert.deepEqual(failures(w), counts(w, 1), who)
  }
})

test('Discard gives back what a waiting plan holds at once; never one that is being put on a slate, was paid for, or is another person\'s', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) {
    const w = await world(payer)
    const srv = w.server()
    await w.request(srv, { then: 'keep' })
    const planId = [...w.plans.keys()][0]
    assert.equal(await srv.plans.drop(planId, { userId: 'u2' }), false)
    assert.equal(w.holds.size, 1, 'another person\'s')
    // Keep is under way
    const landing = await srv.plans.landing({ userId: 'u1', planId, shareId: 'board', mark: 'kept' })
    assert.equal(await srv.plans.drop(planId, { userId: 'u1' }), false)
    await srv.write('kept')
    await landing.made()
    assert.equal(await srv.plans.drop(planId, { userId: 'u1' }), false)
    assert.deepEqual(charged(w), owed(who, [50_000]), who)
    assert.ok(await srv.plans.get('u1', planId), 'another look of it is still free')
    // one nobody is using
    await w.request(srv, { then: 'keep' })
    assert.equal(await srv.plans.drop([...w.plans.keys()].at(-1), { userId: 'u1' }), true)
    assert.deepEqual(charged(w), owed(who, [50_000]), `${who}: back at once`)
    // refused by the slate (a 4xx, so it is not there), then discarded
    await w.request(srv, { then: 'keep' })
    const refused = [...w.plans.keys()].at(-1)
    await landAndSettle(await srv.plans.landing({ userId: 'u1', planId: refused, shareId: 'board', mark: 'no' }), async () => { throw Object.assign(new Error('The slate changed.'), { status: 409 }) }, () => new Error('gone')).catch(() => {})
    assert.equal(await srv.plans.drop(refused, { userId: 'u1' }), true)
    // no answer: it may still get there, so it waits for the call tick
    await w.request(srv, { then: 'keep' })
    const unknown = [...w.plans.keys()].at(-1)
    await landAndSettle(await srv.plans.landing({ userId: 'u1', planId: unknown, shareId: 'board', mark: 'late' }), async () => { throw lost() }, () => new Error('gone')).catch(() => {})
    assert.equal(await srv.plans.drop(unknown, { userId: 'u1' }), false)
    w.slate.add('late')
    await w.later()
    assert.deepEqual(charged(w), owed(who, [50_000, 50_000]), who)
  }
})

test('Keep and Discard at the same moment, and two Keeps of which the slate refuses one: what reached the slate is paid for', async () => {
  const no = () => Object.assign(new Error('The slate changed.'), { status: 409 })
  for (const [who, payer] of Object.entries(PAYERS)) for (let turns = 0; turns < 14; turns++) for (const second of ['discard', 'refused', 'both']) {
    const w = await world(payer)
    const srv = w.server(), other = w.server()
    await w.request(srv, { then: 'keep' })
    const planId = [...w.plans.keys()][0]
    const keep = async (at, mark, wrong = null) => landAndSettle(await at.plans.landing({ userId: 'u1', planId, shareId: 'board', mark }), async () => { if (wrong) throw wrong; for (let i = 0; i < 6; i++) await new Promise((resolve) => setImmediate(resolve)); await at.write(mark) }, () => new Error('gone'))
    const later = async (fn) => { for (let i = 0; i < turns; i++) await new Promise((resolve) => setImmediate(resolve)); return fn() }
    const giveUp = () => other.plans.drop(planId, { userId: 'u1' })
    await quiet(() => Promise.allSettled([keep(srv, 'one'),
      ...(second !== 'refused' ? [later(giveUp)] : []),
      // as the action does: a Keep the slate refused gives its plan back (actions/infographics/shared.mjs)
      ...(second !== 'discard' ? [later(() => keep(other, 'two', no()).catch(giveUp))] : [])]))
    await w.later()
    assert.deepEqual(charged(w), owed(who, w.slate.size ? [50_000] : []), `${who}, ${second} ${turns} turns later`)
  }
})

test('Keep at the moment its wait runs out, while the call tick gives it up: what reached the slate is paid for', async () => {
  for (const [who, payer] of Object.entries(PAYERS)) {
    const w = await world(payer)
    const srv = w.server()
    await w.request(srv, { then: 'keep' })
    const planId = [...w.plans.keys()][0]
    w.at.now += KEEP_MS + MINUTE
    let landing
    // the tick has read that its wait is over, and is about to say so
    const ticking = w.server(async (_step, name, method, args) => { if (!landing && name === 'holds' && method === 'updateOne' && args[1].$set?.state === 'nothing') landing = await srv.plans.landing({ userId: 'u1', planId, shareId: 'board', mark: 'kept' }); return null })
    await ticking.bills.sweep()
    await landAndSettle(landing, () => srv.write('kept'), () => new Error('gone'))
    await w.later()
    assert.deepEqual(charged(w), owed(who, [50_000]), who)
  }
})

test('refused only because plans nobody used hold what is left: the words say so, with the way on; used up or running, they say that', async () => {
  // room for two waiting plans and no third
  const small = {
    'confirmed member': { agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, personMicrosPerDay: 200_000 } },
    Pro: { free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now', perPersonMicrosPerDay: 200_000, aiMicrosPerMonth: 5_000_000 } },
    'own balance': {},
  }
  const start = () => runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', estimateMicros: 120_000, whenMade: { keepMs: KEEP_MS } }, async () => { throw new Error('it started') }).catch((error) => error.message)
  for (const [who, settings] of Object.entries(small)) {
    const payer = { ...PAYERS[who], ...(who === 'own balance' && { wallet: { balanceMicros: 210_000, refundableMicros: 0 } }) }
    const planned = async () => { const w = await world(payer, { settings }); for (let i = 0; i < 2; i++) await w.request(w.server(), { then: 'keep', estimateMicros: 60_000 }); return w }
    let w = await planned()
    if (who === 'confirmed member') {
      // what they cost stays on a free person's day, used or not: never told that waiting brings it back
      const words = await start()
      assert.match(words, /^This needs more than is left of today's free agent use\./)
      await w.later()
      assert.equal(await start(), words)
    } else {
      assert.equal(await start(), WAITING_WORDS, who)
      // and once they are back, it starts
      await w.later()
      assert.equal(await start(), 'it started', who)
    }
    // spent, not waiting: the words are what they were
    w = await planned()
    for (const id of [...w.holds.keys()]) await w.bills.settle(id, true)
    assert.notEqual(await start(), WAITING_WORDS, `${who}: spent`)
    // held by one that runs
    w = await world(payer, { settings })
    let words = null
    await w.request(w.server(), { estimateMicros: 150_000, costs: [1_000], pause: async () => { words ??= await outsideOf(start) } })
    assert.notEqual(words, 'it started', `${who}: running`)
    assert.notEqual(words, WAITING_WORDS, `${who}: running`)
  }
  // the day's requests, all taken by plans that wait
  const w = await world(PAYERS.guest, { settings: { agentAllowance: { ...DEFAULT_AGENT_ALLOWANCE, guestPerDay: 2 } } })
  for (let i = 0; i < 2; i++) await w.request(w.server(), { then: 'keep' })
  assert.equal(await start(), WAITING_WORDS)
  await w.later()
  assert.equal(await start(), 'it started')
  // a run that needs more in the middle is told the same
  for (const [who, short] of [['Pro', 'waiting'], ['confirmed member', 'left']]) {
    const tight = await world(PAYERS[who], { settings: small[who] })
    for (let i = 0; i < 2; i++) await tight.request(tight.server(), { then: 'keep', estimateMicros: 60_000 })
    const raised = await runAIAction({ feature: 'infographic', kind: 'ai', userId: 'u1', estimateMicros: 20_000, ceilingMicros: 40_000, freeHoldMicros: 40_000, fitsHold: true, mostMicros: 2_000_000, whenMade: { keepMs: KEEP_MS } }, (action) => raiseAction(action, { wantMicros: 80_000, leastMicros: 80_000 }))
    assert.deepEqual(raised, { micros: 0, short }, who)
  }
})
/** A request of its own, outside the one this is called in. */
const outsideOf = (fn) => new Promise((resolve, reject) => { outside.push(() => fn().then(resolve, reject)) })
const outside = []
setInterval(() => { for (const fn of outside.splice(0)) fn() }, 1).unref()

// ---------- a real MongoDB ----------
test('on a real MongoDB: two servers settling at once, many opened at once, and a stopped server\'s bill', { skip: mongoUnavailable() }, async (t) => {
  const { holdAgentAllowance } = await import('../web/app/server/metering/agent-allowance.mjs')
  const { holdFree, holdWallet } = await import('../web/app/server/metering/holds.mjs')
  const { db, close } = await openDatabase('slatebox_when_made_')
  t.after(close)
  const coll = (name) => db.collection(name)
  await coll('events').createIndex({ ref: 1 }, { unique: true })
  let ids = 0, now = NOW
  const io = { get: (store, key) => coll(store).findOne({ _id: key }) }
  const insertEvent = (event) => coll('events').insertOne({ ...event }).then(() => true, (error) => { if (error?.code === 11000) return false; throw error })
  const servers = Array.from({ length: 2 }, () => createBills({ coll, insertEvent, newId: () => `bill${ids++}`, now: () => now, pauseMs: 1 }))
  const settings = settingsFor()
  const limit = { freePreviews: true, perPerson: 5, perAddress: 50, perPayer: 5 }
  const routes = {
    allowance: {
      terms: (id) => billTerms({ route: 'allowance', payer: { type: 'user', id }, feature: 'infographic', at: NOW, place: 'net', tier: 'guest', field: AGENT_FIELD, counted: true, guestShare: true, addressKey: `address:agent-guest:net:${DAY}` }),
      hold: (billIo, { keys }) => holdAgentAllowance(billIo, { tier: 'guest', perDay: 10, perAddress: 40, keys: { day: keys.day, global: keys.global, globalDay: keys.globalDay, address: keys.address }, ceilingMicros: 60_000, estimateMicros: 50_000, globalCap: 1e9, personMicrosPerDay: 600_000, cloudMicrosPerDay: 20_000_000, now }),
      read: async ({ keys }) => { const day = await io.get('counters', keys.day); return { charged: day.agentMicros || 0, uses: day[AGENT_FIELD] || 0, held: day.agentHeldMicros || 0 } },
    },
    free: {
      terms: (id) => billTerms({ route: 'free', payer: { type: 'user', id }, feature: 'infographic', at: NOW, draft: true, pro: true }),
      hold: (billIo, { keys }) => holdFree(billIo, { payerId: keys.day.split(':')[1], kind: 'ai', draftsPerDay: 100, estimateMicros: 50_000, ceilingMicros: 60_000, settings, now: NOW, enforceGlobal: false }),
      read: async ({ keys }) => { const [day, month] = [await io.get('counters', keys.day), await io.get('counters', keys.month)]; assert.equal(day.freeMicros || 0, month.aiMicros || 0); return { charged: day.freeMicros || 0, uses: day.aiActions || 0, held: (day.heldMicros || 0) + (month.heldAiMicros || 0) } },
    },
    balance: {
      terms: (id) => billTerms({ route: 'balance', payer: { type: 'user', id }, feature: 'infographic', at: NOW }),
      hold: async (billIo, { keys }) => holdWallet(billIo, { walletId: keys.wallet, estimateMicros: 50_000, ceilingMicros: 60_000, marginPercent: 5, now }),
      read: async ({ keys }) => { const wallet = await io.get('wallets', keys.wallet); const lines = await coll('ledger').find({ walletId: keys.wallet }).toArray(); const spent = 900_000 - wallet.balanceMicros; assert.equal(lines.reduce((n, line) => n - line.amountMicros, 0), spent); assert.equal(400_000 - wallet.refundableMicros, spent); return { charged: spent, uses: lines.length, held: wallet.heldMicros } },
    },
  }
  let cost = 0
  const open = async (srv, terms, route) => {
    const bill = await srv.open(io, terms, limit)
    const hold = await route.hold(bill.io, terms)
    assert.ok(hold.ok, hold.code)
    await bill.taken()
    for (const micros of [20_000, 30_000]) {
      cost += micros
      const ref = `ref${ids++}`
      const event = { ref, kind: 'ai', route: terms.route }
      const amounts = { costMicros: micros, chargeMicros: terms.route === 'balance' ? MARGIN(micros) : 0 }
      assert.equal(await bill.record(event, amounts, hold), true)
      assert.equal(await bill.record(event, amounts, hold), false, 'the same call again adds nothing')
    }
    return bill
  }
  for (const [name, route] of Object.entries(routes)) for (const end of ['made', 'nothing', 'stopped']) {
    const id = `${name}-${end}`
    if (name === 'balance') await coll('wallets').insertOne({ _id: `user:${id}`, balanceMicros: 900_000, refundableMicros: 400_000, heldMicros: 0 })
    const terms = route.terms(id)
    const bill = await open(servers[0], terms, route)
    if (end === 'stopped') { now += 4 * MINUTE; await Promise.all(servers.map((srv) => srv.sweep())) } else {
      if (end === 'made') await bill.park(KEEP_MS)
      await Promise.all([...servers, ...servers].map((srv) => srv.settle(bill.id, end === 'made')))
    }
    const owedNow = end === 'made' ? (name === 'balance' ? 52_500 : 50_000) : 0
    // (what made nothing stays on a free person's day, under its cap; their request comes back)
    assert.deepEqual(await route.read(terms), { charged: name === 'allowance' ? 50_000 : owedNow, uses: owedNow ? 1 : 0, held: 0 }, id)
    assert.equal(await coll('holds').countDocuments({}), 0, id)
    assert.equal(await coll('events').countDocuments({ billId: bill.id, route: 'absorbed' }), end === 'made' ? 0 : 2, id)
  }
  // ten previews at once for one person who pays: five are free, the rest are marked, and showing them is what charges them, once
  const ten = (terms) => Promise.all(Array.from({ length: 10 }, (_, i) => open(servers[i % 2], terms, routes.free)))
  const counted = async (id) => (({ unmade = 0, discarded = 0, unmadeRunning, failedInARow = 0 }) => ({ unmade, discarded, unmadeRunning, failedInARow }))(await io.get('counters', `user:${id}:unmade:${DAY}`))
  const terms = routes.free.terms('many')
  const all = await ten(terms)
  assert.equal(await coll('holds').countDocuments({ past: true }), 5)
  // and an eleventh has to wait: if they all came to nothing they would be ours
  assert.match((await servers[0].open(io, terms, limit)).refused, /^You have several infographics that are being made or wait to be kept\. Nothing was charged\. /)
  await Promise.all(all.map((bill) => bill.park(KEEP_MS)))
  const seen = await Promise.all(all.map((bill, i) => servers[(i + 1) % 2].shown(bill.id)))
  assert.equal(seen.filter((one) => one.past && one.route === 'free').length, 5)
  await Promise.all(all.flatMap((bill, i) => servers.map((srv) => srv.settle(bill.id, seen[i].past))))
  assert.deepEqual(await routes.free.read(terms), { charged: 5 * 50_000, uses: 5, held: 0 })
  assert.deepEqual(await counted('many'), { unmade: 0, discarded: 5, unmadeRunning: 0, failedInARow: 0 })
  assert.equal(await servers[0].shown(all[0].id), null, 'nothing waits any more')
  // ten failures at once: free, all of them, and each counted once in the row
  const failing = routes.free.terms('failing')
  const { error } = console
  console.error = () => {}
  try { await Promise.all((await ten(failing)).map((bill) => bill.settle(false))) } finally { console.error = error }
  assert.deepEqual(await routes.free.read(failing), { charged: 0, uses: 0, held: 0 })
  assert.deepEqual(await counted('failing'), { unmade: 10, discarded: 0, unmadeRunning: 0, failedInARow: 10 })
  assert.match((await servers[0].open(io, failing, limit)).refused, /^Slatebox couldn't make this one\. Nothing was charged\. Try again in a few minutes\.$/)
  assert.equal(await coll('holds').countDocuments({}), 0)
  // forty settled at one moment, on the same rows: none waits for another, and none is left for the call tick
  const crowd = await Promise.all(Array.from({ length: 40 }, (_, i) => open(servers[i % 2], routes.free.terms(`crowd${i % 10}`), routes.free)))
  assert.deepEqual(await Promise.all(crowd.map((bill) => bill.settle(false))), crowd.map(() => 'nothing'))
  assert.equal(await coll('holds').countDocuments({}), 0)
  // a server of the release before clears a wallet's held money while two plans wait
  await coll('wallets').insertOne({ _id: 'user:rolling', balanceMicros: 900_000, refundableMicros: 400_000, heldMicros: 0 })
  const rolling = routes.balance.terms('rolling')
  const before = await open(servers[0], rolling, routes.balance)
  await before.park(KEEP_MS)
  await coll('wallets').updateMany({}, { $set: { heldMicros: 0 } })
  const beside = await open(servers[1], rolling, routes.balance)
  await beside.park(KEEP_MS)
  await before.settle(false)
  assert.equal((await io.get('wallets', 'user:rolling')).heldMicros, 52_500, 'the other plan\'s, and never less')
  await beside.settle(false)
  assert.equal((await io.get('wallets', 'user:rolling')).heldMicros, 0)
  // Cloud's day: all of it, but what a balance paid for
  const cloudDay = await io.get('counters', `global:${DAY}`)
  // and what a paying person's made nothing of, which is absorbed (the two of the free allowance are not)
  assert.equal((cloudDay.freeMicros || 0) + (cloudDay.proMicros || 0) + cloudDay.unchargedMicros - 2 * 50_000, cost - 50_000)
  assert.ok(cloudDay.unmadeMicros > 0)
  assert.equal(cloudDay.absorbedMicros || 0, 0, 'none of it on the ceiling for failed attempts')
  assert.equal((await coll('counters').find({ bills: { $exists: true, $ne: [] } }).toArray()).length, 0)
})
