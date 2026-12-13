// "Keep what you made here", rendered (the app's own JSX, React and MUI, under jsdom): the words and buttons for each
// state, Keep / Start / Not now / Escape reaching the canvas's handlers, and the arrival line on a shared slate (a status
// line with a close button, never a dialog).
// Run: node --test scripts/joiner-keep-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'KeyboardEvent']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.__paySheetTest = { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }

const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: JoinerKeepView } = await import('../web/app/imports/ui/components/JoinerKeepView.jsx')
const { default: SharedArrivalLine } = await import('../web/app/imports/ui/components/SharedArrivalLine.jsx')
const h = React.createElement
globalThis.IS_REACT_ACT_ENVIRONMENT = true

async function mount(node) {
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(node) })
  return { host, rerender: async (next) => act(async () => { root.render(next) }), done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const click = async (el) => {
  assert.ok(el, 'a button to click')
  await act(async () => { el.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true })) })
}
const calls = () => {
  const log = []
  const fn = (name) => (event) => { event?.preventDefault?.(); log.push(name) }
  return { log, onKeep: fn('keep'), onStart: fn('start'), onSave: fn('save'), onDismiss: fn('dismiss') }
}

test('edit, where the server lets them keep it: Keep this slate first, Start your own slate beside it', async () => {
  const c = calls()
  const { host, done } = await mount(h(JoinerKeepView, { moment: 'edit', canKeep: true, armed: true, ...c }))
  const card = host.querySelector('[data-joiner-keep-card="edit"]')
  assert.ok(card)
  assert.equal(card.getAttribute('role'), 'region')
  assert.equal(card.getAttribute('aria-label'), 'Keep this slate in My slates')
  assert.equal(card.querySelector('h2').textContent, 'Keep what you made here')
  assert.match(card.textContent, /Save this slate to My slates and come back to it\. Free\./)
  assert.equal(host.querySelector('[data-joiner-keep-keep]').textContent, 'Keep this slate')
  const start = host.querySelector('[data-joiner-keep-start]')
  assert.equal(start.getAttribute('href'), '/new?ref=shared-join&from=edit')
  await click(host.querySelector('[data-joiner-keep-keep]'))
  await click(start)
  await click(host.querySelector('[data-joiner-keep-dismiss]'))
  assert.deepEqual(c.log, ['keep', 'start', 'dismiss'])
  await done()
})

test('live, nothing to keep: a slate of their own only (no Keep button), Escape puts it away', async () => {
  const c = calls()
  const { host, done } = await mount(h(JoinerKeepView, { moment: 'live', canKeep: false, armed: true, ...c }))
  assert.equal(host.querySelector('h2').textContent, 'Start a slate of your own')
  assert.equal(host.querySelector('[data-joiner-keep-keep]'), null)
  assert.equal(host.querySelector('[data-joiner-keep-start]').getAttribute('href'), '/new?ref=shared-join&from=live')
  await act(async () => { host.querySelector('[data-joiner-keep-card]').dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  assert.deepEqual(c.log, ['dismiss'])
  await done()
})

test('keeping, kept, gone: the button waits; kept says so and asks for an account; gone offers Start only', async () => {
  const c = calls()
  const { host, rerender, done } = await mount(h(JoinerKeepView, { moment: 'edit', canKeep: true, status: 'keeping', armed: true, ...c }))
  assert.equal(host.querySelector('[data-joiner-keep-keep]').textContent, 'Keeping…')
  assert.ok(host.querySelector('[data-joiner-keep-keep]').disabled)
  await rerender(h(JoinerKeepView, { moment: 'edit', canKeep: true, status: 'kept', armed: true, ...c }))
  assert.equal(host.querySelector('h2').textContent, 'Saved to My slates')
  assert.equal(host.querySelector('[role=status]').textContent, 'Create a free account so it is there on any device.')
  assert.equal(host.querySelector('[data-joiner-keep-keep]'), null)
  await click(host.querySelector('[data-joiner-keep-save]'))
  assert.equal(host.querySelector('[data-joiner-keep-open]').getAttribute('href'), '/')
  assert.deepEqual(c.log, ['save'])
  await rerender(h(JoinerKeepView, { moment: 'edit', canKeep: true, status: 'gone', message: 'This invitation can no longer be kept.', armed: true, ...c }))
  assert.equal(host.querySelector('[data-joiner-keep-keep]'), null)
  assert.equal(host.querySelector('[role=alert]').textContent, 'This invitation can no longer be kept.')
  assert.ok(host.querySelector('[data-joiner-keep-start]'))
  await done()
})

test('not armed yet: marked so (no press lands as it slides in); armed once the canvas says so', async () => {
  const { host, rerender, done } = await mount(h(JoinerKeepView, { moment: 'edit', canKeep: true, armed: false }))
  assert.equal(host.querySelector('[data-joiner-keep-card]').hasAttribute('data-joiner-keep-armed'), false)
  await rerender(h(JoinerKeepView, { moment: 'edit', canKeep: true, armed: true }))
  assert.equal(host.querySelector('[data-joiner-keep-card]').hasAttribute('data-joiner-keep-armed'), true)
  await done()
})

test('the arrival line: a status line with the words and a close button; no dialog in the page', async () => {
  let closed = 0
  const { host, done } = await mount(h(SharedArrivalLine, { line: 'You can view this slate, shared by Mara Ruiz.', onDone: () => { closed++ } }))
  const line = host.querySelector('[data-shared-arrival]')
  assert.equal(line.getAttribute('role'), 'status')
  assert.equal(line.getAttribute('aria-live'), 'polite')
  assert.match(line.textContent, /You can view this slate, shared by Mara Ruiz\./)
  assert.equal(document.querySelector('.MuiDialog-root, [role="dialog"]'), null)
  await click(line.querySelector('button[aria-label="Close"]'))
  assert.equal(closed, 1)
  await done()
})
