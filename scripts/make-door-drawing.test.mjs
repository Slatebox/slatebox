// The empty slate's card while the agent draws, with designs on and off (SlateWelcome.jsx, make/DoorCanvas.jsx), rendered under
// jsdom: it says that the agent is drawing, or that nothing came and how to go on, in the place of "What should we make?", and a
// design picked meanwhile is still put on the slate.
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body><div id="board"></div></body></html>', { url: 'http://localhost/canvas/s1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'MutationObserver', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) {
  Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
}
win.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = win.matchMedia
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const settings = { public: { design: { on: true } } }
globalThis.__paySheetTest = { settings, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => null }
globalThis.Meteor = { settings }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { createStore, Provider } = await import('app:jotai')
const { MemoryRouter } = await import('../web/app/imports/ui/router.js')
const { slateDrawing, slateDrawingOnCard } = await import('../web/app/imports/ui/jotai/atoms.js')
const { starterAtom } = await import('../web/app/imports/ui/jotai/make.mjs')
const { default: SlateWelcome } = await import('../web/app/imports/ui/components/SlateWelcome.jsx')
const h = React.createElement
const wait = (ms) => act(async () => { await new Promise((resolve) => { setTimeout(resolve, ms) }) })
const QUESTION = 'What should we make?'

async function emptySlate({ on, asked = false }) {
  settings.public.design.on = on
  const store = createStore(), host = document.body.appendChild(document.createElement('div')), root = createRoot(host)
  const slate = { shareId: 's1', options: { id: 's1', name: 'Mine' }, v2: { getAllNodes: () => [] } }
  await act(async () => root.render(h(Provider, { store }, h(MemoryRouter, null, h(SlateWelcome, { slate, canvasId: 'board', active: true, asked })))))
  for (let n = 0; n < (asked ? 14 : 40) && !/Your slate is ready|What should we make/.test(host.textContent); n += 1) await wait(50)
  return { store, says: () => host.textContent, press: (label) => act(async () => [...host.querySelectorAll('button')].find((one) => one.textContent === label).click()),
    set: async (atom, value) => { await act(async () => store.set(atom, value)); await wait(20) }, done: () => act(async () => root.unmount()) }
}

for (const on of [true, false]) test(`designs ${on ? 'on' : 'off'}: the card says the agent is drawing, then that nothing came, with a way to ask again`, async () => {
  const page = await emptySlate({ on })
  assert.equal(page.says().includes(QUESTION), on)
  await page.set(slateDrawing, { shareId: 's1', state: 'drawing', words: 'our onboarding' })
  assert.match(page.says(), /Drawing your slate.*our onboarding/)
  assert.equal(page.says().includes(QUESTION), false, 'one card, not two')
  assert.equal(page.store.get(slateDrawingOnCard), true, 'the notice at the top stays away')
  let again = 0
  await page.set(slateDrawing, { shareId: 's1', state: 'nothing', words: 'our onboarding', text: 'No drawing has arrived.', retry: () => { again += 1 } })
  assert.match(page.says(), /Nothing was drawn this time.*No drawing has arrived\./)
  await page.press('Try again')
  assert.equal(again, 1)
  await page.set(slateDrawing, { shareId: 'another', state: 'drawing', words: 'elsewhere' })
  assert.equal(page.says().includes('Drawing your slate'), false, 'another slate\'s drawing is not said here')
  await page.set(slateDrawing, null)
  assert.equal(page.says().includes(QUESTION), on)
  assert.equal(page.store.get(slateDrawingOnCard), false)
  await page.done()
})

test('designs on: a design picked in the pane while the card says nothing came is put on the slate', async () => {
  const page = await emptySlate({ on: true })
  await page.set(slateDrawing, { shareId: 's1', state: 'nothing', words: 'our onboarding', text: 'No drawing has arrived.' })
  await page.set(starterAtom, { starter: { title: 'Fall fair', pages: [] }, page: null, at: 1 })
  assert.equal(page.store.get(starterAtom), null, 'taken')
  await page.done()
})

for (const on of [true, false]) test(`designs ${on ? 'on' : 'off'}: a slate a talk began has nothing over it, and still takes a design picked in the pane`, async () => {
  const page = await emptySlate({ on, asked: true })
  assert.equal(page.says(), '')
  await page.set(slateDrawing, { shareId: 's1', state: 'nothing', words: '', text: 'No drawing has arrived.' })
  assert.match(page.says(), /Nothing was drawn this time/, 'what came of a drawing is still said')
  await page.set(slateDrawing, null)
  assert.equal(page.says(), '')
  if (on) {
    await page.set(starterAtom, { starter: { title: 'Fall fair', pages: [] }, page: null, at: 1 })
    assert.equal(page.store.get(starterAtom), null, 'taken')
  }
  await page.done()
})
