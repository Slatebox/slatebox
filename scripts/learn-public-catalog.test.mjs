// The public course catalog (Slatebox Learn, public courses u10): who is listed and indexable, trending, the card, the
// shelves, recall days, Continue learning, the Course JSON-LD, the server's reads over in-memory stores (catalog, shelves,
// page, export), the course page's head (canonical, noindex, JSON-LD), the /courses page's words, and the courses.*
// actions' contract.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { seedCoursePack } from '../web/app/server/learn/course-pack.mjs'
import { SCENES } from '../web/app/imports/api/common/infographics/kit/index.mjs'
import {
  CATALOG_LIMITS, SHELF_IDS, badgeEntry, buildShelves, cardLine, continueLearning, continueLine, courseCanonical, courseCard, courseCitations,
  courseAuthor, courseFacts, courseJsonLd, courseScene, filterCatalog, inCatalog, isBeingChecked, isIndexable, isOpenCourse, isStaffPick, jsonLdText, llmsLine,
  questionCount, recallDue, slimContent, trendingScore,
} from '../web/app/imports/api/common/learn/public-catalog.mjs'
import { createPublicCatalog } from '../web/app/server/learn/public-catalog.mjs'
import { coursesAppHead, libraryItemHead } from '../web/app/server/library/item-meta.mjs'
import coursesActions from '../web/app/server/actions/courses-read.mjs'
import { createAppRegistry } from '../web/app/server/actions/index.mjs'
import {
  catalogInput, catalogQuery, continueHref, emptyFiltered, filteredHeading, isFiltered, readCatalogQuery, topicChips,
} from '../web/app/imports/ui/components/learn/catalog/catalogCopy.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const DAY = 86_400_000
const NOW = Date.parse('2026-12-03T12:00:00.000Z')
const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// ---- a small world: the AI course seeded, plus user courses as the publish unit writes them -------------------------

const userScript = (title, { scene = 'science-lab', minutes = 10 } = {}) => ({
  v: 1, courseId: title,
  eras: [
    { id: 'opening', title, span: '', palette: { bg: '#15110e', bg2: '#2b2119', ink: '#f6efe3', accent: '#e8b765', accent2: '#f08a5d', muted: '#cbbca5' } },
    { id: 'one', title: 'How it started', span: '', palette: { bg: '#0a1b28', bg2: '#123a4c', ink: '#f3efe6', accent: '#5fd3c6', accent2: '#f2b84b', muted: '#b4c8d1' } },
    { id: 'two', title: 'Where it went', span: '', palette: { bg: '#1d0e2c', bg2: '#3a1650', ink: '#fbf3ea', accent: '#ff9f6b', accent2: '#c9a8ff', muted: '#d6c3e0' } },
  ],
  type: { display: 'Fraunces', text: 'Lora', mono: 'IBM Plex Mono' },
  steps: [
    { id: 'open', kind: 'chapter', era: 'opening', title, kicker: 'A course', headline: title, hero: { scene, alt: 'A scene' } },
    { id: 'x1', kind: 'exhibit', era: 'one', title: 'First', when: '2020', hero: { scene: 'learning', alt: 'Books' }, artifacts: [{ type: 'paper', title: 'A paper', url: 'https://example.org/paper', date: '2020' }], quote: { text: 'Words', by: 'Someone', source: 'https://example.org/quote' } },
    { id: 'p1', kind: 'poll', era: 'one', interactionId: 'p1', prompt: 'Which?', options: ['A', 'B'] },
    { id: 'c1', kind: 'check', era: 'one', interactionId: 'c1', question: { type: 'single', prompt: 'Q?', choices: ['A', 'B'] }, cites: ['https://example.org/paper'] },
    { id: 'v1', kind: 'video', era: 'two', title: 'Watch', media: { url: 'https://www.youtube.com/watch?v=abc', title: 'A talk', seconds: 120 } },
    { id: 'e1', kind: 'eraCheck', era: 'two', pathStepId: 'check-1', questionCount: 3 },
    { id: 'fin', kind: 'finale', era: 'two', title: 'Done', headline: 'Done' },
  ],
  minutes,
})

let ids = 0
async function userCourse(world, { slug, title, course = {}, status = 'published', publishedAt = NOW - DAY, script = userScript(title), authorName = 'Ada Lovelace' }) {
  const _id = `user-course-${(ids += 1)}`
  await world.versions.insertOne({ _id: `${_id}:1`, itemId: _id, n: 1, content: { kind: 'course', course: { title, summary: `${title} in a few minutes.`, path: [{ stepId: 'check-1', kind: 'check' }], badge: { name: title, color: '#aa3355' } }, script } })
  await world.items.insertOne({
    _id, kind: 'course', origin: 'user', slug, title, summary: `${title} in a few minutes.`, authorId: 'ada', authorName, status, publishedVersion: 1,
    publishedAt: new Date(publishedAt), updatedAt: new Date(publishedAt), course: { topic: 'science', tags: ['space'], minutes: 10, visibility: 'public', indexable: false, ...course },
  })
  return _id
}

async function makeWorld({ now = () => NOW } = {}) {
  const items = libraryCollection(); const versions = libraryCollection(); const events = libraryCollection(); const secrets = libraryCollection()
  let n = 0
  await seedCoursePack({ items, versions, events, secrets, newId: () => 'e' + (n += 1), now: () => NOW - 30 * DAY, courses: [AI] })
  const enrollments = libraryCollection(); const progress = libraryCollection(); const certificates = libraryCollection(); const ratings = libraryCollection()
  const world = { items, versions, enrollments, progress, certificates, ratings }
  world.catalog = createPublicCatalog({ ...world, scenes: SCENES, appOrigin: () => 'https://app.example', siteOrigin: () => 'https://slatebox.com', now, cacheMs: 0 })
  return world
}

// ---- who is listed ----------------------------------------------------------------------------------------------

test('listed, open, indexable and staff pick: unlisted and hidden courses stay off shelves; a user course is noindex until indexable', () => {
  const base = { kind: 'course', status: 'published', publishedVersion: 1, origin: 'user', course: { visibility: 'public', indexable: false } }
  assert.equal(inCatalog(base), true)
  assert.equal(isIndexable(base), false, 'public but noindex by default')
  assert.equal(isStaffPick(base), false)
  assert.equal(isIndexable({ ...base, course: { indexable: true } }), true)
  const unlisted = { ...base, course: { visibility: 'unlisted', indexable: true } }
  assert.equal(inCatalog(unlisted), false)
  assert.equal(isOpenCourse(unlisted), true, 'an unlisted course plays from its link')
  assert.equal(isIndexable(unlisted), false, 'never indexed while link only')
  const hidden = { ...base, course: { reports: { hiddenAt: new Date(NOW) }, indexable: true } }
  assert.equal(inCatalog(hidden), false)
  assert.equal(isOpenCourse(hidden), false)
  assert.equal(isBeingChecked(hidden), true)
  assert.equal(isIndexable(hidden), false)
  for (const status of ['withdrawn', 'hidden', 'draft']) assert.equal(inCatalog({ ...base, status }), false, status)
  assert.equal(inCatalog({ ...base, kind: 'component' }), false)
  const builtin = { kind: 'course', status: 'published', publishedVersion: 1, origin: 'builtin' }
  assert.equal(isIndexable(builtin), true, 'Slatebox\'s own courses are reviewed')
  assert.equal(isStaffPick(builtin), true)
  assert.equal(isIndexable({ ...builtin, course: { indexable: false } }), false, 'an administrator can take one out')
  assert.equal(isStaffPick({ ...builtin, course: { staffPick: false } }), false)
})

