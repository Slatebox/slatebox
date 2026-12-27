// A slate embedded in another site: all of it is in the frame, clear of the mark at the foot, as long as its words can be
// read; else it starts at its top left corner at a size that can be read, on a sheet the frame scrolls. An embed
// turns the engine's panning off, and with it every fit of the engine's own: a board lost its title and its last columns
// (seen on 2.82.0 at 800 by 500, 2026-12-27).
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { validateWorkshop, workshopToSlate } from 'slateboxjs/workshops/model'
import { EMBED_FRAME, embedSheet, grownSheet, readableZoom } from '../web/app/imports/api/common/embed-frame.mjs'

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><div id="root"></div>', { pretendToBeVisual: true })
globalThis.window = dom.window
globalThis.document = dom.window.document
globalThis.MutationObserver = dom.window.MutationObserver
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const watched = new Map()
globalThis.ResizeObserver = class { constructor(tell) { this.tell = tell } observe(element) { watched.set(element, this.tell) } disconnect() {} }
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: useEmbedFrame } = await import('../web/app/imports/ui/common/useEmbedFrame.js')
const { BOARDS_WAIT_MS, placeEmbed } = await import('../web/app/imports/api/client/embed-sheet.mjs')

/** A board of `columns` as the canvas draws it from `left`, with its title over it (larger as the zoom falls). */
function board(columns, left = 0) {
  const lanes = Array.from({ length: columns }, (_, i) => ({ id: `l${i}`, label: `Column ${i + 1}` }))
  const model = validateWorkshop({ version: 1, title: 'Pros and cons', lanes, cards: lanes.flatMap((lane, i) => [0, 1].map((n) => ({ id: `c${i}${n}`, label: 'Licenses for 12 people', laneId: lane.id }))) })
  const notes = workshopToSlate(model, { native: true, origin: { x: left, y: 0 } }).nodes.map((n) => ({ ...n.options, x: n.options.xPos, y: n.options.yPos }))
  return { notes, titles: [{ box: (zoom) => ({ x: left, y: -40 / Math.max(0.3, zoom), width: 320 / Math.max(0.3, zoom), height: 34 / Math.max(0.3, zoom) }) }] }
}
/** Seven columns: one board holds five at most, so two boards side by side. */
function seven() {
  const one = board(4), right = Math.max(...one.notes.map((n) => n.x + n.width)), two = board(3, right + 80)
  return { notes: [...one.notes, ...two.notes], titles: [...one.titles, ...two.titles] }
}
const plain = (count, across = 6) => ({ notes: Array.from({ length: count }, (_, i) => ({ x: 9000 + (i % across) * 260, y: 9000 + Math.floor(i / across) * 150, width: 220, height: 110, text: `Note ${i}`, fontSize: 20 })), titles: [] })

