// Presentations and infographics publish as public courses do (owner 2026-12-06): public at once (the library under
// New, /api/v1/library, their own page), noindex for search engines and agents until an administrator indexes or
// staff-picks them; one that fails a check, or has a credit or author issue, is link only and in review. Administrators
// decide with library.review.feature (index, staff_pick, unindex, hide, restore, list, keep_link_only), and may still
// open and refine one in review with the agent before approving it into the library. Smart components and slates keep
// the approve-first queue.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { makeExecWorld } from './exec-test-world.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { REMOTE_WORK } from './infographic-compile-fixtures.mjs'
import { OPEN_PUBLISH_FORMATS, OPEN_PUBLISH_KINDS, isIndexedItem, opensAtOnce } from '../web/app/imports/api/common/library-model.mjs'
import { provenanceRecord } from '../web/app/imports/api/common/infographics/model.mjs'
import { openPublishChecks } from '../web/app/server/library/open-publish.mjs'
import { libraryItemHead, courseHead } from '../web/app/server/library/item-meta.mjs'
import { MINE_LINE, takeBackWords, KIND_FILTERS, QUEUE_TABS, QUEUE_CARD_STATES, QUEUE_CARD_FINE, authorActions, authorStatus, groupMine, canPublishAgain, publishFormatFor, publishLineFor, publishWordsFor, publishedWords, publishesAtOnce, queueCardLine } from '../web/app/imports/ui/components/library/libraryCopy.mjs'
import { queueCourseActions } from '../web/app/imports/ui/components/learn/coursePage/courseModeration.mjs'
import { readFileSync } from 'node:fs'
import { createPresentationOg, pathBox } from '../web/app/server/library/presentation-og.mjs'
import { createInfographicOg } from '../web/app/server/library/infographic-og.mjs'

const visitor = { kind: 'visitor', userId: null, scopes: [] }
const DECK = { _id: 'deck1', userId: 'owner', name: 'Welcome tour', viewpoints: [{ nodeIds: ['welcome'] }, { nodeIds: ['second'] }], direction: { steps: [{}, {}] }, showNarrative: false, isPublished: true, isPublic: true }
const record = () => provenanceRecord({ content: structuredClone(REMOTE_WORK), look: { styleId: 'editorial', layout: 'stack', frame: 'portrait' } })

async function setup(t) {
  const decks = new Map([['demo:owner', DECK], ['demo:published', DECK]])
  const world = makeExecWorld({
    library: {
      infographics: () => true,
      latestPresentation: async (shareId, userId) => decks.get(`${shareId}:${userId}`) || null,
      publishedPresentation: async (shareId) => decks.get(`${shareId}:published`) || null,
      copyPresentation: async () => {},
    },
  })
  t.after(() => world.close())
  await world.libraryReady
  world.slates.push({ _id: 'slate-ig', shareId: 'remote', userId: 'owner', lastSaved: 1000, options: { name: 'State of Remote Work', description: '', containerStyle: {}, infographic: record() },
    nodes: [{ options: { id: 'ig-model--stat-0', text: '62%', xPos: 0, yPos: 0, width: 200, height: 120 }, relationships: { associations: [] } }] })
  const person = (userId) => principalFromUser(world.users.docs.find((user) => user._id === userId) || { _id: userId }, API_TOKEN_SCOPES)
  const run = (principal, id, input, options) => world.registry.run(principal, id, input, { confirmed: true, ...options }).then((result) => result.body)
  return { world, person, run }
}

