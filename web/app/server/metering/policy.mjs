// Who pays for an AI request or a call, and what each person has left.
// Pure: every input is passed in, nothing is read or written here.
import { proPriceWords } from '../../imports/api/pro/prices.mjs'
import { amountUsable } from '../../imports/api/billing/included.mjs'
import { CALL_PRICES, ESTIMATES } from './prices.mjs'
import { BILLING_CONTACT_URL } from '../../imports/api/common/contact.mjs'
import { GUEST_AGENT_REASON } from '../../imports/api/common/guest-save.mjs'
import { DEFAULT_GUEST_ALLOWANCE, DEFAULT_GUEST_ALLOWANCE_PER_ADDRESS, DEFAULT_PERSONAL_ALLOWANCE, GUEST_NO_ADDRESS, allowanceCheck, guestAllowanceCheck, guestUsedUpWords, resolveGuestAllowance, resolvePersonalAllowance, usedUpWords } from './allowance.mjs'
import { resolveAbsorbed } from './absorbed.mjs'
import { resolveNothingMade } from './unmade-limit.mjs'
import { DEFAULT_AGENT_ALLOWANCE, agentAllowanceCheck, agentPausedWords, TAKES_TWO, agentUsedUpWords, resolveAgentAllowance } from './agent-allowance.mjs'
import { DEFAULT_EDUCATION, resolveEducation } from './education-settings.mjs'
import { DEFAULT_STAFF, STAFF_CAP_MESSAGE, resolveStaff, staffCapCheck } from './staff.mjs'

// Pro's monthly price in words, from the one place it is written (pro/prices.mjs)
const PRO_MONTH = proPriceWords('month').label

// Slatebox Cloud's switch to Slatebox Pro (settings.free.proRequiredFrom): 'now' (Cloud, from
// 2026-11-22), 'never' (the default, and every self-hosted meter: self-host has no Pro) or a
// moment in ms for a server that wants a date.
export const PRO_SWITCH = Object.freeze({ now: 'now', never: 'never' })

// Pro credits (the included amount) are sized by one number, what full use may cost Slatebox in
// provider fees per person a month, shared out as below. AI is a dollar ceiling (30 drafts a day
// within it); calls are participant-minutes at the call prices (prices.mjs).
export const CREDIT_SHARES = Object.freeze({ ai: 0.25, voice: 0.375, video: 0.375 })
// Minutes come in whole hours of a four-person call (voice), and half hours (video).
const VOICE_STEP = 60
const VIDEO_STEP = 30
const floorTo = (value, step) => Math.max(0, Math.floor(value / step) * step)

/** The monthly allowances for a provider cost of `creditCostMicrosPerMonth`. Full use stays at or below it. */
export function sizeCredits(creditCostMicrosPerMonth) {
  const total = creditCostMicrosPerMonth
  return {
    creditCostMicrosPerMonth: total,
    aiMicrosPerMonth: Math.floor(total * CREDIT_SHARES.ai),
    voiceMinutesPerMonth: floorTo(total * CREDIT_SHARES.voice / CALL_PRICES.voiceMicros, VOICE_STEP),
    videoMinutesPerMonth: floorTo(total * CREDIT_SHARES.video / CALL_PRICES.videoMicros, VIDEO_STEP),
  }
}

/** What one person's whole monthly amount costs Slatebox if every part of it is used. */
export const fullUseMicros = free => (free.aiMicrosPerMonth || 0)
  + Math.ceil((free.voiceMinutesPerMonth || 0) * CALL_PRICES.voiceMicros)
  + Math.ceil((free.videoMinutesPerMonth || 0) * CALL_PRICES.videoMicros)

/**
 * The part of a calendar month (UTC) that a paid span covers, 0 to 1: Pro credits are counted per
 * calendar month, so the month Pro starts in (and the month it ends in, once it will not renew)
 * gives only its share. Buying monthly Pro on the 30th never brings two whole months of credits.
 * span: { from, until } in ms; until null or missing means it renews.
 */
export function monthShare({ from, until = null } = {}, now) {
  const d = new Date(now)
  const start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)
  const end = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)
  const a = Math.max(start, Number.isFinite(from) ? from : start)
  const b = Math.min(end, Number.isFinite(until) ? until : end)
  return Math.max(0, Math.min(1, (b - a) / (end - start)))
}

/** The settings with this month's allowances cut to `share` (a person's monthShare); unchanged for 1 or none. */
export function creditsForShare(settings, share) {
  if (typeof share !== 'number' || !(share < 1)) return settings
  const part = Math.max(0, share)
  const { free } = settings
  return {
    ...settings,
    free: {
      ...free,
      aiMicrosPerMonth: Math.floor((free.aiMicrosPerMonth || 0) * part),
      voiceMinutesPerMonth: Math.floor((free.voiceMinutesPerMonth || 0) * part),
      videoMinutesPerMonth: Math.floor((free.videoMinutesPerMonth || 0) * part),
    },
  }
}

export const DEFAULT_METERING = Object.freeze({
  free: Object.freeze({
    aiActionsPerDay: 30,            // shown to people
    // $3.75 of provider cost a month (about $3.62 at full use): $0.94 of AI (and image search),
    // 1,380 voice and 330 video participant-minutes (sizeCredits). Pro at $50 a year still covers
    // full use in the worst likely case: an international card with currency conversion, and card,
    // billing and tax fees on a total with 27% tax added (scripts/stripe-catalog.test.mjs).
    ...sizeCredits(3_750_000),
    perPersonMicrosPerDay: 500_000, // $0.50, all included spend except a call already running
    // The guest route's own daily ceiling (guestRoute: a guest, an account without Pro once Pro is
    // needed, an unconfirmed email; the presentation plan). Its own number, never perPersonMicrosPerDay,
    // so raising Pro's day (owner, 2026-12-03: $1.00 by config) leaves guests at $0.50.
    guestMicrosPerDay: 500_000,     // $0.50
    // A presentation plan for a guest on their own slate, or an account whose email is not
    // confirmed yet: per person, and per network address (many guest accounts, one machine).
    // Generous, for adoption: spend stays capped per person and by the month's budget.
    guestPresentationsPerDay: 10,
    guestPresentationsPerAddressPerDay: 100,
    // From this moment the amounts above come with Slatebox Pro, and a signed-in person without
    // Pro pays from a balance or their own key (PRO_SWITCH).
    proRequiredFrom: PRO_SWITCH.never,
  }),
  budget: Object.freeze({
    monthlyMicros: 1_000_000_000,   // P = $1,000
    alertAt: 50, videoToVoiceAt: 70, smallerAiAt: 90, pauseCallsAt: 100, pauseAiAt: 110,
    reducedAiActionsPerDay: 10,
    dailyCeilingDivisor: 20,        // $50 a day
    spikeFactor: 2,
    hold: null,                     // null | 'video-to-voice' | 'smaller-ai' | 'pause-calls' | 'pause-ai'
  }),
  // the personalization allowance (allowance.mjs): uses a day Slatebox pays for, by meter feature
  personalAllowance: DEFAULT_PERSONAL_ALLOWANCE,
  // the guest allowance (allowance.mjs): the start page's use-case interview and its build, per guest and per address
  guestAllowance: DEFAULT_GUEST_ALLOWANCE,
  guestAllowancePerAddress: DEFAULT_GUEST_ALLOWANCE_PER_ADDRESS,
  // the free agent allowance (agent-allowance.mjs): agent requests a day for guests and people without
  // the included amount, per address, and what they may cost a person and all of Cloud a day
  agentAllowance: DEFAULT_AGENT_ALLOWANCE,
  // free Slatebox Pro for verified teachers and staff (education.mjs): null amounts are Pro's
  education: DEFAULT_EDUCATION,
  // Slatebox staff (staff.mjs): verified primary emails at these domains are not metered like customers,
  // within one monthly safety cap for all staff together
  staffDomains: DEFAULT_STAFF.staffDomains,
  staffMonthlyCapMicros: DEFAULT_STAFF.staffMonthlyCapMicros,
  marginPercent: 5,
  // cardFee: 'included' (processing folded into the price) or 'absorb' (imports/api/billing/top-up.mjs)
  topUp: Object.freeze({ minCents: 1000, firstMaxCents: 2500, maxBalanceCents: 50000, holdHours: 24, cardFee: 'included' }),
  alertEmail: null,
})

