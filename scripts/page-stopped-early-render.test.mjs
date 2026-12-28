// A page's "did not load" words (ui/common/PageStopped.jsx) are fetched after the board, and a page that stops before that, in its
// first second or with no connection at all, still says so and opens by itself. The app's own components, React and MUI under
// jsdom. A file of its own: the words, once fetched, stay for the page's life, and here each part starts without them.
// Run: node --test scripts/page-stopped-early-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

// every ask for the words, and whether the line is down for them (the real import(), refused as a browser refuses it)
let down = true
const asked = []
registerHooks({ resolve: (spec, context, next) => {
  if (!/^\.\/PageStopped$/.test(spec)) return next(spec, context)
  asked.push(down ? 'lost' : 'came')
  return down ? { url: `down:PageStopped?${asked.length}`, shortCircuit: true } : next(spec, context)
}, load: (url, context, next) => (url.startsWith('down:') ? { format: 'module', source: 'throw new TypeError("Failed to fetch")', shortCircuit: true } : next(url, context)) })

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
const idle = []
win.requestIdleCallback = (go) => idle.push(go)
win.cancelIdleCallback = (id) => { idle[id - 1] = null }
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} } }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { lazyPage } = await import('../web/app/imports/ui/common/guarded.jsx')
const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
const h = React.createElement
const wait = (ms) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })

function mount() {
  win.sbPage = { note() {} }
  const at = win.document.body.appendChild(win.document.createElement('div')), gone = []
  const root = createRoot(at, { onCaughtError: () => {}, onUncaughtError: (error) => gone.push(error) })
  return { at, gone, draw: (Page) => act(async () => root.render(h(MemoryRouter, null, h('nav', null, 'menu'), h(React.Suspense, { fallback: null }, h(Page))))), end: () => act(async () => { root.unmount(); at.remove() }) }
}
test.after(() => win.close())

test('a slate\'s page asks for the words only once a note is drawn and the browser is idle', async () => {
  const page = mount()
  const Canvas = lazyPage(async () => ({ default: () => h('div', { id: 'slateCanvas' }, h('svg')) }))
  win.slate = { v2: { nodes: { allNodes: [{}, {}] } } }
  await page.draw(Canvas)
  await wait(400)
  assert.ok(page.at.querySelector('#slateCanvas svg'), 'the canvas is drawn')
  assert.deepEqual([asked, idle.length], [[], 0], 'no note of it is')
  page.at.querySelector('#slateCanvas svg').appendChild(win.document.createElementNS('http://www.w3.org/2000/svg', 'g')).setAttribute('data-node-id', 'n1')
  await wait(200)
  assert.deepEqual([asked, idle.length], [[], 1], 'the notes are drawn; the browser is not idle yet')
  await act(async () => { idle.splice(0)[0]() })
  await wait(20)
  assert.deepEqual(asked, ['lost'], 'then, once (the line is down for them here)')
  await page.end()
  asked.length = 0
})

test('a page that stops in its first second, offline, before the words were ever fetched: it says so, and opens by itself', async () => {
  const page = mount()
  let online = false, fetches = 0
  const Page = lazyPage(async () => { fetches += 1; if (!online) throw new TypeError('Failed to fetch'); return { default: () => h('b', null, 'projects') } })
  Object.defineProperty(win.navigator, 'onLine', { get: () => online, configurable: true })
  await page.draw(Page)
  await wait(50)
  // the line that is here with the app says it until the words can come
  assert.match(page.at.textContent, /^menuThis page did not load\. Check your connection, then try again\./)
  assert.deepEqual([page.gone.length, asked[0]], [0, 'lost'], 'asked for at once')
  await wait(2300)
  assert.ok(asked.length > 1 && asked.every((one) => one === 'lost'), 'and again while it is down')
  assert.match(page.at.textContent, /This page did not load/, 'never an empty page')
  online = true; down = false
  await act(async () => win.dispatchEvent(new win.Event('online')))
  // nobody presses anything
  for (let i = 0; i < 80 && !/projects/.test(page.at.textContent); i += 1) await wait(100)
  assert.equal(page.at.textContent, 'menuprojects')
  assert.ok(fetches > 1 && !page.gone.length)
  await page.end()
})
