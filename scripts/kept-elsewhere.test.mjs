// A drawing kept in Ask Slatebox on another page is drawn here as it is saved, so this page is up to date: it says nothing
// and goes on saving. Until 2026-12-23 a teammate who already saw the new notes was told "A teammate updated this slate.
// Reload", and their saves were refused until they did.
// Run: node --import ./scripts/one-engine.mjs --test scripts/kept-elsewhere.test.mjs
import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { keptElsewhere, runDrawn } from '../web/app/imports/api/client/keptElsewhere.mjs'

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const win = new JSDOM('<!doctype html><html><body></body></html>', { pretendToBeVisual: true }).window
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const { act } = await import('app:react')
const { default: useKeptElsewhere } = await import('../web/app/imports/ui/common/useKeptElsewhere.js')

test('up to date once every run of a Keep is drawn; behind when anything else changed', () => {
  const slate = {}
  const now = (more) => keptElsewhere(slate, { held: 3, now: 4, loaded: 10, kept: { at: 4, revisions: [11, 12] }, ...more })
  assert.equal(now({ now: 3 }), 'same')
  assert.equal(now(), 'drawing')
  runDrawn(slate, 11)
  assert.equal(now(), 'drawing')
  runDrawn(slate, 12)
  assert.equal(now(), 'drawn')
  assert.equal(now({ now: 5, kept: null }), 'newer', 'a board, or a change this page cannot draw')
  assert.equal(now({ now: 5, kept: { at: 5, revisions: [13] } }), 'drawing', 'each Keep is remembered')
  runDrawn(slate, 13)
  assert.equal(now({ now: 5 }), 'drawn')
  assert.equal(keptElsewhere({}, { held: 3, now: 5, loaded: 10, kept: { at: 5, revisions: [13] } }), 'newer', 'one in between this page never heard of')
  assert.equal(keptElsewhere({}, { held: 3, now: 4, loaded: 12, kept: { at: 4, revisions: [11, 12] } }), 'drawn', 'loaded with it already')
  assert.equal(keptElsewhere({}, { held: 3, now: 4, kept: { at: 4, revisions: [] } }), 'newer')
})

test('the page takes the revision when the last run is drawn, and says it is behind only when it is', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const slate = {}, taken = [], said = []
  let set
  function Page() {
    const [state, setState] = React.useState({ revision: 0, kept: null, held: 0 })
    set = (more) => setState((was) => ({ ...was, ...more }))
    said.push(useKeptElsewhere({ slate, state: state.revision > state.held ? { revision: state.revision, kept: state.kept } : null, held: state.held, take: (revision) => { taken.push(revision); set({ held: revision }) } }))
    return null
  }
  const root = createRoot(document.body)
  await act(async () => { root.render(React.createElement(Page)) })
  await act(async () => { set({ revision: 1, kept: { at: 1, revisions: [5] } }) })
  assert.deepEqual([taken, said.at(-1)], [[], false], 'on its way: nothing is said')
  await act(async () => { runDrawn(slate, 5) })
  assert.deepEqual([taken, said.includes(true)], [[1], false])
  // one that never comes: said after a while, and taken back should it come after all
  await act(async () => { set({ revision: 2, kept: { at: 2, revisions: [6] } }) })
  await act(async () => { t.mock.timers.tick(20001) })
  assert.equal(said.at(-1), true)
  await act(async () => { runDrawn(slate, 6) })
  assert.deepEqual([taken, said.at(-1)], [[1, 2], false])
  await act(async () => { set({ revision: 3, kept: null }) })
  assert.equal(said.at(-1), true, 'anything else is said at once')
  await act(async () => { root.unmount() })
})

test('the listener reports a run only when the whole of it was drawn, and the canvas shows the notice by the hook', () => {
  const app = (path) => readFileSync(new URL('../web/app/imports/ui/' + path, import.meta.url), 'utf8')
  assert.match(app('components/SlateOperationListener.jsx'), /if \(plan === runPlan\(run\) && outcome === 'finished'\) runDrawn\(slate, run\.revision, own\)/)
  assert.match(app('pages/Canvas.jsx'), /const newerDrawing = useKeptElsewhere\(\{/)
})
