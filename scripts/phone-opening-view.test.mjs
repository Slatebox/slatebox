// A slate opened on a phone is shown as large as ever, whether it is looked at or edited: words there are only just large enough to
// read (2026-12-28). The fit that keeps clear of the zoom bar, Undo and the people here is the one somebody presses, and no other:
// not the one an opening slate gets, not the engine's own while it loads, not an import's.
// Run: node --import ./scripts/one-engine.mjs --test scripts/phone-opening-view.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) Object.defineProperty(globalThis, k, { value: k === 'window' ? win : typeof win[k] === 'function' && !/^[A-Z]/.test(k) ? win[k].bind(win) : win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = false

const { default: React } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: useFitClear } = await import('../web/app/imports/ui/common/useFitClear.js')
const { canvasReserve } = await import('../web/app/imports/api/client/canvas-reserve.mjs')
const { overlaps, toScreen } = await import('../web/app/imports/api/common/fit-clear.mjs')
const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const at = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top })

/** The notes of a tall slate, 700 x 1400: it lies under the zoom bar where it opens on a phone; and of a wide one, 1400 x 320. */
const TALL = [[0, 0], [0, 650], [0, 1300]].map(([x, y]) => ({ options: { x, y, width: 700, height: 100 } }))
const WIDE = [[0, 0], [600, 110], [1200, 220]].map(([x, y]) => ({ options: { x, y, width: 200, height: 100 } }))

async function opened(t, { width, height, notes }) {
  win.innerWidth = width; win.innerHeight = height + 138
  const size = { w: width, h: height }, foot = 64 + height
  const place = (el, box) => { el.getBoundingClientRect = () => box; el.getClientRects = () => [box]; return el }
  const canvas = document.body.appendChild(place(document.createElement('div'), at(0, 64, width, height)))
  const boxes = { 'slatebox-zoom-slider': at(width - 54, foot - 214, 42, 202), 'sb-undo-redo': at(12, foot - 110, 46, 98) }
  for (const [name, box] of Object.entries(boxes)) canvas.appendChild(place(Object.assign(document.createElement('div'), { className: name }), box))
  let view = { x: 0, y: 0, width, height }
  const xs = notes.flatMap(({ options: o }) => [o.x, o.x + o.width]), ys = notes.flatMap(({ options: o }) => [o.y, o.y + o.height])
  const content = { x: Math.min(...xs), y: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) }
  const v2 = {
    nodes: { allNodes: notes }, canvas: { viewbox: (...to) => { if (to.length) view = { x: to[0], y: to[1], width: to[2], height: to[3] }; return view } },
    // the engine's own fit: 50 round the notes, never past 100%, in the middle
    fitToContent() {
      const zoom = Math.min(size.w / (content.width + 100), size.h / (content.height + 100), 1)
      v2.canvas.viewbox(content.x + content.width / 2 - size.w / zoom / 2, content.y + content.height / 2 - size.h / zoom / 2, size.w / zoom, size.h / zoom)
    },
  }
  v2.fitToContent()
  const painted = view
  const fit = canvas.querySelector('.slatebox-zoom-slider').appendChild(document.createElement('button'))
  fit.onclick = () => v2.fitToContent()
  const root = createRoot(document.body.appendChild(document.createElement('div')))
  function Page() { useFitClear(v2, canvas); return null }
  root.render(React.createElement(Page)); await wait(40)
  t.after(async () => { root.unmount(); await wait(20); document.body.replaceChildren() })
  const under = () => { const on = toScreen(content, view, size); return Object.values(boxes).some((box) => overlaps(on, { x: box.left, y: box.top - 64, width: box.width, height: box.height })) }
  return { v2, canvas, painted, now: () => view, zoom: () => size.w / view.width, press: () => fit.dispatchEvent(new win.MouseEvent('click', { bubbles: true })), under }
}

for (const [width, height, large] of [[390, 706, 706 / 1500], [360, 602, 602 / 1500]]) test(`a tall slate opens on a phone at ${width} as large as before, and is not refitted for the canvas's tools`, async (t) => {
  const page = await opened(t, { width, height, notes: TALL })
  assert.ok(Math.abs(page.zoom() - large) < 1e-9, 'as the server painted it')
  assert.equal(page.under(), true, 'its last rows are partly under the tools: a drag shows them')
  // edited on a phone it is fitted once as it opens (Canvas.jsx phoneFitted)
  page.v2.fitToContent(); await wait(40)
  assert.deepEqual(page.now(), page.painted)
  assert.ok(Math.abs(page.zoom() - large) < 1e-9, `${page.zoom()} instead of ${large}`)
})

test('a press on Fit to screen keeps the notes clear of the tools, and what fits the view after that is as before', async (t) => {
  for (const [width, height] of [[390, 706], [360, 602], [320, 502]]) {
    const page = await opened(t, { width, height, notes: WIDE })
    assert.equal(page.under(), false, 'a wide slate is clear of them')
    const before = page.now(); page.press(); await wait(20)
    assert.deepEqual(page.now(), before, 'nothing in the way: nothing moves')
    document.body.replaceChildren()
    const tall = await opened(t, { width, height, notes: TALL })
    assert.equal(tall.under(), true)
    tall.press(); await wait(20)
    assert.equal(tall.under(), false, `${width}: clear of the zoom bar and Undo`)
    tall.v2.fitToContent(); await wait(20)
    assert.deepEqual(tall.now(), tall.painted, 'a fit nobody pressed')
    document.body.replaceChildren()
  }
})

