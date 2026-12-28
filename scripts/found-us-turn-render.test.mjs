// "How did you hear about Slatebox?" on a slate, rendered: the app's own FoundUsCard, React and MUI under jsdom. It waits
// until the new account has made something there and has paused, and never stands beside another card of the corner (TEST,
// 2026-12-28: it came a second after the first slate, on top of "Bring a teammate").
// Run: node --test scripts/found-us-turn-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import { createRequire } from 'node:module'
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { FOUND_US_PAUSE_MS, foundUsSlate, foundUsWaits } from '../web/app/imports/api/common/found-us.mjs'
import { GROWTH_CARDS, visibleCards } from '../web/app/imports/api/common/corner-dock.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/share1', pretendToBeVisual: true })
const win = dom.window
for (const k of ['window', 'document', 'navigator', 'location', 'history', 'localStorage', 'sessionStorage', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'MutationObserver', 'CustomEvent', 'Event', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? win : win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: /min-width/.test(query), media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
const calls = []
globalThis.__paySheetTest = {
  settings: { public: { growth: { on: true } } }, userId: () => 'm1', user: () => ({ _id: 'm1', isAnonymous: false, foundUsAsk: 'due' }),
  subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, input) => { calls.push([name, input?.step]); return true },
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { createStore, Provider } = await import('app:jotai')
const { BrowserRouter } = await import('../web/app/imports/ui/router.js')
const { default: FoundUsCard } = await import('../web/app/imports/ui/components/FoundUsCard.jsx')
const { CornerDockItem } = await import('../web/app/imports/ui/components/CanvasCornerDock.jsx')
const { markOwnChange } = await import('../web/app/imports/ui/common/ownChange.mjs')
const { markTeammateKept } = await import('../web/app/imports/api/common/teammate-nudge.mjs')
const h = React.createElement

const pass = async (ms) => { for (let gone = 0; gone < ms; gone += 250) await act(async () => { mock.timers.tick(250) }) }
const card = () => document.querySelector('[data-found-us-card]')
async function open(path, beside = () => null, stored = {}) {
  localStorage.clear(); calls.length = 0
  for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value)
  win.history.replaceState(null, '', path)
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: 1_800_000_000_000 })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  const draw = (other) => act(async () => { root.render(h(Provider, { store: createStore() }, h(BrowserRouter, null, other, h(FoundUsCard)))) })
  await draw(beside())
  return { draw, done: async () => { await act(async () => root.unmount()); host.remove(); mock.timers.reset() } }
}
const teammate = () => h(CornerDockItem, { order: 15, growth: 'teammate', fallback: { position: 'fixed' } }, h('p', { 'data-other': '' }, 'Bring a teammate'))

test('on a slate it waits for the first change of theirs, and for a pause after the last one', async () => {
  const { done } = await open('/canvas/share1')
  await pass(120_000)
  assert.ok(!card(), 'two minutes over a slate they changed nothing on: no question')
  assert.deepEqual(calls, [], 'and it is still due')
  await act(async () => markOwnChange('another'))
  await pass(30_000)
  assert.ok(!card(), 'a change on another slate is not one here')
  await act(async () => markOwnChange('share1'))
  await pass(FOUND_US_PAUSE_MS - 1000)
  await act(async () => markOwnChange('share1'))
  await pass(FOUND_US_PAUSE_MS - 1000)
  assert.ok(!card(), 'not while they work')
  await pass(4000)
  assert.ok(card(), 'then it asks')
  await done()
})

test("an agent's work kept on the slate counts, on the page and after a reload", async () => {
  const first = await open('/canvas/share1')
  await act(async () => markTeammateKept('share1'))
  await pass(FOUND_US_PAUSE_MS + 3000)
  assert.ok(card())
  await first.done()
  // the page opened again: only the mark in the browser's storage says so
  const second = await open('/canvas/share2', () => null, { 'slatebox:teammate-kept:share2': '1800000000000' })
  await pass(FOUND_US_PAUSE_MS + 3000)
  assert.ok(card())
  await second.done()
})

test('it waits while another card is up, and once up it is not pushed away by the next', async () => {
  const { draw, done } = await open('/canvas/share1', teammate)
  await act(async () => markOwnChange('share1'))
  await pass(FOUND_US_PAUSE_MS + 5000)
  assert.ok(document.querySelector('[data-other]'))
  assert.ok(!card(), 'one card at a time')
  await draw(null)
  await pass(3000)
  assert.ok(card(), 'its turn once the other has gone')
  await draw(teammate())
  await pass(3000)
  const shown = (el) => { for (let at = el; at && at !== document.body; at = at.parentElement) if (getComputedStyle(at).display === 'none') return false; return true }
  assert.ok(shown(card()) && !shown(document.querySelector('[data-other]')), 'Bring a teammate waits behind the question')
  await done()
})

test('off the canvas it comes as before, and the rule reads as plain data', async () => {
  const { done } = await open('/library')
  await pass(3000)
  assert.ok(card())
  await done()
  assert.equal(foundUsSlate('/canvas/aB3?x=1'), 'aB3')
  assert.equal(foundUsWaits({ pathname: '/library', cards: ['teammate'] }), false)
  assert.equal(foundUsWaits({ pathname: '/canvas/a' }), true)
  assert.equal(foundUsWaits({ pathname: '/canvas/a', madeOn: 'a', cards: ['foundUs'] }), false)
  assert.equal(foundUsWaits({ pathname: '/canvas/a', madeOn: 'a', cards: ['teammate'] }), true)
  assert.equal(foundUsWaits({ pathname: '/canvas/b', madeOn: 'a' }), true)
  assert.ok(GROWTH_CARDS.indexOf('foundUs') < GROWTH_CARDS.indexOf('teammate'))
  assert.deepEqual(visibleCards({ cards: ['teammate', 'foundUs'] }), ['foundUs'])
  // the sign-up tips stand in the same place, so they keep the same turn
  assert.match(readFileSync(new URL('../web/app/imports/ui/components/SignupTips.jsx', import.meta.url), 'utf8'), /personalizedTips && turn && foundUsCardDue/)
})
