// Publishing a public course (public courses u06): the course builder's one door into the library. A guest names
// themselves (no email), the agent's topic and tags can be changed, stale sources are checked again, the policy and
// the quality gate run on the final text, the publish cap is taken only once the gate passes, and the course is public
// at once but never indexable. library.submit still refuses kind course; list hides unlisted courses; export (the
// indexed site gallery) holds only indexable ones; item-meta says noindex until then.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { createPublicCoursePublisher, guestCourseHandover, reverifyScript, scriptSources, learnerText } from '../web/app/server/learn/public-publish.mjs'
import { libraryItemHead } from '../web/app/server/library/item-meta.mjs'
import { COURSE_VERSION_BYTES, readPublishChoices } from '../web/app/imports/api/common/learn/public-course-model.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'
import { ARTIFACTS, FIXTURE_NOW, STALE, courseSlateWorld, fixtureDraft } from './public-course-fixture.mjs'
import { courseSlateCap } from '../web/app/server/methods/slate-role.mjs'
import { accountVerification, authorVerified, creditReview, creditsOutlook, domainOwnsSite, sameName, siteDomain } from '../web/app/server/learn/resource-course.mjs'
import { socialIdentity } from '../web/app/imports/api/common/social-signin.mjs'

const GUEST = { kind: 'guest', userId: 'guest1' }
const ANN = { kind: 'person', userId: 'ann' }
const okVerifier = (seen = []) => ({
  checkArtifact: async (a) => { seen.push(a.url); return { status: 200, confirmed: true } },
  checkQuote: async () => ({ status: 200, confirmed: true }),
  checkVideo: async () => ({ status: 200, confirmed: true }),
})

function world({ drafts = [], verifier = null, caps = null, users = {}, clock = FIXTURE_NOW, contentClassifier = null, maxVersionBytes } = {}) {
  const slateWorld = courseSlateWorld({ now: () => clock })
  // the learn code's library hooks as server/learn/meteor.js sets them: a course taken down has its slates made private
  const courses = () => ({ preview: async () => null, start: async () => null, setReadable: (itemId, readable) => slateWorld.publisher.setReadable(itemId, readable) })
  const lib = makeLibrary({ slates: libraryCollection(), saveCore: {}, users: { ann: { name: 'Ann Baker' }, guest1: { isAnonymous: true }, ...users }, courses })
  const store = { drafts: libraryCollection(drafts), secrets: libraryCollection(), taken: [] }
  let n = 0
  const publisher = createPublicCoursePublisher({
    items: lib.items, versions: lib.versions, events: lib.events, secrets: store.secrets, drafts: store.drafts,
    newId: () => `id${++n}`, now: () => clock, appOrigin: () => 'https://app.example',
    loadUser: async (userId) => ({ _id: userId, name: users[userId]?.name ?? (userId === 'ann' ? 'Ann Baker' : ''), isAnonymous: userId.startsWith('guest'), ...(users[userId]?.classroom && { classroom: users[userId].classroom }), ...(users[userId]?.verified && { verified: users[userId].verified }) }),
    caps: caps ?? { takePublish: async ({ userId }) => { store.taken.push(userId) } },
    verifier, contentClassifier, ...(maxVersionBytes && { maxVersionBytes }), slates: slateWorld.publisher,
  })
  return { ...lib, ...store, publisher, course: slateWorld }
}

