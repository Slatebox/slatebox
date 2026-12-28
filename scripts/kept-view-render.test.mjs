// Where the canvas looks while a preview from Ask Slatebox is on show, and once it is kept: the page's own hook
// (useConversationPreview.js) and kept-view.mjs, over a canvas that keeps its center and zoom when its size changes, as
// the engine does. At 390, 820 and 1440, chat open and closed, on empty and full slates. Keep used
// to give back the view from before the preview, which left the kept drawing mostly off the screen.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

// A board draft's renderer: the frame it draws in, and nothing else.
registerHooks({ resolve(specifier, context, next) {
  if (specifier !== './workshop/boardRender' && specifier !== './boardRender') return next(specifier, context)
  return { url: 'data:text/javascript,' + encodeURIComponent('export const KIT_KINDS = []; export const drawBoard = async (_engine, _workshop, { origin }) => ({ frame: { x: origin.x, y: origin.y, width: 700, height: 420 }, whenDrawn: async () => {}, destroy() {}, setLayout: (layout) => { globalThis.draftLayouts?.push(layout) } })'), shortCircuit: true }
} })
const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost/canvas/x', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
let windowWidth = 1440
win.matchMedia = () => ({ matches: windowWidth < 1000 })
const watchers = new Set()
globalThis.ResizeObserver = class { constructor(fn) { this.fn = fn } observe() { watchers.add(this.fn); queueMicrotask(() => { if (watchers.has(this.fn)) this.fn() }) } disconnect() { watchers.delete(this.fn) } }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { createLaneWorkshop, studioBoard, workshopLanePlaces } = await import('slateboxjs/workshops/model')
await import('slateboxjs/workshops/behaviour')
const { catalogPreset } = await import('slateboxjs/catalog')
const { columnLayout } = await import('../web/app/imports/api/common/workshop-look.mjs')
const { default: usePreview } = await import('../web/app/imports/ui/components/useConversationPreview.js')
const { rememberView, stayAtPreview, takeRememberedView, viewHeld } = await import('../web/app/imports/api/client/kept-view.mjs')

const rectOf = (left, top, width, height) => ({ left, top, width, height, right: left + width, bottom: top + height })
/** A canvas `w` by `h` under the 65px header, its view `at`, holding `notes`. */
function canvas(w, h, notes = [], at = { x: 10000, y: 10000, zoom: 1 }) {
  const nodes = new Map(notes.map((n) => [n.id, { id: n.id, options: n }]))
  let size = { w, h }
  let box = { x: at.x, y: at.y, width: w / at.zoom, height: h / at.zoom }
  return {
    element: { getBoundingClientRect: () => rectOf(0, 65, size.w, size.h), clientWidth: w },
    canvas: { viewbox: (...to) => (to.length ? ([box.x, box.y, box.width, box.height] = to) : { ...box }) },
    nodes: { get allNodes() { return [...nodes.values()] }, one: (id) => nodes.get(id), remove: (id) => nodes.delete(id),
      add: (options) => { const node = { id: options.id, options, ready: Promise.resolve() }; nodes.set(options.id, node); return node } },
    freeNodes: () => [...nodes.values()].filter((n) => !n.id.startsWith('preview-')),
    setDragPolicy: () => () => {}, withPolicyAuthority: (fn) => fn(), notifyNodeChanged() {},
    // the engine's own answer to a new size: the same center, the same zoom, then whoever watches the element
    resize(nw, nh) {
      const zoom = size.w / box.width, cx = box.x + box.width / 2, cy = box.y + box.height / 2
      size = { w: nw, h: nh }
      box = { x: cx - nw / zoom / 2, y: cy - nh / zoom / 2, width: nw / zoom, height: nh / zoom }
      for (const fn of [...watchers]) fn()
    },
    get zoom() { return size.w / box.width },
    size: () => size,
    /** A world box on the canvas, in pixels: its gaps to the left, top, right and bottom edges. */
    gaps(b) { const z = size.w / box.width, x = (b.x - box.x) * z, y = (b.y - box.y) * z; return [x, y, size.w - x - b.width * z, size.h - y - b.height * z].map((v) => Math.round(v * 100) / 100) },
  }
}
/** The bars that float over a canvas of this size, as the page lays them (Undo, the zoom control, the + button). */
function bars(w, h) {
  document.body.innerHTML = ''
  const put = (className, ...at) => { const el = document.createElement('div'); el.className = className; el.getBoundingClientRect = () => rectOf(...at); document.body.appendChild(el) }
  if (w < 600) { put('sb-undo-redo', 12, 65 + h - 110, 46, 98); put('slatebox-zoom-slider', w - 54, 65 + h - 167, 42, 155) } else {
    put('sb-undo-redo', 16, 65 + h - 59, 246, 38); put('slatebox-zoom-slider', w - 303, 65 + h - 55, 227, 34)
    const dock = document.createElement('div'); dock.className = 'sb-add-dock'; document.body.appendChild(dock)
    const fab = document.createElement('div'); fab.className = 'MuiSpeedDial-fab'; fab.getBoundingClientRect = () => rectOf(w - 64, 65 + h - 64, 56, 56); dock.appendChild(fab)
  }
}
const settle = () => act(async () => { await new Promise((resolve) => { setTimeout(resolve, 5) }) })
async function page(t, engine) {
  const Page = ({ preview }) => { usePreview(engine, preview); return null }
  const root = createRoot(document.createElement('div'))
  t.after(async () => { await act(async () => root.unmount()); watchers.clear() })
  const show = async (preview) => { await act(async () => root.render(React.createElement(Page, { preview }))); await settle() }
  return { show, keep: async () => { stayAtPreview(engine); await show(null) }, discard: () => show(null) }
}

