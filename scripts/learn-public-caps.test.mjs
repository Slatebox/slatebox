// Public course caps and the build ledger (owner 2026-12-03: anyone can make a public course at slatebox.com/courses,
// built by a conversation with the agent). Building one asks the agent many times, far more than the free agent
// allowance's few requests, so it has its own caps by tier (builds started a day, published a day, a spending limit a
// build, the longest course, revisions a build), guest builds per network address (none with no address), Cloud-wide
// daily spend with a part for guests ("Course building is busy today, try tomorrow"), and reports a day. Its ledger is
// 'course-public-build', never the free agent allowance. Config-driven: defaults, then settings.learn.publicCourses,
// then what an administrator saved (wins, audit-logged as course-caps-changed); 0 turns a part off. Self-host has no
// meter: cost caps off, publish and report caps on.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  COURSE_BUSY_WORDS, DEFAULT_PUBLIC_COURSE_CAPS, PUBLIC_COURSE_TIERS, canBuild, capsForTier, checkPublicCourseCaps, courseBudgetWords,
  courseDayWords, isCostCap, publicCourseRefusalWords, publicCourseTier, resolvePublicCourseCaps,
} from '../web/app/imports/api/common/learn/public-course-caps.mjs'
import { LEDGER, boundBuild, buildKey, cloudDayKey, createPublicCourseLedger } from '../web/app/server/learn/public-caps.mjs'
import { createRateLimiter, createWindowQuota } from '../web/app/server/actions/rate-limit.mjs'
import { guardsPass } from '../web/app/server/metering/holds.mjs'
import { AGENT_FEATURES } from '../web/app/server/metering/agent-allowance.mjs'
import { DEFAULT_METERING, PLAN_PAID_FEATURES, SPONSORED_FEATURES, route } from '../web/app/server/metering/policy.mjs'
import { METER_ESTIMATES } from '../web/app/server/ai-control/catalogue.mjs'
import { COURSE_CAP_FIELDS, courseCapCell, courseCapsForm, courseCapsInput } from '../web/app/imports/ui/pages/admin/ai/course-caps-view.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const NOW = Date.UTC(2026, 11, 3, 15, 0, 0)
const DAY = 86_400_000

// ---- in-memory stores ------------------------------------------------------------------------------------------
// the meter's counters io (metering/holds.mjs): get, incIf with guards, add
function memoryCounters() {
  const rows = new Map()
  return {
    rows,
    async get(_store, key) { return rows.has(key) ? { ...rows.get(key) } : null },
    async incIf(_store, key, inc, guards = []) {
      const doc = rows.get(key) || {}
      if (!guardsPass(doc, guards)) return false
      const next = { ...doc }
      for (const [f, v] of Object.entries(inc)) next[f] = (next[f] || 0) + v
      rows.set(key, next)
      return true
    },
    async add(_store, key, fields) {
      const next = { ...(rows.get(key) || {}) }
      for (const [f, v] of Object.entries(fields)) next[f] = (next[f] || 0) + v
      rows.set(key, next)
    },
  }
}
// a Mongo-like collection for rate-limit.mjs (findOneAndUpdate with $inc/$setOnInsert, updateOne, findOne)
function memoryCollection() {
  const docs = new Map()
  return {
    docs,
    async findOneAndUpdate({ _id }, update) {
      const doc = docs.get(_id) || { _id, ...(update.$setOnInsert || {}) }
      for (const [f, v] of Object.entries(update.$inc || {})) doc[f] = (doc[f] || 0) + v
      docs.set(_id, doc)
      return { ...doc }
    },
    async updateOne(filter, update) {
      const doc = docs.get(filter._id)
      if (!doc) return { modifiedCount: 0 }
      if (filter.count?.$gt !== undefined && !((doc.count || 0) > filter.count.$gt)) return { modifiedCount: 0 }
      for (const [f, v] of Object.entries(update.$inc || {})) doc[f] = (doc[f] || 0) + v
      return { modifiedCount: 1 }
    },
    async findOne({ _id }) { return docs.has(_id) ? { ...docs.get(_id) } : null },
  }
}
function world({ at = NOW, caps = resolvePublicCourseCaps() } = {}) {
  const clock = { at }
  const now = () => clock.at
  const counters = memoryCounters()
  const windows = memoryCollection()
  const ledger = createPublicCourseLedger({ counters, quota: createWindowQuota({ collection: windows, now }), limiter: createRateLimiter({ collection: windows, now }), now })
  return { clock, counters, windows, ledger, caps }
}

