import './pay-sheet-render-hooks.mjs'
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { phoneBanner } from '../web/app/imports/ui/common/phoneView.mjs'

// A shared board on a phone (design walk 2026-12-21): a "View only" row, an Edit bar, then Join to edit in a third
// place. Now one bar, and one tap that joins and starts editing. Who may join is the server's, as before.
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MutationObserver', 'Event', 'MouseEvent']) {
  Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true })
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: PhoneModeButton } = await import('../web/app/imports/ui/components/PhoneModeButton.jsx')
const root = createRoot(document.getElementById('root'))
after(async () => { await act(async () => root.unmount()); dom.window.close() })
const heard = []
const draw = (props) => act(async () => root.render(React.createElement(PhoneModeButton, { onChange: (on) => heard.push(on), ...props })))
const button = () => document.querySelector('button')
const press = () => act(async () => button().click())

test('one tap on Join to edit starts editing and joins', async () => {
  await draw({ editing: false, onJoin: () => heard.push('join') })
  assert.equal(button().textContent, 'Join to edit')
  await press()
  assert.deepEqual(heard.splice(0), [true, 'join'])
  await draw({ editing: true, onJoin: () => heard.push('join'), joining: true })
  assert.deepEqual([button().textContent, button().disabled], ['Joining…', true])
})

test('someone who may already edit keeps Edit and Done, and neither joins', async () => {
  await draw({ editing: false })
  assert.equal(button().textContent, 'Edit')
  await press()
  await draw({ editing: true, onJoin: () => heard.push('join') })
  assert.equal(button().textContent, 'Done')
  await press()
  assert.deepEqual(heard.splice(0), [true, false])
})

test('the notice names the button that is there, and the strip above the bar does not repeat it', () => {
  assert.equal(phoneBanner({ offerEdit: true, join: true }).editLine, 'Tap Join to edit to make changes.')
  assert.equal(phoneBanner({ offerEdit: true }).editLine, 'Tap Edit to make changes.')
  assert.equal(phoneBanner({ offerEdit: false, join: true }).editLine, null)
  const read = (path) => readFileSync(new URL(`../web/app/imports/ui/${path}`, import.meta.url), 'utf8')
  assert.match(read('components/workshop/WorkshopChrome.jsx'), /const viewOnly = board\.ready && !editable && !canJoin && !board\.embedded && !barSays/)
  assert.match(read('pages/Canvas.jsx'), /<WorkshopStatus docked [^\n]*barSays=\{Boolean\(phoneModeControl\)\}/)
})
