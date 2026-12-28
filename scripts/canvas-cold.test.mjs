// The canvas's cold load (2026-12-13): a public slate's name painted from the HTML (server/first-load/canvas-shell.mjs)
// and kept until the slate is drawn (Canvas.jsx markPageDrawn), the canvas chunk run in slices even when it was fetched
// at start (sliced-import.mjs `known`), the canvas fetched from the library's Open a copy (canvas-warm.js), and the
// browser budget's arithmetic (scripts/canvas-cold-budget.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { CANVAS_SHELL_FONT, CANVAS_SHELL_ID, CANVAS_SHELL_WORDS, PHONE_NOTICE, SHELL_NOTES, canvasShellHead, canvasShellHtml, canvasShellId, canvasShellTitle, linkOnlySlate, phoneNoticeLines } from '../web/app/server/first-load/canvas-shell.mjs'
import { LOAD_SLICE, fitViewOf, frameBeforeLoad, holdRoom, loadPieces, loadSlateInSlices, mirrorLoadedOptions } from '../web/app/imports/api/client/slate-load-slices.mjs'
import { slateShareText } from '../web/app/server/common/share-image.mjs'
import { KIT_BOARD_KINDS, SHELL_BOARD, SHELL_BOARD_FIELDS, canvasShellBoard, fontStack, shellFit, shellPhoneFit, textInset } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
import { importInSlices } from '../web/app/imports/api/client/sliced-import.mjs'
import { LINK_ROLES } from '../web/app/server/link-protection/guard.mjs'
import { openSlateRole } from '../web/app/server/common/slate-open-role.mjs'
import { LINK_ONLY_FIELDS, createLinkOnlySlate } from '../web/app/server/first-load/link-only-slate.mjs'
import { firstPaintOf, paintBudget, paintUrls } from './public-paint-budget.mjs'
import { BOOT_BUDGET, BOOT_PATHS, CANVAS_PAGE_BUDGET, budgetFor, budgetPaths, canvasPaths, overBudget } from './boot-tbt-budget.mjs'
import { PHONE_BANNER_KEY, PHONE_EDIT_KEY, phoneBanner } from '../web/app/imports/ui/common/phoneView.mjs'
import { linkedFontsCss } from './fonts-css-hash.mjs'
import { PHONE_VIEW, boardViewBox, fitWidthView, isPhoneView, phoneBoardFrame, phoneBoardRegion } from '../web/app/imports/api/common/workshop-phone-view.mjs'
import { columnLayout, workshopOrigin } from '../web/app/imports/api/common/workshop-look.mjs'
import '../web/app/imports/api/common/board-chat.mjs'
import { cardAnswer, firstSlatePlan } from '../web/app/imports/api/common/first-slate.mjs'
import { firstSlateContent } from '../web/app/server/first-slate-board.mjs'
import { CANVAS_BUDGET, SLOW_4G, blockingAfter, canvasVerdict } from './canvas-cold-budget.mjs'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '../web/app')
// the engine as the app resolves it (web/app/node_modules: the root may not link it)
const engine = (id) => import(pathToFileURL(createRequire(join(app, 'package.json')).resolve(id)).href)
const { boardChromeBox, workshopLanePlaces, workshopReserve } = await engine('slateboxjs/workshops/model')
// (a new board is drawn by code that comes with the rulebook, which the canvas and the shell load first)
await engine('slateboxjs/workshops/behaviour')
const { KIT_KINDS } = await engine('slateboxjs/boards/still')
const read = (path) => readFileSync(join(app, path), 'utf8')
// the fonts stylesheet the page links, by its hashed name (scripts/fonts-css-hash.mjs)
const FONTS_CSS = linkedFontsCss(read('client/main.html'))

// The page as the server composes it for a public slate: the static head (client/main.html), the shell in the body.
function servedPage(title) {
  const main = read('client/main.html')
  const head = main.slice(main.indexOf('<head>') + 6, main.indexOf('</head>'))
  const body = main.slice(main.indexOf('<body>') + 6, main.indexOf('</body>'))
  return `<!DOCTYPE html><html><head>${head}${canvasShellHead()}<link rel="stylesheet" href="/app.css"></head><body>${body}${canvasShellHtml(title)}</body></html>`
}

test('the shell is served on /canvas/<id> and a link to one of its notes, never on /canvas/new, an embed or anything else', () => {
  assert.equal(canvasShellId('/canvas/abc123'), 'abc123')
  assert.equal(canvasShellId('/canvas/abc_12-3/note-7'), 'abc_12-3')
  for (const path of ['/canvas', '/canvas/', '/canvas/new', '/canvas/abc/note/embed', '/present/abc', '/x/canvas/abc', '/canvas/a%20b', '/canvas/' + 'a'.repeat(81), '', null, undefined]) {
    assert.equal(canvasShellId(path), null, String(path))
  }
})

