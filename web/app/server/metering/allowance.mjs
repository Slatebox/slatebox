// The personalization allowance (owner, 2026-11-26): on Slatebox Cloud each signed-in person, not a
// guest, gets a few uses a day of the features that get to know them, paid by Slatebox on its own
// binding, with no Pro needed. Past it the meter applies unchanged (Pro credits, a balance, an own
// key). A request an own key serves never uses it. Self-host has no meter, so none of this runs there.
//
// Pure apart from the injected io (holds.mjs's: get, incIf, add), so the rules are tested with an
// in-memory store (scripts/meter-allowance.test.mjs).

// What a person gets a day, per meter feature: the one place the defaults live. The operator changes
// them with settings.metering.personalAllowance (checked at start) and an administrator in the
// stored meter settings (SystemSettings 'metering', personalAllowance). 0 turns one off.
export const DEFAULT_PERSONAL_ALLOWANCE = Object.freeze({
  // turns of the interview in About you (interview.start counts as a turn)
  interview: 20,
  // turns of the use-case interview on the start page ("Talk it through with Slatebox", server/start); a
  // start page tile's build is a 'personal.build' (one use for the whole build, however many boards)
  'start.interview': 20,
  // runs of For you ideas
  'personal.suggest': 5,
  // builds of a For you idea (workshops.js draftForYou): a board draft metered under its own key, so
  // ordinary board drafts ('workshop') stay outside the allowance
  'personal.build': 3,
  // look-arounds in a connected tool for About you (profile.sources: one read and one model call)
  'profile.sources': 5,
  // data exports read for About you (profile.import: one upload read and one model call); a person
  // uploads an export once or twice, so a few a day is plenty
  'profile.import': 3,
})

// The meter features the allowance pays for today. A feature joins by being added here, once its
// requests run inside runAIAction under that feature name, with a default above.
export const PERSONAL_FEATURES = Object.freeze(['interview', 'personal.suggest', 'personal.build', 'start.interview', 'profile.sources', 'profile.import'])

// The guest allowance (owner, 2026-11-26): /new is the page guests land on, so a guest, who has no other
// way to use the agent, gets a small daily allowance of the use-case interview there and of building its
// tile: per guest, and per network address (however many guest accounts one place makes). Nothing else is
// open to a guest through it. The operator changes the numbers with settings.metering.guestAllowance and
// settings.metering.guestAllowancePerAddress (checked at start), an administrator in the stored meter
// settings; 0 turns one off. Like the personalization allowance, it runs only where the meter does.
export const GUEST_FEATURES = Object.freeze(['start.interview', 'start.build'])
export const DEFAULT_GUEST_ALLOWANCE = Object.freeze({
  // turns of the use-case interview a guest gets a day
  'start.interview': 12,
  // builds of a tile a guest gets a day (one build drafts all its boards)
  'start.build': 1,
})
// What all the guests behind one network address get a day together (a household, an office, a campus, a
// conference Wi-Fi). Owner 2026-12-05: "raise the per network free agent limit to 150 - permanently", so it is the
// same 150 as the free agent allowance's per-network count (agent-allowance.mjs guestPerAddressPerDay on Slatebox
// Cloud): 36 turns and 3 builds let only about 3 guests on one network build, then refused the rest (launch walk
// 2026-12-05). The per-guest numbers above stay the abuse cap; a build costs about 1 cent and a turn a quarter of
// one (PROD meterEvents, 2026-12-05), so 150 of each is about $2 a network a day, inside the shared budget's ceiling.
export const DEFAULT_GUEST_ALLOWANCE_PER_ADDRESS = Object.freeze({
  'start.interview': 150,
  'start.build': 150,
})

