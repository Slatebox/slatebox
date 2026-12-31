// "How did you hear about Slatebox?" on a slate, rendered: the app's own FoundUsCard, React and MUI under jsdom. It waits
// until the new account has made something there and has paused, and never stands beside another card of the corner (TEST,
// 2026-12-28: it came a second after the first slate, on top of "Bring a teammate").
// Run: node --test scripts/found-us-turn-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import { createRequire } from 'node:module'
import test, { mock } from 'node:test'
import assert from 'node:assert/strict'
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
let clock = 1_800_000_000_000 // an hour on for each test, so a key of the last one is long past
const calls = []
let guest = false, tipsOn = false, ticket = null
globalThis.__paySheetTest = {
  settings: { public: { growth: { on: true }, get personalizedTips() { return tipsOn } } }, userId: () => 'm1', user: () => ({ _id: 'm1', isAnonymous: guest, ...(!guest && { foundUsAsk: 'due' }) }),
  subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, input) => { calls.push([name, input?.step ?? input]); return /tips/.test(name) ? ticket : true },
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { createStore, Provider } = await import('app:jotai')
const { BrowserRouter } = await import('../web/app/imports/ui/router.js')
const { default: FoundUsCard } = await import('../web/app/imports/ui/components/FoundUsCard.jsx')
const { CornerDockItem } = await import('../web/app/imports/ui/components/CanvasCornerDock.jsx')
const { markKeptChange, markOwnChange, markOwnUse } = await import('../web/app/imports/ui/common/ownChange.mjs')
const { markTeammateKept } = await import('../web/app/imports/api/common/teammate-nudge.mjs')
const { markAgentKept } = await import('../web/app/imports/ui/components/GuestSaveNudge.jsx')
const h = React.createElement

const pass = async (ms) => { for (let gone = 0; gone < ms; gone += 250) await act(async () => { mock.timers.tick(250) }) }
const card = () => document.querySelector('[data-found-us-card]')
async function open(path, beside = () => null, stored = {}, first = () => {}) {
  localStorage.clear(); calls.length = 0
  for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value)
  win.history.replaceState(null, '', path)
  mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'], now: clock += 3_600_000 })
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host), store = createStore()
  first(store)
  const draw = (other) => act(async () => { root.render(h(Provider, { store }, h(BrowserRouter, null, other, h(FoundUsCard)))) })
  await draw(beside())
  return { draw, store, done: async () => { await act(async () => root.unmount()); host.remove(); mock.timers.reset() } }
}
const tips = () => document.querySelector('[data-signup-tips]')
const shown = (el) => { for (let at = el; at && at !== document.body; at = at.parentElement) if (getComputedStyle(at).display === 'none') return false; return Boolean(el) }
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

test('a Keep or a second ask counts, and so it does once the page is opened again', async () => {
  const first = await open('/canvas/kept')
  await act(async () => markAgentKept('kept'))
  await pass(FOUND_US_PAUSE_MS + 3000)
  assert.ok(card())
  await first.done()
  // (this page remembers only the last slate, so another one between: the tab's own mark says it)
  const other = await open('/canvas/other')
  await act(async () => markAgentKept('other'))
  await pass(FOUND_US_PAUSE_MS + 3000)
  await other.done()
  const second = await open('/canvas/kept')
  await pass(FOUND_US_PAUSE_MS + 3000)
  assert.ok(card())
  await second.done()
})

test('a board built from the start talk, which nobody has touched: no question, now or when it is opened again', async () => {
  // Canvas.jsx startBuilt marks it for "Bring a teammate"; the talk builds by itself after a moment
  const first = await open('/canvas/built')
  await act(async () => markTeammateKept('built'))
  await pass(120_000)
  assert.ok(!card() && !calls.length, 'they still look at it')
  await first.done()
  const again = await open('/canvas/built', () => null, { 'slatebox:teammate-kept:built': '1800000000000' })
  await pass(120_000)
  assert.ok(!card() && !calls.length)
  await again.done()
})

test('it waits while another card is up, and once up it is not pushed away by the next', async () => {
  const { draw, done } = await open('/canvas/beside', teammate)
  await act(async () => markOwnChange('beside'))
  await pass(FOUND_US_PAUSE_MS + 5000)
  assert.ok(document.querySelector('[data-other]'))
  assert.ok(!card(), 'one card at a time')
  await draw(null)
  await pass(3000)
  assert.ok(card(), 'its turn once the other has gone')
  await draw(teammate())
  await pass(3000)
  assert.ok(shown(card()) && !shown(document.querySelector('[data-other]')), 'Bring a teammate waits behind the question')
  await done()
})

