// One thing at a time on the screen while something of a design is being changed: a card that suggests something waits for the
// crop, Swap, Cut out, a sheet of a phone and any dialog, and comes back; what was typed for a photo is still there; and on a
// phone the crop is itself a sheet. The app's own JSX, React and MUI under jsdom.
// Run: node --import ./scripts/one-engine.mjs --test scripts/design-one-at-a-time-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
import { absent, same } from './dom-assert.mjs'

const js = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true })
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('.css')) return js('')
    if (/\/(executeSlateOperations|uploadHeaders)$/.test(specifier)) return js('export default () => {}')
    // a photo is read, and shown, without a browser's own canvas
    if (/\/cutout\//.test(context.parentURL ?? '') && specifier === './engine.mjs') return js('export const createCutter = () => null; export const readPhoto = async () => ({ width: 40, height: 30, getContext: () => null })')
    if (/\/cutout\//.test(context.parentURL ?? '') && specifier === './editor.mjs') return js('export const createEditor = () => new Proxy({}, { get: () => () => {} })')
    return next(specifier, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
win.HTMLCanvasElement.prototype.getContext = () => new Proxy({}, { get: () => () => ({ width: 1 }) })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'DOMParser', 'XMLSerializer', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'Event', 'CustomEvent', 'MutationObserver', 'localStorage', 'sessionStorage', 'File', 'Blob']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
const settings = { public: { design: { on: true, drawings: true, cutOut: true } } }
const OURS = { id: 'ours:a:b', title: 'A pear', svg: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="9" height="9" fill="#246b45"/></svg>', width: 10, height: 10 }
globalThis.__paySheetTest = { settings, userId: () => 'u1', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async (name) => (name === 'designSwap.ours' ? [OURS] : null) }
globalThis.Meteor = { settings }

const { default: React, act } = await import('app:react')
const roots = new Set(), { createRoot: made } = await import('app:react-dom/client'), createRoot = (host) => { const root = made(host); roots.add(root); return root }
// (a test that stops half way leaves nothing running, and nothing on the page for the next)
afterEach(async () => { await act(async () => { for (const root of roots) root.unmount() }); roots.clear(); document.body.replaceChildren() })
const { createPortal } = await import('app:react-dom')
const { PHOTOS_EVENT } = await import('../web/app/imports/ui/components/photos/photoBus.js')
await import('../web/app/imports/ui/studioParts.js')
const { default: CropBar } = await import('../web/app/imports/ui/components/design/PhotoShapes.jsx')
const { default: SwapPanel } = await import('../web/app/imports/ui/components/design/SwapPanel.jsx')
const { default: CutOutDialog } = await import('../web/app/imports/ui/components/design/cutout/CutOutDialog.jsx')
const { default: PhotoLayer } = await import('../web/app/imports/ui/components/photos/PhotoLayer.jsx')
const { default: CanvasCornerDock, CornerDockItem } = await import('../web/app/imports/ui/components/CanvasCornerDock.jsx')
const { Sheet } = await import('../web/app/imports/ui/components/stylebar/parts.jsx')

const h = React.createElement
const wait = (ms) => act(async () => { await new Promise((r) => { setTimeout(r, ms) }) })
const settle = async (times = 5) => { for (let i = 0; i < times; i += 1) await wait(15) }
const session = { zoom: () => 1, crop: () => ({}), onChange: () => () => {}, zoomTo() {}, turnTo() {}, flip() {}, keep() {}, cancel() {} }
const crop = (more = {}) => h(CropBar, { crop: session, look: { zoom: 1, turn: 0, mirrored: false }, now: 'straight', mode: 'full', barRef: { current: null }, onPick() {}, onCancel() {}, ...more })
const v2 = { getAllNodes: () => [], getNode: () => null, getSelectedNodes: () => [], nodes: { allNodes: [] }, clientToWorld: (at) => at }
const CASES = {
  'a crop': () => crop(),
  'Swap': () => h(SwapPanel, { slate: { shareId: 's', v2 }, note: { id: 'drawing' }, paper: '#ffffff', onClose() {} }),
  'Cut out': () => h(CutOutDialog, { picture: '/files/a.jpg', onClose() {}, onSave() {}, onOriginal() {}, cutter: { look: async () => ({ ready: true }), close() {} } }),
  'a sheet of a phone': () => h(Sheet, { title: 'More', onClose() {}, id: 'x' }, 'What it holds'),
  'a dialog': () => createPortal(h('div', { role: 'dialog', 'aria-modal': 'true' }, 'Publish'), document.body),
}
/** The canvas's corner with one card that suggests something, and beside it whatever set() shows. */
async function page(more = () => null) {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host), hold = {}
  function Page() { const [what, setWhat] = React.useState(null); hold.set = setWhat; return h('div', null, h(CanvasCornerDock), h(CornerDockItem, { order: 1, growth: 'together' }, h('p', null, '2 people worked on this together')), more(), what && what()) }
  await act(async () => root.render(h(Page)))
  await settle()
  const card = () => { const el = host.querySelector('[data-growth-card="together"]'); return Boolean(el) && window.getComputedStyle(el).display !== 'none' }
  return { host, card, show: async (what) => { await act(async () => hold.set(() => what)); await settle() }, done: async () => { await act(async () => root.unmount()); host.remove() } }
}

for (const [name, what] of Object.entries(CASES)) {
  test(`a card that suggests something waits for ${name}, and comes back when it is over`, async () => {
    const on = await page()
    assert.equal(on.card(), true, 'nothing else is there')
    await on.show(what)
    assert.equal(on.card(), false, 'it is out of the way')
    await on.show(null)
    await wait(600)
    assert.equal(on.card(), true, 'and back')
    await on.done()
  })
}

test('a crop, Swap, Cut out and a sheet each hold the foot of the screen, so what a photo asks waits too', async () => {
  const { useBottomTurn } = await import('../web/app/imports/api/client/bottom-popups.mjs')
  function Asks() { return useBottomTurn('photos') ? h('p', { 'data-asks': '' }) : null }
  for (const [name, what] of Object.entries(CASES).filter(([one]) => one !== 'a dialog')) {
    const on = await page(() => h(Asks)), asks = () => Boolean(on.host.querySelector('[data-asks]'))
    assert.equal(asks(), true, name)
    await on.show(what)
    assert.equal(asks(), false, `it waits for ${name}`)
    await on.show(null)
    assert.equal(asks(), true, `and is back after ${name}`)
    await on.done()
  }
})

test('what was typed for a photo waits for the crop, and is there again after it', async () => {
  const photo = { id: 'photo', options: { id: 'photo', image: '/files/a.jpg' }, label: () => '' }, body = { current: null }
  const slate = { v2: { ...v2, nodes: { allNodes: [photo] }, getSelectedNodes: () => [photo] } }
  const on = await page(() => h(PhotoLayer, { slate, body, updateNode() {}, upload: async () => ({ url: '/files/b.jpg', width: 10, height: 10 }) }))
  window.dispatchEvent(new window.CustomEvent(PHOTOS_EVENT, { detail: { noteId: 'photo' } }))
  const input = on.host.querySelector('[data-photo-input]')
  Object.defineProperty(input, 'files', { value: [new window.File(['x'], 'pear.jpg', { type: 'image/jpeg' })], configurable: true })
  await act(async () => { input.dispatchEvent(new window.Event('change', { bubbles: true })) })
  await settle()
  const words = () => on.host.querySelector('input[placeholder="For screen readers"]')
  assert.ok(words(), 'it asks what the photo shows')
  assert.equal(on.card(), false, 'one card at a time')
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
  await act(async () => { set.call(words(), 'A pear on'); words().dispatchEvent(new window.Event('input', { bubbles: true })) })
  await on.show(CASES['a crop'])
  assert.equal(Boolean(words()), false, 'one panel at a time')
  await on.show(null)
  assert.equal(words()?.value, 'A pear on')
  await on.done()
})

test('on a phone the crop is a sheet from the edge, says so to the bar under it, and gives the place back', async () => {
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  let sheet = null
  function Held({ open }) { const [is, setIs] = React.useState(null); sheet = is; return open ? crop({ mode: 'phone', phoneSheet: is, setPhoneSheet: setIs, children: h('p', { role: 'alert' }, 'It was not kept.') }) : null }
  await act(async () => root.render(h(Held, { open: true })))
  await settle(2)
  const bar = document.querySelector('[data-crop-bar]')
  assert.ok(bar.parentElement.matches('body > .sb-sheet.sb-crop-sheet'), 'over the bar under the canvas, not beside it')
  assert.match(bar.parentElement.textContent, /It was not kept\./)
  assert.equal(sheet, 'cropping', 'the view shows the photo above it (useSheetView)')
  assert.equal([...document.querySelectorAll('button')].filter((el) => el.textContent === 'Done').length, 1)
  await act(async () => root.render(h(Held, { open: false })))
  assert.equal(sheet, null)
  await act(async () => root.unmount()); host.remove()
  // on a computer it stays the bar over the photo
  const wide = document.body.appendChild(document.createElement('div')), other = createRoot(wide)
  await act(async () => other.render(crop()))
  assert.ok(wide.querySelector('[data-crop-bar]') && !document.querySelector('.sb-sheet'))
  await act(async () => other.unmount()); wide.remove()
})

test('the whole bar of a photo on a phone: its crop stays while the view moves the photo above it, then the view is given back', async () => {
  const { default: StyleBar } = await import('../web/app/imports/ui/components/stylebar/StyleBar.jsx')
  const { applyPlanToJSON } = await import('slateboxjs/operations')
  const { sizeOf } = await import('../web/app/imports/api/common/design/sizes.mjs')
  const { newPageOps } = await import('../web/app/imports/api/common/design/new-page.mjs')
  const { id, operations } = newPageOps(sizeOf('post'), { x: 0, y: 0 })
  const made = applyPlanToJSON({ options: { name: 'Test' }, nodes: [] }, { message: 'A page', operations }, { requireMatches: true }).slate
  const nodes = [...made.nodes, { options: { id: 'photo', pageId: id, image: '/files/pear.jpg', text: '', xPos: 40, yPos: 500, width: 200, height: 150, opacity: 1 } }].map(({ options }) => ({ id: options.id, options }))
  // (the canvas: a view that moves, and says so as the engine does)
  let view = { x: 0, y: 0, width: 390, height: 844 }, tell = null
  const moves = [], frame = (moving) => ({ kind: 'node', ids: ['photo'], moving, rect: { left: 40, right: 240, width: 200, height: 150, top: 500 - view.y, bottom: 650 - view.y } })
  const move = (next, how) => { moves.push(how); view = { ...view, ...next }; tell(frame(true)); setTimeout(() => act(() => tell(frame(false))), 60) }
  const engine = { ...v2, options: { events: {} }, element: document.body, getAllNodes: () => nodes, getNode: (one) => nodes.find((node) => node.id === one), governanceOf: () => null, getZoom: () => 1, canvas: { viewbox: () => ({ ...view }) },
    worldToClient: ({ x, y }) => ({ x: x - view.x, y: y - view.y }), panBy: ({ x, y }) => move({ x: view.x + x, y: view.y + y }, 'up'), fitToWidth: ({ x, y }) => move({ x, y }, 'back') }
  const real = win.Element.prototype.getBoundingClientRect, box = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top })
  win.Element.prototype.getBoundingClientRect = function rect() { return this.matches('.sb-style-layer, body') ? box(0, 0, 390, 844) : this.matches('.sb-crop-sheet') ? box(0, 560, 390, 844) : this.matches('.sb-style-bar') ? box(0, 0, 300, 44) : real.call(this) }
  try {
    const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
    function Page() { const [is, set] = React.useState(frame(false)); tell = set; return h(StyleBar, { slate: { v2: engine, options: { id: 's' } }, frame: is, editable: true, simple: true, conversation: true, updateNode() {}, updateLine() {}, onAsk() {} }) }
    await act(async () => root.render(h(Page)))
    await settle()
    assert.ok(host.querySelector('[data-thing-bar="photo"]'))
    await act(async () => engine.options.events.onPictureCrop({ ...session, id: 'photo' }))
    await settle(20)
    const bar = document.querySelector('[data-crop-bar]')
    assert.ok(bar, 'the crop is there')
    await wait(600)
    assert.deepEqual(moves, ['up'], 'the view moves once, and rests')
    await act(async () => tell(frame(false)))
    same(document.querySelector('[data-crop-bar]'), bar, 'the very same bar all along')
    await act(async () => engine.options.events.onPictureCrop(null))
    await wait(300)
    absent(document, '[data-crop-bar]')
    assert.deepEqual([moves, view.x, view.y], [['up', 'back'], 0, 0])
    assert.ok(host.querySelector('[data-thing-bar="photo"]'), 'and its own bar is back')
  } finally { win.Element.prototype.getBoundingClientRect = real }
})