// ---- config ----------------------------------------------------------------------------------------------------

test('the defaults are the owner\'s numbers, per tier', () => {
  const caps = resolvePublicCourseCaps()
  const row = (tier) => {
    const c = capsForTier(caps, tier)
    return [c.buildsPerDay, c.publishesPerDay, c.buildMicros, c.maxMinutes, c.revisionsPerBuild]
  }
  assert.deepEqual([...PUBLIC_COURSE_TIERS], ['guest', 'unconfirmed', 'member', 'pro', 'ownKey'])
  assert.deepEqual(row('guest'), [2, 1, 750_000, 15, 10])
  assert.deepEqual(row('unconfirmed'), [2, 2, 1_000_000, 15, 15])
  assert.deepEqual(row('member'), [4, 3, 1_500_000, 30, 25])
  assert.deepEqual(row('pro'), [10, 10, 3_000_000, 30, 50])
  assert.deepEqual(row('ownKey'), [10, 10, null, 30, 50], 'an own key has no spending limit')
  assert.equal(caps.guestBuildsPerAddressPerDay, 3)
  assert.equal(caps.cloudMicrosPerDay, 40_000_000)
  assert.equal(caps.guestCloudMicrosPerDay, 12_000_000)
  assert.equal(caps.reportsPerDay, 20)
  // guests get 10 or 15 minutes; members 10, 15 or 30
  assert.deepEqual(capsForTier(caps, 'guest').lengths, [10, 15])
  assert.deepEqual(capsForTier(caps, 'member').lengths, [10, 15, 30])
})

test('saved values win over the deploy settings, which win over the defaults; a wrong deploy value stops the start, a wrong saved one is left out', () => {
  const caps = resolvePublicCourseCaps({ deploy: { guestBuildsPerDay: 1, memberPublishesPerDay: 5, '// note': 'ignored' }, stored: { guestBuildsPerDay: 4, memberRevisions: 'many', nope: 3 } })
  assert.equal(caps.guestBuildsPerDay, 4, 'saved wins')
  assert.equal(caps.memberPublishesPerDay, 5, 'deploy wins over the default')
  assert.equal(caps.memberRevisions, DEFAULT_PUBLIC_COURSE_CAPS.memberRevisions, 'a wrong saved value is left out')
  assert.equal(Object.hasOwn(caps, 'nope'), false)
  assert.throws(() => resolvePublicCourseCaps({ deploy: { guestBuildsPerDay: -1 } }), /whole number, 0 to/)
  assert.throws(() => resolvePublicCourseCaps({ deploy: { ownKeyBuildMicros: 5 } }), /names "ownKeyBuildMicros"/, 'an own key has no spending limit to set')
  assert.throws(() => checkPublicCourseCaps([]), /is an object/)
  assert.throws(() => checkPublicCourseCaps({ proMaxMinutes: 61 }), /0 to 60/)
  assert.deepEqual(checkPublicCourseCaps({ guestPublishesPerDay: 0 }), { guestPublishesPerDay: 0 }, '0 is allowed: it turns that part off')
})

test('tiers: a guest is a guest whatever else; an own key, then Pro or Business, then confirmed or not', () => {
  assert.equal(publicCourseTier(null), 'guest')
  assert.equal(publicCourseTier({ anonymous: true, ownKey: true, pro: true }), 'guest')
  assert.equal(publicCourseTier({ anonymous: false, ownKey: true, pro: true }), 'ownKey')
  assert.equal(publicCourseTier({ anonymous: false, pro: true }), 'pro')
  assert.equal(publicCourseTier({ anonymous: false, emailVerified: true }), 'member')
  assert.equal(publicCourseTier({ anonymous: false, emailVerified: false }), 'unconfirmed')
})

