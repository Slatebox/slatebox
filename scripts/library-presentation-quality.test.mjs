// Slatebox's own presentations in the library (corpus audit 2026-12-08), beside what the decks themselves say:
//   - each has a category, so the library and slatebox.com/gallery/presentations/ group them (one "More" group before);
//   - each showcase deck says what it is for and that its company, people and numbers are made up;
//   - each leads somewhere when it ends: three next items (the next deck, the infographic or the course on the same
//     subject) that exist in the library's sources, never itself; the page and the player read titles from the library;
//   - its page leads with Play (it plays without a copy or a sign-in), puts Play and Open a copy above the preview on a
//     phone, opens the preview on the first step, and ends with "Keep going" and Make your own;
//   - its share picture (/library/<slug>/og.png and og:image): a captured still of its first step with the title band
//     while the deck is the one captured, else a cover drawn from the deck; none for anything unpublished.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, readFileSync } from 'node:fs'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { LIBRARY_CATEGORIES } from '../web/app/imports/api/common/library-model.mjs'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { SHOWCASE_BOARDS } from '../web/app/imports/api/common/library-decks/showcase-boards.mjs'
import { SHOWCASE_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { ILLUSTRATIVE_LINE, PRESENTATION_CATEGORIES, PRESENTATION_NEXT, SHOWCASE_DESCRIPTIONS, presentationNext } from '../web/app/imports/api/common/library-decks/listing.mjs'
import { LIBRARY_INFOGRAPHICS } from '../web/app/imports/api/common/library-infographics/index.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { showcasePresentations } from '../web/app/server/library/showcase/presentations.mjs'
import { SHOWCASE_PREFIX, seedShowcase, showcaseContent } from '../web/app/server/library/showcase.mjs'
import { CATALOG_DECK_PREFIX, catalogDeckContent, seedCatalogDecks } from '../web/app/server/library/catalog-decks.mjs'
import { kindsToRead, listQueryFor, resolveNext, MAKE_YOUR_OWN } from '../web/app/imports/ui/components/library/nextSteps.mjs'
import { firstStepNotes, frameRegion } from '../web/app/imports/ui/components/library/previewFrame.mjs'
import { createPresentationOg, pathBox, presentationCard, presentationOgSvg, stillBandDocument } from '../web/app/server/library/presentation-og.mjs'
import { STILLS_DIR, STILLS_MANIFEST, builtinDecks, createStills, deckSource, stillIsFresh } from '../web/app/server/library/presentation-stills.mjs'
import { libraryItemHead } from '../web/app/server/library/item-meta.mjs'
import { libraryCollection } from './library-test-stores.mjs'

const app = (path) => readFileSync(new URL(`../web/app/${path}`, import.meta.url), 'utf8')
const BUILTIN = [...CATALOG_DECKS.map((e) => e.slug), ...showcasePresentations.map((e) => e.slug)]
const SOURCES = {
  presentation: new Set(BUILTIN),
  infographic: new Set(LIBRARY_INFOGRAPHICS.map((e) => e.slug)),
  course: new Set(LIBRARY_COURSES.map((e) => e.slug)),
}
let n = 0
const world = () => ({ items: libraryCollection(), versions: libraryCollection(), events: libraryCollection(), newId: () => 'e' + ++n, now: () => Date.parse('2026-12-08T00:00:00Z') })

test('every built-in presentation has a library category, and nothing else is listed', () => {
  assert.equal(BUILTIN.length, 22)
  assert.deepEqual(Object.keys(PRESENTATION_CATEGORIES).sort(), [...BUILTIN].sort())
  for (const [slug, category] of Object.entries(PRESENTATION_CATEGORIES)) assert.ok(LIBRARY_CATEGORIES.includes(category), `${slug}: ${category}`)
  // more than one group on the site's presentations page
  assert.ok(new Set(Object.values(PRESENTATION_CATEGORIES)).size >= 4)
})

test('every showcase deck says what it is for, in US spelling, and that its facts are made up', () => {
  assert.deepEqual(Object.keys(SHOWCASE_DESCRIPTIONS).sort(), showcasePresentations.map((e) => e.slug).sort())
  for (const [slug, text] of Object.entries(SHOWCASE_DESCRIPTIONS)) {
    assert.ok(text.length >= 120 && text.length <= 600, slug)
    assert.match(text, /made up/, `${slug}: says its facts are made up`)
    if (slug !== 'self-host') assert.ok(text.endsWith(ILLUSTRATIVE_LINE), slug)
    assert.doesNotMatch(text, /\b(colour|organis|behaviour|centre|favourite|recognis|analys)/i, slug)
    assert.doesNotMatch(text, /\bAI\b/, `${slug}: agent, not AI`)
  }
})

test('every built-in deck leads to three next items that exist in the library sources, never itself', () => {
  assert.deepEqual(Object.keys(PRESENTATION_NEXT).sort(), [...BUILTIN].sort())
  for (const [slug, list] of Object.entries(PRESENTATION_NEXT)) {
    assert.equal(list.length, 3, slug)
    assert.equal(new Set(list.map((e) => e.slug)).size, 3, `${slug}: no repeats`)
    for (const entry of list) {
      assert.notEqual(entry.slug, slug, `${slug} leads to itself`)
      assert.ok(SOURCES[entry.kind]?.has(entry.slug), `${slug} → ${entry.kind} ${entry.slug} is not a built-in ${entry.kind}`)
    }
  }
  assert.deepEqual(presentationNext('someone-elses-deck'), [])
})

test('the next items: the deck\'s own list as published, then other decks (its category first), never itself or anything unpublished', () => {
  const lists = {
    presentation: [
      { slug: 'mcp-in-10-minutes', title: 'MCP in 10 minutes', category: 'learn' },
      { slug: 'zero-trust-explained', title: 'Zero trust', category: 'learn' },
      { slug: 'roadmap-bets', title: '2027: three bets', category: 'plan' },
      { slug: 'first-month', title: 'Your first month', category: 'plan' },
    ],
    infographic: [{ slug: 'how-mcp-works', title: 'How MCP works', summary: 'Hosts, clients, servers.' }],
    course: [],
  }
  // mcp: how-mcp-works (listed), llm deck (not listed: left out), prompt injection (not listed), then decks
  const mcp = resolveNext({ slug: 'mcp-in-10-minutes', category: 'learn' }, lists)
  assert.deepEqual(mcp.map((e) => [e.kind, e.slug]), [['infographic', 'how-mcp-works'], ['presentation', 'zero-trust-explained'], ['presentation', 'roadmap-bets']])
  assert.equal(mcp[0].href, '/library/how-mcp-works')
  assert.equal(mcp[0].summary, 'Hosts, clients, servers.')
  // a person's deck (no list): other decks, its category's first
  const mine = resolveNext({ slug: 'my-deck', category: 'plan' }, lists)
  assert.deepEqual(mine.map((e) => e.slug), ['roadmap-bets', 'first-month', 'mcp-in-10-minutes'])
  assert.deepEqual(resolveNext({ slug: 'x' }, {}), [])
  assert.deepEqual(listQueryFor('infographic'), { kind: 'slate', format: 'infographic', origin: 'builtin', limit: 48 })
  assert.deepEqual(listQueryFor('course'), { kind: 'course', origin: 'builtin', limit: 48 })
  assert.deepEqual(kindsToRead('mcp-in-10-minutes'), ['presentation', 'infographic'])
  assert.equal(MAKE_YOUR_OWN.to, '/new')
})

const in3D = async (on, run) => {
  const was = process.env.SLATEBOX_3D
  process.env.SLATEBOX_3D = on
  try { await run() } finally { if (was === undefined) delete process.env.SLATEBOX_3D; else process.env.SLATEBOX_3D = was }
}
test('seeding: each built-in deck carries its category, and a showcase deck its description; a changed one updates in place', async () => {
  // told flat, in the site's own looks, which its descriptions name; told in 3D each has a description of its own (below)
  for (const on of ['0', '1']) await in3D(on, seededWithWords)
})
async function seededWithWords() {
  const told = new Map([...SHOWCASE_TALKS, ...SHOWCASE_BOARDS].map((one) => [one.slug, one.description]))
  const says = (slug) => (process.env.SLATEBOX_3D === '1' && told.get(slug)) || SHOWCASE_DESCRIPTIONS[slug]
  const w = world()
  await seedShowcase(w)
  for (const entry of showcasePresentations) {
    const item = await w.items.findOne({ _id: SHOWCASE_PREFIX + entry.slug })
    assert.equal(item.category, PRESENTATION_CATEGORIES[entry.slug], entry.slug)
    assert.ok(says(entry.slug), entry.slug)
    assert.equal(item.description, says(entry.slug), entry.slug)
  }
  // a server seeded before (no category, no description) is brought up to date without a new version
  for (const doc of w.items.docs) { delete doc.category; delete doc.description }
  const again = await seedShowcase(w)
  assert.equal(again.updated.length, showcasePresentations.length)
  assert.ok(w.items.docs.every((doc) => doc.publishedVersion === 1 && doc.category))
  assert.equal((await seedShowcase(w)).unchanged.length, showcasePresentations.length)

  const c = world()
  await seedCatalogDecks({ ...c, apply: applyPlanToJSON, env: 'prod' })
  for (const entry of CATALOG_DECKS) assert.equal((await c.items.findOne({ _id: CATALOG_DECK_PREFIX + entry.slug })).category, PRESENTATION_CATEGORIES[entry.slug], entry.slug)
  for (const doc of c.items.docs) delete doc.category
  assert.equal((await seedCatalogDecks({ ...c, apply: applyPlanToJSON, env: 'prod' })).updated.length, CATALOG_DECKS.length)
}

test('the page leads with Play, puts Play and Open a copy above the preview in one column, opens on the first step and ends with Keep going', () => {
  const page = app('imports/ui/pages/LibraryItem.jsx')
  assert.match(page, /data-library-play-primary=""/)
  assert.match(page, /variant="contained" size="large" startIcon=\{<PlayArrowIcon aria-hidden \/>\} component=\{RouterLink\} to=\{playPath\(item\)\}/)
  assert.match(page, /\{isDeck && oneColumn && <Box sx=\{\{ mb: 1\.5 \}\}>\{deckActions\('top'\)\}<\/Box>\}\s*\n\s*\{item && item\.kind === 'recipe'/, 'above the preview')
  assert.match(page, /\{isDeck && !oneColumn && <Box sx=\{\{ mt: 2\.5 \}\}>\{deckActions\('side'\)\}<\/Box>\}/)
  assert.doesNotMatch(page, /Open a copy to play it/)
  assert.match(page, /Play it here, no sign-in needed\./)
  assert.match(page, /frame=\{firstStepNotes\(content\)\}/)
  assert.match(page, /\{isDeck && <LibraryNextSection next=\{next\} \/>\}/)
  const live = app('imports/ui/components/library/LibraryLiveSlate.jsx')
  assert.match(live, /frameRegion\(notes, frame, \{ width: host\.clientWidth, height: host\.clientHeight \}\)/)
  assert.match(live, /slate\.fitToWidth\(region, 0, 8\)/)
  // the player's last step on a library deck: the end panel, never inside another page's frame
  const present = app('imports/ui/pages/Present.jsx')
  assert.match(present, /ending=\{libraryItem\?\.kind === 'presentation' \? \(\{ replay \}\) => <LibraryPlayEnd item=\{libraryItem\} onReplay=\{replay\} \/> : null\}/)
  const player = app('imports/ui/components/PresentPublishedSlate.jsx')
  assert.match(player, /const atLast = ending && drawn && published && [^\n]*curPresentation\.currentView === curPresentation\.viewpoints\.length - 1\n/)
  // where 3D is not turned on it is where it was, over the stage
  assert.match(player, /\{!solidsHere\(\) && !curPresentation\.autoplayOnPublish && atLast && ending\(/)
  assert.match(player, /ending=\{own \? <><\/> : atLast && solidsHere\(\) \? ending\(/)
  // it is in the bar and closed until it is pressed: over the stage it covered the talk's closing words (2026-12-23)
  assert.match(app('imports/ui/components/presentations/BasePresent.jsx'), /\{ending\}/)
  const next = app('imports/ui/components/library/LibraryNext.jsx')
  assert.match(next, /window\.self !== window\.top/)
  assert.match(next, /const \[inBar\] = useState\(solidsHere\)\n  const \[open, setOpen\] = useState\(!inBar\)/)
  assert.match(next, /bottom: 'calc\(100% \+ 8px\)'/)
  assert.match(next, /<MakeYourOwn dark level=\{inBar\} \/>/)
  // Open a copy on the end panel is the panel's lead action: light on the dark panel, never the theme's black-on-black
  // (TEST v2.17.10: #111 text on #000)
  assert.match(next, /data-library-play-end-copy=""/)
  assert.match(next, /sx=\{\{ color: '#111', bgcolor: '#fff', '&:hover': \{ bgcolor: '#e6e6e6' \}, minHeight: 36 \}\}[^\n]*\n[^\n]*data-library-play-end-copy/)
  assert.match(next, /celebrate\(\{ size: 'small', reason: 'done' \}\)/)
  assert.match(app('imports/ui/delight/index.js'), /reason === 'done' \? '✓ All done'/)
})

test('the preview frame: the first step\'s notes, fitted to the box\'s shape; none for an overview or a non-presentation', () => {
  assert.equal(firstStepNotes({ kind: 'slate', deck: { viewpoints: [{ nodeIds: ['a'] }] } }), null)
  assert.equal(firstStepNotes({ kind: 'presentation', deck: { deck: { steps: [{ layout: 'overview', nodeIds: ['a'] }] } } }), null)
  assert.deepEqual(firstStepNotes({ kind: 'presentation', deck: { deck: { steps: [{ layout: 'title', nodeIds: ['a', 2] }] } } }), ['a', '2'])
  assert.deepEqual(firstStepNotes({ kind: 'presentation', deck: { viewpoints: [{ nodeIds: ['v'] }] } }), ['v'])
  const notes = [{ id: 'a', x: 0, y: 0, width: 100, height: 100 }, { id: 'b', x: 200, y: 0, width: 100, height: 100 }, { id: 'c', x: 5000, y: 5000, width: 10, height: 10 }]
  const wide = frameRegion(notes, ['a', 'b'], { width: 1000, height: 500 }, { pad: 0 })
  assert.deepEqual(wide, { x: 0, y: -25, width: 300, height: 150 })
  const tall = frameRegion(notes, ['a'], { width: 400, height: 800 }, { pad: 0 })
  assert.deepEqual(tall, { x: 0, y: -50, width: 100, height: 200 })
  assert.equal(frameRegion(notes, ['zz'], { width: 10, height: 10 }), null)
  // a control on the view's lower edge: the notes end above it (the zoom control covered a board's lower left corner)
  const view = { width: 1000, height: 500 }, foot = 60, above = frameRegion(notes, ['a', 'b'], view, { pad: 0, foot }), end = Math.max(...notes.filter(({ id }) => 'ab'.includes(id)).map((n) => n.y + n.height))
  assert.ok(Math.abs(above.width / above.height - 2) < 1e-9, 'still the view\'s shape')
  assert.ok((end - above.y) * (view.height / above.height) <= view.height - foot + 1e-6)
  // every catalog deck that opens on a step (not an overview) frames notes its slate has
  for (const entry of CATALOG_DECKS) {
    const content = catalogDeckContent(entry, applyPlanToJSON)
    const ids = firstStepNotes(content)
    if (!ids) continue
    const have = new Set(content.slate.nodes.map((node) => String(node.options.id)))
    assert.ok(ids.every((id) => have.has(id)), entry.slug)
  }
})

test('a path\'s box reads lines, curves and arcs, absolute and relative', () => {
  assert.deepEqual(pathBox('M30 0L70 0A30 30 0 0 1 70 60L30 60A30 30 0 0 1 30 0Z'), { x: 0, y: 0, width: 100, height: 60 })
  assert.deepEqual(pathBox('m10 10 l5 5 h3 v-2z'), { x: 10, y: 10, width: 8, height: 5 })
  assert.equal(pathBox('not a path'), null)
  assert.equal(pathBox(''), null)
})

test('the drawn cover: the deck\'s background, its first step\'s shapes and the title band; a builtin says what it offers', () => {
  const lapsus = CATALOG_DECKS.find((e) => e.slug === 'lapsus-how-a-breach-happens')
  const content = catalogDeckContent(lapsus, applyPlanToJSON)
  const card = presentationCard({ title: lapsus.title, origin: 'builtin' }, content)
  assert.equal(card.background, '#0a0a0d')
  assert.match(card.kicker, /^PRESENTATION · \d+ STEPS$/)
  assert.match(card.line, /^Free presentation/)
  assert.ok(card.shapes.length >= 2, 'never the dark phone alone, which is hardly seen on its background')
  const svg = presentationOgSvg(card, { faces: {} })
  assert.match(svg, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="1200" height="630"/)
  assert.match(svg, /fill="#0a0a0d"/)
  assert.match(svg, /How a breach happens/)
  const person = presentationCard({ title: 'Our plan', origin: 'user', authorName: 'Ada' }, { slate: { nodes: [] }, deck: { viewpoints: [{}, {}] } })
  assert.equal(person.line, 'by Ada · play it free, or copy it and make it yours')
  assert.equal(person.kicker, 'PRESENTATION · 2 STEPS')
  assert.doesNotMatch(stillBandDocument(card, { faces: {}, slim: true }), /How a breach happens/, 'a slim band leaves the title to the still')
})

test('no drawn cover is empty, told in 3D or flat: one that opens on words alone shows the first step with something drawn', async () => {
  for (const on of ['1', '0']) {
    await in3D(on, () => {
      const all = [...CATALOG_DECKS.map((entry) => [entry, catalogDeckContent(entry, applyPlanToJSON)]), ...showcasePresentations.map((entry) => [entry, showcaseContent(entry)])]
      assert.equal(all.length, 22)
      for (const [entry, content] of all) assert.ok(presentationCard({ title: entry.title, origin: 'builtin' }, content).shapes.length, `${entry.slug}, 3D ${on}`)
    })
  }
  const words = { nodes: [{ options: { id: 'w', xPos: 0, yPos: 0, width: 200, height: 40, text: 'Our plan', opacity: 0 } }, { options: { id: 'c', xPos: 0, yPos: 90, width: 200, height: 90, backgroundColor: '#22aa66' } }] }
  const card = (steps) => presentationCard({ title: 'Our plan' }, { slate: words, deck: { viewpoints: steps } }).shapes.map(({ fill }) => fill)
  assert.deepEqual([card([{ nodeIds: ['w'] }, { nodeIds: ['c'] }]), card([{ nodeIds: ['w'] }]), card([])], [['#22aa66'], [], ['#22aa66']])
  // a drawing hardly seen gives way to one that is, and stays where there is no other
  words.nodes.push({ options: { id: 'd', xPos: 0, yPos: 200, width: 200, height: 90, backgroundColor: '#22242c' } })
  assert.deepEqual([card([{ nodeIds: ['d'] }, { nodeIds: ['c'] }]), card([{ nodeIds: ['d'] }, { nodeIds: ['w'] }])], [['#22aa66'], ['#22242c']])
})

test('the share picture: a fresh still for Slatebox\'s own deck, a drawn cover otherwise, nothing for an unpublished item', async () => {
  const items = libraryCollection([
    { _id: 'd1', slug: 'roadmap-bets', kind: 'presentation', status: 'published', origin: 'builtin', title: '2027: three bets', publishedVersion: 2 },
    { _id: 'd2', slug: 'my-deck', kind: 'presentation', status: 'published', origin: 'user', authorName: 'Ada', title: 'Our plan', publishedVersion: 1 },
    { _id: 'd3', slug: 'held', kind: 'presentation', status: 'unpublished', origin: 'user', title: 'Held', publishedVersion: 1 },
  ])
  const versions = libraryCollection([
    { _id: 'd1:2', itemId: 'd1', n: 2, content: { kind: 'presentation', slate: { options: {}, nodes: [] }, deck: { viewpoints: [] } } },
    { _id: 'd2:1', itemId: 'd2', n: 1, content: { kind: 'presentation', slate: { options: { containerStyle: { backgroundColor: '#123456' } }, nodes: [] }, deck: { viewpoints: [{}] } } },
  ])
  const rendered = []
  const og = createPresentationOg({ items, versions, faces: {}, render: async (svg) => { rendered.push(svg); return Buffer.from('drawn') }, still: async (item) => (item.slug === 'roadmap-bets' ? Buffer.from('still') : null) })
  assert.equal(String((await og.picture('roadmap-bets')).png), 'still')
  const drawn = await og.picture('my-deck')
  assert.equal(String(drawn.png), 'drawn')
  assert.match(drawn.etag, /^"po-[0-9a-f]{24}"$/)
  assert.match(rendered[0], /#123456/)
  assert.equal(await og.picture('held'), null)
  assert.equal(await og.picture('nothing-here'), null)
  // kept per version: asked again, drawn once
  await og.picture('my-deck')
  assert.equal(rendered.length, 1)
})

test('captured stills: served only while the deck and title are the ones captured; every kept still is a 1200 by 630 PNG', async () => {
  const decks = builtinDecks()
  assert.equal(decks.length, 22)
  assert.ok(decks.every((deck) => /^[0-9a-f]{32}$/.test(deck.source)))
  assert.equal(deckSource('someone-elses'), null)
  const fresh = { 'roadmap-bets': { source: deckSource('roadmap-bets'), title: '2027: three bets' } }
  assert.equal(stillIsFresh(fresh, 'roadmap-bets', '2027: three bets'), true)
  assert.equal(stillIsFresh(fresh, 'roadmap-bets', 'Renamed'), false)
  assert.equal(stillIsFresh({ 'roadmap-bets': { source: 'old', title: '2027: three bets' } }, 'roadmap-bets', '2027: three bets'), false)
  // 3D on or off, another form of the presentation opens: a still of the one is not fresh for the other, and with 3D on
  // every one of them has a telling of its own that the fingerprint knows
  for (const { slug } of decks) assert.notEqual(deckSource(slug, true), deckSource(slug, false), slug)
  const files = { [STILLS_MANIFEST]: Buffer.from(JSON.stringify(fresh)), [`${STILLS_DIR}/roadmap-bets.png`]: Buffer.from('png') }
  const still = createStills({ readFile: async (path) => files[path] || null })
  assert.equal(String(await still({ slug: 'roadmap-bets', title: '2027: three bets' })), 'png')
  assert.equal(await still({ slug: 'roadmap-bets', title: 'Renamed' }), null)
  assert.equal(await still({ slug: 'first-month', title: 'Your first month' }), null)
  // the committed stills
  const dir = new URL('../web/app/private/', import.meta.url)
  const manifest = JSON.parse(readFileSync(new URL(STILLS_MANIFEST, dir), 'utf8'))
  for (const [slug, entry] of Object.entries(manifest)) {
    assert.ok(SOURCES.presentation.has(slug), slug)
    assert.match(entry.source, /^[0-9a-f]{32}$/, slug)
    const file = new URL(`${STILLS_DIR}/${slug}.png`, dir)
    assert.ok(existsSync(file), slug)
    const png = readFileSync(file)
    assert.equal(png.subarray(1, 4).toString(), 'PNG', slug)
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], slug)
    assert.ok(png.length < 250 * 1024, `${slug}: ${png.length} bytes`)
  }
  // every built-in deck has a fresh still (a new deck shipped without one shared as a drawn cover of plain blocks)
  for (const deck of builtinDecks()) {
    assert.ok(manifest[deck.slug], `${deck.slug}: no committed still (node scripts/presentation-og-capture.mjs ${deck.slug})`)
    assert.equal(manifest[deck.slug].source, deckSource(deck.slug), `${deck.slug}: the still is older than the deck`)
  }
})

test('a still\'s fingerprint is of what opens in 3D: another note, word, framing or number of steps there makes it old, a later step does not', () => {
  const told = [...CATALOG_DECKS, ...SHOWCASE_TALKS, ...SHOWCASE_BOARDS], drawn = (made) => made.ops.filter((op) => op.kind === 'add_nodes')
  const changes = {
    note: (made) => { drawn(made)[0].x += 1 }, words: (made) => { drawn(made).find((op) => op.text).text += '.' },
    framing: (made) => { made.step.box.width += 1 }, steps: (made) => { made.count += 1 },
  }
  for (const { slug } of builtinDecks()) {
    const { build } = told.find((entry) => entry.slug === slug), was = build.opens, before = deckSource(slug, true), flat = deckSource(slug, false), opens = was()
    assert.ok(opens.count > 5 && drawn(opens).length && opens.step.box, `${slug}: an opening with something in it`)
    assert.equal(deckSource(slug, true), before, `${slug}: the same twice`)
    try {
      for (const [name, change] of Object.entries(changes)) {
        build.opens = () => { const made = structuredClone(was()); change(made); return made }
        assert.notEqual(deckSource(slug, true), before, `${slug}: ${name}`)
        assert.equal(deckSource(slug, false), flat, `${slug}: ${name}, where 3D is off`)
      }
    } finally { build.opens = was }
  }
  // the notes of an opening are the ones its first step shows on the slate, no others: what comes later is not in it
  for (const slug of ['running-a-blameless-postmortem', 'lapsus-how-a-breach-happens', 'zero-trust-explained', 'self-host', 'investor-update']) {
    const entry = told.find((one) => one.slug === slug), { slate, deck } = entry.build(applyPlanToJSON, true), hidden = new Set(deck.steps[0].hide)
    assert.equal(deck.steps.length, entry.build.opens().count, slug)
    assert.deepEqual(drawn(entry.build.opens()).map((op) => op.ids[0]).sort(), slate.nodes.map(({ options }) => String(options.id)).filter((id) => !hidden.has(id)).sort(), slug)
  }
})

test('a presentation\'s page names its share picture (og:image, a large card); other kinds keep theirs', () => {
  const item = { slug: 'roadmap-bets', kind: 'presentation', status: 'published', origin: 'builtin', title: '2027: three bets', summary: 'Three bets.', publishedVersion: 3 }
  const head = libraryItemHead(item, { appOrigin: 'https://app.example', siteOrigin: 'https://site.example' })
  assert.match(head, /<meta property="og:image" content="https:\/\/app\.example\/library\/roadmap-bets\/og\.png\?v=3">/)
  assert.match(head, /<meta name="twitter:card" content="summary_large_image">/)
  assert.match(head, /og:image:alt" content="2027: three bets, a presentation on Slatebox"/)
  // (a slate's and a smart component's have been named too since 2026-12-31: slate-og.test.mjs)
  assert.doesNotMatch(libraryItemHead({ ...item, kind: 'recipe' }, { appOrigin: 'https://app.example', siteOrigin: null }), /og:image/)
  // the route answers a presentation's picture after a course's and an infographic's
  assert.match(app('server/learn/public-catalog-meteor.js'), /\|\| \(await presentationOg\.picture\(slug\)\)/)
})
