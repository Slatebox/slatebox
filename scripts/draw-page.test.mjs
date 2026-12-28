// /draw before the app: the page the server sends, its two files (scripts/draw-page.mjs) and the picture they paint.
// What the painted page looks like beside the engine's own drawing is held in a browser (scripts/draw-link.spec.mjs), and
// how fast it is by scripts/boot-tbt-budget.mjs (DRAW_PATH, DRAW_BUDGET).
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gzipSync } from 'node:zlib'
import { test } from 'node:test'
import vm from 'node:vm'
import { DIAGRAMS, SHOP, fragmentOf } from './draw-page-diagrams.mjs'
import { engineHash, stale } from './draw-page.mjs'
import { BOOT_PATHS, DRAW_BUDGET, DRAW_PATH, SERVER_PAGES, budgetFor, overBudget, overDrawn } from './boot-tbt-budget.mjs'
import { readDrawLink } from '../web/app/imports/api/common/draw-link/read.mjs'
import { slateOfDraw } from '../web/app/imports/api/common/draw-link/slate.mjs'
import { LINE_OPTIONS, NOTE_OPTIONS, pictureOf } from '../web/app/imports/api/client/draw-page/picture.mjs'
import { pictureBox } from '../web/app/imports/api/client/draw-page/paint.mjs'
import { frame, zoomAt } from '../web/app/imports/api/client/draw-page/camera.mjs'
import { DRAW_PAGE_ID, START, WAITS, dropFirstPage, firstPage, startApp, visitCounted } from '../web/app/imports/api/common/draw-hand-off.mjs'
import { countOpen } from '../web/app/imports/api/client/draw-page/count.mjs'
import { fitViewOf } from '../web/app/imports/api/client/slate-load-slices.mjs'
import { GROWTH_STORAGE_KEY } from '../web/app/imports/api/common/growth.mjs'
import { pageDark } from '../web/app/imports/api/common/page-mode.mjs'
import { DRAW_ENGINE, DRAW_FILES, DRAW_SOURCES } from '../web/app/server/first-load/draw-files.mjs'
import { DRAW_TITLE, DRAW_WORDS, drawShellHead, drawShellHtml, servesDrawShell } from '../web/app/server/first-load/draw-shell.mjs'
import { HASHED_CACHE, publicFileCacheControl } from '../web/app/server/launch/static-cache.mjs'
import { BUNDLE_LOADER, bundleAfterPaint } from '../web/app/server/first-load/bundle-after-paint.mjs'

const app = fileURLToPath(new URL('../web/app', import.meta.url))
const read = (path) => readFileSync(join(app, path), 'utf8')
const built = (url) => read(join('public', url))
const same = (value) => JSON.parse(JSON.stringify(value))

test("/draw's own files are made from the sources as they are now", async () => {
  assert.deepEqual(await stale(), [], 'node scripts/draw-page.mjs --write')
  // named by what they hold, so a browser and the CDN keep them
  for (const url of Object.values(DRAW_FILES)) assert.equal(publicFileCacheControl(url), HASHED_CACHE, url)
  assert.equal(publicFileCacheControl('/draw-link/page.js'), null)
})