test('0 turns a part off; with no meter (self-host) the spending caps are off and builds a day, publish and report caps stay on', () => {
  const off = resolvePublicCourseCaps({ stored: { guestBuildsPerDay: 0 } })
  assert.equal(canBuild(capsForTier(off, 'guest')), false)
  assert.equal(canBuild(capsForTier(resolvePublicCourseCaps({ stored: { memberMaxMinutes: 0 } }), 'member')), false, 'no length open: no build')
  const selfHost = resolvePublicCourseCaps({ metered: false })
  const guest = capsForTier(selfHost, 'guest')
  assert.equal(guest.metered, false)
  assert.equal(guest.buildsPerDay, 2, 'builds a day stay on: the administrator\'s own key pays for them')
  assert.equal(guest.buildMicros, null)
  assert.equal(guest.revisionsPerBuild, null)
  assert.equal(guest.publishesPerDay, 1, 'publishing stays capped')
  assert.equal(selfHost.reportsPerDay, 20, 'reports stay capped')
  assert.equal(canBuild(guest), true)
  for (const key of ['memberBuildMicros', 'proRevisions', 'cloudMicrosPerDay', 'guestCloudMicrosPerDay']) assert.equal(isCostCap(key), true, key)
  for (const key of ['guestBuildsPerDay', 'guestBuildsPerAddressPerDay', 'guestPublishesPerDay', 'reportsPerDay', 'memberMaxMinutes']) assert.equal(isCostCap(key), false, key)
})

// ---- the ledger ------------------------------------------------------------------------------------------------

test('builds a day: the tier\'s count, then refused with words; the next UTC day it comes back', async () => {
  const w = world()
  const start = (n) => w.ledger.startBuild({ caps: w.caps, tier: 'member', userId: 'm1', addressBucket: 'a1', buildId: `b${n}` })
  for (let i = 0; i < 4; i++) assert.equal((await start(i)).ok, true, `build ${i + 1}`)
  const refused = await start(5)
  assert.equal(refused.ok, false)
  assert.equal(refused.code, 'builds')
  assert.equal(refused.words, "You have started today's 4 course builds. More tomorrow.")
  assert.ok(refused.retryAfter > 0)
  const today = await w.ledger.today({ caps: w.caps, tier: 'member', userId: 'm1' })
  assert.equal(today.buildsLeft, 0)
  assert.equal(today.publishesLeft, 3)
  w.clock.at += DAY
  assert.equal((await start(6)).ok, true)
  assert.equal(w.counters.rows.get(cloudDayKey(NOW)).builds, 4)
})

test('guests: 3 builds a day per network address, none with no address; a refused address gives the person\'s build back', async () => {
  const w = world()
  const guest = (userId, addressBucket, buildId) => w.ledger.startBuild({ caps: w.caps, tier: 'guest', userId, addressBucket, buildId })
  const noAddress = await guest('g0', null, 'x')
  assert.equal(noAddress.code, 'no-address')
  assert.match(noAddress.words, /could not tell where this request came from/)
  assert.equal((await guest('g1', 'home', 'b1')).ok, true)
  assert.equal((await guest('g1', 'home', 'b2')).ok, true)
  assert.equal((await guest('g1', 'home', 'b3')).code, 'builds', 'a guest has 2 a day')
  assert.equal((await guest('g2', 'home', 'b4')).ok, true, 'the third at this address')
  const place = await guest('g3', 'home', 'b5')
  assert.equal(place.code, 'address')
  assert.match(place.words, /Guests on this network/)
  const g3 = await w.ledger.today({ caps: w.caps, tier: 'guest', userId: 'g3' })
  assert.equal(g3.buildsLeft, 2, 'the refused build was given back to the person')
  assert.equal((await guest('g3', 'cafe', 'b6')).ok, true, 'another network has its own count')
  assert.equal(w.counters.rows.get(cloudDayKey(NOW)).guestBuilds, 4)
})

