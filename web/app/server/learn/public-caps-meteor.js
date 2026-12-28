// Public course caps and the build ledger on this server (imports/api/common/learn/public-course-caps.mjs and
// server/learn/public-caps.mjs): the settings in force (cached 15 seconds), the person's tier, and the one service
// the public course builder, the publish and report paths and the learn.publicCourses.* actions call
// (deps.publicCourseCaps, server/actions/mount.js).
//
// Settings: the defaults, then settings.learn.publicCourses (checked at start: a wrong value stops the start), then
// what an administrator saved in Admin → AI control → Course builder (SystemSettings 'learn', publicCourses), which wins.
// Each saved change is audit-logged as 'course-caps-changed'.
//
// For the builder (seam for the public builder unit): one agent call of a build runs as
//   const call = await publicCourseCaps.runCall({ userId, build }, { estimateMicros, ceilingMicros }, async (action) => ...)
// which sets the call's share aside on the ledger, runs it on the meter (feature 'course-public-build', on the plan route
// when Slatebox pays, or on the person's own key), and settles what it spent. A refusal throws a 402 problem whose
// code and words come from the ledger ('build-spent', 'busy').
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { Audit, SystemSettings } from '../../imports/api/common/models'
import { capsForTier, checkPublicCourseCaps, DEFAULT_PUBLIC_COURSE_CAPS, publicCourseTier, resolvePublicCourseCaps, resourceUpgradeWords } from '../../imports/api/common/learn/public-course-caps.mjs'
import { boundBuild, createPublicCourseLedger, LEDGER } from './public-caps.mjs'
import { createRateLimiter, createWindowQuota } from '../actions/rate-limit.mjs'
import { problem } from '../actions/errors.mjs'
import { callerAddress, courseCapsPersonFor, meterIo, meterOn, userFields } from '../metering/meteor'
import { addressBucket } from '../metering/client-address.mjs'
import { placeOf as countedPlace } from '../metering/address-store-meteor'
import { runAIAction } from '../metering/context.mjs'
import { actionCeilingMicros, actionEstimateMicros } from '../metering/prices.mjs'
import { isInstanceAdmin } from '../permissions'

// a wrong deploy value stops the start, as the free agent allowance's does
resolvePublicCourseCaps({ deploy: Meteor.settings.learn?.publicCourses })

const windows = () => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection('apiRateWindows')
const ledger = createPublicCourseLedger({
  counters: meterIo,
  quota: createWindowQuota({ collection: windows() }),
  // the same windows as the action registry's limiter (server/actions/mount.js), so a publish and every other
  // action that reaches outside share one count a minute per account
  limiter: createRateLimiter({ collection: windows() }),
})

let cached = null
async function caps() {
  if (cached && cached.until > Date.now()) return cached.value
  const stored = await SystemSettings.findOneAsync({ _id: 'learn' }, { fields: { publicCourses: 1 } })
  const value = resolvePublicCourseCaps({ deploy: Meteor.settings.learn?.publicCourses, stored: stored?.publicCourses, metered: meterOn() })
  cached = { value, until: Date.now() + 15_000 }
  return value
}

async function tiersFor(userId) {
  const user = userId ? await Meteor.users.findOneAsync(userId, userFields) : null
  if (!user) return { tier: 'guest', resourceTier: 'guest' }
  if (!meterOn()) {
    const tier = publicCourseTier({ anonymous: Boolean(user.isAnonymous), emailVerified: Boolean(user.emails?.[0]?.verified) })
    return { tier, resourceTier: tier }
  }
  const person = await courseCapsPersonFor(user, LEDGER)
  const tier = publicCourseTier(person)
  // courses from resources are part of Pro: a Pro person who also added their own key is still Pro for them (their
  // tier for spending is ownKey, which outranks pro, so it alone would have taken the feature away)
  return { tier, proPaused: person?.proPaused === true, resourceTier: person?.pro === true && tier === 'ownKey' ? 'pro' : tier }
}
async function tierFor(userId) { return (await tiersFor(userId)).tier }

// the caller's address as a day's counts keep it: a keyed hash (metering/address-store.mjs)
const placeOf = (address = callerAddress()) => (address ? countedPlace(addressBucket(address)) : null)