test('a guest publishes with a name and no email: public at once, never indexable, the answers kept apart', async () => {
  const w = world({ drafts: [fixtureDraft('guest1')] })
  await assert.rejects(w.publisher.publish(GUEST, { draftId: 'draft-guest1' }), (e) => e.status === 400 && e.details.field === 'authorName')
  assert.deepEqual(w.taken, [], 'a refused publish takes no publish from the day')
  const out = await w.publisher.publish(GUEST, { draftId: 'draft-guest1', authorName: 'Sam the baker' })
  assert.equal(out.status, 'published')
  assert.equal(out.reviewStatus, 'auto_published')
  assert.equal(out.version, 1)
  assert.equal(out.course.indexable, false)
  assert.equal(out.course.visibility, 'public')
  assert.equal(out.course.topic, 'history', 'the agent picked the topic')
  assert.deepEqual(out.course.tags, ['bread', 'baking'])
  assert.match(out.url, /^https:\/\/app\.example\/library\/bread-basics-/)
  const item = await w.items.findOne({ _id: out.itemId })
  assert.equal(item.kind, 'course')
  assert.equal(item.origin, 'user')
  assert.equal(item.authorName, 'Sam the baker')
  assert.equal(item.authorId, 'guest1')
  const version = await w.versions.findOne({ itemId: out.itemId, n: 1 })
  assert.ok(version.sizeBytes <= COURSE_VERSION_BYTES)
  assert.equal(JSON.stringify(version.content).includes('check phrase'), false, 'no check phrase in the version')
  const c1 = version.content.script.steps.find((s) => s.id === 'c1')
  assert.equal(c1.question.answer, undefined, 'no answer in the version')
  const kept = await w.secrets.findOne({ _id: `${out.itemId}:1` })
  assert.equal(kept.script.c1.answer, 0)
  assert.ok(kept.sources.some((s) => s.url === ARTIFACTS.nasa && s.check), 'the sources to check again later stay on the server')
  assert.deepEqual(w.taken, ['guest1'])
  // anyone can find it in the library and read it; the site export (indexed) does not hold it
  const listed = await w.library.list({ kind: 'visitor' }, { kind: 'course' })
  assert.ok(listed.items.some((i) => i.id === out.itemId))
  const exported = await w.library.export({ kind: 'visitor' }, { kind: 'course' })
  assert.equal(exported.items.some((i) => i.id === out.itemId), false)
  const read = await w.library.get({ kind: 'visitor' }, { itemId: out.slug })
  assert.equal(read.item.course.indexable, false)
  assert.match(libraryItemHead(item, { appOrigin: 'https://app.example', siteOrigin: 'https://site.example' }), /noindex/)
  assert.match(libraryItemHead(item, { appOrigin: 'https://app.example', siteOrigin: 'https://site.example' }), /canonical" href="https:\/\/app\.example\/library\//)
  const indexed = { ...item, course: { ...item.course, indexable: true } }
  assert.doesNotMatch(libraryItemHead(indexed, { appOrigin: 'https://app.example', siteOrigin: 'https://site.example' }), /noindex/)
})

test('the published course IS compileCourse() slates: real slate docs the author owns, the tour, answers in the key store only', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  const version = await w.versions.findOne({ itemId: out.itemId, n: 1 })
  // the version names its slates, root and tour (course-pack.mjs compiledRecord): what the learn-mode player mounts
  const { compiled } = version
  assert.ok(compiled, 'the version records its compiled slates')
  assert.equal(compiled.split, 'none', 'a small course is one slate')
  // course polish: the opening is a cover and a map stop (~map) follows it; each section check is a check group (a
  // one-answer question beside round 2's graded ones), a stop for each of its three boards
  assert.equal(compiled.stops, 20)
  const docs = w.course.slates.docs.filter((doc) => doc.options?.learn?.itemId === out.itemId)
  assert.equal(docs.length, Object.keys(compiled.slates).length)
  const root = docs.find((doc) => doc._id === compiled.rootSlateId)
  assert.ok(root, 'the root slate is a real slate document')
  assert.deepEqual([root.options.learn.version, root.options.learn.compiled], [1, true])
  assert.equal(root.userId, 'ann', 'the author owns the course slates')
  assert.equal(root.options.isUnlisted, true, 'read by anyone holding the address, listed nowhere')
  // only the author edits them; a learner reads
  assert.equal(courseSlateCap(root, { _id: 'ann' }, 'EDIT'), 'EDIT')
  assert.equal(courseSlateCap(root, { _id: 'guest1' }, 'EDIT'), 'READ', 'anyone else is capped at read, whatever they hold')
  assert.ok(w.course.access.docs.some((row) => row.slateId === root._id && row.slateAccessPermissionId === 'READ' && row.type === 'unlisted'), 'one general read link')
  // every interactive step became a native smart component board with a tour gate; no answer on any slate
  assert.ok(JSON.stringify(root).includes('p1__board'), 'the poll is a board on the slate')
  const tour = w.course.presentations.docs.find((row) => row._id === compiled.presentationId)
  assert.ok(tour, 'the tour is the root slate\'s presentation')
  assert.deepEqual(tour.deck.steps.filter((step) => step.gate).map((step) => step.gate.component).sort(), ['c1__board', 'c2__board', 'cf1__board', 'k1-q3__board', 'k2-q3__board', 'p1__board', 'pr1__board'], 'a check group gates on its last board')
  assert.equal(JSON.stringify(docs).includes('Mills came next.'), false, 'the reveal is released after answering, never on the slate')
  const kept = await w.secrets.findOne({ _id: `${out.itemId}:1` })
  assert.match(JSON.stringify(kept.releases), /Mills came next\./, 'the reveal stays with the version\'s secrets')
  assert.ok(w.course.keysCol.docs.length > 0, 'the answers are in the key store')
  assert.match(JSON.stringify(w.course.keysCol.docs), /"k-q1":\{"lane":"c2"\}/, 'the second check\'s key is kept')
  assert.equal(/"k-q\d+":\{"lane"/.test(JSON.stringify(docs)), false, 'no answer key on any slate')
})

test('a course made from a class slate: the course and every slate of it say so, also when it is published again; another one does not', async () => {
  for (const want of [true, 'unsure', undefined]) {
    const w = world({ drafts: [{ ...fixtureDraft('ann'), ...(want && { fromClassSlate: want }) }] })
    const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
    assert.doesNotMatch(JSON.stringify(out), /fromClassSlate|classCopy/)
    assert.equal((await w.items.findOne({ _id: out.itemId })).fromClassSlate, want ?? false)
    const rows = await w.course.slates.find({}).toArray()
    assert.ok(rows.length); assert.deepEqual([...new Set(rows.map((row) => row.classCopy))], [want])
    await w.publisher.publish(ANN, { draftId: 'draft-ann' }); assert.equal((await w.items.findOne({ _id: out.itemId })).fromClassSlate, want ?? false)
  }
})

test('publishing again: an unchanged course keeps its slates; a changed one gets new slates and old enrollments keep theirs', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  const first = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  const count = () => w.course.slates.docs.filter((doc) => doc.options?.learn?.itemId === first.itemId).length
  const one = count()
  await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(count(), one, 'nothing changed: no new slates')
  await w.drafts.updateOne({ _id: 'draft-ann' }, { $set: { 'entry.script.steps.0.headline': 'Bread in eleven minutes' } })
  const second = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(second.version, 2)
  assert.equal(count(), one * 2, 'version 2 has slates of its own')
  const v1 = await w.versions.findOne({ itemId: first.itemId, n: 1 })
  const v2 = await w.versions.findOne({ itemId: first.itemId, n: 2 })
  assert.notEqual(v1.compiled.rootSlateId, v2.compiled.rootSlateId)
  assert.ok(w.course.slates.docs.some((doc) => doc._id === v1.compiled.rootSlateId), 'version 1\'s slates stay for the enrollments pinned to it')
})

test('a course hidden while it is checked stays private when its author publishes again', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  const first = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  await w.items.updateOne({ _id: first.itemId }, { $set: { status: 'hidden' } })
  await w.drafts.updateOne({ _id: 'draft-ann' }, { $set: { 'entry.script.steps.0.headline': 'Bread in eleven minutes' } })
  const again = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(again.status, 'hidden')
  const docs = w.course.slates.docs.filter((doc) => doc.options?.learn?.itemId === first.itemId)
  assert.ok(docs.length > 0 && docs.every((doc) => doc.options.isPrivate === true))
})

test('a course hidden while it is checked: the new version\'s slates are made private, never readable for a moment', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  const first = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  await w.items.updateOne({ _id: first.itemId }, { $set: { status: 'hidden' } })
  await w.drafts.updateOne({ _id: 'draft-ann' }, { $set: { 'entry.script.steps.0.headline': 'Bread in eleven minutes' } })
  const asked = []
  const publish = w.course.publisher.publish
  w.course.publisher.publish = (input) => { asked.push(input.readable); return publish(input) }
  const before = new Set(w.course.slates.docs.map((doc) => doc._id))
  const again = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(again.version, 2)
  assert.deepEqual(asked, [false], 'version 2\'s slates are written private, not opened and then closed')
  const made = w.course.slates.docs.filter((doc) => !before.has(doc._id))
  assert.ok(made.length > 0 && made.every((doc) => doc.options.isPrivate === true && doc.options.isUnlisted === false))
})

test('a course taken down (its author withdraws it, or an administrator unpublishes it): its slates go private', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  const docs = () => w.course.slates.docs.filter((doc) => doc.options?.learn?.itemId === out.itemId)
  assert.ok(docs().length > 0 && docs().every((doc) => doc.options.isUnlisted === true))
  await w.library.withdraw(ANN, { itemId: out.itemId })
  assert.equal((await w.items.findOne({ _id: out.itemId })).status, 'unpublished')
  assert.ok(docs().every((doc) => doc.options.isPrivate === true && doc.options.isUnlisted === false), 'withdrawn: the addresses stop opening them')

  const w2 = world({ drafts: [fixtureDraft('ann')] })
  const out2 = await w2.publisher.publish(ANN, { draftId: 'draft-ann' })
  await w2.library.review.unpublish({ kind: 'person', userId: 'admin' }, { itemId: out2.itemId, message: 'Copyright claim upheld.' })
  assert.equal((await w2.items.findOne({ _id: out2.itemId })).status, 'unpublished')
  const docs2 = w2.course.slates.docs.filter((doc) => doc.options?.learn?.itemId === out2.itemId)
  assert.ok(docs2.length > 0 && docs2.every((doc) => doc.options.isPrivate === true), 'unpublished by an administrator: private too')
})

