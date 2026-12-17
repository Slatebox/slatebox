// Infographics in the shared library (native slates, docs/infographics-contract.md §12): an infographic is a slate,
// published, reviewed, listed and copied as a slate is, in the infographic format (tag infographic, so search finds
// it); a copy is an ordinary slate under My slates (its notes cite their facts, its credit links to the copy); a slate
// sent with its presentation says "Has a presentation" on its card and plays it; the generation switch
// (SLATEBOX_INFOGRAPHICS) never hides one.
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
import { provenanceRecord } from '../web/app/imports/api/common/infographics/model.mjs'

const visitor = { kind: 'visitor', userId: null, scopes: [] }
const app = (path) => readFileSync(new URL('../web/app/' + path, import.meta.url), 'utf8')
const record = () => provenanceRecord({ content: structuredClone(REMOTE_WORK), look: { styleId: 'editorial', layout: 'stack', frame: 'portrait' } })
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
    nodes: [
      { options: { id: 'ig-model--stat-0', text: '62%', xPos: 0, yPos: 0, width: 200, height: 120 }, relationships: { associations: [] } },
      { options: { id: 'ig-footer--credit-0', text: 'Made as a slate in Slatebox', xPos: 0, yPos: 200, width: 200, height: 30, sbPart: { section: 'footer', slot: 'credit', index: 0 }, link: { show: true, type: 'url', data: 'https://app.slatebox.com/library/remote' } }, relationships: { associations: [] } },
    ] })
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
  if (input.shareId === 'remote' || input.kind === 'presentation') await env.run(env.person('admin'), 'library.review.feature', { itemId, action: 'index' })
  return itemId
}

test('an infographic is a slate in the infographic format: listed as a slate, filtered by format, counted, read and exported over exec and HTTP', async (t) => {
  const env = await setup(t)
  assert.equal(LIBRARY_KINDS.includes('infographic'), false, 'no kind of its own')
  const before = await env.run(visitor, 'library.stats', {})
  assert.equal(before.infographics, undefined, 'said once there is one')
  const itemId = await publish(env, { kind: 'slate', shareId: 'remote' })
  const slateId = await publish(env, { kind: 'slate', shareId: 'demo' })
  const stats = await env.run(visitor, 'library.stats', {})
  assert.deepEqual([stats.infographics, stats.slates], [1, 2])
  // the format filter (/infographics): the infographic slate only; the slate tab lists both
  const only = await env.run(visitor, 'library.list', { format: 'infographic' })
  assert.deepEqual(only.items.map((item) => [item.id, item.kind, item.format]), [[itemId, 'slate', 'infographic']])
  assert.equal(only.total, 1)
  const slates = await env.run(visitor, 'library.list', { kind: 'slate' })
  assert.ok(slates.items.some((item) => item.id === itemId) && slates.items.some((item) => item.id === slateId))
  // search still finds "infographic"
  assert.ok((await env.run(visitor, 'library.list', { q: 'infographic' })).items.some((item) => item.id === itemId))
  // its provenance travels with the published version
  const got = await env.run(visitor, 'library.get', { itemId })
  assert.deepEqual([got.item.kind, got.item.format], ['slate', 'infographic'])
  assert.equal(got.version.content.kind, 'slate')
  assert.deepEqual(got.version.content.slate.options.infographic.provenance.content.facts, REMOTE_WORK.facts)
  // over HTTP (the API and MCP read the same action): the format filter and the export
  const call = await env.world.serve(t)
  const listed = await call('/api/v1/library?format=infographic')
  assert.deepEqual([listed.status, listed.body.items.map((item) => item.id)], [200, [itemId]])
  assert.equal((await call('/api/v1/library/stats')).body.infographics, 1)
})