test('spending a build: each call sets aside its share, settles what it spent, and the build stops at its limit', async () => {
  const w = world()
  const { build } = await w.ledger.startBuild({ caps: w.caps, tier: 'guest', userId: 'g1', addressBucket: 'home', buildId: 'b1' })
  assert.equal(build.buildMicros, 750_000)
  const first = await w.ledger.holdCall({ caps: w.caps, build, estimateMicros: 20_000, ceilingMicros: 200_000 })
  assert.equal(first.ok, true)
  assert.equal(first.sponsored, true, 'Slatebox pays: the caller runs it on the plan route')
  assert.equal(first.hold.holdMicros, 200_000)
  assert.equal(w.counters.rows.get(buildKey('b1')).heldMicros, 200_000)
  assert.equal(w.counters.rows.get(cloudDayKey(NOW)).guestHeldMicros, 200_000)
  await w.ledger.settleCall(first.hold, 150_000)
  await w.ledger.settleCall(first.hold, 150_000) // twice is once
  const row = w.counters.rows.get(buildKey('b1'))
  assert.deepEqual([row.spentMicros, row.heldMicros, row.calls], [150_000, 0, 1])
  const day = w.counters.rows.get(cloudDayKey(NOW))
  assert.deepEqual([day.spentMicros, day.heldMicros, day.guestSpentMicros, day.guestHeldMicros], [150_000, 0, 150_000, 0])
  // the share never passes what the build has left
  const second = await w.ledger.holdCall({ caps: w.caps, build, estimateMicros: 20_000, ceilingMicros: 5_000_000 })
  assert.equal(second.hold.holdMicros, 600_000)
  const whileHeld = await w.ledger.holdCall({ caps: w.caps, build, estimateMicros: 20_000 })
  assert.equal(whileHeld.code, 'build-spent', 'a call at the same moment cannot pass the limit')
  await w.ledger.settleCall(second.hold, 590_000)
  const spent = await w.ledger.holdCall({ caps: w.caps, build, estimateMicros: 20_000 })
  assert.equal(spent.ok, false)
  assert.equal(spent.code, 'build-spent')
  assert.equal(spent.words, "This build's agent time is used up. You can still keep, discard and publish.")
  const status = await w.ledger.buildStatus({ caps: w.caps, build, estimateMicros: 20_000 })
  assert.equal(status.left, 'none')
  assert.equal(status.leftMicros, 10_000)
})

test('an own key pays for its own build: nothing is held and the caller runs it on the person\'s key', async () => {
  const w = world()
  const { build } = await w.ledger.startBuild({ caps: w.caps, tier: 'ownKey', userId: 'k1', addressBucket: null, buildId: 'b1' })
  assert.equal(build.buildMicros, null)
  const call = await w.ledger.holdCall({ caps: w.caps, build, estimateMicros: 20_000 })
  assert.deepEqual(call, { ok: true, sponsored: false, hold: null })
  await w.ledger.settleCall(call.hold, 99)
  assert.equal(w.counters.rows.has(buildKey('b1')), false)
  assert.match((await w.ledger.buildStatus({ caps: w.caps, build })).words, /Your own key pays/)
})

