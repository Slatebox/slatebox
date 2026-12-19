// Public course moderation (public courses u06): reports counted by account and network address, the automatic hide
// at 3 distinct reporters in 7 days or one confirmed 'harmful' report ("This course is being checked."), ratings from
// learners who started the course, an administrator's index / staff pick / hide / restore, the automatic indexing rule
// (every threshold from config), and the scheduled source check.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPublicCoursePublisher } from '../web/app/server/learn/public-publish.mjs'
import { createCourseModeration } from '../web/app/server/learn/course-moderation.mjs'
import { createEnrollments } from '../web/app/server/learn/enrollments.mjs'
import {
  CHECKING_WORDS, DEFAULT_COURSE_MODERATION, distinctReporters, indexRule, readReport, reportsHide, resolveCourseModeration,
} from '../web/app/imports/api/common/learn/public-course-model.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'
import { ARTIFACTS, FIXTURE_NOW, courseSlateWorld, fixtureDraft } from './public-course-fixture.mjs'

const HOUR = 3600_000
const ANN = { kind: 'person', userId: 'ann' }
const ADMIN = { kind: 'person', userId: 'admin' }
const guest = (n) => ({ kind: 'guest', userId: `guest${n}` })
const person = (id) => ({ kind: 'person', userId: id })

async function world({ completions = 0, harmful = false, verifier = null, enrolled = () => true, caps = null, config, draftFields = null, publish = {} } = {}) {
  const clock = { now: FIXTURE_NOW }
  const lib = makeLibrary({ slates: libraryCollection(), saveCore: {}, users: { ann: { name: 'Ann Baker' } } })
  const secrets = libraryCollection()
  const drafts = libraryCollection([fixtureDraft('ann', draftFields ? { fields: draftFields } : {})])
  const reports = libraryCollection()
  const ratings = libraryCollection()
  let n = 0
  const newId = () => `id${++n}`
  const course = courseSlateWorld({ now: () => clock.now })
  const publisher = createPublicCoursePublisher({ items: lib.items, versions: lib.versions, events: lib.events, secrets, drafts, newId, now: () => clock.now, loadUser: async (id) => ({ _id: id, name: 'Ann Baker' }), slates: course.publisher })
  const taken = []
  const moderation = createCourseModeration({
    items: lib.items, events: lib.events, secrets, reports, ratings, newId, now: () => clock.now,
    isReviewer: async (userId) => userId === 'admin',
    caps: caps ?? { takeReport: async (who) => { taken.push(who) } },
    isEnrolled: async (principal) => enrolled(principal),
    countCompletions: async () => completions,
    confirmHarmful: async () => harmful,
    verifier,
    addressHash: (address) => (address ? `h:${address}` : null),
    addressBefore: (address) => address,
    slates: course.publisher,
    ...(config && { config }),
  })
  const out = await publisher.publish(ANN, { draftId: 'draft-ann', ...publish })
  return { ...lib, publisher, secrets, reports, ratings, moderation, clock, taken, course, itemId: out.itemId, slug: out.slug }
}

test('a report: a reason and a short note, one open report per reporter, counted by account and address', async () => {
  const w = await world()
  await assert.rejects(w.moderation.report(guest(1), { itemId: w.itemId, reason: 'boring' }, { address: '1.1.1.1' }), (e) => e.status === 400 && e.details.field === 'reason')
  await assert.rejects(w.moderation.report(guest(1), { itemId: w.itemId, reason: 'spam', note: 'x'.repeat(501) }, { address: '1.1.1.1' }), (e) => e.details.field === 'note')
  const first = await w.moderation.report(guest(1), { itemId: w.itemId, reason: 'wrong_facts', note: 'The date of the first mill is wrong.' }, { address: '1.1.1.1' })
  assert.deepEqual(first, { itemId: w.itemId, reported: true, already: false, checking: false })
  assert.deepEqual(w.taken, [{ userId: 'guest1', address: '1.1.1.1' }], 'the day\'s report cap is taken by account and address')
  const again = await w.moderation.report(guest(1), { itemId: w.itemId, reason: 'spam' }, { address: '2.2.2.2' })
  assert.equal(again.already, true, 'the same account reports once')
  const sameAddress = await w.moderation.report(guest(9), { itemId: w.itemId, reason: 'spam' }, { address: '1.1.1.1' })
  assert.equal(sameAddress.already, true, 'another guest account from the same address is the same reporter')
  assert.equal(w.taken.length, 1)
  const item = await w.items.findOne({ _id: w.itemId })
  assert.equal(item.reviewStatus, 'reported')
  assert.equal(item.course.reports.open, 1)
  assert.equal(item.status, 'published', 'one report does not hide it')
  await assert.rejects(w.moderation.report(ANN, { itemId: w.itemId, reason: 'spam' }), (e) => e.code === 'own_course')
  await assert.rejects(w.moderation.report({ kind: 'visitor' }, { itemId: w.itemId, reason: 'spam' }), (e) => e.status === 401)
})

