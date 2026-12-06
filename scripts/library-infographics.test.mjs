// Infographics in the shared library (owner request 2026-12-03): an infographic is published, reviewed, listed and
// copied as a slate is, under its own kind and tab, only where infographics are turned on (SLATEBOX_INFOGRAPHICS);
// a copy stays an infographic (its look, sections and facts with their sources); a slate or infographic sent with its
// presentation says "Has a presentation" on its card and plays it; with the flag off nothing changes anywhere.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { makeExecWorld } from './exec-test-world.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import { REMOTE_WORK } from './infographic-compile-fixtures.mjs'
import { LIBRARY_KINDS, PRESENTATION_BADGE, hasPresentation, listedKinds } from '../web/app/imports/api/common/library-model.mjs'
import { previewOf } from '../web/app/server/library/core.mjs'
import { snapshotDeck, snapshotSlate } from '../web/app/server/library/snapshot.mjs'
import { countLine, emptyTabText, kindTabsFor, playPath, presentationBadge, previewLabel, readGalleryQuery, tabsShown } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
import { kindFiltersFor, offersPresentation, presentationChoice, publishDefaults, publishInput, publishKindFor } from '../web/app/imports/ui/components/library/libraryCopy.mjs'
import { libraryItemHead } from '../web/app/server/library/item-meta.mjs'

const visitor = { kind: 'visitor', userId: null, scopes: [] }
const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const record = () => ({ v: 1, content: structuredClone(REMOTE_WORK), look: { theme: 'editorial', layout: 'stack', frame: 'portrait' }, sections: { model: { groupId: 'ig-model' } } })
const DECK = { _id: 'deck1', userId: 'owner', name: 'Remote work, in five steps', viewpoints: [{ nodeIds: ['a'] }, { nodeIds: ['b'] }], direction: { steps: [{}, {}, {}] }, showNarrative: false, isPublished: true, isPublic: true }

async function setup(t, { on = true, decks = new Map() } = {}) {
  const copies = []
  const flag = { on }
  const world = makeExecWorld({
    library: {
      infographics: () => flag.on,
      latestPresentation: async (shareId, userId) => decks.get(`${shareId}:${userId}`) || null,
      publishedPresentation: async (shareId) => decks.get(`${shareId}:published`) || null,
      copyPresentation: async (deck, where) => { copies.push({ deck, ...where }) },
    },
  })
  t.after(() => world.close())
  await world.libraryReady
  // Ada's infographic slate, and a plain slate of hers.
  world.slates.push({ _id: 'slate-ig', shareId: 'remote', userId: 'owner', lastSaved: 1000, options: { name: 'State of Remote Work', description: '', containerStyle: { backgroundColor: '#fbf7ef' }, infographic: record() },
    nodes: [{ options: { id: 'ig-model--stat-0', text: '62%', xPos: 0, yPos: 0, width: 200, height: 120 }, relationships: { associations: [] } }] })
  world.users.docs.push({ _id: 'guest1', isAnonymous: true })
  const person = (userId) => principalFromUser(world.users.docs.find((user) => user._id === userId), API_TOKEN_SCOPES)
  const run = (principal, id, input, options) => world.registry.run(principal, id, input, { confirmed: true, ...options }).then((result) => result.body)
  return { world, person, run, copies, flag, decks }
}

// Restated (owner 2026-12-06): an infographic or presentation is published at once (link only in review when it misses a
// check: then an administrator opens and approves it into the library) and indexed only by an administrator; a slate
// still waits for approval. This helper takes each to published and indexed.
async function publish(env, input) {
  const sent = await env.run(env.person('owner'), 'library.submit', { summary: 'Most knowledge workers are hybrid now', category: 'make', ...input })
  const { itemId } = sent
  if (sent.status !== 'published' || sent.listing?.state === 'in_review') {
    await env.run(env.person('admin'), 'library.review.open', { itemId })
    await env.run(env.person('admin'), 'library.review.approve', { itemId })
  }
  if (input.kind === 'infographic' || input.kind === 'presentation') await env.run(env.person('admin'), 'library.review.feature', { itemId, action: 'index' })
  return itemId
}