// What a person reads when today's allowance for a feature is used up and the meter has nothing
// else for them (no Pro, no balance). `own`: own keys are on here (settings.ownKeys).
const USED_UP = Object.freeze({
  interview: {
    own: "You've used today's free talk with Slatebox. It comes back tomorrow, or keep going with Pro or your own key.",
    cloud: "You've used today's free talk with Slatebox. It comes back tomorrow, or keep going with Pro.",
  },
  'personal.suggest': {
    own: "You've used today's free ideas from Slatebox. They come back tomorrow, or keep going with Pro or your own key.",
    cloud: "You've used today's free ideas from Slatebox. They come back tomorrow, or keep going with Pro.",
  },
  'personal.build': {
    own: "You've used today's free builds of your ideas. They come back tomorrow, or keep going with Pro or your own key.",
    cloud: "You've used today's free builds of your ideas. They come back tomorrow, or keep going with Pro.",
  },
  'profile.sources': {
    own: "You've used today's free look-arounds in your tools. They come back tomorrow, or keep going with Pro or your own key.",
    cloud: "You've used today's free look-arounds in your tools. They come back tomorrow, or keep going with Pro.",
  },
  'profile.import': {
    own: "You've used today's free reads of your data exports. They come back tomorrow, or keep going with Pro or your own key.",
    cloud: "You've used today's free reads of your data exports. They come back tomorrow, or keep going with Pro.",
  },
  // (no Pro here: the start page leads with free use, owner's adoption-first pricing note)
  'start.interview': {
    own: "You've used today's free talks on the start page. They come back tomorrow, or use your own key.",
    cloud: "You've used today's free talks on the start page. They come back tomorrow.",
  },
})
// What a guest reads when today's guest allowance is used up: their own, or (reason 'address') their network
// address's, which they may not have touched, so it never says "you've used". The way on is saving their work as a
// free account (the registration dialog keeps the guest's slates and tiles: the same account, no longer a guest),
// which brings the signed-in start page allowance (start.interview, personal.build) at once.
const SAVE_WAY = 'Save your work with a free account to keep going. Everything you made comes with you.'
const GUEST_USED_UP = Object.freeze({
  'start.interview': `You've used today's free talk with Slatebox as a guest. ${SAVE_WAY}`,
  'start.build': `You've used today's free build as a guest. ${SAVE_WAY}`,
})
const GUEST_ADDRESS_USED_UP = Object.freeze({
  'start.interview': `Free talks with Slatebox from this network are used up for today. ${SAVE_WAY}`,
  'start.build': `Free builds from this network are used up for today. ${SAVE_WAY}`,
})
// reason 'cloud': what all guests together may cost Slatebox today (the free agent allowance's guestCloudMicrosPerDay)
// is spent, or the shared budget's ceiling stopped it: this guest may have used none of theirs, so never "you've used"
const GUEST_CLOUD_USED_UP = Object.freeze({
  'start.interview': `Free talks with Slatebox for guests are used up for today. ${SAVE_WAY}`,
  'start.build': `Free builds for guests are used up for today. ${SAVE_WAY}`,
})
// reason 'tried': one thing was tried as often as Slatebox pays for in a day (TRIES_PER_USE)
const TRIED = 'This build was tried five times today and could not be finished.'
/** The words for a guest whose allowance for a feature is used up today (reason 'address': their network's share;
 *  'cloud': all guests' share of Cloud's day, or the shared budget; 'tried': TRIES_PER_USE). */
export const guestUsedUpWords = (feature, reason = null) => {
  if (reason === 'tried') return `${TRIED} ${SAVE_WAY}`
  const words = reason === 'address' ? GUEST_ADDRESS_USED_UP : reason === 'cloud' ? GUEST_CLOUD_USED_UP : GUEST_USED_UP
  return words[feature] || words['start.interview']
}
// A guest whose network address is not known (only a proxy's or the cluster's is seen): the allowance's share per
// address cannot be kept, and guest accounts cost nothing to make, so it is not given (meter-core.mjs).
export const GUEST_NO_ADDRESS = 'Save your account to talk it through with Slatebox and build from it here.'
const USED_UP_ANY = Object.freeze({
  own: "You've used today's free amount of this. It comes back tomorrow, or keep going with Pro or your own key.",
  cloud: "You've used today's free amount of this. It comes back tomorrow, or keep going with Pro.",
})

