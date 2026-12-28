// The public course build ledger ('course-public-build', owner 2026-12-03): the caps of
// imports/api/common/learn/public-course-caps.mjs, kept so every app process counts the same builds and the same spend.
// It is separate from the free agent allowance (metering/agent-allowance.mjs) and never draws on it.
//
// What it bounds, each with one conditional update so requests at the same moment cannot pass it:
// - builds started a day per person (by tier), and for guests per network address too (none with no address known);
// - spending a build (by tier, none for an own key): each agent call sets aside its share of what the build has left
//   before it is sent, and settles what it spent after; a build can pass its limit by at most one call;
// - revisions a build (by tier);
// - what all public course builds on Slatebox Cloud may cost a day, and inside it what guests' builds may cost: past
//   either, new builds and calls get "Course building is busy today, try tomorrow" (reading the catalog goes on);
// - published courses a day per person (by tier), and a publish is spaced like an action that reaches outside
//   (rate-limit.mjs openWorld: so many a minute per account);
// - reports a day per account and per network address.
// Self-host has no meter: its spending caps are off (capsForTier gives null); builds a day (per person, and per known
// network address for guests), publish and report caps stay on, since the administrator's own key pays there.
//
// Pure apart from the injected io, tested with in-memory stores (scripts/learn-public-caps.test.mjs):
//   counters: { get(store, key), incIf(store, key, inc, guards, now) → boolean, add(store, key, fields, now) }
//             (metering/holds.mjs's io, on MeterTotals: keys 'course-public:...')
//   quota:    createWindowQuota (rate-limit.mjs): builds, publishes and reports a UTC day
//   limiter:  createRateLimiter (rate-limit.mjs): the publish's spacing (openWorld)
import { capsForTier, canBuild, courseBudgetWords, courseDayWords, publicCourseRefusalWords, resourceUpgradeWords } from '../../imports/api/common/learn/public-course-caps.mjs'

export const LEDGER = 'course-public-build'
const DAY_SECONDS = 86_400
// Builds that ended with no draft, given back a day to one person: each one costs Slatebox (metering/nothing-made.mjs: nothing
// made costs nothing, within a day's limit).
export const FAILED_BUILDS_BACK = 5

const dayOf = (at) => new Date(at).toISOString().slice(0, 10)
export const buildKey = (buildId) => `${LEDGER}:build:${buildId}`
export const cloudDayKey = (at) => `${LEDGER}:day:${dayOf(at)}`
// a person's free tries of a course from their own resources (ever, not a day)
export const resourceTryKey = (userId) => `${LEDGER}:resource-try:${userId}`

// A build record lives on the draft, but its limits are never taken on trust: each call or revision is bounded by the
// lower of the record and the person's tier now (a record edited or replayed from elsewhere cannot raise what Slatebox
// pays), and a guest now is a guest for the ledger whatever the record says. nowCaps: capsForTier for the tier now.
const lower = (a, b) => (a === null ? b : b === null ? a : Math.min(a, b))
export function boundBuild(build, nowCaps) {
  if (!build || typeof build !== 'object' || typeof build.buildId !== 'string' || !build.buildId) return null
  return {
    ...build,
    tier: nowCaps.tier === 'guest' ? 'guest' : build.tier,
    buildMicros: lower(build.buildMicros ?? null, nowCaps.buildMicros),
    revisionsPerBuild: lower(build.revisionsPerBuild ?? null, nowCaps.revisionsPerBuild),
  }
}

const refuse = (code, tierCaps, extra = {}) => ({ ok: false, code, words: publicCourseRefusalWords(code, { tier: tierCaps?.tier, limit: extra.limit ?? null }), ...extra })
// courses from resources not open: Cloud names Pro (and the one free try), self-host names only the administrator
const refuseResources = (tierCaps) => ({ ok: false, code: 'resource-pro', words: resourceUpgradeWords({ tier: tierCaps?.tier, selfHost: tierCaps?.metered === false }), upgrade: tierCaps?.metered !== false, tier: tierCaps?.tier })