test('a report kept from before addresses were hashed is still its address\'s: no second one under the hash', async () => {
  const w = await world()
  await w.reports.insertOne({ _id: 'old', itemId: w.itemId, userId: 'guest7', addressHash: '1.1.1.1', reason: 'spam', at: new Date(w.clock.now), status: 'open' })
  assert.equal((await w.moderation.report(guest(8), { itemId: w.itemId, reason: 'spam' }, { address: '1.1.1.1' })).already, true)
  assert.equal((await w.moderation.report(guest(8), { itemId: w.itemId, reason: 'spam' }, { address: '2.2.2.2' })).already, false)
  assert.equal((await w.moderation.report(guest(9), { itemId: w.itemId, reason: 'spam' }, {})).already, false, 'no address: judged by the account')
})

test('the report cap refuses in its own words', async () => {
  const refuse = Object.assign(new Error('You have sent all the reports you can today.'), { status: 429, code: 'course_reports' })
  const w = await world({ caps: { takeReport: async () => { throw refuse } } })
  await assert.rejects(w.moderation.report(guest(1), { itemId: w.itemId, reason: 'spam' }, { address: '1.1.1.1' }), (e) => e.code === 'course_reports')
  assert.equal(await w.reports.countDocuments({}), 0)
})

test('3 distinct reporters within 7 days hide the course; the page then says it is being checked', async () => {
  const w = await world()
  await w.moderation.report(guest(1), { itemId: w.itemId, reason: 'spam' }, { address: '1.1.1.1' })
  w.clock.now += 8 * 24 * HOUR
  await w.moderation.report(guest(2), { itemId: w.itemId, reason: 'spam' }, { address: '2.2.2.2' })
  const second = await w.moderation.report(guest(3), { itemId: w.itemId, reason: 'other' }, { address: '3.3.3.3' })
  assert.equal(second.checking, false, 'the first report is older than 7 days')
  const third = await w.moderation.report(person('bob'), { itemId: w.itemId, reason: 'copyright' }, { address: '4.4.4.4' })
  assert.equal(third.checking, true)
  const item = await w.items.findOne({ _id: w.itemId })
  assert.equal(item.status, 'hidden')
  assert.equal(item.course.indexable, false)
  assert.ok(item.course.reports.hiddenAt)
  assert.ok(w.course.slates.docs.filter((doc) => doc.options?.learn?.itemId === w.itemId).every((doc) => doc.options.isPrivate), 'its slates go private too')
  // the library page and the player say so; its author and administrators still read it
  await assert.rejects(w.library.get({ kind: 'visitor' }, { itemId: w.slug }), (e) => e.status === 423 && e.code === 'course_checking' && e.message === CHECKING_WORDS)
  assert.equal((await w.library.get(ANN, { itemId: w.slug })).item.course.checking, true)
  assert.equal((await w.library.get(ADMIN, { itemId: w.slug })).item.status, 'hidden')
  assert.equal((await w.library.list({ kind: 'visitor' }, { kind: 'course' })).items.some((i) => i.id === w.itemId), false)
  const queue = await w.library.review.queue(ADMIN, { status: 'reported' })
  const row = queue.items.find((i) => i.id === w.itemId)
  assert.equal(row.moderation.hidden, true)
  assert.equal(row.moderation.openReports, 4)
})