test('they are out of date when the engine they were made with is not the one installed', () => {
  const sources = Object.keys(DRAW_SOURCES)
  assert.equal(engineHash(sources), DRAW_ENGINE)
  const dir = mkdtempSync(join(tmpdir(), 'draw-engine-'))
  try {
    const engine = (name, { part = 'part', other = 'other' } = {}) => {
      const home = join(dir, name)
      mkdirSync(join(home, 'dist'), { recursive: true })
      writeFileSync(join(home, 'package.json'), JSON.stringify({ exports: { './operations': { import: './dist/operations.mjs' }, './lines': { import: './dist/lines.mjs' } } }))
      writeFileSync(join(home, 'dist/operations.mjs'), `import{a}from"./part-${name.padEnd(8, 'x')}.mjs";export{a}`)
      writeFileSync(join(home, `dist/part-${name.padEnd(8, 'x')}.mjs`), `export const a="${part}"`)
      writeFileSync(join(home, 'dist/lines.mjs'), 'export const l=1')
      writeFileSync(join(home, 'dist/other.mjs'), `export const o="${other}"`)
      return engineHash(sources, home)
    }
    const first = engine('one')
    assert.equal(engine('two', { other: 'changed' }), first, 'a part they do not hold, and the names of files, do not count')
    assert.notEqual(engine('three', { part: 'changed' }), first)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('the page is served with its own words, as the app writes them, and off the app bundle until it is asked for', () => {
  assert.ok(servesDrawShell('/draw'))
  for (const path of ['/', '/new', '/draw/x', '/drawing', '/canvas/draw']) assert.ok(!servesDrawShell(path), path)
  const html = drawShellHtml()
  const source = read('imports/ui/pages/DrawLink.jsx')
  for (const words of Object.values(DRAW_WORDS)) {
    assert.ok(html.includes(`>${words}<`), `served: ${words}`)
    assert.ok(source.includes(words), `in the app's page too: ${words}`)
  }
  assert.ok(source.includes(`document.title = '${DRAW_TITLE}'`))
  assert.match(html, /<header>.*<h1 data-draw="name">Opening your diagram<\/h1>.*data-draw="share" disabled>Share<\/button>.*data-draw="edit" disabled>Edit<\/button><\/header>/)
  assert.match(html, /data-testid="draw-link-drawing" data-state="drawing"/)
  assert.ok(html.includes(`<main id="${DRAW_PAGE_ID}" data-code="${DRAW_FILES.code}" hidden>`), 'shown by its script, on this address only')
  // its words wait for their own face, asked for from the head, so they paint once
  const face = /src:url\(([^)]+)\)/.exec(html)[1]
  assert.ok(drawShellHead().includes(`href="${face}"`))
  // nothing that runs is fetched by the HTML itself: the two files come after the first paint
  assert.ok(!/<script[^>]+src=/.test(html))
  const start = read('server/startup.js')
  assert.match(start, /if \(servesDrawShell\(pathname\)\) \{\s+if \(sink\.request\) pageTitles\.set\(sink\.request, DRAW_TITLE\)\s+sink\.appendToHead\(drawShellHead\(\)\)\s+sink\.appendToBody\(drawShellHtml\(\)\)/)
})

test('the server never sees a diagram: its page reads no address but the path', () => {
  const script = /<script>(.*)<\/script>$/s.exec(drawShellHtml())[1]
  assert.ok(!/hash|search|href|referrer|fetch|XMLHttp|WebSocket|sendBeacon/.test(script))
})

// The page's own inline script and Meteor's loader in a page with nothing but what they touch.
function served({ path = '/draw', missing = [], mode = null, dark = false } = {}) {
  const listeners = {}
  const attributes = new Set()
  const appended = []
  const frames = []
  const timers = []
  const el = { hidden: true, className: '' }
  const boot = { parentNode: { removeChild(node) { if (node === boot) boot.gone = true } } }
  const bundle = { getAttribute: (name) => (name === 'src' ? '/app.js' : null), parentNode: { removeChild() {} } }
  const document = {
    readyState: 'complete',
    visibilityState: 'visible',
    documentElement: { hasAttribute: (name) => attributes.has(name), setAttribute: (name) => attributes.add(name), removeAttribute: (name) => attributes.delete(name) },
    getElementById: (id) => ({ [DRAW_PAGE_ID]: el, 'sb-boot': boot })[id] ?? null,
    createElement: (tag) => ({ tag }),
    querySelectorAll: () => [bundle],
    body: { appendChild: (node) => appended.push(node) },
    addEventListener: (type, run) => { (listeners[type] ??= []).push(run) },
    dispatchEvent: ({ type }) => { for (const run of listeners[type] ?? []) run() },
  }
  const workers = []
  const window = { document, location: { pathname: path }, DecompressionStream: 1, ResizeObserver: 1, PointerEvent: 1, Promise, Worker: function Worker(url) { workers.push(url) } }
  for (const name of missing) delete window[name]
  const scope = { window, document, location: window.location, Worker: window.Worker, Event: class { constructor(type) { this.type = type } }, localStorage: { getItem: () => mode }, matchMedia: () => ({ matches: dark }),
    requestAnimationFrame: (run) => frames.push(run), setTimeout: (run, ms) => timers.push([run, ms]) }
  const run = (html) => new Function(...Object.keys(scope), /<script>(.*?)<\/script>\s*$/s.exec(html)[1])(...Object.values(scope)) // eslint-disable-line no-new-func
  run(drawShellHtml())
  run(BUNDLE_LOADER)
  const painted = () => { frames.splice(0).forEach((f) => f()); timers.filter(([, ms]) => ms === 0).forEach(([f]) => f()) }
  return { window, document, el, boot, appended, workers, timers, painted, attributes, bundles: () => appended.filter((node) => node.src === '/app.js').length }
}

test('the app bundle does not run on /draw until something asks for it, and then once', () => {
  const page = served()
  assert.equal(page.el.hidden, false)
  assert.equal(page.boot.gone, true, 'the splash under it goes: it says Opening Slatebox to a screen reader for ever')
  assert.deepEqual([page.workers, page.appended], [[], []], 'nothing is fetched before the words have painted')
  page.painted()
  assert.deepEqual(page.workers, [DRAW_FILES.layout])
  assert.deepEqual(page.appended.map((node) => node.src), [DRAW_FILES.page])
  page.window.sbDraw = {} // the page's file ran
  page.appended[0].onload()
  for (const [run, ms] of page.timers) if (ms > 0) run()
  assert.equal(page.bundles(), 0, 'and not after any wait either')
  globalThis.Event ??= class { constructor(type) { this.type = type } }
  startApp(page.document)
  startApp(page.document)
  assert.equal(page.bundles(), 1)
  // the mark is the same on both sides
  assert.ok(BUNDLE_LOADER.includes(`hasAttribute('${WAITS}')`) && BUNDLE_LOADER.includes(`addEventListener('${START}'`))
  const data = { js: [{ url: '/a.js' }], dynamicBody: drawShellHtml() }
  bundleAfterPaint(data, 'web.browser')
  assert.ok(data.dynamicBody.indexOf(`setAttribute("${WAITS}"`) < data.dynamicBody.indexOf(BUNDLE_LOADER), 'marked before the loader looks')
})

test('the app draws the link itself where the first page cannot', () => {
  for (const missing of ['Worker', 'DecompressionStream', 'ResizeObserver', 'PointerEvent']) {
    const page = served({ missing: [missing] })
    assert.equal(page.el.hidden, false, 'its words are still read')
    page.painted()
    assert.equal(page.bundles(), 1, missing)
    assert.equal(page.workers.length, 0)
  }
  // a file that did not arrive, or arrived as something else (its script ran nothing)
  for (const event of ['onerror', 'onload']) {
    const page = served()
    page.painted()
    page.appended[0][event]()
    assert.equal(page.bundles(), 1, event)
  }
  // the worker's file did not arrive, before the page's script was there to hear it
  const deaf = served()
  deaf.painted()
  deaf.window.sbDrawWorker.onerror()
  assert.equal(deaf.bundles(), 1)
  // this HTML kept for offline and opened on another address: that page's own start
  const elsewhere = served({ path: '/canvas/abc' })
  assert.equal(elsewhere.el.hidden, true)
  assert.ok(!elsewhere.boot.gone)
  elsewhere.painted()
  assert.deepEqual([elsewhere.bundles(), elsewhere.workers.length], [1, 0])
})

// Meteor leaves a folder named client/ out of the server's build: a server file that imports from one stops every page.
test('nothing the server loads for the page is in a client/ folder', () => {
  const seen = new Set()
  const walk = (path) => {
    if (seen.has(path)) return
    seen.add(path)
    assert.ok(!/(^|\/)client\//.test(path), [...seen].join(' -> '))
    for (const [, to] of read(path).matchAll(/^(?:import|export) [^'\n]*'(\.[^']+)'/gm)) walk(join(path, '..', to))
  }
  for (const path of ['server/first-load/draw-shell.mjs', 'server/first-load/bundle-after-paint.mjs']) walk(path)
  assert.ok(seen.has('imports/api/common/draw-hand-off.mjs'))
})

test("the page opens in the app's light or dark mode", () => {
  for (const [mode, dark, want] of [[null, true, ''], ['light', true, ''], ['dark', false, 'sb-dark'], ['system', true, 'sb-dark'], ['system', false, '']]) {
    assert.equal(served({ mode, dark }).el.className, want, `${mode} ${dark}`)
    assert.equal(pageDark({ localStorage: { getItem: () => mode }, matchMedia: () => ({ matches: dark }) }), want !== '')
  }
})

// The built worker, run as a browser runs it.
async function layout(message) {
  layout.code ??= new vm.Script(built(DRAW_FILES.layout))
  const answers = []
  const context = vm.createContext({ atob, Blob, DecompressionStream, TextDecoder, TextEncoder, Uint8Array, structuredClone, URL, console, setTimeout, performance, postMessage: (data) => answers.push(same(data)) })
  context.self = context
  layout.code.runInContext(context)
  for (const data of [message].flat()) await context.onmessage({ data }) // eslint-disable-line no-await-in-loop
  return answers
}

test('the built layout gives every kind of diagram the picture its sources and the installed engine give', async () => {
  for (const [kind, mermaid] of Object.entries(DIAGRAMS)) {
    const hash = fragmentOf(mermaid, `A ${kind}`)
    const draw = await readDrawLink(hash)
    const slate = slateOfDraw(draw)
    const [answer] = await layout({ turn: 3, hash })
    assert.deepEqual(answer, same({ turn: 3, draw, name: slate.options.name, count: slate.nodes.filter((n) => `${n.options.text ?? ''}`.trim()).length, picture: pictureOf(slate) }), `${kind}: remake it with node scripts/draw-page.mjs --write`)
  }
})

test('every option a link\'s slate holds is one the picture knows', async () => {
  const notes = new Set([...NOTE_OPTIONS.drawn, ...NOTE_OPTIONS.still])
  for (const [kind, mermaid] of Object.entries(DIAGRAMS)) {
    for (const { options, relationships, ...rest } of slateOfDraw({ mermaid, title: '' }).nodes) {
      assert.deepEqual(Object.keys(rest), [], kind)
      assert.deepEqual(Object.keys(options).filter((key) => !notes.has(key)), [], `${kind}: draw it (paint.mjs) or list it as still`)
      for (const line of relationships?.associations ?? []) assert.deepEqual(Object.keys(line).filter((key) => !LINE_OPTIONS.includes(key)), [], kind)
    }
  }
})

test('the built layout holds a hostile link to the same limits, in the same words', async () => {
  for (const hash of ['', '#d=1.notadiagram', '#d=2.abcd', `#d=1.${'A'.repeat(60001)}`, fragmentOf('x'.repeat(60001)), fragmentOf(`flowchart LR\n a[${'x'.repeat(3000)}]`),
    fragmentOf('sequenceDiagram\n A->>B: hi'), fragmentOf(`flowchart LR\n${Array.from({ length: 201 }, (_, i) => ` n${i}[x]`).join('\n')}`), fragmentOf('flowchart LR\n a[x\u202ey]')]) {
    let wanted
    try { slateOfDraw(await readDrawLink(hash)) } catch (error) { wanted = error.message }
    const [answer] = await layout({ turn: 1, hash })
    assert.ok(wanted)
    assert.deepEqual(answer, { turn: 1, error: wanted }, hash.slice(0, 40))
  }
  // only this server's icon files are ever pictures
  const slate = slateOfDraw({ mermaid: DIAGRAMS.cloud, title: '' })
  assert.ok(pictureOf(slate).notes.some((note) => note.image))
  for (const src of ['https://evil.example/x.png', '//evil.example/x.png', 'javascript:alert(1)', '/sbimages/icons/../../x.svg', 'data:image/svg+xml,<svg/>']) {
    assert.ok(!pictureOf({ nodes: [{ options: { ...slate.nodes[0].options, image: src } }] }).notes[0].image, src)
  }
})

test('an icon keeps its proportions on its note, whole or covering it, as the engine lays a picture', () => {
  // a square icon on a square note fills it; nothing is cut or stretched
  for (const cover of [true, false]) assert.deepEqual(pictureBox({ width: 40, height: 40, cover }, { width: 40, height: 40 }), { box: [64, 64], x: 0, y: 0, width: 64, height: 64 })
  // on a wide note: whole and centered, or covering it with the top and bottom outside
  assert.deepEqual(pictureBox({ width: 10, height: 10, cover: false }, { width: 200, height: 100 }), { box: [64, 32], x: 16, y: 0, width: 32, height: 32 })
  assert.deepEqual(pictureBox({ width: 10, height: 10, cover: true }, { width: 200, height: 100 }), { box: [64, 32], x: 0, y: -16, width: 64, height: 64 })
  // the pattern's box is stretched onto the outline, which the outline's own stretch undoes
  assert.match(read('imports/api/client/draw-page/paint.mjs'), /patternUnits: 'objectBoundingBox', viewBox: `0 0 \$\{box\[0\]\} \$\{box\[1\]\}`, preserveAspectRatio: 'none'/)
})

test('a shape\'s shadow is on a group inside its svg, as the engine wears it: on the svg itself Firefox cut every shape off, around it the shadow has another size', () => {
  const paint = read('imports/api/client/draw-page/paint.mjs')
  assert.match(paint, /filter \? el\(doc, 'g', \{ filter \}, shape\) : shape/)
  assert.ok(!/el\(doc, 'svg', \{[^}]*filter[,:]/.test(paint))
  const engine = readFileSync(new URL('../web/app/node_modules/slateboxjs/dist/slateboxjs.mjs', import.meta.url), 'utf8')
  assert.ok(engine.includes('data-sb-filtered'), 'the installed engine wears it inside too')
})

test('a step may be called what every object already has', () => {
  const slate = slateOfDraw({ mermaid: DIAGRAMS.names, title: '' })
  const heights = Object.fromEntries(slate.nodes.map(({ options }) => [options.id, options.height]))
  for (const { id, height } of pictureOf(slate).notes) assert.equal(height, heights[id], id)
})

test('a note the page finds too small for its words is laid out again with its lines', async () => {
  const hash = fragmentOf(DIAGRAMS.steps)
  const [first, second] = await layout([{ turn: 1, hash }, { turn: 1, grown: { c: 400 } }])
  assert.ok(first.picture.notes.find((note) => note.id === 'c').height < 400)
  assert.equal(second.picture.notes.find((note) => note.id === 'c').height, 400)
  assert.notEqual(second.picture.lines.find((line) => line.from === 'c').d, first.picture.lines.find((line) => line.from === 'c').d)
})

test('the picture is framed as the engine frames the slate, and zooms at the pointer', () => {
  for (const mermaid of Object.values(DIAGRAMS)) {
    const slate = slateOfDraw({ mermaid, title: '' })
    const { notes } = pictureOf(slate)
    for (const [w, h] of [[1280, 736], [390, 620]]) {
      const view = frame(notes, w, h)
      const want = fitViewOf(slate.nodes, { w, h })
      for (const [a, b] of [[view.x, want.x], [view.y, want.y], [w / view.scale, want.width], [h / view.scale, want.height]]) assert.ok(Math.abs(a - b) < 0.01, `${a} ${b}`)
    }
  }
  const near = zoomAt({ x: 10, y: 20, scale: 0.5 }, 2, 100, 50)
  assert.deepEqual(near, { x: 110, y: 70, scale: 1 })
  assert.equal(zoomAt({ x: 0, y: 0, scale: 9 }, 5, 0, 0).scale, 10)
  assert.equal(zoomAt({ x: 0, y: 0, scale: 0.2 }, 0.01, 0, 0).scale, 0.1)
})

test('the hand-off: the app takes the link from the first page, or draws it itself', () => {
  const page = { remove() { page.gone = true } }
  const win = { document: { getElementById: (id) => (id === DRAW_PAGE_ID && !page.gone ? page : null) }, sbDraw: { draw: { mermaid: 'x', title: '' }, counted: true } }
  assert.equal(firstPage(win), win.sbDraw)
  assert.equal(visitCounted(win), true)
  win.sbDraw.draw = null
  assert.equal(firstPage(win), null, 'a link it could not read is read again by the app')
  win.sbDraw.draw = {}
  dropFirstPage(win.document)
  assert.equal(firstPage(win), null)
  assert.equal(firstPage({}), null)
  assert.equal(visitCounted({}), false)
})

// The counter's socket, and what it sent.
function counting({ settings = { payments: { cloud: true } }, navigator = { userAgent: 'Mozilla/5.0 (iPhone) Mobile', webdriver: false }, token = null, opened = true, search = '?ref=skill' } = {}) {
  const kept = new Map(token ? [['Meteor.loginToken', token]] : [])
  const storage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value), removeItem: (key) => kept.delete(key) }
  const sockets = []
  class WebSocket { constructor(url) { this.url = `${url}`; this.sent = []; sockets.push(this) } send(data) { this.sent.push(JSON.parse(data)) } close() { this.closed = true } }
  const win = { __meteor_runtime_config__: { PUBLIC_SETTINGS: settings }, localStorage: storage, location: { href: `https://app.example/draw${search}#d=1.SECRET`, search, pathname: '/draw' }, document: { referrer: 'https://github.com/x' }, WebSocket, setTimeout: () => 1, clearTimeout() {} }
  const before = Object.fromEntries(['navigator', 'localStorage', 'window'].map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]))
  for (const [name, value] of Object.entries({ navigator, localStorage: storage, window: win })) Object.defineProperty(globalThis, name, { value, configurable: true, writable: true })
  try {
    const counted = countOpen(win, { opened })
    const [socket] = sockets
    if (socket) {
      socket.onopen()
      for (let k = 0; k < 6 && !socket.closed; k += 1) socket.onmessage({ data: JSON.stringify(k ? { msg: 'result' } : { msg: 'connected' }) })
    }
    return { counted, socket, kept }
  } finally {
    for (const [name, was] of Object.entries(before)) { if (was) Object.defineProperty(globalThis, name, was); else delete globalThis[name] }
  }
}

test('a link opened without the app is counted by the same two methods, with nothing of the diagram', () => {
  const { counted, socket, kept } = counting()
  assert.equal(counted, true)
  assert.equal(socket.url, 'wss://app.example/websocket')
  assert.deepEqual(socket.sent.map((m) => m.method ?? m.msg), ['connect', 'growth.visit', 'growth.drawLink'])
  assert.deepEqual(socket.sent[2].params, [{ step: 'open', source: 'skill', campaign: null, probe: false }])
  assert.equal(socket.sent[1].params[0].source, 'skill')
  assert.equal(socket.sent[1].params[0].first, true)
  assert.equal(socket.sent[1].params[0].touch.path, '/draw')
  assert.ok(socket.closed)
  assert.ok(!JSON.stringify([socket.sent, [...kept]]).includes('SECRET'))
  assert.ok(kept.has(GROWTH_STORAGE_KEY))
  // a link that did not open is a visit only; someone signed in is counted as themselves
  assert.deepEqual(counting({ opened: false }).socket.sent.map((m) => m.method ?? m.msg), ['connect', 'growth.visit'])
  assert.deepEqual(counting({ token: 'T' }).socket.sent.map((m) => m.method ?? m.msg), ['connect', 'login', 'growth.visit', 'growth.drawLink'])
  // and never: a self-hosted server, Do Not Track, Global Privacy Control, a crawler
  for (const how of [{ settings: { env: 'selfhost', payments: { cloud: true } } }, { settings: {} }, { navigator: { userAgent: 'x', doNotTrack: '1' } }, { navigator: { userAgent: 'x', globalPrivacyControl: true } }, { navigator: { userAgent: 'Googlebot/2.1' } }]) {
    const none = counting(how)
    assert.deepEqual([none.counted, none.socket, none.kept.size], [false, undefined, 0])
  }
  // the app's beacon then makes no second first report
  assert.match(read('imports/ui/components/GrowthBeacon.jsx'), /if \(visitCounted\(\)\) \{[\s\S]{0,160}reported = true/)
})

test('the app\'s script is asked for again, twice, before the page is loaded again for it', async () => {
  const { AGAIN_MS, askScript } = await import('../web/app/imports/api/client/draw-page/ask-script.mjs')
  const run = (answers, { online = true } = {}) => {
    const heard = []
    const waits = []
    const make = () => {
      const on = {}
      const tag = { attributes: [], on, ownerDocument: { createElement: make }, setAttribute: (name, value) => tag.attributes.push({ name, value }), addEventListener: (type, fn) => { (on[type] ??= []).push(fn) }, replaceWith: (next) => { tags.push(next) } }
      return tag
    }
    const tags = []
    const first = make()
    first.setAttribute('src', '/app.js'); first.setAttribute('integrity', 'sha512-x')
    tags.push(first)
    askScript(first, { arrived: () => heard.push('arrived'), lost: () => heard.push('lost') }, { online: () => online, wait: (fn, ms) => { waits.push(ms); fn() } })
    for (let at = 0; at < answers.length; at += 1) (tags[at].on[answers[at]] ?? []).forEach((fn) => fn())
    return { heard, waits, tags }
  }
  assert.deepEqual(run(['load']).heard, ['arrived'])
  const once = run(['error', 'load'])
  assert.deepEqual([once.heard, once.waits, once.tags.length], [['arrived'], [AGAIN_MS[0]], 2])
  assert.deepEqual(once.tags[1].attributes, once.tags[0].attributes, 'the same file, checked the same way')
  assert.equal(once.tags[1].async, false)
  assert.deepEqual(run(['error', 'error', 'load']).heard, ['arrived'])
  const gone = run(['error', 'error', 'error'])
  assert.deepEqual([gone.heard, gone.waits], [['lost'], [...AGAIN_MS]])
  assert.deepEqual(run(['error'], { online: false }).heard, ['lost'], 'no connection: said at once')
})

test('the two files stay small: the gain is the app not being here', () => {
  const [page, worker] = [DRAW_FILES.page, DRAW_FILES.layout].map(built)
  assert.ok(gzipSync(page, { level: 9 }).length < 18000, 'what runs on the page (15.4 KB gzip when written)')
  assert.ok(gzipSync(worker, { level: 9 }).length < 185000, 'what runs beside it (163 KB gzip when written)')
  for (const name of ['react', 'Meteor.startup', '@mui', 'emotion']) assert.ok(!page.includes(name), name)
  // the link is laid out in the worker, never on the page
  for (const own of ['flowchart', 'DecompressionStream']) { assert.ok(worker.includes(own)); assert.ok(!page.includes(own), own) }
  for (const network of ['fetch(', 'XMLHttpRequest', 'WebSocket', 'sendBeacon', 'importScripts', 'indexedDB', 'localStorage']) assert.ok(!worker.includes(network), `the worker holds the diagram: no ${network}`)
})

test('the ship measures /draw with a real diagram: its words are the largest paint, and the drawing comes in time', async () => {
  assert.ok(SERVER_PAGES.includes(DRAW_PAGE_ID))
  assert.ok(BOOT_PATHS.includes(DRAW_PATH))
  assert.equal((await readDrawLink(DRAW_PATH.slice(DRAW_PATH.indexOf('#')))).mermaid, SHOP)
  assert.equal(budgetFor(DRAW_PATH), DRAW_BUDGET)
  assert.equal(budgetFor('/draw'), DRAW_BUDGET)
  assert.ok(DRAW_BUDGET.tbtMs <= 200 && DRAW_BUDGET.cls <= 0.005)
  assert.equal(overBudget({ tbtMs: 201, cls: 0, lcpMs: 100 }, DRAW_BUDGET).length, 1)
  assert.deepEqual(overDrawn(DRAW_BUDGET.drawnMs, DRAW_BUDGET), [])
  assert.equal(overDrawn(DRAW_BUDGET.drawnMs + 1, DRAW_BUDGET).length, 1)
  assert.equal(overDrawn(null, DRAW_BUDGET).length, 1, 'a diagram that never showed')
  assert.deepEqual(overDrawn(null, { tbtMs: 300 }), [], 'other pages draw none')
})