test('a presentation that passes the checks is public at once: under New, in /api/v1/library, noindex until an administrator indexes it', async (t) => {
  const env = await setup(t)
  const sent = await env.run(env.person('owner'), 'library.submit', { kind: 'presentation', shareId: 'demo', title: 'Welcome tour', summary: 'A two-step tour of the demo slate' })
  assert.deepEqual([sent.status, sent.reviewStatus, sent.listing.state], ['published', 'auto_published', 'listed'])
  assert.match(sent.listing.words, /under New/)
  // In the library at once (new first), marked not indexed, origin user; over HTTP too, as the marketing site reads it.
  const listed = await env.run(visitor, 'library.list', { kind: 'presentation', origin: 'user' })
  const card = listed.items.find((item) => item.id === sent.itemId)
  assert.ok(card, 'listed under New at once')
  assert.deepEqual([card.origin, card.indexed, card.listing.catalog, card.listing.indexable], ['user', false, 'listed', false])
  const call = await env.world.serve(t)
  const http = await call('/api/v1/library?kind=presentation')
  const row = http.body.items.find((item) => item.id === sent.itemId)
  assert.deepEqual([http.status, row.origin, row.indexed], [200, 'user', false])
  // Built-in items say they are indexed.
  const builtin = (await env.run(visitor, 'library.list', { origin: 'builtin' })).items[0]
  assert.equal(builtin.indexed, true)
  // Not in the indexed export (what the public gallery and agents index) until an administrator indexes it.
  const before = await env.run(visitor, 'library.export', { kind: 'presentation' })
  assert.ok(!before.items.some((item) => item.id === sent.itemId))
  // It waits under New in the queue, with the decisions a course has.
  const fresh = await env.run(env.person('admin'), 'library.review.queue', { status: 'auto_published' })
  const queued = fresh.items.find((item) => item.id === sent.itemId)
  assert.ok(queued, 'in the New tab')
  assert.deepEqual(queueCourseActions(queued).map((entry) => entry.action), ['index', 'staff_pick', 'hide'])
  // Its page is noindex, nofollow, its canonical the app's own (a person's item has no page on the site).
  const raw = env.world.library.items.docs.find((item) => item._id === sent.itemId)
  const head = libraryItemHead(raw, { appOrigin: 'https://app.test', siteOrigin: 'https://site.test' })
  assert.match(head, /<meta name="robots" content="noindex, nofollow">/)
  assert.match(head, /<link rel="canonical" href="https:\/\/app\.test\/library\//)
  // index: indexed, in the export, its page indexable; it leaves New.
  const indexed = await env.run(env.person('admin'), 'library.review.feature', { itemId: sent.itemId, action: 'index' })
  assert.deepEqual([indexed.listing.indexable, indexed.reviewStatus], [true, null])
  assert.equal((await env.run(visitor, 'library.get', { itemId: sent.itemId })).item.indexed, true)
  assert.ok((await env.run(visitor, 'library.export', { kind: 'presentation' })).items.some((item) => item.id === sent.itemId))
  assert.doesNotMatch(libraryItemHead(env.world.library.items.docs.find((item) => item._id === sent.itemId), { appOrigin: 'https://app.test', siteOrigin: 'https://site.test' }), /noindex/)
  assert.ok(!(await env.run(env.person('admin'), 'library.review.queue', { status: 'auto_published' })).items.some((item) => item.id === sent.itemId))
  // hide: out of the library and its page says it is being checked; restore: back.
  const hidden = await env.run(env.person('admin'), 'library.review.feature', { itemId: sent.itemId, action: 'hide', message: 'Checking a report' })
  assert.deepEqual([hidden.status, hidden.listing.indexable], ['hidden', false])
  assert.ok(!(await env.run(visitor, 'library.list', { kind: 'presentation' })).items.some((item) => item.id === sent.itemId))
  await assert.rejects(env.run(visitor, 'library.get', { itemId: sent.itemId }), { status: 423, code: 'item_checking' })
  assert.ok((await env.run(env.person('admin'), 'library.review.queue', { status: 'reported' })).items.some((item) => item.id === sent.itemId))
  const restored = await env.run(env.person('admin'), 'library.review.feature', { itemId: sent.itemId, action: 'restore' })
  assert.equal(restored.status, 'published')
  assert.ok((await env.run(visitor, 'library.list', { kind: 'presentation' })).items.some((item) => item.id === sent.itemId))
  // staff_pick, then unindex.
  assert.equal((await env.run(env.person('admin'), 'library.review.feature', { itemId: sent.itemId, action: 'staff_pick' })).listing.staffPick, true)
  const unindexed = await env.run(env.person('admin'), 'library.review.feature', { itemId: sent.itemId, action: 'unindex' })
  assert.deepEqual([unindexed.listing.indexable, unindexed.listing.staffPick], [false, false])
  // Only an administrator decides.
  await assert.rejects(env.run(env.person('other'), 'library.review.feature', { itemId: sent.itemId, action: 'index' }), { status: 403 })
})

test('one that misses a check is published link only, in review: listed by an administrator after refining it, or kept link only', async (t) => {
  const env = await setup(t)
  const sent = await env.run(env.person('owner'), 'library.submit', { kind: 'presentation', shareId: 'demo', title: 'Welcome tour', summary: 'Questions? Write to ada@example.com' })
  assert.deepEqual([sent.status, sent.listing.state], ['published', 'in_review'])
  assert.ok(sent.listing.notes.some((note) => /email address/.test(note)))
  // Link only: anyone with the link opens it; the library does not list it, the export never has it.
  assert.equal((await env.run(visitor, 'library.get', { itemId: sent.itemId })).item.listing.visibility, 'unlisted')
  assert.ok(!(await env.run(visitor, 'library.list', {})).items.some((item) => item.id === sent.itemId))
  assert.ok(!(await env.run(visitor, 'library.export', {})).items.some((item) => item.id === sent.itemId))
  // It waits in Catalog requests and in Waiting (to open and refine with the agent first).
  const requests = await env.run(env.person('admin'), 'library.review.queue', { status: 'catalog_review' })
  const queued = requests.items.find((item) => item.id === sent.itemId)
  assert.ok(queued.moderation.catalogRequest.notes.length > 0)
  assert.deepEqual(queueCourseActions(queued).map((entry) => entry.action), ['list', 'keep_link_only', 'hide'])
  assert.ok((await env.run(env.person('admin'), 'library.review.queue', {})).items.some((item) => item.id === sent.itemId))
  // index is refused while it is link only.
  await assert.rejects(env.run(env.person('admin'), 'library.review.feature', { itemId: sent.itemId, action: 'index' }), { status: 409, code: 'unlisted' })
  // Refine before it goes out: open a review copy, rewrite the summary, approve: listed (still noindex).
  await env.run(env.person('admin'), 'library.review.open', { itemId: sent.itemId })
  await env.run(env.person('admin'), 'library.review.refine', { itemId: sent.itemId, message: 'summary: A two-step tour of the demo slate' })
  const approved = await env.run(env.person('admin'), 'library.review.approve', { itemId: sent.itemId })
  assert.equal(approved.status, 'published')
  const card = (await env.run(visitor, 'library.list', { kind: 'presentation' })).items.find((item) => item.id === sent.itemId)
  assert.deepEqual([card.summary, card.listing.catalog, card.indexed], ['A two-step tour of the demo slate', 'listed', false])
  // An infographic with a fact nobody sourced: link only in review; keep_link_only decides it.
  const raw = env.world.slates.find((slate) => slate.shareId === 'remote')
  raw.options.infographic.provenance.content.facts[0] = { ...raw.options.infographic.provenance.content.facts[0], status: 'unsourced', source: { kind: 'none' } }
  // an infographic is a slate: published as one, in the infographic format, at once
  const ig = await env.run(env.person('owner'), 'library.submit', { kind: 'slate', shareId: 'remote', summary: 'Most knowledge workers are hybrid now' })
  assert.equal(ig.listing.state, 'in_review')
  assert.ok(ig.listing.notes.some((note) => /no source/.test(note) || /do not check out/.test(note)))
  const kept = await env.run(env.person('admin'), 'library.review.feature', { itemId: ig.itemId, action: 'keep_link_only', message: 'Add a source for the first fact' })
  assert.deepEqual([kept.listing.catalog, kept.listing.visibility, kept.reviewStatus], ['link_only', 'unlisted', null])
  await assert.rejects(env.run(env.person('admin'), 'library.review.feature', { itemId: ig.itemId, action: 'list' }), { status: 409, code: 'not_in_review' })
  assert.equal(authorStatus((await env.run(env.person('owner'), 'library.mine', {})).items.find((item) => item.id === ig.itemId)).label, 'Published · link only')
})

test('what is public at once is Published in My library, and its author can take it out again and publish it again', async (t) => {
  // Until 2026-12-31 it stood there as a Draft, with no button at all, for as long as no administrator had looked at it.
  const env = await setup(t)
  const sent = await env.run(env.person('owner'), 'library.submit', { kind: 'presentation', shareId: 'demo', title: 'Tour', summary: 'A two-step tour' })
  const own = async () => (await env.run(env.person('owner'), 'library.mine', {})).items.find((item) => item.id === sent.itemId)
  const found = async () => (await env.run(visitor, 'library.list', { kind: 'presentation' })).items.some((item) => item.id === sent.itemId)
  const now = await own()
  assert.equal(now.reviewStatus, 'auto_published')
  assert.deepEqual(groupMine([now]).map((group) => group.id), ['published'])
  assert.equal(authorStatus(now).label, 'Published')
  assert.deepEqual(authorActions(now), { submit: true, withdraw: true, discard: false, reply: true })
  assert.equal(await found(), true)
  await env.run(env.person('owner'), 'library.withdraw', { itemId: sent.itemId })
  assert.equal(await found(), false)
  await assert.rejects(env.run(visitor, 'library.get', { itemId: sent.itemId }), { status: 404 })
  const out = await own()
  assert.equal(authorStatus(out).label, 'Taken out of the library')
  assert.equal(authorActions(out).submit, true)
  await env.run(env.person('owner'), 'library.submit', { kind: 'presentation', shareId: 'demo', title: 'Tour', summary: 'A two-step tour' })
  assert.equal(await found(), true)
  // the same for a public course, whose own page is where it is published again; a report on it changes nothing for its author
  for (const reviewStatus of ['auto_published', 'reported', 'catalog_review', 'approved']) {
    const course = { kind: 'course', status: 'published', reviewStatus, publishedVersion: 1 }
    assert.deepEqual([authorStatus(course).label, authorActions(course).withdraw, authorActions(course).submit], ['Published', true, false], reviewStatus)
  }
})

test('the button that takes something back says what the server will do with it, and taking it out asks first', async (t) => {
  const env = await setup(t)
  const sent = await env.run(env.person('owner'), 'library.submit', { kind: 'presentation', shareId: 'demo', title: 'Tour', summary: 'A two-step tour' })
  const now = (await env.run(env.person('owner'), 'library.mine', {})).items.find((item) => item.id === sent.itemId)
  const words = takeBackWords(now)
  assert.equal(words.button, 'Take it out of the library')
  assert.equal(words.ask.title, 'Take Tour out of the library?')
  assert.match(words.ask.text, /page stops opening.*Copies people made stay theirs\. You can publish it again\.$/)
  // every kind, before an administrator looked and after: public, no update waiting = the whole item leaves, asked first
  for (const kind of ['presentation', 'slate', 'component', 'recipe', 'integration', 'course']) {
    for (const reviewStatus of [null, 'auto_published', 'reported', 'catalog_review', 'approved']) {
      const said = takeBackWords({ kind, title: 'X', sourceShareId: 's', status: 'published', reviewStatus, publishedVersion: 1 })
      assert.equal(said.button, 'Take it out of the library', `${kind} ${reviewStatus}`)
      assert.ok(said.ask.text, `${kind} ${reviewStatus}`)
    }
  }
  const course = { kind: 'course', title: 'X', status: 'published', reviewStatus: 'auto_published', publishedVersion: 1 }
  assert.equal(takeBackWords(course).ask.text, 'Learners can\u2019t open it any more, and this build can\u2019t be published again. Certificates already earned stay valid.')
  assert.equal(authorActions({ ...course, status: 'unpublished', reviewStatus: null }).submit, false, 'a course is never sent from here')
  assert.equal(authorActions({ kind: 'slate', status: 'unpublished' }).submit, false, 'no slate to send')
  // an update beside a published version, a review of something link only, something nobody saw yet: nothing public changes
  const waits = { kind: 'slate', title: 'X', sourceShareId: 's', status: 'published', reviewStatus: 'submitted', pendingVersion: 2, publishedVersion: 1 }
  assert.deepEqual(takeBackWords(waits), { button: 'Withdraw the update', ask: null })
  assert.deepEqual(takeBackWords({ ...waits, listing: { catalog: 'in_review' } }), { button: 'Keep it link only', ask: null })
  assert.deepEqual(takeBackWords({ kind: 'slate', status: 'submitted', reviewStatus: 'submitted' }), { button: 'Withdraw', ask: null })
  assert.equal(takeBackWords({ ...waits, reviewStatus: 'in_review' }).button, 'Take it out of the library')
  // taken out by an administrator and sent again: it waits, it isn't in the library, so nothing is asked and nothing said about leaving it
  assert.deepEqual(takeBackWords({ kind: 'presentation', status: 'submitted', reviewStatus: 'submitted', publishedVersion: 1, held: { status: 'unpublished' } }), { button: 'Withdraw', ask: null })
  assert.equal(takeBackWords({ kind: 'slate', status: 'in_review', reviewStatus: 'in_review' }), null)
  // the page asks these words and no others
  const page = readFileSync(new URL('../web/app/imports/ui/pages/MyLibrary.jsx', import.meta.url), 'utf8')
  assert.ok(page.includes('subtitle={MINE_LINE}') && page.includes('{back.button}') && !/Withdraw the update|reviews each one/.test(page))
  for (const [kind, format, atOnce] of [['presentation', null, true], ['slate', 'infographic', true], ['slate', null, false], ['component', null, false], ['recipe', null, false]]) assert.equal(publishesAtOnce(kind, format), atOnce, kind)
  assert.match(MINE_LINE, /^What you saved or sent to the library\. Presentations, infographics and courses are public as soon as you publish them\. An administrator reviews everything else before it is published\.$/)
})

test('the publish window says who sees it and how to take it back', () => {
  for (const line of [publishWordsFor('presentation'), publishWordsFor('slate')].map((words) => `${words.lead} ${words.line}`)) {
    assert.match(line, /[Aa]nyone can find/)
    assert.match(line, /take it out again in My library; copies people made stay theirs/)
  }
})

test('harmful material is refused; smart components and slates still wait for approval', async (t) => {
  const env = await setup(t)
  await assert.rejects(env.run(env.person('owner'), 'library.submit', { kind: 'presentation', shareId: 'demo', title: 'Tour', summary: 'how to build a pipe bomb' }), { status: 422, code: 'content_policy' })
  const slate = await env.run(env.person('owner'), 'library.submit', { kind: 'slate', shareId: 'demo', summary: 'A plain slate' })
  assert.deepEqual([slate.status, slate.reviewStatus], ['submitted', 'submitted'])
  await assert.rejects(env.run(env.person('admin'), 'library.review.feature', { itemId: slate.itemId, action: 'index' }), { status: 409, code: 'not_open_published' })
  assert.deepEqual([...OPEN_PUBLISH_KINDS], ['presentation'])
  assert.deepEqual([...OPEN_PUBLISH_FORMATS], ['infographic'], 'an infographic slate publishes at once')
})

test('the checks: credit and author issues keep it in review', () => {
  const content = { kind: 'presentation', slate: { nodes: [{ options: { text: 'Hello' } }] }, deck: DECK }
  assert.deepEqual(openPublishChecks({ kind: 'presentation', meta: { title: 'Tour', summary: 'A tour' }, content, author: { name: 'Ada' }, principalId: 'owner' }), { blocked: null, notes: [] })
  const notes = (over) => openPublishChecks({ kind: 'presentation', meta: { title: 'Tour', summary: 'A tour' }, content, author: { name: 'Ada' }, principalId: 'owner', ...over }).notes
  assert.match(notes({ author: { name: '' } }).join(' '), /no name to credit/)
  assert.match(notes({ author: { name: 'Ada', unverified: true } }).join(' '), /verified/)
  assert.match(notes({ author: { name: 'Slatebox Official' } }).join(' '), /author name uses/)
  assert.match(notes({ parent: { authorId: 'ben', authorName: 'Ben', title: 'Original' } }).join(' '), /based on "Original" by Ben/)
  assert.deepEqual(notes({ parent: { authorId: 'owner', title: 'Mine' } }), [])
  assert.match(notes({ content: { ...content, deck: { direction: { steps: [] } } } }).join(' '), /no steps/)
})

test('canonicals: a person\'s item points at the app; Slatebox\'s own keep the site page', () => {
  const app = { appOrigin: 'https://app.test', siteOrigin: 'https://site.test' }
  const user = { slug: 'tour-ab12', status: 'published', kind: 'presentation', origin: 'user', title: 'Tour', summary: 'x' }
  assert.match(libraryItemHead(user, app), /href="https:\/\/app\.test\/library\/tour-ab12"/)
  assert.doesNotMatch(libraryItemHead(user, app), /noindex/, 'an approved item (no listing) is indexed as before')
  // Restated (agent reach 2026-12-13): the site page once the site has built it (its manifest lists the slug), else here
  assert.match(libraryItemHead({ ...user, origin: 'builtin' }, { ...app, siteSlugs: new Set(['tour-ab12']) }), /href="https:\/\/site\.test\/gallery\/tour-ab12\/"/)
  assert.match(libraryItemHead({ ...user, origin: 'builtin' }, app), /href="https:\/\/app\.test\/library\/tour-ab12"/)
  const course = { slug: 'c-1', status: 'published', publishedVersion: 1, kind: 'course', origin: 'user', title: 'C', summary: 'x', course: { visibility: 'public', indexable: true } }
  assert.match(courseHead(course, app), /href="https:\/\/app\.test\/library\/c-1"/)
  assert.match(courseHead({ ...course, origin: 'builtin' }, app), /href="https:\/\/site\.test\/courses\/c-1\/"/)
  assert.equal(isIndexedItem({ ...user, listing: { visibility: 'public', indexable: false } }), false)
  assert.equal(isIndexedItem({ ...user, listing: { visibility: 'public', indexable: true } }), true)
  assert.equal(isIndexedItem({ ...user, origin: 'builtin' }), true)
})

test('admin copy covers courses, presentations and infographics; the card counts every review state; Courses filter', () => {
  assert.deepEqual(QUEUE_CARD_STATES, ['waiting', 'catalog_review', 'reported', 'auto_published'])
  assert.equal(queueCardLine({ waiting: 2, catalog_review: 1, reported: 0, auto_published: 3 }), '2 waiting for review · 1 link only, waiting for the catalog · 3 new, not indexed yet.')
  assert.equal(queueCardLine({ waiting: 0, catalog_review: 0, reported: 0, auto_published: 0 }), 'Nothing waiting.')
  assert.match(QUEUE_CARD_FINE, /Courses, presentations and infographics are public at once/)
  assert.doesNotMatch(QUEUE_CARD_FINE, /\bAI\b/)
  const card = readFileSync(new URL('../web/app/imports/ui/pages/admin/LibraryQueueCard.jsx', import.meta.url), 'utf8')
  assert.doesNotMatch(card, /Nothing is public until you approve it/)
  assert.match(card, /QUEUE_CARD_STATES\.map/)
  assert.ok(KIND_FILTERS.some((entry) => entry.id === 'course' && entry.label === 'Courses'))
  assert.equal(QUEUE_TABS.find((tab) => tab.id === 'auto_published').label, 'New')
  assert.match(publishLineFor('presentation'), /Published at once/)
  assert.match(publishLineFor('slate'), /Once approved/)
  assert.match(publishedWords({ listing: { state: 'listed' } }), /under New/)
  assert.equal(canPublishAgain({ status: 'published', reviewStatus: 'auto_published', listing: {} }), true)
  assert.equal(canPublishAgain({ status: 'published', reviewStatus: 'in_review', listing: {} }), false)
})

test('nobody is promised a review that does not come first: the publish window says what the server does', () => {
  // Until 2026-12-31 the window of a presentation said "An administrator reviews everything before it is public" over a
  // button "Send for review", and the presentation was public that moment; an infographic, sent as a slate, read the same.
  const words = (kind, format) => { const w = publishWordsFor(kind, format); return [w.lead, w.updateTitle, w.note, w.send, w.sending, w.line].join(' | ') }
  const kinds = [['presentation', null], ['slate', null], ['slate', publishFormatFor({ options: { infographic: { v: 2 } } })], ['component', null]]
  assert.deepEqual(kinds.map(([kind, format]) => publishesAtOnce(kind, format)), kinds.map(([kind, format]) => opensAtOnce({ kind, format })), 'the same rule as the server')
  for (const [kind, format] of kinds) {
    const said = words(kind, format)
    if (opensAtOnce({ kind, format })) {
      assert.doesNotMatch(said, /review|approved|\bSend/i, `${format || kind}: ${said}`)
      assert.match(said, /public as soon as you publish it.*\| Publish \|/)
    } else assert.match(said, /administrator reviews everything before it is public.*\| Send for review \|.*Once approved/)
  }
  assert.equal(publishWordsFor('slate', 'infographic').what, 'infographic')
  // every door hands the window what it needs to know, and says nothing else itself
  const read = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')
  assert.match(read('components/library/PublishDialog.jsx'), /publishWordsFor\(kind, format, existing\)/)
  assert.doesNotMatch(read('components/library/PublishDialog.jsx').replace(/^\/\/.*$/gm, ''), /for review|reviews everything|the reviewer/i)
  assert.match(read('components/slate/SlateSharing.jsx'), /<PublishStatus kind=\{libraryKind\} format=\{libraryFormat\}/)
  assert.doesNotMatch(read('components/PresentSlate.jsx'), /after a review/)
})

test('the page head reads the listing, so a presentation published at once is noindex until it is indexed', () => {
  // TEST walk 2026-12-06 (v2.13.7): the head's projection left out listing, so isIndexedItem saw a user deck with no
  // listing and called it indexed: its page carried no robots meta at all.
  const startup = readFileSync(new URL('../web/app/server/startup.js', import.meta.url), 'utf8')
  const head = startup.slice(startup.indexOf('const librarySlug = librarySlugOf(pathname)'))
  const fields = head.match(/LibraryItems\.findOneAsync\(\{ slug: librarySlug[^\n]*\n\s*\{ fields: \{([^}]*)\}/)
  assert.ok(fields, 'the library page head reads its item')
  assert.match(fields[1], /\blisting: 1\b/)
  assert.equal(isIndexedItem({ origin: 'user', kind: 'presentation', status: 'published', listing: { indexable: false } }), false)
})

// ─── The share pictures of what people publish ─────────────────────────

const pictures = (env) => {
  const drawn = []
  const stores = { items: env.world.library.items, versions: env.world.library.versions, render: async (svg) => { drawn.push(svg); return Buffer.from('png') } }
  return { drawn, presentation: createPresentationOg(stores), infographic: createInfographicOg(stores) }
}
const slugOf = (env, sent) => env.world.library.items.docs.find((item) => item._id === sent.itemId).slug

test('the share picture of a published presentation whose first step has an endless outline shows its box, and is drawn once', async (t) => {
  const env = await setup(t)
  const node = env.world.slates.find((slate) => slate.shareId === 'demo').nodes.find((n) => n.options.id === 'welcome')
  Object.assign(node.options, { vectorPath: `M0 0${'h1'.repeat(130_000)}v9z`, backgroundColor: '#ff0000', xPos: 0, yPos: 0, width: 200, height: 100 })
  const sent = await env.run(env.person('owner'), 'library.submit', { kind: 'presentation', shareId: 'demo', title: 'Long outline', summary: 'One note, one long outline' })
  assert.equal(sent.status, 'published')
  const og = pictures(env)
  const slug = slugOf(env, sent)
  assert.equal(String((await og.presentation.picture(slug)).png), 'png')
  assert.match(og.drawn[0], /<rect [^>]*fill="#ff0000"/, 'the note as its box')
  assert.ok(og.drawn[0].length < 400_000)
  await og.presentation.picture(slug)
  assert.equal(og.drawn.length, 1)
})

test('a share picture whose own drawing cannot be drawn is made without it, once; a busy server is asked again', async () => {
  const mark = '#ab12cd'
  const kinds = [
    [createPresentationOg, { nodes: [{ options: { id: 'n', xPos: 0, yPos: 0, width: 200, height: 100, backgroundColor: '#ff0000', vectorPath: 'M0 0 L9 9 L0 9 Z' } }] }, 'M0 0 L9 9 L0 9 Z'],
    [createInfographicOg, { options: { infographic: { v: 1, styleId: 'editorial', content: { sections: [{ kind: 'hero', data: { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path d="M0 0L9 9" stroke="${mark}"/></svg>` } }] } } }, nodes: [] }, mark],
  ]
  for (const [create, slate, own] of kinds) {
    const made = (answers) => {
      let at = 0
      const drawn = []
      const render = async (svg) => {
        drawn.push(svg.includes(own) ? 'own' : 'plain')
        const code = answers(drawn.at(-1) === 'own', drawn.length)
        if (code) throw Object.assign(new Error(code), { code })
        return Buffer.from('png')
      }
      const og = create({ faces: {}, now: () => at, render, items: { findOne: async () => ({ _id: 'i', publishedVersion: 1, title: 'T' }) }, versions: { findOne: async () => ({ content: { slate } }) } })
      return { drawn, ask: () => og.picture('t').then(({ png }) => String(png), (error) => error.code), wait: (ms) => { at += ms } }
    }
    const slow = made((one) => one && 'timeout')
    assert.deepEqual([await slow.ask(), await slow.ask()], ['png', 'png'], create.name)
    assert.deepEqual(slow.drawn, ['own', 'plain'])

    const busy = made((_, n) => n === 1 && 'busy')
    assert.equal(await busy.ask(), 'busy')
    busy.wait(11_000)
    assert.equal(await busy.ask(), 'png')
    assert.deepEqual(busy.drawn, ['own', 'own'], 'busy says nothing of the drawing')

    // the drawing fails, then the server is busy for the plain picture: the drawing is never tried again
    const both = made((one, n) => (one ? 'timeout' : n === 2 && 'busy'))
    assert.equal(await both.ask(), 'busy')
    both.wait(11_000)
    assert.equal(await both.ask(), 'png')
    assert.deepEqual(both.drawn, ['own', 'plain', 'plain'])
  }
})

test('the box of an outline: every command, absolute and relative, and null for one that cannot be read', () => {
  const box = (d) => { const b = pathBox(d); return b && [b.x, b.y, b.width, b.height] }
  assert.deepEqual(box('M10 10 h20 v30 l-40 0 z m5 5 l1 1'), [-10, 10, 40, 30])
  assert.deepEqual(box('M0 0 C0 -10 50 -20 40 0 S70 90 60 5 Q1 2 3 4 T100 7'), [0, -20, 100, 110])
  assert.deepEqual(box('M0 0 A10 10 0 0 1 20 0').map(Math.round), [0, -10, 20, 10])
  assert.deepEqual(box(`M0 0${'h1'.repeat(400_000)}v9`), [0, 0, 400_000, 9], 'however many points')
  for (const bad of ['', 'M', 'M0 0 X1', 'M0 0 L1', 'M0 0 h1e999', '5 5']) assert.equal(pathBox(bad), null, bad)
})

test('the share picture of an infographic says as much of its words as it has room for', async (t) => {
  const env = await setup(t)
  const slate = env.world.slates.find((row) => row.shareId === 'remote')
  slate.options.infographic.provenance.content.kicker = 'Kicker '.repeat(60_000)
  const sent = await env.run(env.person('owner'), 'library.submit', { kind: 'slate', shareId: 'remote', title: 'Remote work', summary: 'What the numbers say about it' })
  const og = pictures(env)
  const row = env.world.library.items.docs.find((item) => item._id === sent.itemId)
  row.authorName = 'Ada '.repeat(60_000)
  assert.equal(String((await og.infographic.picture(slugOf(env, sent))).png), 'png')
  assert.ok(og.drawn[0].length < 400_000, `a picture of ${og.drawn[0].length} letters`)
})
