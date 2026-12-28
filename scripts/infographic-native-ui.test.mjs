// Every infographic is a native slate, the browser side (infographics-as-native-slates spec, workstream B): the library
// item page shows the item's slate live and read-only with its own canvas address, Open a copy goes to the copy's
// address, the labels say slate (infographic is a format and a search word), the canvas follows no edit (Facts and
// sources is a panel over the notes' cite), Present plays the section groups as they are now, and exports crop to them.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import {
  COPY_NOTES, LIVE_SLATE_KINDS, canvasPathOf, copyDestination, copyNoteFor, formatChip, fullViewPath, isInfographicSlate, itemSources, kindNameOf,
  showsLiveSlate, viewerSlate,
} from '../web/app/imports/ui/components/library/librarySlateModel.mjs'
import { KIND_NAMES, emptyTabText, infographicsPath, kindTabsFor, listInput, presentationBadge, previewLabel, readGalleryQuery } from '../web/app/imports/ui/components/library/gallery/galleryCopy.mjs'
import { KIND_FILTERS, kindFiltersFor, publishFormatFor, publishKindFor, publishLineFor } from '../web/app/imports/ui/components/library/libraryCopy.mjs'
import { FACTS_WORDS, countLine, factRowsOf, slateCarriesFacts, sourceView, updateInput } from '../web/app/imports/ui/components/infographics/factsModel.mjs'
import { composeInfographicDeck, factLine, sectionGroups } from '../web/app/imports/ui/components/presentations/presentationInfographic.mjs'
import { frameOf, recordOf } from '../web/app/imports/ui/components/infographics/infographic-export.mjs'

const app = join(dirname(fileURLToPath(import.meta.url)), '..', 'web', 'app')
const read = (path) => readFileSync(join(app, path), 'utf8')

// ---------- a v2 infographic slate as I1 describes it (hand-built: the compile's own output is workstream A's) ----------

const cite = (id, display, text, source = { kind: 'url', ref: 'https://www.nist.gov/sp-800-61', title: 'NIST SP 800-61' }, status = 'sourced') =>
  ({ facts: [{ id, text, display, status, ...(source && { source }) }] })
const note = (id, x, y, w, h, extra = {}) => ({ options: { id, xPos: x, yPos: y, width: w, height: h, text: '', ...extra } })

function nativeSlate() {
  return {
    options: {
      name: 'Incident response life cycle',
      background: { color: '#fbf7ef' },
      infographic: { v: 2, provenance: { contentHash: 'abc123', look: { styleId: 'editorial', layout: 'grid', frame: 'portrait' }, content: { title: 'Incident response life cycle', keyMessage: 'Prepare, detect, contain, recover.', facts: [] } } },
    },
    nodes: [
      // the page backdrop: an ordinary unlocked rectangle at the lowest order (role background + part slot backdrop until engine E1)
      note('ig-backdrop', 0, 0, 1080, 1350, { sbRole: 'background', sbPart: { section: 'page', slot: 'backdrop' } }),
      note('ig-title--heading-0', 60, 40, 900, 80, { groupId: 'ig-title', sbPart: { section: 'title', slot: 'heading', index: 0 }, text: 'Incident response' }),
      note('ig-detect--heading-0', 60, 200, 400, 40, { groupId: 'ig-detect', sbPart: { section: 'detect', slot: 'heading', index: 0 }, text: 'Detect' }),
      note('ig-detect--value-0', 60, 250, 200, 90, { groupId: 'ig-detect', sbPart: { section: 'detect', slot: 'value', index: 0 }, text: '207 days', cite: cite('f1', '207 days', 'average time to identify a breach') }),
      note('ig-contain--heading-0', 560, 200, 400, 40, { groupId: 'ig-contain', sbPart: { section: 'contain', slot: 'heading', index: 0 }, text: 'Contain' }),
      note('ig-contain--value-0', 560, 250, 200, 90, { groupId: 'ig-contain', sbPart: { section: 'contain', slot: 'value', index: 0 }, text: '70 days', cite: cite('f2', '70 days', 'average time to contain', null, 'unsourced') }),
      note('ig-recover--step-0', 60, 600, 300, 120, { groupId: 'ig-recover', sbPart: { section: 'recover', slot: 'step', index: 0 }, text: 'Restore' }),
      note('ig-footer--credit-0', 60, 1280, 400, 30, { groupId: 'ig-footer', sbPart: { section: 'footer', slot: 'credit', index: 0 }, text: 'Made as a slate in Slatebox', link: { type: 'url', url: '/library/incident-response-life-cycle-nist' } }),
    ],
    associations: [{ parentId: 'ig-detect--value-0', childId: 'ig-contain--value-0' }],
  }
}