// Restated (owner 2026-12-06): an infographic is published at once, as a public course is; it is in the queue's New tab
// (or, missing a check, link only in Catalog requests, where an administrator opens its review copy first).
test('an infographic slate publishes as a slate, at once and in the queue; a copy is an ordinary slate of the copier\'s, its credit linking to it', async (t) => {
  const env = await setup(t)
  const ada = env.person('owner')
  // a kind that is none of the library's is refused; kind infographic (callers from before infographics were slates) is
  // read as the slate it is, so the same item is published either way (core.mjs submit)
  await assert.rejects(env.run(ada, 'library.submit', { kind: 'poster', shareId: 'remote', summary: 'No such kind' }), { status: 400 })
  const sent = await env.run(ada, 'library.submit', { kind: 'slate', shareId: 'remote', summary: 'Most knowledge workers are hybrid now', category: 'make' })
  assert.equal(sent.status, 'published')
  const tab = sent.listing.state === 'listed' ? 'auto_published' : 'catalog_review'
  const queue = await env.run(env.person('admin'), 'library.review.queue', { status: tab, kind: 'slate' })
  assert.deepEqual(queue.items.map((item) => [item.id, item.format]), [[sent.itemId, 'infographic']])
  if (sent.listing.state === 'in_review') {
    await env.run(env.person('admin'), 'library.review.open', { itemId: sent.itemId })
    await env.run(env.person('admin'), 'library.review.approve', { itemId: sent.itemId })
  }
  // someone else opens a copy: a private slate of theirs, its facts and sources kept, its credit linking to the copy
  const fork = await env.run(env.person('other'), 'library.fork', { itemId: sent.itemId })
  assert.match(fork.url, new RegExp(`/canvas/${fork.shareId}$`))
  assert.equal(fork.title, 'State of Remote Work')
  const copy = env.world.slate(fork.shareId)
  assert.equal(copy.userId, 'other')
  assert.equal(copy.options.infographic.v, 2)
  assert.equal(copy.options.infographic.provenance.content.facts.find((fact) => fact.id === 'f-hybrid').source.title, 'Design test sample data')
  assert.deepEqual(copy.options.infographic.provenance.from, { itemId: sent.itemId, version: 1 })
  assert.equal(copy.libraryOrigin.kind, 'slate')
  assert.equal(copy.nodes[0].options.text, '62%')
  assert.match(copy.nodes.find((n) => n.options.id === 'ig-footer--credit-0').options.link.data, new RegExp(`/canvas/${fork.shareId}$`))
})

