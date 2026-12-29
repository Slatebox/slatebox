// The free agent allowance (owner, 2026-11-30: "yes free agent allowance for everyone"). On Slatebox
// Cloud Pro is needed from the first day (proRequiredFrom 'now'), so a guest or a brand-new member could
// not ask the agent anything without Pro, a balance or an own key, and confirming an email unlocked
// nothing. Now everyone without included credits gets a few agent requests a day on Slatebox's own
// models, paid by Slatebox: a guest a few, a member who saved their work a few more, a member who
// confirmed their email more again. Past it the meter applies unchanged (Pro, a balance, an own key).
//
// What it pays for: asking the agent on a slate (the conversation, its drafts and edits), drawing on
// the canvas, board drafts and the lane and map conversations, custom shapes, organizing a project's
// slates, a walkthrough's transcript and summary, and Living architecture's architect describing a
// repository (AGENT_FEATURES).
// Not: talking by voice, images, presentations (they have their own free plan), library review,
// outside agents and other recipes, and never Slatebox Live (its listening and building are a paid plan's
// own features, policy.mjs PLAN_PAID_FEATURES). Self-host has no meter, so none of this runs there.
//
// Bounds, each kept with one conditional update so requests at the same moment cannot pass them:
// - uses a day per person (by tier), on the person's day row (`allowance_agent`, UTC day). Every agent
//   request a person makes counts once: a draft when it starts, and a conversation message routed to an
//   edit of the slate when the edit is chosen (countAgentUse), so routing alone is never a free way round;
// - uses a day per network address: guests and unconfirmed members share one count per address
//   (`address:agent-guest:<bucket>:<day>`), confirmed members another (`address:agent:<bucket>:<day>`),
//   so making more guest or throwaway accounts in one place gets no more; with no caller's address
//   known, a guest or an unconfirmed member gets none (guest accounts cost nothing to make). A request
//   that takes no use (routing a message) still needs one left at the address;
// - what all guests and unconfirmed members behind one address may cost a day (`guestMicrosPerAddressPerDay`),
//   on that address's row (`agentMicros` spent, `agentHeldMicros` held), whatever kind of request;
// - what one person's free agent requests may cost a day (`personMicrosPerDay`, the meter's own unit:
//   micro-dollars of provider cost), on the person's day row (the same fields): a backstop, sized so
//   the day's requests fit; each request sets aside only its share of it (holdShare), not all of it;
// - what all free agent requests on Slatebox Cloud may cost a day (`cloudMicrosPerDay`), on the global
//   day row (`global:<day>`, the same fields): the safety valve; and inside it what guests and unconfirmed
//   members together may cost (`guestCloudMicrosPerDay`, `agentGuestMicros`/`agentGuestHeldMicros`), so
//   accounts that cost nothing to make can never use up the day for confirmed members;
// - and the shared budget's month, as every free use (its AI pause stops it).
// A request needs its whole share left under the address and Cloud caps, so many at once can pass a cap
// by at most one provider call each (the meter stops a request at its share after each call). A request that keeps
// every call inside its hold (fits: an infographic run, call-budget.mjs) needs only enough for a short one left, takes what is
// left when that is less than it aims for, asks for more before it stops (holds.mjs raiseHold), and never passes a cap at
// all. A server that dies in the middle of a request leaves its hold on the day's rows: the caps count that money until
// its lease has been quiet for three minutes, then the call tick gives it back (hold-leases.mjs).
//
// Pure apart from the injected io (holds.mjs's: get, incIf, add); tested with an in-memory store
// (scripts/meter-agent-allowance.test.mjs).
import { amountUsable } from '../../imports/api/billing/included.mjs'
import { proPriceWords } from '../../imports/api/pro/prices.mjs'
import { CANVAS_ASK_METER } from './canvas-ask.mjs'

