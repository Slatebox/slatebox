// A public course's states between its author and an administrator, and how alike two honest courses are.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createPublicCoursePublisher, listingOf } from '../web/app/server/learn/public-publish.mjs'
import { COURSE_HELD_WORDS, COURSE_SAME_WORDS } from '../web/app/imports/api/common/library-model.mjs'
import { QUALITY_LIMITS, courseText, minhashSignature, signatureSimilarity } from '../web/app/imports/api/common/learn/course-quality.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'
import { FIXTURE_NOW, courseSlateWorld, fixtureDraft } from './public-course-fixture.mjs'

const ANN = { kind: 'person', userId: 'ann' }, ADMIN = { kind: 'person', userId: 'admin' }
function world(drafts) {
  const slates = courseSlateWorld({ now: () => FIXTURE_NOW })
  const courses = () => ({ preview: async () => null, start: async () => null, setReadable: (itemId, readable) => slates.publisher.setReadable(itemId, readable) })
  const lib = makeLibrary({ slates: libraryCollection(), saveCore: {}, users: { ann: { name: 'Ann Baker' } }, courses })
  let n = 0
  const kept = libraryCollection(drafts)
  const publisher = createPublicCoursePublisher({
    items: lib.items, versions: lib.versions, events: lib.events, secrets: libraryCollection(), drafts: kept, newId: () => `id${++n}`, now: () => FIXTURE_NOW,
    appOrigin: () => 'https://app.example', loadUser: async (userId) => ({ _id: userId, name: 'Ann Baker' }), caps: { takePublish: async () => {} }, slates: slates.publisher,
  })
  return { ...lib, publisher, drafts: kept }
}
const another = (change) => { const draft = fixtureDraft('ann', { _id: 'draft-2' }); change(draft.entry.script.steps, draft.entry); return draft }

test('a course an administrator took out: its author reads why it stays out and where to write', async () => {
  const w = world([fixtureDraft('ann'), another(() => {})])
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  await w.library.review.unpublish(ADMIN, { itemId: out.itemId, message: 'Copyright claim upheld.' })
  for (const draftId of ['draft-ann', 'draft-2']) {
    await assert.rejects(w.publisher.publish(ANN, { draftId }), (error) => error.status === 409 && error.code === 'course_withdrawn' && error.message === COURSE_HELD_WORDS, draftId)
    const checked = await w.publisher.check(ANN, { draftId })
    assert.equal(checked.ready, false)
    assert.ok(checked.items.some((item) => item.label === COURSE_HELD_WORDS))
  }
  assert.match(COURSE_HELD_WORDS, /can’t be published again\. To ask about it, open its thread in My library and write to the reviewer\.$/)
  await w.library.comment(ANN, { itemId: out.itemId, message: 'What can I change?' })
})

test('the author’s corrected course is never refused: it is link only until an administrator has looked', async () => {
  const w = world([fixtureDraft('ann'), another((steps) => { steps[0].body = 'How flour became the loaf on your table, told again with the source named.' })])
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  await w.library.review.unpublish(ADMIN, { itemId: out.itemId, message: 'Name your source' })
  const again = await w.publisher.publish(ANN, { draftId: 'draft-2' })
  assert.deepEqual([again.status, again.listing.state, again.course.visibility], ['published', 'in_review', 'unlisted'])
})

const LINE = 'How flour became the loaf on your table, told again with the source named.'
const edit = (w, id, body) => { w.drafts.docs.find((draft) => draft._id === id).entry.script.steps[0].body = body }
const course = (w, itemId) => w.items.docs.find((row) => row._id === itemId)