test('Cloud-wide: past $40 a day (or guests past their $12) new builds and calls get "busy", members keep the rest', async () => {
  const caps = resolvePublicCourseCaps({ stored: { cloudMicrosPerDay: 1_000_000, guestCloudMicrosPerDay: 300_000 } })
  const w = world({ caps })
  const { build: guestBuild } = await w.ledger.startBuild({ caps, tier: 'guest', userId: 'g1', addressBucket: 'home', buildId: 'g' })
  const { build: memberBuild } = await w.ledger.startBuild({ caps, tier: 'member', userId: 'm1', addressBucket: 'home', buildId: 'm' })
  const g = await w.ledger.holdCall({ caps, build: guestBuild, estimateMicros: 20_000, ceilingMicros: 300_000 })
  assert.equal(g.ok, true)
  const g2 = await w.ledger.holdCall({ caps, build: guestBuild, estimateMicros: 20_000 })
  assert.equal(g2.code, 'busy', 'guests\' part is held in full')
  assert.equal(g2.words, COURSE_BUSY_WORDS)
  assert.equal(w.counters.rows.get(buildKey('g')).heldMicros, 300_000, 'a refused day gives the build\'s hold back')
  await w.ledger.settleCall(g.hold, 300_000)
  const guestNew = await w.ledger.startBuild({ caps, tier: 'guest', userId: 'g2', addressBucket: 'cafe', buildId: 'g3' })
  assert.equal(guestNew.code, 'busy')
  const m = await w.ledger.holdCall({ caps, build: memberBuild, estimateMicros: 20_000, ceilingMicros: 700_000 })
  assert.equal(m.ok, true, 'members keep the rest of the day')
  await w.ledger.settleCall(m.hold, 700_000)
  const memberNew = await w.ledger.startBuild({ caps, tier: 'member', userId: 'm2', addressBucket: 'cafe', buildId: 'm2' })
  assert.equal(memberNew.code, 'busy')
  assert.equal(memberNew.words, 'Course building is busy today, try tomorrow.')
  const today = await w.ledger.today({ caps, tier: 'member', userId: 'm2' })
  assert.equal(today.busy, true)
  assert.equal(today.words, COURSE_BUSY_WORDS)
  w.clock.at += DAY
  assert.equal((await w.ledger.startBuild({ caps, tier: 'member', userId: 'm2', addressBucket: 'cafe', buildId: 'm3' })).ok, true, 'a new UTC day')
})

test('revisions a build: the tier\'s count, then refused; no meter: no limit', async () => {
  const w = world()
  const { build } = await w.ledger.startBuild({ caps: w.caps, tier: 'guest', userId: 'g1', addressBucket: 'home', buildId: 'b1' })
  for (let i = 0; i < 10; i++) assert.equal((await w.ledger.takeRevision({ build })).left, 9 - i)
  const refused = await w.ledger.takeRevision({ build })
  assert.equal(refused.code, 'revisions')
  assert.equal(refused.words, "You have used this build's 10 revisions. You can still keep, discard and publish.")
  const selfHost = resolvePublicCourseCaps({ metered: false })
  const sh = world({ caps: selfHost })
  const { build: open } = await sh.ledger.startBuild({ caps: selfHost, tier: 'guest', userId: 'g1', addressBucket: null, buildId: 'b1' })
  assert.deepEqual(await sh.ledger.takeRevision({ build: open }), { ok: true, left: null })
  assert.deepEqual(await sh.ledger.holdCall({ caps: selfHost, build: open }), { ok: true, sponsored: false, hold: null })
  assert.equal(sh.counters.rows.size, 0, 'self-host: no address needed and nothing counted for cost')
})

test('a build record never raises its limits past the person\'s tier now', () => {
  const caps = resolvePublicCourseCaps()
  const forged = { buildId: 'b1', tier: 'ownKey', buildMicros: null, revisionsPerBuild: 1000 }
  const asGuest = boundBuild(forged, capsForTier(caps, 'guest'))
  assert.equal(asGuest.tier, 'guest')
  assert.equal(asGuest.buildMicros, 750_000, 'an "own key" record held by a guest gets the guest limit, and Slatebox pays only that')
  assert.equal(asGuest.revisionsPerBuild, 10)
  const member = { buildId: 'b2', tier: 'member', buildMicros: 1_500_000, revisionsPerBuild: 25 }
  assert.deepEqual(boundBuild(member, capsForTier(caps, 'pro')), member, 'an upgrade mid-build keeps the build\'s own limits')
  assert.equal(boundBuild(member, capsForTier(caps, 'ownKey')).buildMicros, 1_500_000)
  assert.equal(boundBuild({ tier: 'pro' }, capsForTier(caps, 'pro')), null, 'no build id: not a build')
})