test('a slate or infographic sent with its presentation says so, plays it, and a copy brings it along; leaving it out is a choice', async (t) => {
  // The infographic's presentation is published (isPublished: true), so it goes by default (privacy rule: only a
  // published deck goes without withPresentation).
  const decks = new Map([['remote:owner', DECK], ['remote:published', DECK], ['demo:owner', { ...DECK, _id: 'deck2', name: 'Welcome' }]])
  const env = await setup(t, { decks })
  const itemId = await publish(env, { kind: 'slate', shareId: 'remote' })
  const listed = (await env.run(visitor, 'library.list', { format: 'infographic' })).items[0]
  assert.deepEqual([listed.preview.presentation, listed.preview.steps], [true, 3])
  assert.equal(hasPresentation(listed), true)
  const badge = presentationBadge(listed)
  // an infographic slate's card says what it is (infographic-native-ui.test.mjs: "This infographic slate has a presentation")
  assert.deepEqual([badge.label, badge.ariaLabel, badge.play], [PRESENTATION_BADGE, 'This infographic slate has a presentation of 3 steps', `/library/${listed.slug}/play`])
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

test('the generation switch never hides an infographic slate: listed, counted, read, copied and published with it off', async (t) => {
  const env = await setup(t)
  env.flag.on = false
  const itemId = await publish(env, { kind: 'slate', shareId: 'remote' })
  assert.equal((await env.run(visitor, 'library.stats', {})).infographics, 1)
  assert.deepEqual((await env.run(visitor, 'library.list', { format: 'infographic' })).items.map((item) => item.id), [itemId])
  assert.equal((await env.run(visitor, 'library.get', { itemId })).item.format, 'infographic')
  const fork = await env.run(env.person('other'), 'library.fork', { itemId })
  assert.ok(fork.shareId)
  assert.ok((await env.run(env.person('owner'), 'library.mine', {})).items.some((item) => item.id === itemId))
})

// Restated for native slates (spec §12, B): an infographic is a slate, so there is no Infographics tab or queue filter;
// /infographics is the library filtered to the infographic format (format=infographic).
test('the gallery words: no Infographics tab, the infographic format is a filter; an empty one says how to add one', () => {
  assert.deepEqual(kindTabsFor({ recipes: true, infographics: true }).map((tab) => tab.label), ['All', 'Smart components', 'Slates', 'Presentations', 'Courses', 'Recipes'])
  assert.ok(!kindTabsFor({ infographics: true }).some((tab) => tab.id === 'infographic'))
  assert.deepEqual(tabsShown({ infographics: 0 }), { recipes: false, infographics: true })
  // an infographic is a slate: never a listed kind of its own (the gallery filters slates by format)
  assert.deepEqual(listedKinds({ infographicsOn: true, recipesOn: true }), ['component', 'slate', 'presentation', 'course', 'recipe'])
  assert.deepEqual(listedKinds(), ['component', 'slate', 'presentation', 'course'])
  assert.equal(countLine({ components: { total: 20 }, slates: 13, presentations: 6, infographics: 2 }), '20 smart components, 13 slates, 6 presentations, 2 infographics')
  assert.equal(emptyTabText({ format: 'infographic' }), 'Make an infographic in Ask Slatebox, then publish it here.')
  assert.equal(emptyTabText({ format: 'infographic', q: 'tax' }), 'Nothing matches “tax”.')
  assert.equal(readGalleryQuery('?kind=infographic').kind, null)
  assert.equal(readGalleryQuery('?format=infographic').format, 'infographic')
  assert.equal(previewLabel({ kind: 'slate', format: 'infographic', title: 'Remote work', preview: { notes: 2 } }), 'A picture of the infographic slate Remote work, 2 notes')
  assert.ok(!kindFiltersFor({ infographics: true }).some((entry) => entry.id === 'infographic'))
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
    const sent = await env.run(env.person('owner'), 'library.submit', { summary: 'Hybrid work', category: 'make', ...input })
    const { itemId } = sent
    // an infographic slate is published at once (in review only when it misses a check), as the publish helper takes it
    let reviewShareId = null
    if (sent.status !== 'published' || sent.listing?.state === 'in_review') {
      ;({ reviewShareId } = await env.run(env.person('admin'), 'library.review.open', { itemId }))
      await env.run(env.person('admin'), 'library.review.approve', { itemId })
    }
    return { itemId, reviewShareId, deck: (await env.run(visitor, 'library.get', { itemId })).version.content.deck }
  }
  // Unpublished deck, no flag: not sent.
  {
    const env = await setup(t, { decks: new Map([['remote:owner', UNPUBLISHED]]) })
    const { deck } = await sentDeck(env, { kind: 'slate', shareId: 'remote' })
    assert.equal(deck, undefined, 'an unpublished deck is never sent by default')
  }
  // Published deck, no flag: sent.
  {
    const env = await setup(t, { decks: new Map([['remote:owner', UNPUBLISHED], ['remote:published', DECK]]) })
    const { deck } = await sentDeck(env, { kind: 'slate', shareId: 'remote' })
    assert.equal(deck?.name, 'Remote work, in five steps', 'the published deck goes by default')
  }
  // Unpublished deck, explicit true: sent (the author's own latest deck).
  {
    const env = await setup(t, { decks: new Map([['remote:owner', UNPUBLISHED]]) })
    const { deck } = await sentDeck(env, { kind: 'slate', shareId: 'remote', withPresentation: true })
    assert.equal(deck?.name, 'Draft deck')
    assert.equal(deck?.isPublished, undefined, 'nothing of its owner goes with it')
  }
  // Published deck, explicit false: not sent.
  {
    const env = await setup(t, { decks: new Map([['remote:owner', DECK], ['remote:published', DECK]]) })
    const { deck } = await sentDeck(env, { kind: 'slate', shareId: 'remote', withPresentation: false })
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
  const sent = await env.run(agent, 'library.submit', { kind: 'slate', shareId: 'remote', summary: 'Hybrid work', category: 'make' })
  const { itemId } = sent
  if (sent.status !== 'published' || sent.listing?.state === 'in_review') {
    await env.run(env.person('admin'), 'library.review.open', { itemId })
    await env.run(env.person('admin'), 'library.review.approve', { itemId })
  }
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

test('an infographic slate\'s item page names it and is its own canonical page, whatever the generation switch says', () => {
  const item = { slug: 'remote-work-ab12', status: 'published', kind: 'slate', format: 'infographic', origin: 'user', title: 'Remote work', summary: 'Hybrid now', authorName: 'Ada' }
  const where = { appOrigin: 'https://app.slatebox.test', siteOrigin: 'https://slatebox.test' }
  const head = libraryItemHead(item, { ...where, infographicsOn: true })
  // its share title, picture and structured data (library-infographics-catalog.test.mjs reads them in full)
  assert.match(head, /<meta property="og:title" content="Remote work · Infographic · Slatebox">/)
  assert.match(head, /<meta property="og:image" content="https:\/\/app\.slatebox\.test\/library\/remote-work-ab12\/og\.png">/)
  assert.match(head, /<link rel="canonical" href="https:\/\/app\.slatebox\.test\/library\/remote-work-ab12">/)
  assert.equal(libraryItemHead(item, where), head, 'the switch never hides a slate')
  // Restated (owner 2026-12-06): a person's slate has no page on the site, so its own page is canonical; Slatebox's own
  // slates keep the marketing copy.
  assert.match(libraryItemHead({ ...item, format: undefined }, where), /href="https:\/\/app\.slatebox\.test\/library\/remote-work-ab12"/, 'a person\'s slate is its own canonical page')
  // Restated (agent reach 2026-12-13): only once the site has built that page (its manifest lists it), never a 404
  assert.match(libraryItemHead({ ...item, format: undefined, origin: 'builtin' }, { ...where, siteSlugs: new Set(['remote-work-ab12']) }), /href="https:\/\/slatebox\.test\/gallery\/remote-work-ab12\/"/, 'a Slatebox slate keeps the marketing copy as canonical')
  assert.match(libraryItemHead({ ...item, format: undefined, origin: 'builtin' }, where), /href="https:\/\/app\.slatebox\.test\/library\/remote-work-ab12"/, 'a Slatebox slate the site has no page for yet is its own canonical page')
})

test('the pages: the card shows the badge and Play outside its link; Play opens the deck full screen; Share publishes an infographic as one', () => {
  const card = app('imports/ui/components/library/gallery/LibraryCard.jsx')
  // (one actions row since the card scale, 2026-12-17: Play and Add to project side by side, both after the link)
  assert.match(card, /<\/CardActionArea>\s*(\{\/\*[\s\S]*?\*\/\}\s*)?\{\(deck \|\| onAddToProject\) && \(\s*<CardActions data-library-card-actions=""[^\n]*\n\s*\{deck && <Button[^\n]*data-library-play=""/, 'Play sits outside the card link')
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
  ig.provenance.content.facts.push(
    { id: 'f-own', text: 'Notes on the team slate', display: '12', source: { kind: 'slate', ref: 'privateShareId1', title: 'Team plan' }, status: 'sourced' },
    { id: 'f-untitled', text: 'Selected notes', display: '3', source: { kind: 'slate', ref: 'privateShareId2' }, status: 'sourced' },
  )
  const row = { _id: 's1', shareId: 'remote', userId: 'owner', options: { name: 'State of Remote Work', infographic: ig }, nodes: [] }
  const snap = snapshotSlate(row)
  const facts = Object.fromEntries(snap.options.infographic.provenance.content.facts.map((fact) => [fact.id, fact]))
  assert.deepEqual(facts['f-own'].source, { kind: 'slate', title: 'Team plan' })
  assert.deepEqual(facts['f-untitled'].source, { kind: 'slate', title: 'A slate' })
  assert.ok(!JSON.stringify(snap).includes('privateShareId'))
  // Other sources are kept as they are, and the author's own slate is not changed.
  assert.deepEqual(facts['f-hybrid'].source, REMOTE_WORK.facts.find((fact) => fact.id === 'f-hybrid').source)
  assert.equal(row.options.infographic.provenance.content.facts.find((fact) => fact.id === 'f-own').source.ref, 'privateShareId1')
})
