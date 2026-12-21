// Public courses (slatebox.com/courses, owner 2026-12-03): what one person may build and publish a day, and what
// Slatebox pays for it. Building a public course by conversation asks the agent many times (scope, research, a draft,
// revisions), far more than the free agent allowance's few requests a day, so it has its own caps and its own ledger
// ('course-public-build', server/learn/public-caps.mjs), never the free agent allowance (metering/agent-allowance.mjs
// AGENT_FEATURES does not list it).
//
// Where the values come from: these defaults, then the deploy settings (settings.learn.publicCourses, checked at start),
// then what an administrator saved in Admin → AI control → Course builder (SystemSettings 'learn', publicCourses), which
// wins. Every saved change is audit-logged ('course-caps-changed'). 0 turns a part off.
//
// Self-host has no meter: the spending caps (spending a build, revisions, the Cloud-wide spend) are off there. Builds a
// day (per person, and per network address for guests when one is known) stay on, with the publish, length and report
// caps: the administrator's own provider key pays for every build there, so an open guest door still has a count.
//
// Pure: shared by the server (the ledger, the actions), the builder's page and the admin form. Tested in
// scripts/learn-public-caps.test.mjs.

/** Who a person is to the caps: a guest, saved but email not confirmed, a confirmed member, Pro or Business, own key. */
export const PUBLIC_COURSE_TIERS = Object.freeze(['guest', 'unconfirmed', 'member', 'pro', 'ownKey'])

// One tier's parts, with the key prefix each tier's flat keys use (guestBuildsPerDay, proMaxMinutes, ...).
export const TIER_PARTS = Object.freeze(['BuildsPerDay', 'PublishesPerDay', 'BuildMicros', 'MaxMinutes', 'Revisions'])
// An own key pays for its own builds, so it has no spending limit to set.
const NO_SPEND_LIMIT = Object.freeze(['ownKey'])

// The one place the defaults live. Amounts are micro-dollars of provider cost (the meter's unit).
export const DEFAULT_PUBLIC_COURSE_CAPS = Object.freeze({
  // a guest (no saved account): a couple of tries, one public course a day
  guestBuildsPerDay: 2, guestPublishesPerDay: 1, guestBuildMicros: 750_000, guestMaxMinutes: 15, guestRevisions: 10,
  // saved their work, email not confirmed
  unconfirmedBuildsPerDay: 2, unconfirmedPublishesPerDay: 2, unconfirmedBuildMicros: 1_000_000, unconfirmedMaxMinutes: 15, unconfirmedRevisions: 15,
  // a confirmed member
  memberBuildsPerDay: 4, memberPublishesPerDay: 3, memberBuildMicros: 1_500_000, memberMaxMinutes: 30, memberRevisions: 25,
  // Slatebox Pro or Business
  proBuildsPerDay: 10, proPublishesPerDay: 10, proBuildMicros: 3_000_000, proMaxMinutes: 30, proRevisions: 50,
  // the person's own key pays: no spending limit
  ownKeyBuildsPerDay: 10, ownKeyPublishesPerDay: 10, ownKeyMaxMinutes: 30, ownKeyRevisions: 50,
  // all guests behind one network address together, builds started a day (none when no address is known)
  guestBuildsPerAddressPerDay: 3,
  // all saved accounts behind one network address together (unconfirmed, member, Pro; an own key pays its own builds
  // and is not counted), builds Slatebox pays for started a day, on Slatebox Cloud when the address is known (launch
  // week 2026-12-06: 10). The default is high enough that only a set value bounds it.
  buildsPerAddressPerDay: 1000,
  // what all public course builds on Slatebox Cloud may cost a day: $40
  cloudMicrosPerDay: 40_000_000,
  // and inside it, what guests' builds may cost a day: $12, so members always keep the rest
  guestCloudMicrosPerDay: 12_000_000,
  // reports of a public course, a day per account and per network address
  reportsPerDay: 20,
  // courses from the person's own resources (their posts, pasted text, files and slates; owner 2026-12-05): 1 opens it to
  // a tier. On Slatebox Cloud it is part of Pro (Pro, a Business team, educators); an own key is not a way round it.
  // On self-host (no meter) every signed-in tier has it whatever is set here, and guests only when guestResourceCourses is 1.
  guestResourceCourses: 0, unconfirmedResourceCourses: 0, memberResourceCourses: 0, proResourceCourses: 1, ownKeyResourceCourses: 0,
  // the free tries a saved account outside those tiers gets, ever (guests none: they save their account first)
  resourceFreeTries: 1,
  // resources one build reads, and pages read for resources a day per person and per network address
  resourcesPerBuild: 5, resourceReadsPerDay: 40, resourceReadsPerAddressPerDay: 20,
})

