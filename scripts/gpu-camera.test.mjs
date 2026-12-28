// The composited camera's wiring in the app (web/app/imports/ui/common/gpuCamera.mjs): the engine's gpuCamera attached to
// slates only looked at (the live presenter: Present, a course, the library's live slate and full view; a view-only
// canvas) before the slate loads and before anything pins the view cull, and to the editor at the first quiet moment
// (request 41, 2026-12-25), with this browser's switch to turn it off. The browser side (the layer moves while the viewBox stays, it commits on landing, frame rate at
// 4x CPU, looks the same at rest) is gpu-camera.spec.mjs.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GPU_CAMERA_KEY, composeCamera, gpuCameraOn, movesAsLayer } from '../web/app/imports/ui/common/gpuCamera.mjs'

const read = (p) => readFileSync(new URL(`../web/app/${p}`, import.meta.url), 'utf8')
const store = (v) => ({ getItem: (k) => (k === GPU_CAMERA_KEY ? v : null) })

test("on by default, off with this browser's switch, and never throws on blocked storage", () => {
  assert.equal(GPU_CAMERA_KEY, 'slatebox:gpuCamera')
  assert.equal(gpuCameraOn(), true)
  assert.equal(gpuCameraOn({ storage: store(null) }), true)
  assert.equal(gpuCameraOn({ storage: store('1') }), true)
  assert.equal(gpuCameraOn({ storage: store('0') }), false)
  assert.equal(gpuCameraOn({ storage: () => { throw new Error('blocked') } }), true)
})

test("composeCamera attaches through the engine, or answers null (off, no canvas, an engine without it, a failure)", async () => {
  const slate = { canvas: { node: {} } }
  const handle = { destroy() {} }
  const seen = []
  const engine = { gpuCamera: async (s) => { seen.push(s); return handle } }
  assert.equal(await composeCamera(slate, { load: async () => engine }), handle)
  assert.deepEqual(seen, [slate])
  assert.equal(await composeCamera(slate, { load: async () => engine, storage: store('0') }), null)
  assert.equal(await composeCamera({}, { load: async () => engine }), null)
  assert.equal(await composeCamera(slate, { load: async () => ({}) }), null)
  assert.equal(await composeCamera(slate, { load: async () => { throw new Error('no chunk') } }), null)
  assert.equal(await composeCamera(slate, { load: async () => ({ gpuCamera: async () => { throw new Error('no page') } }) }), null)
})

/** A page with one canvas: what the editor's way of the camera listens to and looks at. */
function editorPage({ counts = true } = {}) {
  const watched = []
  const target = () => { const heard = new EventTarget(); return { addEventListener: heard.addEventListener.bind(heard), removeEventListener: heard.removeEventListener.bind(heard), say: (kind) => heard.dispatchEvent(new Event(kind)), dispatch: (kind, { on = null, ...more }) => { const event = Object.assign(new Event(kind), more); if (on) Object.defineProperty(event, 'target', { value: on }); heard.dispatchEvent(event) } } }
  const defaultView = Object.assign(target(), { MutationObserver: class { constructor(tell) { this.tell = tell } observe(what) { watched.push([what, this]) } disconnect() { watched.length = 0 } } }), note = {}
  const doc = { activeElement: null, defaultView, body: { append() {} },
    createElement: () => ({ style: {}, append() {}, remove() {} }),
    createElementNS: () => ({ style: {}, setAttribute() {}, getScreenCTM: () => (counts ? { a: 2, e: 16 } : { a: 1, e: 0 }) }) }
  const svg = { ownerDocument: doc, pressed: false, style: { overflow: 'hidden' }, marks: new Set(), parentNode: { layer: true }, removeAttribute(name) { this.marks.delete(name) }, matches(what) { return what === ':active' && this.pressed }, contains: (el) => el === svg || el === note, focus() { doc.activeElement = svg } }
  const element = target(), asked = [], camera = { on: true, settled: 0, gone: 0, moving() { return this.on }, settle() { this.on = false; this.settled++ }, destroy() { this.gone++ } }
  const engine = { gpuCamera: async (slate) => { asked.push(slate); if (slate.canvas) { svg.marks.add('data-gpu-camera'); svg.style.overflow = 'visible' } return slate.canvas ? { moving: () => camera.moving(), settle: () => camera.settle(), stats: () => ({}), destroy: () => camera.destroy() } : null } }
  return { slate: { element, canvas: { node: svg }, zoomSlider: { told: 0, update() { this.told++ } }, panZoom: new (class { viewMoving() { return 'shadows aside' } })() }, element, svg, doc, note, win: defaultView, watched, asked, camera, load: async () => { asked.push('fetched'); return engine } }
}
const soon = (ms = 20) => new Promise((done) => setTimeout(done, ms))