export const HOLDS = Object.freeze({ 'video-to-voice': 70, 'smaller-ai': 90, 'pause-calls': 100, 'pause-ai': 110 })

const PRO_PAUSED = 'Your Slatebox Pro is paused, so its credits are too. See why under Your Pro in your profile.'

// The meter's words where own keys are off (no vault key, or an administrator turned own AI off):
// AI and calls come with Slatebox Pro credits and a balance pays after them. Where own keys are on
// (settings.ownKeys, own-keys.mjs) the same words name them too (OWN_KEY_COPY).
export const COPY = Object.freeze({
  // Slatebox's own AI comes with Pro once Pro is needed, so the guest copy promises nothing about price.
  // A guest saves their work (registers) to ask the agent; the request runs again once they have (guest-save.mjs).
  guestAI: GUEST_AGENT_REASON,
  guestCall: 'Sign in to start a call. Anyone can join a call that is already running.',
  unverified: 'Confirm your email address to use the free amount each month. Your balance still works.',
  aiToday: "You've used today's free agent requests. Get Pro or add a balance.",
  aiMonth: "You've used this month's free agent requests. Get Pro or add a balance.",
  aiPaused: "Free use of Slatebox's agent is paused until the 1st. Your balance still works.",
  callsToday: "You have used today's free amount for starting calls. Top up in your profile.",
  callsMonth: "You have used this month's free calls. Top up in your profile.",
  callsPaused: 'Free calls are paused until the 1st. Calls paid from your balance still work.',
  videoToVoice: 'Your free video for this month is used up, so this call is voice. Top up for video.',
  frozen: `Your balance is on hold. Write to us at ${BILLING_CONTACT_URL}.`,
  freeStopped: `Free use is off for this account. Your balance still works. Write to us at ${BILLING_CONTACT_URL}.`,
  balanceLow: 'Your balance is too low for this request. Top up in your profile.',
  presentationsToday: "You have used today's free presentation plans. Sign in with a confirmed email for more, or try again tomorrow.",
  stagePaused: 'Free agent use and free calls are paused until the 1st. Your balance still works.',
  // Slatebox Pro (Cloud, once settings.free.proRequiredFrom has passed)
  getPro: `Slatebox's agent comes with Slatebox Pro, ${PRO_MONTH}, or a balance. Get Pro or top up in your profile.`,
  // the same for a member who has not confirmed their email yet (a guest who just saved their work): Pro and a
  // balance both need a confirmed email, so confirming comes first (pay-route.mjs answers 'verify')
  getProUnverified: `Check your email to confirm your address. Then get Slatebox Pro, ${PRO_MONTH}, or add a balance to ask the agent.`,
  getProCalls: `Starting a call comes with Slatebox Pro, ${PRO_MONTH}, or a balance. Anyone can join a call that's already running.`,
  getProImages: 'Image search and image generation come with Slatebox Pro or a balance. Get Pro or top up in your profile.',
  // talking with the agent by voice (server/voice) is never in a free amount: Pro credits or a balance
  getProVoice: `Talking with the agent comes with Slatebox Pro, ${PRO_MONTH}, or a balance. Get Pro or top up in your profile.`,
  proPastDue: "Your Pro payment didn't go through, so your credits are paused. Update your card in your profile. Your balance still works.",
  // Pro held but paused (a late renewal, a card dispute): Your Pro says why; nothing here says to buy it again
  proPaused: `${PRO_PAUSED} Your balance still works.`,
  proAiToday: "You have used today's Pro credits for the agent. Top up in your profile.",
  proAiMonth: "You have used this month's Pro credits for the agent. Top up in your profile.",
  proCallsToday: "You have used today's Pro credits for starting calls. Top up in your profile.",
  proCallsMonth: "You have used this month's Pro credits for calls. Top up in your profile.",
  // a Slatebox Business team's shared pool (pool.mjs): the month is the team's
  poolAiMonth: "Your team has used this month's Slatebox Business agent use. Top up in your profile.",
  poolCallsMonth: "Your team has used this month's Slatebox Business calls. Top up in your profile.",
  proStopped: `Included agent use and calls are off for this account. Your balance still works. Write to us at ${BILLING_CONTACT_URL}.`,
  balanceTooLow: 'Your balance is too low for this request.',
  balanceVoiceOnly: 'Your balance covers voice but not video, so this call is voice. Top up for video.',
})

