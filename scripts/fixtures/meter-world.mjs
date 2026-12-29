// An in-memory stand-in for the meter's Mongo glue: counters, events and wallets, with one
// awaited tick before every read and write so parallel requests interleave the way they do
// against a real database. The conditional update (incIf) checks and writes in one step,
// as Mongo's updateOne does. The meter itself is the real one (meter-core.mjs).
import { installMeter } from '../../web/app/server/metering/context.mjs'
import { DEFAULT_METERING, dayKey, monthKey } from '../../web/app/server/metering/policy.mjs'
import { emptyWallet } from '../../web/app/server/metering/ledger.mjs'
import { allowanceUsage } from '../../web/app/server/metering/allowance.mjs'
import { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE, agentUsage } from '../../web/app/server/metering/agent-allowance.mjs'
import { createBills } from '../../web/app/server/metering/when-made.mjs'
import { routeWithPlans } from '../../web/app/server/metering/waiting-plans.mjs'
import { createMemoryCollection } from '../fakes/mongo-memory.mjs'

export const NOW = Date.UTC(2026, 10, 19, 12)
const tick = () => new Promise(resolve => setImmediate(resolve))

// placeOf: what an address's counts are kept under (address-store.mjs); its bucket unless a test says.
// freeUsed: the free agent allowance is on, as on Slatebox Cloud, and the person's requests of today are used up (freeBefore: how many).
// team: a wallet for the person's team (org:t1). bills: what is charged only when something was made (when-made.mjs), on the
// same rows, each call one database command. fault(name, method): runs before each of them (it may throw, before or after
// the write: { after: error }). billsNow(): the bills of the server the running request is on, when a test has several
// (newServer(fault) → { bills, coll }). clock: the moment the meter reads (the personalization allowance's UTC day); NOW unless a test moves it.
export async function meterWorld({ keys = {}, wallet = null, globalMonth = 0, person = {}, address = null, settings = structuredClone(DEFAULT_METERING), clock = () => NOW, placeOf = undefined, team = null, madeCheck = undefined, fault = null, billClock = clock, makeError = undefined, billsNow = null, freeUsed = false } = {}) {
  const { createMeter } = await import('../../web/app/server/metering/meter-core.mjs')
  const { guardsPass, debitWithRelease } = await import('../../web/app/server/metering/holds.mjs')
  const stores = { counters: new Map(), wallets: new Map() }
  const events = new Map()
  const spends = new Map()
  if (wallet) stores.wallets.set('user:u1', { ...emptyWallet(), ...wallet })
  if (team) stores.wallets.set('org:t1', { ...emptyWallet(), ...team })
  const freeBefore = freeUsed ? (settings.agentAllowance || DEFAULT_AGENT_ALLOWANCE).memberPerDay : 0
  if (freeUsed) stores.counters.set(`user:u1:${dayKey(clock())}`, { [AGENT_FIELD]: freeBefore })
  stores.counters.set(`global:${monthKey(NOW)}`, { freeMicros: globalMonth })
  const add = (store, key, fields) => {
    const row = { ...(stores[store].get(key) || {}) }
    for (const [k, v] of Object.entries(fields)) row[k] = (row[k] || 0) + v
    stores[store].set(key, row)
  }
  let slateboxPaid = 0
  const io = {
    async get(store, key) { await tick(); const row = stores[store].get(key); return row ? { ...row } : null },
    async incIf(store, key, inc, guards) {
      await tick()
      const row = stores[store].get(key)
      if (!row && store === 'wallets') return false
      if (!guardsPass(row || {}, guards)) return false
      add(store, key, inc)
      return true
    },
    async add(store, key, fields) { await tick(); add(store, key, fields) },
    // record.mjs
    async insertEvent(event) { await tick(); if (events.has(event.ref)) return false; events.set(event.ref, event); return true },
    async inc(key, fields) { await tick(); add('counters', key, fields) },
    async debitWallet(walletId, chargeMicros, event, releaseChargeMicros = 0) {
      await tick()
      const w = stores.wallets.get(walletId) || { ...emptyWallet() }
      const out = debitWithRelease(w, chargeMicros, releaseChargeMicros)
      stores.wallets.set(walletId, out.wallet)
      if (out.debitedMicros) spends.set(event.ref, { walletId, debitedMicros: out.debitedMicros, refundableDeltaMicros: out.refundableDeltaMicros })
      return out
    },
    // nothing-made.mjs: a charge taken back, once, as meteor.js does it
    async takeEventBack(ref, now) {
      await tick()
      const event = events.get(ref)
      if (!event || !['free', 'balance'].includes(event.route)) return null
      events.set(ref, { ...event, absorbedFrom: event.route, route: 'absorbed', chargeMicros: 0, givenBack: now })
      return event
    },
    async creditBack(event) {
      await tick()
      const spent = spends.get(event.ref)
      if (!spent) return
      spends.delete(event.ref)
      const w = stores.wallets.get(spent.walletId)
      stores.wallets.set(spent.walletId, { ...w, balanceMicros: w.balanceMicros + spent.debitedMicros, refundableMicros: w.refundableMicros - spent.refundableDeltaMicros })
    },
  }
  const counter = key => stores.counters.get(key) || {}
  const usage = (id = 'u1') => {
    const m = counter(`user:${id}:${monthKey(clock())}`), d = counter(`user:${id}:${dayKey(clock())}`)
    return {
      aiActionsToday: d.aiActions || 0, freeMicrosToday: (d.freeMicros || 0) + (d.heldMicros || 0),
      aiMicrosMonth: (m.aiMicros || 0) + (m.heldAiMicros || 0), voiceMinutesMonth: m.voiceMinutes || 0, videoMinutesMonth: m.videoMinutes || 0,
      // as meteor.js usageFor reads it
      allowanceToday: allowanceUsage(d),
      // the free agent allowance today (agent-allowance.mjs agentUsage)
      agentToday: agentUsage(d),
      // all Slatebox staff's spend and holds this month (meteor.js staffMonthMicros, staff.mjs)
      staffMonthMicros: (counter(`staff:${monthKey(clock())}`).staffMicros || 0) + (counter(`staff:${monthKey(clock())}`).heldStaffMicros || 0),
    }
  }
  const spent = () => {
    const m = counter(`user:u1:${monthKey(NOW)}`), d = counter(`user:u1:${dayKey(NOW)}`)
    return { drafts: d.aiActions || 0, todayMicros: d.freeMicros || 0, monthMicros: m.aiMicros || 0, heldDay: d.heldMicros || 0, heldMonth: m.heldAiMicros || 0 }
  }
  // monthFreeMicros and todayFreeMicros are what meteor.js globalTotals gives the shared budget; the
  // rest is for tests (Pro credits and held amounts on the global keys)
  const global = () => {
    const m = counter(`global:${monthKey(NOW)}`), d = counter(`global:${dayKey(NOW)}`)
    return {
      monthFreeMicros: m.freeMicros || 0, todayFreeMicros: d.freeMicros || 0,
      monthProMicros: m.proMicros || 0, todayProMicros: d.proMicros || 0, heldMicros: m.heldMicros || 0, heldProMicros: m.heldProMicros || 0,
    }
  }
  let ids = 0
  // the meter's rows as MongoDB collections, for the bills
  const rows = { counters: stores.counters, wallets: stores.wallets, holds: new Map(), ledger: new Map(), plans: new Map(), events }
  const collections = Object.fromEntries(Object.entries(rows).map(([name, docs]) => [name, createMemoryCollection(name, docs)]))
  const collWith = fault => name => new Proxy(collections[name], {
    get(target, method) {
      if (typeof target[method] !== 'function') return target[method]
      return (...args) => {
        const run = () => { for (const [key, row] of rows[name]) row._id ??= key; return target[method](...args) }
        if (method === 'find') { const found = run(); return { toArray: async () => { await tick(); await fault?.(name, method); return found.toArray() } } }
        return (async () => {
          await tick()
          const wrong = await fault?.(name, method, args)
          const out = await run()
          if (wrong?.after) throw wrong.after
          if (wrong?.stop) return new Promise(() => {}) // written, and its server stopped
          return out
        })()
      }
    },
  })
  const newServer = (itsFault = fault) => {
    const coll = collWith(itsFault)
    const insertEvent = async event => {
      const wrong = await itsFault?.('events', 'insertEvent', [event])
      const fresh = await io.insertEvent(event)
      if (wrong?.after) throw wrong.after
      if (wrong?.stop) return new Promise(() => {})
      return fresh
    }
    return { coll, bills: createBills({ coll, insertEvent, newId: () => 'b' + ids++, now: billClock, madeCheck, pauseMs: 0 }) }
  }
  const newBills = () => newServer().bills
  const bills = newBills()
  // the meter's own reads of them, on the server the running request is on
  const theirs = name => (...args) => (billsNow?.() ?? bills)[name](...args)
  const meter = createMeter({
    enabled: () => true,
    io,
    bills: billsNow ? { open: theirs('open'), waitingOf: theirs('waitingOf') } : bills,
    settings: async () => settings,
    placeOf,
    ...(makeError && { makeError }),
    now: () => clock(),
    newId: () => 'a' + ids++,
    async decide(opts) {
      await tick()
      const id = opts.userId || 'u1'
      const w = stores.wallets.get('user:'+id)
      const decision = await routeWithPlans({
        kind: opts.kind, ...(team && { teamId: 't1' }), person: { id, anonymous: false, emailVerified: true, ...person }, keys: { personal: keys },
        usage: usage(id), wallets: { personal: w ? { ...w, recentTopUpMicros: 0 } : null, ...(stores.wallets.has('org:t1') && { team: { ...stores.wallets.get('org:t1'), recentTopUpMicros: 0 } }) }, global: (({ monthFreeMicros, todayFreeMicros }) => ({ monthFreeMicros, todayFreeMicros }))(global()),
        estimateMicros: opts.estimateMicros, countsAsDraft: opts.countsAsDraft, feature: opts.feature, settings, now: clock(),
        allowanceTaken: opts.allowanceTaken ?? null,
        // as meteor.js decide passes it: only server code sets it, for a paid plan's own feature
        planPaid: opts.planPaid === true,
        // it runs inside a free agent request that took one of today's
        inside: opts.inside === true, joined: opts.joined === true,
        // as meteor.js routeFor: refused only for what the person's plans hold
      }, () => bills.waitingOf(id), { day: dayKey(clock()), month: monthKey(clock()), shortMicros: opts.shortMicros })
      return { decision, userId: id, address: opts.address !== undefined ? opts.address : address }
    },
    async credentials() { return { provider: 'deepinfra', apiKey: 'person-key' } },
    onSpend({ costMicros, route: r, kind }) {
      // what the provider bills Slatebox, whatever the meter says
      if (r !== 'byok' || kind === 'imageSearch' || kind === 'imageGeneration') slateboxPaid += costMicros
    },
  })
  installMeter(meter)
  return { meter, bills, freeBefore, newBills, newServer, plans: rows.plans, holds: rows.holds, ledger: rows.ledger, io, stores, events, usage, spent, global, settings, wallet: () => stores.wallets.get('user:u1'), paid: () => slateboxPaid }
}