test('an infographic is its own kind: listed under its tab, counted, read and exported by kind over exec and HTTP', async (t) => {
  const env = await setup(t)
  assert.ok(LIBRARY_KINDS.includes('infographic'))
  const before = await env.run(visitor, 'library.stats', {})
  assert.equal(before.infographics, 0)
  const itemId = await publish(env, { kind: 'infographic', shareId: 'remote' })
  const slateId = await publish(env, { kind: 'slate', shareId: 'demo' })
  const stats = await env.run(visitor, 'library.stats', {})
  assert.deepEqual([stats.infographics, stats.slates], [1, 1])
  assert.match(countLine(stats), /, 1 infographic$/)
  // By kind: the infographic only; All lists it beside the slate.
  const only = await env.run(visitor, 'library.list', { kind: 'infographic' })
  assert.deepEqual(only.items.map((item) => [item.id, item.kind]), [[itemId, 'infographic']])
  assert.equal(only.total, 1)
  const all = await env.run(visitor, 'library.list', {})
  assert.ok(all.items.some((item) => item.id === itemId) && all.items.some((item) => item.id === slateId))
  assert.ok(!(await env.run(visitor, 'library.list', { kind: 'slate' })).items.some((item) => item.id === itemId), 'a slate tab never lists it')
  // Its record travels with the published version, sources and all.
  const got = await env.run(visitor, 'library.get', { itemId })
  assert.equal(got.item.kind, 'infographic')
  assert.equal(got.version.content.kind, 'infographic')
  assert.deepEqual(got.version.content.slate.options.infographic.content.facts, REMOTE_WORK.facts)
  // Over HTTP (the API and MCP read the same action): the kind filter and the export by kind.
  const call = await env.world.serve(t)
  const listed = await call('/api/v1/library?kind=infographic')
  assert.deepEqual([listed.status, listed.body.items.map((item) => item.id)], [200, [itemId]])
  const exported = await call('/api/v1/library/export?kind=infographic')
  assert.deepEqual(exported.body.items.map((item) => [item.id, item.version.content.kind]), [[itemId, 'infographic']])
  assert.equal((await call('/api/v1/library/stats')).body.infographics, 1)
})

// Restated (owner 2026-12-06): an infographic is published at once, as a public course is; it is in the queue's New tab
// (or, missing a check, link only in Catalog requests, where an administrator opens its review copy first).
test('publishing takes only an infographic slate, published at once and in the queue; a copy is an editable infographic still', async (t) => {
  const env = await setup(t)
  const ada = env.person('owner')
  await assert.rejects(env.run(ada, 'library.submit', { kind: 'infographic', shareId: 'demo', summary: 'Not one' }), { status: 409, code: 'not_infographic' })
  const sent = await env.run(ada, 'library.submit', { kind: 'infographic', shareId: 'remote', summary: 'Most knowledge workers are hybrid now', category: 'make' })
  assert.equal(sent.status, 'published')
  const tab = sent.listing.state === 'listed' ? 'auto_published' : 'catalog_review'
  const queue = await env.run(env.person('admin'), 'library.review.queue', { status: tab, kind: 'infographic' })
  assert.deepEqual([queue.items.map((item) => item.id), queue.infographics], [[sent.itemId], true])
  if (sent.listing.state === 'in_review') {
    const { reviewShareId } = await env.run(env.person('admin'), 'library.review.open', { itemId: sent.itemId })
    assert.deepEqual(env.world.slate(reviewShareId).options.infographic, record(), 'the review copy is the infographic')
    await env.run(env.person('admin'), 'library.review.approve', { itemId: sent.itemId })
  }
  // Someone else opens a copy: a private slate of theirs, still an infographic, its facts and sources kept.
  const fork = await env.run(env.person('other'), 'library.fork', { itemId: sent.itemId })
  const copy = env.world.slate(fork.shareId)
  assert.equal(copy.userId, 'other')
  assert.deepEqual(copy.options.infographic, record())
  assert.equal(copy.options.infographic.content.facts.find((fact) => fact.id === 'f-hybrid').source.title, 'Design test sample data')
  assert.equal(copy.libraryOrigin.kind, 'infographic')
  assert.equal(copy.nodes[0].options.text, '62%')
})

