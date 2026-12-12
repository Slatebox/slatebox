// The canvas's cold load (2026-12-13): a public slate's name painted from the HTML (server/first-load/canvas-shell.mjs)
// and kept until the slate is drawn (Canvas.jsx markPageDrawn), the canvas chunk run in slices even when it was fetched
// at start (sliced-import.mjs `known`), the canvas fetched from the library's Open a copy (canvas-warm.js), and the
// browser budget's arithmetic (scripts/canvas-cold-budget.mjs).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { CANVAS_SHELL_FONT, CANVAS_SHELL_ID, CANVAS_SHELL_WORDS, SHELL_NOTES, canvasShellHead, canvasShellHtml, canvasShellId } from '../web/app/server/first-load/canvas-shell.mjs'
import { LOAD_SLICE, loadPieces, loadSlateInSlices, mirrorLoadedOptions } from '../web/app/imports/api/client/slate-load-slices.mjs'
import { slateShareText } from '../web/app/server/common/share-image.mjs'
import { importInSlices } from '../web/app/imports/api/client/sliced-import.mjs'
import { firstPaintOf, paintBudget } from './public-paint-budget.mjs'
import { CANVAS_BUDGET, SLOW_4G, blockingAfter, canvasVerdict } from './canvas-cold-budget.mjs'

const app = resolve(dirname(fileURLToPath(import.meta.url)), '../web/app')
const read = (path) => readFileSync(join(app, path), 'utf8')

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

test('only a public slate with a real name has one: a private or unlisted slate keeps the boot splash', () => {
  const slate = (options) => ({ options: { id: 's1', name: 'Launch plan', ...options } })
  assert.equal(slateShareText(slate({ isPublic: true }))?.title, 'Launch plan')
  for (const options of [{ isPublic: false }, { isPublic: true, isPrivate: true }, { isPublic: true, isUnlisted: true }, { isPublic: true, name: 'Untitled slate' }]) {
    assert.equal(slateShareText(slate(options)), null, JSON.stringify(options))
  }
  // the server appends it from the public slate's share text only, on the slate's own canvas address
  const startup = read('server/startup.js')
  assert.match(startup, /import \{ canvasShellHead, canvasShellHtml, canvasShellId \} from '\.\/first-load\/canvas-shell\.mjs'/)
  assert.match(startup, /if \(pathType === 'canvas' && sharedText\?\.title && canvasShellId\(pathname\) === slateId\) \{\s*sink\.appendToHead\(canvasShellHead\(\)\)\s*sink\.appendToBody\(canvasShellHtml\(sharedText\.title\)\)/)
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
  const verdict = paintBudget(page, { '/app.css': 1500, '/fonts/fonts.css': 600, [CANVAS_SHELL_FONT]: 25000 })
  assert.deepEqual(verdict.problems, [])
  assert.ok(verdict.blocking.length <= 3)
  // the server asks for the face only with the shell
  assert.match(read('server/startup.js'), /sink\.appendToHead\(canvasShellHead\(\)\)\s*sink\.appendToBody\(canvasShellHtml\(sharedText\.title\)\)/)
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
  assert.match(routes, /^const Canvas = lazy\(\(\) => slicedImport\(module, '\.\/pages\/Canvas', \(\) => import\('\.\/pages\/Canvas'\)\)\)$/m)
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

test('a slate loads in pieces: its notes a few at a time without lines, then the lines, options only in the first', () => {
  assert.deepEqual(LOAD_SLICE, { notes: 2, lines: 1, ms: 40 })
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

test('createSlate draws the slate through the sliced load and gives the thread back after making the canvas', () => {
  const create = read('imports/api/client/createSlate.js')
  assert.match(create, /const slate = await new Slatebox\.slate\(opts, events\)\.init\(\)\s*\/\/[^\n]*\n(\s*\/\/[^\n]*\n)*\s*const pause = typeof window !== 'undefined' \? browserPause\(window\) : null\s*if \(pause\) await pause\(\)/)
  assert.match(create, /await loadSlateInSlices\(slate, loaded, \{ pause, now: \(\) => performance\.now\(\) \}\)/)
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
