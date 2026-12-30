// The real chart and user directory in React. All method replies are local fixtures.
import './pay-sheet-render-hooks.mjs'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const app = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = app('jsdom')
const dom = new JSDOM('<!doctype html><main></main>', { url: 'http://localhost/admin', pretendToBeVisual: true })
for (const key of ['window', 'document', 'navigator', 'HTMLElement', 'HTMLInputElement', 'Element', 'Node',
  'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver',
  'Event', 'KeyboardEvent', 'MouseEvent', 'FocusEvent']) {
  Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
}
window.matchMedia = media => ({ media, matches: false, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const calls = []
let owner = 'director'
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => owner,
  call: (method, options) => new Promise(resolve => calls.push({ method, options, resolve })),
}
const { default: React, act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { Timeline } = await import('../web/app/imports/ui/pages/admin/AdminCharts.jsx')
const { default: Directory } = await import('../web/app/imports/ui/pages/admin/UserDirectory.jsx')
const root = createRoot(document.querySelector('main'))
after(async () => {
  await act(async () => root.unmount())
  dom.window.close()
})
const show = (component, props) => act(async () => root.render(React.createElement(component, props)))
const $ = selector => document.querySelector(selector)
const button = name => Array.from(document.querySelectorAll('button')).find(el => el.textContent === name)
const click = name => act(async () => button(name).click())
const key = code => act(async () => {
  $('[role="slider"]').dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: code }))
})

test('a stacked day announces the total and opens the selected day by keyboard or button', async () => {
  const opened = []
  const points = [
    { detail: 'Dec 29, 2026', label: 'Dec 29', value: 1 },
    { detail: 'Dec 30, 2026', label: 'Dec 30', value: 10, apart: 21, total: 31 },
  ]
  const props = { title: 'Daily signups', unit: 'accounts', points }
  await show(Timeline, props)
  assert.equal(button('View users'), undefined, 'other timelines have no directory action')
  await show(Timeline, { ...props, onInspect: point => opened.push(point) })
  const current = () => $('[role="slider"]').getAttribute('aria-valuetext')
  assert.match(current(), /31 accounts/)
  await key('ArrowLeft')
  assert.match(current(), /Dec 29, 2026 · 1 account$/)
  await key('Enter')
  await key('End')
  await click('View users')
  assert.deepEqual(opened, [points[0], points[1]])
  assert.equal(calls.length, 0)
})

test('the directory clears old rows, drops late and cross-account replies, and fails closed on denial', async () => {
  const reply = (i, value) => act(async () => calls[i].resolve(value))
  const row = (firstName) => ({
    counts: { all: 2, verified: 1, unverified: 0, test: 1 }, page: 0, pageSize: 20,
    rows: [{ _id: 'one', profile: { firstName }, kind: 'verified', emails: [] }],
  })
  await show(Directory, { initialDay: '2026-12-30', initialKind: 'verified', onClose() {} })
  assert.deepEqual(calls[0].options, { search: '', day: '2026-12-30', directory: true, kind: 'verified', page: 0 })
  await reply(0, row('River'))
  assert.match($('li').textContent, /River/)
  await click('All (2)')
  assert.equal($('li'), null)
  await click('Show all dates')
  assert.equal(calls[2].options.day, '')
  assert.equal(calls[2].options.kind, 'all')
  await reply(2, row('Brook'))
  await reply(1, row('Late'))
  assert.match($('li').textContent, /Brook/)
  assert.doesNotMatch(document.body.textContent, /River|Late/)
  await click('Search')
  await reply(3, null)
  assert.equal($('li'), null)
  assert.match($('[role="alert"]').textContent, /admin access/)
  await click('Retry')
  owner = 'different-person'
  await reply(4, row('Wrong'))
  assert.equal($('li'), null)
  assert.ok(calls.every(({ method }) => method === 'users.search'))
})
