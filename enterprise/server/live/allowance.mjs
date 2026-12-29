// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What listening may use, and when a session must stop. Every number comes from liveConfig
// (enterprise/live/config.mjs: settings.live and the administrator's stored overrides).
//
// Slatebox Cloud's paid plans carry a month of listening minutes (UTC calendar month):
//   Pro        allowances.proMinutesPerMonth, the person's own (live:user:<id>:<month>)
//   Education  allowances.educationMinutesPerMonth (null: Pro's), the person's own, like Pro
//   Business   allowances.businessMinutesPerSeatPerMonth × the team's seats, pooled for the team
//              (live:org:<id>:<month>); each member's share is noted beside it, never capped
//   Try        allowances.tryMinutes, a free account's one try (live:try:<id>), never given back: no month in
//              the key (the counter row is kept USAGE_KEEP_DAYS, store.mjs)
// A minute is taken before it is listened to (as voice/meter.mjs holds each minute), with one
// conditional update, so sessions running at once never pass the cap that each checked alone. An
// after-call import counts allowances.afterCallWeight of a minute for each minute of the meeting.
// 0 turns an allowance off: that plan gets no listening minutes.
//
// The Cloud-wide daily budget: what listening and building cost Slatebox that day (live:global:<day>,
// micro-dollars) against dailyBudgetMicros. Once it is reached no new session starts; running
// sessions go on. The administrator's hold: 'new-sessions' refuses new sessions; 'all' also closes
// every running session at the end of its current minute, with reason 'budget'. A self-hosted
// server counts no minutes and has no budget (its administrator pays its own provider); the hold
// still works there.
//
// Per session: sessionMinutes at most, and an idle stop after idleMinutes with no speech. Sessions
// at once per server (perPod) and per person (perPerson) are the socket's (socketLimits).
//
// io: store.mjs createLiveUsageIo ({ get, incIf, add }). Pure apart from io.
import { dayKey, monthKey } from '/server/metering/policy.mjs'

export const MILLI = 1000
export const CLOSE_REASONS = Object.freeze(['budget', 'allowance', 'session-limit', 'idle'])

export const usageKeys = Object.freeze({
  user: (userId, now) => `live:user:${userId}:${monthKey(now)}`,
  org: (teamId, now) => `live:org:${teamId}:${monthKey(now)}`,
  global: (now) => `live:global:${dayKey(now)}`,
  try: (userId) => `live:try:${userId}`,
})

const toMilli = (minutes) => Math.max(0, Math.round(Number(minutes) * MILLI))
const minutesOf = (milli) => Math.floor((Number(milli) || 0) / MILLI)

/**
 * The counter a person's listening draws on, from liveAccess's answer.
 * → { metered: false } (self-host) | { metered: true, plan, key, cap (minutes), personKey } | null (no access)
 */
export function allowanceFor({ access, userId, config, now = Date.now() }) {
  if (!access?.on) return null
  const { allowances } = config
  if (access.plan === 'pro') return { metered: true, plan: 'pro', key: usageKeys.user(userId, now), cap: allowances.proMinutesPerMonth, personKey: null }
  if (access.plan === 'education') return { metered: true, plan: 'education', key: usageKeys.user(userId, now), cap: allowances.educationMinutesPerMonth ?? allowances.proMinutesPerMonth, personKey: null }
  if (access.plan === 'try') return { metered: true, plan: 'try', key: usageKeys.try(userId), cap: allowances.tryMinutes, personKey: null }
  if (access.plan === 'business') {
    const seats = Math.max(1, Math.floor(Number(access.pool?.members) || 1))
    return { metered: true, plan: 'business', key: usageKeys.org(access.pool.id, now), cap: allowances.businessMinutesPerSeatPerMonth * seats, personKey: usageKeys.user(userId, now) }
  }
  return { metered: false, plan: access.plan }
}

/**
 * Takes `minutes` (default one, or an after-call import's weighted minutes) from the counter, all or
 * nothing, with one conditional update. The cap is in minutes; 0 turns the allowance off.
 * → { ok: true, usedMinutes, leftMinutes } | { ok: false, code: 'allowance-off' | 'allowance-used' }
 */
export async function takeMinute(io, { key, cap, minutes = 1, personKey = null, now = Date.now() }) {
  const capMilli = toMilli(cap)
  if (capMilli <= 0) return { ok: false, code: 'allowance-off' }
  const units = toMilli(minutes)
  if (units > capMilli) return { ok: false, code: 'allowance-used' }
  // nothing to count (an after-call weight of 0): the counter as it is
  if (units > 0) {
    const ok = await io.incIf(key, { milli: units }, { field: 'milli', max: capMilli - units }, now)
    if (!ok) return { ok: false, code: 'allowance-used' }
    if (personKey) await io.add(personKey, { pooledMilli: units }, now)
  }
  const doc = (await io.get(key)) || {}
  const used = Math.min(capMilli, doc.milli || 0)
  return { ok: true, usedMinutes: used / MILLI, leftMinutes: minutesOf(capMilli - used) }
}

/** What an after-call import of a `minutes`-long meeting counts against the allowance. */
export const afterCallMinutes = (minutes, config) => Math.max(0, Number(minutes) || 0) * config.allowances.afterCallWeight

