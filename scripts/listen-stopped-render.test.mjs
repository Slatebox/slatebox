// Listen to a call breaks on the slate (review of the crash guard, 2026-12-21): the call was being heard, and nobody may
// think that it still is. The real ListenButton, its guard, its line and the corner dock's place under jsdom; the session
// (useCallListening) and the bar are the test's own, so the phase and the break are its to choose.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

const imports = fileURLToPath(new URL('../web/app/imports/', import.meta.url))
const stub = (code) => ({ url: `data:text/javascript,${encodeURIComponent(code)}`, shortCircuit: true })
registerHooks({ resolve: (spec, context, next) => {
  if (spec === './useCallListening') return stub('export default () => globalThis.__call()')
  if (spec === './ListeningBar') return stub('export default () => globalThis.__bar(); export const ListeningBadge = () => null; export const useTick = () => {}')
  if (spec === './ZoomBar') return stub('export default () => globalThis.__bar()')
  if (spec === './ListenDialog') return stub('export default () => "the dialog"')
  if (spec === '../collections') return stub('export const LiveListening = { find: () => ({ fetch: () => [] }) }')
  if (/AuthManager$/.test(spec)) return stub('export default { userHasClaim: async () => false }')
  return spec.startsWith('/imports/') ? next('./' + spec.slice('/imports/'.length), { ...context, parentURL: pathToFileURL(imports + 'x.js').href }) : next(spec, context)
} })
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'MutationObserver', 'Event', 'CustomEvent']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
win.matchMedia = (media) => ({ matches: true, media, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
win.sbPage = { note() {} }
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'u1', user: () => ({ _id: 'u1', isAnonymous: false, emails: [] }), subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name) => (name === 'live.status' ? { available: true, code: 'ok' } : null),
}
let phase = 'idle'
let broken = false
globalThis.__call = () => ({ state: { phase }, carry: null, start() {} })
globalThis.__bar = () => { if (broken) throw new Error('x'); return 'listening' }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Provider } = await import('app:jotai')
const { ThemeProvider, createTheme } = await import('app:@mui/material/styles')
const theme = createTheme()
const { default: ListenButton } = await import('../enterprise/client/live/ListenButton.jsx')
const { nextSlateAskWaiting, takeNextSlateAsk } = await import('../enterprise/client/live/live-context.js')
const h = React.createElement
test.after(() => win.close())

async function mount() {
  broken = false
  const at = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(at, { onCaughtError() {} })
  const draw = () => act(async () => { root.render(h(Provider, null, h(ThemeProvider, { theme }, h('i', null, 'the slate'), h(ListenButton, { slate: { shareId: 'a1' }, canEdit: true })))); await new Promise((r) => { setTimeout(r, 10) }) })
  return { at, draw, line: () => at.querySelector('[data-live-stopped]'), end: () => act(async () => root.unmount()) }
}
const button = (at, name) => [...at.querySelectorAll('button')].find((one) => (one.getAttribute('aria-label') || one.textContent) === name)

test('a call being heard: the line says that listening stopped, and Listen again asks to start over', async () => {
  for (const heard of ['connecting', 'live', 'reconnecting']) {
    phase = heard
    const page = await mount()
    await page.draw()
    assert.match(page.at.textContent, /listening/)
    broken = true
    await page.draw()
    assert.equal(page.line()?.dataset.liveStopped, 'listening', heard)
    assert.match(page.at.textContent, /^the slateListening stopped, because something in Slatebox broke\. Nothing more from the call reaches this slate\./)
    // the page's own teardown ended the call: the part comes back with none, and its dialog is asked for
    broken = false
    phase = 'idle'
    await act(async () => button(page.at, 'Listen again').click())
    assert.ok(!page.line())
    await page.draw()
    assert.match(page.at.textContent, /the dialog/, 'and its dialog is open')
    takeNextSlateAsk()
    await page.end()
  }
})

test('no call on: the line never says that one stopped, and Try again asks for nothing', async () => {
  phase = 'ended'
  const page = await mount()
  await page.draw()
  assert.ok(!page.line())
  assert.match(page.at.textContent, /listening/, 'the ended call\'s bar')
  broken = true
  await page.draw()
  assert.equal(page.line()?.dataset.liveStopped, 'button')
  assert.doesNotMatch(page.at.textContent, /Listening stopped/)
  broken = false
  phase = 'idle'
  await act(async () => button(page.at, 'Try again').click())
  assert.ok(!page.line())
  assert.equal(nextSlateAskWaiting(), false)
  await page.end()
})