test('a guest who signs in to another account keeps the courses they published as the guest', async () => {
  const w = world({ drafts: [fixtureDraft('guest1')] })
  const out = await w.publisher.publish(GUEST, { draftId: 'draft-guest1', authorName: 'Sam the baker' })
  const move = guestCourseHandover({ drafts: w.drafts, items: w.items })
  assert.equal(await move('guest1', 'guest1'), 0)
  assert.equal(await move('guest1', 'ann'), 2, 'the draft and the course')
  const item = await w.items.findOne({ _id: out.itemId })
  assert.equal(item.authorId, 'ann')
  assert.equal(item.authorName, 'Sam the baker', 'the name they chose stays')
  // the member now publishes again from the same draft and chooses who finds it; the old guest can do neither
  await w.drafts.updateOne({ _id: 'draft-guest1' }, { $set: { 'entry.script.steps.0.headline': 'Bread in eleven minutes' } })
  const again = await w.publisher.publish(ANN, { draftId: 'draft-guest1', authorName: 'Sam the baker' })
  assert.deepEqual([again.itemId, again.version], [out.itemId, 2])
  assert.equal((await w.publisher.setVisibility(ANN, { itemId: out.itemId, visibility: 'unlisted' })).course.visibility, 'unlisted')
  await assert.rejects(w.publisher.publish(GUEST, { draftId: 'draft-guest1', authorName: 'Sam' }), (e) => e.status === 404)
  await assert.rejects(w.publisher.setVisibility(GUEST, { itemId: out.itemId, visibility: 'public' }), (e) => e.status === 403)
  // users.handOverGuest runs it after the guest's slates (the course slates among them) come over
  const handover = readFileSync(new URL('../web/app/server/methods/guest-handover.js', import.meta.url), 'utf8')
  assert.match(handover, /\{ name: 'courses', move: handOverGuestCourses \}/)
  assert.ok(handover.indexOf("name: 'slates'") < handover.indexOf("name: 'courses'"))
})

test('a step with no native board is refused before a publish is taken, and nothing is made', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  // a step kind with no native smart component (the old component step): compileCourse() is the only renderer, nothing falls back
  await w.drafts.updateOne({ _id: 'draft-ann' }, { $set: { 'entry.script.steps.2.kind': 'component' } })
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => e.status === 422)
  assert.deepEqual(w.taken, [])
  assert.equal(w.course.slates.docs.length, 0)
})

test('a signed-in author defaults to their account name and may change the topic and tags', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann', topic: 'science', tags: ['Sour Dough', 'science', 'x', 'y', 'z', 'w', 'v'] })
  const item = await w.items.findOne({ _id: out.itemId })
  assert.equal(item.authorName, 'Ann Baker')
  assert.equal(out.course.topic, 'science')
  assert.deepEqual(out.course.tags, ['sour-dough', 'x', 'y', 'z', 'w'], 'slugged, the topic left out, at most 5')
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-ann', topic: 'cooking' }), (e) => e.status === 400 && e.details.field === 'topic')
})

test('the author name cannot claim Slatebox, "official" or a brand', async () => {
  const w = world({ drafts: [fixtureDraft('guest1')] })
  for (const name of ['Slatebox Team', 'The official bakers', 'Google Learning', 'S1atebox']) {
    await assert.rejects(w.publisher.publish(GUEST, { draftId: 'draft-guest1', authorName: name }), (e) => e.code === 'author_name', name)
  }
})

test('only the draft\'s own author publishes it', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  await assert.rejects(w.publisher.publish(GUEST, { draftId: 'draft-ann', authorName: 'Sam' }), (e) => e.status === 404)
  await assert.rejects(w.publisher.publish({ kind: 'visitor' }, { draftId: 'draft-ann' }), (e) => e.status === 401)
  await assert.rejects(w.publisher.publish(ANN, { draftId: '../x' }), (e) => e.status === 400)
})

test('sources checked more than 24 hours ago are checked again; one not confirmed refuses the publish', async () => {
  const seen = []
  const w = world({ drafts: [fixtureDraft('ann', { verifiedAt: STALE })], verifier: okVerifier(seen) })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(out.status, 'published')
  assert.equal(seen.length, 5, 'every stale artifact was fetched again')
  const draft = await w.drafts.findOne({ _id: 'draft-ann' })
  assert.ok(scriptSources(draft.entry.script).every((s) => s.value.verifiedAt === new Date(FIXTURE_NOW).toISOString()), 'the new stamps are kept on the draft')

  const failing = world({
    drafts: [fixtureDraft('ann', { verifiedAt: STALE })],
    verifier: { ...okVerifier(), checkArtifact: async (a) => (a.url === ARTIFACTS.bbc ? { status: 404, confirmed: false, reason: 'page_unavailable' } : { status: 200, confirmed: true }) },
  })
  await assert.rejects(failing.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => e.status === 422 && e.code === 'sources_unconfirmed' && e.details.failed[0].url === ARTIFACTS.bbc && /bbc/.test(e.message))
  assert.deepEqual(failing.taken, [])
  // no verifier (no network): a stale source is never published as if checked
  const offline = world({ drafts: [fixtureDraft('ann', { verifiedAt: STALE })] })
  await assert.rejects(offline.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => e.code === 'sources_unconfirmed')
})

test('reverifyScript re-checks only stale sources (all of them with hours 0) and a failed page is confirmed nowhere', async () => {
  const draft = fixtureDraft('ann')
  const seen = []
  const fresh = await reverifyScript(draft.entry.script, { verifier: okVerifier(seen), now: FIXTURE_NOW })
  assert.equal(seen.length, 0)
  assert.equal(fresh.confirmed.length, 5)
  const all = await reverifyScript(draft.entry.script, { verifier: { ...okVerifier(), checkArtifact: async (a) => ({ confirmed: a.url !== ARTIFACTS.wiki, reason: 'check_missing' }) }, now: FIXTURE_NOW, hours: 0 })
  assert.deepEqual(all.failed.map((f) => f.url), [ARTIFACTS.wiki])
  assert.equal(all.confirmed.includes(ARTIFACTS.wiki), false)
})

test('the policy reads the final text: blocked content and a badge that claims authority are refused', async () => {
  const blocked = fixtureDraft('ann')
  blocked.entry.script.steps[0].body = 'Step by step: how to make a pipe bomb at home.'
  const w = world({ drafts: [blocked] })
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => e.status === 422 && e.code === 'course_blocked')
  const badge = fixtureDraft('ann')
  badge.entry.course.badge.name = 'Official Bread basics'
  const w2 = world({ drafts: [badge] })
  await assert.rejects(w2.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => e.code === 'badge_policy')
  // the injected classifier may block what the patterns let through, never loosen them
  const w3 = world({ drafts: [fixtureDraft('ann')], contentClassifier: async () => ({ verdict: 'blocked', category: 'hate_harassment' }) })
  await assert.rejects(w3.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => e.code === 'course_blocked' && e.details.category === 'hate_harassment')
  assert.match(learnerText(fixtureDraft('ann').entry), /Bread in ten minutes/)
  assert.doesNotMatch(learnerText(fixtureDraft('ann').entry), /check phrase|arxiv\.org/)
})