/** The page of an embed with this on its slate, the canvas left at `view`. The frame scrolls as a browser's does. */
async function embed({ notes, titles }, w, h, { view = { x: 0, y: 0, width: w, height: h }, ready = true, stored = null, placed = true } = {}) {
  const element = document.createElement('div'), drawing = document.createElement('div')
  element.appendChild(drawing)
  document.body.appendChild(element)
  const at = { w, h }, scroll = { left: 0, top: 0 }
  Object.defineProperty(element, 'clientWidth', { get: () => at.w })
  Object.defineProperty(element, 'clientHeight', { get: () => at.h })
  const sheet = () => ({ w: parseFloat(drawing.style.width) || at.w, h: parseFloat(drawing.style.height) || at.h })
  const within = (value, most) => Math.min(Math.max(0, value), Math.max(0, most))
  Object.defineProperty(element, 'scrollLeft', { get: () => within(scroll.left, sheet().w - at.w), set: (v) => { scroll.left = within(v, sheet().w - at.w) } })
  Object.defineProperty(element, 'scrollTop', { get: () => within(scroll.top, sheet().h - at.h), set: (v) => { scroll.top = within(v, sheet().h - at.h) } })
  let box = view, off = 0
  const engine = { element, nodes: { allNodes: notes.map((options) => ({ options })) }, boardChromes: new Set(titles), lineWords: () => [], disablePanZoom: () => { off += 1 },
    canvas: { node: drawing, viewbox: (...set) => { if (set.length) box = { x: set[0], y: set[1], width: set[2], height: set[3] }; return box } } }
  // the engine shapes its view for the frame, at the zoom it had for the size it knew (Slate.ts _syncViewBoxToElement)
  let known = null
  const takeSize = () => {
    if (known?.w === at.w && known.h === at.h) return
    const unit = box.width / (known?.w ?? at.w), width = at.w * unit, height = at.h * unit
    known = { ...at }
    box = { x: box.x + box.width / 2 - width / 2, y: box.y + box.height / 2 - height / 2, width, height }
  }
  engine.resizePanZoom = takeSize
  const root = createRoot(document.createElement('div'))
  if (placed) engine.embedPlaced = true
  // as createSlate.js does before anything is drawn
  if (stored) { const all = engine.nodes.allNodes; engine.nodes.allNodes = []; placeEmbed(engine, stored); engine.nodes.allNodes = all }
  // its size watcher is first called with the next picture, while the slate's faces load
  takeSize()
  const first = JSON.stringify([box, drawing.style.width, drawing.style.height])
  const Page = ({ ready }) => { useEmbedFrame(engine, ready); return null }
  const render = (ready) => act(async () => { root.render(React.createElement(Page, { ready })) })
  await render(ready)
  const zoom = () => sheet().w / box.width
  const point = (x, y) => ({ x: box.x + (element.scrollLeft + x) / zoom(), y: box.y + (element.scrollTop + y) / zoom() })
  const press = (type, x, y, to, pointerType) => { const e = new window.MouseEvent(type, { clientX: x, clientY: y, button: 0, bubbles: true, cancelable: true }); Object.defineProperty(e, 'pointerType', { value: pointerType }); to.dispatchEvent(e); return e }
  return { engine, element, drawing, at, zoom, render, first, now: () => JSON.stringify([box, drawing.style.width, drawing.style.height]), hidden: () => element.style.visibility === 'hidden', sheet, point, off: () => off,
    /** Where everything is in the frame (px). */
    seen: () => {
      const all = [...engine.nodes.allNodes.map((n) => n.options), ...titles.map((t) => t.box(zoom()))], from = point(0, 0)
      return { left: (Math.min(...all.map((b) => b.x)) - from.x) * zoom(), top: (Math.min(...all.map((b) => b.y)) - from.y) * zoom(), right: (Math.max(...all.map((b) => b.x + b.width)) - from.x) * zoom(), bottom: (Math.max(...all.map((b) => b.y + b.height)) - from.y) * zoom() }
    },
    words: () => { const sizes = notes.filter((n) => String(n.text ?? '').trim()).map((n) => n.fontSize).sort((a, b) => a - b); return sizes[Math.floor(sizes.length / 4)] * zoom() },
    scrollBy: (dx, dy) => { element.scrollLeft += dx; element.scrollTop += dy; element.dispatchEvent(new window.Event('scroll')) },
    drag: (dx, dy, pointerType = 'mouse') => { press('pointerdown', 300, 200, element, pointerType); press('pointermove', 300 + dx, 200 + dy, window, pointerType); element.dispatchEvent(new window.Event('scroll')); press('pointerup', 300 + dx, 200 + dy, window, pointerType); return press('click', 300 + dx, 200 + dy, element, pointerType) },
    edit: async (change) => { change(engine.nodes.allNodes); drawing.appendChild(document.createElement('i')); await wait(120) },
    size: async (w, h) => { at.w = w; at.h = h; watched.get(element)(); await wait(1) },
    done: async () => { await act(async () => root.unmount()); element.remove() } }
}
const whole = (s, w, h) => s.left >= 0 && s.top >= 0 && s.right <= w && s.bottom <= h - EMBED_FRAME.foot + 1
const near = (a, b, what) => { for (const k of ['x', 'y']) assert.ok(Math.abs(a[k] - b[k]) < 1.5, `${what}: ${JSON.stringify([a, b])}`) }
const note = (x, y) => ({ options: { x, y, width: 220, height: 110, text: 'New', fontSize: 20 } })
const SIZES = [[1280, 900], [800, 500], [640, 360], [390, 844], [390, 300]]

for (const [what, make] of [['a board of four columns', () => board(4)], ['a board of five columns, the most there are', () => board(5)], ['two boards of seven columns together', () => seven()], ['a slate of notes', () => plain(24)]]) {
  test(`${what}: whole in its frame, or from its top left corner in words that can be read, the rest a scroll away`, async () => {
    for (const [w, h] of SIZES) {
      const page = await embed(make(), w, h)
      const s = page.seen(), words = page.words(), scrolls = page.sheet().w > w || page.sheet().h > h
      console.log(`${what} ${w}x${h}: ${whole(s, w, h) ? 'whole' : 'from its corner'}, words ${words.toFixed(1)} px, zoom ${page.zoom().toFixed(2)}`)
      assert.ok(words >= EMBED_FRAME.words - 0.01, `${w}x${h}: words at ${words}`)
      assert.ok(s.left >= 0 && s.top >= 0, `${w}x${h}: its corner is in sight ${JSON.stringify(s)}`)
      assert.equal(scrolls, !whole(s, w, h), `${w}x${h}: it scrolls where it is not whole, and only there`)
      assert.equal(page.element.style.overflow, scrolls ? 'auto' : 'hidden')
      page.scrollBy(9999, 9999)
      const end = page.seen()
      assert.ok(end.right <= w && end.bottom <= h - EMBED_FRAME.foot + 1, `${w}x${h}: its far corner too ${JSON.stringify(end)}`)
      await page.done()
    }
  })
}