// The meter features it pays for (ai-control/catalogue.mjs meterFeatures): the conversation on a
// slate and its routing ('welcome'), its drafts ('generation'), the canvas conversation, the agent on
// a note and board drafts ('workshop'), the lane and map conversations, custom shapes, and
// Auto-organize with the agent on a project ('project-organize'), a picture or document read into a
// diagram ('picture-diagram'), reading a picture of a class roster ('roster-picture'), and a saved walkthrough's transcript ('walkthrough-listen': the recording
// to text, at the speech-to-text model's price per minute) and its chapter titles and summary
// ('walkthrough'), one request each (owner 2026-12-01: free gets a few walkthroughs with transcripts,
// Pro covers the rest).
// 'architecture': Living architecture's architect (owner 2026-12-01: its synthesis comes from the free
// allowance first), one use a run that asks the agent (enterprise/server/recipes/metering.mjs claim).
// 'infographic' and 'infographic-hero' (owner 2026-12-02): planning an infographic (its fact sheet, content and
// vision check, one request) and its optional hero picture (one request a picture, capped per infographic by
// settings.infographics.heroRegenerations, server/infographics/config.mjs).
// 'course-build' (Slatebox Learn, 2026-12-03): the agent proposing a course outline or drafting one of its steps.
export const AGENT_FEATURES = Object.freeze(['welcome', 'generation', 'workshop', 'lane-chat', 'map-chat', 'shape', 'project-organize', 'picture-diagram', 'roster-picture', 'walkthrough-listen', 'walkthrough', 'architecture', 'infographic', 'infographic-hero', 'design', 'course-build'])
// A TEST probe (probe.mjs, person.probe: only where the TEST probe allowance is on) may also ask an
// outside agent ('connectors'), so the TEST walks can prove that path end to end.
export const PROBE_FEATURES = Object.freeze([...AGENT_FEATURES, 'connectors'])

// The one place the defaults live. The operator changes them with settings.metering.agentAllowance
// (checked at start) and an administrator in Admin → AI control → Free agent allowance (stored in the
// meter's settings document, which wins). Uses are whole agent requests; amounts are micro-dollars.
export const DEFAULT_AGENT_ALLOWANCE = Object.freeze({
  // a guest (no saved account): enough for a first slate and a few rounds of changes (owner, 2026-12-01: 10)
  guestPerDay: 10,
  // a member who saved their work and has not confirmed their email yet: saving gives a few more at
  // once, so the request a guest saved their work for runs
  unconfirmedPerDay: 13,
  // a member with a confirmed email
  memberPerDay: 15,
  // all guests and unconfirmed members behind one network address together, a day (a household, an office:
  // four guests' worth)
  guestPerAddressPerDay: 40,
  // all confirmed members behind one network address together, a day (five people's worth)
  memberPerAddressPerDay: 75,
  // the most all guests and unconfirmed members behind one network address may cost Slatebox a day: $2
  // (40 requests at about $0.05)
  guestMicrosPerAddressPerDay: 2_000_000,
  // the most one person's free agent requests may cost Slatebox a day: $0.60, a backstop that fits a
  // member's 15 drafts at their usual cost (catalogue estimate $0.03) with room to spare
  personMicrosPerDay: 600_000,
  // the most all free agent requests from guests and unconfirmed members may cost a day: $7, about a third
  // of Cloud's day, so confirmed members always keep the rest
  guestCloudMicrosPerDay: 7_000_000,
  // the most all free agent requests on Slatebox Cloud may cost a day: $20 (about $600 a month at most,
  // inside the shared budget's $1,000)
  cloudMicrosPerDay: 20_000_000,
})

const LIMITS = Object.freeze({
  guestPerDay: 1000, unconfirmedPerDay: 1000, memberPerDay: 1000, guestPerAddressPerDay: 100_000, memberPerAddressPerDay: 100_000,
  guestMicrosPerAddressPerDay: 1_000_000_000, personMicrosPerDay: 100_000_000, guestCloudMicrosPerDay: 100_000_000_000, cloudMicrosPerDay: 100_000_000_000,
})

// A request sets aside at most its share of the person's day: its estimate times this, or the person's
// money left spread over their uses left, whichever is more, and never more than its own ceiling.
export const HOLD_ESTIMATES = 5

// With at least this much of the person's day left, a request that needs more is told that smaller ones still work: an
// Ask Slatebox drawing's estimate, the dearest everyday request (canvas-ask.mjs).
export const SMALL_REQUEST_MICROS = 25_000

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
const withoutIncluded = person => person.anonymous === true || person.included === false || !amountUsable(person)

/** Which allowance a person has: 'guest', 'unconfirmed' (saved, email not confirmed) or 'member'. */
export const agentTier = person => (person?.anonymous ? 'guest' : person?.emailVerified ? 'member' : 'unconfirmed')
const PER_DAY_KEY = Object.freeze({ guest: 'guestPerDay', unconfirmed: 'unconfirmedPerDay', member: 'memberPerDay' })
// guests and unconfirmed members share one count per address; confirmed members have their own
export const sharesGuestCount = tier => tier !== 'member'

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
export const agentUsage = (day = {}) => ({
  uses: day[AGENT_FIELD] || 0, micros: (day.agentMicros || 0) + (day.agentHeldMicros || 0),
  spentMicros: day.agentMicros || 0, heldMicros: day.agentHeldMicros || 0,
})