test('a review copy that lost its infographic is not published as one', async (t) => {
  const env = await setup(t)
  const { itemId } = await env.run(env.person('owner'), 'library.submit', { kind: 'infographic', shareId: 'remote', summary: 'Hybrid work' })
  const { reviewShareId } = await env.run(env.person('admin'), 'library.review.open', { itemId })
  delete env.world.slates.find((slate) => slate.shareId === reviewShareId).options.infographic
  await assert.rejects(env.run(env.person('admin'), 'library.review.approve', { itemId }), { status: 409, code: 'not_infographic' })
})

test('a slate or infographic sent with its presentation says so, plays it, and a copy brings it along; leaving it out is a choice', async (t) => {
  // The infographic's presentation is published (isPublished: true), so it goes by default (privacy rule: only a
  // published deck goes without withPresentation).
  const decks = new Map([['remote:owner', DECK], ['remote:published', DECK], ['demo:owner', { ...DECK, _id: 'deck2', name: 'Welcome' }]])
  const env = await setup(t, { decks })
  const itemId = await publish(env, { kind: 'infographic', shareId: 'remote' })
  const listed = (await env.run(visitor, 'library.list', { kind: 'infographic' })).items[0]
  assert.deepEqual([listed.preview.presentation, listed.preview.steps], [true, 3])
  assert.equal(hasPresentation(listed), true)
  const badge = presentationBadge(listed)
  assert.deepEqual([badge.label, badge.ariaLabel, badge.play], [PRESENTATION_BADGE, 'This infographic has a presentation of 3 steps', `/library/${listed.slug}/play`])
  assert.match(badge.playLabel, /^Play the presentation of State of Remote Work$/)
  // The deck as published: what the player needs, nothing of its owner.
  const deck = (await env.run(visitor, 'library.get', { itemId })).version.content.deck
  assert.deepEqual([deck.name, deck.userId, deck._id, deck.isPublished], ['Remote work, in five steps', undefined, undefined, undefined])
  // A copy brings it along as the copier's own private presentation.
  const fork = await env.run(env.person('other'), 'library.fork', { itemId })
  const brought = env.copies.at(-1)
  assert.deepEqual([brought.shareId, brought.deck.isPublished, brought.deck.isPublic, brought.deck.libraryCopy], [fork.shareId, false, false, true])
  // A slate sent without it (withPresentation false): no badge, no deck.
  const plain = await publish(env, { kind: 'slate', shareId: 'demo', withPresentation: false })
  const card = (await env.run(visitor, 'library.list', { kind: 'slate' })).items.find((item) => item.id === plain)
  assert.equal(card.preview.presentation, undefined)
  assert.equal(presentationBadge(card), null)
  assert.equal((await env.run(visitor, 'library.get', { itemId: plain })).version.content.deck, undefined)
})