test('in the editor nothing is fetched before a pointer is on the canvas, and the drawing is moved only while nobody is at work on it', async () => {
  const p = editorPage()
  const made = composeCamera(p.slate, { load: p.load, editor: true })
  await soon()
  assert.deepEqual(p.asked, [], 'opening a slate costs what it did')
  p.doc.activeElement = p.note
  p.element.say('pointermove')
  await soon()
  assert.deepEqual(p.asked, ['fetched', {}], 'its code is here; the note in hand is left alone')
  p.doc.activeElement = p.svg
  p.svg.pressed = true
  await soon(300)
  assert.equal(p.asked.length, 2, 'not under a press either')
  p.svg.pressed = false
  assert.ok(await made)
  assert.equal(p.asked[2], p.slate)
  assert.equal(p.doc.activeElement, p.svg, 'the canvas keeps the keyboard')
  assert.deepEqual([p.svg.style.overflow, p.svg.marks.size], ['hidden', 0], 'a drawing saved from an editor carries nothing of the layer')
  assert.match(read('imports/ui/common/main.css'), /\.sb-gpu-camera>svg\{overflow:visible!important\}/)
})

test('a press that comes between the last look and the move of the drawing is waited for', async () => {
  const p = editorPage(), looks = []
  p.svg.matches = () => {
    looks.push(p.svg.pressed)
    // free at the first look; the press comes right after it
    if (looks.length === 1) { queueMicrotask(() => { p.svg.pressed = true }); setTimeout(() => { p.svg.pressed = false }, 100) }
    return p.svg.pressed
  }
  const made = composeCamera(p.slate, { load: p.load, editor: true })
  p.element.say('pointermove')
  await soon(60)
  assert.equal(p.asked.includes(p.slate), false, 'not under the press')
  assert.ok(await made)
  assert.equal(p.asked.at(-1), p.slate)
  assert.equal(p.svg.pressed, false)
})

test('the board\'s chip gives way to a wheel only where the view moves as one layer', () => {
  assert.equal(movesAsLayer({}), false)
  assert.equal(movesAsLayer(null), false)
  assert.equal(movesAsLayer({ __gpuCamera: { moving: () => false } }), true)
  assert.match(read('imports/ui/components/stylebar/BoardGear.jsx'), /const wheel = \(\) => \{ if \(movesAsLayer\(v2\)\) setNear\(false\) \}/)
})

test('in the editor a press anywhere or a key ends the move first; gone, it listens no more', async () => {
  const p = editorPage(), made = composeCamera(p.slate, { load: p.load, editor: true })
  p.element.say('wheel')
  const handle = await made
  for (const kind of ['pointerdown', 'keydown']) {
    p.camera.on = true
    p.win.say(kind)
    assert.equal(handle.moving(), false, kind)
  }
  assert.equal(p.camera.settled, 2)
  p.win.say('pointerdown')
  assert.equal(p.camera.settled, 2, 'at rest a press costs nothing')
  // the zoom control says how far while the layer moves, though the viewBox stands still
  assert.equal(p.watched[0][0], p.svg.parentNode)
  p.watched[0][1].tell()
  p.camera.on = true
  p.watched[0][1].tell()
  assert.equal(p.slate.zoomSlider.told, 1)
  assert.equal(p.slate.panZoom.viewMoving(), undefined, 'a layer moves with its shadows')
  handle.destroy()
  assert.equal(p.slate.panZoom.viewMoving(), 'shadows aside')
  assert.equal(p.watched.length, 0)
  assert.equal(p.camera.gone, 1)
  p.camera.on = true
  p.win.say('pointerdown')
  assert.equal(p.camera.settled, 2)
})

test('a browser that leaves the moved layer out of a drawing\'s place keeps the plain camera in the editor', async () => {
  const p = editorPage({ counts: false }), made = composeCamera(p.slate, { load: p.load, editor: true })
  p.element.say('pointermove')
  assert.equal(await made, null)
  assert.deepEqual(p.asked, ['fetched'])
})