test('self-host: builds a day stay counted per person (and per known address for guests), with no spend counted', async () => {
  const selfHost = resolvePublicCourseCaps({ metered: false })
  const sh = world({ caps: selfHost })
  const start = (userId, addressBucket, buildId) => sh.ledger.startBuild({ caps: selfHost, tier: 'guest', userId, addressBucket, buildId })
  assert.equal((await start('g1', null, 'b1')).ok, true, 'no address known: the person is counted')
  assert.equal((await start('g1', null, 'b2')).ok, true)
  const refused = await start('g1', null, 'b3')
  assert.equal(refused.code, 'builds', "a guest's 2 a day hold without a meter too")
  assert.equal((await start('g2', 'office', 'b4')).ok, true)
  assert.equal((await start('g3', 'office', 'b5')).ok, true)
  assert.equal((await start('g4', 'office', 'b6')).ok, true)
  assert.equal((await start('g5', 'office', 'b7')).code, 'address', 'a known address is counted for guests without a meter too')
  assert.equal(sh.counters.rows.size, 0, 'no spend or Cloud day counted without a meter')
  const today = await sh.ledger.today({ caps: selfHost, tier: 'guest', userId: 'g1' })
  assert.equal(today.buildsLeft, 0)
})

test('publishing: spaced like an action that reaches outside, then the tier\'s count a day; on self-host too', async () => {
  const w = world()
  const publish = (tier, userId) => w.ledger.takePublish({ caps: w.caps, tier, userId })
  assert.equal((await publish('guest', 'g1')).ok, true)
  const second = await publish('guest', 'g1')
  assert.equal(second.code, 'publishes')
  assert.equal(second.words, "You have published today's 1 course today. More tomorrow. Save your work to get more.")
  // openWorld spacing: 20 a minute per account
  for (let i = 0; i < 18; i++) await publish('pro', 'p1')
  const spaced = await publish('pro', 'p1').then(() => publish('pro', 'p1')).then(() => publish('pro', 'p1'))
  assert.equal(spaced.code, 'spacing')
  assert.ok([...w.windows.docs.keys()].some((id) => id.startsWith('open:p1:')), 'counted on the openWorld window the registry uses')
  const sh = world({ caps: resolvePublicCourseCaps({ metered: false }) })
  assert.equal((await sh.ledger.takePublish({ caps: sh.caps, tier: 'guest', userId: 'g1' })).ok, true)
  assert.equal((await sh.ledger.takePublish({ caps: sh.caps, tier: 'guest', userId: 'g1' })).code, 'publishes', 'publish caps stay on without a meter')
  const off = resolvePublicCourseCaps({ stored: { memberPublishesPerDay: 0 } })
  assert.equal((await world({ caps: off }).ledger.takePublish({ caps: off, tier: 'member', userId: 'm1' })).code, 'off')
})

test('reports: 20 a day per account and per address', async () => {
  const w = world()
  for (let i = 0; i < 20; i++) assert.equal((await w.ledger.takeReport({ caps: w.caps, userId: 'u1', addressBucket: `a${i}` })).ok, true)
  assert.equal((await w.ledger.takeReport({ caps: w.caps, userId: 'u1', addressBucket: 'fresh' })).code, 'reports', 'per account')
  for (let i = 0; i < 20; i++) await w.ledger.takeReport({ caps: w.caps, userId: `v${i}`, addressBucket: 'office' })
  const office = await w.ledger.takeReport({ caps: w.caps, userId: 'v99', addressBucket: 'office' })
  assert.equal(office.code, 'reports', 'per address')
  assert.match(office.words, /we read every one/)
  assert.equal((await w.ledger.takeReport({ caps: w.caps })).code, 'reports', 'neither account nor address: none')
})

// ---- words -----------------------------------------------------------------------------------------------------

