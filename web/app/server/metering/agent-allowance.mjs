// The free agent allowance (owner, 2026-11-30: "yes free agent allowance for everyone"). On Slatebox
// Cloud Pro is needed from the first day (proRequiredFrom 'now'), so a guest or a brand-new member could
// not ask the agent anything without Pro, a balance or an own key, and confirming an email unlocked
// nothing. Now everyone without included credits gets a few agent requests a day on Slatebox's own
// models, paid by Slatebox: a guest a few, a member who saved their work a few more, a member who
// confirmed their email more again. Past it the meter applies unchanged (Pro, a balance, an own key).
//
// What it pays for: asking the agent on a slate (the conversation, its drafts and edits), drawing on
// the canvas, board drafts and the lane and map conversations, and custom shapes (AGENT_FEATURES).
// Not: talking by voice, images, presentations (they have their own free plan), library review,
// outside agents and recipes, and never Slatebox Live (its listening and building are a paid plan's
// own features, policy.mjs PLAN_PAID_FEATURES). Self-host has no meter, so none of this runs there.
//
// Bounds, each kept with one conditional update so requests at the same moment cannot pass them:
// - uses a day per person (by tier), on the person's day row (`allowance_agent`, UTC day);
// - uses a day per network address: guests and unconfirmed members share one count per address
//   (`address:agent-guest:<bucket>:<day>`), confirmed members another (`address:agent:<bucket>:<day>`),
//   so making more guest or throwaway accounts in one place gets no more; with no caller's address
//   known, a guest or an unconfirmed member gets none (guest accounts cost nothing to make);
// - what one person's free agent requests may cost a day (`personMicrosPerDay`, the meter's own unit:
//   micro-dollars of provider cost), on the person's day row (`agentMicros` spent, `agentHeldMicros` held);
// - what all free agent requests on Slatebox Cloud may cost a day (`cloudMicrosPerDay`), on the global
//   day row (`global:<day>`, the same fields): the safety valve;
// - and the shared budget's month, as every free use (its AI pause stops it).
//
// Pure apart from the injected io (holds.mjs's: get, incIf, add); tested with an in-memory store
// (scripts/meter-agent-allowance.test.mjs).
import { proPriceWords } from '../../imports/api/pro/prices.mjs'

// The meter features it pays for (ai-control/catalogue.mjs meterFeatures): the conversation on a
// slate and its routing ('welcome'), its drafts ('generation'), the canvas conversation, the agent on
// a note and board drafts ('workshop'), the lane and map conversations, and custom shapes.
export const AGENT_FEATURES = Object.freeze(['welcome', 'generation', 'workshop', 'lane-chat', 'map-chat', 'shape'])

// The one place the defaults live. The operator changes them with settings.metering.agentAllowance
// (checked at start) and an administrator in Admin → AI control → Free agent allowance (stored in the
// meter's settings document, which wins). Uses are whole agent requests; amounts are micro-dollars.
export const DEFAULT_AGENT_ALLOWANCE = Object.freeze({
  // a guest (no saved account): enough for a first slate and a couple of changes
  guestPerDay: 5,
  // a member who saved their work and has not confirmed their email yet: saving gives a few more at
  // once, so the request a guest saved their work for runs
  unconfirmedPerDay: 8,
  // a member with a confirmed email
  memberPerDay: 15,
  // all guests and unconfirmed members behind one network address together, a day (a household, an office)
  guestPerAddressPerDay: 20,
  // all confirmed members behind one network address together, a day (five people's worth)
  memberPerAddressPerDay: 75,
  // the most one person's free agent requests may cost Slatebox a day: $0.15
  personMicrosPerDay: 150_000,
  // the most all free agent requests on Slatebox Cloud may cost a day: $20 (about $600 a month at most,
  // inside the shared budget's $1,000)
  cloudMicrosPerDay: 20_000_000,
})

const LIMITS = Object.freeze({
  guestPerDay: 1000, unconfirmedPerDay: 1000, memberPerDay: 1000, guestPerAddressPerDay: 100_000, memberPerAddressPerDay: 100_000,
  personMicrosPerDay: 100_000_000, cloudMicrosPerDay: 100_000_000_000,
})

// The counter field on the person's day and the address's day: no dots, one count for every agent feature.
export const AGENT_FIELD = 'allowance_agent'
// Below this many left, a slate's conversation says how many are left (openai.js).
export const AGENT_LOW_NOTICE = 2

