// The library gallery (library spec §7.1, §7.6): what /library and /library/<slug> read and do, through the same
// library.* actions the pages call. The list filters by kind and category; a visitor sees published items only; a
// guest's copy is a private slate that remembers where it came from; a component goes on a new slate or beside a
// slate's boards (a preview first, at most 8 boards); every use is counted; slatebox.com's ?copy=1 runs once. Also
// the gallery's words (galleryCopy.mjs) and the item page's head for share previews (server/library/item-meta.mjs).
// scripts/library-gallery.spec.mjs runs the same flows in a browser.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { makeExecWorld } from './exec-test-world.mjs'
import { libraryCollection, makeLibrary } from './library-test-stores.mjs'
import { principalFromUser } from '../web/app/server/actions/principal.mjs'
import { API_TOKEN_SCOPES } from '../web/app/server/api-token-core.mjs'
import {
  authorLine, CATEGORY_CHIPS, FORMAT_CHIP, categoryChipsFor, chipAriaLabel, countLine, emptyCategory, facetScope, forkErrorText, galleryQuery, KIND_TABS, licenseLine, listInput, provenanceLine, readCopyRequest,
  readGalleryQuery, usesLine, versionLine, monthDayYear,
} from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
import { libraryItemHead, librarySlugOf } from '../web/app/server/library/item-meta.mjs'
import { libraryList } from '../web/app/server/actions/library-read.mjs'
import { READS, READY_GROUPS, readyCards } from '../web/app/imports/api/common/make/ready.mjs'

const visitor = { kind: 'visitor', userId: null, scopes: [] }

async function setup(t) {
  const world = makeExecWorld()
  t.after(() => world.close())
  await world.libraryReady
  world.users.docs.push({ _id: 'guest1', isAnonymous: true })
  const person = userId => principalFromUser(world.users.docs.find(user => user._id === userId), API_TOKEN_SCOPES)
  const run = (principal, id, input, options) => world.registry.run(principal, id, input, options).then(result => result.body)
  return { world, person, run }
}

// Ada's slate published to the library (submitted, then approved by the administrator).
async function publishedSlate(env, { shareId = 'demo', summary = 'A welcome note and a second one', category = 'plan' } = {}) {
  const ada = env.person('owner')
  const { itemId } = await env.run(ada, 'library.submit', { kind: 'slate', shareId, summary, category }, { confirmed: true })
  await env.run(env.person('admin'), 'library.review.open', { itemId })
  await env.run(env.person('admin'), 'library.review.approve', { itemId }, { confirmed: true })
  return itemId
}

test('the list filters by kind and category, and a visitor sees published items only', async (t) => {
  const env = await setup(t)
  const slateId = await publishedSlate(env)
  // A submission waiting for review is in nobody's gallery.
  await env.run(env.person('owner'), 'library.submit', { kind: 'slate', shareId: 'many', summary: 'Many notes' }, { confirmed: true })

  const all = await env.run(visitor, 'library.list', listInput({}))
  // the catalog's 25 entries, round 2's six smart components and the one published slate
  assert.equal(all.total, 32)
  const slates = await env.run(visitor, 'library.list', listInput({ kind: 'slate' }))
  assert.deepEqual(slates.items.map(item => item.id), [slateId])
  const decide = await env.run(visitor, 'library.list', listInput({ kind: 'component', category: 'decide' }))
  assert.ok(decide.items.length > 0)
  assert.ok(decide.items.every(item => item.kind === 'component' && item.category === 'decide'))
  assert.ok(decide.items.some(item => item.slug === 'pros-cons'))
  const plan = await env.run(visitor, 'library.list', listInput({ category: 'plan' }))
  assert.ok(plan.items.some(item => item.id === slateId) && plan.items.some(item => item.kind === 'component'))
  const found = await env.run(visitor, 'library.list', listInput({ q: 'pros' }))
  assert.ok(found.items.some(item => item.slug === 'pros-cons'))
  // The item page: a published item reads; anything else is not found for a visitor.
  const page = await env.run(visitor, 'library.get', { itemId: 'pros-cons' })
  assert.equal(page.version.content.kind, 'component')
  assert.equal(page.item.status, undefined)
  const waiting = env.world.library.items.docs.find(doc => doc.status === 'submitted')
  await assert.rejects(env.run(visitor, 'library.get', { itemId: waiting.slug }), { status: 404 })
  // The count line reads the stats.
  assert.equal(countLine(await env.run(visitor, 'library.stats', {})), '31 smart components, 1 slate, 0 presentations')
})