/**
 * Whether the agent allowance is about this request, and if so whether it serves it.
 * Only for an AI request of an agent feature, from a guest, a person without the included amount
 * (no Pro where Pro is needed: person.included === false) or with an unconfirmed email (withoutIncluded). An own key that serves it is decided before
 * this (policy.mjs route). taken: why the hold was refused (meter-core.mjs): 'used-up', 'address',
 * 'person', 'too-large', 'part', 'busy', 'crowded', 'cloud', 'guest-cloud', 'paused' or 'no-address' (or a shared cap's own '...-part',
 * or 'address-one': inside an ask that took the network's last one). inside: it runs inside a free agent request that took
 * one of today's (an infographic asked for in Ask Slatebox, meter-core.mjs begin), so it needs a second. joined: it is part
 * of that one and takes none (context.mjs whenMade).
 * → null | { ok: true, tier, perDay, perAddress, left, counts }
 *   | { ok: false, tier, perDay, level, usedUp?: true, reason?: 'address' | 'cloud' | 'guest-cloud' | 'paused' | 'stopped' | 'no-address' | 'person' | 'too-large' | 'part' | 'busy' | 'crowded' }
 * usedUp is only ever the day's uses, so "You've used today's N" is said only when they were.
 */
export function agentAllowanceCheck({ kind, feature, person, usage = {}, settings, level = 0, taken = null, countsAsDraft = true, inside = false, joined = false }) {
  if (kind !== 'ai' || !person || !(person.probe === true ? PROBE_FEATURES : AGENT_FEATURES).includes(feature) || !withoutIncluded(person)) return null
  const tier = agentTier(person)
  const perDay = agentPerDay(tier, settings, level)
  // turned off for this tier: the meter decides as it did before the allowance
  if (!perDay) return null
  const allowance = settings?.agentAllowance || DEFAULT_AGENT_ALLOWANCE
  const perAddress = agentPerAddress(tier, settings)
  const used = usage.agentToday?.uses || 0
  const base = { ok: false, tier, perDay, level, ...(inside && { inside: true }) }
  if (person.freeStopped === true) return { ...base, reason: 'stopped' }
  if (taken === 'no-address') return { ...base, reason: 'no-address' }
  if (level >= settings.budget.pauseAiAt || taken === 'paused') return { ...base, reason: 'paused' }
  if (taken === 'cloud') return { ...base, reason: 'cloud' }
  if (taken === 'guest-cloud') return { ...base, reason: 'guest-cloud' }
  if (taken === 'address-one') return { ...base, reason: taken }
  if (taken === 'address' || (sharesGuestCount(tier) && !(perAddress > 0))) return { ...base, reason: 'address' }
  if (taken === 'used-up' || (!joined && used >= perDay)) return { ...base, usedUp: true }
  // the person's spend: a request still running holds their share, or today's free spend is reached
  if (taken === 'busy' || taken === 'crowded') return { ...base, reason: taken }
  if (taken === 'part' || Object.hasOwn(SHARED_PART_WORDS, taken ?? '')) return { ...base, reason: taken }
  // this one request needs more than a whole day gives: nothing is used up, and tomorrow is no different
  if (taken === 'too-large') return { ...base, reason: 'too-large' }
  if (taken === 'person' || (usage.agentToday?.spentMicros || 0) >= allowance.personMicrosPerDay) return { ...base, reason: 'person' }
  return { ok: true, tier, perDay, perAddress, left: perDay - used, counts: countsAsDraft !== false }
}

// ---------- the words ----------
const PRO_MONTH = proPriceWords('month').label
const requests = n => `${n} free agent ${n === 1 ? 'request' : 'requests'}`

/**
 * "You have N free agent requests left today." (0: none left). network: the count is what is left for
 * everyone on the person's network (its address's count is smaller than their own), so it says so.
 */
export function agentLeftWords(left, { network = false } = {}) {
  if (left <= 0) return network ? agentPausedWords('address') : "You have no free agent requests left today. They come back tomorrow."
  return `You have ${requests(left)} left today${network ? ' on this network' : ''}.`
}

/**
 * The way on past the allowance, by tier: what is free next, then Pro, a balance or an own key (where own
 * keys are on). The "N more" is worked out at the shared budget's stage now (level), as the allowance is.
 */