/** The words for a feature whose allowance is used up today (reason 'tried': TRIES_PER_USE). */
export const usedUpWords = (feature, settings = null, reason = null) => (reason === 'tried'
  ? `${TRIED} Keep going with Pro${settings?.ownKeys === true ? ' or your own key' : ''}, start a new slate, or try again tomorrow.`
  : (USED_UP[feature] || USED_UP_ANY)[settings?.ownKeys === true ? 'own' : 'cloud'])

const MAX_PER_DAY = 1000

/**
 * The allowance as stored or deployed, checked: { feature: whole number of uses a day }. Only the
 * features above may be named. Throws for anything else (a deploy value stops the start).
 */
export function checkPersonalAllowance(value, where = 'metering.personalAllowance', defaults = DEFAULT_PERSONAL_ALLOWANCE) {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`settings ${where} is an object of uses a day by feature, e.g. ${JSON.stringify({ [Object.keys(defaults)[0]]: defaults[Object.keys(defaults)[0]] })}.`)
  const out = {}
  for (const [feature, perDay] of Object.entries(value)) {
    // a settings file's own notes ("//")
    if (feature.startsWith('//')) continue
    if (!Object.hasOwn(defaults, feature)) {
      throw new Error(`settings ${where} names ${JSON.stringify(feature)}; it can name ${Object.keys(defaults).map(f => JSON.stringify(f)).join(', ')}.`)
    }
    if (!Number.isInteger(perDay) || perDay < 0 || perDay > MAX_PER_DAY) throw new Error(`settings ${where}.${feature} is a whole number of uses a day, 0 to ${MAX_PER_DAY}.`)
    out[feature] = perDay
  }
  return out
}

// A stored value is read on every request, so a wrong entry there is left out (the deploy value or
// the default stands) instead of stopping every metered request.
function storedAllowance(value, defaults = DEFAULT_PERSONAL_ALLOWANCE) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out = {}
  for (const [feature, perDay] of Object.entries(value)) {
    try { Object.assign(out, checkPersonalAllowance({ [feature]: perDay }, 'stored', defaults)) } catch { /* left out */ }
  }
  return out
}

/** The allowance in force: the defaults, then the deploy settings (checked), then what an administrator stored. */
export function resolvePersonalAllowance({ deploy, stored } = {}) {
  return Object.freeze({ ...DEFAULT_PERSONAL_ALLOWANCE, ...checkPersonalAllowance(deploy), ...storedAllowance(stored) })
}

/** The guest allowance in force, per guest and per address: the defaults, the deploy settings (checked), then what an administrator stored. */
export function resolveGuestAllowance({ deploy, stored, deployPerAddress, storedPerAddress } = {}) {
  return {
    guestAllowance: Object.freeze({ ...DEFAULT_GUEST_ALLOWANCE, ...checkPersonalAllowance(deploy, 'metering.guestAllowance', DEFAULT_GUEST_ALLOWANCE), ...storedAllowance(stored, DEFAULT_GUEST_ALLOWANCE) }),
    guestAllowancePerAddress: Object.freeze({
      ...DEFAULT_GUEST_ALLOWANCE_PER_ADDRESS,
      ...checkPersonalAllowance(deployPerAddress, 'metering.guestAllowancePerAddress', DEFAULT_GUEST_ALLOWANCE_PER_ADDRESS),
      ...storedAllowance(storedPerAddress, DEFAULT_GUEST_ALLOWANCE_PER_ADDRESS),
    }),
  }
}

/**
 * Uses a day of a feature the allowance pays for, or 0 when it pays for none of it. level: the shared
 * budget's stage (policy.mjs budgetLevel); from its smaller-drafts stage (smallerAiAt) it shrinks in the
 * same proportion as free drafts do (reducedAiActionsPerDay of aiActionsPerDay), never below 1.
 */