test('the badge is for slates and infographics only: a presentation item keeps its own look', () => {
  assert.equal(hasPresentation({ kind: 'presentation', preview: { presentation: true } }), false)
  assert.equal(hasPresentation({ kind: 'slate', preview: { presentation: true } }), true)
  assert.equal(hasPresentation({ kind: 'slate', preview: { notes: 3 } }), false)
  assert.equal(hasPresentation(null), false)
  assert.equal(presentationBadge({ kind: 'slate', slug: 'a b', title: 'Plan', preview: { presentation: true } }).ariaLabel, 'This slate has a presentation')
  assert.equal(playPath({ slug: 'a b' }), '/library/a%20b/play')
  assert.deepEqual(previewOf({ kind: 'presentation', slate: { nodes: [] }, deck: { viewpoints: [{}] } }), { kind: 'presentation', notes: 0 })
  assert.deepEqual(previewOf({ kind: 'slate', slate: { nodes: [{}] }, deck: { viewpoints: [{}, {}] } }), { kind: 'slate', notes: 1, presentation: true, steps: 2 })
  assert.deepEqual(previewOf({ kind: 'infographic', slate: { nodes: [] } }), { kind: 'infographic', notes: 0 })
  // A styled deck keeps its baked steps, so Play and a copy keep the style.
  assert.deepEqual(snapshotDeck({ userId: 'x', deck: { version: 5, steps: [1] } }).deck, { version: 5, steps: [1] })
})

test('with infographics off nothing changes: no kind, tab, count, listing, item, export, publish or review', async (t) => {
  const env = await setup(t)
  const makeBefore = (await env.run(visitor, 'library.stats', {})).categories.make
  const itemId = await publish(env, { kind: 'infographic', shareId: 'remote' })
  assert.equal((await env.run(visitor, 'library.stats', {})).categories.make, makeBefore + 1)
  env.flag.on = false
  const stats = await env.run(visitor, 'library.stats', {})
  assert.equal('infographics' in stats, false)
  assert.equal(stats.categories.make, makeBefore, 'no category counts it')
  // the catalog's 25 entries and round 2's six smart components
  assert.equal(countLine(stats), '31 smart components, 0 slates, 0 presentations')
  assert.deepEqual(kindTabsFor(tabsShown(stats)).map((tab) => tab.id), [null, 'component', 'slate', 'presentation', 'course'])
  assert.deepEqual(await env.run(visitor, 'library.list', { kind: 'infographic' }), { items: [], total: 0 })
  assert.ok(!(await env.run(visitor, 'library.list', {})).items.some((item) => item.id === itemId))
  await assert.rejects(env.run(visitor, 'library.get', { itemId }), { status: 404, code: 'not_found' })
  await assert.rejects(env.run(env.person('other'), 'library.fork', { itemId }), { status: 404 })
  assert.deepEqual(await env.run(visitor, 'library.export', { kind: 'infographic' }), { items: [] })
  await assert.rejects(env.run(env.person('owner'), 'library.submit', { kind: 'infographic', shareId: 'remote', summary: 'x' }), { status: 404, code: 'infographics_off' })
  assert.ok(!(await env.run(env.person('owner'), 'library.mine', {})).items.some((item) => item.id === itemId))
  const queue = await env.run(env.person('admin'), 'library.review.queue', { status: 'published' })
  assert.equal(queue.infographics, false)
  assert.ok(!queue.items.some((item) => item.id === itemId), 'the review queue lists no infographic')
  assert.deepEqual((await env.run(env.person('admin'), 'library.review.queue', { status: 'published', kind: 'infographic' })).items, [])
  await assert.rejects(env.run(env.person('admin'), 'library.review.unpublish', { itemId, message: 'x' }), { status: 404, code: 'infographics_off' })
  // An infographic slate published from Share goes as a slate while the flag is off.
  assert.equal(publishKindFor({ options: { infographic: { v: 1 } } }, false), 'slate')
  assert.equal(publishKindFor({ options: { infographic: { v: 1 } } }, true), 'infographic')
  assert.equal(publishKindFor({ options: {} }, true), 'slate')
  // On again: back as it was.
  env.flag.on = true
  assert.equal((await env.run(visitor, 'library.stats', {})).infographics, 1)
})