test('Boards in the library holds boards: no design and no infographic, however many newer ones there are (All boards on the start page)', async (t) => {
  const env = await setup(t)
  const board = await publishedSlate(env)
  // newer than the board, and more of them than one page holds
  const { docs } = env.world.library.items, own = docs.find(({ _id }) => _id === board)
  const more = (id, change) => docs.push({ ...structuredClone(own), _id: id, slug: id, title: id, publishedAt: new Date(Date.now() + 60000), ...change })
  for (let i = 0; i < 26; i++) more(`design-${i}`, { category: 'make' })
  more('sheet', { format: 'infographic' })
  const input = listInput(readGalleryQuery(READY_GROUPS.boards.to.split('?')[1]))
  const page = (principal, asked) => env.world.registry.run(principal, 'library.list', asked, { inPage: true }).then(({ body }) => body)
  for (const principal of [visitor, env.person('owner')]) {
    const { items, total, facets, next } = await page(principal, input)
    assert.deepEqual([items.map(({ id }) => id), total, next], [[board], 1, undefined])
    // its chips count the same boards, and lead to them
    assert.deepEqual(categoryChipsFor(facets).map(({ id, count }) => [id, count]), [[null, 1], ['plan', 1]])
    assert.deepEqual((await page(principal, { ...input, category: 'make' })).items, [])
  }
  // the page's own filter alone: an agent, a token and the tools it is served as are asked as before
  await assert.rejects(env.run(visitor, 'library.list', input), { status: 400 })
  assert.deepEqual(libraryList.input.properties.format.enum, ['infographic'])
  assert.deepEqual([galleryQuery(readGalleryQuery('?kind=slate&format=board')), FORMAT_CHIP.board], ['?kind=slate&format=board', 'Boards'])
})

test('the start page is given what has been looked at first and the team\'s own after it, however many newer ones wait', async (t) => {
  const { items: { docs }, library, ready } = makeLibrary({ slates: libraryCollection(), saveCore: {}, users: { ana: { orgId: 'ours', name: 'Ana' }, cy: { orgId: 'theirs', name: 'Cy' } } })
  await ready
  const seen = docs.find(({ kind, status }) => kind === 'component' && status === 'published'), [read] = READS.presentations
  const add = (id, change) => docs.push({ ...structuredClone(seen), _id: id, slug: id, title: id, kind: 'presentation', publishedAt: new Date(Date.now() + 60000), ...change })
  add('looked-at', { publishedAt: new Date(0) })
  for (let i = 0; i < 60; i++) add(`waits-${i}`, { origin: 'user', authorId: 'zz', listing: { visibility: 'public', catalog: 'listed', indexable: false } })
  for (let i = 0; i < 60; i++) add(`ours-${i}`, { origin: 'user', authorId: 'zz', status: 'draft', publishedAt: undefined, team: { orgId: 'ours', version: 1 } })
  const ask = async (userId, input) => (await library.list(userId ? { kind: 'person', userId, scopes: [] } : visitor, input)).items
  for (const other of [null, 'cy']) assert.deepEqual((await ask(other, read)).map(({ id }) => id), ['looked-at'])
  const mine = await ask('ana', read)
  assert.deepEqual([mine.length, mine[0].id], [read.limit, 'looked-at'])
  assert.ok(mine.slice(1).every(({ id, audience }) => id.startsWith('ours-') && audience === 'team'))
  assert.equal(readyCards('presentations', [{ items: mine }]).length, read.limit, 'and the page shows all it was given')
  assert.equal(readyCards('presentations', [{ items: await ask(null, { ...read, audience: undefined }) }]).length, 0, 'asked as before, the filter is empty')
  // the page's own question: a token, an agent and exec are held to the one that is served
  const env = await setup(t)
  assert.equal((await env.world.registry.run(visitor, 'library.list', read, { inPage: true })).status ?? 200, 200)
  await assert.rejects(env.run(visitor, 'library.list', read), { status: 400 })
  assert.deepEqual(libraryList.input.properties.audience.enum, ['public', 'team'])
})