// Changed 2026-12-05 with the owner's rule "we should make their work better in conversation, but not just refuse to
// build it": this test asserted that a course under the quality review's bar is refused. The bar now governs only the
// public catalog listing (course-quality.mjs LISTING_ITEMS); the refusal below stays for what keeps a course from being
// a course at all (an uncited question). The below-bar path is covered by the tests that follow.
test('the quality gate refuses a course that is not a course yet (an uncited question), every failing item listed, and takes no publish', async () => {
  const uncited = fixtureDraft('ann')
  delete uncited.entry.script.steps.find((s) => s.id === 'c2').cites
  const w2 = world({ drafts: [uncited] })
  await assert.rejects(w2.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => e.code === 'quality_failed' && e.details.items.some((i) => i.id === 'cites'))
  assert.deepEqual(w2.taken, [])
})

const BELOW_BAR = { scores: { accuracy: 4, clarity: 4, depth: 3, engagement: 4, sources: 2 }, mean: 3.4, findings: [{ sectionId: 's1', text: 'The timeline has no source for the 1961 date.' }] }

test('a course under the quality bar still publishes: link only, playable and shareable with the team, never refused', async () => {
  const w = world({ drafts: [fixtureDraft('ann', { fields: { rubric: BELOW_BAR } })] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann', visibility: 'unlisted' })
  assert.equal(out.status, 'published')
  assert.equal(out.course.visibility, 'unlisted')
  assert.equal(out.course.catalog, 'link_only')
  assert.equal(out.listing.state, 'link_only')
  assert.match(out.listing.words, /Anyone with the link can play it, and your team can earn its badge/)
  assert.deepEqual(w.taken, ['ann'], 'it is a real publish')
  const item = await w.items.findOne({ _id: out.itemId })
  assert.equal(item.course.gate.meetsBar, false)
  assert.ok(item.course.gate.below.some((note) => /Quality review/.test(note)), 'the bar\'s notes stay with the course')
  // playable by anyone holding the link: real slates, read by address, out of the catalog
  const version = await w.versions.findOne({ itemId: out.itemId, n: 1 })
  const root = w.course.slates.docs.find((doc) => doc._id === version.compiled.rootSlateId)
  assert.ok(root, 'its slates are real slate documents')
  assert.equal(root.options.isUnlisted, true)
  assert.equal(courseSlateCap(root, { _id: 'guest1' }, 'EDIT'), 'READ', 'a teammate with the link plays it')
  const listed = await w.library.list({ kind: 'visitor' }, { kind: 'course' })
  assert.equal(listed.items.some((i) => i.id === out.itemId), false, 'not in the catalog')
  const read = await w.library.get({ kind: 'visitor' }, { itemId: out.slug })
  assert.equal(read.item.id ?? read.item._id ?? out.itemId, out.itemId, 'its page opens for anyone with the link')
})

test('asked for the catalog under the bar: it publishes link only and waits in the review queue with the bar\'s notes (in review, not refused)', async () => {
  const w = world({ drafts: [fixtureDraft('ann', { fields: { rubric: BELOW_BAR } })] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(out.status, 'published')
  assert.equal(out.reviewStatus, 'catalog_review')
  assert.equal(out.course.visibility, 'unlisted', 'link only until a reviewer lists it')
  assert.equal(out.listing.state, 'in_review')
  assert.match(out.listing.words, /in review for the public catalog/)
  const item = await w.items.findOne({ _id: out.itemId })
  assert.equal(item.course.catalog.state, 'in_review')
  assert.ok(item.course.catalog.notes.some((note) => /sources/.test(note)), 'the lowest score, named for the reviewer')
  assert.ok(item.course.catalog.notes.some((note) => /1961/.test(note)), 'and the review\'s own findings')
  assert.deepEqual(item.course.catalog.rubric.scores, BELOW_BAR.scores)
  assert.ok(await w.events.findOne({ itemId: out.itemId, type: 'catalog_requested' }))
  const listed = await w.library.list({ kind: 'visitor' }, { kind: 'course' })
  assert.equal(listed.items.some((i) => i.id === out.itemId), false, 'not listed while it waits')
  // a course at the bar lists at once, as before
  const w2 = world({ drafts: [fixtureDraft('ann')] })
  const good = await w2.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(good.course.visibility, 'public')
  assert.equal(good.listing.state, 'listed')
  assert.equal(good.reviewStatus, 'auto_published')
})

test('a link-only course under the bar asks for the catalog later: setVisibility public sends it to review, not into the catalog', async () => {
  const w = world({ drafts: [fixtureDraft('ann', { fields: { rubric: BELOW_BAR } })] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann', visibility: 'unlisted' })
  const asked = await w.publisher.setVisibility(ANN, { itemId: out.itemId, visibility: 'public' })
  assert.equal(asked.course.visibility, 'unlisted')
  assert.equal(asked.listing.state, 'in_review')
  const item = await w.items.findOne({ _id: out.itemId })
  assert.equal(item.reviewStatus, 'catalog_review')
  // and back to link only withdraws the request
  const back = await w.publisher.setVisibility(ANN, { itemId: out.itemId, visibility: 'unlisted' })
  assert.equal(back.listing.state, 'link_only')
})

test('a quality review that could not see the latest changes: it publishes link only and waits for review, never listed on old scores', async () => {
  const stale = fixtureDraft('ann')
  stale.rubric = { ...stale.rubric, stale: true }
  const w = world({ drafts: [stale] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(out.status, 'published', 'never refused')
  assert.equal(out.course.visibility, 'unlisted')
  assert.equal(out.listing.state, 'in_review')
  const item = await w.items.findOne({ _id: out.itemId })
  assert.equal(item.course.gate.meetsBar, false)
  assert.ok(item.course.catalog.notes.some((note) => /latest changes/.test(note)), 'the reviewer is told why')
})

test('a course a reviewer listed stays listed when its author publishes it again unchanged', async () => {
  const w = world({ drafts: [fixtureDraft('ann', { fields: { rubric: BELOW_BAR } })] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(out.listing.state, 'in_review')
  // the reviewer lists it (course-moderation.mjs feature 'list')
  await w.items.updateOne({ _id: out.itemId }, { $set: { 'course.visibility': 'public', 'course.catalog.state': 'listed', 'course.catalog.decidedBy': 'admin1', reviewStatus: 'approved' } })
  const again = await w.publisher.publish(ANN, { draftId: 'draft-ann', visibility: 'public' })
  assert.equal(again.changed, false)
  assert.equal(again.course.visibility, 'public')
  assert.equal(again.listing.state, 'listed')
  assert.equal((await w.items.findOne({ _id: out.itemId })).reviewStatus, 'approved')
})

test('check says a course under the bar is ready to publish and share, and that the catalog would review it', async () => {
  const w = world({ drafts: [fixtureDraft('ann', { fields: { rubric: BELOW_BAR } })] })
  const checked = await w.publisher.check(ANN, { draftId: 'draft-ann' })
  assert.equal(checked.ready, true)
  assert.equal(checked.meetsBar, false)
  assert.ok(checked.listing.below.some((label) => /Quality review/.test(label)))
  const w2 = world({ drafts: [fixtureDraft('ann')] })
  const good = await w2.publisher.check(ANN, { draftId: 'draft-ann' })
  assert.deepEqual([good.ready, good.meetsBar, good.listing], [true, true, undefined])
})

test('the author\'s own near copy is refused ("update your existing course instead")', async () => {
  const w = world({ drafts: [fixtureDraft('ann'), fixtureDraft('ann', { _id: 'draft-ann-2' })] })
  await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-ann-2' }), (e) => e.code === 'quality_failed' && e.details.items.some((i) => i.id === 'duplicate_own' && !i.pass))
})

test('the day\'s publish cap refuses after the gate passed (its own words)', async () => {
  const refuse = Object.assign(new Error('You have published all the courses you can today.'), { status: 429, code: 'course_publishes' })
  const w = world({ drafts: [fixtureDraft('ann')], caps: { takePublish: async () => { throw refuse } } })
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => e.code === 'course_publishes')
  assert.equal(await w.items.countDocuments({ kind: 'course', origin: 'user' }), 0)
})

test('a version over 240 KB is refused, before a publish is taken', async () => {
  assert.equal(COURSE_VERSION_BYTES, 240 * 1024)
  const w = world({ drafts: [fixtureDraft('ann')], maxVersionBytes: 8 * 1024 })
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => e.status === 413 && e.code === 'course_too_large' && /8 KB or less/.test(e.message))
  assert.equal(await w.items.countDocuments({ kind: 'course', origin: 'user' }), 0)
  assert.deepEqual(w.taken, [])
})

test('publishing again adds a version only when the content changed, and a changed course is not indexable again', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  const first = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  await w.items.updateOne({ _id: first.itemId }, { $set: { 'course.indexable': true, 'course.indexedBy': 'admin', reviewStatus: 'approved' } })
  const same = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(same.version, 1)
  assert.equal(same.changed, false)
  assert.equal(same.itemId, first.itemId)
  assert.equal((await w.items.findOne({ _id: first.itemId })).course.indexable, true, 'nothing changed: still indexed')
  await w.drafts.updateOne({ _id: 'draft-ann' }, { $set: { 'entry.course.summary': 'A new summary line about bread.' } })
  const changed = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(changed.version, 2)
  const item = await w.items.findOne({ _id: first.itemId })
  assert.equal(item.course.indexable, false)
  assert.equal(item.reviewStatus, 'auto_published')
  assert.equal(item.publishedVersion, 2)
})

test('unlisted: link only, out of the catalog and never indexable; only the author toggles it', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann', visibility: 'unlisted' })
  assert.equal(out.course.visibility, 'unlisted')
  assert.equal((await w.library.list({ kind: 'visitor' }, { kind: 'course' })).items.some((i) => i.id === out.itemId), false)
  assert.equal((await w.library.get({ kind: 'visitor' }, { itemId: out.slug })).item.id, out.itemId, 'the link still opens it')
  await assert.rejects(w.publisher.setVisibility(GUEST, { itemId: out.itemId, visibility: 'public' }), (e) => e.status === 403)
  await assert.rejects(w.publisher.setVisibility(ANN, { itemId: out.itemId, visibility: 'secret' }), (e) => e.status === 400)
  const listed = await w.publisher.setVisibility(ANN, { itemId: out.itemId, visibility: 'public' })
  assert.equal(listed.course.visibility, 'public')
  assert.ok((await w.library.list({ kind: 'visitor' }, { kind: 'course' })).items.some((i) => i.id === out.itemId))
  await w.items.updateOne({ _id: out.itemId }, { $set: { 'course.indexable': true, 'course.staffPick': true } })
  const hidden = await w.publisher.setVisibility(ANN, { itemId: out.itemId, visibility: 'unlisted' })
  assert.equal(hidden.course.indexable, false)
  assert.equal(hidden.course.staffPick, false)
})

test('library.submit still refuses kind course: the course builder is the one door', async () => {
  const w = world()
  await assert.rejects(w.library.submit(ANN, { kind: 'course', shareId: 'x' }), (e) => e.status === 400 && /course builder/.test(e.message))
})

test('readPublishChoices: plain names, a known topic, visibility public or unlisted', () => {
  assert.equal(readPublishChoices({ authorName: '  Sam​  Baker ' }, { guest: true, suggested: { topic: 'history' } }).authorName, 'Sam Baker')
  assert.equal(readPublishChoices({}, { guest: true, suggested: { topic: 'history' } }).field, 'authorName')
  assert.equal(readPublishChoices({}, { guest: false, accountName: 'Ann', suggested: { topic: 'history' } }).authorName, 'Ann')
  assert.equal(readPublishChoices({ authorName: 'x'.repeat(61) }, { suggested: { topic: 'history' } }).field, 'authorName')
  assert.equal(readPublishChoices({ authorName: 'Sam', visibility: 'private' }, { suggested: { topic: 'history' } }).field, 'visibility')
})

// Slatebox Classes (parity w1b): a student account publishes nothing public, a course included. The one sharing rule
// (server/sharing/sharing-refusal.mjs) is asked before anything is checked again, an agent is asked or a publish is taken.
const STUDENT_CLASSROOM = { student: true, ageBand: '13-17', source: 'roster' }

test('a student account cannot publish a public course: classroom_blocked, nothing made, no agent asked, no publish taken', async () => {
  const w = world({ drafts: [fixtureDraft('sam')], users: { sam: { name: 'Sam Student', classroom: STUDENT_CLASSROOM } } })
  const SAM = { kind: 'person', userId: 'sam' }
  for (const visibility of ['public', 'unlisted']) {
    await assert.rejects(
      w.publisher.publish(SAM, { draftId: 'draft-sam', visibility }),
      (e) => e.status === 403 && e.code === 'classroom_blocked' && /cannot publish/.test(e.message),
    )
  }
  assert.deepEqual(w.taken, [])
  assert.equal(await w.items.countDocuments({ kind: 'course' }), 0)
  assert.equal(w.course.slates.docs.length, 0, 'no course slate made')
})

test('a student account cannot list a course it authored as public; unlisting stays open', async () => {
  const users = { sam: { name: 'Sam Student' } }
  const w = world({ drafts: [fixtureDraft('sam')], users })
  const SAM = { kind: 'person', userId: 'sam' }
  // published before the account became a student account (a roster can claim an existing account)
  const out = await w.publisher.publish(SAM, { draftId: 'draft-sam', visibility: 'unlisted' })
  users.sam.classroom = STUDENT_CLASSROOM
  await assert.rejects(w.publisher.setVisibility(SAM, { itemId: out.itemId, visibility: 'public' }), (e) => e.code === 'classroom_blocked')
  assert.equal((await w.items.findOne({ _id: out.itemId })).course.visibility, 'unlisted')
  assert.equal((await w.publisher.setVisibility(SAM, { itemId: out.itemId, visibility: 'unlisted' })).course.visibility, 'unlisted')
})

test('a sensitive kind only the final words suggest keeps the course out of the catalog, never from its author\'s team', async () => {
  // the builder did not mark it financial (its own policy), but the words at publish read as financial: no disclaimer
  const money = fixtureDraft('ann')
  money.entry.script.steps[0].body = 'Investors valued the bakery at 33 billion dollars; buy shares in the stock and the investment returns follow.'
  const w = world({ drafts: [money] })
  const checked = await w.publisher.check(ANN, { draftId: 'draft-ann' })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(out.status, 'published')
  assert.equal(checked.ready, true)
  assert.equal(checked.meetsBar, false)
  assert.equal(out.listing.state, 'in_review', 'a reviewer looks before it lists')
  assert.equal(out.course.visibility, 'unlisted')
  // marked sensitive by the builder's own policy, the disclaimer is still required to publish at all
  const marked = fixtureDraft('ann', { _id: 'draft-ann-2', fields: { policy: { sensitive: ['financial'] } } })
  const w2 = world({ drafts: [marked] })
  await assert.rejects(w2.publisher.publish(ANN, { draftId: 'draft-ann-2' }), (e) => e.code === 'quality_failed' && e.details.items.some((i) => i.id === 'disclaimer' && !i.pass))
})

test('a course the engine refuses to draw is refused in plain words, never the engine\'s (TEST 2026-12-06 "Operation 32 width")', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  w.course.publisher.publish = async () => { throw new Error('Operation 32 width must be a number from 20 to 5000.') }
  const was = console.log
  const logged = []
  console.log = (line) => logged.push(String(line))
  try {
    await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => {
      assert.equal(e.status, 422)
      assert.equal(e.code, 'course_not_drawable')
      assert.doesNotMatch(e.message, /Operation|width|5000/)
      assert.match(e.message, /could not draw this course as slates, so nothing was published/)
      return true
    })
  } finally { console.log = was }
  assert.ok(logged.some((l) => l.includes('[course-draw] publish refused: Operation 32 width')), 'the engine words stay in the server log')
  assert.equal(await w.items.countDocuments({ kind: 'course', origin: 'user' }), 0, 'nothing listed')
  // a refusal that already speaks to the person passes through as it was
  w.course.publisher.publish = async () => { const e = new Error('Too many'); e.status = 429; e.code = 'busy'; throw e }
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-ann' }), (e) => e.code === 'busy')
})

// ---- post-to-course review rules (owner 2026-12-05): who the course credits is checked before the catalog lists it ----
// A course from resources whose post is by someone else, names no author, or whose pasted text is credited to a name
// that is not the publisher's is published and shared as always; only its catalog listing waits for a reviewer.
const ADMIN = { kind: 'person', userId: 'admin' }
const POST = { resourceId: 'res-post', kind: 'url', title: 'How bread rose', author: 'Jane Doe', site: 'janedoe.example', url: 'https://janedoe.example/bread', words: 2400, role: 'spine' }
const PASTED = { resourceId: 'res-text', kind: 'text', title: 'My bread notes', author: '', site: '', url: 'https://app.example/courses/sources/res-text', words: 900, role: 'spine' }
const fromResources = (resources, attestation = {}) => fixtureDraft('ann', { fields: { mode: 'resources', resources, attestation: { version: 1, own: false, by: 'person', credit: '', ...attestation } } })

test('a post by someone else than the publisher: published and shared, but the catalog waits for the review queue', async () => {
  const w = world({ drafts: [fromResources([POST])] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(out.status, 'published', 'never refused: the course is built and usable')
  assert.equal(out.reviewStatus, 'catalog_review')
  assert.equal(out.course.visibility, 'unlisted', 'link only until a reviewer lists it')
  assert.equal(out.listing.state, 'in_review')
  assert.deepEqual(w.taken, ['ann'], 'a real publish')
  const item = await w.items.findOne({ _id: out.itemId })
  assert.equal(item.course.gate.meetsBar, false)
  assert.ok(item.course.catalog.notes.some((note) => /Jane Doe/.test(note) && /Ann Baker/.test(note) && /janedoe\.example\/bread/.test(note)), 'the reviewer reads whose post it is and who publishes it')
  const queued = await w.library.review.queue(ADMIN, { status: 'catalog_review' })
  assert.ok(queued.items.some((i) => i.id === out.itemId), 'it is in the owner+agent review queue')
  const listed = await w.library.list({ kind: 'visitor' }, { kind: 'course' })
  assert.equal(listed.items.some((i) => i.id === out.itemId), false, 'not in the public catalog while it waits')
  const version = await w.versions.findOne({ itemId: out.itemId, n: 1 })
  const root = w.course.slates.docs.find((doc) => doc._id === version.compiled.rootSlateId)
  assert.equal(courseSlateCap(root, { _id: 'guest1' }, 'EDIT'), 'READ', 'anyone with the link plays it')
})

test('a post whose author is the publisher lists at once; one that names no author waits for review', async () => {
  // the account is verified as Ann Baker by its sign-in provider's name (the publisher name alone is not enough)
  const mine = world({ drafts: [fromResources([{ ...POST, author: 'By ann  BAKER' }])], users: { ann: { name: 'Ann Baker', verified: { names: ['Ann Baker'], domains: [] } } } })
  const own = await mine.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(own.listing.state, 'listed', 'the same name, written another way')
  assert.equal(own.reviewStatus, 'auto_published')
  const nobody = world({ drafts: [fromResources([{ ...POST, author: '' }])] })
  const out = await nobody.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(out.listing.state, 'in_review')
  const item = await nobody.items.findOne({ _id: out.itemId })
  assert.ok(item.course.catalog.notes.some((note) => /names no author/.test(note) && /janedoe\.example/.test(note)))
  // a guest publishing under the post author's name is verified as no one: the catalog waits for review (2026-12-06)
  const guest = world({ drafts: [{ ...fromResources([POST]), _id: 'draft-guest1', userId: 'guest1' }] })
  const asJane = await guest.publisher.publish(GUEST, { draftId: 'draft-guest1', authorName: 'Jane Doe' })
  assert.equal(asJane.status, 'published', 'still published and playable by link')
  assert.equal(asJane.listing.state, 'in_review')
  assert.equal(asJane.reviewStatus, 'catalog_review')
  const held = await guest.items.findOne({ _id: asJane.itemId })
  assert.ok(held.course.catalog.notes.some((note) => /not verified as Jane Doe/.test(note)), 'the reviewer reads why')
})

test('the post author\'s name counts only for an account verified as that author: a verified name or an email address at the post\'s site', async () => {
  const as = async (verified, authorName = 'Jane Doe') => {
    const w = world({ drafts: [fromResources([POST])], users: { ann: { name: 'Ann Baker', ...(verified && { verified }) } } })
    return (await w.publisher.publish(ANN, { draftId: 'draft-ann', authorName })).listing.state
  }
  assert.equal(await as(null), 'in_review', 'a signed-in account verified as nothing')
  assert.equal(await as({ names: ['Ann Baker'], domains: ['gmail.com'] }), 'in_review', 'verified, but as someone else')
  assert.equal(await as({ names: ['Jane Doe'], domains: [] }), 'listed', 'a sign-in name that is the byline')
  assert.equal(await as({ names: [], domains: ['janedoe.example'] }), 'listed', 'a verified address at the post\'s site')
  assert.equal(await as({ names: [], domains: ['example'] }), 'in_review', 'a bare suffix is no domain')
  assert.equal(await as({ names: ['Jane Doe'], domains: [] }, 'Ann Baker'), 'in_review', 'verified as the author, published under another name')
  const check = world({ drafts: [fromResources([POST])] })
  const checked = await check.publisher.check(ANN, { draftId: 'draft-ann', authorName: 'Jane Doe' })
  assert.deepEqual([checked.ready, checked.meetsBar], [true, false], 'check says so before publishing too')
})

test('a credit name given for pasted text gets the same review: another name waits, the publisher\'s own lists', async () => {
  const other = world({ drafts: [fromResources([PASTED], { credit: 'Jane Doe' })] })
  const out = await other.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(out.status, 'published')
  assert.equal(out.listing.state, 'in_review')
  const item = await other.items.findOne({ _id: out.itemId })
  assert.ok(item.course.catalog.notes.some((note) => /credited to Jane Doe/.test(note) && /My bread notes/.test(note)))
  const own = world({ drafts: [fromResources([PASTED], { credit: 'Ann Baker' })] })
  assert.equal((await own.publisher.publish(ANN, { draftId: 'draft-ann' })).listing.state, 'listed')
  const none = world({ drafts: [fromResources([PASTED])] })
  assert.equal((await none.publisher.publish(ANN, { draftId: 'draft-ann' })).listing.state, 'listed', 'no credit name: nothing to check')
  // a pasted text that names its own author is checked on that name
  const named = world({ drafts: [fromResources([{ ...PASTED, author: 'John Smith' }], { credit: 'Ann Baker' })] })
  assert.equal((await named.publisher.publish(ANN, { draftId: 'draft-ann' })).listing.state, 'in_review')
  // the person's own slates need no word and no review
  const slates = world({ drafts: [fromResources([{ ...PASTED, kind: 'slate', author: 'Someone' }], { by: 'own-slates', own: true })] })
  assert.equal((await slates.publisher.publish(ANN, { draftId: 'draft-ann' })).listing.state, 'listed')
})

test('a link-only course with a credit to check asks for the catalog later: it waits in review, never straight in', async () => {
  const w = world({ drafts: [fromResources([POST])] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann', visibility: 'unlisted' })
  assert.equal(out.listing.state, 'link_only')
  const asked = await w.publisher.setVisibility(ANN, { itemId: out.itemId, visibility: 'public' })
  assert.equal(asked.course.visibility, 'unlisted')
  assert.equal(asked.listing.state, 'in_review')
  assert.equal((await w.items.findOne({ _id: out.itemId })).reviewStatus, 'catalog_review')
})

test('check tells the person before they publish that a reviewer confirms the credits first (ready, not refused)', async () => {
  const w = world({ drafts: [fromResources([POST])] })
  const checked = await w.publisher.check(ANN, { draftId: 'draft-ann' })
  assert.equal(checked.ready, true)
  assert.equal(checked.meetsBar, false)
  assert.ok(checked.listing.below.some((label) => /credits/.test(label)))
  const mine = world({ drafts: [fromResources([{ ...POST, author: 'Ann Baker' }])], users: { ann: { name: 'Ann Baker', verified: { names: [], domains: ['janedoe.example'] } } } })
  const good = await mine.publisher.check(ANN, { draftId: 'draft-ann' })
  assert.deepEqual([good.ready, good.meetsBar, good.listing], [true, true, undefined])
  // the same post and name, from an account not verified as Ann Baker: under the bar for the catalog
  const typed = world({ drafts: [fromResources([{ ...POST, author: 'Ann Baker' }])] })
  assert.equal((await typed.publisher.check(ANN, { draftId: 'draft-ann' })).meetsBar, false)
})

test('sameName and creditReview: names compared as people write them; one word alone never matches a full name', () => {
  assert.equal(sameName('Jane Doe', 'jane  doe'), true)
  assert.equal(sameName('By José Núñez', 'Jose Nunez'), true)
  assert.equal(sameName('@swyx', 'swyx'), true)
  assert.equal(sameName('Jane Doe and John Smith', 'Jane Doe'), true)
  assert.equal(sameName('Tim', 'Tim Cook'), false)
  assert.equal(sameName('Jane Doe', 'Jane Roe'), false)
  assert.equal(sameName('', ''), false)
  assert.deepEqual(creditReview([POST], { publisher: 'Ann Baker' }).map((f) => f.reason), ['post_author'])
  assert.deepEqual(creditReview([{ ...POST, author: '' }], { publisher: 'Ann Baker' }).map((f) => [f.reason, f.credited]), [['post_no_author', 'janedoe.example']])
  assert.deepEqual(creditReview([PASTED], { credit: 'Jane Doe', publisher: 'Ann Baker' }).map((f) => f.reason), ['credit_name'])
  assert.deepEqual(creditReview([PASTED, POST], { credit: 'Jane Doe', publisher: 'Jane Doe', verified: { names: ['Jane Doe'] } }), [])
  assert.deepEqual(creditReview([PASTED, POST], { credit: 'Jane Doe', publisher: 'Jane Doe' }).map((f) => f.reason), ['post_unverified'], 'typing the byline is not verification')
  assert.deepEqual(creditReview([POST], { publisher: 'Ann Baker', own: true }), [])
})

test('what an account is verified as: sign-in provider names and verified email domains, never a typed name or a guest', () => {
  const user = {
    profile: { firstName: 'Jane', lastName: 'Doe' },
    emails: [{ address: 'jane@janedoe.example', verified: true }, { address: 'jane@typed.example', verified: false }],
    services: {
      google: { id: 'g1', email: 'jane.doe@gmail.com', verified_email: true, given_name: 'Jane', family_name: 'Q. Doe' },
      github: { id: 7, username: 'janedoe', name: 'Jane Doe', emails: [{ email: 'jane@work.example', primary: true, verified: true }] },
      microsoft: { id: 'm1', email: 'jane@corp.example', name: 'J Doe' },
    },
  }
  const v = accountVerification(user, socialIdentity)
  assert.deepEqual(v.names.sort(), ['Jane Doe', 'Jane Q. Doe', 'J Doe', 'janedoe'].sort())
  assert.deepEqual(v.domains.sort(), ['gmail.com', 'janedoe.example', 'work.example'].sort(), 'an unverified address and a Microsoft work address with no domain proof never count')
  assert.deepEqual(accountVerification({ ...user, isAnonymous: true }, socialIdentity), { names: [], domains: [] }, 'a guest is verified as no one')
  assert.deepEqual(accountVerification({ profile: { firstName: 'Jane', lastName: 'Doe' } }, socialIdentity), { names: [], domains: [] }, 'the profile name is typed, not verified')
  assert.equal(siteDomain('https://www.Blog.JaneDoe.example/x'), 'blog.janedoe.example')
  assert.equal(domainOwnsSite('janedoe.example', 'blog.janedoe.example'), true)
  assert.equal(domainOwnsSite('janedoe.example', 'notjanedoe.example'), false)
  assert.equal(domainOwnsSite('medium.com', 'medium.com'), false, 'a shared host proves nothing')
  assert.equal(domainOwnsSite('substack.com', 'jane.substack.com'), false)
  assert.equal(domainOwnsSite('gmail.com', 'gmail.com'), false)
  assert.equal(authorVerified(POST, 'Jane Doe', { names: ['jane doe'] }), true)
  assert.equal(authorVerified(POST, 'Jane Doe', { domains: ['janedoe.example'] }), true)
  assert.equal(authorVerified(POST, 'Jane Doe', null), false)
  assert.equal(creditsOutlook([POST]), 'posts')
  assert.equal(creditsOutlook([PASTED, { ...POST, author: '' }]), 'always')
  assert.equal(creditsOutlook([PASTED], { credit: 'Jane Doe' }), 'names')
  assert.equal(creditsOutlook([POST], { own: true }), null)
  assert.equal(creditsOutlook([PASTED]), null, 'pasted text with no credit name: nothing to check')
})

test('the server loads what the publishing account is verified as (Meteor loadUser), not only its typed name', () => {
  const src = readFileSync(new URL('../web/app/server/learn/public-courses-meteor.js', import.meta.url), 'utf8')
  assert.match(src, /verified: accountVerification\(user, socialIdentity\)/)
  assert.match(src, /'services\.google': 1, 'services\.github': 1, 'services\.microsoft': 1/)
  assert.match(src, /emails: 1/)
})

// TEST walk C (2026-12-13, v2.35.0): check_course_build answered 500 "items.findOne is not a function" for any draft
// that was ever published (check's own checklist shadowed the items collection)
test('a course published once can be checked again: check reads its published item, never a 500', async () => {
  const w = world({ drafts: [fixtureDraft('ann')] })
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal((await w.drafts.findOne({ _id: 'draft-ann' })).itemId, out.itemId, 'the draft knows its course')
  const checked = await w.publisher.check(ANN, { draftId: 'draft-ann' })
  assert.deepEqual([checked.ready, checked.meetsBar], [true, true])
  assert.ok(checked.items.some((item) => item.id === 'teach-before-test' && item.pass))
})

// Owner rule (2026-12-13): a course never asks what that run has not taught. A guess before any lesson that teaches it
// is refused at publish, link only or public, with the author-facing words and the way forward; the draft stays.
const guessFirst = (userId, { after = null } = {}) => {
  const draft = fixtureDraft(userId)
  const steps = draft.entry.script.steps
  const guess = { id: 'pr0', kind: 'predict', era: 'early', title: 'Guess', interactionId: 'pr0', teaches: 'decide', cites: [ARTIFACTS.nature], prompt: 'When did the bread slicer come?', choices: ['1928', '1960'], answer: '1928', reveal: 'In 1928.' }
  steps.splice(after ? steps.findIndex((s) => s.id === after) + 1 : steps.findIndex((s) => s.id === 'intro') + 1, 0, guess)
  return draft
}

test('a course that asks before it teaches is refused, link only and public, with what to teach first; the draft stays and nothing is taken', async () => {
  for (const visibility of ['unlisted', 'public']) {
    const w = world({ drafts: [guessFirst('ann')] })
    await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-ann', visibility }), (e) => {
      assert.equal(e.status, 422)
      assert.equal(e.code, 'quality_failed')
      assert.match(e.message, /^Not published yet: this course asks something before it teaches it\. A course may only ask what an earlier stop taught\./)
      assert.match(e.message, /When did the bread slicer come\?/)
      assert.match(e.message, /Your draft is saved\./)
      assert.ok(e.details.items.some((item) => item.id === 'teach-before-test' && item.fixHint))
      return true
    })
    assert.deepEqual(w.taken, [], `${visibility}: a refused publish takes no publish from the day`)
    assert.equal((await w.items.find({ kind: 'course' }).toArray()).length, 0, `${visibility}: nothing published`)
    assert.ok(await w.drafts.findOne({ _id: 'draft-ann' }), 'the draft stays')
  }
  const w = world({ drafts: [guessFirst('ann')] })
  const checked = await w.publisher.check(ANN, { draftId: 'draft-ann' })
  assert.equal(checked.ready, false, 'check says it is not ready')
  const item = checked.items.find((i) => i.id === 'teach-before-test')
  assert.equal(item.pass, false)
  assert.match(item.fixHint, /move it after the exhibit that teaches it/)
  // the same guess after the room that teaches 1928 publishes
  const moved = world({ drafts: [guessFirst('ann', { after: 'e2' })] })
  const out = await moved.publisher.publish(ANN, { draftId: 'draft-ann', visibility: 'unlisted' })
  assert.equal(out.status, 'published')
})

// r7 TEST walk (2026-12-14): the refusal named the screen by its step id ('overviewc3-1'); the builder's checklist named
// it by its title. The refusal now names it as the checklist does.
test('the teach-first refusal names the screen by its title, never its step id', async () => {
  const w = world({ drafts: [guessFirst('ann')] })
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-ann', visibility: 'unlisted' }), (e) => {
    assert.match(e.message, /the prediction "Guess"/)
    assert.doesNotMatch(e.message, /\bpr0\b/, 'no step id in the words')
    return true
  })
})

// r7 TEST walk (2026-12-14): a course on how bees make honey was asked for a "not legal advice" disclaimer. A disclaimer
// is asked for only where the topic needs one: the topic's own reading (the draft's policy), or a course whose words
// keep coming back to it, never a stray word ("the queen's court", "the laws of the hive", a copyright line).
const beeWords = 'A colony keeps its own laws: the queen\'s court feeds her, the abdomen contracts to pump nectar, and every worker has the right to a cell. Bees fight diseases with propolis. Text and pictures: copyright their owners.'
test('a course with a stray legal, medical or money word is never asked for a disclaimer', async () => {
  const bees = fixtureDraft('ann')
  bees.entry.script.steps[0].body = beeWords
  const w = world({ drafts: [bees] })
  const checked = await w.publisher.check(ANN, { draftId: 'draft-ann' })
  assert.equal(checked.items.find((i) => i.id === 'disclaimer'), undefined, 'no disclaimer item')
  assert.equal(checked.items.find((i) => i.id === 'reputable'), undefined, 'nor the sensitive topic\'s source rule')
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  assert.equal(out.status, 'published')
  // a course whose words keep coming back to a legal topic is still held to it, and one its topic marked legal too
  const tenants = fixtureDraft('ann', { _id: 'draft-ann-2' })
  tenants.entry.script.steps[0].body = 'Tenants can call a lawyer before a landlord files a lawsuit. Tenants who are sued may answer in small claims; a lawyer explains the lease.'
  const t = world({ drafts: [tenants] })
  const read = await t.publisher.check(ANN, { draftId: 'draft-ann-2' })
  assert.equal(read.items.find((i) => i.id === 'disclaimer')?.pass, false, 'a legal course is asked for its disclaimer')
  const marked = fixtureDraft('ann', { _id: 'draft-ann-3', fields: { policy: { sensitive: ['legal'] } } })
  marked.entry.script.steps[0].body = beeWords
  const m = world({ drafts: [marked] })
  assert.equal((await m.publisher.check(ANN, { draftId: 'draft-ann-3' })).items.find((i) => i.id === 'disclaimer')?.pass, false, 'the topic\'s own reading stands')
})