export function allowancePerDay(feature, settings, level = 0) {
  if (!PERSONAL_FEATURES.includes(feature)) return 0
  const perDay = settings?.personalAllowance?.[feature] ?? DEFAULT_PERSONAL_ALLOWANCE[feature] ?? 0
  if (!Number.isInteger(perDay) || perDay <= 0) return 0
  const budget = settings?.budget, full = settings?.free?.aiActionsPerDay
  if (budget && level >= budget.smallerAiAt && full > 0 && budget.reducedAiActionsPerDay < full) {
    return Math.max(1, Math.floor(perDay * Math.max(0, budget.reducedAiActionsPerDay) / full))
  }
  return perDay
}

// How many people's allowance one network address gets a day (a household, a small office, a
// classroom behind one address): throwaway accounts made from one place share it, so making more
// of them gets no more. Addresses that stand for many callers (the cluster's own) are
// not counted (client-address.mjs isProxyAddress).
export const PEOPLE_PER_ADDRESS = 5

// The stored meter setting peoplePerAddress (SystemSettings metering peoplePerAddress, read with the rest of the
// stored meter settings: policy.mjs resolveMetering) raises or lowers it for a while (launch week 2026-12-06..14: 25); a whole number 1-1000, anything
// else keeps PEOPLE_PER_ADDRESS.
export const peoplePerAddressOf = (settings) => {
  const n = settings?.peoplePerAddress
  return Number.isInteger(n) && n >= 1 && n <= 1000 ? n : PEOPLE_PER_ADDRESS
}

// The counter field on the person's day (MeterTotals `user:<id>:<UTC day>`): no dots, so a feature
// such as 'personal.suggest' stays one field in Mongo.
export const allowanceField = feature => 'allowance_' + String(feature).replace(/[^A-Za-z0-9]/g, '_')

// A use may be for one thing that is made in parts (the boards of one plan: start/talk-build.mjs), asked for again when it stopped
// part way. Its name is kept beside the use on the same row, taken and given back in the same write, so the rest is the same use:
// 1 while nothing was made for it that the meter knows of, more once something was (keepUse). Only a 1 is ever given back.
// of: a plain name ('talk-<slate>'), never a person's words.
const USE_NAME = /^[A-Za-z0-9-]{1,60}$/
const useMark = (feature, of) => (typeof of === 'string' && USE_NAME.test(of) ? `${allowanceField(feature)}_of_${of}` : null)
// Its rest is one use however often it is asked for, so Slatebox pays for so many tries of one thing a day: those the agent answered
// (releaseAllowance), never one it was away for. Past them the meter decides without the allowance: who pays another way goes on.
export const TRIES_PER_USE = 5
const triesOf = (feature, of) => (useMark(feature, of) ? `${allowanceField(feature)}_tries_${of}` : null)
/** same: { feature, of } → the feature whose allowance pays no further try of that thing today, or null. */
export const allowanceTried = (day = {}, same = null) => (same && (day[triesOf(same.feature, same.of)] || 0) >= TRIES_PER_USE ? same.feature : null)

/**
 * Uses of each allowance feature (the personalization allowance's and the guest allowance's) counted on a person's day row.
 * same: { feature, of }, the thing asked for now: a use already taken for it is not counted against it.
 */
export const allowanceUsage = (day = {}, same = null) => Object.fromEntries([...new Set([...PERSONAL_FEATURES, ...GUEST_FEATURES])].map(feature => [feature,
  Math.max(0, (day[allowanceField(feature)] || 0) - (same?.feature === feature && day[useMark(feature, same.of)] > 0 ? 1 : 0))]))

/**
 * Whether the allowance serves this request, from what route() is given (policy.mjs).
 * → null (the allowance is not about this request), { ok: true, feature, perDay },
 *   or { ok: false, usedUp, reason? } (usedUp: today's uses are gone, so the refusal says so; reason 'tried': TRIES_PER_USE).
 * taken: 'used-up' when the hold found the last use already taken by a request running at the same
 * time (meter-core.mjs), 'paused' when the shared budget's ceiling stopped it, 'address' when the
 * caller's network address had used its share (PEOPLE_PER_ADDRESS).
 */