test('the gallery words: the Infographics tab sits between Presentations and Recipes; an empty tab says how to add one', () => {
  assert.deepEqual(kindTabsFor({ recipes: true, infographics: true }).map((tab) => tab.label), ['All', 'Smart components', 'Slates', 'Presentations', 'Courses', 'Infographics', 'Recipes'])
  assert.deepEqual(kindTabsFor({ infographics: true }).map((tab) => tab.id).slice(-1), ['infographic'])
  assert.deepEqual(tabsShown({ infographics: 0 }), { recipes: false, infographics: true })
  assert.deepEqual(listedKinds({ infographicsOn: true, recipesOn: true }), ['component', 'slate', 'presentation', 'course', 'infographic', 'recipe'])
  assert.deepEqual(listedKinds(), ['component', 'slate', 'presentation', 'course'])
  assert.equal(countLine({ components: { total: 20 }, slates: 13, presentations: 6, infographics: 2 }), '20 smart components, 13 slates, 6 presentations, 2 infographics')
  assert.equal(emptyTabText({ kind: 'infographic' }), 'Make an infographic in Ask Slatebox, then publish it here.')
  assert.equal(emptyTabText({ kind: 'infographic', q: 'tax' }), 'Nothing matches “tax”.')
  assert.equal(readGalleryQuery('?kind=infographic').kind, 'infographic')
  assert.equal(previewLabel({ kind: 'infographic', title: 'Remote work', preview: { notes: 2 } }), 'A picture of the infographic Remote work, 2 notes')
  assert.ok(kindFiltersFor({ infographics: true }).some((entry) => entry.id === 'infographic'))
  assert.ok(!kindFiltersFor().some((entry) => entry.id === 'infographic'))
  // The publish dialog offers the presentation for a slate or infographic, on by default; leaving it out is sent.
  assert.deepEqual([offersPresentation('slate'), offersPresentation('infographic'), offersPresentation('presentation')], [true, true, false])
  const fields = { ...publishDefaults({ kind: 'infographic', name: 'Remote work' }), summary: 'Hybrid now' }
  assert.equal(publishInput(fields, { shareId: 'remote' }).withPresentation, undefined)
  assert.equal(publishInput({ ...fields, withPresentation: false }, { shareId: 'remote' }).withPresentation, false)
  assert.equal(publishInput({ ...fields, withPresentation: true }, { shareId: 'remote' }).withPresentation, true)
})

// Privacy (coordinator 2026-12-03): library.submit never sends an unpublished deck unless asked.
const UNPUBLISHED = { ...DECK, _id: 'deck-draft', name: 'Draft deck', isPublished: false, isPublic: false }

test('privacy: a slate or infographic goes with its presentation only when that deck is published, or when asked', async (t) => {
  const sentDeck = async (env, input) => {
    const { itemId } = await env.run(env.person('owner'), 'library.submit', { summary: 'Hybrid work', category: 'make', ...input })
    const { reviewShareId } = await env.run(env.person('admin'), 'library.review.open', { itemId })
    await env.run(env.person('admin'), 'library.review.approve', { itemId })
    return { itemId, reviewShareId, deck: (await env.run(visitor, 'library.get', { itemId })).version.content.deck }
  }
  // Unpublished deck, no flag: not sent.
  {
    const env = await setup(t, { decks: new Map([['remote:owner', UNPUBLISHED]]) })
    const { deck } = await sentDeck(env, { kind: 'infographic', shareId: 'remote' })
    assert.equal(deck, undefined, 'an unpublished deck is never sent by default')
  }
  // Published deck, no flag: sent.
  {
    const env = await setup(t, { decks: new Map([['remote:owner', UNPUBLISHED], ['remote:published', DECK]]) })
    const { deck } = await sentDeck(env, { kind: 'infographic', shareId: 'remote' })
    assert.equal(deck?.name, 'Remote work, in five steps', 'the published deck goes by default')
  }
  // Unpublished deck, explicit true: sent (the author's own latest deck).
  {
    const env = await setup(t, { decks: new Map([['remote:owner', UNPUBLISHED]]) })
    const { deck } = await sentDeck(env, { kind: 'infographic', shareId: 'remote', withPresentation: true })
    assert.equal(deck?.name, 'Draft deck')
    assert.equal(deck?.isPublished, undefined, 'nothing of its owner goes with it')
  }
  // Published deck, explicit false: not sent.
  {
    const env = await setup(t, { decks: new Map([['remote:owner', DECK], ['remote:published', DECK]]) })
    const { deck } = await sentDeck(env, { kind: 'infographic', shareId: 'remote', withPresentation: false })
    assert.equal(deck, undefined)
  }
})

