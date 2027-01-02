// The bar of a selected line (ui/components/stylebar/LineBar.jsx), rendered with the app's own React under jsdom: a label is
// sent a moment after the last key, and never dropped because a slider moved, another line was chosen, the bar or the page went
// (2027-01-02: label, bend and thickness shared one timer, and a slider moved within 0.4 s took the label with it).
// Run: node --test scripts/line-label-typed.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { LEAVING } from '../web/app/imports/api/common/leave-save.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/demo', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'sessionStorage', 'localStorage'])
  Object.defineProperty(globalThis, k, { value: k === 'window' ? win : win[k], configurable: true, writable: true })
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
win.matchMedia = globalThis.matchMedia = (media) => ({ matches: false, media, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { Provider, createStore } = await import('app:jotai')
const { default: LineBar } = await import('../web/app/imports/ui/components/stylebar/LineBar.jsx')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const wait = (ms) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
const lineOf = (id) => ({ association: { id, parentId: 'a', childId: 'b', lineWidth: 2, lineCurviness: 0.5 }, node: { id: 'a', options: { id: 'a' } } })
let host, layer, root, sent
// what the bar sends, as { line, property: value }
const show = (id) => act(async () => {
  const line = lineOf(id)
  const sendLine = (pkg) => sent.push({ line: id, ...Object.fromEntries(Object.entries({ label: undefined, lineWidth: undefined, lineCurviness: undefined }).map(([k]) => [k, find(pkg, k)]).filter(([, v]) => v !== undefined)) })
  root.render(h(Provider, { store: createStore() }, h(LineBar, { slate: { options: { id: 's' } }, line, mode: 'full', sendLine, layer, barRef: { current: null }, noteRect: { left: 0, top: 0, width: 10, height: 10, right: 10, bottom: 10 } })))
})
// the value of `name` in a package: { prop: name, val } or { name: value }
function find(value, name) {
  if (!value || typeof value !== 'object') return undefined
  if (value.prop === name) return value.val
  if (Object.hasOwn(value, name)) return value[name]
  for (const inner of Object.values(value)) { const hit = find(inner, name); if (hit !== undefined) return hit }
  return undefined
}
const everywhere = (selector) => [...document.querySelectorAll(selector)]
const press = (label) => act(async () => { everywhere('button').find((b) => (b.getAttribute('aria-label') ?? b.textContent).startsWith(label)).click() })
const set = (input, value) => act(async () => {
  Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(input, value)
  input.dispatchEvent(new win.Event('input', { bubbles: true }))
})
const typeLabel = async (value) => { if (!everywhere('input[type=text]').length) await press('Label'); await set(everywhere('input[type=text]')[0], value) }
const labels = () => sent.filter((s) => 'label' in s).map((s) => [s.line, s.label])

beforeEach(() => {
  sent = []
  host = document.createElement('div')
  layer = document.createElement('div')
  document.body.append(host, layer)
  root = createRoot(host)
})
afterEach(async () => { await act(async () => { root.unmount() }); host.remove(); layer.remove() })

test('a label is sent once the keys are quiet, and only the last of it', async () => {
  await show('l1')
  await typeLabel('H')
  await typeLabel('HTTPS')
  assert.deepEqual(labels(), [])
  await wait(450)
  assert.deepEqual(labels(), [['l1', 'HTTPS']])
})

test('a slider moved right after typing takes nothing with it, and neither does the other slider', async () => {
  await show('l1')
  await typeLabel('HTTPS')
  await press('More')
  await set(everywhere('input[aria-label="How much it bends"]')[0], '0.8')
  await set(everywhere('input[aria-label="Exact thickness"]')[0], '9')
  await wait(450)
  assert.deepEqual(labels(), [['l1', 'HTTPS']])
  assert.deepEqual(sent.filter((s) => 'lineCurviness' in s).map((s) => s.lineCurviness), [0.8])
  assert.deepEqual(sent.filter((s) => 'lineWidth' in s).map((s) => s.lineWidth), [9])
})

test('another line chosen and typed on at once: each line gets its own label', async () => {
  await show('l1')
  await typeLabel('First')
  await show('l2')
  await typeLabel('Second')
  await wait(450)
  assert.deepEqual(labels(), [['l1', 'First'], ['l2', 'Second']])
})

test('the bar goes, or the page: the label goes first, and only once', async () => {
  await show('l1')
  await typeLabel('Kept')
  await act(async () => { win.dispatchEvent(new win.Event(LEAVING)) })
  assert.deepEqual(labels(), [['l1', 'Kept']])
  await typeLabel('Kept too')
  await act(async () => { root.render(null) })
  assert.deepEqual(labels(), [['l1', 'Kept'], ['l1', 'Kept too']])
  await wait(450)
  assert.equal(labels().length, 2)
})

test('Done and Remove label say it at once, and nothing comes after', async () => {
  await show('l1')
  await typeLabel('Done now')
  await press('Done')
  assert.deepEqual(labels(), [['l1', 'Done now']])
  await wait(450)
  assert.equal(labels().length, 1)
})