export function allowanceCheck({ kind, feature, person, usage = {}, settings, level = 0, taken = null }) {
  if (kind !== 'ai' || !person || person.anonymous) return null
  const perDay = allowancePerDay(feature, settings, level)
  if (!perDay) return null
  // stopped by an administrator, the shared budget's hard ceiling, or this network address's share
  // used up by other accounts: no allowance, the meter decides (with its own words: this person may
  // have used none of theirs)
  if (person.freeStopped === true || level >= settings.budget.pauseAiAt || taken === 'paused' || taken === 'address') return { ok: false, usedUp: false }
  if (taken === 'tried' || usage.allowanceTried === feature) return { ok: false, usedUp: true, reason: 'tried' }
  if (taken === 'used-up' || (usage.allowanceToday?.[feature] || 0) >= perDay) return { ok: false, usedUp: true }
  return { ok: true, feature, perDay }
}

/**
 * Whether the guest allowance serves this request: only a guest's, and only its features (GUEST_FEATURES).
 * → null (not about this request), { ok: true, feature, perDay, perAddress, guest: true },
 *   or { ok: false, usedUp: true, reason? } (theirs or their address's is gone today, or it is turned off, or the
 *   shared budget paused it: a guest has no other way to pay, so the refusal says to save the account;
 *   reason 'address': the network address's share was used, not the guest's own; reason 'cloud': all guests' share
 *   of Cloud's day, or the shared budget, stopped it: guestUsedUpWords),
 *   or { ok: false, noAddress: true } (the caller's network address is not known: GUEST_NO_ADDRESS).
 */
export function guestAllowanceCheck({ kind, feature, person, usage = {}, settings, level = 0, taken = null }) {
  if (kind !== 'ai' || !person?.anonymous || !GUEST_FEATURES.includes(feature)) return null
  const perDay = settings?.guestAllowance?.[feature] ?? DEFAULT_GUEST_ALLOWANCE[feature] ?? 0
  const perAddress = settings?.guestAllowancePerAddress?.[feature] ?? DEFAULT_GUEST_ALLOWANCE_PER_ADDRESS[feature] ?? 0
  if (!Number.isInteger(perDay) || perDay <= 0 || !Number.isInteger(perAddress) || perAddress <= 0) return { ok: false, usedUp: true }
  // the caller's address is not known: not given, in words of its own (nothing was used up)
  if (taken === 'no-address') return { ok: false, usedUp: false, noAddress: true }
  if (person.freeStopped === true) return { ok: false, usedUp: true }
  // all guests' share of Cloud's day spent (holdAllowance 'guest-cloud'), or the shared budget at its ceiling
  if (level >= settings.budget.pauseAiAt || taken === 'guest-cloud' || taken === 'paused') return { ok: false, usedUp: true, reason: 'cloud' }
  if (taken === 'address') return { ok: false, usedUp: true, reason: 'address' }
  if (taken === 'tried' || usage.allowanceTried === feature) return { ok: false, usedUp: true, reason: 'tried' }
  if (taken) return { ok: false, usedUp: true }
  if ((usage.allowanceToday?.[feature] || 0) >= perDay) return { ok: false, usedUp: true }
  return { ok: true, feature, perDay, perAddress, guest: true }
}

const refuse = code => ({ ok: false, code })
const negate = fields => Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, -v]))
/**
 * The use a hold took goes back to the person's day and their network address's; one that went on with a use taken before took none.
 * A named use stays when another request for the same thing made something meanwhile.
 */