/**
 * The allowance as stored or deployed, checked: only the keys above, each a whole number from 0 (off)
 * to its limit. Throws for anything else (a deploy value stops the start).
 */
export function checkAgentAllowance(value, where = 'metering.agentAllowance') {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`settings ${where} is an object, e.g. ${JSON.stringify({ guestPerDay: DEFAULT_AGENT_ALLOWANCE.guestPerDay, memberPerDay: DEFAULT_AGENT_ALLOWANCE.memberPerDay })}.`)
  const out = {}
  for (const [key, n] of Object.entries(value)) {
    if (key.startsWith('//')) continue
    if (!Object.hasOwn(DEFAULT_AGENT_ALLOWANCE, key)) throw new Error(`settings ${where} names ${JSON.stringify(key)}; it can name ${Object.keys(DEFAULT_AGENT_ALLOWANCE).map(k => JSON.stringify(k)).join(', ')}.`)
    if (!Number.isInteger(n) || n < 0 || n > LIMITS[key]) throw new Error(`settings ${where}.${key} is a whole number, 0 to ${LIMITS[key]}.`)
    out[key] = n
  }
  return out
}

// A stored value is read on every request, so a wrong entry there is left out (the deploy value or the default stands).
function storedAgentAllowance(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out = {}
  for (const [key, n] of Object.entries(value)) {
    try { Object.assign(out, checkAgentAllowance({ [key]: n }, 'stored')) } catch { /* left out */ }
  }
  return out
}

/** The allowance in force: the defaults, then the deploy settings (checked), then what an administrator stored. */
export function resolveAgentAllowance({ deploy, stored } = {}) {
  return Object.freeze({ ...DEFAULT_AGENT_ALLOWANCE, ...checkAgentAllowance(deploy), ...storedAgentAllowance(stored) })
}

// Who it is for: a guest, a person without the included amount (no Pro where Pro is needed), and a person
// whose email is not confirmed (no included amount until they confirm), unless they hold Pro.
const withoutIncluded = person => person.anonymous === true || person.included === false || (!person.emailVerified && person.pro !== true)

/** Which allowance a person has: 'guest', 'unconfirmed' (saved, email not confirmed) or 'member'. */
export const agentTier = person => (person?.anonymous ? 'guest' : person?.emailVerified ? 'member' : 'unconfirmed')
const PER_DAY_KEY = Object.freeze({ guest: 'guestPerDay', unconfirmed: 'unconfirmedPerDay', member: 'memberPerDay' })
// guests and unconfirmed members share one count per address; confirmed members have their own
const sharesGuestCount = tier => tier !== 'member'

/**
 * Uses a day for this tier. From the shared budget's smaller-drafts stage (smallerAiAt) it shrinks in
 * the same proportion as free drafts do, never below 1 (as the personalization allowance does).
 */
export function agentPerDay(tier, settings, level = 0) {
  const allowance = settings?.agentAllowance || DEFAULT_AGENT_ALLOWANCE
  const perDay = allowance[PER_DAY_KEY[tier]] ?? 0
  if (!Number.isInteger(perDay) || perDay <= 0) return 0
  const budget = settings?.budget, full = settings?.free?.aiActionsPerDay
  if (budget && level >= budget.smallerAiAt && full > 0 && budget.reducedAiActionsPerDay < full) {
    return Math.max(1, Math.floor(perDay * Math.max(0, budget.reducedAiActionsPerDay) / full))
  }
  return perDay
}

/** Uses a day for one network address, for this tier's count. */
export const agentPerAddress = (tier, settings) => {
  const allowance = settings?.agentAllowance || DEFAULT_AGENT_ALLOWANCE
  return allowance[sharesGuestCount(tier) ? 'guestPerAddressPerDay' : 'memberPerAddressPerDay'] ?? 0
}

/** The address counter key for this tier, or null without a usable address bucket. */
export const agentAddressKey = (tier, bucket, day) => (bucket ? `address:${sharesGuestCount(tier) ? 'agent-guest' : 'agent'}:${bucket}:${day}` : null)

/** Today's agent allowance on a person's day row (MeterTotals `user:<id>:<UTC day>`). */
export const agentUsage = (day = {}) => ({ uses: day[AGENT_FIELD] || 0, micros: (day.agentMicros || 0) + (day.agentHeldMicros || 0) })