test('each tab counts what its categories hold, so the gallery shows only chips that lead somewhere (owner 2026-12-02)', async (t) => {
  const env = await setup(t)
  const slateId = await publishedSlate(env)
  // The Slates tab: one slate, in Plan. Its facets say so, and only All and Plan are offered, with their counts.
  const slates = await env.run(visitor, 'library.list', listInput({ kind: 'slate' }))
  assert.deepEqual(slates.facets, { all: 1, categories: { plan: 1, decide: 0, meetings: 0, track: 0, map: 0, make: 0, learn: 0 } })
  assert.deepEqual(categoryChipsFor(slates.facets).map(chip => [chip.id, chip.count]), [[null, 1], ['plan', 1]])
  // A chosen category leaves the counts as they are: they describe the tab, not the chip.
  const planned = await env.run(visitor, 'library.list', listInput({ kind: 'slate', category: 'plan' }))
  assert.deepEqual(planned.facets, slates.facets)
  assert.deepEqual(planned.items.map(item => item.id), [slateId])
  // Every chip a tab offers leads to items: its count is what the list answers for it.
  for (const kind of [null, 'component', 'slate', 'presentation']) {
    const tab = await env.run(visitor, 'library.list', listInput({ kind }))
    assert.equal(tab.facets.all, tab.total, `${kind ?? 'all'}: All counts the whole tab`)
    for (const chip of categoryChipsFor(tab.facets).filter(one => one.id)) {
      const shown = await env.run(visitor, 'library.list', listInput({ kind, category: chip.id }))
      assert.ok(shown.total > 0, `${kind ?? 'all'} › ${chip.label} is not empty`)
      assert.equal(shown.total, chip.count)
    }
  }
  // The components tab offers the categories its built-ins fill (Map has no smart component).
  const components = await env.run(visitor, 'library.list', listInput({ kind: 'component' }))
  assert.deepEqual(categoryChipsFor(components.facets).map(chip => chip.label), ['All', 'Plan', 'Decide', 'Meetings', 'Track', 'Make & print', 'Learn'])
  // Words narrow the counts too.
  const pros = await env.run(visitor, 'library.list', listInput({ kind: 'component', q: 'pros' }))
  assert.equal(pros.facets.categories.decide, pros.total)
  assert.equal(pros.facets.categories.plan, 0)
  // Only the first page counts; a later page leaves them out.
  const later = await env.run(visitor, 'library.list', { ...listInput({ kind: 'component' }), limit: 2, cursor: '2' })
  assert.equal(later.facets, undefined)
})

