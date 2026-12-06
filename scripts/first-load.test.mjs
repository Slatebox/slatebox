// The first load of /new and a slate (2026-12-06, Show HN): the page paints a splash before any script, no
// third-party stylesheet holds it blank, the slate's chunks are fetched together at start, and the enterprise
// chunk waits until the slate has drawn.
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { LAUNCH_WELCOMES, launchWelcome } from '../web/app/imports/api/common/first-slate-route.mjs'
import { SLATE_CHUNKS, afterFirstSlate, opensSlate, prefetchSlateChunks } from '../web/app/imports/api/client/first-load.mjs'

const app = new URL('../web/app/', import.meta.url)
const read = (path) => readFileSync(new URL(path, app), 'utf8')
const html = read('client/main.html')

// ---------- The splash in the page ----------

const splashScript = () => /<script>([\s\S]*?)<\/script>/.exec(html.slice(html.indexOf('<body>')))[1]
function bootLine({ path = '/new', search = '', referrer = '', welcomed = false, dark = false } = {}) {
  const els = { 'sb-boot': { className: '' }, 'sb-boot-line': { textContent: 'Opening Slatebox…' } }
  const context = {
    document: { getElementById: (id) => els[id] || null, referrer },
    location: { pathname: path, search },
    URLSearchParams, URL,
    localStorage: { getItem: (key) => (key === 'mui-mode' && dark ? 'dark' : null) },
    sessionStorage: { getItem: (key) => (key === 'slatebox.welcomed' && welcomed ? '1' : null) },
  }
  vm.runInNewContext(splashScript(), context)
  return { line: els['sb-boot-line'].textContent, dark: els['sb-boot'].className === 'sb-dark' }
}

