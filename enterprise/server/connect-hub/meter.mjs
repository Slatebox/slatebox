// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The 'connect' meter route: what a paired install's agent requests and listening minutes cost, paid
// by the Cloud team the install is paired with (payer { type: 'team', id: orgId }), on the app's own
// meter stores (web/app/server/metering: MeterTotals counters, Wallets, MeterEvents) through the same
// io the holds use (holds.mjs, record.mjs).
//
// Before each request (or listening minute) the most it may spend is held, in this order:
//   1. the caps: the team's daily ceiling (set by its admin, else teamMicrosPerDay: no team goes
//      without one), this server's share of it, and Cloud's own daily ceiling for all of Connect
//      (cloudMicrosPerDay); any one full → connect_cap. Staff hear once a day when Cloud's own day
//      passes cloudDayAlertPercent.
//   2. the team's shared pool this month (org:<team>:<month>, web/app/server/metering/pool.mjs): agent
//      requests from its agent allowance (aiMicros), listening minutes from its voice minutes
//      (voiceMinutes), the same fields record.mjs uses, else
//   3. the team's balance (wallet org:<team>, with the balance margin), else
//   → plan_required
// After it, the cost is recorded once (a MeterEvent, route 'connect', with the server, the
// pseudonymous person and the surface; never a prompt) and whatever was not spent is released. The
// hold is the most one request or minute can cost: a cost above it is recorded at the hold, so no cap
// is ever passed (the relay sizes the hold from the request, relay/models.mjs).
// Distinct people a month are counted, not invoiced (owner, 2026-11-30: seats or usage is undecided).
import { CONNECT_LIMITS } from '/imports/api/common/connect-protocol.mjs'
import { holdWallet } from '/server/metering/holds.mjs'
import { dayKey, monthKey } from '/server/metering/policy.mjs'
import { meterAmounts } from '/server/metering/prices.mjs'

const refuse = (code) => ({ ok: false, code })
export const teamDayKey = (orgId, now) => `connect:org:${orgId}:${dayKey(now)}`
export const installDayKey = (installId, now) => `connect:install:${installId}:${dayKey(now)}`
export const globalDayKey = (now) => `connect:global:${dayKey(now)}`
export const installMonthKey = (installId, now) => `connect:install:${installId}:${monthKey(now)}`
export const poolKey = (orgId, now) => `org:${orgId}:${monthKey(now)}`
export const globalAlertKey = (now) => `connect:global-alert:${dayKey(now)}`

/**
 * @param {object} deps
 * @param {object} deps.io   the meter's io: get, incIf, add, insertEvent, debitWallet (metering/meteor.js usageIo)
 * @param {(orgId: string) => Promise<{ aiMicrosPerMonth: number, voiceMinutesPerMonth?: number } | null>} deps.poolFor  the team's Business pool this month
 * @param {() => Promise<{ cloudMicrosPerDay: number, teamMicrosPerDay?: number, marginPercent: number }>} deps.policy
 *   teamMicrosPerDay: the ceiling for a team that has not set its own (CONNECT_LIMITS.teamMicrosPerDayDefault)
 * @param {(orgId: string) => Promise<number|null>} deps.teamDailyMicros   the team admin's daily ceiling (null: none)
 * @param {(text: string) => void} [deps.alert]   staff
 */