// the build record bounded by the person's tier now (public-caps.mjs boundBuild)
async function boundedBuild(current, userId, build) {
  const bounded = boundBuild(build, capsForTier(current, await tierFor(userId)))
  if (!bounded) throw problem(400, 'invalid_request', 'This course build is not known. Start a new build.')
  return bounded
}
// courses from resources not open to this person: 402, with whether to offer the upgrade (Cloud) and the tier
const resourceRefusal = (out) => problem(402, 'course_resource_upgrade', out.words, { details: { upgrade: out.upgrade !== false, tier: out.tier || null, ...(out.paused && { paused: true }) } })
// someone whose Pro is paused is sent to Your Pro, not to buy it again (pro/buy-rule.mjs)
const forPaused = (out, paused) => (paused && !out.ok && out.code === 'resource-pro' ? { ...out, paused: true, words: resourceUpgradeWords({ tier: out.tier, paused: true }) } : out)
const refusal = (out) => (out.code === 'resource-pro' ? resourceRefusal(out) : problem(out.code === 'busy' ? 503 : 429, `course_${out.code.replace(/-/g, '_')}`, out.words, out.retryAfter ? { details: { retryAfter: out.retryAfter } } : undefined))

export const publicCourseCaps = {
  ledger: LEDGER,
  caps,
  tierFor,

  /** What this person may still do today: { tier, caps, buildsLeft, publishesLeft, busy, words }. */
  async today(userId) {
    return ledger.today({ caps: await caps(), tier: await tierFor(userId), userId })
  },

  /** Starts a build (one of today's). → the build ({ buildId, tier, buildMicros, ... }), kept with the draft. Throws a problem when refused. */
  async startBuild({ userId, buildId, address, resources = false }) {
    const { tier, resourceTier, proPaused } = await tiersFor(userId)
    const out = await ledger.startBuild({ caps: await caps(), tier, resourceTier, userId, addressBucket: await placeOf(address), buildId, resources })
    if (!out.ok) throw refusal(forPaused(out, proPaused))
    return out.build
  },

  /** A build given back: declined before any research, or failed with nothing drafted (public-caps.mjs giveBackBuild). */
  async giveBackBuild({ userId, address, build, failed = false }) {
    return ledger.giveBackBuild({ caps: await caps(), build, userId, addressBucket: await placeOf(address), failed })
  },

  // ---- courses from the person's own resources (owner 2026-12-05) -----------------------------------------------

  /** Whether this person may make a course from resources now: { ok, via, triesLeft } or the upgrade refusal (not thrown). */
  async resourceAccess({ userId }) {
    const { resourceTier, proPaused } = await tiersFor(userId)
    return forPaused(await ledger.resourceAccess({ caps: await caps(), tier: resourceTier, userId }), proPaused)
  },

  /** One page read for a resource, a day per person and per address. Throws a problem when refused. */
  async takeResourceRead({ userId, address }) {
    const out = await ledger.takeResourceRead({ caps: await caps(), userId, addressBucket: await placeOf(address) })
    if (!out.ok) throw refusal(out)
    return true
  },

  /** The free try given back (the build failed before drafting), and taken again to try once more. */
  async giveBackResourceTry({ userId }) { return ledger.giveBackResourceTry({ userId }) },
  async takeResourceTry({ userId }) {
    const { resourceTier, proPaused } = await tiersFor(userId)
    const out = await ledger.takeResourceTry({ caps: await caps(), tier: resourceTier, userId })
    if (!out.ok) throw resourceRefusal(forPaused(out, proPaused))
    return true
  },

  /** One agent call of a build, inside the ledger and the meter. fn(action) → its answer. */
  // ceilingMicros defaults to the meter's own ceiling for the feature, so the hold covers what one call may really cost
  // (the meter stops a call there), and Cloud's day cannot be passed by many builds' calls at once.
  async runCall({ userId, build }, { estimateMicros = actionEstimateMicros(LEDGER) || 20_000, ceilingMicros = actionCeilingMicros(LEDGER) || null } = {}, fn) {
    const current = await caps()
    const held = await ledger.holdCall({ caps: current, build: await boundedBuild(current, userId, build), estimateMicros, ceilingMicros })
    if (!held.ok) throw refusal(held)
    let spent = 0
    try {
      return await runAIAction({
        feature: LEDGER, kind: 'ai', userId, estimateMicros, countsAsDraft: false,
        ...(Number.isFinite(ceilingMicros) && ceilingMicros > 0 && { ceilingMicros }),
        ...(held.sponsored && { planPaid: true }),
      }, async (action) => {
        // inside an outer request (a conversation turn), the action is that request's: count only this call's part
        const before = action?.spentMicros || 0
        try { return await fn(action) } finally { spent = Math.max(0, Math.round((action?.spentMicros || 0) - before)) }
      })
    } finally {
      await ledger.settleCall(held.hold, spent)
    }
  },

  /** One revision of a build. → { left }. Throws a problem when none is left. */
  async takeRevision({ userId, build }) {
    const out = await ledger.takeRevision({ build: await boundedBuild(await caps(), userId, build) })
    if (!out.ok) throw refusal(out)
    return { left: out.left }
  },

  /** A revision given back: the agent made none. */
  async giveBackRevision({ build }) { return ledger.giveBackRevision({ build }) },

  /** What a build has left, in plain words for the builder's page. */
  async buildStatus({ build }) {
    return ledger.buildStatus({ caps: await caps(), build, estimateMicros: actionEstimateMicros(LEDGER) || 20_000 })
  },

  /** One of today's publishes (spaced like an action that reaches outside). Throws a problem when refused. */
  async takePublish({ userId }) {
    const out = await ledger.takePublish({ caps: await caps(), tier: await tierFor(userId), userId })
    if (!out.ok) throw refusal(out)
    return true
  },

  /** One of today's reports, per account and per address. Throws a problem when refused. */
  async takeReport({ userId = null, address } = {}) {
    const out = await ledger.takeReport({ caps: await caps(), userId, addressBucket: await placeOf(address) })
    if (!out.ok) throw refusal(out)
    return true
  },

  // ---- Admin → AI control → Course builder --------------------------------------------------------------------

  /** The caps in force, where they come from, and Cloud's day. Administrators only. */
  async admin(userId) {
    if (!await isInstanceAdmin(userId)) throw problem(403, 'forbidden', 'Only an administrator of this server can see the course builder caps.')
    const stored = await SystemSettings.findOneAsync({ _id: 'learn' }, { fields: { publicCourses: 1 } })
    const current = await caps()
    const { metered, ...values } = current
    return {
      metered, caps: values, defaults: { ...DEFAULT_PUBLIC_COURSE_CAPS },
      stored: stored?.publicCourses || {}, deploy: Meteor.settings.learn?.publicCourses || {},
      today: metered ? await ledger.cloudDay() : null,
    }
  },

  /**
   * Changes the caps (saved values win over the deploy settings). input: any of their keys, a whole number (0 turns
   * that part off), or null to go back to the deploy value or the default. → true when something changed.
   */
  async set(userId, input = {}) {
    if (!await isInstanceAdmin(userId)) throw problem(403, 'forbidden', 'Only an administrator of this server can change the course builder caps.')
    const set = {}, unset = []
    for (const [key, value] of Object.entries(input)) {
      try {
        if (value === null) { checkPublicCourseCaps({ [key]: 0 }, 'publicCourses'); unset.push(key); continue }
        Object.assign(set, checkPublicCourseCaps({ [key]: value }, 'publicCourses'))
      } catch (error) {
        throw problem(400, 'invalid_request', error.message.replace(/^settings /, ''), { details: { field: key } })
      }
    }
    if (!Object.keys(set).length && !unset.length) return false
    const before = (await SystemSettings.findOneAsync({ _id: 'learn' }, { fields: { publicCourses: 1 } }))?.publicCourses || {}
    await SystemSettings.rawCollection().updateOne({ _id: 'learn' }, {
      ...(Object.keys(set).length && { $set: Object.fromEntries(Object.entries(set).map(([k, v]) => [`publicCourses.${k}`, v])) }),
      ...(unset.length && { $unset: Object.fromEntries(unset.map((k) => [`publicCourses.${k}`, ''])) }),
    }, { upsert: true })
    await Audit.insertAsync({
      type: 'course-caps-changed', userId,
      change: { set, unset, before: Object.fromEntries([...Object.keys(set), ...unset].map((k) => [k, before[k] ?? null])) },
      created: Date.now(),
    })
    cached = null
    return true
  },
}
