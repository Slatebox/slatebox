// The canvas page's boot on the main thread (canvas boot TBT, 2026-12-17). r33 PROD measured canvas TBT 273-316 ms
// (Lighthouse mobile), 30-40 ms above r32. A trace of a production build (4x CPU, a phone's window, PROD's 54-note
// public slate) put the largest task the app owns right after the slate drew: the render that turned the canvas's whole
// chrome on at once (bars, corner dock, cards, Undo/Redo), 0.13 s in one task. useBoardLoaded.mjs makes that render a
// deferred one, which React runs in slices. These tests hold it, in jsdom with the app's own React:
//   1. the chrome's render gives the thread back while it runs (a timer gets a turn between its parts), where the same
//      render as a plain value is one task;
//   2. it still ends with every part of the chrome drawn;
//   3. another slate's address turns the chrome off at once, in the same commit;
//   4. the canvas page takes its loaded state from useBoardLoaded.
// Run: node --test scripts/canvas-boot-tbt.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const React = appRequire('react')

const PARTS = 40
const PART_MS = 3
// the most part-render time one slice may hold: React yields every 5 ms, so a part or two, with room for a busy machine
const SLICE_MS = 24

// One part of the chrome: a few ms of a phone's main thread each (a bar, a card, a dock item).
function Part({ index, log }) {
  const start = performance.now()
  while (performance.now() - start < PART_MS) { /* the part's own render */ }
  log.push({ at: performance.now(), part: index })
  return React.createElement('i', { 'data-part': index })
}

async function withPage(run) {
  const { JSDOM } = appRequire('jsdom')
  const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/' })
  const own = ['window', 'document', 'navigator', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']
  const keys = [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]
  const before = Object.fromEntries(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]))
  for (const k of keys) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
  try {
    await run(dom)
    // React's last scheduled turns run while the page still exists
    await new Promise((resolve) => setTimeout(resolve, 50))
  } finally {
    for (const k of keys) before[k] ? Object.defineProperty(globalThis, k, before[k]) : delete globalThis[k]
    dom.window.close()
  }
}

/** A canvas page in miniature: the board arrives from outside React (the engine's callback), the chrome follows it. */
async function mountPage(useLoaded, dom) {
  const { createRoot } = appRequire('react-dom/client')
  const { flushSync } = appRequire('react-dom')
  const log = []
  const commits = []
  let setBoard = null
  let setId = null
  function Page() {
    const [board, takeBoard] = React.useState(null)
    const [id, takeId] = React.useState('a')
    setBoard = takeBoard
    setId = takeId
    const loaded = useLoaded(board, id)
    React.useLayoutEffect(() => { commits.push({ loaded, parts: dom.window.document.querySelectorAll('[data-part]').length }) })
    return React.createElement('main', null, loaded ? Array.from({ length: PARTS }, (_, i) => React.createElement(Part, { key: i, index: i, log })) : null)
  }
  const root = createRoot(dom.window.document.getElementById('host'))
  flushSync(() => root.render(React.createElement(Page)))
  return { root, log, commits, flushSync, board: (b) => setBoard(b), id: (v) => setId(v) }
}

/**
 * Turns the board on from a timer (as the engine's load callback does) and keeps a timer ticking meanwhile. → longest:
 * the most part-render time React ran without letting a timer in (ms of parts between two turns of the timer).
 */
async function loadAndWatch(page) {
  const turns = []
  let ticking = true
  const tick = () => { turns.push(performance.now()); if (ticking) setTimeout(tick, 0) }
  await new Promise((resolve) => setTimeout(() => { page.board({ routeKey: 'a' }); setTimeout(tick, 0); resolve() }, 0))
  const until = performance.now() + 5000
  while (page.log.length < PARTS && performance.now() < until) await new Promise((resolve) => setTimeout(resolve, 5))
  await new Promise((resolve) => setTimeout(resolve, 20))
  ticking = false
  const runs = new Map()
  for (const { at } of page.log) {
    const between = turns.filter((turn) => turn < at).length
    runs.set(between, (runs.get(between) || 0) + PART_MS)
  }
  return { longest: Math.max(0, ...runs.values()) }
}

test('the chrome\'s render gives the thread back as it runs, and ends with every part drawn', async () => {
  const { default: useBoardLoaded } = await import('../web/app/imports/ui/pages/useBoardLoaded.mjs')
  await withPage(async (dom) => {
    const page = await mountPage(useBoardLoaded, dom)
    const { longest } = await loadAndWatch(page)
    assert.ok(page.log.length >= PARTS, 'every part rendered')
    assert.equal(dom.window.document.querySelectorAll('[data-part]').length, PARTS, 'every part drawn')
    assert.ok(longest <= SLICE_MS, `the longest stretch without a timer's turn is ${longest} ms of ${PARTS * PART_MS} (at most ${SLICE_MS})`)
    // the first commit after the board came is the page as it was; the chrome comes in a commit of its own
    const after = page.commits.slice(1)
    assert.equal(after[0]?.loaded, false, 'the board arrived: the page commits without its chrome first')
    assert.equal(after.at(-1)?.loaded, true, 'then the chrome commits')
    page.root.unmount()
  })
})

test('the same render as a plain value is one task (the measure above tells the two apart)', async () => {
  await withPage(async (dom) => {
    const page = await mountPage((board, id) => board?.routeKey === id, dom)
    const { longest } = await loadAndWatch(page)
    assert.ok(longest > 2 * SLICE_MS, `the longest stretch without a timer's turn is ${longest} ms`)
    page.root.unmount()
  })
})

test('another slate\'s address turns the chrome off in the same commit', async () => {
  const { default: useBoardLoaded } = await import('../web/app/imports/ui/pages/useBoardLoaded.mjs')
  await withPage(async (dom) => {
    const page = await mountPage(useBoardLoaded, dom)
    await loadAndWatch(page)
    assert.equal(dom.window.document.querySelectorAll('[data-part]').length, PARTS)
    page.flushSync(() => page.id('b'))
    assert.equal(page.commits.at(-1).loaded, false)
    assert.equal(dom.window.document.querySelectorAll('[data-part]').length, 0, 'none of the last slate\'s chrome stays')
    page.root.unmount()
  })
})

test('the canvas page takes its loaded state from useBoardLoaded, and drops its loading mark once the slate is drawn', () => {
  const source = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(source, /^import useBoardLoaded from '\.\/useBoardLoaded\.mjs'$/m)
  assert.match(source, /^\s*const boardLoaded = useBoardLoaded\(nativeBoard, id\)$/m)
  assert.doesNotMatch(source, /const boardLoaded = nativeBoard\?\.routeKey === id/)
  // the loading mark over the canvas goes as soon as the slate is drawn, never held up by the chrome's deferred render
  assert.match(source, /^\s*const boardDrawn = nativeBoard\?\.routeKey === id$/m)
  assert.match(source, /\{!boardDrawn && !asEmbed && <SlateLoading fill=\{false\} \/>\}/)
  assert.doesNotMatch(source, /!boardLoaded && !asEmbed && <SlateLoading/)
})