export function createConnectMeter({ io, poolFor, policy, teamDailyMicros = async () => null, alert = () => {}, now = Date.now }) {
  async function capSteps(orgId, install, amount, at) {
    const { cloudMicrosPerDay, teamMicrosPerDay = CONNECT_LIMITS.teamMicrosPerDayDefault } = await policy()
    const own = await teamDailyMicros(orgId)
    const team = own !== null ? own : Number.isFinite(teamMicrosPerDay) ? teamMicrosPerDay : null
    const share = install.limits?.sharePercent
    const installCap = Number.isInteger(install.limits?.dailyMicros) ? install.limits.dailyMicros : team !== null && Number.isInteger(share) ? Math.floor((team * share) / 100) : null
    const steps = []
    if (Number.isFinite(cloudMicrosPerDay)) steps.push([globalDayKey(at), cloudMicrosPerDay])
    if (team !== null && Number.isFinite(team)) steps.push([teamDayKey(orgId, at), team])
    if (installCap !== null) steps.push([installDayKey(install._id, at), installCap])
    // unbounded keys still count, so the admin pages read the day's use
    if (team === null) steps.push([teamDayKey(orgId, at), Infinity])
    if (installCap === null) steps.push([installDayKey(install._id, at), Infinity])
    return steps.map(([key, max]) => ['counters', key, { heldMicros: amount }, Number.isFinite(max) ? [{ sum: { micros: 1, heldMicros: 1 }, max: max - amount }] : []])
  }

  async function applyAll(steps, at) {
    const done = []
    for (const [store, key, inc, guards] of steps) {
      if (!(await io.incIf(store, key, inc, guards, at))) {
        for (const [s, k, i] of done.reverse()) await io.add(s, k, Object.fromEntries(Object.entries(i).map(([f, v]) => [f, -v])), at)
        return null
      }
      done.push([store, key, inc])
    }
    return done
  }

  // Staff hear once a day when Cloud's own day for Connect is cloudDayAlertPercent full.
  async function watchCloudDay(at) {
    const { cloudMicrosPerDay } = await policy()
    if (!Number.isFinite(cloudMicrosPerDay) || cloudMicrosPerDay <= 0) return
    const day = (await io.get('counters', globalDayKey(at))) || {}
    if ((day.micros || 0) + (day.heldMicros || 0) < (cloudMicrosPerDay * CONNECT_LIMITS.cloudDayAlertPercent) / 100) return
    if (await io.incIf('counters', globalAlertKey(at), { sent: 1 }, [{ absent: 'sent' }], at))
      alert(`Slatebox Cloud Connect has used ${CONNECT_LIMITS.cloudDayAlertPercent}% of Cloud's own day (${cloudMicrosPerDay} micros) for all teams.`)
  }

  /**
   * Holds up to ceilingMicros for one request (kind 'ai') or one listening minute (kind 'listen').
   * → { ok: true, route: 'pool'|'balance', orgId, installId, holdMicros, caps, ... } | { ok: false, code: 'connect_cap'|'plan_required' }
   */
  async function hold({ orgId, install, estimateMicros, ceilingMicros, kind = 'ai' }) {
    const at = now()
    const amount = Math.max(1, Math.ceil(ceilingMicros))
    const caps = await applyAll(await capSteps(orgId, install, amount, at), at)
    if (!caps) return refuse('connect_cap')
    await watchCloudDay(at).catch(() => {})
    const undoCaps = async () => {
      for (const [s, k, i] of caps) await io.add(s, k, { heldMicros: -i.heldMicros }, at)
    }
    const pool = await poolFor(orgId)
    const key = poolKey(orgId, at)
    if (kind === 'listen') {
      // a minute from the team's voice minutes
      if (pool && Number.isFinite(pool.voiceMinutesPerMonth) && pool.voiceMinutesPerMonth > 0
        && (await io.incIf('counters', key, { heldVoiceMinutes: 1 }, [{ sum: { voiceMinutes: 1, heldVoiceMinutes: 1 }, max: pool.voiceMinutesPerMonth - 1 }], at)))
        return { ok: true, route: 'pool', kind, orgId, installId: install._id, holdMicros: amount, leftMicros: amount, poolKey: key, poolField: 'voiceMinutes', caps, at }
    } else if (pool && Number.isFinite(pool.aiMicrosPerMonth) && pool.aiMicrosPerMonth > 0
      && (await io.incIf('counters', key, { heldAiMicros: amount }, [{ sum: { aiMicros: 1, heldAiMicros: 1 }, max: pool.aiMicrosPerMonth - amount }], at))) {
      return { ok: true, route: 'pool', kind, orgId, installId: install._id, holdMicros: amount, leftMicros: amount, poolKey: key, poolField: 'aiMicros', caps, at }
    }
    const { marginPercent } = await policy()
    const wallet = await holdWallet(io, { walletId: `org:${orgId}`, estimateMicros: Math.max(1, estimateMicros), ceilingMicros: amount, marginPercent, now: at })
    if (wallet.ok) return { ok: true, route: 'balance', kind, orgId, installId: install._id, holdMicros: amount, leftMicros: amount, wallet, caps, at }
    await undoCaps()
    return refuse('plan_required')
  }

  // What a pool hold gives back, and what it records as used.
  const poolRelease = (held) => (held.poolField === 'voiceMinutes' ? { heldVoiceMinutes: -1 } : { heldAiMicros: -held.holdMicros })
  const poolUse = (held, spent, units) => (held.poolField === 'voiceMinutes' ? { voiceMinutes: units ?? 1, heldVoiceMinutes: -1 } : { aiMicros: spent, heldAiMicros: -held.holdMicros })

  /**
   * Records what one request or minute cost and releases the rest of its hold (once).
   * usage: { ref, kind: 'ai'|'listen', surface, subject, units, costMicros, model? }
   */
  async function settle(held, usage) {
    if (!held?.ok || held.settled) return null
    held.settled = true
    const at = now()
    const { marginPercent } = await policy()
    const route = held.route === 'balance' ? 'balance' : 'plan'
    // never more than was held: the hold is the most it may cost, so no cap is ever passed
    const amounts = meterAmounts({ costMicros: Math.min(held.holdMicros, Math.max(0, Math.ceil(usage.costMicros || 0))), route, marginPercent })
    const event = {
      ref: usage.ref, payerType: 'team', payerId: held.orgId, actorId: null, kind: usage.kind, route: 'connect', via: held.route,
      feature: usage.surface, model: usage.model ?? null, units: usage.units ?? 1,
      costMicros: amounts.costMicros, chargeMicros: amounts.chargeMicros,
      installId: held.installId, subject: usage.subject || null, month: monthKey(at), day: dayKey(at), created: at,
    }
    const fresh = await io.insertEvent(event)
    const spent = fresh ? amounts.costMicros : 0
    const fromHold = Math.min(spent, held.holdMicros)
    for (const [, key] of held.caps) await io.add('counters', key, { micros: spent, heldMicros: -held.holdMicros }, at)
    if (held.route === 'pool') await io.add('counters', held.poolKey, fresh ? poolUse(held, spent, usage.units) : poolRelease(held), at)
    else {
      const release = held.wallet.holdChargeMicros
      if (fresh) await io.debitWallet(held.wallet.walletId, amounts.chargeMicros, event, release)
      else await io.add('wallets', held.wallet.walletId, { heldMicros: -release }, at)
    }
    // the month's use per server, for both admin pages (and distinct people, counted not invoiced)
    if (fresh) await io.add('counters', installMonthKey(held.installId, at), { micros: spent, ...(usage.kind === 'listen' ? { minutes: usage.units ?? 1 } : { requests: 1 }), ...(usage.subject && { [`subjects.${usage.subject}`]: 1 }) }, at)
    held.leftMicros = 0
    return { costMicros: spent, chargeMicros: amounts.chargeMicros, fromHold }
  }

  /** A hold nothing was spent from (a refused or failed request). */
  async function release(held) {
    if (!held?.ok || held.settled) return
    held.settled = true
    for (const [, key] of held.caps) await io.add('counters', key, { heldMicros: -held.holdMicros }, held.at)
    if (held.route === 'pool') await io.add('counters', held.poolKey, poolRelease(held), held.at)
    else await io.add('wallets', held.wallet.walletId, { heldMicros: -held.wallet.holdChargeMicros }, held.at)
  }

  /** This month's use for one server: { minutes, requests, micros, people }. */
  async function usage(installId) {
    const doc = (await io.get('counters', installMonthKey(installId, now()))) || {}
    return { minutes: doc.minutes || 0, requests: doc.requests || 0, micros: doc.micros || 0, people: doc.subjects ? Object.keys(doc.subjects).length : 0 }
  }

  return { hold, settle, release, usage }
}

