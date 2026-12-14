// "Make your own slate" on an untouched ready-made board, rendered (the app's own JSX, React and MUI, under jsdom): its
// words, the one link to the start page, Not now and Escape reaching the card's handlers, and no press before it is armed.
// Run: node --test scripts/own-slate-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/board1', pretendToBeVisual: true })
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
const { default: OwnSlateView } = await import('../web/app/imports/ui/components/OwnSlateView.jsx')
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

test('the card: its words, one link to the start page, Not now; each reaches its handler', async () => {
  const log = []
  const { host, done } = await mount(h(OwnSlateView, { armed: true, onGo: (e) => { e.preventDefault(); log.push('go') }, onDismiss: () => log.push('dismiss') }))
  const card = host.querySelector('[data-own-slate-card]')
  assert.equal(card.getAttribute('role'), 'region')
  assert.equal(card.getAttribute('aria-label'), 'Make your own slate')
  assert.equal(card.querySelector('h2').textContent, 'Make one of your own')
  assert.match(card.textContent, /Say what you need, and the agent builds a slate for you\. Free\./)
  assert.doesNotMatch(card.textContent, /\bAI\b/)
  const go = host.querySelector('[data-own-slate-go]')
  assert.equal(go.textContent, 'Make your own slate')
  assert.equal(go.getAttribute('href'), '/new?again=1')
  assert.equal(host.querySelectorAll('a, button').length, 2, 'one step and Not now, nothing else')
  assert.equal(host.querySelector('[data-own-slate-dismiss]').getAttribute('aria-label'), 'Not now')
  await click(go)
  await click(host.querySelector('[data-own-slate-dismiss]'))
  assert.deepEqual(log, ['go', 'dismiss'])
  await done()
})

test('Escape puts it away; until armed it is marked so (no press lands as it slides in)', async () => {
  const log = []
  const { host, rerender, done } = await mount(h(OwnSlateView, { armed: false, onDismiss: () => log.push('dismiss') }))
  const card = host.querySelector('[data-own-slate-card]')
  assert.equal(card.hasAttribute('data-own-slate-armed'), false)
  await act(async () => { card.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })) })
  assert.deepEqual(log, ['dismiss'])
  await rerender(h(OwnSlateView, { armed: true, onDismiss: () => log.push('dismiss') }))
  assert.equal(host.querySelector('[data-own-slate-card]').hasAttribute('data-own-slate-armed'), true)
  await done()
})