const PART_LIMITS = Object.freeze({ BuildsPerDay: 1000, PublishesPerDay: 1000, BuildMicros: 100_000_000, MaxMinutes: 60, Revisions: 1000 })
const LIMITS = Object.freeze({
  ...Object.fromEntries(Object.keys(DEFAULT_PUBLIC_COURSE_CAPS).map((key) => {
    const part = TIER_PARTS.find((p) => key.endsWith(p))
    return [key, part ? PART_LIMITS[part] : 0]
  })),
  guestBuildsPerAddressPerDay: 100_000, buildsPerAddressPerDay: 100_000, cloudMicrosPerDay: 100_000_000_000, guestCloudMicrosPerDay: 100_000_000_000, reportsPerDay: 10_000,
  guestResourceCourses: 1, unconfirmedResourceCourses: 1, memberResourceCourses: 1, proResourceCourses: 1, ownKeyResourceCourses: 1,
  resourceFreeTries: 100, resourcesPerBuild: 5, resourceReadsPerDay: 10_000, resourceReadsPerAddressPerDay: 10_000,
})

// The course lengths the builder offers (minutes); a tier offers those up to its MaxMinutes.
export const COURSE_LENGTHS = Object.freeze([10, 15, 30])

// The parts that bound what Slatebox pays (off on self-host, where there is no meter). Builds a day are not among them:
// they stay on everywhere.
const COST_KEYS = Object.freeze(Object.keys(DEFAULT_PUBLIC_COURSE_CAPS).filter((key) => /(BuildMicros|Revisions|[cC]loudMicrosPerDay)$/.test(key)))
export const isCostCap = (key) => COST_KEYS.includes(key)

/**
 * The caps as stored or deployed, checked: only the keys above, each a whole number from 0 (off) to its limit.
 * Throws for anything else (a deploy value stops the start). Keys starting with // are notes.
 */
export function checkPublicCourseCaps(value, where = 'learn.publicCourses') {
  if (value === undefined || value === null) return {}
  if (typeof value !== 'object' || Array.isArray(value)) throw new Error(`settings ${where} is an object, e.g. ${JSON.stringify({ guestBuildsPerDay: 2, memberPublishesPerDay: 3 })}.`)
  const out = {}
  for (const [key, n] of Object.entries(value)) {
    if (key.startsWith('//')) continue
    if (!Object.hasOwn(DEFAULT_PUBLIC_COURSE_CAPS, key)) throw new Error(`settings ${where} names ${JSON.stringify(key)}; it can name ${Object.keys(DEFAULT_PUBLIC_COURSE_CAPS).map((k) => JSON.stringify(k)).join(', ')}.`)
    if (!Number.isInteger(n) || n < 0 || n > LIMITS[key]) throw new Error(`settings ${where}.${key} is a whole number, 0 to ${LIMITS[key]}.`)
    out[key] = n
  }
  return out
}

// A stored value is read on every build, so a wrong entry there is left out (the deploy value or the default stands).
function storedCaps(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out = {}
  for (const [key, n] of Object.entries(value)) {
    try { Object.assign(out, checkPublicCourseCaps({ [key]: n }, 'stored')) } catch { /* left out */ }
  }
  return out
}

/**
 * The caps in force: the defaults, then the deploy settings (checked), then what an administrator saved.
 * metered: false on a server with no meter (self-host): the cost caps are off there.
 */
export function resolvePublicCourseCaps({ deploy, stored, metered = true } = {}) {
  return Object.freeze({ ...DEFAULT_PUBLIC_COURSE_CAPS, ...checkPublicCourseCaps(deploy), ...storedCaps(stored), metered: metered === true })
}

/**
 * A person's tier. person: { anonymous, emailVerified, pro (Pro, a Business team or education), ownKey (their own
 * agent connection pays) }. A guest is a guest whatever else: guest accounts cost nothing to make.
 */
export function publicCourseTier(person) {
  if (!person || person.anonymous) return 'guest'
  if (person.ownKey === true) return 'ownKey'
  if (person.pro === true) return 'pro'
  return person.emailVerified ? 'member' : 'unconfirmed'
}

/**
 * Courses from the person's own resources, for one tier: { resources: whether the tier has it, resourceFreeTries (the
 * tries a tier without it gets, ever; guests none), resourcesPerBuild, resourceReadsPerDay }. Self-host (no meter) opens
 * it to every signed-in tier, and to guests only when the administrator turned guestResourceCourses on.
 */