test('what an agent made for them and saved by itself is nothing they made; Share or a download of it is', async () => {
  const { nudgeSeenKey } = await import('../web/app/imports/api/common/guest-save.mjs')
  const { done } = await open('/canvas/landed', () => null, { [nudgeSeenKey('landed')]: '2026-12-28' }) // (the save card came by itself)
  await act(async () => markKeptChange('landed', { landed: true, revisions: [3] }))
  await pass(120_000)
  assert.ok(!card() && !calls.length, 'they still look at it')
  await act(async () => markOwnUse('landed'))
  await pass(FOUND_US_PAUSE_MS + 3000)
  assert.ok(card())
  await done()
})

test('it waits on every page while people join by phone or somebody presents, also when it is up already', async () => {
  const { openRoom, presentersOnScreen } = await import('../web/app/imports/ui/jotai/atoms.js')
  for (const [path, set] of [['/library', (store, on) => store.set(openRoom, on ? 'room1' : null)], ['/library', (store, on) => store.set(presentersOnScreen, on ? 1 : 0)]]) {
    const before = await open(path, () => null, {}, (store) => set(store, true))
    await pass(30_000)
    assert.ok(!card() && !calls.length, 'the class sees this screen')
    await act(async () => set(before.store, false))
    await pass(3000)
    assert.ok(card(), 'its turn once that is over')
    await act(async () => set(before.store, true))
    assert.ok(!card(), 'and out of the way when it starts again')
    await act(async () => set(before.store, false))
    assert.ok(card(), 'not lost: it is asked once')
    await before.done()
  }
  const { foundUsHeldOn } = await import('../web/app/imports/api/common/found-us.mjs')
  assert.equal(foundUsHeldOn('/teach'), true)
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
})

test('it never comes while they type, also when they write to the agent and save nothing', async () => {
  const { done } = await open('/canvas/typing')
  const field = document.body.appendChild(document.createElement('textarea'))
  await act(async () => markOwnChange('typing'))
  // a key every 3 seconds, longer than hands.mjs calls busy, for a minute
  for (let k = 0; k < 20; k++) { await act(async () => { field.dispatchEvent(new win.Event('keydown', { bubbles: true })) }); await pass(3000) }
  assert.ok(!card() && !calls.length, 'not over what they write')
  await pass(FOUND_US_PAUSE_MS + 2000)
  assert.ok(card(), 'once they have stopped')
  field.remove(); await done()
  // and where nothing else holds it back
  const other = await open('/library')
  for (let k = 0; k < 20; k++) { await act(async () => { win.dispatchEvent(new win.Event('keydown')) }); await pass(500) }
  assert.ok(!card() && !calls.length)
  await pass(4000)
  assert.ok(card())
  await other.done()
})

test('it never comes under a press that is held: a long drag, a resize', async () => {
  const { done } = await open('/canvas/pressed')
  await act(async () => markOwnChange('pressed'))
  await act(async () => { win.dispatchEvent(new win.Event('pointerdown')) })
  await pass(60_000)
  assert.ok(!card() && !calls.length, 'not while they hold it')
  await act(async () => { win.dispatchEvent(new win.Event('pointerup')) })
  await pass(FOUND_US_PAUSE_MS + 2000)
  assert.ok(card(), 'once they have let go')
  await done()
})

test('a dialog in front of it: not shown, and not counted as shown', async () => {
  const { done } = await open('/canvas/dialog')
  const dialog = document.body.appendChild(document.createElement('div'))
  dialog.className = 'MuiDialog-root'
  dialog.innerHTML = '<div role="dialog" aria-modal="true">Share</div>'
  await act(async () => markOwnChange('dialog'))
  await pass(FOUND_US_PAUSE_MS + 5000)
  assert.deepEqual(calls, [], 'still due')
  dialog.remove()
  await pass(3000)
  assert.ok(shown(card()))
  await done()
})

test('the sign-up tips keep the same turn, and their place once they are up', async () => {
  tipsOn = true; ticket = 'confirm'
  const { draw, done } = await open('/canvas/tips')
  await pass(60_000)
  assert.ok(!tips() && !calls.length, 'nothing made yet')
  await act(async () => markOwnChange('tips'))
  await pass(FOUND_US_PAUSE_MS + 3000)
  assert.ok(shown(tips()))
  await draw(teammate())
  await pass(3000)
  assert.ok(shown(tips()) && !shown(document.querySelector('[data-other]')), 'Bring a teammate waits behind the tips')
  await done()
  tipsOn = false
})

test('no tips to offer this person: the question comes, without waiting for another change', async () => {
  tipsOn = true; ticket = null
  const { done } = await open('/canvas/notips')
  await act(async () => markOwnChange('notips'))
  await pass(FOUND_US_PAUSE_MS + 5000)
  assert.ok(!tips() && shown(card()))
  await done()
  tipsOn = false
})

test('what they made as a guest counts once the account is there', async () => {
  guest = true
  const { draw, done } = await open('/canvas/saved')
  await act(async () => markOwnChange('saved'))
  await pass(FOUND_US_PAUSE_MS + 5000)
  assert.ok(!card() && !calls.length, 'a guest is never asked')
  guest = false
  await draw(null)
  await pass(3000)
  assert.ok(shown(card()))
  await done()
})
