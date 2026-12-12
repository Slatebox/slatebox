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
import { SHELL_BOARD, SHELL_BOARD_FIELDS, canvasShellBoard, fontStack, shellFit, textInset } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { slateViewModel } from '../web/app/server/mcp/slate-view.mjs'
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
  assert.match(startup, /if \(pathType === 'canvas' && sharedText\?\.title && canvasShellId\(pathname\) === slateId\) \{\s*sink\.appendToHead\(canvasShellHead\(\)\)\s*const board = await shellBoardOf\(slateId\)\.catch\(\(error\) => \{ console\.error\('\[canvas-shell\] first view', error\?\.message\); return null \}\)\s*sink\.appendToBody\(canvasShellHtml\(sharedText\.title, \{ board \}\)\)/)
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
  assert.match(read('server/startup.js'), /sink\.appendToHead\(canvasShellHead\(\)\)\s*const board = await shellBoardOf\(slateId\)\.catch\(\(error\) => \{ console\.error\('\[canvas-shell\] first view', error\?\.message\); return null \}\)\s*sink\.appendToBody\(canvasShellHtml\(sharedText\.title, \{ board \}\)\)/)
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
  assert.match(startup, /async function shellBoardOf\(shareId\) \{\s*const slate = await Slates\.findOneAsync\(\s*\{ shareId, 'options\.isPublic': true, 'options\.isPrivate': \{ \$ne: true \}, 'options\.isUnlisted': \{ \$ne: true \} \},\s*\{ fields: \{ \.\.\.SHELL_BOARD_FIELDS \} \}\s*\)\s*return canvasShellBoard\(slate\)/)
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
  const verdict = paintBudget(page, { '/app.css': 1500, '/fonts/fonts.css': 600, [CANVAS_SHELL_FONT]: 25000 })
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