test('the player refuses a hidden course with the same words', async () => {
  const w = await world()
  for (const [i, address] of ['1.1.1.1', '2.2.2.2', '3.3.3.3'].entries()) await w.moderation.report(guest(i + 1), { itemId: w.itemId, reason: 'spam' }, { address })
  const enrollments = createEnrollments({
    enrollments: libraryCollection(), responses: libraryCollection(), items: w.items, versions: w.versions, secrets: w.secrets,
    progress: { get: async () => null, update: async () => null }, attempts: {}, grade: () => ({}),
  })
  await assert.rejects(enrollments.enroll(guest(7), { itemId: w.itemId }), (e) => e.status === 423 && e.code === 'course_checking')
})

test('one harmful report hides the course only when the classifier confirms it', async () => {
  const no = await world({ harmful: false })
  assert.equal((await no.moderation.report(guest(1), { itemId: no.itemId, reason: 'harmful' }, { address: '1.1.1.1' })).checking, false)
  const yes = await world({ harmful: true })
  assert.equal((await yes.moderation.report(guest(1), { itemId: yes.itemId, reason: 'harmful' }, { address: '1.1.1.1' })).checking, true)
  assert.equal((await yes.items.findOne({ _id: yes.itemId })).status, 'hidden')
  // a confirmed classifier on any other reason does nothing on its own
  const other = await world({ harmful: true })
  assert.equal((await other.moderation.report(guest(1), { itemId: other.itemId, reason: 'spam' }, { address: '1.1.1.1' })).checking, false)
})

test('ratings: 1 to 5, a learner who started the course, once each (a new one replaces it), never the author', async () => {
  const w = await world({ enrolled: (p) => p.userId !== 'stranger' })
  await assert.rejects(w.moderation.rate(person('bob'), { itemId: w.itemId, stars: 6 }), (e) => e.status === 400)
  await assert.rejects(w.moderation.rate(person('bob'), { itemId: w.itemId, stars: 2.5 }), (e) => e.status === 400)
  await assert.rejects(w.moderation.rate(person('stranger'), { itemId: w.itemId, stars: 5 }), (e) => e.code === 'not_enrolled')
  await assert.rejects(w.moderation.rate(ANN, { itemId: w.itemId, stars: 5 }), (e) => e.code === 'own_course')
  assert.deepEqual(await w.moderation.rate(person('bob'), { itemId: w.itemId, stars: 5 }), { itemId: w.itemId, stars: 5, average: 5, count: 1 })
  assert.deepEqual(await w.moderation.rate(guest(1), { itemId: w.itemId, stars: 3 }), { itemId: w.itemId, stars: 3, average: 4, count: 2 })
  assert.deepEqual(await w.moderation.rate(person('bob'), { itemId: w.itemId, stars: 4 }), { itemId: w.itemId, stars: 4, average: 3.5, count: 2 })
  assert.deepEqual((await w.library.get({ kind: 'visitor' }, { itemId: w.slug })).item.course.rating, { average: 3.5, count: 2 })
})

test('administrators index, staff pick, unindex, hide and restore; nobody else can', async () => {
  const w = await world()
  await assert.rejects(w.moderation.feature(ANN, { itemId: w.itemId, action: 'index' }), (e) => e.status === 403)
  await assert.rejects(w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'boost' }), (e) => e.status === 400)
  let out = await w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'index' })
  assert.equal(out.course.indexable, true)
  assert.equal(out.reviewStatus, 'approved')
  assert.equal((await w.library.export({ kind: 'visitor' }, { kind: 'course' })).items.some((i) => i.id === w.itemId), true, 'now in the indexed site export')
  out = await w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'staff_pick' })
  assert.equal(out.course.staffPick, true)
  out = await w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'unindex' })
  assert.deepEqual([out.course.indexable, out.course.staffPick], [false, false])
  out = await w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'hide', message: 'Checking a copyright claim.' })
  assert.equal(out.status, 'hidden')
  const courseSlates = () => w.course.slates.docs.filter((doc) => doc.options?.learn?.itemId === w.itemId)
  assert.ok(courseSlates().length > 0)
  assert.ok(courseSlates().every((doc) => doc.options.isPrivate === true && doc.options.isUnlisted === false), 'a hidden course\'s slates go private: their address no longer opens them')
  await assert.rejects(w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'index' }), (e) => e.code === 'course_checking')
  await w.moderation.report(guest(1), { itemId: w.itemId, reason: 'copyright' }, { address: '1.1.1.1' })
  out = await w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'restore' })
  assert.equal(out.status, 'published')
  assert.ok(courseSlates().every((doc) => doc.options.isUnlisted === true && doc.options.isPrivate === false), 'restored: read by address again')
  assert.equal(out.reviewStatus, 'approved')
  assert.equal((await w.items.findOne({ _id: w.itemId })).course.reports.open, 0)
  assert.equal((await w.reports.findOne({ itemId: w.itemId })).status, 'resolved')
  // an unlisted course is never indexed
  await w.items.updateOne({ _id: w.itemId }, { $set: { 'course.visibility': 'unlisted' } })
  await assert.rejects(w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'staff_pick' }), (e) => e.code === 'unlisted')
})

