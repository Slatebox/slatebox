// The names a screen reader hears in the canvas's Add menu (ui/components/node/QuickNodeActions.jsx), rendered with the app's own
// React under jsdom: the words a person sees, never a name from the code (2027-01-02: "stickyNote", "rlarrow",
// "Slatebox - quickly add a node"). Run: node --test scripts/add-menu-names.test.mjs
import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/demo', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'Event', 'MouseEvent', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'sessionStorage', 'localStorage'])
  Object.defineProperty(globalThis, k, { value: k === 'window' ? win : win[k], configurable: true, writable: true })
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
win.matchMedia = globalThis.matchMedia = (media) => ({ matches: false, media, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { Provider, createStore } = await import('app:jotai')
const { default: QuickNodeActions } = await import('../web/app/imports/ui/components/node/QuickNodeActions.jsx')
const { default: defaultShapes } = await import('../web/app/imports/ui/components/node/defaultShapes.js')
const h = React.createElement
const root = createRoot(document.body.appendChild(document.createElement('div')))
after(() => act(async () => root.unmount()))
const dial = () => document.querySelector('.sb-add-dock')
const show = (props) => act(async () => { root.render(h(Provider, { store: createStore() }, h(QuickNodeActions, { slate: { nodes: { allNodes: [] } }, onNodeCreated() {}, onDraw() {}, ...props }))) })

test('the + and the shapes have the names a person would say', async () => {
  await show({})
  const plus = dial().querySelector('button')
  assert.equal(plus.getAttribute('aria-label'), 'Add to the slate')
  await act(async () => plus.click())
  const shapes = [...dial().querySelectorAll('[role=group][aria-label=Shapes] button')].map((button) => button.getAttribute('aria-label'))
  assert.ok(shapes.includes('Sticky Note') && shapes.includes('Right & Left Arrow'), shapes.join(', '))
  assert.deepEqual(shapes.filter((name) => !defaultShapes.some((shape) => shape.name === name)), [])
})

test('for somebody who may only comment', async () => {
  await show({ commentAccessOnly: true, onStartComment() {} })
  // (a button of its own in the same corner, AddCommentButton.jsx, and no menu)
  assert.equal(dial().getAttribute('aria-label'), 'Add Comment')
})

test("the shapes of a note's own menu have names (they had none)", () => {
  const source = readFileSync(new URL('../web/app/imports/ui/components/node/NodeShape.jsx', import.meta.url), 'utf8')
  const row = source.slice(source.indexOf('{defaultShapes.map((s) => ('))
  assert.match(row.slice(0, row.indexOf('onClick')), /aria-label=\{s\.name\}/)
})
