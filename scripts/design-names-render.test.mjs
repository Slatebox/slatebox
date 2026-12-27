// What a button of the studio shows is what it is called (WCAG 2.5.3, label in name): "press Cancel" finds the button that shows
// Cancel. One check for the bars of a photo, a drawing and a page, the crop, Swap, Cut out and every panel they open, on a
// computer and on a phone, drawn with the app's own JSX, React and MUI under jsdom.
// Run: node --import ./scripts/one-engine.mjs --test scripts/design-names-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

const FOUND = [{ code: 'contrast', message: 'The day is hard to read.', noteIds: ['drawing'], fix: { label: 'Make it darker', operations: [{ kind: 'update_nodes' }] } }, { code: 'edge', message: 'The bird is cut off.', noteIds: ['drawing'], fix: null }]
const js = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true })
registerHooks({
  resolve(specifier, context, next) {
    if (specifier.endsWith('.css')) return js('')
    if (/\/(executeSlateOperations|uploadHeaders)$/.test(specifier)) return js('export default () => {}')
    // a photo is read, and shown, without a browser's own canvas
    if (/\/findings\.mjs$/.test(specifier)) return js(`export const findingsOn = async () => ({ issues: ${JSON.stringify(FOUND)}, unchecked: [] })`)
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
const { applyPlanToJSON } = await import('slateboxjs/operations')
const { loadContent } = await import('slateboxjs/design')
await loadContent()
await import('../web/app/imports/ui/studioParts.js')
const { sizeOf } = await import('../web/app/imports/api/common/design/sizes.mjs')
const { newPageOps } = await import('../web/app/imports/api/common/design/new-page.mjs')
const { readPages } = await import('../web/app/imports/api/common/design/pages.mjs')
const { act: act_ } = await import('../web/app/imports/api/common/design/act.mjs')
const { default: PageBar } = await import('../web/app/imports/ui/components/design/PageBar.jsx')
const { default: ThingBar } = await import('../web/app/imports/ui/components/design/ThingBar.jsx')
const { default: CutOutDialog } = await import('../web/app/imports/ui/components/design/cutout/CutOutDialog.jsx')
const { SizesDiffer } = await import('../web/app/imports/ui/components/design/SizesCard.jsx')
const { default: PageFindings } = await import('../web/app/imports/ui/components/design/PageFindings.jsx')

const h = React.createElement
const wait = (ms) => act(async () => { await new Promise((r) => { setTimeout(r, ms) }) })
const settle = async (times = 8) => { for (let i = 0; i < times; i += 1) await act(async () => { await new Promise((r) => { setTimeout(r, 15) }) }) }

// ---- what is shown, and what it is called ---------------------------------------------------------------------------------
const plain = (text) => (text ?? '').replace(/[:.,“”]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase()
/** The words a person sees in it: nothing kept for a screen reader, and nothing drawn for the eye alone. */
function shown(el) {
  const copy = el.cloneNode(true)
  for (const gone of copy.querySelectorAll('[aria-hidden]:not([aria-hidden="false"]), .sb-visually-hidden, svg, select, input, output')) gone.remove()
  // each word on a line of its own is a word of its own
  for (const part of copy.querySelectorAll('*')) part.after(' ')
  return plain(copy.textContent)
}
const called = (el) => {
  const by = el.getAttribute('aria-labelledby')
  return plain(by ? by.split(' ').map((id) => document.getElementById(id)?.textContent).join(' ') : el.getAttribute('aria-label') ?? '')
}
/** Every button and field whose own name leaves out the words shown on it, or starts with others. */
function misnamed() {
  const wrong = []
  for (const el of document.querySelectorAll('button, [role="button"], [role="radio"], [role="tab"], [role="switch"], [role="menuitem"], a[href]')) {
    const name = called(el), words = shown(el)
    if (name && words && !name.startsWith(words)) wrong.push(`shows "${words}", is called "${name}"`)
  }
  for (const el of document.querySelectorAll('input, select, textarea')) {
    const name = called(el), label = el.closest('label') ?? (el.id ? document.querySelector(`label[for="${el.id}"]`) : null)
    if (name && label && shown(label) && !name.startsWith(shown(label))) wrong.push(`shows "${shown(label)}", is called "${name}"`)
  }
  return wrong
}

// ---- a page with a photo and a drawing on it --------------------------------------------------------------------------------
function slateWith() {
  const { id, operations } = newPageOps(sizeOf('post'), { x: 0, y: 0 })
  const made = applyPlanToJSON({ options: { name: 'Test' }, nodes: [] }, { message: 'A page', operations }, { requireMatches: true }).slate
  const on = { pageId: id, xPos: 40, yPos: 40, width: 200, height: 150, opacity: 1, backgroundColor: '#ffffff' }
  const nodes = [...made.nodes, { options: { ...on, id: 'photo', image: '/files/pear.jpg', text: '', imageCrop: null } },
    { options: { ...on, id: 'drawing', yPos: 300, text: '', ariaLabel: 'A bird', svgContent: OURS.svg, artwork: { title: 'A bird', fit: 'meet', tokens: {} } } }]
    .map((node) => ({ id: node.options.id, options: node.options }))
  const v2 = { options: { events: {} }, getAllNodes: () => nodes, getNode: (one) => nodes.find((node) => node.id === one), getSelectedNodes: () => [], subscribe: () => () => {}, element: document.body }
  return { slate: { shareId: 'share1', options: { id: 's', name: 'Test' }, v2 }, v2, page: id, node: (one) => v2.getNode(one) }
}
async function bar(Bar, one, mode, { at } = {}) {
  const w = at ?? slateWith(), host = document.body.appendChild(document.createElement('div')), root = createRoot(host), sheet = {}
  const layer = document.body.appendChild(document.createElement('div'))
  function Held() {
    const [open, setOpen] = React.useState(null), barRef = React.useRef(null)
    sheet.name = open
    return h(Bar, { slate: w.slate, nodes: [w.node(one === 'page' ? w.page : one)], mode, layer, barRef, noteRect: { left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 }, phoneSheet: open, setPhoneSheet: setOpen, onAsk() {}, canAsk: true })
  }
  await act(async () => root.render(h(Held)))
  await settle(3)
  const press = async (found) => { assert.ok(found, 'there is something to press'); await act(async () => found.dispatchEvent(new win.MouseEvent('click', { bubbles: true }))); await settle(4) }
  return { ...w, host, sheet, press, done: async () => { await act(async () => root.unmount()); host.remove(); layer.remove() } }
}
const button = (words, within = document) => [...within.querySelectorAll('button')].find((el) => shown(el) === plain(words) || plain(el.getAttribute('aria-label')).startsWith(plain(words)))

for (const mode of ['phone', 'compact', 'full']) {
  test(`${mode}: a page's bar and every panel it opens`, async () => {
    const on = await bar(PageBar, 'page', mode), wrong = new Set(misnamed())
    for (const key of mode === 'phone' ? ['Size', 'Look', 'Download', 'More'] : ['1080', 'Look', 'Download', 'More']) {
      const toggle = () => (mode !== 'phone' && key === '1080' ? on.host.querySelector('.sb-page-size-words').closest('button') : button(key, on.host))
      await on.press(toggle())
      assert.ok(document.querySelector('[data-page-panel], [data-page-row]'), `${key} opens`)
      for (const one of misnamed()) wrong.add(one)
      if (key === 'Look') { await on.press(button('Fonts')); await settle(6); assert.ok(document.querySelector('.fs-font'), 'the fonts are there'); for (const one of misnamed()) wrong.add(one); await on.press(button('Pairs')); assert.ok(document.querySelector('.fs-half'), 'and those that go together'); for (const one of misnamed()) wrong.add(one) }
      await on.press(toggle())
    }
    await on.done()
    assert.deepEqual([...wrong], [])
  })

  test(`${mode}: a photo's bar, and its crop`, async () => {
    const on = await bar(ThingBar, 'photo', mode)
    assert.ok(on.host.querySelector('[data-thing-bar="photo"]'))
    const wrong = new Set(misnamed())
    if (mode === 'phone') for (const key of ['Crop', 'More']) { await on.press(button(key, on.host)); for (const one of misnamed()) wrong.add(one); await on.press(button(key, on.host)) }
    const session = { id: 'photo', zoom: () => 1.2, crop: () => ({ rotate: 3, flipX: false }), onChange: () => () => {}, zoomTo() {}, turnTo() {}, flip() {}, keep() {}, cancel() {} }
    await act(async () => on.v2.options.events.onPictureCrop(session))
    await settle(4)
    assert.ok(document.querySelector('[data-crop-bar]'), 'the crop is open')
    assert.ok(button('Cancel') && button('Done') && button('Mirror'))
    for (const one of misnamed()) wrong.add(one)
    await on.done()
    assert.deepEqual([...wrong], [])
  })

  test(`${mode}: a drawing's bar, and Swap`, async () => {
    const on = await bar(ThingBar, 'drawing', mode)
    assert.ok(on.host.querySelector('[data-thing-bar="drawing"]'))
    const wrong = new Set(misnamed())
    await on.press(button('Colors', on.host))
    for (const one of misnamed()) wrong.add(one)
    await on.press(mode === 'phone' ? button('Swap', on.host) : on.host.querySelector('[data-thing-swap]'))
    await settle(6)
    assert.ok(document.querySelector('[data-swap-panel]'), 'Swap is open')
    for (const one of misnamed()) wrong.add(one)
    // each side is called what it is, before the change and after it
    const sides = () => [...document.querySelectorAll('.sb-swap-cap b')].map((el) => el.textContent)
    assert.deepEqual(sides(), ['Before', 'New'])
    await on.press(document.querySelector('[data-swap-choice]'))
    assert.deepEqual(sides(), ['Before', 'New'])
    for (const one of misnamed()) wrong.add(one)
    await on.press(document.querySelector('[data-swap-use]'))
    await wait(320)
    assert.deepEqual(sides(), ['Before', 'Now'])
    for (const one of misnamed()) wrong.add(one)
    await on.done()
    assert.deepEqual([...wrong], [])
  })
}

test('what a check found, and two sizes of a design that say another day', async () => {
  const day = (id, pageId, text, x) => ({ id, options: { id, pageId, partName: 'Day', text, xPos: x, yPos: 40, width: 200, height: 40, fontSize: 20, opacity: 0, backgroundColor: 'transparent' } })
  const first = newPageOps(sizeOf('post'), { x: 0, y: 0 }), put = (slate, operations) => applyPlanToJSON(slate, { message: 'A page', operations }, { requireMatches: true }).slate
  let slate = put({ options: { name: 'Test' }, nodes: [] }, first.operations)
  slate = put(slate, act_('addPage', {}, { slate, target: { page: first.id, ids: [first.id] }, pages: readPages(slate.nodes) }).ops)
  const [one, two] = readPages(slate.nodes), nodes = [...slate.nodes, day('a', one.id, 'Saturday January 30', one.box.x + 20), day('b', two.id, 'Sunday January 24', two.box.x + 20)].map((node) => ({ id: node.options.id, options: node.options }))
  const engine = { nodes: { allNodes: nodes }, getAllNodes: () => nodes, getNode: (id) => nodes.find((node) => node.id === id) }
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  await act(async () => root.render(h('div', null, h(PageFindings, { slate: { v2: engine }, pageId: one.id }), h(SizesDiffer, { slate: { v2: engine }, pageId: one.id }))))
  await settle(4)
  assert.ok(button('Fix') && button('Show') && host.querySelector('[data-sizes-say]'), host.textContent)
  assert.deepEqual(misnamed(), [])
  await act(async () => root.unmount()); host.remove()
})

test('Cut out, before a cut and on one that is there', async () => {
  const { withOriginal } = await import('../web/app/imports/api/common/design/cutout-address.mjs')
  for (const [picture, cut] of [['/files/pear.jpg', false], [withOriginal('/files/cut.png', '/files/pear.jpg'), true]]) {
    const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
    const cutter = { look: async () => ({ ready: true, here: true, bytes: 1 }), close() {} }
    await act(async () => root.render(h(CutOutDialog, { picture, onClose() {}, onSave() {}, onOriginal() {}, cutter })))
    await settle()
    assert.ok(document.querySelector('[data-cut-out]') && button('Cancel'))
    assert.equal(Boolean(button('Put the original back')), cut, picture)
    assert.deepEqual(misnamed(), [])
    await act(async () => root.unmount()); host.remove()
  }
})