const note = (id, xPos, yPos, width, height) => ({ options: { id, text: id, xPos, yPos, width, height } })
const EXISTING = [{ id: 'a', x: 10040, y: 10060, width: 240, height: 140 }, { id: 'b', x: 10040, y: 10240, width: 240, height: 140 }]
const right = (notes) => (notes.length ? { x: 10340, y: 10060 } : { x: 10040, y: 10040 })
// what each kind of preview draws, and the box that is kept
const KINDS = {
  'a drawing': (notes) => { const at = right(notes); return { preview: { canvas: { nodes: [note('fox', at.x, at.y, 320, 320)] } }, box: { ...at, width: 320, height: 320 } } },
  'a flow': (notes) => { const at = right(notes); return { preview: { canvas: { nodes: [0, 1, 2].map((i) => note('n' + i, at.x, at.y + i * 110, 200, 70)) } }, box: { ...at, width: 200, height: 290 } } },
  'a board': (notes) => { const at = right(notes); return { preview: { canvas: { workshop: createLaneWorkshop('retro'), origin: at } }, box: { ...at, width: 700, height: 420 } } },
}
// the canvas at each window width: chat open (as the preview shows), after a Keep, and with the chat closed
const SIZES = { 390: { open: [390, 402], kept: [390, 402], closed: [390, 723] }, 820: { open: [820, 711], kept: [820, 611], closed: [820, 1059] }, 1440: { open: [1096, 835], kept: [1096, 835], closed: [1440, 835] } }
const whole = (gaps) => Math.min(...gaps) >= -0.5

for (const [width, sizes] of Object.entries(SIZES)) for (const chat of ['open', 'closed']) for (const [slate, notes] of [['an empty slate', []], ['a slate with notes', EXISTING]]) for (const [kind, made] of Object.entries(KINDS))
  test(`${width}px, chat ${chat}, ${slate}: ${kind} is kept where its preview was`, async (t) => {
    windowWidth = Number(width)
    const engine = canvas(...sizes[chat], notes)
    bars(...sizes[chat])
    const { preview, box } = made(notes)
    const { show, keep } = await page(t, engine)
    await show(preview)
    const shown = engine.gaps(box)
    // a phone's 390px cannot hold a 700px board at a size that can be read: its start is shown
    const fits = !(kind === 'a board' && width === '390')
    if (fits) assert.ok(whole(shown), `the preview is in view: ${shown}`)
    if (fits && !notes.length) {
      assert.ok(Math.abs(shown[0] - shown[2]) < 24, `centered across: ${shown}`)
      if (kind !== 'a board') assert.ok(Math.abs(shown[1] - shown[3]) < 24, `centered down: ${shown}`)
    }
    await keep()
    assert.deepEqual(engine.gaps(box), shown, 'to the pixel')
    if (chat === 'open') {
      engine.resize(...sizes.kept)
      assert.deepEqual(engine.gaps(box).slice(0, 2), shown.slice(0, 2), 'and once the sheet has taken its size')
      engine.resize(...sizes.closed)
      assert.deepEqual(engine.gaps(box).slice(0, 2), shown.slice(0, 2), 'and with the chat closed')
    }
  })

test('on a phone a board waiting for Keep is laid out as the board Keep adds: as wide, a map’s steps one under the other', async (t) => {
  t.after(() => { delete globalThis.draftLayouts })
  for (const id of ['team-board', 'decision-path']) {
    const workshop = studioBoard(catalogPreset(id))
    for (const [width, height] of [[390, 402], [1096, 835]]) {
      windowWidth = width
      globalThis.draftLayouts = []
      const engine = canvas(width, height)
      bars(width, height)
      const { show, discard } = await page(t, engine)
      await show({ canvas: { workshop, origin: { x: 10040, y: 10040 } } })
      const kept = workshopLanePlaces(workshop, { layout: columnLayout(width, workshop) }).width
      if (width < 600) {
        assert.equal(globalThis.draftLayouts.length, 1, id)
        assert.equal(workshopLanePlaces(workshop, { layout: globalThis.draftLayouts[0] }).width, kept, id)
        assert.ok(kept > 320 && kept < 360, `${id}: ${kept}`)
      } else assert.deepEqual(globalThis.draftLayouts, [], 'a laptop’s draft is drawn once')
      await discard()
    }
  }
})