// The meter's words where they differ when own keys are on (settings.ownKeys): people may bring
// their own AI and call keys, which spend no Slatebox credits and come first.
export const OWN_KEY_COPY = Object.freeze({
  unverified: 'Confirm your email address to use the free amount each month. Your own key and your balance still work.',
  aiToday: "You've used today's free agent requests. Get Pro, add a balance, or use your own key.",
  aiMonth: "You've used this month's free agent requests. Get Pro, add a balance, or use your own key.",
  aiPaused: "Free use of Slatebox's agent is paused until the 1st. Your own key and your balance still work.",
  callsToday: "You have used today's free amount for starting calls. Add a Daily key or top up in your profile.",
  callsMonth: "You have used this month's free calls. Add a Daily key or top up in your profile.",
  callsPaused: 'Free calls are paused until the 1st. Calls on your own Daily key or your balance still work.',
  videoToVoice: 'Your free video for this month is used up, so this call is voice. Add a Daily key or top up for video.',
  freeStopped: `Free use is off for this account. Your own key and your balance still work. Write to us at ${BILLING_CONTACT_URL}.`,
  stagePaused: 'Free agent use and free calls are paused until the 1st. Your own keys and your balance still work.',
  getPro: `Slatebox's agent on its own models comes with Slatebox Pro, ${PRO_MONTH}, or a balance. Get Pro or top up in your profile, or use your own key: it spends no Slatebox credits.`,
  // an own key needs no confirmed email, so it works at once
  getProUnverified: `Check your email to confirm your address. Then get Slatebox Pro, ${PRO_MONTH}, or add a balance to ask the agent. Or use your own key now: it spends no Slatebox credits.`,
  getProCalls: `Starting a call comes with Slatebox Pro, ${PRO_MONTH}, or a balance, or use your own call key: it spends no Slatebox credits. Anyone can join a call that's already running.`,
  getProVoice: `Talking with the agent comes with Slatebox Pro, ${PRO_MONTH}, or a balance, or use your own voice key: it spends no Slatebox credits.`,
  proPastDue: "Your Pro payment didn't go through, so your credits are paused. Update your card in your profile. Your own keys and your balance still work.",
  proPaused: `${PRO_PAUSED} Your own keys and your balance still work.`,
  proAiToday: "You have used today's Pro credits for the agent. Add your own key or top up in your profile.",
  proAiMonth: "You have used this month's Pro credits for the agent. Add your own key or top up in your profile.",
  proCallsToday: "You have used today's Pro credits for starting calls. Add a Daily key or top up in your profile.",
  proCallsMonth: "You have used this month's Pro credits for calls. Add a Daily key or top up in your profile.",
  proStopped: `Included agent use and calls are off for this account. Your own key and your balance still work. Write to us at ${BILLING_CONTACT_URL}.`,
})
const WITH_OWN_KEYS = Object.freeze({ ...COPY, ...OWN_KEY_COPY })
/** The meter's words for this server: with own keys where they are on (settings.ownKeys), else without. */
export const copyFor = settings => (settings?.ownKeys === true ? WITH_OWN_KEYS : COPY)

// Whether included AI and calls need Slatebox Pro at this moment (settings.free.proRequiredFrom).
// Anything but 'now' or a moment that has passed is "never": a mistyped stored value never takes
// the included amount away (deploy settings are checked at start, resolveMetering).
export function proNeeded(settings, now = Date.now()) {
  const from = settings?.free?.proRequiredFrom
  if (from === PRO_SWITCH.now) return true
  return typeof from === 'number' && Number.isFinite(from) && now >= from
}

/** A switch setting as stored: 'now', 'never' (also for null or nothing), a moment in ms, or an
 *  ISO day ('2026-11-22', 00:00 UTC). Throws for anything else. */
export function proSwitchValue(value) {
  if (value === undefined || value === null || value === PRO_SWITCH.never) return PRO_SWITCH.never
  if (value === PRO_SWITCH.now) return PRO_SWITCH.now
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const ms = Date.parse(`${value}T00:00:00Z`)
    if (Number.isFinite(ms) && new Date(ms).toISOString().startsWith(value)) return ms
  }
  throw new Error(`settings metering proRequiredFrom is "now", "never" or a date (YYYY-MM-DD), not ${JSON.stringify(value)}.`)
}

function creditCost(value, where) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 1_000_000_000) {
    throw new Error(`settings metering ${where}creditCostMicrosPerMonth is the monthly provider cost of Pro credits in micro-dollars (3750000 is $3.75).`)
  }
  return value
}

/**
 * The meter's settings: the defaults, then the deploy settings (Meteor.settings.metering:
 * proRequiredFrom, creditCostMicrosPerMonth, personalAllowance, guestAllowance, guestAllowancePerAddress and agentAllowance, e.g. 'now'
 * on Cloud), then what an administrator
 * stored (SystemSettings 'metering', the admin page). The credit size resizes every allowance
 * (sizeCredits) unless that allowance is itself set. Throws for a wrong deploy value.
 */
export function resolveMetering({ stored = {}, deploy = {}, ownKeys = false } = {}) {
  const deployFree = {}
  if (deploy?.proRequiredFrom !== undefined) deployFree.proRequiredFrom = proSwitchValue(deploy.proRequiredFrom)
  if (deploy?.creditCostMicrosPerMonth !== undefined) deployFree.creditCostMicrosPerMonth = creditCost(deploy.creditCostMicrosPerMonth, '')
  const storedFree = { ...(stored?.free || {}) }
  const cost = storedFree.creditCostMicrosPerMonth ?? deployFree.creditCostMicrosPerMonth ?? DEFAULT_METERING.free.creditCostMicrosPerMonth
  const free = { ...DEFAULT_METERING.free, ...sizeCredits(creditCost(cost, 'free.')), ...deployFree, ...storedFree }
  free.proRequiredFrom = free.proRequiredFrom === null || free.proRequiredFrom === undefined ? PRO_SWITCH.never : free.proRequiredFrom
  return {
    ...DEFAULT_METERING, ...stored,
    free,
    budget: { ...DEFAULT_METERING.budget, ...stored?.budget },
    topUp: { ...DEFAULT_METERING.topUp, ...stored?.topUp },
    // deploy settings metering.personalAllowance, then an administrator's (checked: a wrong deploy value stops the start)
    personalAllowance: resolvePersonalAllowance({ deploy: deploy?.personalAllowance, stored: stored?.personalAllowance }),
    // deploy settings metering.guestAllowance and metering.guestAllowancePerAddress, then an administrator's (checked the same way)
    ...resolveGuestAllowance({ deploy: deploy?.guestAllowance, stored: stored?.guestAllowance, deployPerAddress: deploy?.guestAllowancePerAddress, storedPerAddress: stored?.guestAllowancePerAddress }),
    // deploy settings metering.agentAllowance, then an administrator's (AI control → Free agent allowance; checked the same way)
    agentAllowance: resolveAgentAllowance({ deploy: deploy?.agentAllowance, stored: stored?.agentAllowance }),
    // deploy settings metering.absorbed, then an administrator's: the day's ceiling on failed attempts Slatebox pays for (absorbed.mjs)
    absorbed: resolveAbsorbed({ deploy: deploy?.absorbed, stored: stored?.absorbed }),
    // deploy settings metering.nothingMade, then an administrator's: infographics a day that may end uncharged (when-made.mjs)
    nothingMade: resolveNothingMade({ deploy: deploy?.nothingMade, stored: stored?.nothingMade }),
    // deploy settings metering.education, then an administrator's (Admin › Education; checked the same way)
    education: resolveEducation({ deploy: deploy?.education, stored: stored?.education }),
    // deploy settings metering.staffDomains and metering.staffMonthlyCapMicros, then an administrator's
    // (Admin › AI control › Slatebox staff; a wrong deploy value stops the start): staff.mjs
    ...resolveStaff({ deploy, stored }),
    // whether own AI and call keys pay here (own-keys.mjs): the vault and the administrator's switch
    // say so at each read (meteor.js), never a stored meter setting
    ownKeys: ownKeys === true,
  }
}