test('the bar that asks about an agent\'s changes moves nothing, not when the corner dock is measured again either; Fit to screen keeps clear of it', async (t) => {
  const page = await opened(t, { width: 320, height: 448, notes: WIDE }), docked = (box) => { const el = document.body.appendChild(document.createElement('div')); el.getBoundingClientRect = () => box; el.getClientRects = () => [box]; return el }
  const asks = at(12, 64 + 150, 246, 102), before = page.now(), clear = () => !overlaps(toScreen({ x: 0, y: 0, width: 1400, height: 320 }, page.now(), { w: 320, h: 448 }), { x: asks.left, y: asks.top - 64, width: asks.width, height: asks.height })
  t.after(canvasReserve.add(docked(asks), { quiet: true }))
  canvasReserve.changed(); await wait(40)
  assert.deepEqual(page.now(), before, 'nobody pressed anything')
  assert.equal(clear(), false)
  page.press(); await wait(20)
  assert.equal(clear(), true, 'pressed: clear of it')
  const fitted = page.now(); canvasReserve.changed(); await wait(40)
  assert.deepEqual(page.now(), fitted)
  page.v2.fitToContent(); await wait(20)
  // what stays docked does move an untouched view, as before
  const chips = at(12, 64 + 150, 246, 102), off = canvasReserve.add(docked(chips)); t.after(off); await wait(40)
  assert.equal(clear(), true)
})

test('what docks at the edge fits an untouched view, but not while somebody types, holds a note, a line or a finger down, has a menu open or is asked by the Keep bar: once, afterwards', async (t) => {
  const up = (box) => { const el = document.body.appendChild(document.createElement('div')); el.getBoundingClientRect = () => box; el.getClientRects = () => [box]; return el }
  const chips = at(12, 64 + 150, 246, 102), send = (type, more = {}) => win.dispatchEvent(new win.Event(type, more))
  const menu = () => document.body.appendChild(Object.assign(document.createElement('div'), { className: 'MuiPopover-root' }))
  const field = (page) => { const el = page.canvas.appendChild(document.createElement('textarea')); el.focus(); return () => el.remove() }
  const doing = {
    'a note in hand': (page) => { page.v2.getSelectedNodes = () => [{}]; return () => { page.v2.getSelectedNodes = () => [] } },
    'a line in hand': (page) => { page.v2.getSelectedLine = () => ({}); return () => { page.v2.getSelectedLine = () => null } },
    'a finger down': () => { send('pointerdown'); return () => send('pointerup') },
    'a menu open': () => { const el = menu(); return () => el.remove() },
    'a note being written': field,
    'the bar asks about an agent\'s changes': (page) => { page.canvas.setAttribute('data-keep-bar', 'on'); return () => page.canvas.removeAttribute('data-keep-bar') },
  }
  for (const [what, start] of Object.entries(doing)) for (const moved of [false, true]) {
    const page = await opened(t, { width: 320, height: 448, notes: WIDE }), before = page.now(), stop = start(page), off = canvasReserve.add(up(chips))
    await wait(60)
    canvasReserve.changed(); await wait(60) // (more of them come meanwhile)
    assert.deepEqual(page.now(), before, `${what}: it waits`)
    if (moved) page.v2.canvas.viewbox(before.x + 90, before.y, before.width, before.height)
    const own = page.now(), sets = []
    const set = page.v2.canvas.viewbox; page.v2.canvas.viewbox = (...to) => { if (to.length) sets.push(to); return set(...to) }
    stop(); await wait(500)
    assert.equal(sets.length, moved ? 0 : 1, `${what}: ${moved ? 'a view they moved stays' : 'once, afterwards'}`)
    if (moved) assert.deepEqual(page.now(), own)
    canvasReserve.changed(); await wait(60)
    assert.equal(sets.length, moved ? 0 : 1, `${what}: and no more`)
    off(); await wait(20); document.body.replaceChildren()
  }
})

test('typing: the view waits until the keys are quiet', async (t) => {
  const page = await opened(t, { width: 320, height: 448, notes: WIDE }), before = page.now(), box = at(12, 64 + 150, 246, 102)
  const el = document.body.appendChild(document.createElement('div')); el.getBoundingClientRect = () => box; el.getClientRects = () => [box]
  win.dispatchEvent(new win.Event('keydown'))
  t.after(canvasReserve.add(el)); await wait(400)
  assert.deepEqual(page.now(), before)
  await wait(2700)
  assert.notDeepEqual(page.now(), before)
})

test('the opening fit of a phone that edits is the engine\'s, or the page the slate opens on', () => {
  const canvas = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.match(canvas, /\(slate\.current\.phoneFrame \?\? \(\(\) => slate\.current\.v2\.fitToContent\?\.\(\)\)\)\(\)/)
})