test('a slate somebody left zoomed in is shown the same as any other; the engine\'s own fits stay off', async () => {
  const left = await embed(plain(24), 800, 500, { view: { x: 9100, y: 9100, width: 160, height: 100 } }), other = await embed(plain(24), 800, 500)
  assert.deepEqual(left.seen(), other.seen())
  assert.ok(whole(left.seen(), 800, 500))
  assert.ok(left.off() > 0)
  await left.done(); await other.done()
})

test('an empty slate, and one small note: never above 100%', async () => {
  const empty = await embed({ notes: [], titles: [] }, 800, 500)
  assert.equal(empty.hidden(), false, 'shown, with nothing on it')
  await empty.edit((all) => all.push(note(5000, 5000)))
  assert.ok(whole(empty.seen(), 800, 500), 'its first note comes into the frame')
  await empty.done()
  for (const [w, h] of SIZES) {
    const one = await embed({ notes: [{ x: 40, y: 40, width: 120, height: 60, text: 'Hi', fontSize: 14 }], titles: [] }, w, h)
    assert.equal(one.zoom(), 1)
    const s = one.seen()
    assert.ok(whole(s, w, h) && Math.abs(s.left - (w - s.right)) < 1, 'in the middle')
    await one.done()
  }
})

test('another size of the frame: fitted again, unless the person has moved the slate', async () => {
  const page = await embed(seven(), 640, 360)
  await page.size(1280, 900)
  assert.ok(whole(page.seen(), 1280, 900) || page.sheet().w > 1280)
  const made = seven(), fresh = await embed(made, 1280, 900)
  assert.deepEqual(page.seen(), fresh.seen(), 'as if it had opened at that size')
  await page.size(640, 360)
  page.scrollBy(200, 60)
  const middle = page.point(320, 180), zoom = page.zoom()
  await page.size(500, 360)
  assert.equal(page.zoom(), zoom)
  near(page.point(250, 180), middle, 'what they look at stays in the middle')
  // columns laid out again after the new size are fitted too (one under the other: no title stands far to the right then)
  await fresh.size(390, 844)
  await fresh.edit((all) => { made.titles.length = 0; fresh.engine.boardChromes.clear(); all.splice(4); all.forEach((n, i) => Object.assign(n.options, { x: 0, y: i * 120 })) })
  assert.ok(fresh.seen().right <= 390)
  await page.done(); await fresh.done()
})

test('somebody edits the slate while it is shown: the view stays where it is, and there is room for what is new', async () => {
  for (const scrolled of [false, true]) {
    const page = await embed(seven(), 640, 360)
    await wait(1600)
    if (scrolled) page.scrollBy(300, 40)
    const was = page.point(0, 0), zoom = page.zoom(), width = page.sheet().w
    await page.edit((all) => all.push(note(5000, 40)))
    near(page.point(0, 0), was, 'a note far to the right')
    assert.equal(page.zoom(), zoom)
    assert.ok(page.sheet().w > width)
    await page.edit((all) => all.push(note(-900, -700)))
    near(page.point(0, 0), was, 'a note to the left and above')
    page.scrollBy(-99999, -99999)
    assert.ok(page.seen().left >= 0 && page.seen().top >= 0, 'and it can be reached')
    await page.edit((all) => all.splice(3))
    assert.equal(page.zoom(), zoom, 'notes taken away')
    await page.done()
  }
})

test('a finger is the browser\'s: no hand of ours on it, whole or not; a mouse can drag what scrolls, and that click opens nothing', async () => {
  const page = await embed(seven(), 640, 360)
  assert.equal(page.drawing.style.touchAction, 'auto')
  const was = page.point(0, 0)
  assert.equal(page.drag(-200, -40, 'touch').defaultPrevented, false)
  near(page.point(0, 0), was, 'a touch moves nothing by itself')
  assert.equal(page.drag(-200, -40).defaultPrevented, true)
  assert.ok(Math.abs(page.point(0, 0).x - was.x - 200 / page.zoom()) < 1)
  assert.equal(page.drag(-2, 0).defaultPrevented, false, 'a press that hardly moves is a click')
  await page.done()
  const still = await embed(plain(6), 1280, 900), before = still.point(0, 0)
  assert.equal(still.drawing.style.touchAction, 'auto')
  assert.equal(still.drag(-200, -50).defaultPrevented, false)
  near(still.point(0, 0), before, 'one that is whole stays')
  await still.done()
})