// Cloud settings turn the meter on, and only on Slatebox Cloud: `cloud` is whether this server is
// Cloud by its signed Cloud key (server/cloud-lock.mjs), false unless the caller says so. Anywhere
// else there is no meter, whatever metering.enabled says (owner decision, 2026-11-24): a
// self-hosted server cannot switch on a paid meter of its own.
// It fails closed: only public.env 'selfhost' or 'dev' may leave metering.enabled out (and run
// with no meter). Production refuses to start without the meter; any env but 'selfhost' and 'dev'
// that turns the meter on refuses to start without its Cloud key; and any other env, including a
// missing or misspelled one, must say true or false, so a settings mistake never means "no limits".
const UNMETERED_ENVS = new Set(['selfhost', 'dev'])
export function meteringEnabled(settings = {}, { cloud = false } = {}) {
  const env = settings.public?.env
  const enabled = settings.metering?.enabled
  if (env === 'prod' && enabled !== true) {
    throw new Error('Slatebox Cloud does not start without the meter: set metering.enabled to true in the server settings.')
  }
  if (!UNMETERED_ENVS.has(env) && typeof enabled !== 'boolean') {
    throw new Error(`Set metering.enabled to true or false in the server settings (public.env is ${env === undefined ? 'missing' : JSON.stringify(env)}; only "selfhost" and "dev" may leave it out).`)
  }
  if (enabled !== true) return false
  if (cloud !== true) {
    // A self-hosted server ('selfhost') or a laptop ('dev') that asks for the meter simply has none.
    // Any other env that asks for it (prod, test, a Cloud deploy) is meant to be Slatebox Cloud:
    // run unmetered there and AI and calls would be unlimited on Slatebox's providers, so a missing,
    // expired or wrong-host Cloud key stops the start instead.
    if (!UNMETERED_ENVS.has(env)) throw new Error(`This server asks for the meter (metering.enabled) but has no accepted Slatebox Cloud key for its host (settings.enterprise.license, kind cloud), so it does not start: the meter runs only on Slatebox Cloud (public.env is ${env === undefined ? 'missing' : JSON.stringify(env)}).`)
    return false
  }
  return true
}

// What an own key pays for. Image search and image generation always use Slatebox's own
// Google and Stability keys, so an own AI key never covers them.
const OWN_KEY_FAMILY = Object.freeze({ ai: 'ai', voice: 'daily', video: 'daily' })
export const ownKeyCovers = kind => Boolean(OWN_KEY_FAMILY[kind])