test('the shell names a public slate, escaped, over five empty note outlines, and is nothing without a name', () => {
  const html = canvasShellHtml('  Q3 <plan> & "risks"\n  board ')
  assert.match(html, /<h1 id="sb-canvas-title">Q3 &lt;plan&gt; &amp; &quot;risks&quot; board<\/h1>/)
  assert.ok(html.includes(`<main id="${CANVAS_SHELL_ID}"`))
  assert.ok(html.includes(CANVAS_SHELL_WORDS.opening))
  assert.equal((html.match(/class="sb-canvas-note"/g) || []).length, SHELL_NOTES.length)
  // the outlines carry no words (nothing in them can become the page's largest paint)
  assert.match(html, /<div aria-hidden="true">(<i class="sb-canvas-note" style="[^"]*"><\/i>){5}<\/div>/)
  assert.ok(canvasShellHtml('x'.repeat(500)).includes('x'.repeat(120) + '</h1>'), 'a long name is cut at 120')
  for (const none of ['', '   ', null, undefined, 42]) assert.equal(canvasShellHtml(none), '', String(none))
})

// The startup's shell: a public slate's name and first view; else an unlisted slate's name only (linkOnlyShellSlate).
const SHELL_WIRING = /const onCanvas = pathType === 'canvas' && canvasShellId\(pathname\) === slateId\s*const linkOnly = onCanvas && !shared\s*\? await linkOnlyShellSlate\(slateId\)\.catch\(\(error\) => \{ console\.error\('\[canvas-shell\] unlisted', error\?\.message\); return null \}\)\s*: null\s*const shellTitle = onCanvas\s*&& \(canvasShellTitle\(shared\) \|\| canvasShellTitle\(linkOnly, \{ openLink: true \}\) \|\| \(archView && plainShellTitle\(archView\.name\)\)\)\s*if \(shellTitle\) \{\s*sink\.appendToHead\(canvasShellHead\(\)\)\s*const board = shared \? await shellBoardOf\(slateId\)\.catch\(\(error\) => \{ console\.error\('\[canvas-shell\] first view', error\?\.message\); return null \}\) : null\s*(?:\/\/[^\n]*\s*)?const headerSlate = shared \|\| linkOnly \|\| await Slates\.findOneAsync\(\{ shareId: slateId \},\s*\{ fields: \{ 'options\.name': 1, 'options\.isPublic': 1, 'options\.isPrivate': 1, 'options\.isUnlisted': 1 \} \}\)\.catch\(\(\) => null\)\s*const header = headerSlate \? \{ share: slateId, \.\.\.shellHeaderOf\(headerSlate\) \} : null\s*sink\.appendToBody\(canvasShellHtml\(shellTitle, \{ board, settings: Meteor\.settings, header \}\) \+ \(archView \? archBarShellHtml\(\{ shareId: slateId, repo: archView\.repo \}\) : ''\)\)/

test('a public slate has one, under its name or a plain one; an unlisted one its name only; a private slate keeps the boot splash', () => {
  const slate = (options) => ({ options: { id: 's1', name: 'Launch plan', ...options } })
  assert.equal(slateShareText(slate({ isPublic: true }))?.title, 'Launch plan')
  assert.equal(canvasShellTitle(slate({ isPublic: true })), 'Launch plan')
  for (const options of [{ isPublic: false }, { isPublic: true, isPrivate: true }, { isPublic: true, isUnlisted: true }, { isPublic: true, name: 'Untitled slate' }]) {
    assert.equal(slateShareText(slate(options)), null, JSON.stringify(options))
  }
  for (const options of [{ isPublic: false }, { isPublic: true, isPrivate: true }, { isPublic: true, isUnlisted: true }, { isPublic: false, name: 'Untitled slate' }]) {
    assert.equal(canvasShellTitle(slate(options)), null, JSON.stringify(options))
  }
  assert.equal(canvasShellTitle(null), null)
  // the server appends it on the slate's own canvas address, from the public slate's read, else the unlisted one's
  const startup = read('server/startup.js')
  assert.match(startup, /import \{ canvasShellHead, canvasShellHtml, canvasShellId, canvasShellTitle, plainShellTitle, shellHeaderOf \} from '\.\/first-load\/canvas-shell\.mjs'/)
  assert.match(startup, SHELL_WIRING)
  // sharedText is the public-slate query's: isPublic, never private, never unlisted
  assert.match(startup, /\{ shareId: slateId, 'options\.isPublic': true, 'options\.isPrivate': \{ \$ne: true \}, 'options\.isUnlisted': \{ \$ne: true \} \}/)
  assert.match(startup, /const sharedText = shared && slateShareText\(shared\)/)
})

test('the name paints from the HTML, over the boot splash, within the public pages\' first-paint budget', () => {
  const page = servedPage('Threat model: data-flow diagram')
  const paint = firstPaintOf(page)
  assert.equal(paint.page, 'sb-canvas')
  assert.equal(paint.lcpInHtml, true)
  assert.equal(paint.coversSplash, true)
  // the name paints once, in Manrope (a blocking face of its own), asked for from the head
  assert.equal(paint.titleFace, CANVAS_SHELL_FONT)
  assert.equal(paint.titleFacePreloaded, true)
  const verdict = paintBudget(page, { '/app.css': 1500, [FONTS_CSS]: 600, [CANVAS_SHELL_FONT]: 25000 })
  assert.deepEqual(verdict.problems, [])
  assert.ok(verdict.blocking.length <= 3)
  // the server asks for the face only with the shell
  assert.match(read('server/startup.js'), SHELL_WIRING)
})

test('the shell stays until the app has drawn the slate, and the app\'s header and dialogs stay above it', () => {
  const html = canvasShellHtml('A slate')
  // hidden by the hand-off (page-drawn.mjs), never by the app's first draw (its header or its loading mark)
  assert.match(html, /html\.sb-drawn #sb-canvas\{display:none\}/)
  assert.doesNotMatch(html, /#react-target:not\(:empty\)~#sb-canvas/)
  // over the boot splash (z-index 1), under the app's fixed header (1100) and its dialogs (1300)
  const z = Number(/#sb-canvas\{position:fixed;inset:0;z-index:(\d+)/.exec(html)?.[1])
  assert.ok(z > 1 && z < 1100, `z-index ${z}`)
  // the canvas marks it once its slate is drawn; leaving the address or 12 s hands off too (client/main.jsx)
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /import \{ markPageDrawn \} from '\.\.\/\.\.\/api\/client\/page-drawn\.mjs'/)
  assert.match(canvas, /useEffect\(\(\) => \{ if \(boardLoaded\) markPageDrawn\(\) \}, \[boardLoaded\]\)/)
  const entry = read('client/main.jsx')
  assert.match(entry, /useEffect\(\(\) => handOffAfter\(window\), \[\]\)/)
  assert.match(entry, /if \(pathname !== first\.current\) markPageDrawn\(\)/)
  // dark mode as the app keeps it; the breathing line is still for reduced motion and uses the splash's keyframes
  assert.match(html, /localStorage\.getItem\("mui-mode"\)==="dark"/)
  assert.match(html, /prefers-reduced-motion: reduce\)\{#sb-canvas \.sb-canvas-line\{animation:none\}/)
  assert.match(read('client/main.html'), /@keyframes sb-breathe/)
})

test('the name is set larger than the app\'s header line, so the app never paints a larger element over it', () => {
  const html = canvasShellHtml('A slate')
  const size = /#sb-canvas h1\{[^}]*font-size:clamp\((\d+)px,(\d+)vw,(\d+)px\)/.exec(html)
  assert.ok(size, 'a clamp() size')
  const [, min, , max] = size.map(Number)
  // the header's slate name (CanvasToolbar's board name) is a 20 px line at most
  assert.ok(min >= 32 && max >= min)
})

// A fetch hook's view of a chunk: each module's imports, as Meteor hands them.
const fetchedOf = (graph) => Object.fromEntries(Object.keys(graph).map((id) => [id, { deps: graph[id].map((dep) => `spec:${dep}`) }]))
const resolveSpec = (from, spec) => spec.replace(/^spec:/, '')

test('a chunk fetched at start (installed already) still runs in slices: its modules are read from what was remembered', async () => {
  const graph = { '/Canvas.jsx': ['/engine.mjs', '/bar.jsx'], '/engine.mjs': [], '/bar.jsx': ['/engine.mjs'] }
  const log = []
  const result = await importInSlices({
    load: async () => { log.push('import'); return { default: 'Canvas' } },
    // already installed: Meteor's prefetch fetches nothing and tells the hook nothing
    prefetch: async () => '/Canvas.jsx',
    watch: () => () => {},
    require: (id) => log.push(`require ${id}`),
    resolve: resolveSpec,
    slices: async (steps, last, ids) => { log.push(`slices ${ids.join(',')}`); for (const step of steps) step(); return last() },
    known: () => fetchedOf(graph),
  })
  assert.deepEqual(result, { default: 'Canvas' })
  assert.deepEqual(log, ['slices /engine.mjs,/bar.jsx', 'require /engine.mjs', 'require /bar.jsx', 'import'])
  // nothing remembered either (a page that never prefetched): the plain import, as before
  let imported = 0
  await importInSlices({ load: async () => { imported += 1 }, prefetch: async () => '/Canvas.jsx', watch: () => () => {}, require: () => assert.fail('nothing warmed'),
    resolve: resolveSpec, slices: async () => assert.fail('no slices'), known: () => ({}) })
  assert.equal(imported, 1)
  // a remembered list that throws is no list
  imported = 0
  await importInSlices({ load: async () => { imported += 1 }, prefetch: async () => '/Canvas.jsx', watch: () => () => {}, require: () => assert.fail('nothing warmed'),
    resolve: resolveSpec, slices: async () => assert.fail('no slices'), known: () => { throw new Error('gone') } })
  assert.equal(imported, 1)
})

test('the canvas imports in slices, and the start prefetch on a slate page remembers what it fetched', () => {
  const routes = read('imports/ui/SBRoutes.jsx')
  assert.match(routes, /^const Canvas = lazy\(\(\) => withStudio\(\(\) => slicedImport\(module, '\.\/pages\/Canvas', \(\) => import\('\.\/pages\/Canvas'\)\)\)\)$/m)
  // the studio's part, drawn with the canvas where the studio is on, runs in slices too
  assert.match(read('imports/ui/withStudio.mjs'), /^const loadStudio = \(\) => slicedImport\(module, '\.\/studioParts', \(\) => import\('\.\/studioParts'\)\)$/m)
  const glue = read('imports/api/client/sliced-import-meteor.js')
  assert.match(glue, /export function rememberFetches\(\)/)
  assert.match(glue, /known: \(\) => remembered/)
  const prefetch = read('client/canvas-prefetch.js')
  const remember = prefetch.indexOf('rememberFetches()')
  assert.ok(remember > 0 && remember < prefetch.indexOf('prefetchSlateChunks(module, SLATE_CHUNKS)'), 'remembered before the start prefetch')
})

test('the library\'s Open a copy fetches the canvas as a pointer or finger reaches it, and while the copy is made', () => {
  const warm = read('imports/api/client/canvas-warm.js')
  // fetched without running, by ids the bundler knows from literal import()s in the same file
  for (const id of ['../../ui/pages/Canvas', '../../ui/components/CanvasToolbar']) assert.ok(warm.includes(`'${id}': () => import('${id}')`), id)
  assert.match(warm, /prefetchSlateChunks\(module, Object\.keys\(CANVAS_WARM_IMPORTS\)\)/)
  assert.match(warm, /rememberFetches\(\)/)
  assert.match(warm, /onPointerEnter: warmCanvas, onPointerDown: warmCanvas, onFocus: warmCanvas/)
  const item = read('imports/ui/pages/LibraryItem.jsx')
  assert.equal((item.match(/onClick=\{\(\) => use\(null\)\} \{\.\.\.warmCanvasProps\}/g) || []).length, 3, 'every Open a copy button')
  assert.match(item, /if \(item\.kind !== 'course'\) warmCanvas\(\)\s*try \{\s*const made = await libraryApi\.fork/)
  const view = read('imports/ui/pages/LibrarySlateView.jsx')
  assert.match(view, /warmCanvas\(\)\s*try \{\s*const made = await library\.fork/)
  assert.match(view, /onClick=\{openCopy\} \{\.\.\.warmCanvasProps\}/)
})

test('the budget: the middle of three runs, LCP 2.5 s and TBT 600 ms, and the server\'s name as the largest paint', () => {
  assert.deepEqual(CANVAS_BUDGET, { lcpMs: 2500, tbtMs: 600 })
  assert.deepEqual(canvasVerdict([{ lcpMs: 1300, tbtMs: 400 }, { lcpMs: 9000, tbtMs: 900 }, { lcpMs: 1400, tbtMs: 500 }]), { lcpMs: 1400, tbtMs: 500, reasons: [] })
  assert.deepEqual(canvasVerdict([{ lcpMs: 4800, tbtMs: 1100 }, { lcpMs: 4700, tbtMs: 1000 }, { lcpMs: 5000, tbtMs: 1200 }]).reasons, ['LCP 4800 ms > 2500 ms', 'TBT 1100 ms > 600 ms'])
  assert.deepEqual(canvasVerdict([]).reasons.slice(0, 1), ['no runs'])
  assert.deepEqual(canvasVerdict([{ lcpMs: null, tbtMs: 0 }]).reasons, ['LCP none ms > 2500 ms'])
  const paint = ["largest paint is the app's text at 9000 ms, not the server's words"]
  assert.deepEqual(canvasVerdict([{ lcpMs: 1000, tbtMs: 0, paint }, { lcpMs: 1000, tbtMs: 0, paint }]).reasons, paint)
  // TBT from the first contentful paint, as Lighthouse counts it: a task that straddles it counts its part after
  const tasks = [{ startTime: 100, duration: 300 }, { startTime: 900, duration: 120 }, { startTime: 2000, duration: 40 }]
  assert.equal(blockingAfter(tasks, null), 250 + 70)
  assert.equal(blockingAfter(tasks, 300), 50 + 70)
  assert.equal(blockingAfter(tasks, 1500), 0)
  // Lighthouse's slow 4G as DevTools applies it
  assert.equal(SLOW_4G.latency, 562.5)
  assert.equal(Math.round(SLOW_4G.downloadThroughput), 188744)
})

// A slate's notes as stored: `links` maps a note to the notes its lines go to.
const slateOf = (count, links = {}) => ({ shareId: 's', options: { id: 's', name: 'S' }, nodes: Array.from({ length: count }, (_, i) => ({
  options: { id: `n${i}`, x: i * 10, y: 0 },
  relationships: { associations: (links[i] || []).map((to) => ({ parentId: `n${i}`, childId: `n${to}` })) },
})) })

// Boot TBT (2026-12-14): one note's lines were one piece, a 164 ms task at 4x on PROD's 54-note public slate (its hub
// note), and a slice ran 40 ms before giving the thread back, so every slice task was 55-85 ms. A piece now draws at most
// LOAD_SLICE.maxLines lines (one), a hub note's lines over several pieces, and a slice runs 15 ms.
test('a note with many lines is drawn over several pieces, each line once, at most maxLines a piece', async () => {
  const slate = slateOf(8, { 0: [1, 2, 3, 4, 5, 6, 7], 3: [4], 5: [6] })
  const pieces = loadPieces(slate, LOAD_SLICE.notes, LOAD_SLICE.lines, LOAD_SLICE.maxLines)
  const lineParts = pieces.filter((p) => p.linesOnly)
  for (const piece of lineParts) {
    const count = piece.json.nodes.reduce((sum, n) => sum + n.relationships.associations.length, 0)
    assert.ok(count <= LOAD_SLICE.maxLines, `a piece draws ${count} lines`)
  }
  const drawn = lineParts.flatMap((p) => p.json.nodes.flatMap((n) => n.relationships.associations.map((a) => `${a.parentId}>${a.childId}`)))
  assert.deepEqual(drawn, ['n0>n1', 'n0>n2', 'n0>n3', 'n0>n4', 'n0>n5', 'n0>n6', 'n0>n7', 'n3>n4', 'n5>n6'])
  assert.deepEqual(lineParts.map((p) => p.json.nodes.map((n) => n.options.id).join(',')), ['n0', 'n0', 'n0', 'n0', 'n0', 'n0', 'n0', 'n3', 'n5'])
  // with a looser cap, small notes share a piece up to the cap
  assert.deepEqual(loadPieces(slate, 4, 4, 3).filter((p) => p.linesOnly).map((p) => p.json.nodes.map((n) => `${n.options.id}:${n.relationships.associations.length}`).join(',')),
    ['n0:3', 'n0:3', 'n0:1,n3:1,n5:1'])
  // loadSlateInSlices uses the cap by default: one line a piece (a routed line is up to 35 ms at 4x)
  const seen = []
  const engine = {
    loadJSON: async (json, _preserve, _skip, _main, load = {}) => {
      const parsed = JSON.parse(json)
      if (load.linesOnly) seen.push(parsed.nodes.reduce((sum, n) => sum + n.relationships.associations.length, 0))
    },
    settleLoad() {},
  }
  await loadSlateInSlices(engine, slate, { pause: async () => {}, now: () => 0, fit: false })
  assert.deepEqual(seen, [1, 1, 1, 1, 1, 1, 1, 1, 1])
  // the stored slate keeps every line
  assert.equal(slate.nodes[0].relationships.associations.length, 7)
})

test('a slate loads in pieces: its notes a few at a time without lines, then the lines, options only in the first', () => {
  assert.deepEqual(LOAD_SLICE, { notes: 2, lines: 1, maxLines: 1, ms: 15 })
  const slate = slateOf(10, { 0: [9], 5: [1, 2], 9: [0] })
  // the defaults: two notes a piece, then one note's lines a piece
  assert.deepEqual(loadPieces(slate).map((p) => p.json.nodes.length), [2, 2, 2, 2, 2, 1, 1, 1])
  const pieces = loadPieces(slate, 4, 0)
  assert.deepEqual(pieces.map((p) => [p.linesOnly, p.json.nodes.map((n) => n.options.id).join(',')]), [
    [false, 'n0,n1,n2,n3'], [false, 'n4,n5,n6,n7'], [false, 'n8,n9'], [true, 'n0,n5,n9'],
  ])
  // every note is made before any line; a lines-only piece carries the lines whole
  for (const piece of pieces.filter((p) => !p.linesOnly)) for (const node of piece.json.nodes) assert.deepEqual(node.relationships.associations, [])
  assert.deepEqual(pieces[3].json.nodes[1].relationships.associations.map((a) => a.childId), ['n1', 'n2'])
  // only the first carries the options; every piece keeps the rest of the document (its share id)
  assert.deepEqual(pieces.map((p) => Boolean(p.json.options)), [true, false, false, false])
  assert.ok(pieces.every((p) => p.json.shareId === 's'))
  // the stored slate is not changed
  assert.deepEqual(slate.nodes[5].relationships.associations.length, 2)
  // small, or no size: one piece, the document as it is
  assert.equal(loadPieces(slateOf(4), 4).length, 1)
  assert.equal(loadPieces(slateOf(40), 0).length, 1)
  assert.deepEqual(loadPieces({}, 4), [{ json: { nodes: [] }, linesOnly: false }])
})

// An engine canvas that records each load, and a clock each load moves on.
function canvasLog({ settle = true, cost = 30 } = {}) {
  const log = []
  let at = 0
  const slate = {
    loadJSON: async (json, preserve, skipZoom, main, load) => { at += cost; const d = JSON.parse(json); log.push(['load', d.nodes.map((n) => n.options.id).join(','), preserve ?? false, skipZoom ?? false, load ?? null, Boolean(d.options)]) },
    holdUntilLoaded: (p) => { log.push(['hold']); return p.then((v) => { log.push(['released']); return v }) },
  }
  if (settle) slate.settleLoad = (o) => log.push(['settle', o ?? null])
  return { slate, log, now: () => at }
}

test('loadSlateInSlices: one load for the room, the camera fitted by the last piece, the page given the thread between slices', async () => {
  const { slate, log, now } = canvasLog()
  let pauses = 0
  const count = await loadSlateInSlices(slate, slateOf(9, { 0: [8] }), { pause: async () => { pauses += 1; log.push(['pause']) }, now, budget: 50, size: 4, lineSize: 4 })
  assert.equal(count, 4)
  assert.deepEqual(log, [
    ['hold'],
    ['load', 'n0,n1,n2,n3', false, true, { partial: true, linesOnly: false }, true],
    ['load', 'n4,n5,n6,n7', true, true, { partial: true, linesOnly: false }, false],
    ['pause'],
    ['load', 'n8', true, true, { partial: true, linesOnly: false }, false],
    ['load', 'n0', true, false, { partial: true, linesOnly: true }, false],
    ['settle', null],
    ['released'],
  ])
  assert.equal(pauses, 1)
})

test('loadSlateInSlices: a small slate, an engine without settleLoad or no way to pause load in one go, as before', async () => {
  for (const [slateJson, options, engine] of [
    [slateOf(2), { pause: async () => {} }, {}],
    [slateOf(30), { pause: async () => {} }, { settle: false }],
    [slateOf(30), { pause: null }, {}],
  ]) {
    const { slate, log } = canvasLog(engine)
    assert.equal(await loadSlateInSlices(slate, slateJson, options), 1)
    assert.equal(log.length, 1)
    assert.deepEqual(log[0].slice(0, 5), ['load', slateJson.nodes.map((n) => n.options.id).join(','), false, false, null])
  }
})

test('the app\'s canvas is the engine\'s v1 facade: the pieces load on its v2 slate, and the loaded options are mirrored back as its own loadJSON does', async () => {
  const { slate: engine, log, now } = canvasLog()
  engine.options = { name: 'Loaded', viewPort: { plain: true }, basedOnTemplate: true }
  const zoom = { get r() { return 2 } }
  const facade = { v2: engine, options: { id: 's', viewPort: { zoom } }, loadJSON: async () => assert.fail('the facade does not load it whole') }
  assert.equal(await loadSlateInSlices(facade, slateOf(9), { pause: async () => {}, now, size: 4, lineSize: 4 }), 3)
  assert.ok(log.some((row) => row[0] === 'settle'))
  assert.equal(facade.options.name, 'Loaded')
  assert.equal(facade.options.basedOnTemplate, true)
  assert.equal(facade.options.id, 's')
  assert.equal(facade.options.viewPort.zoom.r, 2, 'the live viewPort is kept')
  // a facade over an engine without settleLoad: the facade's own loadJSON, whole
  let whole = 0
  const old = { v2: { loadJSON: async () => assert.fail('not piecewise') }, options: {}, loadJSON: async (json) => { whole += 1; assert.equal(typeof json, 'string') } }
  assert.equal(await loadSlateInSlices(old, slateOf(9), { pause: async () => {}, size: 4 }), 1)
  assert.equal(whole, 1)
  // mirroring is nothing for a v2 slate itself or without options
  const same = { options: { a: 1 } }
  mirrorLoadedOptions(same, same)
  assert.deepEqual(same.options, { a: 1 })
  mirrorLoadedOptions({ options: { a: 1 } }, {})
})

test('holdRoom: one load for the room from the moment the canvas is made, until it is let go', async () => {
  const held = []
  const slate = { v2: { holdUntilLoaded: (load) => { held.push(load); return load } } }
  const letIn = holdRoom(slate)
  let open = false
  held[0].then(() => { open = true })
  await new Promise((resolve) => { setTimeout(resolve, 5) })
  assert.deepEqual([held.length, open], [1, false])
  assert.equal(slate.v2.opening, held[0])
  letIn()
  assert.equal(slate.v2.opening, null)
  await held[0]
  assert.equal(open, true)
  holdRoom({ v2: {} })()
  holdRoom(null)()
})

test('createSlate holds the room before it awaits anything, and lets it in once the slate is loaded', () => {
  const create = read('imports/api/client/createSlate.js')
  const [made, hold, load, letIn] = ['new Slatebox.slate(opts, events).init()', 'const letRoomIn = holdRoom(slate)', 'await loadSlateInSlices(', 'letRoomIn()'].map((words) => create.indexOf(words))
  assert.ok(made > 0 && made < hold && hold < load && load < letIn)
  assert.doesNotMatch(create.slice(made + 40, hold), /await /)
  // one that never ends is said, with Try again
  assert.match(read('imports/ui/pages/Canvas.jsx'), /await startWait\('draw', draw, \{ limitMs: DATA_MS, recover: null, gone: [^\n]*onStalled: \(\) => setOpenStalled\(true\) \}\)/)
})

test('createSlate draws the slate through the sliced load and gives the thread back after making the canvas', () => {
  const create = read('imports/api/client/createSlate.js')
  assert.match(create, /const slate = await new Slatebox\.slate\(opts, events\)\.init\(\)\s*\/\/[^\n]*\n(\s*\/\/[^\n]*\n)*\s*const letRoomIn = holdRoom\(slate\)\s*(\/\/[^\n]*\n\s*)*const pause = typeof window !== 'undefined' \? browserPause\(window\) : null\s*if \(pause\) await pause\(\)/)
  assert.match(create, /await loadSlateInSlices\(slate, loaded, \{ pause, now: \(\) => performance\.now\(\), fit: !framedBoard \}\)/)
  assert.doesNotMatch(create, /slate\.loadJSON\(JSON\.stringify\(loaded\)\)/)
})

test('the live-editing link and the conversations run in slices on the canvas', () => {
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /slicedImport\(module, 'yjs', \(\) => import\('yjs'\)\)/)
  assert.match(canvas, /slicedImport\(module, 'y-websocket', \(\) => import\('y-websocket'\)\)/)
  assert.match(canvas, /useEffect\(\(\) => \{ warmLiveLink\(\) \}, \[\]\)/)
  assert.match(canvas, /^const loadNativeConversation = \(\) => slicedImport\(module, '\.\.\/components\/NativeCanvasConversation', \(\) => import\('\.\.\/components\/NativeCanvasConversation'\)\)$/m)
  assert.match(canvas, /^const loadWorkshopConversation = \(\) => slicedImport\(module, '\.\.\/components\/workshop\/WorkshopConversation', \(\) => import\('\.\.\/components\/workshop\/WorkshopConversation'\)\)$/m)
  // yjs and y-websocket are among the chunks fetched at start, so their modules are remembered for the slices
  const prefetch = read('client/canvas-prefetch.js')
  for (const id of ['yjs', 'y-websocket']) assert.ok(prefetch.includes(`'${id}': () => import('${id}')`), id)
})

// The slate's first view in the HTML (canvas LCP, 2026-12-13): server/first-load/canvas-shell-board.mjs draws a public
// slate's notes where the engine will draw them, so a large note is the server's paint, not the engine's.
const publicSlateOf = (nodes, options = {}) => ({ options: { id: 's1', name: 'Our week', isPublic: true, ...options }, nodes })
const noteOf = (id, options = {}, associations = []) => ({ options: { id, xPos: 0, yPos: 0, width: 200, height: 100, text: id, ...options }, relationships: { associations } })

test('the first view is framed as the engine frames a slate it opens: every note in view, 50 around, never past 100%, centered', () => {
  const board = canvasShellBoard(publicSlateOf([
    noteOf('a', { xPos: 10000, yPos: 10000, width: 280, height: 171 }),
    noteOf('b', { xPos: 10400, yPos: 10050, width: 160, height: 80 }),
    noteOf('c', { xPos: undefined, yPos: undefined, x: 10100, y: 10300 }), // v2 positions read too
  ]))
  assert.equal(SHELL_BOARD.padding, 50)
  assert.deepEqual({ w: board.w, h: board.h, ox: board.ox, oy: board.oy }, { w: 560 + 100, h: 400 + 100, ox: 9950, oy: 9950 })
  assert.deepEqual(board.notes.map((note) => [note.x, note.y, note.w, note.h]), [[50, 50, 280, 171], [450, 100, 160, 80], [150, 350, 200, 100]])
  // a phone (412 wide, under the 64 px header): fitted to its width, centered top to bottom
  const phone = shellFit({ w: 412, h: 823 - SHELL_BOARD.headerPx }, board)
  assert.equal(phone.scale, 412 / 660)
  assert.equal(phone.x, 0)
  assert.equal(Math.round(phone.y), Math.round((759 - 500 * (412 / 660)) / 2))
  // a wide window shows a small slate at 100%, in the middle (PanZoom.fit never zooms in to fill)
  assert.deepEqual(shellFit({ w: 1440, h: 836 }, board), { scale: 1, x: 390, y: 168 })
  // the shell's script frames it with the same expression, under the header, before the first paint
  const html = canvasShellHtml('Our week', { board })
  assert.ok(html.includes('s=Math.min(cw/W,ch/H,1)'))
  assert.ok(html.includes('"translate("+(cw-W*s)/2+"px,"+(ch-H*s)/2+"px) scale("+s+")"'))
  assert.match(html, new RegExp(`\\.sb-canvas-view\\{position:absolute;top:${SHELL_BOARD.headerPx}px;left:0;right:0;bottom:0`))
  assert.ok(html.indexOf('<div class="sb-canvas-world" data-w="660" data-h="500" style="width:660px;height:500px">') > 0)
  // notes grow to their words as the engine's do, and the framing counts the grown height
  assert.ok(html.includes('b=Math.max(b,n[i].offsetTop+n[i].offsetHeight)') && html.includes(`H=Math.max(H,b+${SHELL_BOARD.padding})`))
})

test('each note\'s words are set a little larger than the engine sets them, wrapped where the engine wraps them', () => {
  assert.ok(SHELL_BOARD.textBias > 1 && SHELL_BOARD.textBias < 1.15)
  const [plain, diamond, bare] = canvasShellBoard(publicSlateOf([
    noteOf('p', { width: 280, fontSize: 20 }),
    noteOf('d', { xPos: 300, width: 200, shape: 'diamond' }),
    noteOf('n', { xPos: 600, fontSize: undefined }),
  ])).notes
  // the engine wraps at the shape's inscribed width less 14 px (Node.ts wrapTextToWidth), its default size is 14
  assert.equal(plain.fontSize, Math.round(20 * SHELL_BOARD.textBias * 10) / 10)
  assert.equal(plain.wrap, Math.round((280 - 14) * SHELL_BOARD.textBias * 10) / 10)
  assert.equal(diamond.wrap, Math.round((200 * textInset('diamond') - 14) * SHELL_BOARD.textBias * 10) / 10)
  assert.equal(bare.fontSize, Math.round(14 * SHELL_BOARD.textBias * 10) / 10)
  assert.deepEqual([textInset('rectangle'), textInset('ellipse'), textInset('triangle'), textInset('star')], [1, 0.82, 0.55, 0.5])
  // drawn in the note's own face when the page has it, else a plain face of its kind
  assert.equal(fontStack('Manrope, system-ui, sans-serif'), "'Manrope',system-ui,sans-serif")
  assert.equal(fontStack("'IBM Plex Mono'"), "'Ibm Plex Mono',monospace")
  assert.equal(fontStack('Comic Neue, cursive'), 'Arial,cursive')
  assert.equal(fontStack(undefined), 'Arial,sans-serif')
  const html = canvasShellHtml('S', { board: canvasShellBoard(publicSlateOf([noteOf('p', { width: 280, fontSize: 20 })])) })
  assert.ok(html.includes(`<span style="font-size:${plain.fontSize}px;width:${plain.wrap}px;`))
})

test('the first view escapes every word and carries no style a note could inject', () => {
  const board = canvasShellBoard(publicSlateOf([
    noteOf('x', {
      text: '</span></main><script>alert("x")</script> & \'q\'',
      backgroundColor: 'red;background:url(https://evil.example/a.png)',
      foregroundColor: 'url(javascript:alert(1))',
      borderColor: 'expression(alert(1))',
      fontFamily: 'Arial;}</style><script>alert(1)</script>',
      shape: 'M0 0 L10 10"/><script>',
    }, [{ id: 'l', parentId: 'x', childId: 'y', lineColor: '"/><script>alert(1)</script>' }]),
    noteOf('y', { xPos: 400 }),
  ], { containerStyle: { backgroundColor: '#fff"><script>alert(1)</script>' } }))
  const html = canvasShellHtml('Q3 <plan> & "risks"', { board })
  assert.equal((html.match(/<script>/g) || []).length, 1, 'only the shell\'s own script')
  assert.ok(html.includes('&lt;/span&gt;&lt;/main&gt;&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;q&#39;'))
  assert.match(html, /<h1 id="sb-canvas-title">Q3 &lt;plan&gt; &amp; &quot;risks&quot;<\/h1>/)
  const drawn = html.slice(html.indexOf('<div class="sb-canvas-view">'), html.indexOf('</main>'))
  assert.ok(drawn.length > 0)
  for (const bad of ['evil.example', 'url(', 'javascript:', 'expression(', '</style><script>']) assert.ok(!drawn.includes(bad) && !html.includes(bad.replace('url(', 'url(https://evil')), bad)
  // an unsafe color is the engine's default, an unknown face a plain one
  assert.equal(board.notes[0].fill, '#f0f0f0')
  assert.equal(board.notes[0].color, '#000000')
  assert.equal(board.notes[0].font, 'Arial,sans-serif')
  assert.equal(board.background, null)
  // a gradient's first color, a fill the engine leaves out stays out
  const [gradient, none] = canvasShellBoard(publicSlateOf([noteOf('g', { backgroundColor: '#123456-#abcdef' }), noteOf('n', { xPos: 300, backgroundColor: 'none' })])).notes
  assert.equal(gradient.fill, '#123456')
  assert.equal(none.fill, 'transparent')
  // control characters go; a line break stays (the engine starts a line there, the shell keeps it: pre-line)
  const [plain] = canvasShellBoard(publicSlateOf([noteOf('t', { text: 'one\u0000\u001b\r\ntwo\u007f' })])).notes
  assert.equal(plain.text, 'one\ntwo')
})

test('the first view is only a public slate\'s, and only what anyone who opens it sees: no comments, pictures or other fields', () => {
  const nodes = [
    noteOf('a', { text: 'Plan', userId: 'u-owner-1', link: { url: 'https://private.example/doc' }, notes: 'owner notes', secret: 'k-123' }),
    noteOf('c', { xPos: 300, text: 'a comment only its thread sees', isComment: true }),
    noteOf('p', { xPos: 600, text: 'picture', image: 'https://files.example/u/photo.png' }),
  ]
  for (const options of [{ isPublic: false }, { isPublic: true, isPrivate: true }, { isPublic: true, isUnlisted: true }, {}]) {
    assert.equal(canvasShellBoard({ options: { id: 's', name: 'S', ...options }, nodes }), null, JSON.stringify(options))
  }
  assert.equal(canvasShellBoard(null), null)
  // a slate drawn as a board of its own, or one with nothing to draw, keeps the plain shell
  assert.equal(canvasShellBoard({ ...publicSlateOf(nodes), creative: { model: { kind: 'plan' } } }), null)
  assert.equal(canvasShellBoard({ ...publicSlateOf(nodes), creative: { model: { kind: 'workshop' } } }), null, 'a workshop with no model to draw')
  assert.equal(canvasShellBoard(publicSlateOf([])), null)
  assert.equal(canvasShellBoard(publicSlateOf([noteOf('c', { isComment: true })])), null)
  const board = canvasShellBoard(publicSlateOf(nodes))
  assert.deepEqual(board.notes.map((note) => note.text), ['Plan'])
  const keys = ['x', 'y', 'w', 'h', 'text', 'shape', 'fill', 'stroke', 'strokeWidth', 'dash', 'color', 'fontSize', 'font', 'bold', 'italic', 'alignX', 'alignY', 'wrap', 'rotate', 'opacity', 'under']
  for (const note of board.notes) assert.deepEqual(Object.keys(note), keys)
  const html = canvasShellHtml('S', { board })
  for (const kept of ['u-owner-1', 'private.example', 'owner notes', 'k-123', 'a comment only its thread sees', 'files.example', 'picture']) assert.ok(!html.includes(kept), kept)
  // the framing still counts every note the engine draws (the comment and the picture too)
  assert.equal(board.w, 800 + 100)
  // a slate without one keeps the five empty outlines
  assert.equal((canvasShellHtml('S', { board: null }).match(/class="sb-canvas-note"/g) || []).length, SHELL_NOTES.length)
  // the server reads it with the public-slate rule and only the fields it draws from
  const startup = read('server/startup.js')
  assert.match(startup, /async function shellBoardOf\(shareId\) \{\s*const slate = await Slates\.findOneAsync\(\s*\{ shareId, 'options\.isPublic': true, 'options\.isPrivate': \{ \$ne: true \}, 'options\.isUnlisted': \{ \$ne: true \} \},\s*\{ fields: \{ \.\.\.SHELL_BOARD_FIELDS \} \}\s*\)\s*return canvasShellBoard\(await checkCopies\.start\(slate\)\)/)
  assert.match(startup, /import \{ SHELL_BOARD_FIELDS, canvasShellBoard \} from '\.\/first-load\/canvas-shell-board\.mjs'/)
})

test('a workshop slate\'s first view holds its own notes and its board\'s, as the canvas draws them beside each other', () => {
  const slate = {
    ...publicSlateOf([noteOf('first-run-how', { xPos: 40, yPos: 40, width: 280, height: 171, text: 'How this board works' })], { workshopOrigin: { x: 400, y: 40 } }),
    creative: { model: { kind: 'workshop', workshop: { version: 1, title: 'Our week', lanes: [{ id: 'l1', label: 'To do' }, { id: 'l2', label: 'Doing' }],
      cards: [{ id: 'c1', laneId: 'l1', label: 'Prep the demo', owner: 'Ana', link: { url: 'https://private.example/x' } }] } } },
  }
  const board = canvasShellBoard(slate)
  const texts = board.notes.map((note) => note.text)
  assert.ok(texts.includes('How this board works'))
  assert.ok(texts.some((text) => text.includes('Prep the demo')), JSON.stringify(texts))
  assert.ok(texts.some((text) => text.includes('To do')))
  // the framing reaches past the slate's own note to the board beside it
  assert.ok(board.w > 280 + 100 + 300, `w ${board.w}`)
  assert.ok(!canvasShellHtml('S', { board }).includes('private.example'))
})

test('a note a board shows only once it is answered is not in the first view before that; the view is framed as if it were', async () => {
  const quiz = (laneId) => ({ version: 1, title: 'Guess', lanes: [{ id: 'tray', label: 'Chips' }, { id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }], cards: ['a', 'b'].map((id) => ({ id: `chip-${id}`, label: `Chip ${id}`, laneId })),
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q1', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip-a'] }, { qid: 'q2', prompt: 'And?', lanes: ['yes', 'no'], cards: ['chip-b'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'rule-1', kind: 'reveal', on: true, severity: 'warn', set: { by: 'person', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['answer'] }] } })
  const slate = (laneId) => ({
    ...publicSlateOf([noteOf('intro', { xPos: 40, yPos: 40, width: 280, height: 100, text: 'Your turn' }, [{ id: 'l', parentId: 'intro', childId: 'answer' }]),
      noteOf('answer', { xPos: 40, yPos: 200, width: 280, height: 100, text: 'It is forty-two' })], { workshopOrigin: { x: 400, y: 40 } }),
    creative: { model: { kind: 'workshop', workshop: quiz(laneId) } },
  })
  await import('slateboxjs/workshops/behaviour')
  const [before, after] = [canvasShellBoard(slate('tray')), canvasShellBoard(slate('yes'))]
  assert.ok(canvasShellHtml('S', { board: after }).includes('forty-two'))
  const html = canvasShellHtml('S', { board: before })
  assert.ok(html.includes('Your turn') && !html.includes('forty-two'))
  assert.ok(before.phone && !JSON.stringify(before.phone).includes('forty-two'))
  assert.deepEqual(before.lines, after.lines, 'the canvas keeps its line, so the first view does')
  assert.deepEqual([before.w, before.h, before.ox, before.oy], [after.w, after.h, after.ox, after.oy])
})

test('a large slate\'s first view stays small: the largest notes, words and lines capped, within the first-paint budget', () => {
  const words = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit. '.repeat(10)
  const nodes = Array.from({ length: 400 }, (_, i) => noteOf(`n${i}`, { xPos: (i % 20) * 220, yPos: Math.floor(i / 20) * 140, width: i === 399 ? 900 : 200, height: i === 399 ? 600 : 100, text: words },
    i < 399 ? [{ id: `l${i}`, parentId: `n${i}`, childId: `n${i + 1}` }] : []))
  const board = canvasShellBoard(publicSlateOf(nodes))
  assert.equal(board.notes.length, SHELL_BOARD.maxNotes)
  assert.ok(board.notes.some((note) => note.w === 900), 'the largest note is drawn')
  assert.ok(board.notes.every((note) => note.text.length <= SHELL_BOARD.maxText))
  assert.ok(board.notes.reduce((sum, note) => sum + note.text.length, 0) <= SHELL_BOARD.maxTotalText)
  assert.ok(board.lines.length <= SHELL_BOARD.maxLines)
  assert.ok(board.lines.reduce((sum, line) => sum + line.d.length, 0) <= SHELL_BOARD.maxPath)
  // the page as served still paints its words from the HTML within the public pages' budget
  const main = read('client/main.html')
  const head = main.slice(main.indexOf('<head>') + 6, main.indexOf('</head>'))
  const body = main.slice(main.indexOf('<body>') + 6, main.indexOf('</body>'))
  const page = `<!DOCTYPE html><html><head>${head}${canvasShellHead()}<link rel="stylesheet" href="/app.css"></head><body>${body}${canvasShellHtml('A large slate', { board })}</body></html>`
  const paint = firstPaintOf(page)
  assert.equal(paint.lcpInHtml, true)
  assert.equal(paint.coversSplash, true)
  const verdict = paintBudget(page, { '/app.css': 1500, [FONTS_CSS]: 600, [CANVAS_SHELL_FONT]: 25000 })
  assert.deepEqual(verdict.problems, [])
})

test('with a first view the name sits in the header\'s place, larger than the header\'s own, and the notes are under it', () => {
  const html = canvasShellHtml('Our week', { board: canvasShellBoard(publicSlateOf([noteOf('a', { text: 'How this board works' })])) })
  assert.match(html, /<main id="sb-canvas" class="sb-canvas-board" aria-labelledby="sb-canvas-title"><div class="sb-canvas-view">/)
  const size = Number(/#sb-canvas\.sb-canvas-board h1\{[^}]*font-size:(\d+)px/.exec(html)?.[1])
  assert.ok(size > 20, `the header's slate name is a 20 px line; this one is ${size}px`)
  assert.match(html, new RegExp(`\\.sb-canvas-top\\{position:absolute;top:0;left:0;right:0;height:${SHELL_BOARD.headerPx}px`))
  assert.ok(html.includes(CANVAS_SHELL_WORDS.opening))
  // hidden at the same hand-off, dark mode still read
  assert.match(html, /html\.sb-drawn #sb-canvas\{display:none\}/)
  assert.match(html, /localStorage\.getItem\("mui-mode"\)==="dark"/)
})

test('a note stored without a size is drawn and framed at the engine\'s own default (Node.ts width || 100, height || 60)', () => {
  const board = canvasShellBoard({
    options: { isPublic: true },
    nodes: [
      { options: { id: 'a', x: 0, y: 0, text: 'No size' } },
      { options: { id: 'b', x: 300, y: 0, width: 0, height: 0, text: 'Zero size' } },
    ],
  })
  assert.deepEqual(board.notes.map(({ w, h }) => [w, h]), [[100, 60], [100, 60]])
  assert.equal(board.w, 300 + 100 + SHELL_BOARD.padding * 2)
  assert.equal(board.h, 60 + SHELL_BOARD.padding * 2)
  assert.equal(board.notes[0].wrap, Math.round((100 - 14) * SHELL_BOARD.textBias * 10) / 10)
})

// MongoDB's inclusion projection as the server applies it: a dotted path keeps that field, and through an array it keeps
// the field of each element (an element left with nothing is kept as {}). Enough of it for the shell's one read.
function project(doc, fields) {
  const paths = Object.keys(fields).map((path) => path.split('.'))
  const pick = (value, rest) => {
    if (Array.isArray(value)) return value.map((item) => pick(item, rest)).filter((item) => item !== undefined || false).map((item) => item ?? {})
    if (!rest.length) return structuredClone(value)
    if (!value || typeof value !== 'object') return Array.isArray(value) ? [] : undefined
    const [key, ...more] = rest
    if (!(key in value)) return {}
    const kept = pick(value[key], more)
    return kept === undefined ? {} : { [key]: kept }
  }
  const merge = (a, b) => {
    if (Array.isArray(a) && Array.isArray(b)) return a.map((item, i) => merge(item, b[i]))
    if (a && b && typeof a === 'object' && typeof b === 'object') {
      const out = { ...a }
      for (const [k, v] of Object.entries(b)) out[k] = k in out ? merge(out[k], v) : v
      return out
    }
    return b ?? a
  }
  let out = {}
  for (const path of paths) {
    const [key, ...rest] = path
    if (!(key in doc)) continue
    out = merge(out, { [key]: pick(doc[key], rest) })
  }
  return out
}

// r2w3-1213: the shell's read takes only the fields it draws from, so a very large slate (comment threads, artwork,
// rules, a board's undo history) does not slow the first byte. The first view drawn from the projected slate must be
// the first view drawn from the whole one.
test('the shell reads only the fields its first view draws from, and draws the same first view from them', () => {
  const heavy = 'h'.repeat(50000)
  const styled = (id, options, associations = []) => noteOf(id, {
    comments: [{ text: heavy }], rules: { drag: heavy }, aiHistory: heavy, link: { url: 'https://private.example' }, ...options,
  }, associations)
  const plain = publicSlateOf([
    styled('a', { x: 40, y: 30, xPos: 999, width: 280, height: 171, text: 'How this board works', fontSize: 22, fontFamily: 'Manrope, sans-serif', fontWeight: 'bold',
      fontStyle: 'italic', fontColor: '#223344', backgroundColor: '#fff3b0-#ffd166', borderColor: '#aa8800', borderWidth: 2, borderStyle: 'dashed',
      textXAlign: 'left', textYAlign: 'top', lineHeight: 1.4, rotate: { rotationAngle: 4 }, opacity: 0.9, shape: 'roundedrectangle', groupId: 'g1' },
    [{ id: 'ab', parentId: 'a', childId: 'b', lineColor: '#336699', lineWidth: 3, lineDash: 'dotted', lineType: 'orthogonal', label: 'next', showParentArrow: true }]),
    styled('b', { xPos: 500, yPos: 60, width: 160, height: 90, vectorPath: 'diamond', foregroundColor: '#ffffff', backgroundColor: '#334455', shapeHint: 'diamond' }),
    styled('c', { xPos: 260, yPos: 320, text: 'a comment', isComment: true }),
    styled('d', { xPos: 700, yPos: 320, text: 'picture', image: 'https://files.example/p.png' }),
    styled('e', { xPos: 40, yPos: 420, text: 'hidden', hidden: true, filters: { vect: 'postItNote', other: heavy } }),
  ], { containerStyle: { backgroundColor: '#f7f4ee', other: heavy }, name: 'Our week', settings: heavy })
  const workshop = {
    ...publicSlateOf([styled('first-run-how', { xPos: 40, yPos: 40, width: 280, height: 171, text: 'How this board works', filters: { vect: 'postItNote' } })],
      { workshopOrigin: { x: 400, y: 40 } }),
    created: Date.UTC(2026, 11, 5),
    creative: { model: { kind: 'workshop', workshop: { version: 1, title: 'Our week', lanes: [{ id: 'l1', label: 'To do' }, { id: 'l2', label: 'Doing' }],
      cards: [{ id: 'c1', laneId: 'l1', label: 'Prep the demo' }] } }, undo: [heavy], trades: [heavy] },
    boards: { b2: { model: { kind: 'workshop', workshop: { version: 1, title: 'Later', lanes: [{ id: 'l1', label: 'Later' }, { id: 'l2', label: 'Done' }], cards: [] } }, origin: { x: 1400, y: 40 }, undo: [heavy] } },
  }
  for (const slate of [plain, workshop]) {
    const read = project(slate, SHELL_BOARD_FIELDS)
    assert.deepEqual(canvasShellBoard(read), canvasShellBoard(slate))
    assert.ok(canvasShellBoard(read)?.notes.length > 0)
    const size = JSON.stringify(read).length
    assert.ok(size < 4000, `the read is ${size} characters`)
    assert.ok(!JSON.stringify(read).includes('hhhh'), 'no comments, rules, history, artwork or undo')
  }
  // the further board (b2) is in the first view read that way
  assert.ok(canvasShellBoard(project(workshop, SHELL_BOARD_FIELDS)).notes.some((note) => note.text.includes('Later')))
  // the further boards are read by their ids (b2, b3, ... as slate-boards.mjs nextBoardId gives them out)
  assert.equal(SHELL_BOARD_FIELDS['boards.b2.model'], 1)
  assert.equal(SHELL_BOARD_FIELDS['boards.b2.undo'], undefined)
  for (const whole of ['nodes', 'creative', 'boards', 'nodes.options', 'nodes.options.svgContent', 'nodes.options.comments', 'creative.undo']) {
    assert.equal(SHELL_BOARD_FIELDS[whole], undefined, whole)
  }
})

// r2w3-1213: the MCP view (slate-view.mjs) reads a note's place x before the v1 xPos, as the engine (compat.ts) and the
// shell do, so a note that holds both is drawn in one place everywhere.
test('the MCP view and the shell put a note that holds both x and xPos in the same place', () => {
  const slate = publicSlateOf([noteOf('a', { x: 40, y: 30, xPos: 999, yPos: 888 }), noteOf('b', { xPos: 400, yPos: 30 })])
  const [a, b] = slateViewModel(slate).nodes
  assert.deepEqual([a.x, a.y, b.x, b.y], [40, 30, 400, 30])
  const board = canvasShellBoard(slate)
  assert.deepEqual(board.notes.map((note) => [note.x + board.ox, note.y + board.oy]), [[40, 30], [400, 30]])
})

// perf/canvas-board-phone-1213: a workshop board on a phone. The canvas shows it with its lanes one per row, at its full
// width (100% on a phone), from its top (useWorkshopOnCanvas); the shell framed it whole, at about a quarter of that, so
// the canvas's paint of the same notes was larger and became the LCP (walk C: 'Our week' 9.3 s). The shell's phone view
// uses the canvas's own layout and camera rules (workshop-phone-view.mjs).

test('a phone\'s board framing: the board with its chrome and the toolbar\'s room, at its full width, never past 100%, from its top', () => {
  assert.equal(isPhoneView(412), true)
  assert.equal(isPhoneView(599), true)
  assert.equal(isPhoneView(600), false)
  assert.deepEqual(PHONE_VIEW, { under: 600, pad: 24, focusPad: 16, clear: 52 })
  // the box: the board's lanes and its title row and legend above them, and 52 above that for the floating buttons
  assert.deepEqual(boardViewBox({ origin: { x: 400, y: 40 }, size: { width: 244, height: 1418 }, chrome: { x: 400, y: -64, width: 260, height: 1522 }, clear: 52 }),
    { x: 400, y: -116, width: 260, height: 1574 })
  // no chrome: the board alone
  assert.deepEqual(boardViewBox({ origin: { x: 10, y: 20 }, size: { width: 100, height: 50 } }), { x: 10, y: 20, width: 100, height: 50 })
  // the zoom shows the box's width with 24 each side; never past 100%; the chrome at that zoom is fitted (two rounds)
  const asked = []
  const grows = (zoom) => { asked.push(zoom); return { x: 0, y: 0, width: zoom && zoom < 1 ? 700 : 600, height: 900 } }
  const frame = phoneBoardFrame(grows, 412)
  assert.deepEqual(asked, [undefined, 412 / 648, 412 / 748])
  assert.deepEqual(frame, { box: { x: 0, y: 0, width: 700, height: 900 }, zoom: 412 / 748 })
  assert.equal(phoneBoardFrame(() => ({ x: 0, y: 0, width: 244, height: 900 }), 412).zoom, 1)
  // shown as slateboxjs PanZoom.fitWidth shows a region: a tall board from its top less the padding, centered across
  const tall = fitWidthView({ x: 400, y: -116, width: 244, height: 1574 }, { w: 412, h: 759 }, 24, 1)
  assert.deepEqual(tall, { scale: 1, x: 400 + 122 - 206, y: -116 - 24 })
  // a short one in the middle, top to bottom too; a wide one fitted to the width
  assert.deepEqual(fitWidthView({ x: 0, y: 0, width: 200, height: 100 }, { w: 400, h: 800 }, 24, 1), { scale: 1, x: -100, y: -350 })
  const wide = fitWidthView({ x: 0, y: 0, width: 752, height: 100 }, { w: 400, h: 800 }, 24, 1)
  assert.equal(wide.scale, 0.5)
  assert.deepEqual([wide.x, wide.y], [-24, 50 - 800])
  // the canvas frames a phone's board with these very functions
  const hook = read('imports/ui/components/workshop/useWorkshopOnCanvas.js')
  assert.match(hook, /import \{ PHONE_VIEW, boardViewBox, isPhoneView, phoneBoardFrame \} from '\.\.\/\.\.\/\.\.\/api\/common\/workshop-phone-view\.mjs'/)
  assert.match(hook, /const clear = Math\.max\(isPhoneView\(measure\(\)\) \? PHONE_VIEW\.clear : 0, stripClear\(\) \/ Math\.max\(0\.05, zoom \|\| 1\)\)/)
  assert.match(hook, /return boardViewBox\(\{ origin: board\.origin, size: \{ width: w, height: h \}, chrome, clear \}\)/)
  assert.match(hook, /if \(isPhoneView\(measure\(\)\)\) \{\s*const pad = only && focusRef\.current \? PHONE_VIEW\.focusPad : PHONE_VIEW\.pad/)
  assert.match(hook, /engine\.fitToWidth\(phoneBoardFrame\(bounds, element\.clientWidth, pad\)\.box, pad, 1\)/)
  // the canvas's phone layout: one lane a row (a kit board takes its own narrow arrangement)
  assert.match(hook, /const layoutFor = width => kit \? kits\.boardLayoutFor\(width\) : columnLayout\(width, first\.model\.workshop\)/)
})

const ourWeek = () => {
  const week = firstSlateContent(firstSlatePlan(cardAnswer('week')), { today: new Date(Date.UTC(2026, 11, 10)) })
  return { ...week, options: { ...week.options, isPublic: true } }
}

test('\'Our week\' on a phone: the shell draws the canvas\'s phone board, lanes one a row, at 100%, where the canvas draws it', () => {
  const slate = ourWeek()
  const board = canvasShellBoard(slate)
  const phone = board.phone
  assert.ok(phone, 'a workshop slate has a phone view')
  const workshop = slate.creative.model.workshop
  const origin = slate.options.workshopOrigin
  // the canvas's phone layout and its box (the board's lanes and chrome, room for the buttons above)
  const layout = { lanesPerRow: 1, laneWidth: 342 }
  const size = workshopLanePlaces(workshop, { layout })
  const chrome = boardChromeBox(workshop, size, { layout, focused: false, draft: false, narrow: true, room: workshopReserve(workshop, {}).width, scale: 1, tagScale: 1 })
  const box = boardViewBox({ origin, size, chrome: { x: origin.x + chrome.x, y: origin.y + chrome.y, width: chrome.width, height: chrome.height }, clear: PHONE_VIEW.clear })
  assert.deepEqual({ x: phone.region.x + phone.ox, y: phone.region.y + phone.oy, width: phone.region.width, height: phone.region.height }, box)
  assert.ok(size.width < 360 && size.height > 1000, 'one lane a row: narrow and tall')
  // the lanes stack: every lane's name sits at the same x, one under the other
  const lanes = workshop.lanes.map((lane) => phone.notes.find((note) => note.text === lane.label))
  assert.ok(lanes.every(Boolean), 'every lane is drawn')
  assert.equal(new Set(lanes.map((note) => note.x)).size, 1)
  assert.ok(lanes.every((note, i) => i === 0 || note.y > lanes[i - 1].y))
  // on a 412 px phone (under the 64 px header) it is shown at 100%, from its top, as the canvas shows it
  const view = { w: 412, h: 823 - SHELL_BOARD.headerPx }
  const fit = shellPhoneFit(view, phone)
  const camera = fitWidthView(box, view, PHONE_VIEW.pad, 1)
  assert.equal(fit.scale, 1)
  assert.equal(camera.scale, 1)
  // a note lands on screen where the canvas puts it: (world - camera) * scale
  for (const note of phone.notes) {
    assert.equal(Math.round((note.x * fit.scale + fit.x) * 10), Math.round((note.x + phone.ox - camera.x) * camera.scale * 10))
    assert.equal(Math.round((note.y * fit.scale + fit.y) * 10), Math.round((note.y + phone.oy - camera.y) * camera.scale * 10))
  }
  // the whole board framed (the usual view) is about a third of that on the same phone: why the canvas's paint won
  assert.ok(shellFit(view, board).scale < 0.35)
  // each card's words are a little larger than the canvas sets them (nothing the canvas paints over them is larger)
  const card = phone.notes.find((note) => note.text === 'Write the weekly update')
  assert.ok(card && card.fontSize > 15 && card.fontSize === board.notes.find((note) => note.text === card.text).fontSize)
  // the board's name, where its title row is drawn
  assert.equal(phone.title.text, 'Our week')
  assert.ok(phone.title.fontSize > 18)
  // only what can be in a phone's first view across: nothing past 300 either side of the board's middle
  const middle = box.x + box.width / 2
  assert.ok(phone.notes.every((note) => note.x + phone.ox < middle + 300 && note.x + phone.ox + note.w > middle - 300))
  assert.deepEqual(slate.nodes, [], 'nothing beside the board')
})

// The shell's own script, run against a stand-in for the page (the few DOM calls it makes).
function runShellScript(html, width, height) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1]
  const worlds = []
  const re = /<div class="(sb-canvas-world[^"]*)"([^>]*)>/g
  let match
  while ((match = re.exec(html))) {
    const attrs = Object.fromEntries([...match[2].matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]))
    worlds.push({ className: match[1], attrs, style: {}, children: [], getAttribute: (name) => attrs[name] ?? null })
  }
  const view = {
    clientWidth: width, clientHeight: height, kids: [...worlds],
    get firstChild() { return this.kids[0] },
    querySelector: (selector) => view.kids.find((world) => world.className.split(' ').includes(selector.slice(1))) ?? null,
    removeChild(child) { this.kids = this.kids.filter((world) => world !== child) },
  }
  const el = { classList: { add() {} }, querySelector: () => view }
  new Function('document', 'localStorage', script)({ getElementById: () => el }, { getItem: () => null })
  return view.kids
}

test('the shell\'s script keeps the phone view on a phone and frames it as the canvas does; any wider window keeps the usual view', () => {
  const board = canvasShellBoard(ourWeek())
  const html = canvasShellHtml('Our week', { board })
  assert.equal((html.match(/class="sb-canvas-world/g) || []).length, 2)
  assert.ok(html.includes('<div class="sb-canvas-world sb-d" data-w="'))
  const fit = board.phone.region
  assert.ok(html.includes(`<div class="sb-canvas-world sb-p" data-fit="${fit.x} ${fit.y} ${fit.width} ${fit.height} ${PHONE_VIEW.pad}" data-w="${board.phone.w}"`))
  // should the script not run, the stylesheet shows only the view for the window
  assert.ok(html.includes('@media (max-width:599.98px){#sb-canvas .sb-d{display:none}}@media (min-width:600px){#sb-canvas .sb-p{display:none}}'))
  // a phone: the usual view is taken out, the phone view placed at 100% from its top
  const [kept] = runShellScript(html, 412, 759)
  const phoneKids = runShellScript(html, 412, 759)
  assert.equal(phoneKids.length, 1)
  assert.ok(kept.className.includes('sb-p'))
  const want = shellPhoneFit({ w: 412, h: 759 }, board.phone)
  assert.equal(kept.style.transform, `translate(${want.x}px,${want.y}px) scale(${want.scale})`)
  // a narrow phone: smaller than 100%, still the board's full width
  const [small] = runShellScript(html, 280, 600)
  const narrow = shellPhoneFit({ w: 280, h: 600 }, board.phone)
  assert.ok(narrow.scale < 1)
  assert.equal(small.style.transform, `translate(${narrow.x}px,${narrow.y}px) scale(${narrow.scale})`)
  // a laptop: the phone view is taken out, the whole board framed as before
  const [usual, ...rest] = runShellScript(html, 1440, 836)
  assert.equal(rest.length, 0)
  assert.ok(usual.className.includes('sb-d'))
  const whole = shellFit({ w: 1440, h: 836 }, { w: board.w, h: Math.max(board.h, SHELL_BOARD.padding) })
  assert.equal(usual.style.transform, `translate(${whole.x}px,${whole.y}px) scale(${whole.scale})`)
  // a slate with no board has one view, framed as before on any window
  const plain = canvasShellHtml('S', { board: canvasShellBoard(publicSlateOf([noteOf('a')])) })
  assert.ok(!plain.includes('sb-p') || plain.indexOf('class="sb-canvas-world sb-p"') < 0)
  const [only] = runShellScript(plain, 412, 759)
  assert.ok(only.style.transform.startsWith('translate('))
  // the page with both views still paints its words from the HTML within the public pages' budget
  const page = servedPage('Our week').replace(canvasShellHtml('Our week'), html)
  assert.ok(page.includes('sb-p'))
  const paint = firstPaintOf(page)
  assert.equal(paint.lcpInHtml, true)
  assert.deepEqual(paintBudget(page, { '/app.css': 1500, [FONTS_CSS]: 600, [CANVAS_SHELL_FONT]: 25000 }).problems, [])
})

test('a board drawn by a kit keeps one view (its phone arrangement follows the exact screen width), and a broken model none', () => {
  assert.deepEqual([...KIT_BOARD_KINDS].sort(), [...KIT_KINDS].sort())
  const slate = ourWeek()
  const kit = { ...slate, creative: { model: { kind: 'workshop', workshop: { ...slate.creative.model.workshop, kind: 'pipeline' } } } }
  const board = canvasShellBoard(kit)
  if (board) assert.equal(board.phone ?? null, null)
  // an ordinary slate has no phone view: the canvas frames it the same way on every screen (PanZoom.fit)
  assert.equal(canvasShellBoard(publicSlateOf([noteOf('a')])).phone, undefined)
})

test('a public slate nobody named still paints its notes from the HTML, under a plain title said once', () => {
  const untitled = publicSlateOf([noteOf('a', { text: 'Big idea', width: 300, height: 160, fontSize: 28 })], { name: 'Untitled slate' })
  assert.equal(slateShareText(untitled), null, 'its share card still carries no name')
  const title = canvasShellTitle(untitled)
  assert.equal(title, 'A slate on Slatebox')
  assert.equal(title, CANVAS_SHELL_WORDS.kind)
  assert.equal(canvasShellTitle({ ...untitled, options: { ...untitled.options, name: '' } }), 'A slate on Slatebox')
  assert.equal(canvasShellTitle({ ...untitled, options: { ...untitled.options, name: 'untitled' } }), 'A slate on Slatebox')
  const html = canvasShellHtml(title, { board: canvasShellBoard(untitled) })
  assert.ok(html.includes('<h1 id="sb-canvas-title">A slate on Slatebox</h1>'))
  assert.ok(html.includes('>Big idea</span>'))
  assert.equal((html.match(/A slate on Slatebox/g) || []).length, 1, 'said once')
  // without a first view: the plain shell, the line said once too
  const bare = canvasShellHtml(title)
  assert.equal((bare.match(/A slate on Slatebox/g) || []).length, 1)
  const paint = firstPaintOf(servedPage(title))
  assert.equal(paint.lcpInHtml, true)
  // a named slate keeps both lines
  assert.equal((canvasShellHtml('Launch plan').match(/A slate on Slatebox/g) || []).length, 1)
  assert.ok(canvasShellHtml('Launch plan').includes('<h1 id="sb-canvas-title">Launch plan</h1>'))
  // a private, unlisted or not public slate still has none, named or not
  for (const options of [{ isPublic: false }, { isPrivate: true }, { isUnlisted: true }]) assert.equal(canvasShellTitle({ ...untitled, options: { ...untitled.options, ...options } }), null)
})

test('a workshop slate on a phone: the camera is put on the board before any note is drawn, and the load leaves it there', async () => {
  // fit: false — every piece skips the fit, the last too
  const { slate, log, now } = canvasLog()
  assert.equal(await loadSlateInSlices(slate, slateOf(9), { pause: async () => {}, now, size: 4, lineSize: 4, fit: false }), 3)
  assert.ok(log.filter((row) => row[0] === 'load').every((row) => row[3] === true), JSON.stringify(log))
  // a whole load (small slate, or no way to slice) skips it too, on the facade's v2 slate, its options mirrored back
  const { slate: v2, log: whole } = canvasLog()
  v2.options = { name: 'Loaded' }
  const facade = { v2, options: { id: 's' }, loadJSON: async () => assert.fail('the facade\'s own load fits the camera') }
  assert.equal(await loadSlateInSlices(facade, slateOf(2), { pause: async () => {}, fit: false }), 1)
  assert.deepEqual(whole[0].slice(2, 4), [false, true])
  assert.equal(facade.options.name, 'Loaded')
  // createSlate frames a phone's board first (the same region the canvas fits: phoneBoardRegion), then loads
  const create = read('imports/api/client/createSlate.js')
  // (Restated 2026-12-28: it is told of an embed and of somebody who only reads, for whom an agent's slate opens as any other.)
  assert.match(create, /const framedBoard = await phoneBoardCamera\(slate, loaded, \{ embed, reads \}\)\s*\/\/[^\n]*\n[^\n]*\n\s*await loadSlateFaces\(loaded\)\s*await loadSlateInSlices\(slate, loaded, \{ pause, now: \(\) => performance\.now\(\), fit: !framedBoard \}\)\s*framedBoard\?\.\(\)/)
  assert.match(create, /if \(!workshop \|\| !width \|\| !isPhoneView\(width\) \|\| typeof engine\?\.fitToWidth !== 'function'\) return null/)
  assert.match(create, /const framed = phoneBoardRegion\(workshop, \{ origin, viewWidth: width, columnLayout, model: workshopModel \}\)/)
  assert.match(create, /const show = \(\) => engine\.fitToWidth\(framed\.region, PHONE_VIEW\.pad, 1\)/)
  // the region the camera is put on is the one the shell draws ('Our week' on a 412 px phone)
  const week = ourWeek()
  const model = await engine('slateboxjs/workshops/model')
  const framed = phoneBoardRegion(week.creative.model.workshop, { origin: workshopOrigin(week.options, week.nodes), viewWidth: 412, columnLayout, model })
  const shell = canvasShellBoard(week).phone
  assert.deepEqual({ x: shell.region.x + shell.ox, y: shell.region.y + shell.oy, width: shell.region.width, height: shell.region.height }, framed.region)
  assert.deepEqual(framed.layout, { lanesPerRow: 1, laneWidth: 342 })
  assert.equal(framed.zoom, 1)
  // a kit's board is left to the canvas
  assert.equal(phoneBoardRegion({ ...week.creative.model.workshop, kind: 'pipeline' }, { origin: { x: 0, y: 0 }, viewWidth: 412, columnLayout, model }), null)
  // the board starts at the screen's left edge: no hole where a note once stood (owner, 2026-12-28)
  const camera = fitWidthView(framed.region, { w: 412, h: 759 }, PHONE_VIEW.pad, 1)
  const [from, to] = [week.options.workshopOrigin.x, week.options.workshopOrigin.x + framed.size.width].map((x) => (x - camera.x) * camera.scale)
  assert.ok(from > 0 && Math.abs(from - (412 - to)) < 40, `the board stands in the middle: ${from} px on its left, ${412 - to} on its right`)
})

// Canvas phone LCP (2026-12-14). On a phone, PROD's 60-note unlisted slate read LCP 11.2 s (no shell: the app's
// "Slates open in view mode here." box was the largest paint) and TEST's 52-note public slate 9.5 s (a note the engine
// drew before its camera was fitted, larger than the shell's same note).

test('an unlisted slate anyone with its link opens gets its name only; behind a password or end date, or private, none', () => {
  const unlisted = (options = {}) => ({ options: { id: 's1', name: 'Euler diagram', isPublic: false, isUnlisted: true, isPrivate: false, ...options } })
  assert.equal(canvasShellTitle(unlisted(), { openLink: true }), 'Euler diagram')
  // the link row was not read, or it has a password or an end date: nothing
  assert.equal(canvasShellTitle(unlisted()), null)
  assert.equal(canvasShellTitle(unlisted(), { openLink: false }), null)
  assert.equal(linkOnlySlate(unlisted(), { openLink: 'yes' }), false, 'only a true answer counts')
  // private wins over unlisted; a slate neither public nor unlisted has none
  assert.equal(canvasShellTitle(unlisted({ isPrivate: true }), { openLink: true }), null)
  assert.equal(canvasShellTitle(unlisted({ isUnlisted: false }), { openLink: true }), null)
  // named as the header names it: spaces folded, cut at 120; nobody named it, the plain name
  assert.equal(canvasShellTitle(unlisted({ name: '  Q3\n plan ' }), { openLink: true }), 'Q3 plan')
  for (const name of ['Untitled slate', 'untitled', '', undefined]) assert.equal(canvasShellTitle(unlisted({ name }), { openLink: true }), CANVAS_SHELL_WORDS.kind)
  // its share card stays the plain one (no name, no picture) and its notes are never drawn
  assert.equal(slateShareText(unlisted()), null)
  assert.equal(canvasShellBoard({ ...unlisted(), nodes: [noteOf('a', { text: 'secret plan' })] }), null)
  const html = canvasShellHtml(canvasShellTitle(unlisted(), { openLink: true }))
  assert.ok(html.includes('<h1 id="sb-canvas-title">Euler diagram</h1>'))
  assert.equal((html.match(/class="sb-canvas-note"/g) || []).length, SHELL_NOTES.length)
  assert.doesNotMatch(html, /class="sb-n"|<div class="sb-canvas-view">/)
  // its name fields only are read, and the canvas's own rule is asked with the canvas's own stores
  assert.equal(Object.keys(LINK_ONLY_FIELDS).sort().join(), '_id,options.isPrivate,options.isPublic,options.isUnlisted,options.learn.compiled,options.learn.itemId,options.learn.key,options.learn.version,options.name,orgId,projectId,userId')
  const startup = read('server/startup.js')
  assert.match(startup, /const linkOnlyShellSlate = createLinkOnlySlate\(\{ \.\.\.slateOpenStores, findSlate: \(query, fields\) => Slates\.findOneAsync\(query, \{ fields \}\) \}\)/)
  assert.match(startup, /import \{ slateOpenStores \} from '\.\/methods\/slates'/)
  // the first view is read for a public slate only
  assert.match(startup, /const board = shared \? await shellBoardOf\(slateId\)/)
})

// Opening a board by the link the share dialog copies (/canvas/<the link's key>): the startup's own reader, run over the
// canvas's own rule. Every case is held to what the canvas answers someone with no account: never a name where it refuses.
test('the link the share dialog copies (/canvas/<key>) has the slate name in its first HTML, and no address the canvas refuses names anything', async () => {
  const at = (doc, path) => path.split('.').reduce((value, key) => value?.[key], doc)
  const fits = (doc, query) => Object.entries(query).every(([path, want]) => (path === '$or' ? want.some((q) => fits(doc, q)) : (at(doc, path) ?? null) === want))
  const link = (extra = {}) => ({ _id: 'a', slateId: '1', type: 'unlisted', userId: null, accessKey: 'KEY', slateAccessPermissionId: 'READ', ...extra })
  const guard = (extra) => ({ slateAccessPermissionId: 'NONE', guard: { role: 'READ', password: false, expiresAt: null, stamp: null, ...extra } })
  const named = { _id: 'b', slateId: '1', type: 'private', userId: 'ana', accessKey: 'ANA', slateAccessPermissionId: 'EDIT' }
  const open = async (address, { options = {}, links = [link()] } = {}) => {
    const slates = options ? [{ _id: '1', shareId: 'SHARE', userId: 'owner', options: { id: 's1', name: 'Euler diagram', isPublic: false, isUnlisted: true, isPrivate: false, ...options } }] : []
    const rows = [...links, named]
    const stores = { findGrant: async (q) => rows.find((row) => fits(row, q)) ?? null, listGrants: async (q) => rows.filter((row) => fits(row, q)), isTeamAdmin: async () => false }
    const findSlate = async (q) => slates.find((row) => fits(row, q)) ?? null
    const app = await openSlateRole({ ...stores, findSlate }, address, null)
    const title = canvasShellTitle(await createLinkOnlySlate({ ...stores, findSlate })(address), { openLink: true })
    if (!app?.slate) assert.equal(title, null, `${address}: the canvas refuses it, so no name`)
    return title
  }
  for (const address of ['SHARE', 'KEY']) {
    assert.equal(await open(address), 'Euler diagram', address)
    for (const role of LINK_ROLES) assert.equal(await open(address, { links: [link({ slateAccessPermissionId: role })] }), 'Euler diagram', `${address} ${role}`)
    const none = {
      private: { options: { isPrivate: true, isUnlisted: false } }, 'private and unlisted': { options: { isPrivate: true } }, 'no longer unlisted': { options: { isUnlisted: false } },
      public: { options: { isPublic: true, isUnlisted: false } }, 'public and unlisted': { options: { isPublic: true, isPrivate: true } }, deleted: { options: null },
      'a password': { links: [link(guard({ password: true }))] }, 'a password on a row that keeps its role': { links: [link({ guard: { role: 'READ', password: true } })] },
      ended: { links: [link(guard({ expiresAt: new Date(0) }))] }, 'ends later': { links: [link(guard({ expiresAt: new Date(Date.now() + 1e9) }))] },
      'a link that gives no role': { links: [link({ slateAccessPermissionId: 'NONE' })] }, 'a role nobody knows': { links: [link({ slateAccessPermissionId: 'OWNER' })] }, revoked: { links: [] },
      'one open link beside a protected one': { links: [link(), link({ _id: 'c', accessKey: 'KEY2', ...guard({ password: true }) })] },
    }
    for (const [why, world] of Object.entries(none)) assert.equal(await open(address, world), null, `${address}: ${why}`)
  }
  // two invitations (older slates): each names the slate, its own address chooses neither and opens for nobody
  const two = { links: [link(), link({ _id: 'c', accessKey: 'KEY2' })] }
  assert.deepEqual([await open('KEY', two), await open('KEY2', two), await open('SHARE', two)], ['Euler diagram', 'Euler diagram', null])
  assert.equal(await open('ANA'), null, "one person's own row is no link")
  assert.equal(await open('OTHER'), null, 'a guessed key')
  assert.equal(await open('KEY', { links: [link({ type: 'public' })] }), null, 'a link of another kind than the slate is now')
})

test('the page kept for offline use opens any address: on another slate it names nothing', () => {
  const script = /<script>([\s\S]*?)<\/script>/.exec(canvasShellHtml('Euler diagram', { header: { share: 'KEY', name: 'Euler diagram', visibility: 'unlisted' } }))[1]
  const gone = (path) => {
    let removed = false
    const el = { getAttribute: (name) => (name === 'data-share' ? 'KEY' : null), classList: { add() {} }, querySelector: () => null, parentNode: { removeChild: (node) => { removed = node === el } } }
    new Function('document', 'location', 'localStorage', 'sessionStorage', 'window', script)({ getElementById: () => el, cookie: '' }, { pathname: path, search: '' }, { getItem: () => null }, { getItem: () => null }, {})
    return removed
  }
  for (const path of ['/canvas/KEY', '/canvas/KEY/note']) assert.equal(gone(path), false, path)
  for (const path of ['/canvas/OTHER', '/', '/login', '/canvas/KEYS']) assert.equal(gone(path), true, path)
})

// The shell's script, run for its phone box against a stand-in window.
function runNoticeScript(html, { width = 412, height = 823, coarse = true, top = true, search = '', path = '/canvas/s1', local = {}, session = {} } = {}) {
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)[1]
  const notice = { hidden: true }
  const el = { classList: { add() {} }, querySelector: (selector) => (selector === '.sb-canvas-notice' ? notice : null) }
  const win = { matchMedia: (query) => ({ matches: query === '(pointer: coarse)' && coarse }) }
  win.self = win
  win.top = top ? win : {}
  const store = (values) => ({ getItem: (key) => values[key] ?? null })
  new Function('document', 'window', 'matchMedia', 'innerWidth', 'innerHeight', 'location', 'localStorage', 'sessionStorage', script)(
    { getElementById: () => el }, win, win.matchMedia, width, height, { search, pathname: path }, store(local), store(session))
  return notice.hidden === false
}

test('on a phone the shell paints the app\'s view-mode box first, in its place, its lines a little larger', () => {
  const html = canvasShellHtml('Euler diagram')
  // the lines that never depend on Edit, hidden until the script finds a phone
  assert.deepEqual(phoneNoticeLines(), ['Drag to look around, pinch to zoom.'])
  assert.ok(html.includes('<div class="sb-canvas-notice" hidden><p>Drag to look around, pinch to zoom.</p></div></main>'))
  const stores = { public: { mobile: { appStoreUrl: 'https://apps.example.com/slatebox' } } }
  assert.deepEqual(phoneNoticeLines(stores), ['Slatebox works best in the app.', 'Drag to look around, pinch to zoom.'])
  assert.ok(canvasShellHtml('S', { settings: stores }).includes('<div class="sb-canvas-notice" hidden><p>Slatebox works best in the app.</p><p>Drag to look around, pinch to zoom.</p></div>'))
  // the app's box draws the same lines, "Tap Edit" a line of its own (smaller than the first, never painted by the shell)
  const app = phoneBanner({ storage: null, offerEdit: true })
  assert.deepEqual([app.text, ...app.editLines], ['Drag to look around, pinch to zoom.', 'Tap Edit to make changes.'])
  assert.ok(app.editLines.at(-1).length * PHONE_NOTICE.app.line < app.text.length * PHONE_NOTICE.app.main)
  const appStores = phoneBanner({ settings: stores, storage: null, offerEdit: true })
  assert.deepEqual(appStores.editLines, ['Drag to look around, pinch to zoom.', 'Tap Edit to make changes.'])
  for (const settings of [undefined, stores]) assert.doesNotMatch(phoneNoticeLines(settings).join(' '), /Tap Edit/)
  // at the app's place and in its sizes (PhoneAppBanner.jsx), each set PHONE_NOTICE.bias larger, in the title's own face
  const banner = read('imports/ui/components/PhoneAppBanner.jsx')
  assert.match(banner, /top: 'calc\(64px \+ env\(safe-area-inset-top\)\)', left: 8, right: 8/)
  assert.match(banner, new RegExp(`<Typography component="p" sx=\\{\\{ fontSize: ${PHONE_NOTICE.app.main}, fontWeight: 600, lineHeight: 1\\.3 \\}\\}>\\{banner\\.text\\}`))
  assert.match(banner, new RegExp(`<Typography key=\\{line\\} component="p" sx=\\{\\{ fontSize: ${PHONE_NOTICE.app.line}, lineHeight: 1\\.3 \\}\\}>`))
  assert.ok(PHONE_NOTICE.bias > 1)
  const main = Number(/\.sb-canvas-notice p:first-child\{font-size:([\d.]+)px;font-weight:600\}/.exec(html)?.[1])
  const line = Number(/\.sb-canvas-notice p\{margin:0;line-height:1\.3;font-size:([\d.]+)px;font-weight:400\}/.exec(html)?.[1])
  assert.ok(main > PHONE_NOTICE.app.main && line > PHONE_NOTICE.app.line, `${main} ${line}`)
  assert.match(html, /\.sb-canvas-notice\{position:absolute;z-index:1;top:calc\(64px \+ env\(safe-area-inset-top\)\);left:8px;right:8px;[^}]*font-family:sb-canvas-title,Manrope/)
  // on the board shell too
  assert.ok(canvasShellHtml('S', { board: canvasShellBoard(publicSlateOf([noteOf('a')])) }).includes('<div class="sb-canvas-notice" hidden>'))
  // shown for whom the app shows it: a phone, top level, not signed in, not dismissed, not a step, not an embed, not editing
  assert.equal(runNoticeScript(html), true)
  assert.equal(runNoticeScript(html, { width: 823, height: 412 }), true, 'a phone on its side')
  assert.equal(runNoticeScript(html, { width: 1440, height: 900, coarse: false }), false, 'a computer')
  assert.equal(runNoticeScript(html, { width: 390, height: 844, coarse: false }), false, 'a narrow desktop window edits in full')
  assert.equal(runNoticeScript(html, { width: 820, height: 1180 }), false, 'a tablet')
  assert.equal(runNoticeScript(html, { top: false }), false, 'inside another page')
  assert.equal(runNoticeScript(html, { search: '?isEmbedded=true' }), false)
  assert.equal(runNoticeScript(html, { search: '?learn=p1' }), false, 'a course\'s step')
  assert.equal(runNoticeScript(html, { search: '?srsltid=x' }), true, 'a search click')
  assert.equal(runNoticeScript(html, { local: { [PHONE_BANNER_KEY]: 'dismissed' } }), false)
  assert.equal(runNoticeScript(html, { local: { 'Meteor.loginToken': 't' } }), false, 'someone signed in may own it')
  assert.equal(runNoticeScript(html, { session: { [PHONE_EDIT_KEY]: '["s1"]' } }), false, 'editing this slate')
  assert.equal(runNoticeScript(html, { session: { [PHONE_EDIT_KEY]: '["s2"]' } }), true)
  // the shell (and the box) go when the app has drawn the slate; the app's box shows from then
  assert.match(html, /html\.sb-drawn #sb-canvas\{display:none\}/)
  // the static budget fails a slate's shell without the box
  const page = servedPage('Euler diagram')
  assert.deepEqual(paintBudget(page, { '/app.css': 1500, [FONTS_CSS]: 600, [CANVAS_SHELL_FONT]: 25000 }).problems, [])
  const bare = page.replace(/<div class="sb-canvas-notice" hidden>.*?<\/div>/, '')
  assert.match(paintBudget(bare, { '/app.css': 1500, [FONTS_CSS]: 600, [CANVAS_SHELL_FONT]: 25000 }).problems.join(' '), /no phone view-mode box/)
})

// PanZoom.fit (slateboxjs core/PanZoom.ts), for a slate with no board: the viewBox it sets once every note is in.
function engineFit(nodes, px) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const { options: o } of nodes) {
    const x = o.x ?? 0, y = o.y ?? 0, w = o.width ?? 100, h = o.height ?? 60
    minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x + w); maxY = Math.max(maxY, y + h)
  }
  let finalW = maxX - minX + 100, finalH = maxY - minY + 100
  if (finalW / finalH > px.w / px.h) finalH = finalW / (px.w / px.h); else finalW = finalH * (px.w / px.h)
  if (finalW < px.w) { finalW = px.w; finalH = px.h }
  return { x: (minX + maxX) / 2 - finalW / 2, y: (minY + maxY) / 2 - finalH / 2, width: finalW, height: finalH }
}
// PanZoom.fitWidth: the viewBox it sets for a region.
function engineFitWidth(region, padding, maxZoom, px) {
  const width = Math.max(px.w / Math.min(maxZoom, 10), region.width + padding * 2)
  const height = (px.h / px.w) * width
  const x = region.x + region.width / 2 - width / 2
  const y = region.height + padding * 2 <= height ? region.y + region.height / 2 - height / 2 : region.y - padding
  return { x, y, width, height }
}
const close = (a, b) => Object.keys(b).every((k) => Math.abs(a[k] - b[k]) < 1e-6)

test('the camera is put where the load\'s fit will put it before the first note is drawn, so no note is drawn larger first', async () => {
  // TEST's wide public slate on a phone, a tall one, and a small one (100%, in the middle)
  const wide = Array.from({ length: 52 }, (_, i) => ({ options: { id: `n${i}`, x: 10000 + (i % 13) * 340, y: 10000 + Math.floor(i / 13) * 480, width: 280, height: 160 } }))
  const tall = [{ options: { id: 'a', x: 0, y: 0, width: 200, height: 3000 } }, { options: { id: 'b', xPos: 400, yPos: 100, width: 100, height: 100 } }]
  const small = [{ options: { id: 'a', x: 5000, y: 5000 } }]
  for (const [nodes, px] of [[wide, { w: 412, h: 759 }], [tall, { w: 412, h: 759 }], [small, { w: 1440, h: 836 }], [wide, { w: 1440, h: 836 }]]) {
    const view = fitViewOf(nodes, px)
    const asStored = nodes.map(({ options: o }) => ({ options: { ...o, x: o.x ?? o.xPos, y: o.y ?? o.yPos } }))
    assert.ok(close(view, engineFit(asStored, px)), JSON.stringify([view, engineFit(asStored, px)]))
    // fitToWidth with no padding shows exactly that box
    assert.ok(close(engineFitWidth(view, 0, 1, px), view))
  }
  assert.equal(fitViewOf([], { w: 412, h: 759 }), null)
  assert.equal(fitViewOf(wide, { w: 0, h: 0 }), null)
  // the engine's fit is the shell's framing: the same scale as the shell's script gives the first view (shellFit)
  const board = canvasShellBoard(publicSlateOf(wide.map(({ options: o }) => noteOf(o.id, { xPos: o.x, yPos: o.y, width: o.width, height: o.height }))))
  const px = { w: 412, h: 823 - SHELL_BOARD.headerPx }
  assert.ok(Math.abs(shellFit(px, board).scale - px.w / fitViewOf(wide, px).width) < 1e-9)
  assert.ok(shellFit(px, board).scale < 0.15, 'a wide slate is framed small on a phone')

  // the load: framed once, before the first piece, then the pieces; the last piece's fit finds it there
  const { slate, log, now } = canvasLog()
  slate.element = { getBoundingClientRect: () => ({ width: 412, height: 759 }) }
  slate.fitToWidth = (region, padding, maxZoom) => log.push(['frame', region, padding, maxZoom])
  const json = { shareId: 's', options: { id: 's' }, nodes: wide.slice(0, 9) }
  await loadSlateInSlices(slate, json, { pause: async () => {}, now, size: 4, lineSize: 4 })
  assert.deepEqual(log[0], ['frame', fitViewOf(json.nodes, { w: 412, h: 759 }), 0, 1])
  assert.deepEqual(log.slice(1, 3).map((row) => row[0]), ['hold', 'load'], 'framed before any note is made')
  assert.equal(log.filter((row) => row[0] === 'frame').length, 1)
  // a whole load (a small slate) is framed first too, on the facade's v2 slate
  const { slate: v2, log: wholeLog } = canvasLog()
  v2.element = { getBoundingClientRect: () => ({ width: 412, height: 759 }) }
  v2.fitToWidth = (region) => wholeLog.push(['frame', region])
  const facade = { v2, options: {}, loadJSON: async () => wholeLog.push(['facade load']) }
  await loadSlateInSlices(facade, { options: {}, nodes: small }, { pause: async () => {} })
  assert.deepEqual(wholeLog.map((row) => row[0]), ['frame', 'facade load'])
  // a board frames itself (createSlate.js phoneBoardCamera, fit: false), and a slate with a creative model is left as it was
  const { slate: board2, log: boardLog } = canvasLog()
  board2.element = slate.element
  board2.fitToWidth = () => boardLog.push(['frame'])
  await loadSlateInSlices(board2, json, { pause: async () => {}, now, size: 4, fit: false })
  assert.equal(frameBeforeLoad(board2, { ...json, creative: { model: { kind: 'workshop' } } }), false)
  assert.ok(!boardLog.some((row) => row[0] === 'frame'))
  // no size yet, or an engine without fitToWidth: nothing, and the load fits as before
  assert.equal(frameBeforeLoad({ element: { getBoundingClientRect: () => ({ width: 0, height: 0 }) }, fitToWidth: () => assert.fail('no size') }, json), false)
  assert.equal(frameBeforeLoad({}, json), false)
})

test('the browser budget measures a slate\'s page and a tagged arrival when one is named, the shell as the server\'s words', () => {
  assert.deepEqual(canvasPaths('8399ea01'), ['/canvas/8399ea01', '/canvas/8399ea01?srsltid=x'])
  for (const bad of ['', null, undefined, 'a b', '../x', 'x'.repeat(81)]) assert.deepEqual(canvasPaths(bad), [], String(bad))
  assert.deepEqual(budgetPaths(['https://t.example', '--canvas', 'abc']).paths, [...BOOT_PATHS, '/canvas/abc', '/canvas/abc?srsltid=x'])
  assert.deepEqual(budgetPaths(['https://t.example', '/new'], { SLATEBOX_BUDGET_SLATE: 'abc' }), { origin: 'https://t.example', paths: ['/new', '/canvas/abc', '/canvas/abc?srsltid=x'] })
  assert.deepEqual(budgetPaths(['https://t.example']).paths, [...BOOT_PATHS])
  // a slate's page is held to its own main-thread budget (canvas boot TBT, 2026-12-17: 450 ms, below the cold canvas's
  // 600, which counts a slow 4G download too), every other page to the public pages'
  assert.equal(CANVAS_PAGE_BUDGET.tbtMs, 450)
  assert.ok(CANVAS_PAGE_BUDGET.tbtMs < CANVAS_BUDGET.tbtMs)
  assert.deepEqual(overBudget({ tbtMs: 451, cls: 0 }, budgetFor('/canvas/abc')), ['TBT 451 ms > 450 ms'])
  assert.deepEqual(overBudget({ tbtMs: 450, cls: 0 }, budgetFor('/canvas/abc?srsltid=x')), [])
  assert.equal(CANVAS_PAGE_BUDGET.cls, BOOT_BUDGET.cls)
  assert.equal(budgetFor('/canvas/abc?srsltid=x'), CANVAS_PAGE_BUDGET)
  assert.equal(budgetFor('/library/passkeys-explained'), BOOT_BUDGET)
  // the library's index has its own (library-lead-paint.test.mjs): every page's TBT and CLS, and a paint time
  assert.deepEqual(budgetFor('/library'), { ...BOOT_BUDGET, lcpMs: 600 })
  assert.match(readFileSync(join(app, '../../scripts/boot-tbt-budget.mjs'), 'utf8'), /const reasons = overBudget\(counted, budgetFor\(path\)\)/)
  // the ship's static gate: SLATEBOX_PAINT_SLATE adds the slate's pages on the first URL's origin
  assert.deepEqual(paintUrls(['https://t.example/new', 'https://t.example/courses'], { SLATEBOX_PAINT_SLATE: 'abc' }),
    ['https://t.example/new', 'https://t.example/courses', 'https://t.example/canvas/abc', 'https://t.example/canvas/abc?srsltid=x'])
  assert.deepEqual(paintUrls(['https://t.example/new'], { SLATEBOX_PAINT_SLATE: 'a b' }), ['https://t.example/new'])
  assert.deepEqual(paintUrls(['https://t.example/new']), ['https://t.example/new'])
})