// ---------- the library item page and its full view ----------

test('every item whose content is a slate shows live (a slate, a presentation, an infographic slate); nothing else does', () => {
  assert.deepEqual([...LIVE_SLATE_KINDS], ['slate', 'presentation', 'infographic'])
  for (const kind of ['slate', 'presentation', 'infographic']) assert.equal(showsLiveSlate({ kind }), true, kind)
  for (const kind of ['component', 'course', 'recipe', 'integration', undefined]) assert.equal(showsLiveSlate({ kind }), false, String(kind))
})

test('the item\'s own canvas address is /library/<slug>/slate (the id when it has no slug), made of nothing', () => {
  assert.equal(fullViewPath({ slug: 'incident-response-life-cycle-nist', id: 'builtin-infographic-x' }), '/library/incident-response-life-cycle-nist/slate')
  assert.equal(fullViewPath({ id: 'abc_1' }), '/library/abc_1/slate')
  const routes = read('imports/ui/SBRoutes.jsx')
  assert.match(routes, /<Route path="\/library\/:slug\/slate" element={<LibrarySlateView \/>} \/>/)
  assert.match(routes, /<Route path="\/library\/:slug" element={<LibraryItem \/>} \/>/, '/library/<slug> stays')
  assert.match(routes, /<Route path="\/i\/:slug"/, '/i/<slug> stays')
  const view = read('imports/ui/pages/LibrarySlateView.jsx')
  assert.match(view, /library\.get\(\{ itemId: slug \}\)/)
  assert.doesNotMatch(view, /newSlate|copySlate|slates\.create/, 'the full view makes no slate document')
})