function wayOn(tier, settings, level = 0, paused = false) {
  if (tier === 'guest') {
    const more = agentPerDay('unconfirmed', settings, level) - agentPerDay('guest', settings, level)
    return more > 0
      ? `Save your work to get ${more} more today, or come back tomorrow.`
      : 'They come back tomorrow. Save your work to keep your slate.'
  }
  const pay = payWords(settings, paused)
  if (tier === 'unconfirmed') {
    const more = agentPerDay('member', settings, level) - agentPerDay('unconfirmed', settings, level)
    return more > 0
      ? `Confirm your email to get ${more} more today. Past those, keep going with ${pay}.`
      : `They come back tomorrow, or keep going now with ${pay}.`
  }
  return `They come back tomorrow, or keep going now with ${pay}.`
}
const payWords = (settings, paused) => `${paused ? 'a balance' : `Slatebox Pro, ${PRO_MONTH}, or a balance`}${settings?.ownKeys === true ? ', or your own key' : ''}`

// An infographic asked for in Ask Slatebox counts twice (the ask, then the infographic: context.mjs runAIAction). With one
// left the ask starts and the infographic does not; the ask then goes back, so nothing is used up.
export const TAKES_TWO = 'An infographic in Ask Slatebox takes two free agent requests: one for the ask and one for the infographic.'
const ONE_STILL_WORKS = 'It was not used, and it still works for a drawing.'

/** What a person reads when today's free agent requests are used up (by tier). inside: when the one left does not cover both. */
export function agentUsedUpWords(tier, perDay, settings, level = 0, { proPaused = false, inside = false } = {}) {
  if (inside) return `${TAKES_TWO} You had one left. ${ONE_STILL_WORKS} ${wayOn(tier, settings, level, proPaused)}`
  return `You've used today's ${requests(perDay)}. ${wayOn(tier, settings, level, proPaused)}`
}

/**
 * The same for somebody whose next request is paid for. payer: what pays ("your balance"), or null where they can simply go
 * on. ownKey: it is a key of their own or their team's, which pays tomorrow too. Only for that person: it says whose money there is.
 */
export function agentPaidOnWords({ tier, perDay, payer, ownKey = false, settings, level = 0 }) {
  const used = `You've used today's ${requests(perDay)}.`
  if (payer && ownKey) return `${used} ${payer[0].toUpperCase()}${payer.slice(1)} pays for what you ask.`
  const more = tier === 'unconfirmed' ? agentPerDay('member', settings, level) - agentPerDay('unconfirmed', settings, level) : 0
  return `${used} ${more > 0 ? `Confirm your email to get ${more} more today.` : 'They come back tomorrow.'} ${payer ? `Until then ${payer} pays.` : 'You can keep going now.'}`
}

// A shared cap has too little left for a dear request (an infographic) and enough for a drawing: nothing is used up.
const SMALLER_WORKS = 'Smaller requests still work, and all of it comes back tomorrow.'
const SHARED_PART_WORDS = Object.freeze({
  'address-part': `This needs more free agent use than is left for this network today. ${SMALLER_WORKS}`,
  'guest-cloud-part': `This needs more free agent use than is left for new accounts today (UTC). ${SMALLER_WORKS}`,
  'cloud-part': `This needs more free agent use than is left on Slatebox today (UTC). ${SMALLER_WORKS}`,
})

/**
 * What a person reads when the allowance is not given for a reason that is not their day's uses: no count,
 * and nothing promised that would not come (saving keeps the same day; a paused month lasts past today).
 */
export function agentPausedWords(reason, tier = 'member') {
  if (reason === 'address') return 'Free agent requests from this network are used up for today. They come back tomorrow.'
  if (reason === 'address-one') return `${TAKES_TWO} This network has one left today. ${ONE_STILL_WORKS} More come back tomorrow.`
  if (reason === 'cloud') return 'Free agent requests are paused for the rest of today (UTC).'
  if (reason === 'guest-cloud') {
    return tier === 'guest'
      ? 'Free agent requests for new accounts are paused for the rest of today (UTC). Members who confirmed their email still have theirs.'
      : 'Free agent requests for new accounts are paused for the rest of today (UTC). Confirm your email to use a member\'s.'
  }
  if (reason === 'paused') return "Free agent requests are paused for now while Slatebox's shared budget recovers."
  if (reason === 'stopped') return 'Free agent requests are not available on this account.'
  if (reason === 'no-address') return "Free agent requests aren't available on this connection just now."
  if (reason === 'busy') return 'Your last agent request is still running. Try again in a moment.'
  if (reason === 'too-large') return 'This takes more than the free agent use of one day.'
  // other people's requests hold what is left just now: nothing is used up, so nothing is paused for the day
  if (reason === 'crowded') return 'Many free agent requests are running just now. Try again in a minute.'
  if (reason === 'part') return "This needs more than is left of today's free agent use. " + SMALLER_WORKS
  if (Object.hasOwn(SHARED_PART_WORDS, reason ?? '')) return SHARED_PART_WORDS[reason]
  if (reason === 'person') return "Today's free agent use has reached its daily limit. It comes back tomorrow."
  return null
}