test('a slate of notes is in place before its first note is drawn, is never hidden, and does not move once it stands', async () => {
  const stored = (made) => ({ nodes: made.notes.map(({ x, y, ...o }) => ({ options: { ...o, xPos: x, yPos: y } })) })
  for (const [count, across] of [[1], [24], [600], [40, 1]]) for (const [w, h] of SIZES) {
    const made = plain(count, across), page = await embed(made, w, h, { stored: stored(made) })
    assert.equal(page.hidden(), false)
    assert.equal(page.now(), page.first, `${count} notes ${w}x${h}`)
    await page.done()
  }
})

test('a slate whose own page covers the canvas is left as it is; a title that cannot be measured stops nothing', async () => {
  const page = await embed(plain(1), 800, 500, { ready: false, placed: false, stored: { creative: { model: { kind: 'poster' } }, nodes: [] } })
  assert.deepEqual([page.engine.embedPlaced, page.hidden(), page.off()], [undefined, false, 0])
  await page.done()
  const odd = await embed({ ...plain(3), titles: [{ box: () => { throw new Error('not drawn') } }] }, 800, 500).catch((error) => error)
  assert.ok(!(odd instanceof Error), odd?.message)
  await odd.done()
})

test('a slate with boards is seen once they stand, in place; one that never comes holds it back for a while only', async () => {
  const creative = { creative: { model: { kind: 'workshop' } }, nodes: [] }
  const page = await embed(board(4), 800, 500, { ready: false, stored: creative })
  assert.equal(page.hidden(), true)
  await page.render(true)
  assert.equal(page.hidden(), false)
  const fresh = await embed(board(4), 800, 500)
  assert.deepEqual(page.seen(), fresh.seen())
  await page.done(); await fresh.done()
  const lost = await embed(plain(3), 800, 500, { ready: false, stored: creative })
  assert.equal(lost.hidden(), true)
  await wait(BOARDS_WAIT_MS + 60)
  assert.equal(lost.hidden(), false)
  assert.ok(whole(lost.seen(), 800, 500))
  await lost.done()
})

test('a slate that names the page it opens on keeps the view it was given (createSlate.js places the others: open-on.test.mjs)', async () => {
  const view = { x: 40, y: 50, width: 390, height: 600 }, page = await embed(plain(24), 390, 600, { view, placed: false })
  assert.deepEqual([page.now(), page.engine.canvas.viewbox(), page.hidden()], [page.first, view, false])
  await page.done()
})

test('only a slate in another site\'s frame: any other view of a slate, and every other embed, is not touched', () => {
  const page = readFileSync(new URL('../web/app/imports/ui/pages/Canvas.jsx', import.meta.url), 'utf8')
  assert.equal(page.match(/useEmbedFrame\(/g).length, 1)
  assert.match(page, /useEmbedFrame\(boardLoaded && asEmbed && !overlayKind \? /)
  const load = readFileSync(new URL('../web/app/imports/api/client/createSlate.js', import.meta.url), 'utf8')
  assert.match(load, /if \(embed && !openingPage\(slate\.v2 \?\? slate, loaded\)\) placeEmbed\(/)
  assert.match(page, /frames: !asEmbed && boardId === framer/)
})

test('the arithmetic', () => {
  assert.equal(embedSheet(() => null, { w: 800, h: 500 }), null)
  assert.deepEqual([readableZoom([]), readableZoom([8]), readableZoom([20, 20, 20, 20])], [0, 1, 0.5])
  const sheet = embedSheet(() => ({ x: 0, y: 0, width: 100, height: 50 }), { w: 800, h: 500 }, 1)
  assert.deepEqual([sheet.w, sheet.h, sheet.zoom], [800, 500, 1])
  assert.equal(grownSheet(sheet, { x: 0, y: 0, width: 100, height: 50 }, { w: 800, h: 500 }), sheet, 'nothing new, the same sheet')
  // eight px too wide for the usual room round it: less room, no scroll
  const close = embedSheet(() => ({ x: 0, y: 0, width: 1520, height: 560 }), { w: 800, h: 500 }, 0.5)
  assert.deepEqual([close.w, close.h, close.zoom, close.x], [800, 500, 0.5, -40])
  assert.equal(grownSheet(close, { x: 0, y: 0, width: 1520, height: 560 }, { w: 800, h: 500 }), close, 'and it stays so')
})