// ---- trending ---------------------------------------------------------------------------------------------------

test('trending: 7-day window, half weight every 2 days, completions count 3, ratings count stars - 3, never below 0', () => {
  const at = (days) => new Date(NOW - days * DAY)
  assert.equal(trendingScore({}, { now: NOW }), 0)
  assert.equal(trendingScore({ enrollments: [at(0)] }, { now: NOW }), 1)
  assert.equal(trendingScore({ enrollments: [at(2)] }, { now: NOW }), 0.5, 'half after the half-life')
  assert.equal(trendingScore({ enrollments: [at(4)] }, { now: NOW }), 0.25)
  assert.equal(trendingScore({ enrollments: [at(7.5)] }, { now: NOW }), 0, 'outside the window')
  assert.equal(trendingScore({ enrollments: [new Date(NOW + 2 * DAY)] }, { now: NOW }), 0, 'a date in the future is ignored')
  assert.equal(trendingScore({ completions: [at(0)] }, { now: NOW }), 3)
  assert.equal(trendingScore({ ratings: [{ stars: 5, at: at(0) }, { stars: 4, at: at(0) }] }, { now: NOW }), 3)
  assert.equal(trendingScore({ ratings: [{ stars: 1, at: at(0) }] }, { now: NOW }), 0, 'never below 0')
  assert.equal(trendingScore({ enrollments: [at(0)], ratings: [{ stars: 7, at: at(0) }, { stars: 2.5, at: at(0) }] }, { now: NOW }), 1, 'a rating out of 1 to 5 adds nothing')
  const events = { enrollments: [at(1), at(3), at(6)], completions: [at(2)], ratings: [{ stars: 5, at: at(1) }] }
  assert.equal(trendingScore(events, { now: NOW }), trendingScore(structuredClone(events), { now: NOW }), 'the same events give the same score')
  assert.ok(trendingScore({ enrollments: [at(0), at(0)] }, { now: NOW }) > trendingScore({ enrollments: [at(3), at(3), at(3)] }, { now: NOW }), 'newer counts more')
})

// ---- the card ---------------------------------------------------------------------------------------------------