test('on a phone the drawing is clear of Undo and the zoom control, not under them', async (t) => {
  windowWidth = 390
  const engine = canvas(390, 402)
  bars(390, 402)
  const { preview, box } = KINDS['a drawing']([])
  await (await page(t, engine)).show(preview)
  const [left, , rightGap] = engine.gaps(box)
  assert.ok(left >= 58 && rightGap >= 54, `${engine.gaps(box)}`)
  assert.ok(engine.zoom >= 0.6)
})

test('a sheet that grows over what was kept: the smallest move that shows all of it, and back when it goes', async (t) => {
  windowWidth = 390
  const engine = canvas(390, 402)
  bars(390, 402)
  const { preview, box } = KINDS['a drawing']([])
  const { show, keep } = await page(t, engine)
  await show(preview)
  await keep()
  const kept = engine.gaps(box)
  engine.resize(390, 300)
  assert.ok(whole(engine.gaps(box)), `${engine.gaps(box)}`)
  engine.resize(390, 402)
  assert.deepEqual(engine.gaps(box), kept)
})

test('kept while part of it is out of view: just enough to show it; all of it in view: not at all, wherever the person moved to', async (t) => {
  windowWidth = 1440
  bars(1096, 835)
  const { preview, box } = KINDS['a drawing']([])
  for (const [dx, dy, moves] of [[600, 0, true], [120, -90, false], [385, 0, false]]) {
    const engine = canvas(1096, 835)
    const { show, keep } = await page(t, engine)
    await show(preview)
    const { x, y, width, height } = engine.canvas.viewbox()
    engine.canvas.viewbox(x + dx, y + dy, width, height)
    const before = engine.gaps(box)
    await keep()
    const kept = engine.gaps(box)
    assert.deepEqual(kept, moves ? [8, before[1], 1096 - 328, before[3]] : before)
    // the chat closes, and opens again: it does not move a second time
    engine.resize(1440, 835)
    assert.deepEqual(engine.gaps(box).slice(0, 2), kept.slice(0, 2), 'the chat closed')
    engine.resize(1096, 835)
    assert.deepEqual(engine.gaps(box), kept, 'the chat opened')
  }
})

test('discarded, or replaced by another take, the person gets their own view back', async (t) => {
  windowWidth = 1440
  bars(1096, 835)
  const engine = canvas(1096, 835)
  const mine = engine.canvas.viewbox()
  const { show, discard } = await page(t, engine)
  const { preview, box } = KINDS['a drawing']([])
  await show(preview)
  const first = engine.gaps(box)
  await show({ canvas: { ...preview.canvas } })
  assert.deepEqual(engine.gaps(box), first, 'another take is where the first was')
  await discard()
  assert.deepEqual(engine.canvas.viewbox(), mine)
  assert.equal(viewHeld(engine), false)
})

test('a proposal for a board already here: Keep leaves the view, Discard gives it back', async (t) => {
  windowWidth = 1440
  bars(1096, 835)
  for (const kept of [true, false]) {
    const engine = canvas(1096, 835, EXISTING)
    const mine = engine.canvas.viewbox()
    const { show, keep, discard } = await page(t, engine)
    await show({ frame: { x: 10700, y: 10060, width: 600, height: 400 }, focus: { x: 10900, y: 10100, width: 200, height: 80 } })
    assert.notDeepEqual(engine.canvas.viewbox(), mine)
    // the person looks at one side of the board before they answer
    if (kept) { const at = engine.canvas.viewbox(); engine.canvas.viewbox(at.x + 500, at.y, at.width, at.height) }
    const seen = engine.canvas.viewbox()
    await (kept ? keep() : discard())
    assert.deepEqual(engine.canvas.viewbox(), kept ? seen : mine)
  }
})

test('once the person moves the view it is theirs: a later change of size does not bring it back', async (t) => {
  windowWidth = 1440
  bars(1096, 835)
  const engine = canvas(1096, 835)
  const { preview } = KINDS['a drawing']([])
  const { show, keep } = await page(t, engine)
  await show(preview)
  await keep()
  assert.equal(viewHeld(engine), true)
  const { x, y, width, height } = engine.canvas.viewbox()
  engine.canvas.viewbox(x + 5000, y, width, height)
  engine.resize(1440, 835)
  assert.equal(engine.canvas.viewbox().x, x + 5000 - (1440 - 1096) / 2)
  assert.equal(viewHeld(engine), false)
})

test('a Keep that opens the page again takes the view with it: once, for that slate, for a minute', async (t) => {
  windowWidth = 1440
  bars(1096, 835)
  const engine = canvas(1096, 835, EXISTING)
  rememberView(engine, 's1', 1000)
  assert.equal(takeRememberedView('s1', 1000), null, 'no preview on show')
  const { preview, box } = KINDS['a drawing'](EXISTING)
  await (await page(t, engine)).show(preview)
  const { x, y } = engine.canvas.viewbox()
  rememberView(engine, 's1', 1000)
  assert.equal(takeRememberedView('other', 2000), null)
  assert.deepEqual(takeRememberedView('s1', 2000), { box, view: { x, y, zoom: 1 } })
  assert.equal(takeRememberedView('s1', 2000), null)
  rememberView(engine, 's1', 1000)
  assert.equal(takeRememberedView('s1', 62000), null)
})