async function returnUses(io, { uses, mark, keys }, now) {
  if (!uses) return
  if (!mark) await io.add('counters', keys.day, negate(uses.day), now)
  else if (!await io.incIf('counters', keys.day, negate(uses.day), [{ sum: { [mark]: 1 }, max: 1 }, { sum: { [mark]: -1 }, max: -1 }], now)) return
  if (keys.address) await io.add('counters', keys.address, negate(uses.address), now)
}
/**
 * Something was made for a named use, so it stays. Where it was given back meanwhile (another request for the same thing failed, or it
 * was taken for one that had stopped), it is taken again, whatever is left of the day: what was made is counted once.
 */
async function keepUse(io, { field, mark, uses, keys }, now) {
  const still = () => io.incIf('counters', keys.day, { [mark]: 1 }, [{ sum: { [mark]: -1 }, max: -1 }], now)
  if (await still()) return
  if (!await io.incIf('counters', keys.day, { [field]: 1, [mark]: 2 }, [{ sum: { [mark]: 1 }, max: 0 }], now)) { await still(); return }
  if (keys.address && !uses) await io.add('counters', keys.address, { [field]: 1 }, now)
}

/**
 * Takes one of today's uses (the person's, and their network address's share when it is known) and
 * sets the request's most possible spend aside on the shared budget's month, each with one
 * conditional update, so two requests at the same moment cannot both take the last use, nor pass
 * the budget's ceiling. keys: { day, global, address? } (address: `address:<bucket>:<UTC day>`).
 * The guest allowance (guestCloudMicrosPerDay, a positive number, with keys.globalDay `global:<UTC day>`) also sets the
 * hold aside on Cloud's day as guests' spend (agentGuestHeldMicros, then agentGuestMicros once recorded: record.mjs),
 * the count the free agent allowance's guestCloudMicrosPerDay bounds, so the start page's guests, from however many
 * networks, never cost more a day than all guests may (launch/caps review 2026-12-05).
 * of: what the use is for (useMark). Asked for again on the same day it takes no second use, the person's or the address's
 * (`uses` is null then, and nothing goes back when it fails); what it may spend is set aside as always.
 * → { ok: true, route: 'allowance', feature, field, mark, tries, uses, keys, holdMicros, leftMicros, used: false, guestShare? }
 *   | { ok: false, code: 'used-up' | 'tried' | 'address' | 'paused' | 'guest-cloud' }
 */
export async function holdAllowance(io, { feature, of = null, perDay, perAddress: addressCap = null, peoplePerAddress = PEOPLE_PER_ADDRESS, keys, ceilingMicros, estimateMicros, globalCap, guestCloudMicrosPerDay = null, now }) {
  const field = allowanceField(feature), mark = useMark(feature, of), tries = triesOf(feature, of)
  const need = Math.max(1, estimateMicros)
  // the guest allowance names its own share per address; the personalization allowance's is PEOPLE_PER_ADDRESS people's worth
  const perAddress = Number.isInteger(addressCap) && addressCap > 0 ? addressCap : perDay * peoplePerAddress
  // all guests' share of Cloud's day (the guest allowance only), counted with the free agent allowance's guests
  const guestShare = Boolean(keys.globalDay) && Number.isFinite(guestCloudMicrosPerDay) && guestCloudMicrosPerDay > 0
  for (let attempt = 0; attempt < 5; attempt++) {
    const [day, global, place, globalDay] = (await Promise.all([io.get('counters', keys.day), io.get('counters', keys.global),
      keys.address ? io.get('counters', keys.address) : null, guestShare ? io.get('counters', keys.globalDay) : null])).map(d => d || {})
    if (allowanceTried(day, { feature, of })) return refuse('tried')
    const same = Boolean(mark) && day[mark] > 0
    if (!same && (day[field] || 0) >= perDay) return refuse('used-up')
    if (!same && keys.address && (place[field] || 0) >= perAddress) return refuse('address')
    const globalLeft = globalCap - (global.freeMicros || 0) - (global.heldMicros || 0)
    if (globalLeft < need) return refuse('paused')
    const guestCloudLeft = guestShare ? guestCloudMicrosPerDay - (globalDay.agentGuestMicros || 0) - (globalDay.agentGuestHeldMicros || 0) : Infinity
    if (guestCloudLeft < need) return refuse('guest-cloud')
    const hold = Math.max(1, Math.min(ceilingMicros, globalLeft, guestCloudLeft))
    const uses = same ? null : { day: { [field]: 1, ...(mark && { [mark]: 1 }) }, address: { [field]: 1 } }
    if (uses && !await io.incIf('counters', keys.day, uses.day, [{ sum: { [field]: 1 }, max: perDay - 1 }, ...(mark ? [{ sum: { [mark]: 1 }, max: 0 }] : [])], now)) continue
    if (uses && keys.address && !await io.incIf('counters', keys.address, uses.address, [{ sum: { [field]: 1 }, max: perAddress - 1 }], now)) {
      await io.add('counters', keys.day, negate(uses.day), now)
      continue
    }
    if (guestShare && !await io.incIf('counters', keys.globalDay, { agentGuestHeldMicros: hold }, [{ sum: { agentGuestMicros: 1, agentGuestHeldMicros: 1 }, max: guestCloudMicrosPerDay - hold }], now)) {
      await returnUses(io, { uses, keys }, now)
      continue
    }
    if (!await io.incIf('counters', keys.global, { heldMicros: hold }, [{ sum: { freeMicros: 1, heldMicros: 1 }, max: globalCap - hold }], now)) {
      await returnUses(io, { uses, keys }, now)
      if (guestShare) await io.add('counters', keys.globalDay, { agentGuestHeldMicros: -hold }, now)
      continue
    }
    return { ok: true, route: 'allowance', feature, field, mark, tries, uses, keys, holdMicros: hold, leftMicros: hold, used: false, ...(guestShare && { guestShare: true }) }
  }
  return refuse('used-up')
}