/**
 * Whether the agent allowance is about this request, and if so whether it serves it.
 * Only for an AI request of an agent feature, from a guest, a person without the included amount
 * (no Pro where Pro is needed: person.included === false) or with an unconfirmed email (withoutIncluded). An own key that serves it is decided before
 * this (policy.mjs route). taken: why the hold was refused (meter-core.mjs): 'used-up', 'address',
 * 'person', 'cloud', 'paused' or 'no-address'.
 * → null | { ok: true, tier, perDay, perAddress, left, counts }
 *   | { ok: false, tier, perDay, usedUp?: true, reason?: 'address' | 'cloud' | 'paused' | 'stopped' | 'no-address' | 'person' }
 */
export function agentAllowanceCheck({ kind, feature, person, usage = {}, settings, level = 0, taken = null, countsAsDraft = true }) {
  if (kind !== 'ai' || !person || !AGENT_FEATURES.includes(feature) || !withoutIncluded(person)) return null
  const tier = agentTier(person)
  const perDay = agentPerDay(tier, settings, level)
  // turned off for this tier: the meter decides as it did before the allowance
  if (!perDay) return null
  const perAddress = agentPerAddress(tier, settings)
  const used = usage.agentToday?.uses || 0
  const base = { ok: false, tier, perDay }
  if (person.freeStopped === true) return { ...base, reason: 'stopped' }
  if (taken === 'no-address') return { ...base, reason: 'no-address' }
  if (level >= settings.budget.pauseAiAt || taken === 'paused') return { ...base, reason: 'paused' }
  if (taken === 'cloud') return { ...base, reason: 'cloud' }
  if (taken === 'address' || (sharesGuestCount(tier) && !(perAddress > 0))) return { ...base, reason: 'address' }
  if (taken === 'person') return { ...base, usedUp: true, reason: 'person' }
  if (taken === 'used-up' || used >= perDay) return { ...base, usedUp: true }
  return { ok: true, tier, perDay, perAddress, left: perDay - used, counts: countsAsDraft !== false }
}

// ---------- the words ----------
const PRO_MONTH = proPriceWords('month').label
const requests = n => `${n} free agent ${n === 1 ? 'request' : 'requests'}`

/** "You have N free agent requests left today." (0: none left) */
export function agentLeftWords(left) {
  if (left <= 0) return "You have no free agent requests left today. They come back tomorrow."
  return `You have ${requests(left)} left today.`
}

/** The way on past the allowance, by tier: what is free next, then Pro, a balance or an own key (where own keys are on). */
function wayOn(tier, settings) {
  const own = settings?.ownKeys === true
  const allowance = settings?.agentAllowance || DEFAULT_AGENT_ALLOWANCE
  if (tier === 'guest') {
    const more = (allowance.unconfirmedPerDay || 0) - (allowance.guestPerDay || 0)
    return more > 0
      ? `Save your work to get ${more} more today, or come back tomorrow.`
      : 'They come back tomorrow. Save your work to keep your slate.'
  }
  const pay = `Slatebox Pro, ${PRO_MONTH}, or a balance${own ? ', or your own key' : ''}`
  if (tier === 'unconfirmed') {
    const more = (allowance.memberPerDay || 0) - (allowance.unconfirmedPerDay || 0)
    return more > 0
      ? `Confirm your email to get ${more} more today. Past those, keep going with ${pay}.`
      : `They come back tomorrow, or keep going now with ${pay}.`
  }
  return `They come back tomorrow, or keep going now with ${pay}.`
}

/** What a person reads when today's free agent requests are used up (by tier). */
export function agentUsedUpWords(tier, perDay, settings) {
  return `You've used today's ${requests(perDay)}. ${wayOn(tier, settings)}`
}

/** What a person reads when the allowance is not given for a reason that is not their own use. */
export function agentPausedWords(reason) {
  if (reason === 'address') return "Today's free agent requests for your network are used up. They come back tomorrow."
  if (reason === 'cloud' || reason === 'paused') return 'Free agent requests are paused for the rest of today (UTC).'
  return null
}

// ---------- the hold ----------
const refuse = code => ({ ok: false, code })
const negate = fields => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, -v]))

/**
 * Takes one of today's uses (the person's, and their address's count when known) and sets the
 * request's most possible spend aside on the person's day, Cloud's day and the shared budget's month,
 * each with one conditional update. counts false (a request that is not a draft, e.g. the routing of
 * a conversation message) takes no use but needs one left.
 * keys: { day, global, globalDay, address? }
 * → { ok: true, route: 'allowance', agent: true, tier, field, counted, keys, holdMicros, leftMicros, used: false, left }
 *   | { ok: false, code: 'used-up' | 'address' | 'person' | 'cloud' | 'paused' }
 */
