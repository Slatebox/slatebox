// The card under "copy these three to my Launch slate" (chat-cards/CopyNotesCard.jsx), rendered with the app's own React
// and MUI under jsdom: it counts what is selected, offers the slates the name may mean, copies on a press and not before,
// and says plainly when nothing is selected, no slate has that name, or the copy is refused.
// Assert on words and booleans, never on an element (see together-card-render.test.mjs).
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import test from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/here', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'MouseEvent', 'CustomEvent', 'localStorage', 'MutationObserver']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })

const calls = []
let answers = {}
globalThis.__paySheetTest = {
  settings: { public: {} }, userId: () => 'me', user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {},
  call: async (name, args) => { calls.push({ name, args }); const answer = answers[name]; if (answer instanceof Error) throw answer; return structuredClone(answer) },
}
const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: CopyNotesCard } = await import('../web/app/imports/ui/components/chat-cards/CopyNotesCard.jsx')
const { CLIPBOARD_EVENT } = await import('../web/app/imports/ui/components/clipboard/clipboardBus.js')
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// the canvas's side of the question (copyLayer.mjs onAsk)
let selected = { ids: [], refused: '' }
win.addEventListener(CLIPBOARD_EVENT, (event) => { if (event.detail.what === 'which') Object.assign(event.detail, selected) })
const settle = () => act(async () => { for (let i = 0; i < 4; i += 1) await new Promise((resolve) => { setTimeout(resolve, 0) }) })
async function card(t, name) {
  calls.length = 0
  const host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  await act(async () => root.render(React.createElement(CopyNotesCard, { intent: { args: { name } }, shareId: 'here' })))
  await settle()
  t.after(async () => { await act(async () => root.unmount()); host.remove() })
  return { says: () => host.textContent, press: async (words) => { const button = [...host.querySelectorAll('button')].find((one) => one.textContent === words); assert.ok(Boolean(button), words); await act(async () => button.click()); await settle() }, link: () => host.querySelector('a')?.getAttribute('href') }
}

test('three notes, two slates of that name: a press copies them to that one, and it can be opened', async (t) => {
  selected = { ids: ['a', 'b', 'c'], refused: '' }
  answers = { 'slates.notesTo': { slates: [{ shareId: 'l1', name: 'Launch' }, { shareId: 'l2', name: 'Launch in May' }] }, 'slates.takeNotes': { shareId: 'l1', name: 'Launch', count: 3, said: '1 picture could not come along.' } }
  const one = await card(t, 'Launch')
  assert.match(one.says(), /Copy 3 notes to:LaunchLaunch in May/)
  assert.deepEqual(calls, [{ name: 'slates.notesTo', args: { shareId: 'here', name: 'Launch' } }])
  await one.press('Launch')
  assert.deepEqual(calls[1], { name: 'slates.takeNotes', args: { shareId: 'here', noteIds: ['a', 'b', 'c'], to: 'l1' } })
  assert.match(one.says(), /3 notes copied to Launch\. 1 picture could not come along\./)
  assert.equal(one.link(), '/canvas/l1')
})

test('nothing selected: it says what to do, and looks again', async (t) => {
  selected = { ids: [], refused: '' }
  answers = { 'slates.notesTo': { slates: [{ shareId: 'l1', name: 'Launch' }] } }
  const one = await card(t, 'Launch')
  assert.match(one.says(), /Select the notes to copy on the slate first/)
  selected = { ids: ['a'], refused: '' }
  await one.press('Look again')
  assert.match(one.says(), /Copy 1 note to:Launch/)
})

test('no such slate, a slate whose notes may not be copied, and a refusal are said', async (t) => {
  selected = { ids: ['a'], refused: '' }
  answers = { 'slates.notesTo': { slates: [] } }
  assert.match((await card(t, 'Lunch')).says(), /no other slate called "Lunch" that you can edit/)
  selected = { ids: [], refused: 'Not by a viewer.' }
  assert.equal((await card(t, 'Launch')).says(), 'Not by a viewer.')
  selected = { ids: ['a'], refused: '' }
  answers = { 'slates.notesTo': { slates: [{ shareId: 'l1', name: 'Launch' }] }, 'slates.takeNotes': Object.assign(new Error('x'), { reason: 'The slate changed. Try again.' }) }
  const one = await card(t, 'Launch')
  await one.press('Launch')
  assert.match(one.says(), /The slate changed\. Try again\./)
})