test('a note passing under a resting pointer shows no line dots; the one under it at rest does, and a press finds none in its way', async () => {
  const p = editorPage(), made = composeCamera(p.slate, { load: p.load, editor: true })
  let dots = 0
  const under = { hovered: true, svgGroup: { node: { matches: () => under.hovered } }, revealConnHandlesOnHover() { if (!p.slate._moving) dots++ } }
  p.slate._hoverNode = under
  p.element.say('wheel')
  const handle = await made, [[, layer]] = p.watched
  p.camera.on = true
  layer.tell()
  assert.ok(p.slate._moving, 'what the engine asks before it shows them')
  p.camera.on = false
  layer.tell()
  assert.equal(p.slate._moving, null)
  assert.equal(dots, 1)
  under.hovered = false
  p.camera.on = true
  layer.tell()
  p.win.say('pointerdown')
  assert.equal(p.slate._moving, null, 'gone before the press reaches a note')
  assert.equal(dots, 1, 'none on a note the pointer has left')
  // a note being carried is the engine's own
  p.slate._moving = under
  p.camera.on = true
  layer.tell()
  p.camera.on = false
  layer.tell()
  assert.equal(p.slate._moving, under)
  handle.destroy()
})

test('a view that rests with nothing held is drawn sharp, also when the end of a press never came', async (t) => {
  for (const [what, ends] of Object.entries({
    'nothing was pressed': () => {},
    'a move with no button': (win) => win.dispatch('pointermove', { buttons: 0 }),
    'the press was ended': (win) => win.dispatch('pointerup', { buttons: 0 }),
    'the window was left': (win) => win.dispatch('blur', {}),
  })) {
    const p = editorPage(), made = composeCamera(p.slate, { load: p.load, editor: true })
    p.element.say('wheel')
    const handle = await made, [[, layer]] = p.watched
    t.after(() => handle.destroy())
    p.camera.on = false
    if (what !== 'nothing was pressed') p.win.dispatch('pointerdown', { buttons: 1 })
    ends(p.win)
    p.camera.on = true
    layer.tell()
    await soon(200)
    assert.equal(p.camera.moving(), true, `${what}: a short pause of the hand is no rest`)
    await soon(200)
    assert.equal(p.camera.moving(), false, what)
  }
})

test('a view that is held stays on its layer however long the hand rests; a field that loses the focus is no end', async (t) => {
  const p = editorPage(), made = composeCamera(p.slate, { load: p.load, editor: true })
  p.element.say('wheel')
  const handle = await made, [[, layer]] = p.watched
  t.after(() => handle.destroy())
  p.camera.on = false
  p.win.dispatch('pointerdown', { buttons: 4 })
  p.win.dispatch('blur', { on: { nodeType: 1 } })
  p.camera.on = true
  layer.tell()
  p.win.dispatch('pointermove', { buttons: 4 })
  await soon(700)
  assert.equal(p.camera.moving(), true)
  p.win.dispatch('pointerup', { buttons: 0 })
  await soon(400)
  assert.equal(p.camera.moving(), false)
})

for (const [what, kind, event] of [
  ['one finger of two lifted', 'pointerup', { pointerId: 12, buttons: 0 }],
  ['one finger of two taken by the browser', 'pointercancel', { pointerId: 12, buttons: 0 }],
  ['the mouse passing by with no button', 'pointermove', { pointerId: 1, buttons: 0 }],
]) test(`${what}: the view stays on its layer under the finger still down`, async (t) => {
  const p = editorPage(), made = composeCamera(p.slate, { load: p.load, editor: true })
  p.element.say('wheel')
  const handle = await made, [[, layer]] = p.watched
  t.after(() => handle.destroy())
  p.camera.on = false
  p.win.dispatch('pointerdown', { pointerId: 11, buttons: 1 })
  p.win.dispatch('pointerdown', { pointerId: 12, buttons: 1 })
  p.camera.on = true
  layer.tell()
  p.win.dispatch(kind, event)
  await soon(700)
  assert.equal(p.camera.moving(), true)
  p.win.dispatch('pointerup', { pointerId: 12, buttons: 0 })
  p.win.dispatch('pointerup', { pointerId: 11, buttons: 0 })
  await soon(400)
  assert.equal(p.camera.moving(), false, 'sharp once the last one is lifted')
})

test('a finger whose end was never told is forgotten when the next first finger comes down', async (t) => {
  const p = editorPage(), made = composeCamera(p.slate, { load: p.load, editor: true })
  p.element.say('wheel')
  const handle = await made, [[, layer]] = p.watched
  t.after(() => handle.destroy())
  p.camera.on = false
  p.win.dispatch('pointerdown', { pointerId: 21, pointerType: 'touch', isPrimary: true, buttons: 1 })
  p.win.dispatch('pointerdown', { pointerId: 22, pointerType: 'touch', isPrimary: true, buttons: 1 })
  p.win.dispatch('pointerup', { pointerId: 22, pointerType: 'touch', isPrimary: true, buttons: 0 })
  p.camera.on = true
  layer.tell()
  await soon(400)
  assert.equal(p.camera.moving(), false)
})