test('category chips: only the ones with items, the chosen one kept, a chosen empty one dropped from the filters', () => {
  const facets = { all: 4, categories: { plan: 0, decide: 0, meetings: 0, track: 0, map: 3, make: 0 } }
  assert.deepEqual(categoryChipsFor(facets).map(chip => [chip.label, chip.count]), [['All', 4], ['Map', 3]])
  // A search can leave the chosen category empty: its chip stays, so the person sees what is chosen and can change it.
  assert.deepEqual(categoryChipsFor(facets, 'decide').map(chip => [chip.label, chip.count]), [['All', 4], ['Decide', 0], ['Map', 3]])
  // Before the first answer (or from a server without facets): every chip, without counts.
  assert.deepEqual(categoryChipsFor(null).map(chip => chip.label), CATEGORY_CHIPS.map(chip => chip.label))
  assert.equal(categoryChipsFor(null)[0].count, undefined)
  assert.equal(chipAriaLabel({ label: 'Map', count: 3 }), 'Map, 3 items')
  assert.equal(chipAriaLabel({ label: 'Map', count: 1 }), 'Map, 1 item')
  assert.equal(chipAriaLabel({ label: 'All' }), 'All')
  // A chosen category the tab holds nothing in is dropped (a tab change, an old link), unless words were typed.
  assert.equal(emptyCategory({ category: 'decide', q: '' }, facets), true)
  assert.equal(emptyCategory({ category: 'map', q: '' }, facets), false)
  assert.equal(emptyCategory({ category: 'decide', q: 'retro' }, facets), false)
  assert.equal(emptyCategory({ category: 'decide', q: '' }, null), false, 'not before the counts are known')
  assert.equal(emptyCategory({ category: null, q: '' }, facets), false)
  // Counts kept from another tab (its answer not in yet) never drop this tab's category.
  assert.equal(emptyCategory({ kind: 'component', category: 'decide', q: '' }, { ...facets, scope: facetScope({ kind: 'slate' }) }), false)
  assert.equal(emptyCategory({ kind: 'slate', category: 'decide', q: '' }, { ...facets, scope: facetScope({ kind: 'slate', q: ' ' }) }), true)
  // The page draws its chips from the counts, and holds back "Nothing here yet" while it drops an empty category.
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Library.jsx', import.meta.url), 'utf8')
  assert.match(page, /categoryChipsFor\(facets, filters\.category\)\.map/)
  assert.match(page, /if \(answer\.facets\) setFacets\(\{ \.\.\.answer\.facets, scope: facetScope\(filters\) \}\)/)
  assert.match(page, /emptyCategory\(filters, facets\)/)
  assert.match(page, /list\.total === 0 && !loading && !error && !dropCategory/)
  assert.doesNotMatch(page, /CATEGORY_CHIPS\.map/)
})

test('a guest opens a copy of a published slate: a private slate of theirs, its provenance kept; copies count once per signed-in person', async (t) => {
  const env = await setup(t)
  const itemId = await publishedSlate(env)
  const guest = env.person('guest1')
  const made = await env.run(guest, 'library.fork', { itemId })
  const copy = env.world.slate(made.shareId)
  assert.equal(copy.userId, 'guest1')
  assert.equal(copy.options.isPrivate, true)
  assert.notEqual(copy.options.isPublic, true)
  assert.deepEqual(copy.libraryOrigin, { itemId, version: 1, kind: 'slate', title: 'Demo', authorName: 'Ada' }, 'the copy credits its author (the version published, the one its page shows)')
  assert.equal(copy.library, undefined)
  assert.equal((await env.run(visitor, 'library.get', { itemId })).item.counts.copies, 0, 'a guest is never counted')
  const ben = env.person('other')
  await env.run(ben, 'library.fork', { itemId })
  await env.run(ben, 'library.fork', { itemId })
  assert.equal((await env.run(visitor, 'library.get', { itemId })).item.counts.copies, 1, 'one person counts once, however often they copy')
  // The visitor's page makes them a guest before it forks; a visitor principal itself is refused.
  await assert.rejects(env.run(visitor, 'library.fork', { itemId }), err => err.status === 401 || err.status === 403)
})

test('a component goes on a new slate, or beside a slate\'s boards after a preview, at most 8 boards; each person\'s adds count once', async (t) => {
  const env = await setup(t)
  const ada = env.person('owner')
  const before = (await env.run(visitor, 'library.get', { itemId: 'pros-cons' })).item.counts.adds
  // A new slate holding the board alone.
  const fresh = await env.run(ada, 'library.fork', { itemId: 'pros-cons' })
  assert.equal(fresh.boardId, 'main')
  const made = env.world.slate(fresh.shareId)
  assert.equal(made.creative.model.workshop.title, 'Pros and cons')
  assert.equal(made.libraryOrigin.itemId, 'builtin-pros-cons')
  // Beside the boards of that slate: a preview (nothing saved) with the ghost's place, then the save.
  const preview = await env.run(ada, 'library.fork', { itemId: 'retro', targetShareId: fresh.shareId, mode: 'preview' })
  assert.equal(preview.boardId, 'b2')
  assert.ok(preview.canvas.workshop && Number.isFinite(preview.canvas.origin.x))
  assert.equal(Object.keys(env.world.slate(fresh.shareId).boards ?? {}).length, 0)
  const saved = await env.run(ada, 'library.fork', { itemId: 'retro', targetShareId: fresh.shareId, expectedRevision: preview.revision })
  assert.equal(saved.boardId, 'b2')
  assert.equal(Object.keys(env.world.slate(fresh.shareId).boards).length, 1)
  // Up to 8 boards; the ninth is refused with the sentence the page shows.
  for (let i = 0; i < 6; i++) await env.run(ada, 'library.fork', { itemId: 'triage', targetShareId: fresh.shareId })
  const full = await env.run(ada, 'library.fork', { itemId: 'triage', targetShareId: fresh.shareId }).catch(err => err)
  assert.equal(full.code, 'component_opens_new_slate')
  assert.match(full.message, /This slate holds 8 boards/)
  assert.match(forkErrorText({ error: full.code, reason: full.message }), /This slate holds 8 boards/)
  assert.equal((await env.run(visitor, 'library.get', { itemId: 'pros-cons' })).item.counts.adds, before + 1)
  assert.equal((await env.run(visitor, 'library.get', { itemId: 'triage' })).item.counts.adds, 1, 'six adds by one person count once')
})