test('privacy: an agent (exec / MCP) submitting without the flag never sends an unpublished deck; the offer says what would go', async (t) => {
  const env = await setup(t, { decks: new Map([['remote:owner', UNPUBLISHED]]) })
  // An agent's token for the owner, as exec and the MCP server's submit_to_library act.
  const agent = await env.world.principalFor(['slates:read', 'slates:write', 'slates:share'], 'owner')
  // The offer (library.mine with shareId): a deck of 3 steps (its direction), not published; only the owner (or a team admin) may ask.
  assert.deepEqual((await env.run(env.person('owner'), 'library.mine', { shareId: 'remote' })).presentation, { steps: 3, published: false })
  assert.deepEqual((await env.run(agent, 'library.mine', { shareId: 'remote' })).presentation, { steps: 3, published: false }, 'an agent asks the same way')
  await assert.rejects(env.run(env.person('other'), 'library.mine', { shareId: 'remote' }), (error) => [403, 404].includes(error.status))
  assert.equal((await env.run(env.person('owner'), 'library.mine', { shareId: 'demo' })).presentation, null)
  assert.equal('presentation' in (await env.run(env.person('owner'), 'library.mine', {})), false, 'without shareId, mine is as before')
  // As submit_to_library sends it: no withPresentation, so no deck.
  const { itemId } = await env.run(agent, 'library.submit', { kind: 'infographic', shareId: 'remote', summary: 'Hybrid work', category: 'make' })
  await env.run(env.person('admin'), 'library.review.open', { itemId })
  await env.run(env.person('admin'), 'library.review.approve', { itemId })
  assert.equal((await env.run(visitor, 'library.get', { itemId })).version.content.deck, undefined)
  // The declaration tells agents so.
  assert.match(app('server/actions/library-author.mjs'), /an unpublished deck is never sent unless you pass true/)
})