test('the camera taken away in the middle of a move with a hand down leaves nothing running', async () => {
  const p = editorPage(), made = composeCamera(p.slate, { load: p.load, editor: true })
  p.element.say('wheel')
  const handle = await made, [[, layer]] = p.watched, wait = globalThis.setTimeout
  p.camera.on = false
  p.win.dispatch('pointerdown', { buttons: 1 })
  p.camera.on = true
  layer.tell()
  assert.equal(p.slate._moving, 'view')
  let set = 0
  handle.destroy()
  globalThis.setTimeout = (...all) => { set += 1; return wait(...all) }
  try { await new Promise((done) => wait(done, 700)) } finally { globalThis.setTimeout = wait }
  assert.equal(set, 0)
  assert.equal(p.slate._moving, null)
})

test('an editor closed while the camera waits gets none', async () => {
  for (const when of ['before the pointer', 'while a note is in hand']) {
    const p = editorPage(), wait = new AbortController(), made = composeCamera(p.slate, { load: p.load, editor: true, signal: wait.signal })
    if (when !== 'before the pointer') { p.doc.activeElement = p.note; p.element.say('pointermove'); await soon() }
    wait.abort()
    assert.equal(await made, null, when)
    assert.ok(!p.asked.includes(p.slate), when)
  }
})

test("the live presenter attaches it before the cull is pinned and the slate loads, and lets it go on destroy", () => {
  const src = read('imports/ui/components/presentations/livePresenter.mjs')
  const attach = src.indexOf('await composeCamera(slate')
  assert.ok(attach > 0)
  assert.ok(attach < src.indexOf('pinView(slate, startBox)'), 'attached before the first stop is pinned')
  assert.ok(attach < src.indexOf('await slate.loadJSON(presented'), 'attached before the slate loads')
  assert.match(src, /function destroy\(\) \{[\s\S]{0,120}gpu\?\.destroy\(\)/)
})

test("with it, a flight changes the step's dims once the camera lands; the step's own notes leave at once", () => {
  const src = read('imports/ui/components/presentations/livePresenter.mjs')
  assert.match(src, /const own = gpu \? hideOwn\(index, override\) : paint\(index, \{ hideOwn: true, override \}\)/)
  assert.match(src, /if \(!landedHere\(\)\) return\n\s+if \(gpu\) paint\(index, \{ hideOwn: true, override \}\)\n\s+rest\(\)\n\s+reveal\(index, own, override\)/)
  // an instant write fades nothing, the next one fades as before
  assert.match(src, /el\.style\.transitionDuration = '0s'/)
  assert.match(src, /if \(el\.style\.transitionDuration && text !== '0'\) el\.style\.transitionDuration = ''/)
})

test("with it, the next page of a design stands there as the camera sets out: the one before goes once it has landed", () => {
  const src = read('imports/ui/components/presentations/livePresenter.mjs')
  assert.match(src, /if \(gpu && \(deck\.pages \|\| deck\.scenes\)\) showPage\(index\)\n\s+const own = gpu \?/)
  assert.match(src, /function showPage\(index\) \{\n[^\n]*\n[^\n]*level > 0 && !own\.has\(id\) && nodeEl\(id\)/)
})

test("the library's live slate (and its full view) attaches it before the slate loads; a canvas looks at once, an editor in its own way", () => {
  const lib = read('imports/ui/components/library/LibraryLiveSlate.jsx')
  assert.ok(lib.indexOf('gpu = await composeCamera(slate') > 0)
  // the slate loads in slices since boot TBT (2026-12-14): the camera is still attached before the first piece
  assert.ok(lib.indexOf('await loadSlateInSlices(slate, notesOnly') > 0)
  assert.ok(lib.indexOf('gpu = await composeCamera(slate') < lib.indexOf('await loadSlateInSlices(slate, notesOnly'))
  assert.match(lib, /gpu\?\.destroy\(\)[\s\S]{0,80}slate\?\.destroy\?\.\(\)/)
  const canvas = read('imports/ui/pages/Canvas.jsx')
  assert.match(canvas, /composeCamera\(cullEngine, \{ storage: \(\) => globalThis\.localStorage, editor: !viewOnly, signal: wait\.signal \}\)/)
  assert.match(canvas, /wait\.abort\(\)\n\s+try \{ gpu\?\.destroy\(\) \}/)
  assert.equal((canvas.match(/composeCamera\(/g) || []).length, 1)
})