export async function holdAgentAllowance(io, { tier, perDay, perAddress, counts = true, keys, ceilingMicros, estimateMicros, globalCap, personMicrosPerDay, cloudMicrosPerDay, now }) {
  const field = AGENT_FIELD
  const need = Math.max(1, estimateMicros)
  const take = counts ? 1 : 0
  for (let attempt = 0; attempt < 5; attempt++) {
    const [day, global, globalDay, place] = (await Promise.all([io.get('counters', keys.day), io.get('counters', keys.global), io.get('counters', keys.globalDay),
      keys.address ? io.get('counters', keys.address) : null])).map(d => d || {})
    if ((day[field] || 0) >= perDay) return refuse('used-up')
    if (keys.address && counts && (place[field] || 0) >= perAddress) return refuse('address')
    const globalLeft = globalCap - (global.freeMicros || 0) - (global.heldMicros || 0)
    if (globalLeft < need) return refuse('paused')
    const cloudLeft = cloudMicrosPerDay - (globalDay.agentMicros || 0) - (globalDay.agentHeldMicros || 0)
    if (cloudLeft < need) return refuse('cloud')
    const personLeft = personMicrosPerDay - (day.agentMicros || 0) - (day.agentHeldMicros || 0)
    if (personLeft < need) return refuse('person')
    const hold = Math.max(1, Math.min(ceilingMicros, globalLeft, cloudLeft, personLeft))
    const done = []
    const step = async (key, inc, guards) => {
      if (!await io.incIf('counters', key, inc, guards, now)) return false
      done.push([key, inc])
      return true
    }
    const ok = await step(keys.day, { ...(take && { [field]: take }), agentHeldMicros: hold }, [
      { sum: { [field]: 1 }, max: perDay - 1 }, { sum: { agentMicros: 1, agentHeldMicros: 1 }, max: personMicrosPerDay - hold },
    ]) && (!keys.address || !take || await step(keys.address, { [field]: 1 }, [{ sum: { [field]: 1 }, max: perAddress - 1 }]))
      && await step(keys.globalDay, { agentHeldMicros: hold }, [{ sum: { agentMicros: 1, agentHeldMicros: 1 }, max: cloudMicrosPerDay - hold }])
      && await step(keys.global, { heldMicros: hold }, [{ sum: { freeMicros: 1, heldMicros: 1 }, max: globalCap - hold }])
    if (ok) {
      return { ok: true, route: 'allowance', agent: true, tier, field, counted: take === 1, keys, holdMicros: hold, leftMicros: hold, used: false, left: Math.max(0, perDay - (day[field] || 0) - take) }
    }
    for (const [key, inc] of done.reverse()) await io.add('counters', key, negate(inc), now)
  }
  return refuse('used-up')
}

/**
 * Gives back what a finished request did not spend, and its use when nothing was recorded on it and
 * either it failed or it ran on the person's own connection (hold.ownServed, req.js).
 */
export async function releaseAgentAllowance(io, hold, { ok }, now) {
  const left = hold.leftMicros
  hold.leftMicros = 0
  if (left) {
    await io.add('counters', hold.keys.global, { heldMicros: -left }, now)
    await io.add('counters', hold.keys.day, { agentHeldMicros: -left }, now)
    await io.add('counters', hold.keys.globalDay, { agentHeldMicros: -left }, now)
  }
  if (hold.counted && !hold.used && (!ok || hold.ownServed === true)) {
    await io.add('counters', hold.keys.day, { [hold.field]: -1 }, now)
    if (hold.keys.address) await io.add('counters', hold.keys.address, { [hold.field]: -1 }, now)
  }
}

/** What the person sees about their allowance today (meter.agentAllowance, Profile → Credits). */
export function agentAllowanceSummary({ person, usage = {}, settings, level = 0 }) {
  if (!person || !withoutIncluded(person)) return null
  const tier = agentTier(person)
  const perDay = agentPerDay(tier, settings, level)
  if (!perDay) return null
  const stopped = person.freeStopped === true || level >= settings.budget.pauseAiAt
  const left = stopped ? 0 : Math.max(0, perDay - (usage.agentToday?.uses || 0))
  return { tier, perDay, left, words: left > 0 ? agentLeftWords(left) : agentUsedUpWords(tier, perDay, settings) }
}