test('the publish dialog: an unpublished presentation is offered unticked, a published one ticked, none is not offered', () => {
  assert.deepEqual(presentationChoice({ presentation: { steps: 3, published: false } }), { label: 'Include your presentation (3 steps)', checked: false })
  assert.deepEqual(presentationChoice({ presentation: { steps: 1, published: true } }), { label: 'Include your presentation (1 step)', checked: true })
  assert.equal(presentationChoice({ presentation: null }), null)
  assert.equal(presentationChoice(null), null)
  const dialog = app('imports/ui/components/library/PublishDialog.jsx')
  assert.match(dialog, /libraryApi\.presentationOffer\(\{ shareId \}\)/)
  assert.match(dialog, /checked=\{fields\.withPresentation === true\}/, 'ticked only when chosen (or published by default)')
  assert.match(dialog, /offersPresentation\(kind\) && deckChoice && \(/, 'no checkbox when there is no presentation')
})

test('an infographic item page names its kind and is its own canonical page; where the library holds none it says nothing', () => {
  const item = { slug: 'remote-work-ab12', status: 'published', kind: 'infographic', origin: 'user', title: 'Remote work', summary: 'Hybrid now', authorName: 'Ada' }
  const where = { appOrigin: 'https://app.slatebox.test', siteOrigin: 'https://slatebox.test' }
  const head = libraryItemHead(item, { ...where, infographicsOn: true })
  // its share title, picture and structured data (library-infographics-catalog.test.mjs reads them in full)
  assert.match(head, /<meta property="og:title" content="Remote work · Infographic · Slatebox">/)
  assert.match(head, /<meta property="og:image" content="https:\/\/app\.slatebox\.test\/library\/remote-work-ab12\/og\.png">/)
  assert.match(head, /<link rel="canonical" href="https:\/\/app\.slatebox\.test\/library\/remote-work-ab12">/)
  assert.equal(libraryItemHead(item, where), '<meta name="robots" content="noindex">')
  // Restated (owner 2026-12-06): a person's slate has no page on the site, so its own page is canonical; Slatebox's own
  // slates keep the marketing copy.
  assert.match(libraryItemHead({ ...item, kind: 'slate' }, where), /href="https:\/\/app\.slatebox\.test\/library\/remote-work-ab12"/, 'a person\'s slate is its own canonical page')
  assert.match(libraryItemHead({ ...item, kind: 'slate', origin: 'builtin' }, where), /href="https:\/\/slatebox\.test\/gallery\/remote-work-ab12\/"/, 'a Slatebox slate keeps the marketing copy as canonical')
})

test('the pages: the card shows the badge and Play outside its link; Play opens the deck full screen; Share publishes an infographic as one', () => {
  const card = app('imports/ui/components/library/gallery/LibraryCard.jsx')
  assert.match(card, /<\/CardActionArea>\s*\{deck && \(\s*<CardActions/, 'Play sits outside the card link')
  assert.match(card, /aria-label=\{deck\.ariaLabel\}/)
  assert.match(card, /aria-label=\{deck\.playLabel\}/)
  // Play on a library item: a presentation plays full screen in Present (a course plays as its course slate, A9)
  assert.match(app('client/main.jsx'), /path="\/library\/:slug\/play" element=\{<LibraryPlay \/>\}/)
  assert.match(app('imports/ui/pages/LibraryPlay.jsx'), /kind === 'course' \? <CoursePlayer \/> : <Present \/>/)
  assert.match(app('imports/ui/pages/Present.jsx'), /load=\{libraryDeck\}/)
  // Share publishes one as an infographic wherever the library holds them (the library's switch, on by default; 2026-12-06)
  assert.match(app('imports/ui/components/slate/SlateSharing.jsx'), /publishKindFor\(ownSlate, libraryInfographicsHere\(\)\)/)
  assert.match(app('imports/ui/pages/Library.jsx'), /kindTabsFor\(tabsShown\(stats\)\)/)
  assert.match(app('server/library/meteor.js'), /infographics: libraryInfographicsHere,/)
})

test("a published infographic never names its author's slates: a fact drawn from a slate keeps its title, not its shareId", () => {
  const ig = record()
  ig.content.facts.push(
    { id: 'f-own', text: 'Notes on the team slate', display: '12', source: { kind: 'slate', ref: 'privateShareId1', title: 'Team plan' }, status: 'sourced' },
    { id: 'f-untitled', text: 'Selected notes', display: '3', source: { kind: 'slate', ref: 'privateShareId2' }, status: 'sourced' },
  )
  const row = { _id: 's1', shareId: 'remote', userId: 'owner', options: { name: 'State of Remote Work', infographic: ig }, nodes: [] }
  const snap = snapshotSlate(row)
  const facts = Object.fromEntries(snap.options.infographic.content.facts.map((fact) => [fact.id, fact]))
  assert.deepEqual(facts['f-own'].source, { kind: 'slate', title: 'Team plan' })
  assert.deepEqual(facts['f-untitled'].source, { kind: 'slate', title: 'A slate' })
  assert.ok(!JSON.stringify(snap).includes('privateShareId'))
  // Other sources are kept as they are, and the author's own slate is not changed.
  assert.deepEqual(facts['f-hybrid'].source, REMOTE_WORK.facts.find((fact) => fact.id === 'f-hybrid').source)
  assert.equal(row.options.infographic.content.facts.find((fact) => fact.id === 'f-own').source.ref, 'privateShareId1')
})