test('a course very like one taken out waits each time it is published, until an administrator lists it', async () => {
  const w = world([fixtureDraft('ann'), another((steps) => { steps[0].body = LINE })])
  const same = fixtureDraft('ann').entry.script.steps[0].body
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  await w.library.review.unpublish(ADMIN, { itemId: out.itemId, message: 'Name your source' })
  const roads = {
    'published': () => w.publisher.publish(ANN, { draftId: 'draft-2' }),
    'unchanged': () => w.publisher.publish(ANN, { draftId: 'draft-2' }),
    'one line changed': () => { edit(w, 'draft-2', LINE + ' Again.'); return w.publisher.publish(ANN, { draftId: 'draft-2' }) },
    'asked for the catalog': () => w.publisher.publish(ANN, { draftId: 'draft-2', visibility: 'public' }),
    'link only, then public': async () => { await w.publisher.publish(ANN, { draftId: 'draft-2', visibility: 'unlisted' }); return w.publisher.setVisibility(ANN, { itemId: again, visibility: 'public' }) },
    'found by link, then by everybody': async () => { await w.publisher.setVisibility(ANN, { itemId: again, visibility: 'unlisted' }); return w.publisher.setVisibility(ANN, { itemId: again, visibility: 'public' }) },
  }
  let again = null
  for (const [road, go] of Object.entries(roads)) {
    const answer = await go(); again ??= answer.itemId
    assert.equal(answer.listing.state, 'in_review', road)
    assert.equal(answer.listing.words, 'This course is very like one of yours an administrator took out, so an administrator looks at it before the catalog lists it. Until then anyone with the link can play it.', road)
    assert.equal((await w.library.mine(ANN, {})).items.find((item) => item.id === again).waiting, answer.listing.words, 'and in My library')
    assert.equal(course(w, again).course.visibility, 'unlisted', road)
  }
  // the very words that were taken out: not published, and what was there stays
  const before = course(w, again).publishedVersion
  edit(w, 'draft-2', same)
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-2' }), (error) => error.code === 'course_withdrawn' && error.message === COURSE_SAME_WORDS)
  assert.ok((await w.publisher.check(ANN, { draftId: 'draft-2' })).items.some((item) => item.label === COURSE_SAME_WORDS))
  assert.equal(course(w, again).publishedVersion, before)
  // listed by an administrator: its author's own again, but never with the words taken out
  edit(w, 'draft-2', LINE)
  await w.publisher.publish(ANN, { draftId: 'draft-2' })
  const catalog = () => course(w, again).course.catalog
  const yes = () => Object.assign(course(w, again).course, { visibility: 'public', catalog: { ...catalog(), state: 'listed', decidedAt: new Date(Date.now() + 1000), decidedBy: 'admin' } })
  yes()
  for (const [n, visibility] of ['public', undefined, 'public', 'public', undefined].entries()) {
    edit(w, 'draft-2', `${LINE} Change ${n}.`)
    assert.equal((await w.publisher.publish(ANN, { draftId: 'draft-2', ...(visibility && { visibility }) })).listing.state, 'listed', `ordinary change ${n}`)
  }
  assert.equal((await w.publisher.setVisibility(ANN, { itemId: again, visibility: 'public' })).listing.state, 'listed')
  // gone away from it, listed on its own; near it anew: asked again
  for (const visibility of ['public', undefined]) {
    edit(w, 'draft-2', Array.from({ length: 130 }, (_, i) => `w${i}`).join(' '))
    assert.equal((await w.publisher.publish(ANN, { draftId: 'draft-2', ...(visibility && { visibility }) })).listing.state, 'listed')
    edit(w, 'draft-2', LINE)
    assert.equal((await w.publisher.publish(ANN, { draftId: 'draft-2', ...(visibility && { visibility }) })).listing.state, 'in_review')
    yes()
  }
  edit(w, 'draft-2', same)
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-2' }), { code: 'course_withdrawn' })
  assert.equal(course(w, again).course.catalog.state, 'listed')
  assert.equal((await w.library.mine(ANN, {})).items.find((item) => item.id === again).waiting, undefined)
})

test('one from before, taken out: its history is asked as well', async () => {
  const w = world([fixtureDraft('ann'), another(() => {})])
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  await w.library.review.unpublish(ADMIN, { itemId: out.itemId, message: 'Name your source' })
  delete course(w, out.itemId).held
  await assert.rejects(w.publisher.publish(ANN, { draftId: 'draft-2' }), { code: 'course_withdrawn' })
})

test('a course its author took out: a new build of it is published as before', async () => {
  const w = world([fixtureDraft('ann'), another(() => {})])
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  await w.library.withdraw(ANN, { itemId: out.itemId })
  assert.equal((await w.publisher.publish(ANN, { draftId: 'draft-2' })).listing.state, 'listed')
})