/**
 * The month so far: → { metered: false } | { metered: true, plan, minutesPerMonth, minutesUsed,
 * minutesLeft, yourMinutes } (yourMinutes: a Business member's own share of the team's)
 */
export async function monthUsage(io, allowance) {
  if (!allowance) return null
  if (!allowance.metered) return { metered: false, plan: allowance.plan }
  const [doc, person] = await Promise.all([io.get(allowance.key), allowance.personKey ? io.get(allowance.personKey) : null])
  const usedMilli = Math.min(toMilli(allowance.cap), doc?.milli || 0)
  return {
    metered: true,
    plan: allowance.plan,
    minutesPerMonth: allowance.cap,
    minutesUsed: minutesOf(usedMilli),
    minutesLeft: minutesOf(toMilli(allowance.cap) - usedMilli),
    yourMinutes: minutesOf(allowance.personKey ? person?.pooledMilli : usedMilli),
  }
}

/** What Live has cost Slatebox Cloud today. → { spentMicros, budgetMicros, reached } */
export async function budgetState(io, { config, now = Date.now() }) {
  const doc = (await io.get(usageKeys.global(now))) || {}
  const spentMicros = doc.micros || 0
  return { spentMicros, budgetMicros: config.dailyBudgetMicros, reached: spentMicros >= config.dailyBudgetMicros }
}

/** Adds what a minute of listening or a fold cost to today's Cloud-wide total (after it was spent). */
export async function spendBudget(io, { micros, now = Date.now() }) {
  const amount = Math.max(0, Math.round(Number(micros) || 0))
  if (amount) await io.add(usageKeys.global(now), { micros: amount }, now)
  return amount
}

/**
 * Whether a new session may start: the administrator's hold, Cloud's daily budget, and at least one
 * minute left on the allowance (taken by the session's first nextMinute, not here). running: a
 * session that is already running carries on at another server (a move, a reload, a Zoom pause):
 * only the 'all' hold and the allowance stop it, as at its minute boundaries.
 * → { ok: true } | { ok: false, code: 'held' | 'budget' | 'allowance-off' | 'allowance-used' }
 */
export async function admitSession(io, { allowance, config, cloud, now = Date.now(), running = false }) {
  if (config.hold === 'all' || (config.hold !== 'none' && !running)) return { ok: false, code: 'held' }
  if (cloud && !running && (await budgetState(io, { config, now })).reached) return { ok: false, code: 'budget' }
  if (allowance?.metered) {
    if (toMilli(allowance.cap) <= 0) return { ok: false, code: 'allowance-off' }
    const used = (await io.get(allowance.key))?.milli || 0
    if (toMilli(allowance.cap) - used < MILLI) return { ok: false, code: 'allowance-used' }
  }
  return { ok: true }
}

/**
 * Whose hours a person listens on, now: the first of their Business seats (entitlement.mjs liveAccess, its pools in order)
 * that has some left, else the first. live.open and live.status both ask this, so what the page says and what Start does are
 * one answer. → { access, allowance, admitted (admitSession's answer) }
 */
export async function admitSeat(io, { access, pools = null, userId, config, cloud, now = Date.now(), running = false }) {
  const on = async (one) => {
    const allowance = allowanceFor({ access: one, userId, config, now })
    return { access: one, allowance, admitted: await admitSession(io, { allowance, config, cloud, now, running }) }
  }
  const first = await on(access)
  for (const pool of access.plan === 'business' && pools ? pools : []) {
    if (first.admitted.ok || first.admitted.code !== 'allowance-used') break
    if (pool.id === access.pool?.id) continue
    const next = await on({ ...access, pool: { id: pool.id, members: pool.members } })
    if (next.admitted.ok) return next
  }
  return first
}

/**
 * At each minute boundary of a running session (and at its start): close it under the 'all' hold,
 * else take the next minute.
 * → { ok: true, leftMinutes } | { ok: false, close: 'budget' | 'allowance' }
 */
export async function nextMinute(io, { allowance, config, now = Date.now() }) {
  if (config.hold === 'all') return { ok: false, close: 'budget' }
  if (!allowance?.metered) return { ok: true, leftMinutes: null }
  const taken = await takeMinute(io, { key: allowance.key, cap: allowance.cap, personKey: allowance.personKey, now })
  return taken.ok ? { ok: true, leftMinutes: taken.leftMinutes } : { ok: false, close: 'allowance' }
}

/**
 * Whether a session must stop for its own limits. startedAt, lastSpeechAt: ms (lastSpeechAt null:
 * nothing said yet, counted from the start). → null | 'session-limit' | 'idle'
 */
export function sessionStop({ startedAt, lastSpeechAt = null, now = Date.now(), limits }) {
  if (now - startedAt >= limits.sessionMinutes * 60_000) return 'session-limit'
  if (now - (lastSpeechAt ?? startedAt) >= limits.idleMinutes * 60_000) return 'idle'
  return null
}

/** The listen-only socket's limits (api.addSocket perPod and perPerson), read fresh from the config. */
export const socketLimits = (config) => ({ perPod: () => config().limits.perPod, perPerson: () => config().limits.perPerson })
