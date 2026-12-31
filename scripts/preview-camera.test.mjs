// The view while a drawing is previewed in Ask Slatebox and once it is kept (ui/common/previewCamera.mjs, wholeView): what
// the agent made is wholly in sight and clear of what floats over the canvas, through every change of the canvas's size;
// Discard gives the person their view back; a view they moved themselves is theirs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { movedClear, wholeView, toScreen, overlaps } from '../web/app/imports/api/common/fit-clear.mjs'
import { previewArtwork } from '../web/app/imports/api/common/conversation-preview.mjs'
import { VIEW_HELD, overCanvas, previewCamera, releaseView } from '../web/app/imports/ui/common/previewCamera.mjs'

const read = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')

/** A canvas as the engine keeps it: on a new size the centre and the zoom stay. `over`: boxes floating over it. */
function canvasOf({ width, height, view, over = [] }) {
  let box = { ...view }
  let size = { width, height }
  const heard = {}
  const watchers = []
  const attributes = new Set()
  const boxOf = (r) => ({ left: r.x, top: r.y, width: r.width, height: r.height, right: r.x + r.width, bottom: r.y + r.height })
  globalThis.ResizeObserver = class { constructor(run) { this.run = run } observe() { watchers.push(this) } disconnect() { watchers.splice(watchers.indexOf(this), 1) } }
  globalThis.window = { addEventListener() {}, removeEventListener() {} }
  globalThis.document = { querySelectorAll: () => over.map((r) => ({ getBoundingClientRect: () => boxOf(r), hasAttribute: (name) => Boolean(r[name]) })) }
  const element = {
    get clientWidth() { return size.width }, get clientHeight() { return size.height },
    getBoundingClientRect: () => boxOf({ x: 0, y: 0, ...size }),
    setAttribute: (name) => attributes.add(name), removeAttribute: (name) => attributes.delete(name), hasAttribute: (name) => attributes.has(name),
    addEventListener: (name, run) => { heard[name] = run }, removeEventListener: (name) => { delete heard[name] },
  }
  let moves = 0
  const engine = { element, canvas: { viewbox: (x, y, w, h) => { if (x !== undefined) { box = { x, y, width: w, height: h }; moves += 1 } return box } } }
  return {
    engine, over, size: () => ({ w: size.width, h: size.height }), view: () => box, moves: () => moves, press: () => heard.pointerdown?.(),
    held: () => element.hasAttribute(VIEW_HELD),
    zoom: () => size.width / box.width,
    pan: (x) => { box = { ...box, x: box.x + x } },
    resize(next) {
      const zoom = size.width / box.width, cx = box.x + box.width / 2, cy = box.y + box.height / 2
      size = next
      box = { x: cx - next.width / zoom / 2, y: cy - next.height / zoom / 2, width: next.width / zoom, height: next.height / zoom }
      for (const watcher of [...watchers]) watcher.run()
    },
  }
}
const FLYER = { x: 300, y: 700, width: 600, height: 840 }
const camera = (canvas, box = FLYER) => previewCamera(canvas.engine, (view, { again, zoom }) => wholeView({ content: box, view, size: { w: view.rect.width, h: view.rect.height }, reserved: overCanvas(view.rect), maxZoom: Math.max(zoom, 0.6), again }))
const inSight = (canvas, box = FLYER) => {
  const on = toScreen(box, canvas.view(), canvas.size()), { w, h } = canvas.size()
  return on.x >= 0 && on.y >= 0 && on.x + on.width <= w && on.y + on.height <= h && !canvas.over.some((r) => overlaps(on, r))
}
const SCREENS = {
  'a desktop': [{ width: 1096, height: 748, view: { x: -200, y: -100, width: 1096, height: 748 }, over: [{ x: 16, y: 690, width: 240, height: 38 }, { x: 790, y: 690, width: 290, height: 60 }, { x: 880, y: 10, width: 200, height: 150 }] }, { width: 1440, height: 748 }],
  'a phone': [{ width: 390, height: 410, view: { x: -20, y: -60, width: 459, height: 482 }, over: [{ x: 12, y: 300, width: 46, height: 98 }, { x: 336, y: 186, width: 42, height: 156 }] }, { width: 390, height: 668 }],
}

for (const [name, [start, closed]] of Object.entries(SCREENS)) {
  test(`${name}: a flyer is wholly in sight as a preview, once kept, and with Ask Slatebox closed or open again`, () => {
    const canvas = canvasOf(start)
    const cam = camera(canvas)
    assert.equal(inSight(canvas), false)
    cam.show()
    assert.ok(inSight(canvas), 'the preview')
    const was = canvas.view()
    cam.keep()
    assert.deepEqual(canvas.view(), was, 'Keep moves nothing that is in sight already')
    assert.ok(canvas.held(), 'and a board leaves the view alone')
    const zoom = canvas.zoom()
    canvas.resize(closed)
    assert.ok(inSight(canvas), 'closed')
    assert.ok(canvas.zoom() >= zoom - 1e-9, 'with more room it is no smaller')
    canvas.resize({ width: start.width, height: 190 })
    assert.ok(inSight(canvas), 'under a tall sheet')
    releaseView(canvas.engine)
    assert.equal(canvas.held(), false)
  })
}