// ---------- the hold ----------
const refuse = code => ({ ok: false, code })
const negate = fields => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, -v]))

/**
 * What one request sets aside of the person's day: its estimate times HOLD_ESTIMATES, or the person's money
 * left spread over their uses left (this one included), whichever is more, within the request's ceiling.
 * The person's cap is a backstop: one request never holds all of it, so a second request (the next message
 * while a draft runs) still fits.
 */
export function holdShare({ ceilingMicros, estimateMicros, personLeft, usesLeft }) {
  const need = Math.max(1, estimateMicros)
  return Math.max(need, Math.min(ceilingMicros, Math.max(need * HOLD_ESTIMATES, Math.floor(Math.max(0, personLeft) / Math.max(1, usesLeft)))))
}

// What an Ask Slatebox drawing, the dearest everyday request, needs left under a shared cap for this person.
const drawingShare = (personLeft, usesLeft) => holdShare({ ...CANVAS_ASK_METER, personLeft, usesLeft })

/**
 * Takes one of today's uses (the person's, and their address's count when known) and sets the
 * request's share (holdShare) aside on the person's day, Cloud's day (and its part for guests and
 * unconfirmed members), the guests' address and the shared budget's month, each with one conditional
 * update. counts false (a request that is not a draft, e.g. the routing of a conversation message)
 * takes no use but needs one left, the person's and the address's; countAgentUse takes it later if
 * the request turns out to be an edit. joined: it is part of a request that took its use already, so it needs none left.
 * fits: the request keeps every call inside its hold (context.mjs fitsHold). It aims for aimMicros, or half the person's
 * day when that is more, within its ceiling, and takes whatever every cap has left when that covers its estimate.
 * comesBack: when its server stops before anything of it was shown, its use goes back with the money (hold-leases.mjs).
 * keys: { day, global, globalDay, address? }
 * → { ok: true, route: 'allowance', agent: true, tier, field, counted, keys, holdMicros, leftMicros, used: false, left, perDay, perAddress, guestShare }
 *   | { ok: false, code: 'used-up' | 'address' | 'person' | 'too-large' | 'part' | 'busy' | 'crowded' | 'cloud' | 'guest-cloud' | 'paused'
 *       | 'address-part' | 'cloud-part' | 'guest-cloud-part' (too little left there for this request, enough for a drawing),
 *       shortMicros? (with 'busy': how much more of the person's day it needed) }
 */