export function resourceCapsFor(caps, tier, metered = caps?.metered !== false) {
  const c = caps || resolvePublicCourseCaps()
  const t = PUBLIC_COURSE_TIERS.includes(tier) ? tier : 'guest'
  const resources = !metered && t !== 'guest' ? true : c[`${t}ResourceCourses`] === 1
  return {
    resources,
    resourceFreeTries: resources || t === 'guest' || !metered ? 0 : c.resourceFreeTries ?? 0,
    resourcesPerBuild: c.resourcesPerBuild ?? 0,
    resourceReadsPerDay: c.resourceReadsPerDay ?? 0,
  }
}

/**
 * One tier's caps: { tier, metered, buildsPerDay, publishesPerDay, buildMicros, maxMinutes, revisionsPerBuild, lengths }.
 * null means no limit: buildMicros for an own key or with no meter; revisionsPerBuild with no meter.
 * 0 means that part is off.
 */
export function capsForTier(caps, tier) {
  const c = caps || resolvePublicCourseCaps()
  const t = PUBLIC_COURSE_TIERS.includes(tier) ? tier : 'guest'
  const metered = c.metered !== false
  const maxMinutes = c[`${t}MaxMinutes`] ?? 0
  return {
    tier: t,
    metered,
    buildsPerDay: c[`${t}BuildsPerDay`] ?? 0,
    publishesPerDay: c[`${t}PublishesPerDay`] ?? 0,
    buildMicros: !metered || NO_SPEND_LIMIT.includes(t) ? null : c[`${t}BuildMicros`] ?? 0,
    maxMinutes,
    revisionsPerBuild: metered ? c[`${t}Revisions`] ?? 0 : null,
    lengths: COURSE_LENGTHS.filter((m) => m <= maxMinutes),
    ...resourceCapsFor(c, t, metered),
  }
}


/** Whether a tier may start a build at all (none of its parts that a build needs are off). */
export const canBuild = (tierCaps) => Boolean(tierCaps) && tierCaps.buildsPerDay !== 0 && tierCaps.buildMicros !== 0 && tierCaps.lengths.length > 0

// ---- words -------------------------------------------------------------------------------------------------------

export const COURSE_BUSY_WORDS = 'Course building is busy today, try tomorrow.'

const times = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** The words a person agrees to before Slatebox builds a course from resources (stored with the version). */
export const ATTEST_VERSION = 1
export const ATTEST_WORDS = Object.freeze({
  confirm: 'I wrote this or have the right to use it',
  ask: 'Before Slatebox builds from these, confirm you wrote them or have the right to use them.',
  agent: 'Ask your person to confirm they wrote these resources or have the right to use them, then call again with attest true. Never set it for them.',
})

/**
 * Why a course from your own resources is not open to this person (Slatebox Cloud only: on self-host the administrator
 * decides, and no price or plan is ever named). tier: the person's tier; selfHost: a server with no meter.
 */
export function resourceUpgradeWords({ tier = 'guest', selfHost = false, slate = false, paused = false } = {}) {
  // slate: the course is from a slate (courses.fromSlate, the slate menu, Ask Slatebox), so the words name slates
  const what = slate ? 'your slates' : 'your own posts and files'
  if (selfHost) return `Your administrator has not turned on courses from ${what} on this server.`
  if (tier === 'guest') {
    return slate
      ? 'Sign up to turn your slates into courses. Making courses from your slates is part of Slatebox Pro, and a saved account gets one free try. Taking courses is always free.'
      : 'Making a course from your own posts and files is part of Slatebox Pro. Get Pro, or save your account for one free try. Taking courses is always free.'
  }
  // paused: their Pro is held but paused (pro/buy-rule.mjs proPaused), so it is never offered to them again
  if (paused) return `Making a course from ${what} is part of Slatebox Pro, and yours is paused. Your Pro says why. Taking courses is always free.`
  return `Making a course from ${what} is part of Slatebox Pro. You have used your free try. Get Pro to keep going. Taking courses is always free.`
}