for (const change of [false, true]) for (const road of ['publish', 'setVisibility']) test(`link only by an administrator, ${change ? 'changed' : 'unchanged'}, link only by its author over ${road}, then public`, async () => {
  const w = world([fixtureDraft('ann')])
  const { itemId } = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  Object.assign(course(w, itemId).course, { visibility: 'unlisted', catalog: { state: 'link_only', decidedAt: new Date(FIXTURE_NOW), decidedBy: 'admin' } })
  if (change) edit(w, 'draft-ann', LINE)
  if (road === 'publish') await w.publisher.publish(ANN, { draftId: 'draft-ann', visibility: 'unlisted' })
  else await w.publisher.setVisibility(ANN, { itemId, visibility: 'unlisted' })
  assert.deepEqual([course(w, itemId).course.catalog.state, course(w, itemId).course.catalog.decidedBy], ['link_only', 'admin'])
  assert.equal((await w.publisher.publish(ANN, { draftId: 'draft-ann' })).listing.state, 'link_only', 'nobody asked for the catalog')
  const asked = (await w.publisher.publish(ANN, { draftId: 'draft-ann', visibility: 'public' })).listing
  assert.equal(asked.state, 'in_review')
  assert.match(asked.words, /^An administrator set this course to link only before, so an administrator looks at it/)
  await w.publisher.publish(ANN, { draftId: 'draft-ann', visibility: 'unlisted' })
  assert.equal((await w.publisher.setVisibility(ANN, { itemId, visibility: 'public' })).listing.state, 'in_review')
  assert.equal(course(w, itemId).course.catalog.decidedBy, 'admin')
})

test('link only by an administrator stays theirs to change, also after a detour', async () => {
  const w = world([fixtureDraft('ann')])
  const out = await w.publisher.publish(ANN, { draftId: 'draft-ann' })
  const row = w.items.docs.find((item) => item._id === out.itemId)
  Object.assign(row.course, { visibility: 'unlisted', catalog: { state: 'link_only', decidedAt: new Date(FIXTURE_NOW), decidedBy: 'admin' } })
  for (let turn = 0; turn < 2; turn += 1) {
    assert.equal((await w.publisher.setVisibility(ANN, { itemId: out.itemId, visibility: 'public' })).listing.state, 'in_review')
    assert.equal((await w.publisher.setVisibility(ANN, { itemId: out.itemId, visibility: 'unlisted' })).listing.state, 'link_only')
  }
  const good = { meetsBar: true, below: [] }, kept = { course: { catalog: { state: 'link_only', decidedBy: 'admin' } } }
  assert.equal(listingOf({ bar: good, asked: 'public', existing: kept, input: { visibility: 'public' } }).catalog.state, 'in_review')
  assert.equal(listingOf({ bar: good, asked: 'public', existing: { course: { catalog: { state: 'link_only' } } }, input: { visibility: 'public' } }).catalog.state, 'listed')
})

test('how alike honest courses are: five pairs, and every two of the library’s own', () => {
  const like = (a, b) => signatureSimilarity(minhashSignature(a), minhashSignature(b))
  const text = courseText(LIBRARY_COURSES[0].script || LIBRARY_COURSES[0].course?.script), words = text.split(' ')
  const kitchen = 'Fire safety in the kitchen. Turn the gas off first, then cover the pan with its lid. Never pour water on burning oil. The blanket hangs beside the door. Call 911 once everybody is outside.'
  const pairs = {
    'the same rules for another room': [kitchen, 'Fire safety in the workshop. Cut the power first, then close the door behind you. Never use water on a live machine. The extinguisher hangs beside the lathe. Call 911 once everybody is outside.'],
    'two parts of one series': [words.slice(0, words.length / 2).join(' '), words.slice(words.length / 2).join(' ')],
    'last year’s and this year’s': [kitchen + ' In 2025 we had four small fires.', kitchen.replace('The blanket hangs beside the door', 'The blanket now hangs by the sink') + ' In 2026 we had one.'],
    'a course and its short form': [text, words.slice(0, words.length / 3).join(' ')],
    'in Japanese, two different subjects': ['火災が起きたら 119 に電話します。2026 年版。', '請求書は 30 日以内に支払います。2026 年版。'],
  }
  const scores = Object.fromEntries(Object.entries(pairs).map(([name, [a, b]]) => [name, Number(like(a, b).toFixed(2))]))
  console.log('honest pairs', JSON.stringify(scores), 'limit', QUALITY_LIMITS.duplicate)
  for (const [name, score] of Object.entries(scores)) assert.ok(score < QUALITY_LIMITS.duplicate, `${name}: ${score}`)
  const all = LIBRARY_COURSES.map((course) => ({ slug: course.slug, sign: minhashSignature(courseText(course.script || course.course?.script)) }))
  let top = { score: 0 }
  for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) { const score = signatureSimilarity(a.sign, b.sign); if (score > top.score) top = { score, of: [a.slug, b.slug] } }
  console.log('the library’s own', all.length, 'courses, the two most alike', JSON.stringify(top))
  assert.ok(all.every((course) => course.sign.length) && top.score < QUALITY_LIMITS.duplicate)
})