export async function holdAgentAllowance(io, {
  tier, perDay, perAddress, counts = true, joined = false, keys, ceilingMicros, estimateMicros, globalCap,
  personMicrosPerDay, cloudMicrosPerDay, guestCloudMicrosPerDay = DEFAULT_AGENT_ALLOWANCE.guestCloudMicrosPerDay,
  guestMicrosPerAddressPerDay = DEFAULT_AGENT_ALLOWANCE.guestMicrosPerAddressPerDay, fits = false, aimMicros = null, comesBack = false, now,
}) {
  const field = AGENT_FIELD
  const need = Math.max(1, estimateMicros)
  const take = counts ? 1 : 0
  // guests and unconfirmed members: their address's spend and their part of Cloud's day are bounded too
  const guestShare = sharesGuestCount(tier)
  for (let attempt = 0; attempt < 5; attempt++) {
    const [day, global, globalDay, place] = (await Promise.all([io.get('counters', keys.day), io.get('counters', keys.global), io.get('counters', keys.globalDay),
      keys.address ? io.get('counters', keys.address) : null])).map(d => d || {})
    const usedToday = day[field] || 0
    if (!joined && usedToday >= perDay) return refuse('used-up')
    // one left at the address, whether or not this request takes it
    if (!joined && keys.address && (place[field] || 0) >= perAddress) return { ...refuse('address'), uses: true }
    const globalLeft = globalCap - (global.freeMicros || 0) - (global.heldMicros || 0)
    if (globalLeft < need) return refuse('paused')
    if (need > personMicrosPerDay) return refuse('too-large')
    const personSpentLeft = personMicrosPerDay - (day.agentMicros || 0)
    const personLeft = personSpentLeft - (day.agentHeldMicros || 0)
    if (personSpentLeft < need) return refuse(personSpentLeft >= SMALL_REQUEST_MICROS ? 'part' : 'person')
    // held by a request of theirs that will end (one this runs inside gave its hold back first: meter-core.mjs lend)
    if (personLeft < need) return { ...refuse('busy'), shortMicros: need - personLeft }
    let want = Math.min(personLeft, fits
      ? Math.max(need, Math.min(ceilingMicros, Math.max(aimMicros ?? ceilingMicros, Math.floor(personMicrosPerDay / 2))))
      : holdShare({ ceilingMicros, estimateMicros, personLeft, usesLeft: perDay - usedToday }))
    // the caps this person shares with others: [cap, spent, held, its code]
    const shared = [
      [cloudMicrosPerDay, globalDay.agentMicros, globalDay.agentHeldMicros, 'cloud'],
      ...(guestShare ? [[guestCloudMicrosPerDay, globalDay.agentGuestMicros, globalDay.agentGuestHeldMicros, 'guest-cloud']] : []),
      ...(guestShare && keys.address ? [[guestMicrosPerAddressPerDay, place.agentMicros, place.agentHeldMicros, 'address']] : []),
    ]
    for (const [cap, spent = 0, held = 0, code] of shared) {
      const left = cap - spent - held
      // spent up for the day (or for this request only, while a drawing still starts), or only held by requests running just now
      if (left < (fits ? need : want)) {
        if (cap - spent >= (fits ? need : want)) return refuse('crowded')
        return refuse(fits && cap - spent >= drawingShare(personLeft, perDay - usedToday) ? `${code}-part` : code)
      }
      if (fits) want = Math.min(want, left)
    }
    const hold = Math.max(1, Math.min(want, globalLeft))
    const done = []
    const step = async (key, inc, guards) => {
      if (!await io.incIf('counters', key, inc, guards, now)) return false
      done.push([key, inc])
      return true
    }
    const money = { sum: { agentMicros: 1, agentHeldMicros: 1 } }
    const ok = await step(keys.day, { ...(take && { [field]: take }), agentHeldMicros: hold }, [
      ...(joined ? [] : [{ sum: { [field]: 1 }, max: perDay - 1 }]), { ...money, max: personMicrosPerDay - hold },
    ]) && (!keys.address || (guestShare
      ? await step(keys.address, { ...(take && { [field]: take }), agentHeldMicros: hold }, [...(joined ? [] : [{ sum: { [field]: 1 }, max: perAddress - 1 }]), { ...money, max: guestMicrosPerAddressPerDay - hold }])
      : !take || await step(keys.address, { [field]: 1 }, [{ sum: { [field]: 1 }, max: perAddress - 1 }])))
      && await step(keys.globalDay, { agentHeldMicros: hold, ...(guestShare && { agentGuestHeldMicros: hold }) }, [
        { ...money, max: cloudMicrosPerDay - hold },
        ...(guestShare ? [{ sum: { agentGuestMicros: 1, agentGuestHeldMicros: 1 }, max: guestCloudMicrosPerDay - hold }] : []),
      ])
      && await step(keys.global, { heldMicros: hold }, [{ sum: { freeMicros: 1, heldMicros: 1 }, max: globalCap - hold }])
    if (ok) {
      // what is left after this one: the person's, or their address's when that is smaller (agentLeft)
      const { left, network } = agentLeft({ person: perDay - usedToday - take, address: keys.address ? perAddress - (place[field] || 0) - take : null })
      const agentMoney = (max, shared) => ({ ...money, max, held: 'agentHeldMicros', shared })
      const taken = {
        ok: true, route: 'allowance', agent: true, tier, field, counted: take === 1, keys, holdMicros: hold, leftMicros: hold, used: false,
        left, ...(network && { network }), perDay, perAddress, guestShare, ...(comesBack && { comesBack: true }),
        // the caps it was taken under, for a request that needs more before it ends (holds.mjs raiseHold)
        rows: [
          { key: keys.day, fields: ['agentHeldMicros'], caps: [agentMoney(personMicrosPerDay, false)] },
          ...(guestShare && keys.address ? [{ key: keys.address, fields: ['agentHeldMicros'], caps: [agentMoney(guestMicrosPerAddressPerDay, true)] }] : []),
          { key: keys.globalDay, fields: ['agentHeldMicros', ...(guestShare ? ['agentGuestHeldMicros'] : [])], caps: [
            agentMoney(cloudMicrosPerDay, true),
            ...(guestShare ? [{ sum: { agentGuestMicros: 1, agentGuestHeldMicros: 1 }, max: guestCloudMicrosPerDay, held: 'agentGuestHeldMicros', shared: true }] : []),
          ] },
          { key: keys.global, fields: ['heldMicros'], caps: [{ sum: { freeMicros: 1, heldMicros: 1 }, max: globalCap, held: 'heldMicros', shared: true }] },
        ],
      }
      // written down, so a server that dies while this runs leaves nothing held for long (hold-leases.mjs)
      if (io.leases) await io.leases.open(taken)
      return taken
    }
    for (const [key, inc] of done.reverse()) await io.add('counters', key, negate(inc), now)
  }
  // lost every try to requests starting at the same moment: nothing says the day's uses are gone
  return refuse('crowded')
}