// The network count of saved accounts' builds (buildsPerAddressPerDay): not guests (their own count), not an own key
// (it pays), only metered (Cloud) and only with the address known.
const networkKey = (addressBucket) => `${LEDGER}:account-builds:${addressBucket}`
const networkCounted = (tierCaps, addressBucket) => Boolean(addressBucket) && tierCaps?.metered !== false && tierCaps?.tier !== 'guest' && tierCaps?.tier !== 'ownKey'

export function createPublicCourseLedger({ counters, quota, limiter = null, now = Date.now }) {
  // Cloud's day for builds: spent and held, all and guests'
  async function cloudDay(at = now()) {
    const row = (await counters.get('counters', cloudDayKey(at))) || {}
    return {
      day: dayOf(at),
      spentMicros: row.spentMicros || 0, heldMicros: row.heldMicros || 0,
      guestSpentMicros: row.guestSpentMicros || 0, guestHeldMicros: row.guestHeldMicros || 0,
      builds: row.builds || 0, guestBuilds: row.guestBuilds || 0, publishes: row.publishes || 0,
    }
  }
  // Whether Cloud's day (or guests' part of it) is used up for this tier
  async function busy(caps, tier, at = now()) {
    if (caps.metered === false) return false
    const day = await cloudDay(at)
    if (!(caps.cloudMicrosPerDay > 0) || day.spentMicros + day.heldMicros >= caps.cloudMicrosPerDay) return true
    if (tier === 'guest' && (!(caps.guestCloudMicrosPerDay > 0) || day.guestSpentMicros + day.guestHeldMicros >= caps.guestCloudMicrosPerDay)) return true
    return false
  }

  return {
    cloudDay,
    busy,

    /**
     * Starts a build: takes one of today's builds (the person's, and for a guest their address's).
     * { caps, tier, userId, addressBucket (null: not known), buildId } →
     * { ok: true, build: { buildId, tier, buildMicros, maxMinutes, revisionsPerBuild, lengths } } | { ok: false, code, words }
     */
    async startBuild({ caps, tier, resourceTier = tier, userId, addressBucket = null, buildId, resources = false }) {
      const tierCaps = capsForTier(caps, tier)
      // courses from resources go by the person's resource tier (a Pro person with their own key is Pro for them)
      const resourceCaps = resourceTier === tier ? tierCaps : capsForTier(caps, resourceTier)
      const at = now()
      if (!canBuild(tierCaps)) return refuse('off', tierCaps)
      const build = { buildId, tier: tierCaps.tier, buildMicros: tierCaps.buildMicros, maxMinutes: tierCaps.maxMinutes, revisionsPerBuild: tierCaps.revisionsPerBuild, lengths: tierCaps.lengths }
      if (tierCaps.metered && await busy(caps, tierCaps.tier, at)) return refuse('busy', tierCaps)
      // a course from the person's own resources: open to their tier, or one of their free tries (taken here, at once,
      // so two starts at the same moment cannot both use the last one; given back if this start is refused below)
      let resourceTry = false
      if (resources) {
        if (!resourceCaps.resources) {
          if (!(resourceCaps.resourceFreeTries > 0) || !userId) return refuseResources(resourceCaps)
          const took = await counters.incIf('counters', resourceTryKey(userId), { tries: 1 }, [{ sum: { tries: 1 }, max: resourceCaps.resourceFreeTries - 1 }], at)
          if (!took) return refuseResources(resourceCaps)
          resourceTry = true
          build.resourceTry = true
        }
      }
      const giveTryBack = async () => { if (resourceTry) await counters.add('counters', resourceTryKey(userId), { tries: -1 }, at) }
      // a guest is counted by network address too; with none known, Cloud refuses (guest accounts cost nothing to make),
      // and self-host (often behind its own proxy) counts the person only
      const byAddress = tierCaps.tier === 'guest' && Boolean(addressBucket)
      if (tierCaps.tier === 'guest') {
        if (!addressBucket && tierCaps.metered) { await giveTryBack(); return refuse('no-address', tierCaps) }
        if (byAddress && !(caps.guestBuildsPerAddressPerDay > 0)) { await giveTryBack(); return refuse('address', tierCaps) }
      }
      const own = await quota.take(`${LEDGER}:builds:${userId}`, [{ count: tierCaps.buildsPerDay, seconds: DAY_SECONDS }])
      if (!own.allowed) { await giveTryBack(); return refuse('builds', tierCaps, { limit: tierCaps.buildsPerDay, retryAfter: own.retryAfter }) }
      // saved accounts Slatebox pays for, behind one network address together (buildsPerAddressPerDay; Cloud only, address known)
      if (networkCounted(tierCaps, addressBucket)) {
        const net = await quota.take(networkKey(addressBucket), [{ count: caps.buildsPerAddressPerDay ?? 0, seconds: DAY_SECONDS }])
        if (!net.allowed) {
          await quota.giveBack(`${LEDGER}:builds:${userId}`, DAY_SECONDS)
          await giveTryBack()
          return refuse('network', tierCaps, { retryAfter: net.retryAfter })
        }
      }
      if (byAddress) {
        const place = await quota.take(`${LEDGER}:guest-builds:${addressBucket}`, [{ count: caps.guestBuildsPerAddressPerDay, seconds: DAY_SECONDS }])
        if (!place.allowed) {
          await quota.giveBack(`${LEDGER}:builds:${userId}`, DAY_SECONDS)
          await giveTryBack()
          return refuse('address', tierCaps, { retryAfter: place.retryAfter })
        }
      }
      if (tierCaps.metered) await counters.add('counters', cloudDayKey(at), { builds: 1, ...(tierCaps.tier === 'guest' && { guestBuilds: 1 }) }, at)
      return { ok: true, build }
    },

    /**
     * A build given back: the course was declined (the scope check refused the topic or the material) before anything
     * was researched or drafted, so the person's build today (and a guest's address's) is theirs again, and Cloud's
     * day counts it no more. The scope call's own spend stays spent. A free try is given back on its own
     * (giveBackResourceTry). failed: it ended with nothing drafted. So many of those are given back a day: to a person,
     * and behind one network address no more than the builds it has, so failing on many accounts never uses up what all
     * guests on Cloud have. { caps, build (startBuild's), userId, addressBucket, failed } → true, or false past that
     */
    async giveBackBuild({ caps, build, userId, addressBucket = null, failed = false }) {
      if (!userId || !build) return false
      const at = now()
      if (failed) {
        const one = async (key, count) => (await quota.take(key, [{ count: Math.max(1, count ?? 1), seconds: DAY_SECONDS }])).allowed
        if (!await one(`${LEDGER}:failed:${userId}`, FAILED_BUILDS_BACK)) return false
        const place = build.tier === 'guest' ? addressBucket && `${LEDGER}:guest-failed:${addressBucket}`
          : networkCounted({ tier: build.tier, metered: caps?.metered }, addressBucket) && `${LEDGER}:account-failed:${addressBucket}`
        if (place && !await one(place, build.tier === 'guest' ? caps?.guestBuildsPerAddressPerDay : caps?.buildsPerAddressPerDay)) return false
      }
      await quota.giveBack(`${LEDGER}:builds:${userId}`, DAY_SECONDS)
      const guest = build.tier === 'guest'
      if (guest && addressBucket) await quota.giveBack(`${LEDGER}:guest-builds:${addressBucket}`, DAY_SECONDS)
      if (networkCounted({ tier: build.tier, metered: caps?.metered }, addressBucket)) await quota.giveBack(networkKey(addressBucket), DAY_SECONDS)
      if (caps?.metered !== false && build.buildMicros !== null && build.buildMicros !== undefined) {
        await counters.add('counters', cloudDayKey(at), { builds: -1, ...(guest && { guestBuilds: -1 }) }, at)
      }
      return true
    },

    /**
     * Before an agent call of a build: sets aside its share of what the build and Cloud's day have left.
     * { caps, build (startBuild's), estimateMicros, ceilingMicros } →
     *   { ok: true, sponsored, hold } (sponsored false: the person's own key pays, or no meter; nothing held)
     *   | { ok: false, code: 'build-spent' | 'busy', words }
     * The caller runs the call on the meter's plan route (planPaid) only when sponsored, then calls settleCall.
     */
    async holdCall({ caps, build, estimateMicros = 20_000, ceilingMicros = null }) {
      const at = now()
      if (caps.metered === false || build.buildMicros === null) return { ok: true, sponsored: false, hold: null }
      const need = Math.max(1, Math.round(estimateMicros))
      const guest = build.tier === 'guest'
      const row = (await counters.get('counters', buildKey(build.buildId))) || {}
      const left = build.buildMicros - (row.spentMicros || 0) - (row.heldMicros || 0)
      if (left < need) return refuse('build-spent', { tier: build.tier })
      // hold what the call may cost, up to what the build has left, never below its estimate
      const holdMicros = Math.max(need, Math.min(left, Number.isFinite(ceilingMicros) && ceilingMicros > 0 ? ceilingMicros : need * 5))
      const okBuild = await counters.incIf('counters', buildKey(build.buildId), { heldMicros: holdMicros }, [{ sum: { spentMicros: 1, heldMicros: 1 }, max: build.buildMicros - holdMicros }], at)
      if (!okBuild) return refuse('build-spent', { tier: build.tier })
      const dayGuards = [{ sum: { spentMicros: 1, heldMicros: 1 }, max: caps.cloudMicrosPerDay - holdMicros }]
      if (guest) dayGuards.push({ sum: { guestSpentMicros: 1, guestHeldMicros: 1 }, max: caps.guestCloudMicrosPerDay - holdMicros })
      const okDay = await counters.incIf('counters', cloudDayKey(at), { heldMicros: holdMicros, ...(guest && { guestHeldMicros: holdMicros }) }, dayGuards, at)
      if (!okDay) {
        await counters.add('counters', buildKey(build.buildId), { heldMicros: -holdMicros }, at)
        return refuse('busy', { tier: build.tier })
      }
      return { ok: true, sponsored: true, hold: { buildId: build.buildId, guest, holdMicros, day: cloudDayKey(at), settled: false } }
    },

    /** After the call: what it spent moves from the hold to spent; the rest is given back. Safe to call twice. */
    async settleCall(hold, spentMicros = 0) {
      if (!hold || hold.settled) return
      hold.settled = true
      const at = now()
      const spent = Math.max(0, Math.round(spentMicros || 0))
      await counters.add('counters', buildKey(hold.buildId), { heldMicros: -hold.holdMicros, spentMicros: spent, calls: 1 }, at)
      await counters.add('counters', hold.day, { heldMicros: -hold.holdMicros, spentMicros: spent, ...(hold.guest && { guestHeldMicros: -hold.holdMicros, guestSpentMicros: spent }) }, at)
    },

    /**
     * Whether this person may make a course from their own resources now, without taking anything:
     * { ok, via: 'tier' | 'try', triesLeft } | { ok: false, code: 'resource-pro', words, upgrade, tier }
     */
    async resourceAccess({ caps, tier, userId }) {
      const tierCaps = capsForTier(caps, tier)
      const per = { resourcesPerBuild: tierCaps.resourcesPerBuild }
      if (tierCaps.resources) return { ok: true, via: 'tier', triesLeft: null, tier: tierCaps.tier, ...per }
      const used = userId ? ((await counters.get('counters', resourceTryKey(userId))) || {}).tries || 0 : 0
      const triesLeft = Math.max(0, (tierCaps.resourceFreeTries || 0) - used)
      return triesLeft > 0 ? { ok: true, via: 'try', triesLeft, tier: tierCaps.tier, ...per } : refuseResources(tierCaps)
    },

    /** A free try taken again (a build whose try was given back, tried once more). → { ok } | refusal */
    async takeResourceTry({ caps, tier, userId }) {
      const tierCaps = capsForTier(caps, tier)
      if (tierCaps.resources) return { ok: true }
      if (!(tierCaps.resourceFreeTries > 0) || !userId) return refuseResources(tierCaps)
      const took = await counters.incIf('counters', resourceTryKey(userId), { tries: 1 }, [{ sum: { tries: 1 }, max: tierCaps.resourceFreeTries - 1 }], now())
      return took ? { ok: true } : refuseResources(tierCaps)
    },

    /** A free try given back: the build it started failed before anything was drafted. Never below zero. */
    async giveBackResourceTry({ userId }) {
      if (!userId) return false
      const at = now()
      const row = (await counters.get('counters', resourceTryKey(userId))) || {}
      if (!((row.tries || 0) > 0)) return false
      await counters.add('counters', resourceTryKey(userId), { tries: -1 }, at)
      return true
    },

    /**
     * One page read for a resource (a link the person shared): so many a day per person and per network address.
     * { caps, userId, addressBucket } → { ok: true } | { ok: false, code: 'resource-reads', words, retryAfter }
     */
    async takeResourceRead({ caps, userId = null, addressBucket = null }) {
      const perPerson = caps.resourceReadsPerDay ?? 0
      const perAddress = caps.resourceReadsPerAddressPerDay ?? 0
      if (!(perPerson > 0) || !userId) return refuse('resource-reads', null)
      const own = await quota.take(`${LEDGER}:resource-reads:${userId}`, [{ count: perPerson, seconds: DAY_SECONDS }])
      if (!own.allowed) return refuse('resource-reads', null, { retryAfter: own.retryAfter })
      if (addressBucket && caps.metered !== false) {
        const place = await quota.take(`${LEDGER}:resource-reads:address:${addressBucket}`, [{ count: perAddress, seconds: DAY_SECONDS }])
        if (!place.allowed) {
          await quota.giveBack(`${LEDGER}:resource-reads:${userId}`, DAY_SECONDS)
          return refuse('resource-reads', null, { retryAfter: place.retryAfter })
        }
      }
      return { ok: true }
    },

    /** One revision of a build ("Revise this step"). { build } → { ok: true, left } | { ok: false, code: 'revisions', words } */
    async takeRevision({ build }) {
      if (build.revisionsPerBuild === null) return { ok: true, left: null }
      const at = now()
      if (!(build.revisionsPerBuild > 0)) return refuse('revisions', { tier: build.tier }, { limit: build.revisionsPerBuild })
      const ok = await counters.incIf('counters', buildKey(build.buildId), { revisions: 1 }, [{ sum: { revisions: 1 }, max: build.revisionsPerBuild - 1 }], at)
      if (!ok) return refuse('revisions', { tier: build.tier }, { limit: build.revisionsPerBuild })
      const row = (await counters.get('counters', buildKey(build.buildId))) || {}
      return { ok: true, left: Math.max(0, build.revisionsPerBuild - (row.revisions || 0)) }
    },

    /** A revision given back: the agent made none (what it cost stays on the build's spending limit). { build } → whether one was */
    async giveBackRevision({ build }) {
      if (build.revisionsPerBuild === null) return false
      return counters.incIf('counters', buildKey(build.buildId), { revisions: -1 }, [{ sum: { revisions: -1 }, max: -1 }], now())
    },

    /**
     * Publishing a course: spaced like an action that reaches outside, then one of today's publishes.
     * { caps, tier, userId } → { ok: true } | { ok: false, code: 'off' | 'spacing' | 'publishes', words, retryAfter? }
     */
    async takePublish({ caps, tier, userId }) {
      const tierCaps = capsForTier(caps, tier)
      if (!(tierCaps.publishesPerDay > 0)) return refuse('off', tierCaps)
      if (limiter) {
        const spaced = await limiter.take({ kind: 'person', userId, tokenId: null }, { openWorld: true })
        if (!spaced.allowed) return refuse('spacing', tierCaps, { retryAfter: spaced.resetSeconds })
      }
      const taken = await quota.take(`${LEDGER}:publishes:${userId}`, [{ count: tierCaps.publishesPerDay, seconds: DAY_SECONDS }])
      if (!taken.allowed) return refuse('publishes', tierCaps, { limit: tierCaps.publishesPerDay, retryAfter: taken.retryAfter })
      const at = now()
      await counters.add('counters', cloudDayKey(at), { publishes: 1 }, at)
      return { ok: true }
    },

    /** Reporting a public course: so many a day per account and per address. { caps, userId?, addressBucket? } */
    async takeReport({ caps, userId = null, addressBucket = null }) {
      const limit = caps.reportsPerDay
      if (!(limit > 0)) return refuse('off', null)
      const windows = [{ count: limit, seconds: DAY_SECONDS }]
      if (!userId && !addressBucket) return refuse('reports', null, { limit })
      if (userId) {
        const own = await quota.take(`${LEDGER}:reports:user:${userId}`, windows)
        if (!own.allowed) return refuse('reports', null, { limit, retryAfter: own.retryAfter })
      }
      if (addressBucket) {
        const place = await quota.take(`${LEDGER}:reports:address:${addressBucket}`, windows)
        if (!place.allowed) return refuse('reports', null, { limit, retryAfter: place.retryAfter })
      }
      return { ok: true }
    },

    /**
     * What a person may still do today, for /courses and the builder: { tier, caps (capsForTier), buildsLeft (null: no
     * limit), publishesLeft, busy, words }.
     */
    async today({ caps, tier, userId }) {
      const tierCaps = capsForTier(caps, tier)
      const used = async (what) => (userId ? quota.count(`${LEDGER}:${what}:${userId}`, DAY_SECONDS) : 0)
      const buildsLeft = !canBuild(tierCaps) ? 0 : tierCaps.buildsPerDay === null ? null : Math.max(0, tierCaps.buildsPerDay - await used('builds'))
      const publishesLeft = Math.max(0, tierCaps.publishesPerDay - await used('publishes'))
      const busyNow = tierCaps.metered && tierCaps.buildMicros !== null && await busy(caps, tierCaps.tier)
      return { tier: tierCaps.tier, caps: tierCaps, buildsLeft, publishesLeft, busy: busyNow, words: courseDayWords({ tier: tierCaps.tier, buildsLeft, publishesLeft, busy: busyNow, off: !canBuild(tierCaps) }) }
    },

    /** What one build has left, for the builder's page: { spentMicros, heldMicros, leftMicros, revisionsLeft, left, changes, words } */
    async buildStatus({ caps, build, estimateMicros = 20_000 }) {
      const row = (await counters.get('counters', buildKey(build.buildId))) || {}
      const spentMicros = row.spentMicros || 0
      const heldMicros = row.heldMicros || 0
      const revisionsLeft = build.revisionsPerBuild === null ? null : Math.max(0, build.revisionsPerBuild - (row.revisions || 0))
      const words = courseBudgetWords({ buildMicros: build.buildMicros, spentMicros: spentMicros + heldMicros, estimateMicros, revisionsLeft, ownKey: build.tier === 'ownKey', metered: caps.metered !== false })
      const busyNow = build.buildMicros !== null && caps.metered !== false && await busy(caps, build.tier)
      return {
        spentMicros, heldMicros, leftMicros: build.buildMicros === null ? null : Math.max(0, build.buildMicros - spentMicros - heldMicros), revisionsLeft,
        ...words, ...(busyNow && { busy: true, words: publicCourseRefusalWords('busy') }),
      }
    },
  }
}