test('Discard gives the view back; a view the person moved stays theirs, on Discard, on Keep and as the canvas changes size', () => {
  const canvas = canvasOf(SCREENS['a desktop'][0])
  const mine = canvas.view()
  let cam = camera(canvas)
  cam.show()
  cam.end()
  assert.deepEqual(canvas.view(), mine)
  assert.equal(canvas.held(), false)
  for (const after of ['end', 'keep']) {
    cam = camera(canvas)
    cam.show()
    canvas.pan(400)
    const theirs = canvas.view()
    cam[after]()
    assert.deepEqual(canvas.view(), theirs, after)
    assert.equal(canvas.held(), false)
  }
  // kept, then a press on the canvas: they have it, and closing Ask Slatebox keeps their centre
  canvas.pan(-2000)
  cam = camera(canvas)
  cam.show()
  cam.keep()
  canvas.press()
  const moves = canvas.moves()
  canvas.resize({ width: 1440, height: 748 })
  assert.equal(canvas.moves(), moves)
})

test('one that is in sight already moves nothing, and a proposal shown once is given back as before', () => {
  const canvas = canvasOf({ ...SCREENS['a desktop'][0], view: { x: 0, y: 600, width: 1507, height: 1028.5 } })
  camera(canvas).show()
  assert.equal(canvas.moves(), 0)
  releaseView(canvas.engine)
  const board = previewCamera(canvas.engine, () => ({ x: 0, y: 0, width: 1096, height: 748 }), { hold: false })
  board.show()
  assert.equal(canvas.held(), false)
  board.end()
  assert.ok(Math.abs(canvas.view().x) < 1e-6 && Math.abs(canvas.view().y - 600) < 0.6)
})

test('a flyer, a menu of two pages and one note are looked at whole; a flow is read from its start', () => {
  const note = (id, xPos, yPos, width, height) => ({ options: { id, xPos, yPos, width, height, text: id }, relationships: { associations: [] } })
  const pageOf = (...nodes) => previewArtwork({ nodes, links: [] }).page
  assert.equal(pageOf(note('sheet', 0, 0, 600, 800), note('title', 40, 40, 500, 90)), true)
  assert.equal(pageOf(note('design-page', 0, 0, 600, 800), note('design-page-2', 640, 0, 600, 800), note('title', 40, 40, 500, 90)), true)
  assert.equal(pageOf(note('one', 0, 0, 200, 80)), true)
  assert.equal(pageOf(note('a', 0, 0, 200, 80), note('b', 300, 0, 200, 80)), false)
})

test('a small drawing is moved clear of what floats over the canvas, at the same size; one with no room there is left to its own rule', () => {
  const { over, ...start } = SCREENS['a desktop'][0]
  const size = { w: start.width, h: start.height }
  const small = { x: 500, y: -100, width: 380, height: 200 }
  const asked = { content: small, view: start.view, size, reserved: over }
  assert.ok(over.some((r) => overlaps(toScreen(small, start.view, size), r)), 'under the minimap')
  const moved = movedClear(asked)
  assert.equal(moved.width, start.view.width)
  assert.ok(!over.some((r) => overlaps(toScreen(small, moved, size), r)))
  assert.equal(movedClear({ ...asked, view: moved }), null, 'and then it stays')
  assert.equal(movedClear({ ...asked, content: { x: 0, y: 0, width: 1090, height: 700 } }), null)
  assert.match(read('components/useConversationPreview.js'), /return movedClear\(\{ content: kept \? artwork\.bounds : whole, view: read \|\| view, size, reserved \}\) \?\? read/)
})

test('the row of people and agents counts at the width it comes back to when an agent\'s cursor goes', () => {
  canvasOf({ width: 1096, height: 748, view: { x: 0, y: 0, width: 1096, height: 748 }, over: [{ x: 104, y: 700, width: 108, height: 38, 'data-corner-presence': true }, { x: 16, y: 700, width: 80, height: 38 }, { x: 0, y: 0, width: 0, height: 0, 'data-corner-presence': true }] })
  assert.deepEqual(overCanvas({ left: 0, top: 0 }).map((r) => r.width), [176, 80])
})

test('what nobody can see takes no room: a phone on its side hides its tools while Ask Slatebox is open, and the drawing stands in the middle', () => {
  const hidden = { x: 120, y: 40, width: 108, height: 38, 'data-corner-presence': true, unseen: true }
  canvasOf({ width: 844, height: 100, view: { x: 0, y: 0, width: 844, height: 100 }, over: [hidden, { x: 700, y: 40, width: 80, height: 38 }] })
  globalThis.window.getComputedStyle = (el) => ({ visibility: el.hasAttribute('unseen') ? 'hidden' : 'visible' })
  assert.deepEqual(overCanvas({ left: 0, top: 0 }).map((r) => r.x), [700])
})

test('wired: both conversations keep a drawing in place, the page keeps the view on it, and a board leaves it alone', () => {
  const canvas = read('pages/Canvas.jsx')
  assert.match(read('common/keptDrawing.mjs'), /const drawn = keepView\(\)/)
  assert.equal(canvas.match(/if ?\(Array\.isArray\(kept\?\.revisions\)\) \{ keptDrawing\(/g).length, 2)
  assert.equal(canvas.match(/onKeeping=\{(?:asked|\(asked, there=asked\)) ?=> ?(?:\{[^}]*)?expectOwnRuns\(/g).length, 2)
  const board = read('components/workshop/WorkshopConversation.jsx')
  assert.ok(board.indexOf('onKept?.({ revisions: kept.revisions') < board.indexOf('setTimeout(reloadPage, 50)'), 'a drawing kept beside a board opens no page again')
  const drawn = read('components/workshop/useWorkshopOnCanvas.js')
  assert.match(drawn, /if \(!drawingHasView\(\)\) fit\(\)/)
  assert.match(drawn, /const DRAFTS = '\[data-workshop-draft\], \[data-conversation-preview\]'/)
  assert.match(drawn, /querySelector\?\.\(DRAFTS\)\) \|\| drawingHasView\(\)/)
})