test('the page paints the Slatebox mark and a line before any script, and hides it once the app draws', () => {
  const body = html.slice(html.indexOf('<body>'))
  assert.ok(body.indexOf('id="react-target"') < body.indexOf('id="sb-boot"'), 'the splash follows #react-target, so the CSS sibling rule can hide it')
  assert.match(html, /#react-target:not\(:empty\) ~ #sb-boot \{ display: none; \}/)
  assert.match(body, /id="sb-boot" role="status" aria-live="polite"/)
  assert.equal((body.match(/<rect /g) || []).length, 5, 'the tile mark')
  assert.match(html, /prefers-reduced-motion: reduce/)
  assert.doesNotMatch(splashScript(), /</, 'the page compiler reads the script as text: no angle brackets in it')
  const main = read('client/main.jsx')
  assert.match(main, /getElementById\('sb-boot'\)\?\.remove\(\)/)
})

test('the splash greets a launch-day arrival by the same name as the app, and only where the app would', () => {
  const cases = [
    { search: '?ref=hn' }, { search: '?ref=Show-HN' }, { search: '?ref=producthunt' }, { search: '?ref=news.ycombinator.com' },
    { referrer: 'https://news.ycombinator.com/item?id=1' }, { referrer: 'https://www.producthunt.com/posts/slatebox' },
    { search: '?ref=hn&say=a%20plan' }, { search: '?ref=hn', welcomed: true }, { search: '?ref=twitter' }, { search: '' },
  ]
  for (const c of cases) {
    const expected = launchWelcome({ search: c.search, referrer: c.referrer, welcomed: c.welcomed })
    const { line } = bootLine({ ...c })
    if (expected) assert.equal(line, `Welcome, ${expected.name}. Opening your slate, no sign-up…`, JSON.stringify(c))
    else assert.equal(line, 'Opening your slate…', JSON.stringify(c))
    if (expected) assert.ok(expected.loading.startsWith(`Welcome, ${expected.name}. `), 'the app greets with the same words first')
  }
  for (const [key, welcome] of Object.entries(LAUNCH_WELCOMES)) {
    for (const ref of welcome.refs) assert.match(bootLine({ search: `?ref=${ref}` }).line, new RegExp(`Welcome, ${welcome.name}\\.`), `${key} ${ref}`)
  }
  assert.equal(bootLine({ path: '/canvas/abc', search: '?ref=hn' }).line, 'Opening your slate…', 'a slate already made: no welcome')
  assert.equal(bootLine({ path: '/login' }).line, 'Opening Slatebox…')
  assert.equal(bootLine({ dark: true }).dark, true)
})

// ---------- Nothing third-party holds the page ----------

test('no page head links a third-party stylesheet; the upload area brings its own with the uploader', () => {
  const startup = read('server/startup.js')
  assert.doesNotMatch(startup, /unpkg\.com/)
  assert.doesNotMatch(html, /https?:\/\/[^"']+\.css/)
  assert.match(read('imports/ui/common/confirm/Confirm.jsx'), /import\('dropzone\/dist\/dropzone\.css'\)/)
})

// ---------- The slate's chunks, together ----------

test('pages that open a slate', () => {
  for (const path of ['/new', '/new/', '/start', '/canvas/new', '/canvas/abc123']) assert.ok(opensSlate(path), path)
  for (const path of ['/', '/login', '/library/x', '/present/x', '/newsletter', '/projects']) assert.ok(!opensSlate(path), path)
})

test('the prefetched chunks are the ones the slate asks for, and every app file named exists', () => {
  for (const id of SLATE_CHUNKS.filter((id) => id.startsWith('../'))) {
    const base = new URL(id.replace(/^\.\.\//, ''), app)
    assert.ok(['', '.jsx', '.js', '.mjs'].some((ext) => existsSync(new URL(base.href + ext))), id)
  }
  const canvas = read('imports/ui/pages/Canvas.jsx')
  for (const chunk of ['NativeCanvasConversation', 'workshop/WorkshopConversation', 'UndoRedoControls']) assert.ok(canvas.includes(`import('../components/${chunk}')`), chunk)
  assert.match(read('client/main.jsx'), /import '\.\/canvas-prefetch'/)
  // each id is also a literal import() in that file, so the bundler gives the prefetch the chunk's whole tree
  const prefetcher = read('client/canvas-prefetch.js')
  for (const id of SLATE_CHUNKS) assert.ok(prefetcher.includes(`'${id}': () => import('${id}')`), id)
  assert.match(prefetcher, /prefetchSlateChunks\(module, SLATE_CHUNKS\)/)
})

test('prefetch asks for every chunk in one tick and never throws', async () => {
  const asked = []
  let ticks = 0
  const mod = { prefetch: (id) => { asked.push([id, ticks]); if (id === 'yjs') throw new Error('not here'); return id === 'y-websocket' ? Promise.reject(new Error('offline')) : Promise.resolve(id) } }
  const pending = prefetchSlateChunks(mod)
  ticks++
  assert.deepEqual(asked.map(([id]) => id), [...SLATE_CHUNKS])
  assert.ok(asked.every(([, tick]) => tick === 0), 'all asked before the first await: Meteor makes one request of them')
  assert.equal(await pending, SLATE_CHUNKS.length - 2)
  assert.equal(await prefetchSlateChunks({}), 0, 'no module.prefetch: nothing asked')
})

// ---------- The enterprise chunk waits for the slate ----------

function fakeWindow(pathname) {
  const timers = new Map()
  let id = 0
  let now = 0
  const listeners = new Map()
  const realNow = Date.now
  const win = {
    location: { pathname },
    drawn: false,
    svgOnly: false,
    picker: false,
    document: {
      querySelector: (sel) => {
        if (sel === '[data-start-talk]') return win.picker ? {} : null
        return sel === '#slateCanvas svg' && (win.drawn || win.svgOnly) ? { querySelectorAll: () => ({ length: win.drawn ? 200 : 3 }) } : null
      },
    },
    setTimeout: (fn, ms) => { timers.set(++id, { fn, at: now + ms }); return id },
    clearTimeout: (t) => timers.delete(t),
    requestIdleCallback: (fn) => win.setTimeout(fn, 1),
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
    press: (type) => listeners.get(type)?.(),
    listening: () => listeners.size,
    advance(ms) {
      const until = now + ms
      for (;;) {
        const next = [...timers.entries()].sort((a, b) => a[1].at - b[1].at)[0]
        if (!next || next[1].at > until) break
        timers.delete(next[0])
        now = next[1].at
        next[1].fn()
      }
      now = until
    },
  }
  Date.now = () => now
  win.restore = () => { Date.now = realNow }
  return win
}

test('a page that opens no slate loads the enterprise chunk at once', () => {
  const win = fakeWindow('/projects/p1')
  let runs = 0
  afterFirstSlate(win, () => runs++)
  win.restore()
  assert.equal(runs, 1)
  assert.equal(win.listening(), 0)
})

test('on /new it waits for the slate to draw, then the next idle moment, and runs once', () => {
  const win = fakeWindow('/new')
  let runs = 0
  afterFirstSlate(win, () => runs++)
  win.advance(5000)
  assert.equal(runs, 0, 'no slate yet')
  win.drawn = true
  win.advance(300)
  win.advance(5000)
  win.press('keydown')
  win.restore()
  assert.equal(runs, 1)
  assert.equal(win.listening(), 0)
})

test('an empty slate SVG is not a drawn slate; one that stands without notes counts after it settles', () => {
  const win = fakeWindow('/new')
  let runs = 0
  afterFirstSlate(win, () => runs++)
  win.svgOnly = true
  win.advance(2000)
  assert.equal(runs, 0, 'the SVG is there, the board is not yet')
  win.advance(4500)
  win.restore()
  assert.equal(runs, 1, 'a slate with few notes: after it has stood 6 s')
})

test('the start page job picker on /new is not kept waiting: its enterprise card arrives with the page, not 15 s later', () => {
  const win = fakeWindow('/new')
  let runs = 0
  afterFirstSlate(win, () => runs++)
  win.advance(1000)
  assert.equal(runs, 0, 'nothing drawn yet')
  win.picker = true
  win.advance(300)
  win.restore()
  assert.equal(runs, 1)
  assert.equal(win.listening(), 0)
})

test('a key or a click before the slate draws loads it at once; without a slate it loads after the wait', () => {
  const pressed = fakeWindow('/canvas/abc')
  let runs = 0
  afterFirstSlate(pressed, () => runs++)
  pressed.advance(1000)
  pressed.press('pointerdown')
  pressed.advance(20000)
  pressed.restore()
  assert.equal(runs, 1)
  const slow = fakeWindow('/new')
  let late = 0
  afterFirstSlate(slow, () => late++, { wait: 15000 })
  slow.advance(14000)
  assert.equal(late, 0)
  slow.advance(2000)
  slow.restore()
  assert.equal(late, 1)
})

test('client/enterprise.js defers only where enterprise code is unlocked', () => {
  const loader = read('client/enterprise.js')
  assert.match(loader, /if \(!enterpriseState\(Meteor\.settings\)\.unlocked\) load\(\)\s+else afterFirstSlate\(window, load\)/)
})

// ---------- The infographic listener loads on the first change to an infographic slate ----------

test('the lazy infographic listener: nothing loads for a slate without a record; changes made while it loads are followed in order', async () => {
  const { lazyInfographicSections, RECORD_KEY } = await import('../web/app/imports/ui/components/infographics/useInfographicSections.js')
  const { SLATE_KEY } = await import('../web/app/imports/api/common/infographics/contract.mjs')
  assert.equal(RECORD_KEY, SLATE_KEY)
  let slate = { options: {} }
  let loads = 0
  const followed = []
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const load = () => { loads++; return gate.then(() => ({ createInfographicSections: () => ({ onPackage: async (pkg) => { await null; followed.push(pkg.n) } }) })) }
  const listener = lazyInfographicSections({ getSlate: () => slate, load })
  await listener.onPackage({ type: 'onNodeTextChanged', n: 0 })
  assert.equal(loads, 0, 'no record: nothing loads')
  slate = { options: { [SLATE_KEY]: { v: 1 } } }
  const first = listener.onPackage({ type: 'onNodeTextChanged', n: 1 })
  listener.onPackage({ type: 'onNodesMove', n: 2 })
  release()
  await first
  listener.onPackage({ type: 'onNodeTextChanged', n: 3 })
  await new Promise((r) => setTimeout(r, 5))
  assert.equal(loads, 1)
  assert.deepEqual(followed, [1, 2, 3])
})

test('the lazy infographic listener hands its own recompile echoes to the real listener (which drops them), never queues them as edits', async () => {
  const { lazyInfographicSections } = await import('../web/app/imports/ui/components/infographics/useInfographicSections.js')
  const { SLATE_KEY } = await import('../web/app/imports/api/common/infographics/contract.mjs')
  const slate = { options: { [SLATE_KEY]: { v: 1 } } }
  const calls = []
  let outer
  const real = { onPackage: async (pkg) => {
    calls.push(pkg.n)
    // applying the recompile for edit 1 echoes its notes back through the canvas
    if (pkg.n === 1) outer.onPackage({ type: 'onNodeTextChanged', n: 'echo' })
    await null
  } }
  outer = lazyInfographicSections({ getSlate: () => slate, load: async () => ({ createInfographicSections: () => real }) })
  const first = outer.onPackage({ type: 'onNodeTextChanged', n: 1 })
  outer.onPackage({ type: 'onNodesMove', n: 2 })
  await first
  await new Promise((r) => setTimeout(r, 5))
  assert.deepEqual(calls, [1, 'echo', 2], 'the echo reaches the listener while it is applying edit 1')
})