/**
 * A request that took no use when it started (the routing of a conversation message) turned out to be
 * an agent request after all (an edit of the slate): it takes its use now, the person's and the address's,
 * with the same bounds. → { ok: true, left } (left after it), or { ok: false } when none is left.
 */
export async function countAgentUse(io, hold, now) {
  if (!hold?.agent) return { ok: true, left: null }
  if (hold.counted) return { ok: true, left: hold.left }
  const field = hold.field
  if (!await io.incIf('counters', hold.keys.day, { [field]: 1 }, [{ sum: { [field]: 1 }, max: hold.perDay - 1 }], now)) return { ok: false }
  if (hold.keys.address && !await io.incIf('counters', hold.keys.address, { [field]: 1 }, [{ sum: { [field]: 1 }, max: hold.perAddress - 1 }], now)) {
    await io.add('counters', hold.keys.day, { [field]: -1 }, now)
    return { ok: false }
  }
  hold.counted = true
  await io.leases?.useTaken(hold).catch(error => console.error('[meter] a use could not be written down', error.message))
  // Cloud's day counts it as a use, by tier (the admin page), as record.mjs does for a request counted at its start
  await io.add('counters', hold.keys.globalDay, { agentUses: 1, [`agentUsesBy.${hold.tier}`]: 1 }, now)
  hold.usesRecorded = true
  const [day, place] = await Promise.all([io.get('counters', hold.keys.day), hold.keys.address ? io.get('counters', hold.keys.address) : null])
  const { left, network } = agentLeft({ person: hold.perDay - (day?.[field] || 0), address: hold.keys.address ? hold.perAddress - (place?.[field] || 0) : null })
  hold.left = left
  if (network) hold.network = true
  return { ok: true, left, ...(network && { network }) }
}

/** One of today's uses goes back, the person's and their address's. */
async function giveBackUse(io, { keys, field }, now) {
  await io.add('counters', keys.day, { [field]: -1 }, now)
  if (keys.address) await io.add('counters', keys.address, { [field]: -1 }, now)
}

/** Takes held money off every row it was set aside on: a finished request's, or a dead one's lease, with its use where it had shown nothing (hold-leases.mjs). */
export async function giveBackAgentHold(io, { keys, guestShare, leftMicros: left, use = null }, now) {
  if (use) await giveBackUse(io, { keys, field: use }, now)
  if (!left) return
  await io.add('counters', keys.global, { heldMicros: -left }, now)
  await io.add('counters', keys.day, { agentHeldMicros: -left }, now)
  await io.add('counters', keys.globalDay, { agentHeldMicros: -left, ...(guestShare && { agentGuestHeldMicros: -left }) }, now)
  if (guestShare && keys.address) await io.add('counters', keys.address, { agentHeldMicros: -left }, now)
}

/**
 * Gives back what a finished request did not spend, and its use when nothing was recorded on it and
 * either it failed or it ran on the person's own connection (hold.ownServed, req.js); or when it failed having
 * made nothing for the person (hold.nothingMade, context.mjs allOrNothing and markNothingMade), whatever it spent.
 */
export async function releaseAgentAllowance(io, hold, { ok }, now) {
  // its lease goes first: gone already (its server was frozen for minutes), the money was given back then; an error leaves
  // the money held until the call tick finds the lease quiet, a few minutes later (nobody marks it any more)
  const own = hold.leaseId ? await io.leases.close(hold).catch(error => { console.error('[meter] a hold could not be closed', error.message); return false }) : true
  const left = own ? hold.leftMicros : 0
  hold.leftMicros = 0
  if (left) await giveBackAgentHold(io, { keys: hold.keys, guestShare: hold.guestShare, leftMicros: left }, now)
  // (a lease that is gone, or that nobody could take away, gives the use back itself: never a second time here)
  if (!own && hold.useOnLease) return
  if (hold.counted && ((!hold.used && (!ok || hold.ownServed === true)) || (!ok && hold.nothingMade === true))) await giveBackUse(io, hold, now)
}