/**
 * Gives back what a finished request did not spend, and its use when nothing was recorded on it and
 * either it failed or it ran on the person's own connection (hold.ownServed, set by req.js on
 * resolveRequestConnection's chosen.own), which Slatebox did not pay for; or when it failed having made nothing for the
 * person (hold.nothingMade, context.mjs allOrNothing), whatever it spent.
 */
export async function releaseAllowance(io, hold, { ok }, now) {
  const left = hold.leftMicros
  hold.leftMicros = 0
  if (left) await io.add('counters', hold.keys.global, { heldMicros: -left }, now)
  if (left && hold.guestShare) await io.add('counters', hold.keys.globalDay, { agentGuestHeldMicros: -left }, now)
  if ((!hold.used && (!ok || hold.ownServed === true)) || (!ok && hold.nothingMade === true)) await returnUses(io, hold, now)
  else if (hold.mark) await keepUse(io, hold, now)
  // (used: a call of it was answered and recorded, record.mjs)
  if (hold.tries && hold.used && hold.ownServed !== true) await io.add('counters', hold.keys.day, { [hold.tries]: 1 }, now)
}

/**
 * The uses of today taken for something that stopped before anything of it was made (its server went away) go back to the person,
 * each once.
 *   day     the person's day row    stays(of) → whether that use counts: something was made for it, or nobody can tell
 * Only while nothing of the feature is being made for them (the caller holds their build's lock). The network address's count keeps
 * it: the row does not say from which address it was taken.
 * → how many went back
 */
export async function giveBackUnkept(io, { feature, day, stays }, now) {
  const field = allowanceField(feature), start = `${field}_of_`
  const row = (await io.get('counters', day)) || {}
  let back = 0
  for (const mark of Object.keys(row).filter((key) => key.startsWith(start) && row[key] === 1)) {
    if (await stays(mark.slice(start.length)) !== false) continue
    if (await io.incIf('counters', day, { [field]: -1, [mark]: -1 }, [{ sum: { [mark]: 1 }, max: 1 }, { sum: { [mark]: -1 }, max: -1 }, { sum: { [field]: -1 }, max: -1 }], now)) back += 1
  }
  return back
}