test('the review queue lists public courses as auto_published and reported, newest first', async () => {
  const w = await world()
  const auto = await w.library.review.queue(ADMIN, { status: 'auto_published' })
  assert.deepEqual(auto.items.map((i) => i.id), [w.itemId])
  assert.equal(auto.items[0].course.topic, 'history')
  assert.equal(auto.items[0].moderation.openReports, 0)
  assert.equal((await w.library.review.queue(ADMIN, { status: 'reported' })).items.length, 0)
  await w.moderation.report(guest(1), { itemId: w.itemId, reason: 'spam' }, { address: '1.1.1.1' })
  assert.deepEqual((await w.library.review.queue(ADMIN, { status: 'reported' })).items.map((i) => i.id), [w.itemId])
  assert.equal((await w.library.review.queue(ADMIN, { status: 'waiting' })).items.some((i) => i.id === w.itemId), false, 'never in the submissions waiting for review')
})

test('the automatic indexing rule: every threshold must pass, all from config', async () => {
  const w = await world({ completions: 10 })
  await w.items.updateOne({ _id: w.itemId }, { $set: { 'course.stats': { ratingSum: 41, ratingCount: 10 } } })
  w.clock.now += 71 * HOUR
  assert.deepEqual((await w.moderation.runIndexRule()).indexed, [], '71 hours is too young (and sources are 71 hours old: fine)')
  w.clock.now += 2 * HOUR
  assert.deepEqual((await w.moderation.runIndexRule()).indexed, [w.itemId])
  const item = await w.items.findOne({ _id: w.itemId })
  assert.equal(item.course.indexable, true)
  assert.equal(item.course.indexedBy, 'rule')

  const base = { ...item, course: { ...item.course, indexable: false } }
  const at = FIXTURE_NOW + 80 * HOUR
  const fails = (state) => indexRule({ item: base, completions: 10, now: at, ...state }).checks.filter((c) => !c.pass).map((c) => c.id)
  assert.deepEqual(fails({}), [])
  assert.deepEqual(fails({ completions: 9 }), ['completions'])
  assert.deepEqual(fails({ item: { ...base, course: { ...base.course, stats: { ratingSum: 39, ratingCount: 10 } } } }), ['rating'])
  assert.deepEqual(fails({ item: { ...base, course: { ...base.course, stats: { ratingSum: 0, ratingCount: 0 } } } }), ['rating'])
  assert.deepEqual(fails({ item: { ...base, course: { ...base.course, reports: { open: 1 } } } }), ['reports'])
  assert.deepEqual(fails({ now: FIXTURE_NOW + 8 * 24 * HOUR }), ['sources'], 'sources checked more than 7 days ago')
  assert.deepEqual(fails({ item: { ...base, course: { ...base.course, sourcesFailed: [{ url: 'x' }] } } }), ['sources'])
  assert.deepEqual(fails({ item: { ...base, course: { ...base.course, visibility: 'unlisted' } } }), ['listed'])
  assert.deepEqual(fails({ item: { ...base, status: 'hidden' } }), ['listed'])
  // config moves every threshold
  const strict = resolveCourseModeration({ indexCompletions: 50, indexRating: 4.5 })
  assert.deepEqual(indexRule({ item: base, completions: 10, now: at }, strict).checks.filter((c) => !c.pass).map((c) => c.id), ['completions', 'rating'])
  assert.throws(() => resolveCourseModeration({ indexCompletions: -1 }), /positive number/)
  assert.throws(() => resolveCourseModeration({ bogus: 1 }), /not a setting/)
  assert.deepEqual(Object.keys(DEFAULT_COURSE_MODERATION).sort(), ['hideDays', 'hideReporters', 'indexAgeHours', 'indexCompletions', 'indexRating', 'recheckBatch', 'recheckDays', 'sourcesFreshDays'])
})