/**
 * What is left of two counts: the person's own, and their address's (null: not known or not counted).
 * → { left, network } where network is true when the address's count is the smaller: what is left is
 * shared with everyone on that network, and the words say so.
 */
export function agentLeft({ person, address = null }) {
  const own = Math.max(0, person)
  if (address === null || address === undefined) return { left: own, network: false }
  const shared = Math.max(0, address)
  return shared < own ? { left: shared, network: true } : { left: own, network: false }
}

/**
 * What the person sees about their allowance today (meter.agentAllowance, Profile → Credits):
 * { tier, perDay, savedPerDay? (a guest: what saving gives a day), left, low, words, network? }. left is the smallest of what every bound in force leaves,
 * checked in the order the hold checks them (agentAllowanceCheck, holdAgentAllowance), so a count shown is
 * a count that will be served: the person's uses; their address's uses (and, for guests and unconfirmed
 * members, the address's spend); the guests' and unconfirmed members' part of Cloud's day; Cloud's day.
 * Spend is turned into requests at needMicros a request (a typical request's cost). Paused, stopped or a
 * bound other than the person's own uses reached: no count, that bound's words (paused: true, reason).
 *   place: the address's row today ({ uses, micros }: agentUsage of `address:agent(-guest):<bucket>:<day>`),
 *     or null when no address is counted; noAddress: the caller's address is not known (a guest or an
 *     unconfirmed member then gets none, as meter-core.mjs decides); cloudDay: Cloud's day row
 *     ({ micros, guestMicros }, spent and held), or null.
 */
export function agentAllowanceSummary({ person, usage = {}, settings, level = 0, place = null, noAddress = false, cloudDay = null, needMicros = 1 }) {
  if (!person || !withoutIncluded(person)) return null
  const tier = agentTier(person)
  const perDay = agentPerDay(tier, settings, level)
  if (!perDay) return null
  const allowance = settings?.agentAllowance || DEFAULT_AGENT_ALLOWANCE
  const guestShare = sharesGuestCount(tier)
  const none = reason => ({ tier, perDay, left: 0, low: true, paused: true, reason, words: agentPausedWords(reason, tier) })
  if (person.freeStopped === true) return none('stopped')
  if (guestShare && noAddress) return none('no-address')
  if (level >= settings.budget.pauseAiAt) return none('paused')
  // the person's own uses first, as the refusal says them ("You've used today's N")
  const own = perDay - (usage.agentToday?.uses || 0)
  // a guest is told what saving brings (GuestSaveNudge after a Keep: "N agent requests a day instead of M"), at today's stage
  const saving = tier === 'guest' ? { savedPerDay: agentPerDay('unconfirmed', settings, level) } : {}
  if (own <= 0) return { tier, perDay, ...saving, left: 0, low: true, words: agentUsedUpWords(tier, perDay, settings, level, { proPaused: person.proPaused === true }) }
  const perAddress = agentPerAddress(tier, settings)
  if (guestShare && !(perAddress > 0)) return none('address')
  const placeUses = place ? perAddress - (place.uses || 0) : null
  if (placeUses !== null && placeUses <= 0) return none('address')
  if ((usage.agentToday?.spentMicros || 0) >= allowance.personMicrosPerDay) return none('person')
  const need = Math.max(1, needMicros)
  const requestsIn = micros => Math.floor(Math.max(0, micros) / need)
  // Cloud's day, then inside it the part for guests and unconfirmed members, then their address's spend
  const pools = [
    ...(cloudDay ? [[requestsIn(allowance.cloudMicrosPerDay - (cloudDay.micros || 0)), 'cloud']] : []),
    ...(cloudDay && guestShare ? [[requestsIn(allowance.guestCloudMicrosPerDay - (cloudDay.guestMicros || 0)), 'guest-cloud']] : []),
    ...(place && guestShare ? [[requestsIn(allowance.guestMicrosPerAddressPerDay - (place.micros || 0)), 'address']] : []),
  ]
  for (const [n, reason] of pools) if (n <= 0) return none(reason)
  const address = place ? Math.min(placeUses, ...pools.filter(([, r]) => r === 'address').map(([n]) => n)) : null
  const counted = agentLeft({ person: own, address })
  const left = Math.min(counted.left, ...pools.filter(([, r]) => r !== 'address').map(([n]) => n))
  const network = counted.network && left === counted.left
  return { tier, perDay, ...saving, left, low: left <= AGENT_LOW_NOTICE, ...(network && { network: true }), words: agentLeftWords(left, { network }) }
}
