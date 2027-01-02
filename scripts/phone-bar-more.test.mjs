// While a panel of a line's bar is open on a phone, the zoom column waits (bar.css) and comes back when it closes: the bar keeps clear of
// its place all the while. A hidden column counted as not there: the first choice in More moved the bar into it, and it stayed there.
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'
const js = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true })
registerHooks({ resolve(s, c, n) { if (s.endsWith('.css')) return js(''); if (/\/(executeSlateOperations|uploadHeaders)$/.test(s)) return js('export default () => {}'); return n(s, c) } })
const req = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(req.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/s', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'DOMParser', 'XMLSerializer', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent', 'Event', 'CustomEvent', 'MutationObserver', 'localStorage', 'sessionStorage', 'File', 'Blob']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
globalThis.CSS = win.CSS = { escape: String }
win.matchMedia = globalThis.matchMedia = (q) => ({ matches: q.includes('599.95'), media: q, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.IS_REACT_ACT_ENVIRONMENT = false
win.innerWidth = 390; win.innerHeight = 844
const settings = { public: {} }
globalThis.__paySheetTest = { settings, userId: () => 'u1', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
globalThis.Meteor = { settings }
const { default: React } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: StyleBar } = await import('../web/app/imports/ui/components/stylebar/StyleBar.jsx')
const h = React.createElement, wait = (ms) => new Promise((r) => setTimeout(r, ms))
const box = (left, top, right, bottom) => ({ left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top })
const CANVAS = box(0, 64, 390, 770), ZOOM = box(336, 568, 378, 770)
// (bar.css, which jsdom doesn't lay out: the zoom column is hidden while a panel of the bar is open)
const waits = () => Boolean(document.querySelector('.sb-style-layer .sb-pop'))
const style = win.getComputedStyle.bind(win)
globalThis.getComputedStyle = win.getComputedStyle = (el, p) => el.matches('.slatebox-zoom-slider') ? new Proxy(style(el, p), { get: (s, k) => k === 'visibility' ? (waits() ? 'hidden' : 'visible') : typeof s[k] === 'function' ? s[k].bind(s) : s[k] }) : style(el, p)
const place = () => { const a = document.querySelector('.sb-style-anchor'); return a && { left: parseFloat(a.style.left) + CANVAS.left, top: parseFloat(a.style.top) + CANVAS.top } }
let WIDE = 350
win.Element.prototype.getBoundingClientRect = function () {
  if (this.matches('.sb-style-layer,#slateCanvas')) return CANVAS
  if (this.matches('.slatebox-zoom-slider')) return ZOOM
  if (this.matches('.sb-style-bar')) { const a = place() ?? { left: 0, top: 0 }; return box(a.left, a.top, a.left + WIDE, a.top + 52) }
  return box(0, 0, 0, 0)
}
const line = { association: { id: 'l1', parentId: 'a', childId: 'b', lineWidth: 2 }, node: { id: 'a', options: { id: 'a' } } }
async function play(rect) {
  document.body.innerHTML = '<div id="slateCanvas"><div class="slatebox-zoom-slider"></div></div><div id="r"></div>'
  const v2 = { options: { events: {} }, nodes: { allNodes: [] }, element: document.querySelector('#slateCanvas'), getAllNodes: () => [], getNode: () => null, getZoom: () => 1, capabilitiesOf: () => ({ canEdit: true }), governanceOf: () => null, worldToClient: (p) => p, panBy() {} }
  const slate = { v2, options: { id: 's' }, getSelectedLine: () => line, removeSelectedLine() {} }
  let draw; const Page = () => { const [tick, set] = React.useState(0); draw = () => set((n) => n + 1); return h(StyleBar, { slate, frame: { kind: 'line', ids: ['l1'], rect, moving: false }, editable: true, simple: true, conversation: true, tick, updateNode() {}, updateLine() {}, onAsk() {} }) }
  const root = createRoot(document.getElementById('r')); root.render(h(Page)); await wait(80); draw(); await wait(40)
  const more = () => [...document.querySelectorAll('.sb-style-bar button')].find((b) => /More/.test(b.getAttribute('aria-label') ?? b.textContent))
  const click = async () => { more().dispatchEvent(new win.MouseEvent('click', { bubbles: true })); await wait(40) }
  const at = () => { const p = place(), r = p.left + WIDE, b = p.top + 52; return { ...p, under: r > ZOOM.left && p.left < ZOOM.right && b > ZOOM.top && p.top < ZOOM.bottom } }
  const out = { before: at() }
  await click(); out.open = at(); out.panel = Boolean(document.querySelector('.sb-pop'))
  draw(); await wait(40); out.openAfterAChoice = at()
  await click(); out.closed = at(); out.panelGone = !document.querySelector('.sb-pop')
  await wait(500); out.closedHalfASecondLater = at()
  draw(); await wait(40); out.closedAndDrawnAgain = at()
  root.unmount(); await wait(20)
  return out
}
test('the rule played here is the one in the sheet', () => {
  const css = readFileSync(new URL('../web/app/imports/ui/components/stylebar/bar.css', import.meta.url), 'utf8')
  assert.match(css, /body:has\(\.sb-style-layer \.sb-pop\) :is\(\.slatebox-zoom-slider, \[data-growth-card\]\) \{ visibility: hidden; \}/)
})

for (const wide of [350, 300]) for (const [where, rect] of [['low', box(60, 640, 330, 700)], ['low, at the left', box(40, 520, 200, 690)], ['high', box(60, 200, 300, 300)]])
  test(`a line ${where}, a bar ${wide} wide: a choice in More and closing it leave the bar where it was, clear of the zoom buttons`, async () => {
    WIDE = wide
    const { panel, panelGone, before, ...later } = await play(rect)
    assert.ok(panel && panelGone, 'More opened, and closed')
    assert.equal(before.under, false)
    for (const [when, at] of Object.entries(later)) assert.deepEqual(at, before, when)
  })