test('the budget in plain words: no dollar amounts, the way on when it runs out', () => {
  assert.deepEqual(courseBudgetWords({ buildMicros: 750_000, spentMicros: 0, estimateMicros: 20_000 }), { left: 'plenty', changes: 37, words: 'Plenty of agent time left for this course.' })
  const half = courseBudgetWords({ buildMicros: 1_000_000, spentMicros: 600_000, estimateMicros: 20_000, revisionsLeft: 3 })
  assert.equal(half.left, 'half')
  assert.equal(half.words, "About half of this build's agent time is left: roughly 20 more changes. 3 revisions left.")
  const low = courseBudgetWords({ buildMicros: 1_000_000, spentMicros: 980_000, estimateMicros: 20_000, revisionsLeft: 0 })
  assert.equal(low.words, 'A little agent time is left: about 1 more change. Keep what you like, then publish. No revisions left in this build.')
  assert.equal(courseBudgetWords({ buildMicros: 1_000_000, spentMicros: 995_000, estimateMicros: 20_000 }).left, 'none')
  assert.equal(courseBudgetWords({ buildMicros: null, ownKey: true }).left, 'unlimited')
  assert.equal(courseBudgetWords({ metered: false, revisionsLeft: null }).words, 'No limit on this server.')
  for (const w of [half.words, low.words]) assert.doesNotMatch(w, /\$|AI\b|colour|organis/)
  assert.equal(courseDayWords({ buildsLeft: 2, publishesLeft: 1 }), 'You can start 2 more course builds and publish 1 course today.')
  assert.equal(courseDayWords({ buildsLeft: 1, publishesLeft: 0 }), 'You can start 1 more course build today. Publishing opens again tomorrow.')
  assert.equal(courseDayWords({ buildsLeft: null, publishesLeft: 3 }), 'You can build as many courses as you like and publish 3 courses today.')
  assert.equal(courseDayWords({ tier: 'unconfirmed', buildsLeft: 0, publishesLeft: 2 }), 'You have started all your course builds. More tomorrow. Confirm your email to get more.')
  assert.equal(courseDayWords({ busy: true, buildsLeft: 2 }), COURSE_BUSY_WORDS)
  assert.equal(publicCourseRefusalWords('off'), 'Building public courses is turned off on this server.')
})

// ---- the meter: its own ledger, never the free agent allowance -------------------------------------------------

test('course-public-build is never the free agent allowance; Slatebox pays it on the plan route, guests included, only when the ledger set planPaid', () => {
  assert.equal(LEDGER, 'course-public-build')
  assert.equal(AGENT_FEATURES.includes(LEDGER), false)
  assert.deepEqual([...SPONSORED_FEATURES], ['course-public-build'])
  assert.equal(PLAN_PAID_FEATURES.includes(LEDGER), false, 'a paid plan\'s features stay as they were')
  assert.ok(METER_ESTIMATES[LEDGER] > 0, 'the catalogue prices it')
  const settings = { ...structuredClone(DEFAULT_METERING), free: { ...DEFAULT_METERING.free, proRequiredFrom: 'now' }, ownKeys: true }
  const guest = { id: 'g1', anonymous: true, emailVerified: false, included: false, pro: false }
  assert.deepEqual(route({ kind: 'ai', feature: LEDGER, planPaid: true, person: guest, keys: {}, settings, now: NOW }), { ok: true, route: 'plan', payer: { type: 'user', id: 'g1' }, kind: 'ai' })
  assert.equal(route({ kind: 'ai', feature: 'call-build', planPaid: true, person: guest, settings, now: NOW }).code, 'guest', 'Slatebox Live still refuses a guest')
  const notSet = route({ kind: 'ai', feature: LEDGER, person: guest, keys: {}, settings, now: NOW })
  assert.notEqual(notSet.route, 'plan', 'without planPaid it is like any other request')
  assert.notEqual(notSet.route, 'allowance', 'and never the free agent allowance')
  const budget = settings.budget
  const paused = route({ kind: 'ai', feature: LEDGER, planPaid: true, person: guest, global: { monthFreeMicros: Math.ceil(budget.monthlyMicros * budget.pauseAiAt / 100) }, settings, now: NOW })
  assert.equal(paused.code, 'ai-paused', 'the shared budget\'s pause still stops it')
  assert.equal(route({ kind: 'ai', feature: LEDGER, planPaid: true, person: { ...guest, freeStopped: true }, settings, now: NOW }).code, 'free-stopped')
})