const pad = n => String(n).padStart(2, '0')
export function monthKey(now) {
  const d = new Date(now)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`
}
export function dayKey(now) {
  const d = new Date(now)
  return `${monthKey(now)}-${pad(d.getUTCDate())}`
}
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export function nextMonthStart(now) {
  const d = new Date(now)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1)
}
export function resetsOn(now) {
  return '1 ' + MONTHS[new Date(nextMonthStart(now)).getUTCMonth()]
}

// The stage of the global free budget: the highest of this month's share of P, the admin
// hold, and the daily rule (a day that reaches P / 20 runs at the 100 percent rules).
export function budgetLevel({ monthFreeMicros = 0, todayFreeMicros = 0, budget }) {
  const percent = budget.monthlyMicros > 0 ? (monthFreeMicros / budget.monthlyMicros) * 100 : 1000
  const steps = [budget.pauseAiAt, budget.pauseCallsAt, budget.smallerAiAt, budget.videoToVoiceAt, budget.alertAt]
  let level = steps.find(step => percent >= step) ?? 0
  level = Math.max(level, HOLDS[budget.hold] ?? 0)
  const dailyCeilingHit = todayFreeMicros >= budget.monthlyMicros / budget.dailyCeilingDivisor
  if (dailyCeilingHit) level = Math.max(level, budget.pauseCallsAt)
  return { level, percent, dailyCeilingHit }
}

export function aiActionsPerDay(settings, level) {
  return level >= settings.budget.smallerAiAt ? settings.budget.reducedAiActionsPerDay : settings.free.aiActionsPerDay
}

export function videoAllowance(settings) {
  return settings.free.videoMinutesPerMonth
}

function callMicros(kind, minutes) {
  return Math.ceil(minutes * (kind === 'video' ? CALL_PRICES.videoMicros : CALL_PRICES.voiceMicros))
}

const PAID_GUEST = 'Your Slatebox Pro is paid for. To use it, open the link we emailed you, or save your work.'

function refuse(code, message) { return { ok: false, code, message } }
const isCall = kind => kind === 'voice' || kind === 'video'

// Free route for one kind, or the reason it is not available.
function freeCheck({ kind, person, usage, level, settings, estimateMicros, minutes, running, countsAsDraft }) {
  const { free, budget } = settings
  // a paid Slatebox Pro is proof enough: a guest who just paid has Pro at once, before confirming (pro-claim.mjs)
  if (!amountUsable(person)) return 'unverified'
  if (person.freeStopped) return 'free-stopped'
  if (isCall(kind)) {
    if (level >= budget.pauseCallsAt) return 'calls-paused'
    if (kind === 'video' && level >= budget.videoToVoiceAt) return 'video-stage'
    const allowance = kind === 'video' ? videoAllowance(settings) : free.voiceMinutesPerMonth
    const used = kind === 'video' ? usage.videoMinutesMonth : usage.voiceMinutesMonth
    if ((used || 0) + minutes > allowance) return 'calls-month'
    // the daily ceiling bounds starting a call, never a call already running
    if (!running && (usage.freeMicrosToday || 0) + callMicros(kind, minutes) > free.perPersonMicrosPerDay) return 'calls-today'
    return null
  }
  if (level >= budget.pauseAiAt) return 'ai-paused'
  if (countsAsDraft !== false && kind === 'ai' && (usage.aiActionsToday || 0) >= aiActionsPerDay(settings, level)) return 'ai-today'
  if ((usage.aiMicrosMonth || 0) + estimateMicros > free.aiMicrosPerMonth) return 'ai-month'
  if ((usage.freeMicrosToday || 0) + estimateMicros > free.perPersonMicrosPerDay) return 'ai-today'
  return null
}

function balanceRoute({ kind, person, teamId, wallets, estimateMicros, minutes, settings }) {
  const need = isCall(kind) ? callMicros(kind, minutes) : estimateMicros
  const needWithMargin = Math.ceil(need * (100 + settings.marginPercent) / 100)
  let frozen = false
  for (const [type, id, wallet] of [['user', person.id, wallets.personal], ['org', teamId, wallets.team]]) {
    if (!id || !wallet) continue
    if (wallet.frozen) { frozen = true; continue }
    // a balance being refunded pays for nothing new
    if (wallet.refunding) continue
    // money from a top-up younger than the hold may not pay for video (fraud hold)
    const spendable = wallet.balanceMicros - (wallet.heldMicros || 0) - (kind === 'video' ? wallet.recentTopUpMicros || 0 : 0)
    if (spendable >= needWithMargin) return { ok: true, route: 'balance', payer: { type, id }, kind }
  }
  return frozen ? 'frozen' : null
}

const messagesOf = copy => Object.freeze({
  unverified: copy.unverified, 'ai-today': copy.aiToday, 'ai-month': copy.aiMonth, 'ai-paused': copy.aiPaused,
  'calls-today': copy.callsToday, 'calls-month': copy.callsMonth, 'calls-paused': copy.callsPaused, 'video-stage': copy.callsMonth,
  'presentations-today': copy.presentationsToday, frozen: copy.frozen, 'free-stopped': copy.freeStopped, balance: copy.balanceLow,
  pro: copy.getPro, 'pro-calls': copy.getProCalls, 'pro-images': copy.getProImages, 'pro-voice': copy.getProVoice, 'pro-past-due': copy.proPastDue,
})
// The same refusals in Pro's words, for a person whose included amount is Slatebox Pro.
const proMessagesOf = copy => Object.freeze({
  'ai-today': copy.proAiToday, 'ai-month': copy.proAiMonth, 'calls-today': copy.proCallsToday, 'calls-month': copy.proCallsMonth,
  'video-stage': copy.proCallsMonth, 'free-stopped': copy.proStopped,
})
const MESSAGES = { cloud: messagesOf(COPY), own: messagesOf(WITH_OWN_KEYS) }
const PRO_MESSAGES = { cloud: proMessagesOf(COPY), own: proMessagesOf(WITH_OWN_KEYS) }
const wordsFor = settings => (settings?.ownKeys === true ? 'own' : 'cloud')
// The refusal for a code; `who.pro` (a decision or a person on Pro credits) words it as Pro;
// `settings.ownKeys` (own keys on) words it with own keys; `who.pool` words a team pool's month.
const POOL_MESSAGES = Object.freeze({ 'ai-month': 'poolAiMonth', 'calls-month': 'poolCallsMonth', 'video-stage': 'poolCallsMonth' })
export const messageFor = (code, who = null, settings = null) => {
  if (code === 'staff-cap') return STAFF_CAP_MESSAGE
  const words = wordsFor(settings)
  // a Business pool's month is the team's (pool.mjs); its day caps are the person's, in Pro's words
  if (who?.pool && POOL_MESSAGES[code]) return copyFor(settings)[POOL_MESSAGES[code]] || COPY[POOL_MESSAGES[code]]
  return (who?.pro && PRO_MESSAGES[words][code]) || MESSAGES[words][code] || copyFor(settings).aiToday
}

// What Slatebox Pro is needed for when a person without it asks: which code, by kind.
const IMAGE_KINDS = new Set(['imageSearch', 'imageGeneration'])
// The meter features of talking with the agent (ai-control/catalogue.mjs, the voice parts): AI
// spend, but never from a free amount, only Pro credits, a balance or an own key.
export const VOICE_METER_FEATURES = Object.freeze(['voice', 'voice-chat', 'voice-interview'])
const isVoice = input => input.kind === 'ai' && VOICE_METER_FEATURES.includes(input.feature)
function proCode(kind, person, voice = false) {
  if (person.proPastDue) return 'pro-past-due'
  if (voice) return 'pro-voice'
  if (isCall(kind)) return 'pro-calls'
  if (IMAGE_KINDS.has(kind)) return 'pro-images'
  return 'pro'
}

// The AI uses open to a guest (on their own slate) and to an account whose email is not
// confirmed yet, from the free budget: the presentation plan, the core of Present.
const GUEST_FEATURES = new Set(['presentation'])
const guestUse = input => input.kind === 'ai' && GUEST_FEATURES.has(input.feature)

// The guest route: the free budget's limits, with its own daily count of plans.
function guestRoute(input, person) {
  const { settings, usage = {}, estimateMicros = 0 } = input
  const { free, budget } = settings
  const copy = copyFor(settings)
  const { level } = budgetLevel({ ...(input.global || {}), budget })
  if (person.freeStopped) return refuse('free-stopped', copy.freeStopped)
  if (level >= budget.pauseAiAt) return refuse('ai-paused', copy.aiPaused)
  // guestPresentationsPerDay: 0 turns the free presentation plan off for everyone
  if (!(free.guestPresentationsPerDay > 0)) return refuse('presentations-today', copy.presentationsToday)
  if ((usage.aiActionsToday || 0) >= free.guestPresentationsPerDay) return refuse('presentations-today', copy.presentationsToday)
  if ((usage.aiMicrosMonth || 0) + estimateMicros > free.aiMicrosPerMonth) return refuse('ai-month', copy.aiMonth)
  if ((usage.freeMicrosToday || 0) + estimateMicros > free.guestMicrosPerDay) return refuse('ai-today', copy.aiToday)
  return {
    ok: true, route: 'free', payer: { type: 'user', id: person.id }, kind: input.kind, level, guest: true,
    draftsPerDay: free.guestPresentationsPerDay, perAddressPerDay: free.guestPresentationsPerAddressPerDay,
  }
}

// The features Slatebox's paid plans pay for on Slatebox's own bindings (Slatebox Live: listening to a
// call and building its slate, enterprise/server/live). Their server code alone sets planPaid, after it
// checked the plan (Pro, or a Business team) and the plan's own allowance of listening minutes; the
// meter then pays from the shared budget, never from a person's own key, their Pro credits or their
// balance, and they are charged nothing. A browser's input never sets it.
export const PLAN_PAID_FEATURES = Object.freeze(['call-build', 'call-listen'])
// Building a public course by conversation (server/learn/public-caps.mjs, owner 2026-12-03): Slatebox pays on its own
// bindings, guests included, inside the build's own ledger ('course-public-build': a spending limit a build by tier and
// Cloud's day). Its server code sets planPaid only after the ledger set the call's share aside; an own key's build never
// sets it (the key pays). Never the free agent allowance (agent-allowance.mjs AGENT_FEATURES does not list it).
export const SPONSORED_FEATURES = Object.freeze(['course-public-build'])

// The plan route: the shared budget's AI pause and an administrator's stop on the person still stop
// it; nothing else here does.
function planRoute(input) {
  const { kind, person, settings } = input
  if (!person || (person.anonymous && !SPONSORED_FEATURES.includes(input.feature))) return refuse('guest', copyFor(settings || {}).guestAI)
  if (person.freeStopped) return refuse('free-stopped', copyFor(settings || {}).freeStopped)
  if (settings) {
    const { level } = budgetLevel({ ...(input.global || {}), budget: settings.budget })
    if (level >= settings.budget.pauseAiAt) return refuse('ai-paused', copyFor(settings).aiPaused)
  }
  return { ok: true, route: 'plan', payer: { type: 'user', id: person.id }, kind }
}
export const isPlanPaid = input => input?.planPaid === true && (PLAN_PAID_FEATURES.includes(input.feature) || SPONSORED_FEATURES.includes(input.feature))

// route's own decision, before the words for paused Pro.
function decide(input) {
  if (isPlanPaid(input)) return planRoute(input)
  const { kind, person, teamId = null, keys = {}, settings } = input
  // The guest allowance (allowance.mjs): a guest's turn of the start page's interview, or the build of its tile. A
  // guest has no other way to pay, so past it the words say to save the account (code guest: the pay sheet asks them to).
  const guest = settings ? guestAllowanceCheck({
    kind, feature: input.feature, person, usage: input.usage || {}, settings, taken: input.allowanceTaken ?? null,
    level: budgetLevel({ ...(input.global || {}), budget: settings.budget }).level,
  }) : null
  if (guest?.ok) {
    return { ok: true, route: 'allowance', payer: { type: 'user', id: person.id }, kind, allowance: { feature: guest.feature, perDay: guest.perDay, perAddress: guest.perAddress, guest: true } }
  }
  if (guest) return refuse('guest', guest.noAddress ? GUEST_NO_ADDRESS : guestUsedUpWords(input.feature, guest.reason))
  // An own key that serves this request pays for it: it never uses the allowance.
  const family = settings?.ownKeys === true ? OWN_KEY_FAMILY[kind] : null
  const ownKey = Boolean(family && (keys.personal?.[family] || (teamId && keys.team?.[family])))
  // Slatebox staff (staff.mjs): their agent requests skip every customer allowance and cap (and count in
  // none of them), bounded only by the staff monthly safety cap. An own key of theirs still pays first.
  if (!ownKey && person?.staff === true && !person.anonymous && STAFF_KINDS.has(kind)) return staffRoute(input)
  // The personalization allowance (allowance.mjs): Slatebox pays, on its own binding, counted in the
  // shared budget, with no Pro needed. Past it, the meter below decides as it always has.
  const allowance = ownKey || !settings ? null : allowanceCheck({
    kind, feature: input.feature, person, usage: input.usage || {}, settings, taken: input.allowanceTaken ?? null,
    level: budgetLevel({ ...(input.global || {}), budget: settings.budget }).level,
  })
  if (allowance?.ok) {
    return { ok: true, route: 'allowance', payer: { type: 'user', id: person.id }, kind, allowance: { feature: allowance.feature, perDay: allowance.perDay } }
  }
  // The free agent allowance (agent-allowance.mjs): a guest's or a person's without the included amount
  // (no Pro where Pro is needed) few agent requests a day, on Slatebox's own models, paid by Slatebox.
  const agent = ownKey || !settings ? null : agentAllowanceCheck({
    kind, feature: input.feature, person, usage: input.usage || {}, settings, taken: input.allowanceTaken ?? null, countsAsDraft: input.countsAsDraft, inside: input.inside === true, joined: input.joined === true,
    level: budgetLevel({ ...(input.global || {}), budget: settings.budget }).level,
  })
  if (agent?.ok) {
    return {
      ok: true, route: 'allowance', payer: { type: 'user', id: person.id }, kind,
      allowance: { feature: input.feature, agent: true, tier: agent.tier, perDay: agent.perDay, perAddress: agent.perAddress, left: agent.left, counts: agent.counts },
    }
  }
  const decision = meterRoute(input)
  // Today's allowance is used up and the meter has nothing else for this person (no Pro, no balance):
  // the words say so plainly, and the way on is the same (Get Pro, top up, an own key).
  if (!decision.ok && allowance?.usedUp && decision.code === 'pro') {
    const base = messageFor('pro', null, settings)
    const rest = decision.message.startsWith(base) ? decision.message.slice(base.length) : ''
    return { ...decision, message: usedUpWords(input.feature, settings, allowance.reason) + rest, allowance: 'used-up', limit: 'personal' }
  }
  if (!decision.ok && agent) return agentRefusal(agent, decision, settings)
  return decision
}

// The refusals whose words offer Pro, or a card to fix for it.
const PRO_NEEDED = new Set(['pro', 'pro-calls', 'pro-images', 'pro-voice', 'pro-past-due'])

/**
 * route({ kind: 'ai'|'imageSearch'|'imageGeneration'|'voice'|'video', person, teamId, keys, usage, wallets, global,
 *         estimateMicros, minutes, running, countsAsDraft, feature, settings, now, allowanceTaken?, planPaid?, inside? })
 * inside: it runs inside a free agent request that already took one of today's (agent-allowance.mjs agentAllowanceCheck). joined: it is part of that one and takes none.
 * planPaid: true only from server code that checked the person's plan (PLAN_PAID_FEATURES): route plan.
 * usage.allowanceToday: { feature: uses today } (allowance.mjs allowanceUsage). allowanceTaken: the
 *   allowance's hold was refused ('used-up' | 'tried' | 'paused', meter-core.mjs), so the meter decides.
 * person: { id, anonymous, emailVerified, freeStopped, included?, pro?, proPastDue?, creditShare?, pool?, education? }
 *   staff: Slatebox staff (staff.mjs isStaff): AI, image search and image generation take the staff route
 *   (usage.staffMonthMicros: all staff's spend and holds this month), unless their own key pays.
 *   education: a verified teacher or staff member (education.mjs): settings given are already theirs
 *   (creditsForEducation), and an ok free decision carries it for the hold.
 *   pool: a Slatebox Business team's shared pool ({ id, members }, pool.mjs); settings and the month's
 *   usage given are then the team's (meteor.js routeFor), and an ok free decision carries it.
 *   included: whether the monthly amount is theirs (Slatebox Pro, or anyone before
 *   settings.free.proRequiredFrom; left out means included). pro: on Slatebox Pro, so the shared
 *   budget's stages do not apply. proPastDue: Pro whose last payment failed. creditShare: the
 *   part of this month Pro covers (monthShare), when less than all of it: the month's allowances
 *   are cut to it, and an ok decision carries it for the hold (meter-core.mjs).
 * → { ok: true, route: 'plan'|'byok'|'staff'|'allowance'|'free'|'balance', payer, kind, keyOwner?, fellBackToVoice?, notice?,
 *     guest?, draftsPerDay?, perAddressPerDay?, pro?, creditShare?, allowance? }  (guest… on the guest route: see guestRoute)
 * → { ok: false, code, message, allowance?: 'used-up', limit?: 'agent' | 'personal' }
 *   limit: which free allowance ran out: the free agent requests (agent) or a personalization allowance (personal)
 * Order: the plan route (planPaid, its features only), the guest allowance (the start page's features), own key,
 * the personalization allowance (its features only), the free agent allowance (agent features, for a guest or a
 * person without the included amount: agent-allowance.mjs), the included amount (Pro credits), balance. Video
 * that cannot run falls back to voice. usage.agentToday: { uses, micros } (agent-allowance.mjs agentUsage).
 */
export function route(input) {
  const decision = decide(input)
  // a guest who has paid already (pro-claim.mjs: the address has an account, which their Pro moves to): told where it is, never to buy it
  if (!decision.ok && input.person?.anonymous && input.person.pro === true && (decision.code === 'guest' || decision.code === 'presentations-today' || decision.allowance === 'used-up')) return { ...decision, message: PAID_GUEST }
  // someone whose Pro is paused is never told to get it: the words send them to Your Pro
  if (decision.ok || !input.person?.proPaused || !PRO_NEEDED.has(decision.code)) return decision
  const usedUp = decision.allowance === 'used-up' ? (input.inside === true ? `${TAKES_TWO} ` : "You've used today's free agent requests. ") : ''
  const copy = copyFor(input.settings)
  const low = decision.message.endsWith(copy.balanceTooLow) ? ` ${copy.balanceTooLow}` : ''
  return { ...decision, message: usedUp + (low ? PRO_PAUSED + low : copy.proPaused) }
}

// The meter's refusal for a person whose free agent requests are used up (or not given today): what
// was free and why it is not now, then the way on (save your work, confirm your email, Pro, a balance,
// an own key). "You've used today's N" only when the day's uses are; any other reason says itself with
// no count (agent-allowance.mjs agentPausedWords). The meter's own code and pay sheet action stay.
/** The way on for a guest whose network's share is used up: saving and confirming an email (members count apart). */
export const GUEST_CONFIRM_WAY = 'Save your work and confirm your email to keep using the agent.'
const GUEST_CONFIRM_NOW = 'To make it today, save your work and confirm your email.'

function agentRefusal(agent, decision, settings) {
  const paused = agentPausedWords(agent.reason, agent.tier)
  if (agent.tier === 'guest') {
    // a guest has no other way to pay: the pay sheet asks them to save their work (code guest)
    if (agent.usedUp) return { ...decision, message: agentUsedUpWords('guest', agent.perDay, settings, agent.level, agent), allowance: 'used-up', limit: 'agent' }
    if (!paused) return decision
    // saving their work brings a member's requests only where the reason is the guests' own part of the day
    if (agent.reason === 'guest-cloud' || agent.reason === 'busy' || agent.reason === 'crowded') return { ...decision, message: paused }
    // a network's guest share used up (or no usable address): an unconfirmed member shares the guests' count, so
    // saving alone brings nothing here; a confirmed email moves them to the members' own count (launch 2026-12-05)
    if (agent.reason === 'address' || agent.reason === 'address-one' || agent.reason === 'no-address') return { ...decision, message: `${paused} ${GUEST_CONFIRM_WAY}` }
    // too little left there for this request only: a confirmed member has neither of those two shares to fit in
    if (agent.reason === 'address-part' || agent.reason === 'guest-cloud-part') return { ...decision, message: `${paused} ${GUEST_CONFIRM_NOW}` }
    return { ...decision, message: `${paused} Save your work to keep your slate.` }
  }
  if (agent.usedUp) {
    const bases = [messageFor('pro', null, settings), copyFor(settings).getProUnverified]
    const base = decision.code === 'pro' ? bases.find(b => decision.message.startsWith(b)) : null
    const words = agentUsedUpWords(agent.tier, agent.perDay, settings, agent.level, agent)
    const message = base !== null && base !== undefined
      ? words + decision.message.slice(base.length)
      : `${agent.inside ? TAKES_TWO : "You've used today's free agent requests."} ${decision.message}`
    return { ...decision, message, allowance: 'used-up', limit: 'agent' }
  }
  if (agent.reason === 'busy' || agent.reason === 'crowded') return { ...decision, message: paused }
  return paused ? { ...decision, message: `${paused} ${decision.message}` } : decision
}

// The kinds of use a staff account's requests skip customer metering for: Slatebox's AI and its image
// services. Calls stay on the meter's own route (Pro credits, a balance or a call key).
export const STAFF_KINDS = new Set(['ai', 'imageSearch', 'imageGeneration'])

// The staff route (staff.mjs): refused only by the staff monthly safety cap; never Pro credits, the
// allowances, the shared budget's stages or a guest or network cap.
function staffRoute(input) {
  const { kind, person, settings } = input
  if (staffCapCheck({ usage: input.usage || {}, estimateMicros: input.estimateMicros ?? 0, settings })) return refuse('staff-cap', STAFF_CAP_MESSAGE)
  return { ok: true, route: 'staff', payer: { type: 'user', id: person.id }, kind, staff: true }
}

// The meter's own decision, without the allowance.
function meterRoute(input) {
  const { kind, person, teamId = null, keys = {}, wallets = {}, now } = input
  // the month Pro starts or ends in gives only its share of the month's credits (monthShare)
  const share = person?.included !== false && typeof person?.creditShare === 'number' && person.creditShare < 1 ? person.creditShare : null
  const settings = creditsForShare(input.settings, share)
  const copy = copyFor(settings)
  const messages = MESSAGES[wordsFor(settings)]
  const usage = input.usage || {}
  const minutes = input.minutes ?? 10
  const estimateMicros = input.estimateMicros ?? 0
  if (person?.anonymous && guestUse(input)) return guestRoute(input, person)
  if (!person || person.anonymous) return refuse('guest', isCall(kind) ? copy.guestCall : copy.guestAI)

  // Own keys pay first where they are on (settings.ownKeys): no Slatebox credits, no Pro needed.
  // An AI key counts only when the person's own choice serves this feature (keys.*.ai, meteor.js).
  const family = settings.ownKeys === true ? OWN_KEY_FAMILY[kind] : null
  if (family && keys.personal?.[family]) return { ok: true, route: 'byok', payer: { type: 'user', id: person.id }, kind, keyOwner: { type: 'user', id: person.id } }
  if (family && teamId && keys.team?.[family]) return { ok: true, route: 'byok', payer: { type: 'user', id: person.id }, kind, keyOwner: { type: 'org', id: teamId } }

  // Paying people are not paused by the shared budget: Pro credits skip its stages (level 0),
  // and each person's own day and month caps still hold.
  const pro = person.pro === true
  const level = pro ? 0 : budgetLevel({ ...(input.global || {}), budget: settings.budget }).level
  const args = { ...input, usage, minutes, estimateMicros, level, settings, now }

  // Without the included amount (no Pro once Pro is needed): the free presentation plan, then a
  // balance, else what Pro or a balance (or an own key) would give. Talking with the agent takes
  // Pro credits or a balance the same way, wherever Pro is needed or not.
  if (person.included === false || (isVoice(input) && !pro)) {
    if (guestUse(input)) {
      const plan = guestRoute(input, person)
      if (plan.ok) return plan
    }
    const paid = balanceRoute(args)
    if (paid?.ok) return paid
    if (kind === 'video') {
      const voice = route({ ...input, kind: 'voice' })
      return voice.ok ? { ...voice, fellBackToVoice: true, notice: copy.balanceVoiceOnly } : voice
    }
    if (paid === 'frozen') return refuse('frozen', copy.frozen)
    const code = proCode(kind, person, isVoice(input))
    const hasSome = [wallets.personal, wallets.team].some(w => (w?.balanceMicros || 0) > 0)
    if (hasSome) return refuse(code, `${messages[code]} ${copy.balanceTooLow}`)
    // a member whose email is not confirmed is told to confirm it first: nothing can be bought before
    return refuse(code, code === 'pro' && !person.emailVerified ? copy.getProUnverified : messages[code])
  }
  // An unconfirmed email has no free amount, except the presentation plan; its balance still pays.
  if (!amountUsable(person) && guestUse(input)) {
    const plan = guestRoute(input, person)
    if (plan.ok) return plan
    const paid = balanceRoute(args)
    return paid?.ok ? paid : plan
  }
  const free = freeCheck(args)
  // a Business pool member (pool.mjs): the hold and the record use the team's month counter
  if (!free) return { ok: true, route: 'free', payer: { type: 'user', id: person.id }, kind, level, ...(pro && { pro: true }), ...(share !== null && { creditShare: share }), ...(person.pool && { pool: person.pool }), ...(person.education && { education: true }) }
  const paid = balanceRoute(args)
  if (paid?.ok) return paid

  if (kind === 'video') {
    const voice = route({ ...input, kind: 'voice' })
    if (voice.ok) return { ...voice, fellBackToVoice: true, notice: copy.videoToVoice }
    return voice
  }
  const code = paid === 'frozen' && free !== 'unverified' && free !== 'free-stopped' ? 'frozen' : free
  return refuse(code, messageFor(code, { pro, pool: person.pool }, settings))
}

const hoursOfFour = minutes => Math.max(0, Math.floor(minutes / 4 / 60 * 2) / 2)
const halves = hours => (hours % 1 ? `${Math.floor(hours) || ''}½` : String(hours))
const hoursWords = hours => `about ${halves(hours)} ${hours === 1 ? 'hour' : 'hours'}`

/**
 * Pro credits in plain words, from the meter's own numbers: the profile, and the same figures the
 * site and the docs state. Drafts a month are counted at a workshop draft's estimate (the most a
 * draft is held for before it runs), so "about" is never more than the month's AI gives.
 */
export function proCreditsInWords(free = DEFAULT_METERING.free) {
  const drafts = Math.floor((free.aiMicrosPerMonth || 0) / ESTIMATES.workshop)
  // a round "about": down to tens, never more than the month's AI gives
  const draftsPerMonth = drafts >= 10 ? Math.floor(drafts / 10) * 10 : drafts
  const voiceHours = hoursOfFour(free.voiceMinutesPerMonth || 0)
  const videoHours = hoursOfFour(free.videoMinutesPerMonth || 0)
  return {
    costDollars: Math.round((free.creditCostMicrosPerMonth ?? fullUseMicros(free)) / 10_000) / 100,
    draftsPerDay: free.aiActionsPerDay,
    draftsPerMonth,
    voiceHours,
    videoHours,
    sentence: `Each month: about ${draftsPerMonth} AI drafts (up to ${free.aiActionsPerDay} a day), ${hoursWords(voiceHours)} of four-person voice calls and ${hoursWords(videoHours)} of four-person video calls.`,
  }
}

// What a refund of this wallet sends back to the card, in cents; anything with no card charge
// to go back to is closed by the refund (wallet-stripe.mjs refundWallet).
export const refundableCents = wallet => Math.floor(Math.max(0, Math.min(wallet?.refundableMicros || 0, wallet?.balanceMicros || 0)) / 10_000)

// What a person sees in Profile → Credits. Plain numbers only.
// included: whether the month's amount is theirs (Pro, or anyone before proRequiredFrom);
// pro: on Slatebox Pro; needsPro: Pro is needed now and they do not have it.
export function allowanceSummary({ person, usage = {}, wallets = {}, global = {}, settings, now, keys = {}, teamId = null }) {
  const pro = person?.pro === true
  const included = person?.included !== false
  // what Pro includes in a whole month, for the words; this month's allowances may be a share of it
  const wholeMonth = settings.free
  const partMonth = included && typeof person?.creditShare === 'number' && person.creditShare < 1
  settings = creditsForShare(settings, included ? person?.creditShare : null)
  const { level } = pro ? { level: 0 } : budgetLevel({ ...global, budget: settings.budget })
  const perDay = aiActionsPerDay(settings, level)
  const monthUsedUp = (usage.aiMicrosMonth || 0) >= settings.free.aiMicrosPerMonth
  const todayUsedUp = (usage.freeMicrosToday || 0) >= settings.free.perPersonMicrosPerDay
  let stageNote = null
  if (included && !pro) {
    if (level >= settings.budget.pauseAiAt) stageNote = copyFor(settings).stagePaused
    else if (level >= settings.budget.pauseCallsAt) stageNote = copyFor(settings).callsPaused
  }
  // an unconfirmed (and unpaid) or stopped account, or one without the included amount, has none to use, so none is shown as left
  const noFree = !included || !amountUsable(person) || person?.freeStopped === true
  const cents = micros => Math.floor((micros || 0) / 10_000)
  return {
    aiLeftToday: noFree || monthUsedUp || todayUsedUp || level >= settings.budget.pauseAiAt ? 0 : Math.max(0, perDay - (usage.aiActionsToday || 0)),
    aiPerDay: perDay,
    aiMonthUsedUp: monthUsedUp,
    voiceHoursLeft: noFree ? 0 : hoursOfFour(settings.free.voiceMinutesPerMonth - (usage.voiceMinutesMonth || 0)),
    videoHoursLeft: noFree ? 0 : hoursOfFour(videoAllowance(settings) - (usage.videoMinutesMonth || 0)),
    resetsOn: resetsOn(now),
    balanceCents: cents(wallets.personal?.balanceMicros),
    ...(teamId && wallets.team && { teamBalanceCents: cents(wallets.team.balanceMicros) }),
    keys: { ai: keys.ai ?? null, daily: keys.daily ?? null },
    stageNote,
    included,
    pro,
    // the month Pro starts or ends in: what is left is counted from its share of the month
    ...(partMonth && { partMonth: true }),
    needsPro: proNeeded(settings, now) && !pro,
    // a Business team's shared pool (pool.mjs): the month's amounts above are the team's
    ...(person?.pool && { teamPool: { members: person.pool.members } }),
    proRequiredFrom: settings.free.proRequiredFrom ?? PRO_SWITCH.never,
    credits: proCreditsInWords(wholeMonth),
  }
}