test('a card from the seeded AI course: palette, the opening chapter\'s scene, minutes, steps, questions, author, badge; never an answer', async () => {
  const world = await makeWorld()
  const item = await world.items.findOne({ slug: 'ai-2010-2026' })
  assert.deepEqual([item.course.topic, item.course.tags], ['ai', ['history', 'machine-learning', 'agents']], 'the seed puts the course on its topic')
  const version = await world.versions.findOne({ itemId: item._id, n: item.publishedVersion })
  const card = courseCard(item, version, { appOrigin: 'https://app.example', scenes: SCENES, now: NOW })
  assert.equal(card.slug, 'ai-2010-2026')
  assert.equal(card.topic, 'ai')
  assert.equal(card.topicTitle, 'AI and agents')
  assert.equal(card.minutes, 105)
  assert.equal(card.author, 'Slatebox')
  assert.equal(card.origin, 'builtin')
  assert.equal(card.staffPick, true)
  assert.equal(card.indexable, true)
  assert.equal(card.badge.name, 'AI history: 2010 to 2026')
  assert.ok(card.steps > 20 && card.questions > 5, `${card.steps} steps, ${card.questions} questions`)
  assert.ok(Object.hasOwn(SCENES, card.scene))
  assert.match(card.palette.bg, /^#[0-9a-f]{6}$/i)
  assert.equal(card.url, 'https://app.example/library/ai-2010-2026')
  assert.equal(card.shareUrl, 'https://app.example/c/ai-2010-2026')
  assert.equal(card.ogImage, `https://app.example/library/ai-2010-2026/og.png?v=${item.publishedVersion}`)
  const text = JSON.stringify(card)
  for (const word of ['"answer"', '"explain"', '"reveal"', '"check"']) assert.ok(!text.includes(word), word)
  // what the catalog keeps of a version gives the same card
  assert.deepEqual(courseCard(item, { content: slimContent(version.content) }, { appOrigin: 'https://app.example', scenes: SCENES, now: NOW }), card)
  assert.ok(JSON.stringify(slimContent(version.content)).length < JSON.stringify(version.content).length / 5, 'a slim version is small')
  assert.match(cardLine(card), /^105 min · \d+ steps · \d+ questions$/)
})

test('a user course card: its own minutes, topic, the first section\'s palette, its opening scene, questions counted per check', () => {
  const script = userScript('Black holes')
  const item = { _id: 'u1', kind: 'course', origin: 'user', slug: 'black-holes', title: 'Black holes', summary: 'Gravity wins.', authorName: 'Ada', status: 'published', publishedVersion: 2, publishedAt: new Date(NOW - DAY), course: { topic: 'science', tags: ['space', 'gravity'], minutes: 10, audience: 'new', stats: { ratingSum: 9, ratingCount: 2, enrollments: 5 } } }
  const card = courseCard(item, { content: { course: { title: 'Black holes' }, script } }, { appOrigin: 'https://app.example/', scenes: SCENES, now: NOW, trending: 2 })
  assert.equal(card.minutes, 10)
  assert.equal(card.palette.bg, '#0a1b28', 'the first section\'s palette, not the opening\'s')
  assert.equal(card.scene, 'science-lab')
  assert.equal(card.questions, 2 + 3, 'a poll, a check, and the section check\'s 3 questions')
  assert.equal(card.author, 'Ada')
  assert.deepEqual(card.rating, { average: 4.5, count: 2 })
  assert.equal(card.learners, 5)
  assert.equal(card.isNew, true)
  assert.equal(card.audience, 'new')
  assert.equal(card.url, 'https://app.example/library/black-holes')
  assert.equal(courseScene({ steps: [{ kind: 'chapter', hero: { scene: 'no-such-scene' } }] }, 'money', SCENES), 'money-growth', 'an unknown scene falls back to the topic\'s')
  assert.equal(courseScene({ steps: [] }, null, SCENES), 'road-ahead')
  assert.equal(questionCount({ steps: [{ kind: 'eraCheck', pathStepId: 'k' }] }, { course: { path: [{ stepId: 'k', kind: 'check', questions: [1, 2, 3, 4] }] } }), 4)
})

// ---- shelves ----------------------------------------------------------------------------------------------------

const card = (slug, over = {}) => ({ id: slug, slug, title: slug, summary: '', topic: 'science', topicTitle: 'Science', tags: [], minutes: 10, steps: 12, questions: 4, author: 'Ada', staffPick: false, trending: 0, isNew: true, publishedAt: new Date(NOW - DAY).toISOString(), ...over })

test('shelves: staff picks, trending (above 0), new (newest first), quick hits (15 minutes or less), topics that hold a course', () => {
  const cards = [
    card('a', { staffPick: true, trending: 1, minutes: 30, topic: 'history', publishedAt: new Date(NOW - 5 * DAY).toISOString() }),
    card('b', { trending: 5, minutes: 15 }),
    card('c', { trending: 0, minutes: 16, isNew: false }),
    card('d', { trending: 2, minutes: 8, publishedAt: new Date(NOW - 2 * 3600_000).toISOString() }),
  ]
  const shelves = buildShelves(cards)
  const ids = (id) => shelves.find((s) => s.id === id)?.courses.map((c) => c.slug)
  assert.deepEqual(shelves.map((s) => s.id), ['staff-picks', 'trending', 'new', 'quick-hits', 'topic:science', 'topic:history'])
  assert.deepEqual(ids('staff-picks'), ['a'])
  assert.deepEqual(ids('trending'), ['b', 'd', 'a'])
  assert.deepEqual(ids('new'), ['d', 'b', 'a'], 'newest first; c is not new')
  assert.deepEqual(ids('quick-hits'), ['b', 'd'], '15 minutes or less')
  assert.deepEqual(ids('topic:science'), ['b', 'd', 'c'])
  assert.equal(shelves.find((s) => s.id === 'staff-picks').title, 'Staff picks')
  assert.equal(buildShelves([]).length, 0, 'an empty catalog has no shelf')
  const many = Array.from({ length: 20 }, (_, i) => card(`m${i}`, { trending: i + 1 }))
  assert.equal(buildShelves(many).find((s) => s.id === 'trending').courses.length, CATALOG_LIMITS.shelfSize)
  assert.deepEqual(filterCatalog(cards, { shelf: 'quick-hits' }).map((c) => c.slug), ['b', 'd'])
  // the start page's own: what Slatebox has looked at, however much of the rest is in demand
  assert.deepEqual(filterCatalog([card('new', { indexable: false, trending: 99 }), card('old', { indexable: true, trending: 1 })], { shelf: 'ready' }).map((c) => c.slug), ['old'])
  assert.deepEqual(filterCatalog(cards, { topic: 'history' }).map((c) => c.slug), ['a'])
  assert.deepEqual(filterCatalog([card('x', { title: 'Black holes' }), card('y', { title: 'Tides', tags: ['moon'] })], { q: 'MOON' }).map((c) => c.slug), ['y'])
  assert.ok(SHELF_IDS.includes('topic:ai') && SHELF_IDS.includes('quick-hits'))
})

// ---- recall and Continue learning ---------------------------------------------------------------------------------

test('recall: due 3 and 10 days after finishing, each once; Continue learning puts a recall due first', () => {
  const done = new Date(NOW - 4 * DAY)
  assert.deepEqual(recallDue(done, [], NOW), { round: 1, dueAt: new Date(done.getTime() + 3 * DAY).toISOString(), due: true })
  assert.deepEqual(recallDue(done, [1], NOW), { round: 2, dueAt: new Date(done.getTime() + 10 * DAY).toISOString(), due: false })
  assert.equal(recallDue(done, [1, 2], NOW), null)
  assert.equal(recallDue(null, [], NOW), null, 'not finished: nothing to recall')
  assert.equal(recallDue(new Date(NOW - DAY), [], NOW).due, false)

  const rows = [
    { card: card('later'), completedAt: new Date(NOW - DAY), updatedAt: new Date(NOW - DAY), recallDone: [] },
    { card: card('going'), startedAt: new Date(NOW - 2 * DAY), updatedAt: new Date(NOW - 2 * DAY), percent: 41.6 },
    { card: card('fresh'), startedAt: new Date(NOW - 3600_000), updatedAt: new Date(NOW - 3600_000), percent: 5 },
    { card: card('due'), completedAt: new Date(NOW - 4 * DAY), updatedAt: new Date(NOW - 4 * DAY), recallDone: [] },
    { card: card('over'), completedAt: new Date(NOW - 20 * DAY), recallDone: [1, 2] },
  ]
  const entries = continueLearning(rows, { now: NOW })
  assert.deepEqual(entries.map((e) => e.course.slug), ['due', 'fresh', 'going', 'later'], 'a finished course with no recall left is gone')
  assert.equal(entries[2].percent, 42)
  assert.equal(continueLine(entries[0], NOW), 'Recall due: 3 quick questions')
  assert.equal(continueLine(entries[2], NOW), '42% done')
  assert.equal(continueLine(entries[3], NOW), 'Finished. Recall in 2 days')
  assert.equal(continueHref(entries[0]), '/library/due')
  assert.equal(continueHref(entries[1]), '/library/fresh/play')
})

// ---- JSON-LD, canonical, llms ------------------------------------------------------------------------------------

test('Course JSON-LD: every field the site and search engines read, free, its workload in minutes, its sources; escaped for a script tag', () => {
  const script = userScript('Black holes')
  const c = card('black-holes', { title: 'Black holes', summary: 'Gravity wins.', minutes: 105, audience: 'some', tags: ['space'], origin: 'user', author: 'Ada', badge: { name: 'Black holes', color: '#000000' }, ogImage: 'https://app.example/library/black-holes/og.png?v=1', playUrl: 'https://app.example/library/black-holes/play' })
  const ld = courseJsonLd(c, courseFacts(script), { appOrigin: 'https://app.example', siteOrigin: 'https://slatebox.com' })
  assert.equal(ld['@type'], 'Course')
  assert.equal(ld.url, 'https://slatebox.com/courses/black-holes/')
  assert.equal(ld.inLanguage, 'en')
  assert.equal(ld.isAccessibleForFree, true)
  assert.equal(ld.educationalLevel, 'Intermediate')
  assert.deepEqual(ld.teaches, ['How it started', 'Where it went'])
  assert.deepEqual(ld.about, { '@type': 'Thing', name: 'Science' })
  assert.deepEqual(ld.provider, { '@type': 'Organization', name: 'Slatebox', url: 'https://slatebox.com/' })
  assert.deepEqual(ld.creator, { '@type': 'Person', name: 'Ada' })
  assert.deepEqual(ld.hasCourseInstance, { '@type': 'CourseInstance', courseMode: 'online', courseWorkload: 'PT1H45M', url: c.playUrl })
  assert.equal(ld.educationalCredentialAwarded.name, 'Black holes')
  assert.equal(ld.offers.price, 0)
  assert.deepEqual(ld.citation.map((x) => x.url), ['https://example.org/paper', 'https://example.org/quote', 'https://www.youtube.com/watch?v=abc'])
  assert.equal(courseJsonLd({ ...c, minutes: 15 }, {}, {}).hasCourseInstance.courseWorkload, 'PT15M')
  assert.equal(courseJsonLd({ ...c, origin: 'builtin' }, {}, { siteOrigin: 'https://slatebox.com' }).creator['@type'], 'Organization')
  const nasty = jsonLdText({ name: '</script><script>alert(1)</script> & co' })
  assert.ok(!nasty.includes('</script>') && !nasty.includes('<') && !nasty.includes('&'))
  assert.deepEqual(JSON.parse(nasty), { name: '</script><script>alert(1)</script> & co' })
  assert.equal(courseCitations({ steps: Array.from({ length: 30 }, (_, i) => ({ kind: 'artifact', artifact: { url: `https://e.org/${i}`, title: 't' } })) }).length, CATALOG_LIMITS.citations)
  assert.equal(courseCitations({ steps: [{ kind: 'artifact', artifact: { url: 'http://insecure.example', title: 't' } }] }).length, 0)
  assert.equal(courseCanonical('x', { appOrigin: 'https://app.example', siteOrigin: 'https://slatebox.com/' }), 'https://slatebox.com/courses/x/')
  assert.equal(courseCanonical('x', { appOrigin: 'https://sb.acme.test/', siteOrigin: null }), 'https://sb.acme.test/library/x', 'self-hosted: itself')
  assert.equal(llmsLine({ title: 'Black [holes]', url: 'https://slatebox.com/courses/black-holes/', summary: 'Gravity wins.', minutes: 10, topicTitle: 'Science' }), '- [Black holes](https://slatebox.com/courses/black-holes/): Gravity wins. (10 min, Science)')
  const badge = badgeEntry({ _id: 'A'.repeat(24), badge: { name: 'Black holes', color: '#123456' }, course: { title: 'Black holes' }, issuer: 'Ada', issuedAt: new Date(NOW) }, { appOrigin: 'https://app.example' })
  assert.deepEqual([badge.verifyUrl, badge.imageUrl, badge.issuer], [`https://app.example/verify/${'A'.repeat(24)}`, `https://app.example/verify/${'A'.repeat(24)}/badge.png`, 'Ada'])
  assert.equal(badgeEntry({ _id: 'bad id' }), null)
})

// ---- the server's reads -----------------------------------------------------------------------------------------

test('catalog: only listed courses; by topic, shelf or words; paged; a bad topic or cursor is refused', async () => {
  const world = await makeWorld()
  await userCourse(world, { slug: 'black-holes', title: 'Black holes' })
  await userCourse(world, { slug: 'tides', title: 'Tides', course: { topic: 'nature', minutes: 30 } })
  await userCourse(world, { slug: 'secret-link', title: 'Secret link', course: { visibility: 'unlisted' } })
  await userCourse(world, { slug: 'reported', title: 'Reported', course: { reports: { hiddenAt: new Date(NOW) } } })
  await userCourse(world, { slug: 'gone', title: 'Gone', status: 'withdrawn' })
  const all = await world.catalog.catalog(null, {})
  assert.deepEqual(all.courses.map((c) => c.slug).sort(), ['ai-2010-2026', 'black-holes', 'tides'])
  assert.equal(all.total, 3)
  assert.equal(all.topics.find((t) => t.slug === 'science').count, 1)
  assert.deepEqual((await world.catalog.catalog(null, { topic: 'nature' })).courses.map((c) => c.slug), ['tides'])
  assert.deepEqual((await world.catalog.catalog(null, { shelf: 'quick-hits' })).courses.map((c) => c.slug), ['black-holes'])
  assert.deepEqual((await world.catalog.catalog(null, { q: 'tide' })).courses.map((c) => c.slug), ['tides'])
  const first = await world.catalog.catalog(null, { limit: 2 })
  assert.equal(first.courses.length, 2)
  assert.equal(first.next, '2')
  assert.equal((await world.catalog.catalog(null, { limit: 2, cursor: first.next })).courses.length, 1)
  await assert.rejects(world.catalog.catalog(null, { topic: 'astrology' }), (e) => e.status === 400 && e.code === 'invalid_request')
  await assert.rejects(world.catalog.catalog(null, { cursor: 'abc' }), (e) => e.status === 400)
})

test('page: an unlisted course opens by its link but is noindex; a course being checked says so; JSON-LD only when indexable', async () => {
  const world = await makeWorld()
  await userCourse(world, { slug: 'secret-link', title: 'Secret link', course: { visibility: 'unlisted' } })
  await userCourse(world, { slug: 'reported', title: 'Reported', course: { reports: { hiddenAt: new Date(NOW) } } })
  await userCourse(world, { slug: 'black-holes', title: 'Black holes' })
  const ai = await world.catalog.page(null, { slug: 'ai-2010-2026' })
  assert.equal(ai.indexable, true)
  assert.equal(ai.canonical, 'https://slatebox.com/courses/ai-2010-2026/')
  assert.equal(ai.jsonLd['@type'], 'Course')
  assert.ok(ai.teaches.length >= 2 && ai.sources.length > 5)
  const unlisted = await world.catalog.page(null, { slug: 'secret-link' })
  assert.equal(unlisted.course.unlisted, true)
  assert.equal(unlisted.indexable, false)
  assert.equal('jsonLd' in unlisted, false)
  const user = await world.catalog.page(null, { slug: 'black-holes' })
  assert.equal(user.indexable, false, 'public by default, noindex until reviewed')
  assert.equal('jsonLd' in user, false)
  const checked = await world.catalog.page(null, { slug: 'reported' })
  assert.deepEqual(checked, { course: { slug: 'reported' }, beingChecked: true, message: 'This course is being checked.', indexable: false }, 'nothing about itself: not even the title that was reported')
  // the report unit may move a hidden course to status 'hidden' (design §6): still "being checked", never a 404
  await userCourse(world, { slug: 'moved-hidden', title: 'Moved hidden', status: 'hidden', course: { reports: { hiddenAt: new Date(NOW) } } })
  assert.deepEqual(await world.catalog.page(null, { slug: 'moved-hidden' }), { course: { slug: 'moved-hidden' }, beingChecked: true, message: 'This course is being checked.', indexable: false })
  await userCourse(world, { slug: 'withdrawn-one', title: 'Withdrawn', status: 'withdrawn' })
  await assert.rejects(world.catalog.page(null, { slug: 'withdrawn-one' }), (e) => e.status === 404, 'withdrawn by its author: gone')
  await assert.rejects(world.catalog.page(null, { slug: 'nothing-here' }), (e) => e.status === 404 && e.code === 'not_found')
  await assert.rejects(world.catalog.page(null, { slug: '../x' }), (e) => e.status === 400)
  // a self-hosted server names itself
  const selfHosted = createPublicCatalog({ ...world, scenes: SCENES, appOrigin: () => 'https://sb.acme.test', siteOrigin: () => null, now: () => NOW, cacheMs: 0 })
  assert.equal((await selfHosted.page(null, { slug: 'ai-2010-2026' })).canonical, 'https://sb.acme.test/library/ai-2010-2026')
})

test('export: indexable courses only, each with its canonical address and llms line', async () => {
  const world = await makeWorld()
  await userCourse(world, { slug: 'black-holes', title: 'Black holes' })
  await userCourse(world, { slug: 'reviewed', title: 'Reviewed', course: { indexable: true } })
  await userCourse(world, { slug: 'secret-link', title: 'Secret link', course: { visibility: 'unlisted', indexable: true } })
  const out = await world.catalog.exportPage(null, {})
  assert.deepEqual(out.courses.map((c) => c.slug), ['ai-2010-2026', 'reviewed'], 'oldest first; noindex and unlisted left out')
  assert.equal(out.total, 2)
  assert.equal(out.courses[1].url, 'https://slatebox.com/courses/reviewed/')
  assert.equal(out.courses[1].appUrl, 'https://app.example/library/reviewed')
  assert.match(out.courses[1].llms, /^- \[Reviewed\]\(https:\/\/slatebox\.com\/courses\/reviewed\/\): Reviewed in a few minutes\. \(10 min, Science\)$/)
  for (const c of out.courses) for (const key of ['title', 'summary', 'minutes', 'topic', 'url', 'publishedAt', 'ogImage']) assert.ok(key in c, key)
})

test('shelves: public shelves for a visitor; a learner also gets Continue learning and Badges earned, a guest no badges', async () => {
  const world = await makeWorld()
  const holes = await userCourse(world, { slug: 'black-holes', title: 'Black holes' })
  const tides = await userCourse(world, { slug: 'tides', title: 'Tides', course: { topic: 'nature' } })
  const ai = (await world.items.findOne({ slug: 'ai-2010-2026' }))._id
  // this week's learners: three on Black holes, one finishing it; one on Tides
  for (const who of ['u1', 'u2', 'u3']) await world.enrollments.insertOne({ _id: `lib:${holes}:${who}`, itemId: holes, learner: `user:${who}`, userId: who, startedAt: new Date(NOW - DAY), updatedAt: new Date(NOW - DAY), seen: [] })
  await world.progress.insertOne({ _id: `lib:${holes}:u1`, projectId: `lib:${holes}`, completedAt: new Date(NOW - DAY / 2) })
  await world.enrollments.insertOne({ _id: `lib:${tides}:u9`, itemId: tides, learner: 'user:u9', userId: 'u9', startedAt: new Date(NOW - 6 * DAY), updatedAt: new Date(NOW - 6 * DAY), seen: [] })
  // the learner: AI course in progress, Black holes finished 4 days ago (its first recall due), a badge
  // (a course IS a slate: the enrollment's seen list holds the script steps opened and the tour stops passed)
  const aiSteps = LIBRARY_COURSES.find((c) => c.slug === 'ai-2010-2026').script.steps
  await world.enrollments.insertOne({ _id: `lib:${ai}:me`, itemId: ai, learner: 'user:me', userId: 'me', startedAt: new Date(NOW - 2 * DAY), updatedAt: new Date(NOW - DAY), seen: [aiSteps[0].id, aiSteps[1].id, 'overview-stop'], at: aiSteps[1].id, atStep: aiSteps[1].id })
  await world.enrollments.insertOne({ _id: `lib:${holes}:me`, itemId: holes, learner: 'user:me', userId: 'me', startedAt: new Date(NOW - 5 * DAY), updatedAt: new Date(NOW - 4 * DAY), seen: [] })
  await world.progress.insertOne({ _id: `lib:${holes}:me`, projectId: `lib:${holes}`, completedAt: new Date(NOW - 4 * DAY) })
  await world.certificates.insertOne({ _id: 'C'.repeat(24), learner: { userId: 'me', name: 'Me' }, course: { projectId: `lib:${holes}`, title: 'Black holes' }, badge: { name: 'Black holes', color: '#aa3355' }, issuer: 'Ada Lovelace', issuedAt: new Date(NOW - 4 * DAY) })
  await world.certificates.insertOne({ _id: 'R'.repeat(24), learner: { userId: 'me', name: 'Me' }, course: { projectId: 'p1', title: 'Old' }, badge: { name: 'Old' }, issuer: 'X', issuedAt: new Date(NOW - 9 * DAY), revokedAt: new Date(NOW) })
  // moved to its holder's own account: its check page no longer shows it here
  await world.certificates.insertOne({ _id: 'M'.repeat(24), learner: { userId: 'me', name: 'Me' }, course: { projectId: 'p2', title: 'Moved' }, badge: { name: 'Moved' }, issuer: 'X', issuedAt: new Date(NOW - 9 * DAY), movedAway: new Date(NOW) })
  await world.ratings.insertOne({ itemId: tides, stars: 5, at: new Date(NOW - DAY) })
  // a guest farm: guests finishing and rating Tides 5 stars lift nothing (only a signed-in person's completion or rating counts)
  for (const g of ['g7', 'g8', 'g9']) {
    await world.progress.insertOne({ _id: `lib:${tides}:${g}`, projectId: `lib:${tides}`, userId: null, guestId: g, completedAt: new Date(NOW - DAY / 4) })
    await world.ratings.insertOne({ _id: `${tides}:guest:${g}`, itemId: tides, learner: `guest:${g}`, userId: null, guestId: g, stars: 5, at: new Date(NOW - DAY / 4) })
  }

  // and guests starting it: only the newest trendingGuestStarts (3) count, so 50 made guests never outrun three real
  // learners and a completion
  for (let i = 0; i < 50; i += 1) await world.enrollments.insertOne({ _id: `lib:${tides}:gs${i}`, itemId: tides, learner: `guest:gs${i}`, userId: null, guestId: `gs${i}`, startedAt: new Date(NOW - DAY / 4), updatedAt: new Date(NOW - DAY / 4), seen: [] })

  const visitor = await world.catalog.shelves(null)
  assert.equal('continue' in visitor, false)
  assert.equal('badges' in visitor, false)
  const trending = visitor.shelves.find((s) => s.id === 'trending').courses
  assert.deepEqual(trending.map((c) => c.slug), ['black-holes', 'tides', 'ai-2010-2026'], 'the counted week decides the order')
  assert.ok(trending[0].trending > trending[1].trending)
  const guestLift = trendingScore({ enrollments: Array(3).fill(new Date(NOW - DAY / 4)) }, { now: NOW })
  const tidesOwn = trendingScore({ enrollments: [new Date(NOW - 6 * DAY)], ratings: [{ stars: 5, at: new Date(NOW - DAY) }] }, { now: NOW })
  assert.ok(Math.abs(trending[1].trending - (tidesOwn + guestLift)) < 0.002, 'exactly 3 guest starts counted, of 50')

  // the recall store (courses.recall) is the one source of a recall's day: without it, no recall is offered
  const noRecalls = await world.catalog.shelves({ kind: 'person', userId: 'me' })
  assert.deepEqual(noRecalls.continue.map((e) => e.course.slug), ['ai-2010-2026'], 'no recall store: a finished course has nothing to continue')
  // u08's shape: { recalls: [{ itemId, due: { day, dueAt } | null, nextAt }] }, only the learner's own
  const asked = []
  const withRecalls = createPublicCatalog({
    ...world, scenes: SCENES, appOrigin: () => 'https://app.example', siteOrigin: () => 'https://slatebox.com', now: () => NOW, cacheMs: 0,
    recalls: async (principal) => {
      asked.push(principal.userId)
      return { recalls: principal.userId === 'me' ? [{ itemId: holes, due: { day: 3, dueAt: new Date(NOW - DAY).toISOString() }, nextAt: null }] : [] }
    },
  })
  const mine = await withRecalls.shelves({ kind: 'person', userId: 'me' })
  assert.deepEqual(asked, ['me'], 'asked for the caller only')
  assert.deepEqual(mine.continue.map((e) => e.course.slug), ['black-holes', 'ai-2010-2026'], 'the recall due first')
  assert.deepEqual(mine.continue[0].recall, { round: 1, dueAt: new Date(NOW - DAY).toISOString(), due: true })
  assert.equal('continue' in (await withRecalls.shelves(null)), false, 'a visitor: no recall store call, no shelf')
  assert.deepEqual(asked, ['me'])
  const broken = createPublicCatalog({ ...world, scenes: SCENES, appOrigin: () => 'https://app.example', now: () => NOW, cacheMs: 0, recalls: async () => { throw new Error('down') } })
  assert.deepEqual((await broken.shelves({ kind: 'person', userId: 'me' })).continue.map((e) => e.course.slug), ['ai-2010-2026'], 'a recall store that fails offers no recall, the shelf still loads')
  assert.equal(mine.continue[0].recall.due, true)
  assert.equal(mine.continue[1].finished, false)
  assert.ok(mine.continue[1].percent > 0)
  assert.equal(mine.continue[1].percent, Math.round((2 / aiSteps.length) * 100), 'two script steps seen; a tour stop is not a step')
  assert.equal(mine.continue[1].resume, `/library/ai-2010-2026/play?step=${encodeURIComponent(aiSteps[1].id)}`, 'back in at the stop they left')
  assert.equal(typeof mine.continue[1].place?.text, 'string', 'the era and stop they left, in words')
  assert.equal(mine.continue[0].resume, null, 'a finished course goes to its page (the recall), not the player')
  assert.deepEqual(mine.badges.map((b) => b.certificateId), ['C'.repeat(24)], 'a revoked certificate is not a badge, nor one that moved away')
  assert.equal(mine.badges[0].issuer, 'Ada Lovelace')

  await world.enrollments.insertOne({ _id: `lib:${ai}:g1`, itemId: ai, learner: 'guest:g1', guestId: 'g1', startedAt: new Date(NOW - DAY), updatedAt: new Date(NOW - DAY), seen: [] })
  const guest = await world.catalog.shelves({ kind: 'guest', userId: 'g1' })
  assert.deepEqual(guest.continue.map((e) => e.course.slug), ['ai-2010-2026'])
  assert.deepEqual(guest.badges, [], 'a guest\'s certificate waits for a saved account')

  // the snapshot: a course published since is seen once the minute is up
  let clock = NOW
  const cached = createPublicCatalog({ ...world, scenes: SCENES, appOrigin: () => 'https://app.example', now: () => clock, cacheMs: 60_000 })
  const before = (await cached.catalog(null, {})).total
  await userCourse(world, { slug: 'late', title: 'Late' })
  assert.equal((await cached.catalog(null, {})).total, before)
  clock += 61_000
  assert.equal((await cached.catalog(null, {})).total, before + 1)
  assert.equal((await cached.forPicture('late')).card.slug, 'late')
  assert.equal(await cached.forPicture('no-such'), null)
  assert.equal(await cached.forPicture('../etc'), null)
})

test('fresh: a course hidden, unpublished or republished inside the snapshot\'s minute is never served from it; one just published opens at once', async () => {
  const world = await makeWorld()
  const id = await userCourse(world, { slug: 'black-holes', title: 'Black holes' })
  const clock = NOW
  const cached = createPublicCatalog({ ...world, scenes: SCENES, appOrigin: () => 'https://app.example', siteOrigin: () => 'https://slatebox.com', now: () => clock, cacheMs: 60_000 })
  assert.equal((await cached.page(null, { slug: 'black-holes' })).course.slug, 'black-holes')
  // published a moment ago: its link works at once (the author shares it straight away)
  await userCourse(world, { slug: 'just-now', title: 'Just now' })
  assert.equal((await cached.page(null, { slug: 'just-now' })).course.title, 'Just now')
  assert.equal((await cached.forPicture('just-now')).card.slug, 'just-now')
  // republished: the new version, not the snapshot's
  await world.versions.insertOne({ _id: `${id}:2`, itemId: id, n: 2, content: { kind: 'course', course: { title: 'Black holes', path: [] }, script: userScript('Black holes', { scene: 'learning' }) } })
  await world.items.updateOne({ _id: id }, { $set: { publishedVersion: 2 } })
  assert.equal((await cached.page(null, { slug: 'black-holes' })).course.version, 2)
  // an administrator takes it off the index: no JSON-LD from the minute-old snapshot
  await world.items.updateOne({ _id: id }, { $set: { 'course.indexable': true } })
  assert.equal((await cached.page(null, { slug: 'black-holes' })).indexable, true)
  await world.items.updateOne({ _id: id }, { $set: { 'course.indexable': false } })
  const off = await cached.page(null, { slug: 'black-holes' })
  assert.equal(off.indexable, false)
  assert.equal(off.course.indexable, false)
  assert.equal('jsonLd' in off, false)
  // hidden after reports: the page says so at once, the picture is gone
  await world.items.updateOne({ _id: id }, { $set: { 'course.reports': { hiddenAt: new Date(NOW) } } })
  assert.deepEqual(await cached.page(null, { slug: 'black-holes' }), { course: { slug: 'black-holes' }, beingChecked: true, message: 'This course is being checked.', indexable: false })
  assert.equal(await cached.forPicture('black-holes'), null)
  // withdrawn: gone at once
  await world.items.updateOne({ slug: 'just-now' }, { $set: { status: 'withdrawn' } })
  await assert.rejects(cached.page(null, { slug: 'just-now' }), (e) => e.status === 404)
  assert.equal(await cached.forPicture('just-now'), null)
})

test('author: a person\'s name that claims Slatebox or an authority never shows as the author; llms lines carry no link of a person\'s', async () => {
  const user = { kind: 'course', origin: 'user' }
  assert.equal(courseAuthor({ ...user, authorName: 'Ada Lovelace' }), 'Ada Lovelace')
  for (const name of ['Slatebox', 'Slatebox Team', 'S1atebox', 'Slate box', 'The official guide', 'Accredited Academy']) {
    assert.equal(courseAuthor({ ...user, authorName: name }), 'A Slatebox member', name)
  }
  assert.equal(courseAuthor({ ...user, authorName: '' }), 'A Slatebox member')
  assert.equal(courseAuthor({ kind: 'course', origin: 'builtin', authorName: 'whoever' }), 'Slatebox')
  const world = await makeWorld()
  await userCourse(world, { slug: 'fake', title: 'Fake', authorName: 'Slatebox Staff', course: { indexable: true } })
  const page = await world.catalog.page(null, { slug: 'fake' })
  assert.equal(page.course.author, 'A Slatebox member')
  assert.deepEqual(page.jsonLd.creator, { '@type': 'Person', name: 'A Slatebox member' })
  assert.match(libraryItemHead(await world.items.findOne({ slug: 'fake' }), { appOrigin: 'https://app.slatebox.com', siteOrigin: 'https://slatebox.com', coursePage: page }), /<meta name="author" content="A Slatebox member">/)
  const line = llmsLine({ title: 'Free [money](https://spam.example)', url: 'https://slatebox.com/courses/free/', summary: 'Visit [here](https://spam.example/x) or www.spam.example now <b>', minutes: 5, topicTitle: 'Money' })
  assert.equal(line, '- [Free money](https://slatebox.com/courses/free/): Visit here or now b (5 min, Money)')
  assert.doesNotMatch(line.split('): ')[1], /https?:|www\.|\]\(/)
})

// ---- the course page's head ---------------------------------------------------------------------------------------

test('a course page\'s head: canonical on the site (Cloud) or itself (self-host), the share picture, noindex unless indexable, JSON-LD only then', async () => {
  const world = await makeWorld()
  await userCourse(world, { slug: 'black-holes', title: 'Black holes' })
  await userCourse(world, { slug: 'reported', title: 'Reported', course: { reports: { hiddenAt: new Date(NOW) } } })
  const ai = await world.items.findOne({ slug: 'ai-2010-2026' })
  const user = await world.items.findOne({ slug: 'black-holes' })
  const cloud = { appOrigin: 'https://app.slatebox.com', siteOrigin: 'https://slatebox.com' }
  const aiHead = libraryItemHead(ai, { ...cloud, coursePage: await world.catalog.page(null, { slug: 'ai-2010-2026' }) })
  assert.match(aiHead, /<link rel="canonical" href="https:\/\/slatebox\.com\/courses\/ai-2010-2026\/">/)
  assert.doesNotMatch(aiHead, /noindex/)
  assert.match(aiHead, /<meta property="og:image" content="https:\/\/app\.slatebox\.com\/library\/ai-2010-2026\/og\.png\?v=\d+">/)
  assert.match(aiHead, /<meta property="og:image:width" content="1200">/)
  assert.match(aiHead, /<meta name="twitter:card" content="summary_large_image">/)
  assert.match(aiHead, /<script type="application\/ld\+json">\{"@context":"https:\/\/schema\.org","@type":"Course"/)
  const userHead = libraryItemHead(user, { ...cloud, coursePage: await world.catalog.page(null, { slug: 'black-holes' }) })
  assert.match(userHead, /<meta name="robots" content="noindex">/)
  assert.doesNotMatch(userHead, /ld\+json/)
  // the site builds pages only for indexable courses, so a course not yet indexed is canonical on the app (u06 rule)
  assert.match(userHead, /<link rel="canonical" href="https:\/\/app\.slatebox\.com\/library\/black-holes">/)
  const indexedUser = { ...user, course: { ...user.course, indexable: true } }
  // Restated (owner 2026-12-06): the site keeps pages for Slatebox's own courses only, so a person's course, indexed or
  // not, is canonical on the app
  assert.match(libraryItemHead(indexedUser, cloud), /<link rel="canonical" href="https:\/\/app\.slatebox\.com\/library\/black-holes">/)
  assert.doesNotMatch(libraryItemHead(indexedUser, cloud), /noindex/)
  assert.match(libraryItemHead({ ...indexedUser, course: { ...indexedUser.course, reports: { open: 1 } } }, cloud), /noindex/, 'open reports keep it out of search engines')
  const selfHosted = libraryItemHead(ai, { appOrigin: 'https://sb.acme.test', siteOrigin: null, coursePage: null })
  assert.match(selfHosted, /<link rel="canonical" href="https:\/\/sb\.acme\.test\/library\/ai-2010-2026">/)
  assert.equal(libraryItemHead(await world.items.findOne({ slug: 'reported' }), cloud), '<meta name="robots" content="noindex">', 'being checked: nothing about itself')
  assert.equal(libraryItemHead({ ...user, status: 'withdrawn' }, cloud), '<meta name="robots" content="noindex">')
  const hostile = libraryItemHead({ ...user, title: '"><script>x</script>', summary: '<b>' }, cloud)
  assert.ok(!hostile.includes('<script>x') && !hostile.includes('<b>'), 'a title a person typed stays text')
  assert.equal(coursesAppHead('/courses'), '<meta name="robots" content="noindex">')
  assert.equal(coursesAppHead('/courses/new?topic=x'), '<meta name="robots" content="noindex">')
  assert.equal(coursesAppHead('/coursesx'), '')
  assert.equal(coursesAppHead('/library/ai-2010-2026'), '')
  // a component's head: the gallery's canonical when the site has built its page (its manifest lists it), else its own
  const retro = { slug: 'retro', status: 'published', kind: 'component', origin: 'builtin', title: 'Retro', summary: '' }
  assert.match(libraryItemHead(retro, { ...cloud, siteSlugs: new Set(['retro']) }), /<link rel="canonical" href="https:\/\/slatebox\.com\/gallery\/retro\/">/)
  assert.match(libraryItemHead(retro, cloud), /<link rel="canonical" href="https:\/\/app\.slatebox\.com\/library\/retro">/)
})

// ---- the /courses page's words and address ------------------------------------------------------------------------

test('the /courses page: its filters live in the address; topic chips list only topics with courses', () => {
  assert.deepEqual(readCatalogQuery('?topic=science&shelf=quick-hits&q=%20black%20holes%20'), { topic: 'science', shelf: 'quick-hits', q: 'black holes' })
  assert.deepEqual(readCatalogQuery('?topic=astrology&shelf=bogus'), { topic: null, shelf: null, q: '' }, 'unknown filters are dropped')
  assert.equal(catalogQuery({ topic: 'science', q: 'a b' }), '?topic=science&q=a+b')
  assert.equal(catalogQuery({}), '')
  assert.equal(isFiltered({ topic: null, shelf: null, q: '' }), false)
  assert.deepEqual(catalogInput({ topic: 'ai', shelf: null, q: '' }, '24'), { topic: 'ai', cursor: '24' })
  assert.equal(filteredHeading({ shelf: 'quick-hits' }), 'Quick hits')
  assert.equal(filteredHeading({ shelf: 'topic:money' }), 'Money and personal finance')
  assert.equal(filteredHeading({ q: 'tides' }), 'Courses matching “tides”')
  assert.equal(emptyFiltered({ q: 'x' }), 'No course matches “x”.')
  assert.deepEqual(topicChips([{ slug: 'science', count: 2 }, { slug: 'ai', count: 0 }]).map((c) => c.label), ['All', 'Science'])
})

test('the page and its parts: no dead controls, US spelling, plain words; routes and noindex wired', () => {
  const files = ['web/app/imports/ui/pages/Courses.jsx', ...['CourseCard', 'Shelf', 'TopicChips', 'ContinueLearning', 'BadgesEarned'].map((n) => `web/app/imports/ui/components/learn/catalog/${n}.jsx`), 'web/app/imports/ui/components/learn/catalog/catalogCopy.mjs']
  for (const file of files) {
    const text = read(file)
    for (const word of ['colour', 'favourite', 'organis', 'catalogue', 'licence', 'centre']) assert.ok(!text.toLowerCase().includes(word), `${file}: ${word}`)
    assert.ok(!/href="#"|onClick=\{\(\) => \{\}\}|disabled\s*\/>/.test(text), `${file}: a control that does nothing`)
    assert.ok(!/\bAI-(powered|generated)\b/.test(text), file)
  }
  const page = read('web/app/imports/ui/pages/Courses.jsx')
  assert.match(page, /<AppPage/, 'the page sits in AppPage like every page')
  assert.doesNotMatch(page, /\/courses\/new/, 'no link to the builder until it ships')
  const routes = read('web/app/imports/ui/SBRoutes.jsx')
  assert.match(routes, /<Route path="\/courses" element=\{<Courses \/>\} \/>/)
  // /c/<slug> is the server's alone (a 301 for a published item); inside the app /c/* is the class link (ClassJoin)
  assert.doesNotMatch(routes, /<Route path="\/c\/:slug"/)
  assert.match(read('web/app/server/startup.js'), /coursesAppHead\(pathname\)/)
  assert.match(read('web/app/server/actions/mount.js'), /deps\.publicCatalog = publicCatalog/)
  assert.match(read('web/app/server/actions/mount.js'), /mountPublicCourseRoutes\(app\)/)
})

// ---- the actions' contract ----------------------------------------------------------------------------------------

test('courses.* actions: open to visitors, HTTP routes for the site\'s proxy (specific before /courses/{slug}), a typed tool each', async () => {
  const byId = Object.fromEntries(coursesActions.map((a) => [a.id, a]))
  assert.deepEqual(Object.keys(byId), ['courses.catalog', 'courses.shelves', 'courses.export', 'courses.page'])
  assert.deepEqual(coursesActions.map((a) => a.mounts.http.path), ['/courses', '/courses/shelves', '/courses/export', '/courses/{slug}'])
  for (const action of coursesActions) {
    assert.equal(action.kind, 'read')
    assert.ok(action.principals.includes('visitor'), action.id)
    assert.equal(action.input.additionalProperties, false)
  }
  assert.ok(!byId['courses.export'].mounts.ddp, 'the export is for the site and agents: HTTP, not the app page')
  assert.deepEqual(['courses.catalog', 'courses.shelves', 'courses.export', 'courses.page'].map((id) => byId[id].tool?.name), ['list_public_courses', 'list_course_shelves', 'export_indexable_courses', 'get_public_course'])
  assert.equal(byId['courses.shelves'].mounts.ddp, true)
  await assert.rejects(async () => byId['courses.catalog'].handler({ kind: 'visitor' }, {}, { deps: {} }), (e) => e.status === 501 && e.code === 'not_available')
  // through the registry: the routes are in the app's contract, in the order that keeps /courses/shelves from {slug}
  const registry = createAppRegistry()
  const order = registry.list().map((a) => a.id)
  for (const id of Object.keys(byId)) assert.equal(registry.get(id)?.id, id)
  assert.ok(order.indexOf('courses.shelves') < order.indexOf('courses.page') && order.indexOf('courses.export') < order.indexOf('courses.page'))
  const world = await makeWorld()
  const out = await byId['courses.page'].handler({ kind: 'visitor' }, { slug: 'ai-2010-2026' }, { deps: { publicCatalog: world.catalog } })
  assert.equal(out.course.slug, 'ai-2010-2026')
})

// ---- a course IS a slate (course-slate design) --------------------------------------------------------------------

test("a course IS a slate: a card counts its compiled tour stops (the course bar's steps), never an answer or a slate", async () => {
  const world = await makeWorld()
  const id = await userCourse(world, { slug: 'compiled-one', title: 'Compiled one' })
  const script = userScript('Compiled one')
  const version = await world.versions.findOne({ _id: `${id}:1` })
  // published as slates: the version records its slates and its tour's stop count (course-pack.mjs compiledRecord)
  await world.versions.updateOne({ _id: `${id}:1` }, { $set: { compiled: { v: 1, root: 'k0', rootSlateId: 'S1', presentationId: 'P1', slates: [{ key: 'k0', slateId: 'S1' }], split: 'none', stops: script.steps.length + 3 } } })
  const page = await world.catalog.page(null, { slug: 'compiled-one' })
  assert.equal(page.course.steps, script.steps.length + 3, 'the stops the learner walks through')
  assert.equal(page.course.playUrl, 'https://app.example/library/compiled-one/play', "played in the course slate's learn mode")
  const slim = slimContent(version.content, { stops: 7, slates: [{ slateId: 'S1' }], rootSlateId: 'S1' })
  assert.equal(slim.stops, 7)
  assert.equal(JSON.stringify(slim).includes('S1'), false, 'the catalog keeps no slate address')
  assert.equal(slimContent(version.content).stops, undefined, 'not yet published as slates: the script steps count')
  assert.equal(courseCard({ _id: 'x', slug: 'x', title: 'X', publishedVersion: 1 }, { content: { ...slimContent(version.content), stops: 0 } }).steps, script.steps.length)
})

test("Continue learning takes how far and where from the course slate's player (learn.mine), so the two never disagree", async () => {
  const world = await makeWorld()
  const ai = (await world.items.findOne({ slug: 'ai-2010-2026' }))._id
  await world.enrollments.insertOne({ _id: `lib:${ai}:me`, itemId: ai, learner: 'user:me', userId: 'me', startedAt: new Date(NOW - DAY), updatedAt: new Date(NOW - DAY), seen: [], at: 'stale' })
  const asked = []
  const catalog = createPublicCatalog({
    ...world, scenes: SCENES, appOrigin: () => 'https://app.example', now: () => NOW, cacheMs: 0,
    places: async (principal) => {
      asked.push(principal.userId)
      return { courses: [{ itemId: ai, percent: 40, at: 'drill-3', atStep: 'ex-alexnet', place: { text: 'Deep learning · AlexNet', era: { title: 'Deep learning' }, palette: { bg: '#111111' } } }] }
    },
  })
  const mine = await catalog.shelves({ kind: 'person', userId: 'me' })
  assert.deepEqual(asked, ['me'])
  const [entry] = mine.continue
  assert.equal(entry.percent, 40)
  assert.deepEqual(entry.place, { text: 'Deep learning · AlexNet', era: 'Deep learning', palette: { bg: '#111111' } })
  assert.equal(entry.resume, '/library/ai-2010-2026/play?step=ex-alexnet', 'the script step the stop stands for')
  assert.equal(continueHref(entry), entry.resume)
  assert.equal('script' in entry, false, 'a Continue entry carries no script')
  // the player's store down: the enrollment's own stop, and no place it cannot name
  const down = createPublicCatalog({ ...world, scenes: SCENES, appOrigin: () => 'https://app.example', now: () => NOW, cacheMs: 0, places: async () => { throw new Error('down') } })
  const [fallback] = (await down.shelves({ kind: 'person', userId: 'me' })).continue
  assert.equal(fallback.percent, 0)
  assert.equal(fallback.resume, '/library/ai-2010-2026/play?step=stale')
  assert.equal(fallback.place, null, 'a stop the script does not hold is not named')
  // a stop id that is not one is never put in an address
  assert.equal(continueLearning([{ card: { slug: 'a-b' }, at: 'x"><script>', startedAt: new Date(NOW) }], { now: NOW })[0].resume, '/library/a-b/play')
})