/** Why a build, a revision, a publish or a report was refused, in plain words. code: the ledger's refusal code. */
export function publicCourseRefusalWords(code, { tier = 'guest', limit = null } = {}) {
  const saveHint = tier === 'guest' ? ' Save your work to get more.' : tier === 'unconfirmed' ? ' Confirm your email to get more.' : ''
  switch (code) {
    case 'busy': return COURSE_BUSY_WORDS
    case 'off': return 'Building public courses is turned off on this server.'
    case 'no-address': return 'We could not tell where this request came from, so a guest cannot start a course build. Save your work and try again.'
    case 'network': return 'Everyone on this network has started all the course builds Slatebox pays for today. Try tomorrow, or add your own key.'
    case 'address': return 'Guests on this network have started all the course builds they can today. Try tomorrow, or save your work.'
    case 'builds': return `You have started ${limit === null ? 'all your course builds' : `today's ${times(limit, 'course build', 'course builds')}`}. More tomorrow.${saveHint}`
    case 'build-spent': return "This build's agent time is used up. You can still keep, discard and publish."
    case 'revisions': return `You have used this build's ${limit === null ? 'revisions' : times(limit, 'revision', 'revisions')}. You can still keep, discard and publish.`
    case 'publishes': return `You have published ${limit === null ? 'all the courses you can' : `today's ${times(limit, 'course', 'courses')}`} today. More tomorrow.${saveHint}`
    case 'reports': return "You have sent today's reports. Thank you: we read every one. More tomorrow."
    case 'spacing': return 'That was quick. Wait a minute, then publish.'
    case 'length': return 'That length is not open to you. Pick a shorter course.'
    case 'resource-pro': return resourceUpgradeWords({ tier })
    case 'resource-reads': return 'You have read all the pages you can today for courses from your own posts. More tomorrow, or paste the text instead.'
    case 'resource-attest': return ATTEST_WORDS.ask
    default: return 'The course builder cannot do that just now.'
  }
}

/**
 * What is left of one build, in plain words for the builder's page (no dollar amounts: a learner thinks in changes).
 * { buildMicros (null: no limit), spentMicros, estimateMicros (a typical step's cost), revisionsLeft?, ownKey?, metered? }
 * → { left: 'plenty'|'half'|'low'|'none'|'unlimited', changes (about how many more steps, or null), words }
 */
export function courseBudgetWords({ buildMicros = null, spentMicros = 0, estimateMicros = 20_000, revisionsLeft = null, ownKey = false, metered = true } = {}) {
  const revisions = Number.isInteger(revisionsLeft) ? revisionsLeft : null
  const revisionWords = revisions === null ? '' : revisions <= 0 ? ' No revisions left in this build.' : ` ${times(revisions, 'revision', 'revisions')} left.`
  if (!metered) return { left: 'unlimited', changes: null, words: `No limit on this server.${revisionWords}`.trim() }
  if (ownKey || buildMicros === null) return { left: 'unlimited', changes: null, words: `Your own key pays for this build, so there is no limit here.${revisionWords}` }
  const leftMicros = Math.max(0, buildMicros - Math.max(0, spentMicros))
  const step = Math.max(1, estimateMicros)
  const changes = Math.floor(leftMicros / step)
  if (buildMicros <= 0 || changes <= 0) return { left: 'none', changes: 0, words: publicCourseRefusalWords('build-spent') }
  const share = leftMicros / buildMicros
  if (share > 0.5) return { left: 'plenty', changes, words: `Plenty of agent time left for this course.${revisionWords}` }
  if (share > 0.2) return { left: 'half', changes, words: `About half of this build's agent time is left: roughly ${times(changes, 'more change', 'more changes')}.${revisionWords}` }
  return { left: 'low', changes, words: `A little agent time is left: about ${times(changes, 'more change', 'more changes')}. Keep what you like, then publish.${revisionWords}` }
}

/**
 * What a person may still do today, in plain words. { tier, buildsLeft (null: no limit), publishesLeft, busy, off }
 */
export function courseDayWords({ tier = 'guest', buildsLeft = 0, publishesLeft = 0, busy = false, off = false } = {}) {
  if (off) return publicCourseRefusalWords('off')
  if (busy) return COURSE_BUSY_WORDS
  const publishWords = publishesLeft > 0 ? `publish ${times(publishesLeft, 'course', 'courses')}` : 'no publishing left today'
  if (buildsLeft === null) return publishesLeft > 0 ? `You can build as many courses as you like and ${publishWords} today.` : 'You can build as many courses as you like today. Publishing opens again tomorrow.'
  if (buildsLeft <= 0) return publicCourseRefusalWords('builds', { tier })
  return publishesLeft > 0
    ? `You can start ${times(buildsLeft, 'more course build', 'more course builds')} and ${publishWords} today.`
    : `You can start ${times(buildsLeft, 'more course build', 'more course builds')} today. Publishing opens again tomorrow.`
}