/** An in-memory io with the meter's shape (tests): counters, wallets, events. */
export function memoryMeterIo() {
  const counters = new Map()
  const wallets = new Map()
  const events = []
  const storeOf = (store) => (store === 'wallets' ? wallets : counters)
  const passes = (doc, guards = []) => guards.every((guard) => {
    if (guard.absent) return doc[guard.absent] === undefined || doc[guard.absent] === null
    if (guard.notTrue) return doc[guard.notTrue] !== true
    return Object.entries(guard.sum).reduce((total, [field, weight]) => total + weight * (doc[field] || 0), 0) <= guard.max
  })
  const inc = (doc, fields) => {
    for (const [path, value] of Object.entries(fields)) {
      const parts = path.split('.')
      let at = doc
      for (const part of parts.slice(0, -1)) at = at[part] ||= {}
      at[parts.at(-1)] = (at[parts.at(-1)] || 0) + value
    }
  }
  return {
    counters, wallets, events,
    async get(store, key) {
      const doc = storeOf(store).get(key)
      return doc ? structuredClone(doc) : null
    },
    async incIf(store, key, fields, guards) {
      const map = storeOf(store)
      if (!map.has(key)) {
        if (store === 'wallets') return false
        map.set(key, { _id: key })
      }
      const doc = map.get(key)
      if (!passes(doc, guards)) return false
      inc(doc, fields)
      return true
    },
    async add(store, key, fields) {
      const map = storeOf(store)
      if (!map.has(key)) {
        if (store === 'wallets') return
        map.set(key, { _id: key })
      }
      inc(map.get(key), fields)
    },
    async insertEvent(event) {
      if (events.some((e) => e.ref === event.ref)) return false
      events.push(structuredClone(event))
      return true
    },
    async debitWallet(walletId, chargeMicros, event, releaseMicros = 0) {
      const wallet = wallets.get(walletId)
      if (!wallet) return { debitedMicros: 0 }
      const debited = Math.min(chargeMicros, wallet.balanceMicros || 0)
      wallet.balanceMicros = (wallet.balanceMicros || 0) - debited
      wallet.heldMicros = Math.max(0, (wallet.heldMicros || 0) - releaseMicros)
      return { debitedMicros: debited }
    },
  }
}
