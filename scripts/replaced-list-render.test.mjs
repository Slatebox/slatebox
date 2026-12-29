// Two texts of one note that were replaced, in one notice (ui/components/slate/ReplacedList.jsx): each put back or copied by itself.
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test from 'node:test'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} } }
const { default: React, act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: ReplacedList } = await import('../web/app/imports/ui/components/slate/ReplacedList.jsx')
test.after(() => win.close())

test('each text has its own two buttons; what cannot be copied says so and stays; once the last is answered the notice closes', async () => {
  const left = new Set([1, 2])
  const did = []
  let may = false
  let closed = 0
  const text = (id, words) => {
    const run = (what) => async () => { did.push([what, id]); if (what === 'copy' && !may) return false; left.delete(id); return true }
    return { id, text: words, put: run('put'), copy: run('copy'), last: () => left.size === 0 }
  }
  const at = win.document.body.appendChild(win.document.createElement('div'))
  const root = createRoot(at)
  await act(async () => root.render(React.createElement(ReplacedList, { notice: { more: 0, texts: [text(1, '“Ben wrote”'), text(2, '“and then”')] }, close: () => { closed += 1 } })))
  const rows = [...at.querySelectorAll('li')]
  assert.deepEqual(rows.map((row) => [row.firstChild.textContent, [...row.querySelectorAll('button')].map((one) => one.textContent)]), [['“Ben wrote”', ['Put back', 'Copy']], ['“and then”', ['Put back', 'Copy']]])
  const press = (row, name) => act(async () => [...rows[row].querySelectorAll('button')].find((one) => one.textContent === name).click())
  await press(0, 'Copy')
  assert.deepEqual([rows[0].querySelector('[role=status]').textContent, closed], ['Your browser did not let Slatebox copy.', 0])
  may = true
  await press(0, 'Copy')
  assert.deepEqual([rows[0].querySelector('[role=status]').textContent, closed], ['Copied', 0])
  await press(1, 'Put back')
  assert.deepEqual([did, closed], [[['copy', 1], ['copy', 1], ['put', 2]], 1])
  await act(async () => root.unmount())
})