test('the Meteor glue: planPaid only when the ledger sponsored the call; settled in a finally; admin changes audit-logged', () => {
  const glue = read('web/app/server/learn/public-caps-meteor.js')
  assert.match(glue, /\.\.\.\(held\.sponsored && \{ planPaid: true \}\)/)
  assert.match(glue, /finally \{\s*await ledger\.settleCall\(held\.hold, spent\)/)
  assert.match(glue, /type: 'course-caps-changed'/)
  assert.match(glue, /_id: 'learn'/)
  assert.match(glue, /resolvePublicCourseCaps\(\{ deploy: Meteor\.settings\.learn\?\.publicCourses \}\)/, 'a wrong deploy value stops the start')
  assert.match(glue, /isInstanceAdmin/)
  assert.match(glue, /build: await boundedBuild\(current, userId, build\)/, 'a call is bounded by the tier now')
  assert.match(glue, /takeRevision\(\{ build: await boundedBuild\(/, 'a revision is bounded by the tier now')
  assert.match(glue, /ceilingMicros = actionCeilingMicros\(LEDGER\)/, 'the hold covers the meter\'s ceiling for one call')
  assert.match(glue, /\(action\?\.spentMicros \|\| 0\) - before/, 'only this call\'s spend inside an outer request')
  assert.match(read('web/app/server/actions/mount.js'), /deps\.publicCourseCaps = publicCourseCaps/)
})

// ---- the actions and the admin form ----------------------------------------------------------------------------

test('MCP/API parity: today for people, guests and agents; caps get and set for administrators', () => {
  const registry = createAppRegistry()
  const byId = (id) => registry.list().find((a) => a.id === id)
  const today = byId('learn.publicCourses.today')
  assert.ok(today)
  assert.deepEqual([...today.principals].sort(), ['agent', 'guest', 'person'])
  assert.equal(today.kind, 'read')
  const get = byId('learn.publicCourses.caps.get')
  const set = byId('learn.publicCourses.caps.set')
  assert.equal(get.toolset, 'admin')
  assert.equal(set.toolset, 'admin')
  assert.equal(set.kind, 'write')
  assert.equal(set.scope, 'ai:admin')
  for (const file of ['web/app/server/actions/generated/contract.json', 'packages/slatebox-mcp/generated/client.json', 'web/app/server/actions/generated/openapi.json']) {
    const text = read(file)
    for (const id of ['learn.publicCourses.today', 'learn.publicCourses.caps.get', 'learn.publicCourses.caps.set']) assert.ok(text.includes(id), `${id} in ${file}`)
  }
})

test('the admin form: every cap has a field; dollars in, micro-dollars out; only what changed', () => {
  assert.equal(COURSE_CAP_FIELDS.length, Object.keys(DEFAULT_PUBLIC_COURSE_CAPS).length)
  assert.equal(courseCapCell('ownKey', 'BuildMicros'), null, 'an own key has no spending limit cell')
  const caps = resolvePublicCourseCaps()
  const form = courseCapsForm(caps)
  assert.equal(form.guestBuildMicros, '0.75')
  assert.equal(form.cloudMicrosPerDay, '40')
  assert.deepEqual(courseCapsInput(form, caps), {}, 'nothing changed')
  assert.deepEqual(courseCapsInput({ ...form, guestBuildMicros: '1.25', memberBuildsPerDay: '0' }, caps), { guestBuildMicros: 1_250_000, memberBuildsPerDay: 0 })
  assert.throws(() => courseCapsInput({ ...form, proRevisions: '2.5' }, caps), /whole number/)
  assert.throws(() => courseCapsInput({ ...form, reportsPerDay: '-1' }, caps), /0 or more/)
  const tab = read('web/app/imports/ui/pages/admin/ai/AIControl.jsx')
  assert.match(tab, /\{ id: 'course-builder', label: 'Course builder', Panel: CourseBuilderCaps \}/, 'on every server, not only metered ones')
  // what a person sees (comments name the admin area, AI control, by its name)
  const page = read('web/app/imports/ui/pages/admin/ai/CourseBuilderCaps.jsx').split('\n').filter((line) => !line.trim().startsWith('//')).join('\n')
  assert.match(page, /learn\.publicCourses\.caps\.get/)
  assert.match(page, /learn\.publicCourses\.caps\.set/)
  assert.doesNotMatch(page, /colour|organis|\bAI\b/)
})
