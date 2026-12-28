// Versions › Changes, page after page by keyboard: Show more keeps the keyboard while it asks, asks once however often it is
// pressed, and hands the keyboard to the list with the last page. A disabled button drops it out of the window, and an
// Escape pressed then does not close it. The real list under jsdom; the server is a stand-in.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/x', pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'MouseEvent', 'Event'])
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const asked = []
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'dana', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: (name, input) => new Promise((resolve) => { asked.push({ name, input, resolve }) }),
}
const { default: React, act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: BoardChanges } = await import('../web/app/imports/ui/components/slate/BoardChanges.jsx')

const at = new Date().toISOString()
const rows = (from, to) => Array.from({ length: to - from }, (_, i) => ({ changeId: `c${from + i}`, at, who: 'You', text: `You moved “Card ${from + i}” from To do to Doing`, noteId: `card-${from + i}`, here: true }))

test('Show more keeps the keyboard while it asks and asks once; the last page hands it to the list', async (t) => {
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  await act(async () => root.render(React.createElement(BoardChanges, { shareId: 's', first: { changes: rows(0, 50), total: 120, since: at }, onRefused() {}, onShow() {} })))
  const more = () => [...host.querySelectorAll('button')].find((b) => b.textContent === 'Show more')
  const press = () => act(async () => more().dispatchEvent(new win.MouseEvent('click', { bubbles: true })))
  const answer = (from, to) => act(async () => asked.at(-1).resolve({ changes: rows(from, to), changeCount: 120, changesSince: at }))

  more().focus()
  await press()
  assert.equal(more().disabled, false, 'a disabled button loses the keyboard')
  assert.equal(more().getAttribute('aria-disabled'), 'true')
  await press()
  assert.deepEqual(asked.map(({ input }) => input.skip), [50], 'asked once')
  await answer(50, 100)
  assert.equal(host.querySelectorAll('[data-board-change]').length, 100)
  assert.ok(document.activeElement === more(), 'the keyboard is still on Show more')
  assert.equal(more().getAttribute('aria-disabled'), null)

  await press()
  await answer(100, 120)
  assert.equal(host.querySelectorAll('[data-board-change]').length, 120)
  assert.ok(!more(), 'nothing more to show')
  assert.ok(document.activeElement === host.querySelector('[data-testid="board-changes"]'), 'the keyboard is on the list')
})

test('the keyboard went elsewhere while the last page loads: it stays there', async (t) => {
  const close = document.body.appendChild(document.createElement('button')), host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  t.after(async () => { await act(async () => root.unmount()); host.remove(); close.remove() })
  await act(async () => root.render(React.createElement(BoardChanges, { shareId: 's', first: { changes: rows(0, 50), total: 60, since: at }, onRefused() {}, onShow() {} })))
  const more = [...host.querySelectorAll('button')].find((b) => b.textContent === 'Show more')
  more.focus()
  await act(async () => more.dispatchEvent(new win.MouseEvent('click', { bubbles: true })))
  close.focus()
  await act(async () => asked.at(-1).resolve({ changes: rows(50, 60), changeCount: 60, changesSince: at }))
  assert.equal(host.querySelectorAll('[data-board-change]').length, 60)
  assert.ok(document.activeElement === close)
})