test('the scheduled source check: due courses are checked again; a source gone keeps the course out of the index', async () => {
  const seen = []
  let gone = null
  const verifier = {
    checkArtifact: async (a) => { seen.push(a.url); return a.url === gone ? { confirmed: false, reason: 'page_unavailable' } : { confirmed: true } },
    checkQuote: async () => ({ confirmed: true }), checkVideo: async () => ({ confirmed: true }),
  }
  const w = await world({ verifier })
  assert.deepEqual((await w.moderation.recheckSources()).checked, [], 'just checked at publish: not due')
  w.clock.now += 6 * 24 * HOUR + HOUR
  const first = await w.moderation.recheckSources()
  assert.deepEqual(first, { checked: [w.itemId], failed: [] })
  assert.equal(seen.length, 5, 'every source, from the list kept on the server (with its check phrase)')
  assert.equal((await w.items.findOne({ _id: w.itemId })).course.sourcesCheckedAt.getTime(), w.clock.now)
  await w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'index' })
  gone = ARTIFACTS.bbc
  w.clock.now += 7 * 24 * HOUR
  const second = await w.moderation.recheckSources()
  assert.deepEqual(second.failed, [w.itemId])
  const item = await w.items.findOne({ _id: w.itemId })
  assert.equal(item.course.indexable, false)
  assert.equal(item.reviewStatus, 'reported')
  assert.equal(item.course.sourcesFailed[0].url, ARTIFACTS.bbc)
  assert.equal(item.status, 'published', 'a failed source sends it to the queue; it stays playable')
})

test('distinct reporters join reports that share an account or an address', () => {
  assert.equal(distinctReporters([{ userId: 'a', addressHash: 'x' }, { userId: 'b', addressHash: 'x' }, { userId: 'b', addressHash: 'y' }]), 1)
  assert.equal(distinctReporters([{ userId: 'a', addressHash: 'x' }, { userId: 'b', addressHash: 'y' }, { userId: 'c' }]), 3)
  assert.equal(reportsHide([{ userId: 'a', at: new Date(FIXTURE_NOW) }, { userId: 'b', at: new Date(FIXTURE_NOW) }], { now: FIXTURE_NOW }), false)
  assert.equal(readReport({ reason: 'other', note: '  a\u0000 note  ' }).note, 'a note')
})

// owner 2026-12-05: the quality bar governs only the catalog listing; below-bar work goes to the review queue, never refused
test('a course its author asked to list under the quality bar waits in Catalog requests; a reviewer lists it or keeps it link only', async () => {
  const below = { scores: { accuracy: 4, clarity: 3, depth: 3, engagement: 3, sources: 3 }, mean: 3.2, findings: [{ sectionId: 's1', text: 'Section one ends before its check explains why mills mattered.' }] }

  const w = await world({ draftFields: { rubric: below } })
  const queued = await w.library.review.queue(ADMIN, { status: 'catalog_review' })
  assert.deepEqual(queued.items.map((i) => i.id), [w.itemId])
  assert.ok(queued.items[0].moderation.catalogRequest.notes.some((note) => /mills mattered/.test(note)), 'the reviewer reads the bar\'s notes')
  assert.equal((await w.library.review.queue(ADMIN, { status: 'auto_published' })).items.length, 0)
  await assert.rejects(w.moderation.feature(ANN, { itemId: w.itemId, action: 'list' }), (e) => e.status === 403)
  const listed = await w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'list' })
  assert.equal(listed.course.visibility, 'public')
  assert.equal(listed.course.catalog, 'listed')
  assert.equal(listed.reviewStatus, 'approved')
  await assert.rejects(w.moderation.feature(ADMIN, { itemId: w.itemId, action: 'keep_link_only' }), (e) => e.status === 409 && e.code === 'not_in_review')
  const w2 = await world({ draftFields: { rubric: below } })
  const kept = await w2.moderation.feature(ADMIN, { itemId: w2.itemId, action: 'keep_link_only', message: 'Add sources for the timeline first.' })
  assert.equal(kept.course.visibility, 'unlisted')
  assert.equal(kept.course.catalog, 'link_only')
  assert.equal(kept.status, 'published', 'still published: its author shares and plays it')
})