test('the item page mounts the live read-only slate for slate kinds (no still picture), with Open full view and the sources', () => {
  const page = read('imports/ui/pages/LibraryItem.jsx')
  assert.match(page, /\{live && content && <LibraryLiveSlate itemId=\{item\.id\} content=\{content\}/)
  assert.match(page, /item\.kind !== 'recipe' && !live && <LibraryStill/, 'the still stays for components only')
  assert.match(page, /to=\{fullViewPath\(item\)\}[\s\S]{0,120}data-library-full-view/)
  assert.match(page, /data-library-sources/)
  assert.doesNotMatch(page, /View full size|setFullSize/, 'no picture dialog')
  const live = read('imports/ui/components/library/LibraryLiveSlate.jsx')
  assert.match(live, /events: \{ isReadOnly: \(\) => true \}/, 'the engine is read-only')
  assert.match(live, /panZoom: \{ enabled: true \}/, 'and pans and zooms')
  assert.match(live, /enablePanZoom/)
  assert.match(live, /setAttribute\('tabindex', '-1'\)/, 'nothing in it takes focus')
})

test('the viewer loads the content\'s slate under a made-up id; components, recipes and courses have none', () => {
  const slate = nativeSlate()
  const json = viewerSlate({ kind: 'slate', slate }, { key: 'builtin-infographic-x', title: 'T' })
  assert.equal(json.shareId, 'library_view_builtininfographicx')
  assert.equal(json.nodes.length, slate.nodes.length)
  assert.equal(json.options.containerStyle.backgroundColor, '#ffffff')
  assert.notEqual(json.nodes, slate.nodes, 'a copy: the content is never changed')
  assert.equal(viewerSlate({ kind: 'component', workshop: {} }), null)
  assert.equal(viewerSlate({ kind: 'recipe', spec: {} }), null)
  assert.equal(viewerSlate(null), null)
})

test('the sources: the content\'s list (I2), else an older record\'s facts; http(s) only, once each', () => {
  assert.deepEqual(itemSources({ sources: [{ title: 'NIST SP 800-61', url: 'https://csrc.nist.gov/x' }, { title: 'dup', url: 'https://csrc.nist.gov/x' }, { title: 'Bad', url: 'javascript:alert(1)' }, { title: '', url: 'https://www.ibm.com/report' }] }),
    [{ title: 'NIST SP 800-61', url: 'https://csrc.nist.gov/x' }, { title: 'Bad' }, { title: 'ibm.com', url: 'https://www.ibm.com/report' }])
  const facts = [{ id: 'f1', display: '1', text: 't', status: 'sourced', source: { kind: 'url', ref: 'https://a.example/x', title: 'A' } }]
  assert.deepEqual(itemSources({ slate: { options: { infographic: { v: 1, content: { facts } } } } }), [{ title: 'A', url: 'https://a.example/x' }], 'v1')
  assert.deepEqual(itemSources({ slate: { options: { infographic: { v: 2, provenance: { content: { facts } } } } } }), [{ title: 'A', url: 'https://a.example/x' }], 'v2')
  assert.deepEqual(itemSources({ slate: { options: {} } }), [])
})

// ---------- Open a copy ----------

test('Open a copy goes to the copy\'s own address from library.fork (I3 url), in the app', () => {
  assert.equal(copyDestination({ shareId: 'abc', url: 'https://app.slatebox.com/canvas/abc', title: 'T' }), '/canvas/abc')
  assert.equal(copyDestination({ shareId: 'abc', url: '/canvas/abc' }), '/canvas/abc')
  assert.equal(copyDestination({ shareId: 'abc' }), '/canvas/abc', 'an older server: from the shareId')
  assert.equal(copyDestination({ projectId: 'p1', shareId: null }), '/projects/p1', 'a course copy is a project')
  assert.equal(canvasPathOf('https://evil.example/canvas/abc/../../x'), null)
  assert.equal(copyDestination({}), null)
  const page = read('imports/ui/pages/LibraryItem.jsx')
  // the page lands on the copy's own canvas (library.fork's shareId, the same address as its url) or its project
  assert.match(page, /navigate\(made\.projectId \? `\/projects\/\$\{made\.projectId\}` : teamCanvasPath\(made\.shareId, teamAsked\.current\)\)/)
})

test('the copy note says a copy is a slate, and every number keeps its source', () => {
  assert.equal(COPY_NOTES.infographic, 'Your copy is a slate: everything on it moves and changes like any slate, and every number keeps its source. It is private to you until you share it.')
  assert.equal(copyNoteFor({ kind: 'slate', format: 'infographic' }), COPY_NOTES.infographic)
  assert.equal(copyNoteFor({ kind: 'infographic' }), COPY_NOTES.infographic, 'an item stored before')
  assert.equal(copyNoteFor({ kind: 'slate' }), COPY_NOTES.slate)
  assert.doesNotMatch(read('imports/ui/pages/LibraryItem.jsx'), /Your copy is an infographic you can edit/)
})

// ---------- labels: slate; infographic is a format and a search word ----------

test('an infographic reads as a slate with the format chip "Infographic slate"', () => {
  assert.equal(isInfographicSlate({ kind: 'slate', format: 'infographic' }), true)
  assert.equal(isInfographicSlate({ kind: 'slate' }), false)
  assert.equal(formatChip({ kind: 'slate', format: 'infographic' }), 'Infographic slate')
  assert.equal(formatChip({ kind: 'slate' }), null)
  assert.equal(kindNameOf({ kind: 'infographic' }, KIND_NAMES), 'Slate')
  assert.equal(KIND_NAMES.infographic, 'Slate')
  // a flyer or a card is a design to who reads the library; its kind stays slate
  const flyer = { kind: 'slate', category: 'make', title: 'Bake sale' }
  assert.deepEqual([kindNameOf(flyer, KIND_NAMES), kindNameOf({ ...flyer, category: 'plan' }, KIND_NAMES), kindNameOf({ ...flyer, format: 'infographic' }, KIND_NAMES)], ['Design', 'Slate', 'Slate'])
  assert.equal(previewLabel(flyer), 'A picture of the design Bake sale')
  assert.match(read('imports/ui/components/library/gallery/LibraryCard.jsx'), /label=\{kindNameOf\(item, KIND_NAMES\)\}/)
  assert.equal(previewLabel({ kind: 'slate', format: 'infographic', title: 'X' }), 'A picture of the infographic slate X')
  assert.match(presentationBadge({ kind: 'slate', format: 'infographic', title: 'X', slug: 'x', preview: { presentation: true, steps: 4 } }).ariaLabel, /^This infographic slate has a presentation of 4 steps$/)
  assert.match(read('imports/ui/components/library/gallery/LibraryCard.jsx'), /formatChip\(item\) && <Chip/)
})

test('no Infographics tab or queue filter: /infographics is the library filtered to the infographic format', () => {
  assert.ok(!kindTabsFor({ recipes: true, infographics: true }).some((tab) => tab.id === 'infographic'))
  assert.ok(kindTabsFor({ recipes: true }).some((tab) => tab.id === 'recipe'))
  assert.ok(!KIND_FILTERS.some((entry) => entry.id === 'infographic'))
  assert.ok(!kindFiltersFor({ integrations: true, infographics: true }).some((entry) => entry.id === 'infographic'))
  // review 2026-12-07: a search of their own stays inside infographic slates (format), never every kind
  assert.equal(infographicsPath(''), '/library?format=infographic')
  assert.equal(infographicsPath('category=track'), '/library?category=track&format=infographic')
  assert.equal(infographicsPath('?kind=infographic&q=okr'), '/library?q=okr&format=infographic', 'a search of their own is kept, in the format; no kind')
  assert.deepEqual(listInput(readGalleryQuery(infographicsPath('q=okr').split('?')[1])), { format: 'infographic', q: 'okr', sort: 'new', limit: 24 })
  assert.equal(emptyTabText({ format: 'infographic' }), 'Make an infographic in Ask Slatebox, then publish it here.')
  assert.equal(emptyTabText({ q: 'infographic' }), 'Make an infographic in Ask Slatebox, then publish it here.')
  assert.equal(emptyTabText({ q: 'okr' }), 'Nothing matches “okr”.')
})

test('a slate is published as a slate; an infographic slate\'s format comes from its provenance and publishes at once', () => {
  assert.equal(publishKindFor({ options: { infographic: { v: 2, provenance: {} } } }, true), 'slate')
  assert.equal(publishKindFor({ options: { infographic: { v: 1 } } }, true), 'slate')
  assert.equal(publishFormatFor({ options: { infographic: { v: 2, provenance: {} } } }), 'infographic')
  assert.equal(publishFormatFor({ options: {} }), null)
  assert.match(publishLineFor('slate', 'infographic'), /Published at once/)
  assert.match(publishLineFor('slate'), /Once approved/)
})

// ---------- the canvas: ordinary editing, Facts and sources over the notes' cite ----------

test('the canvas follows no edit: the write-back listener is gone and nothing puts a note back or resets a restyle', () => {
  for (const gone of ['imports/ui/components/infographics/infographicSections.js', 'imports/ui/components/infographics/useInfographicSections.js']) {
    assert.ok(!existsSync(join(app, gone)), gone + ' is deleted')
  }
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.doesNotMatch(canvas, /useInfographicSections|infographicSections|recompile|reconcile|data-infographic-source/)
  // a change package on an infographic slate only shows the panel or tells it to read the facts again
  assert.match(canvas, /if \(!factsHereRef\.current && slateCarriesFacts\(slate\.current\?\.v2 \?\? slate\.current\)\) setFactsHere\(true\)\n\s+else if \(factsHereRef\.current && pkg\.type === 'onNodeTextChanged'\) setFactsVersion\(\(n\) => n \+ 1\)/)
  assert.match(canvas, /factsHere && id && !asEmbed && !phoneView && <LazyFactsPanel shareId=\{id\}/)
})

test('Facts and sources shows for a slate whose notes carry facts or that holds an infographic\'s provenance', () => {
  assert.equal(slateCarriesFacts(nativeSlate()), true)
  assert.equal(slateCarriesFacts({ options: {}, nodes: [note('a', 0, 0, 1, 1, { cite: cite('f', '1', 'x') })] }), true, 'a pasted note with its cite')
  assert.equal(slateCarriesFacts({ options: {}, nodes: [{ options: { sbCite: cite('f', '1', 'x') } }] }), true, 'read back by the engine')
  assert.equal(slateCarriesFacts({ options: {}, nodes: { allNodes: [{ options: { cite: cite('f', '1', 'x') } }] } }), true, 'the live engine')
  assert.equal(slateCarriesFacts({ options: {}, nodes: [note('a', 0, 0, 1, 1, { text: '42%' })] }), false)
  assert.equal(slateCarriesFacts({ options: {}, nodes: [note('a', 0, 0, 1, 1, { cite: { facts: [] } })] }), false)
  assert.equal(slateCarriesFacts(null), false)
})

test('the panel lists every fact with its source and flags a number without one, or changed since', () => {
  const rows = factRowsOf({ facts: [
    { id: 'f1', display: '207 days', text: 'to identify', status: 'sourced', source: { kind: 'url', ref: 'https://www.ibm.com/x', title: 'IBM' }, noteIds: ['a', 'b'] },
    { id: 'f2', display: '70 days', text: 'to contain', status: 'unsourced', noteIds: ['c'] },
    { id: 'f3', display: '42%', text: 'edited', status: 'changed', source: { kind: 'doc', title: 'Annual report' }, noteIds: [] },
    { display: 'no id' },
  ] })
  assert.deepEqual(rows.map((r) => [r.id, r.flagged, r.flag, r.notes]), [['f1', false, null, 2], ['f2', true, FACTS_WORDS.unsourced, 1], ['f3', true, FACTS_WORDS.changed, 0]])
  assert.deepEqual(rows[0].source, { title: 'IBM', href: 'https://www.ibm.com/x' })
  assert.deepEqual(rows[2].source, { title: 'Annual report' })
  assert.equal(countLine(rows), '3 facts, 2 without a confirmed source')
  assert.equal(sourceView({ kind: 'url', ref: 'javascript:alert(1)' }).href, undefined, 'only http(s) is a link')
})

test('a changed number or source is one ordinary edit (infographics.facts.update), nothing else', () => {
  const [row] = factRowsOf({ facts: [{ id: 'f1', display: '207 days', text: 't', status: 'sourced', source: { kind: 'url', ref: 'https://www.ibm.com/x', title: 'IBM' } }] })
  assert.equal(updateInput({ shareId: 's', row, draft: { display: '207 days', sourceUrl: 'https://www.ibm.com/x', sourceTitle: 'IBM' } }), null, 'nothing changed')
  assert.deepEqual(updateInput({ shareId: 's', row, draft: { display: '204 days', sourceUrl: 'https://www.ibm.com/x', sourceTitle: 'IBM' }, expectedRevision: 7 }),
    { shareId: 's', factId: 'f1', display: '204 days', expectedRevision: 7 }, 'a new number alone: the server marks it changed')
  assert.deepEqual(updateInput({ shareId: 's', row, draft: { display: '207 days', sourceUrl: 'https://www.ibm.com/2026', sourceTitle: 'IBM 2026' } }),
    { shareId: 's', factId: 'f1', source: { kind: 'url', ref: 'https://www.ibm.com/2026', title: 'IBM 2026' } })
  assert.deepEqual(updateInput({ shareId: 's', row, draft: { display: '207 days', sourceUrl: 'ftp://x' } }), { error: FACTS_WORDS.badUrl })
  const panel = read('imports/ui/components/infographics/FactsPanel.jsx')
  assert.match(panel, /Meteor\.callAsync\('infographics\.facts\.get', \{ shareId \}\)/)
  assert.match(panel, /Meteor\.callAsync\('infographics\.facts\.update', first\)/)
  assert.match(panel, /Meteor\.callAsync\('infographics\.relayout', \{ shareId \}\)/)
  assert.match(FACTS_WORDS.relayoutNote, /suggestion you keep or discard/)
})

// ---------- Present: the section groups as they are now ----------

test('Present plays cover, one flight per section group in reading order, and the finale; the backdrop, title and footer ride with the page', () => {
  const slate = nativeSlate()
  const deck = composeInfographicDeck(null, slate)
  assert.equal(deck.version, 5)
  assert.deepEqual(deck.steps.map((s) => s.layout), ['cover', 'group', 'group', 'group', 'finale'])
  assert.deepEqual(deck.steps.slice(1, -1).map((s) => s.kicker), ['Detect', 'Contain', ''])
  assert.deepEqual(deck.steps[0].box, { x: 0, y: 0, width: 1080, height: 1350 })
  assert.deepEqual(deck.steps[1].box, { x: 60, y: 200, width: 400, height: 140 })
  assert.ok(!deck.steps.slice(1, -1).some((s) => s.nodeIds.includes('ig-backdrop')))
  assert.match(deck.steps[1].speakerNotes, /^207 days: average time to identify a breach\. Source: NIST SP 800-61, https:\/\/www\.nist\.gov\/sp-800-61\.$/)
  assert.match(deck.steps[2].speakerNotes, /needs your OK/)
  assert.match(deck.steps.at(-1).speakerNotes, /^Sources\. 207 days/)
})

test('a section group moved, or a note added to it, plays where it is now; a saved deck plays as it is', () => {
  const slate = nativeSlate()
  for (const n of slate.nodes) if (n.options.groupId === 'ig-detect') n.options.yPos += 700
  slate.nodes.push(note('mine', 600, 640, 200, 60, { groupId: 'ig-recover', text: 'Lessons learned' }))
  const deck = composeInfographicDeck(null, slate)
  assert.deepEqual(deck.steps.slice(1, -1).map((s) => s.kicker), ['Contain', '', 'Detect'], 'Detect now comes last')
  assert.ok(deck.steps[2].nodeIds.includes('mine'))
  const saved = { version: 5, steps: [{ layout: 'cover', box: { x: 0, y: 0, width: 1, height: 1 } }] }
  assert.equal(composeInfographicDeck(null, slate, { deck: saved }), saved)
  assert.equal(composeInfographicDeck(null, { options: {}, nodes: [] }), null)
  assert.equal(sectionGroups(slate).groups.length, 5)
  assert.equal(factLine({ display: '42%', text: 'x', status: 'changed', source: { kind: 'url', ref: 'https://a' } }), '42%: x. Changed since its source was given: check it before you present it.')
  assert.doesNotMatch(read('imports/ui/components/PresentSlate.jsx'), /infographicsHere/, 'the switch never changes how a slate plays')
})

// ---------- exports crop to the section groups ----------

test('exports crop to the section groups and backdrop as they are now, a note added on the page included', () => {
  const slate = nativeSlate()
  assert.deepEqual(frameOf(slate), { x: 0, y: 0, width: 1080, height: 1350 })
  for (const n of slate.nodes) if (n.options.groupId === 'ig-detect') n.options.yPos += 1300
  slate.nodes.push(note('mine', 1000, 100, 200, 60, { text: 'added on the page' }))
  slate.nodes.push(note('far', 5000, 5000, 10, 10, { text: 'scratch, far off' }))
  assert.deepEqual(frameOf(slate), { x: 0, y: 0, width: 1200, height: 1640 })
  const record = recordOf(slate)
  assert.equal(record.v, 2)
  assert.equal(record.content.title, 'Incident response life cycle')
  // a copy made before native slates (v1, a locked frame note) keeps its record's artboard
  const v1 = { options: { infographic: { v: 1, content: {}, frame: { box: { x: 10, y: 10, width: 500, height: 700 } } } }, nodes: [note('ig-frame', 10, 10, 500, 700, { sbRole: 'frame', locked: true, groupId: 'ig-page' })] }
  assert.deepEqual(frameOf(v1), { x: 10, y: 10, width: 500, height: 700 })
})

// ---------- More > Picture on a note that carries artwork (TEST v2.15.0 walk, c21-t21 FAIL 1) ----------
// The engine draws a note's artwork whenever it has one (Node.ts: svgContent and artwork draw the artwork; the picture
// is the shape's fill, under it), so on the copy's hero art (ig-1-hero--art-0) the picked picture was set and never
// seen, also after a reload. The pick takes the artwork off first (onNodeArtworkChanged with none: Artwork.ts deletes
// svgContent and artwork and removes the drawing), then sets the picture. In a browser on engine 290dfa0e (Playwright,
// canvas entry): image alone leaves the art drawn over the picture, also redrawn from what is stored; artwork off, then
// the image, draws the picture, also redrawn from what is stored.
test('picking a picture on a note that carries artwork shows the picture: the artwork is taken off first; elsewhere only the picture', async () => {
  const { picturePackages, imagePackage } = await import('../web/app/imports/api/common/note-style.mjs')
  const { infographicShowcaseContent } = await import('../web/app/server/library/infographic-showcase.mjs')
  const { LIBRARY_INFOGRAPHICS } = await import('../web/app/imports/api/common/library-infographics/index.mjs')
  const { applyPlanToJSON } = await import('slateboxjs/operations')
  const nist = infographicShowcaseContent(LIBRARY_INFOGRAPHICS.find((e) => e.slug === 'incident-response-life-cycle-nist'), applyPlanToJSON).slate
  const hero = nist.nodes.map((n) => n.options).find((o) => /hero--art-0$/.test(o.id))
  assert.ok(hero?.artwork && hero.svgContent, 'the hero art note carries artwork')
  const item = { link: 'https://example.com/shield.png', image: { width: 800, height: 600 } }
  const packages = picturePackages(item, hero)
  assert.deepEqual(packages, [{ type: 'onNodeArtworkChanged', data: { svgContent: null, artwork: null } }, imagePackage(item)])
  // the note as stored after the packages, as the engine applies them (Artwork.ts applyArtworkPackage, Images.set)
  const note = structuredClone(hero)
  for (const pkg of packages) {
    if (pkg.type === 'onNodeArtworkChanged' && pkg.data.artwork == null) { delete note.svgContent; delete note.artwork }
    if (pkg.type === 'onNodeImageChanged') Object.assign(note, { image: pkg.data.img, imageOrigWidth: pkg.data.w, imageOrigHeight: pkg.data.h })
  }
  const drawsArtwork = (o) => Boolean(o.svgContent && o.artwork)
  assert.equal(drawsArtwork(note), false, 'the picture is what the note shows')
  assert.equal(note.image, item.link)
  // a note with no artwork: only the picture; removing a picture never takes artwork off
  assert.deepEqual(picturePackages(item, { id: 'plain', text: 'x' }), [imagePackage(item)])
  assert.deepEqual(picturePackages(null, hero), [imagePackage(null)])
  // the style bar's picture search and the vendor icons pick through it, per note
  const bar = read('imports/ui/components/stylebar/NoteBar.jsx')
  assert.match(bar, /onPick=\{\(item\) => \{ forEach\(\(o\) => picturePackages\(item, o\)\)/)
  assert.match(bar, /forEach\(\(o\) => picturePackages\(\{ link: e\.src/)
  assert.doesNotMatch(bar, /send\(\[imagePackage\(item\)\]\)/)
})