test('slatebox.com\'s ?copy=1 runs once: the page reads the flag, then puts the URL back without it', () => {
  assert.deepEqual(readCopyRequest('?copy=1'), { copy: true, rest: '' })
  assert.deepEqual(readCopyRequest('?copy=1&utm=site'), { copy: true, rest: '?utm=site' })
  assert.deepEqual(readCopyRequest(''), { copy: false, rest: '' })
  assert.deepEqual(readCopyRequest('?copy=0'), { copy: false, rest: '' })
  const page = readFileSync(new URL('../web/app/imports/ui/pages/LibraryItem.jsx', import.meta.url), 'utf8')
  // The flag is read once (a ref), cleared before the copy runs, and the URL replaced so Back never copies again.
  assert.match(page, /const copyAsked = useRef\(readCopyRequest\(location\.search\)\.copy\)/)
  assert.match(page, /copyAsked\.current = false\n\s*navigate\(\{ search: readCopyRequest\(location\.search\)\.rest \}, \{ replace: true \}\)\n\s*use\(null\)/)
  // A visitor becomes a guest first (libraryApi.fork), never a sign-up wall.
  const client = readFileSync(new URL('../web/app/imports/api/client/library.js', import.meta.url), 'utf8')
  assert.match(client, /fork: async \(input\) => \{\n\s*await asSomeone\(\)/)
})

test('the gallery\'s words: tabs, chips, author, provenance, uses, license, version, and the URL its filters live in', () => {
  assert.deepEqual(KIND_TABS.map(tab => tab.label), ['All', 'Smart components', 'Slates', 'Presentations', 'Courses'])
  assert.deepEqual(CATEGORY_CHIPS.map(chip => chip.label), ['All', 'Plan', 'Decide', 'Meetings', 'Track', 'Map', 'Make & print', 'Learn'])
  assert.equal(countLine({ components: { total: 1 }, slates: 2, presentations: 1 }), '1 smart component, 2 slates, 1 presentation')
  assert.equal(authorLine({ origin: 'builtin', authorName: 'Slatebox' }), 'Built by Slatebox')
  assert.equal(authorLine({ origin: 'user', authorName: 'Ada Lee' }), 'By Ada Lee')
  assert.deepEqual(provenanceLine({ provenance: { branchedFrom: { itemId: 'builtin-retro', version: 1, title: 'Retro' } } }), { text: 'Branched from', title: 'Retro', itemId: 'builtin-retro' })
  assert.deepEqual(provenanceLine({ provenance: { forkedFrom: { itemId: 'x', version: 2, title: 'Plan' } } }), { text: 'Copy of', title: 'Plan', itemId: 'x' }, 'one word for copying: a slate or presentation is a copy, a component a branch')
  assert.equal(provenanceLine({ provenance: {} }), null)
  assert.equal(usesLine({ kind: 'component', counts: { adds: 3, branches: 1 } }), 'Added to slates 3 times · branched once')
  assert.equal(usesLine({ kind: 'component', counts: { adds: 0, branches: 2 } }), 'Branched twice')
  assert.equal(usesLine({ kind: 'slate', counts: { copies: 1 } }), 'Copied once')
  assert.equal(usesLine({ kind: 'slate', counts: {} }), '')
  assert.equal(licenseLine({ origin: 'user', authorName: 'Ada Lee' }), 'Free to use, change and share under CC BY 4.0, crediting Ada Lee.')
  // A share-alike item (the catalog decks adapted from CC BY-SA 4.0 sources) is listed under its own license, never CC BY.
  assert.equal(licenseLine({ origin: 'builtin', license: 'CC-BY-SA-4.0' }), 'Free to use, change and share under CC BY-SA 4.0, crediting Slatebox. Copies stay CC BY-SA.')
  assert.equal(licenseLine({ origin: 'builtin', license: 'CC-BY-4.0' }), 'Free to use, change and share under CC BY 4.0, crediting Slatebox.')
  // Slatebox's own finished designs need no credit (docs/design-rights.md); anybody else's design, a copy of ours that
  // somebody published, and every other built-in item keep the library's license.
  const ours = { origin: 'builtin', kind: 'slate', slug: 'design-bunday', license: 'CC-BY-4.0' }
  assert.equal(licenseLine(ours), 'Free to use, change and share, for your business and in print too. No credit needed.')
  assert.match(licenseLine({ ...ours, origin: 'user', authorName: 'Ada Lee' }), /under CC BY 4\.0, crediting Ada Lee\.$/)
  assert.match(licenseLine({ ...ours, slug: 'swot-analysis' }), /under CC BY 4\.0, crediting Slatebox\.$/)
  // The version shown is the stored publishedVersion: what approval said, what the thread says, what a branch names.
  assert.equal(versionLine({ publishedAt: '2026-11-23T12:00:00Z', publishedVersion: 1 }, { n: 1 }), 'Version 1 · published Nov 23, 2026')
  assert.equal(versionLine({ publishedAt: '2026-11-23T12:00:00Z', publishedVersion: 3, publishedCount: 2 }, { n: 3 }), 'Version 3 · published Nov 23, 2026')
  assert.equal(versionLine({ status: 'submitted' }), '')
  assert.deepEqual(readGalleryQuery('?kind=slate&category=plan&q=retro&sort=popular'), { kind: 'slate', category: 'plan', sort: 'popular', q: 'retro' })
  assert.deepEqual(readGalleryQuery('?kind=nope&category=all&sort=old'), { kind: null, category: null, sort: 'new', q: '' })
  assert.equal(galleryQuery({ kind: 'component', category: null, sort: 'new', q: ' ' }), '?kind=component')
  assert.equal(galleryQuery({}), '')
  assert.deepEqual(listInput({ kind: 'slate', sort: 'popular' }, '24'), { kind: 'slate', sort: 'popular', limit: 24, cursor: '24' })
  // Plain words, no vendor names.
  const words = readFileSync(new URL('../web/app/imports/ui/components/library/gallery/galleryCopy.mjs', import.meta.url), 'utf8')
  assert.doesNotMatch(words, /OpenAI|Anthropic|Claude|GPT|Gemini|Llama|DeepInfra|Mongo|Meteor\b/)
})

test('an item page\'s head: share-preview tags, the marketing site\'s copy as canonical, noindex for anything unpublished', () => {
  assert.equal(librarySlugOf('/library/pros-cons'), 'pros-cons')
  assert.equal(librarySlugOf('/library/pros-cons/'), 'pros-cons')
  assert.equal(librarySlugOf('/library/mine'), null)
  assert.equal(librarySlugOf('/library'), null)
  assert.equal(librarySlugOf('/library/a/b'), null)
  assert.equal(librarySlugOf('/library/%E0%A4%A'), null)
  const item = { status: 'published', slug: 'weekly-retro-abc123', kind: 'component', origin: 'user', title: 'Weekly "retro"', summary: 'Three <columns>', authorName: 'Ada', publishedAt: new Date('2026-11-23T12:00:00Z') }
  const head = libraryItemHead(item, { appOrigin: 'https://app.slatebox.com/', siteOrigin: 'https://slatebox.com' })
  assert.match(head, /<meta property="og:title" content="Weekly &quot;retro&quot; · Smart component · Slatebox library">/)
  assert.match(head, /<meta property="og:description" content="Three &lt;columns&gt;">/)
  assert.match(head, /<meta property="og:url" content="https:\/\/app\.slatebox\.com\/library\/weekly-retro-abc123">/)
  // Restated (owner 2026-12-06, site per-item pages): a person's item has no page on the site, so its canonical is the
  // app's own; Slatebox's own items keep the site's gallery page.
  assert.match(head, /<link rel="canonical" href="https:\/\/app\.slatebox\.com\/library\/weekly-retro-abc123">/)
  // Restated (agent reach 2026-12-13): Slatebox's own item names the site's gallery page only once the site has built it
  // (its manifest lists the slug: siteSlugs); before that, and when the manifest cannot be read, its own page here.
  const cloud = { appOrigin: 'https://app.slatebox.com/', siteOrigin: 'https://slatebox.com' }
  assert.match(libraryItemHead({ ...item, origin: 'builtin' }, { ...cloud, siteSlugs: new Set(['weekly-retro-abc123']) }), /<link rel="canonical" href="https:\/\/slatebox\.com\/gallery\/weekly-retro-abc123\/">/)
  assert.match(libraryItemHead({ ...item, origin: 'builtin' }, cloud), /<link rel="canonical" href="https:\/\/app\.slatebox\.com\/library\/weekly-retro-abc123">/)
  assert.match(head, /<meta name="author" content="Ada">/)
  // A self-hosted install has no marketing site: its own page is canonical.
  assert.match(libraryItemHead(item, { appOrigin: 'https://boards.example', siteOrigin: null }), /<link rel="canonical" href="https:\/\/boards\.example\/library\/weekly-retro-abc123">/)
  assert.equal(libraryItemHead(null, { appOrigin: 'x' }), '<meta name="robots" content="noindex">')
  assert.equal(libraryItemHead({ ...item, status: 'submitted' }, { appOrigin: 'x' }), '<meta name="robots" content="noindex">')
})

test('the nav names the library, for everyone, in place of community slates', () => {
  const main = readFileSync(new URL('../web/app/imports/ui/Main.jsx', import.meta.url), 'utf8')
  assert.match(main, /title: 'Library',\n\s*path: '\/library',\n\s*icon: <LibraryBooksIcon \/>,\n\s*show: true,/)
  assert.doesNotMatch(main, /Community slates/)
})

// Boot TBT (2026-12-14): the item page's first render set up Intl's date data for its version line (about 60 ms of a
// phone's main thread, 4x). The line is written by hand, the same words Intl writes.
test('the version line writes its date without Intl, as en-US writes it in UTC (American dates in the library since 2026-12-28)', () => {
  const realDate = Date.prototype.toLocaleDateString
  const realFormat = Intl.DateTimeFormat
  const intl = { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }
  const expected = (at) => realDate.call(new Date(at), 'en-US', intl)
  try {
    Date.prototype.toLocaleDateString = () => { throw new Error('toLocaleDateString on the first render') }
    Intl.DateTimeFormat = function () { throw new Error('Intl.DateTimeFormat on the first render') }
    assert.equal(versionLine({ publishedAt: '2026-11-23T12:00:00Z', publishedVersion: 2 }), 'Version 2 · published Nov 23, 2026')
    assert.equal(versionLine({ publishedAt: 'not a date', publishedVersion: 2 }), 'Version 2')
    const days = []
    for (let month = 0; month < 12; month += 1) days.push(Date.UTC(2026, month, 1), Date.UTC(2025, month, 28, 23, 59, 59), Date.UTC(1999, month, 9, 0, 0, 0))
    Date.prototype.toLocaleDateString = realDate
    Intl.DateTimeFormat = realFormat
    for (const at of days) assert.equal(monthDayYear(new Date(at)), expected(at), new Date(at).toISOString())
  } finally {
    Date.prototype.toLocaleDateString = realDate
    Intl.DateTimeFormat = realFormat
  }
})
