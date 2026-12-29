// Where a presentation's 3D steps play: on every page of a server with 3D on, the link an agent hands over
// (?present=1) included, and on none where it is off. LiveStage.jsx in jsdom; the stage it mounts is a stand-in that
// keeps what it was given.
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { createRequire } from 'node:module'
import test from 'node:test'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'

registerHooks({
  resolve: (spec, context, next) => (spec.endsWith('/liveDeckStack.mjs') ? { url: 'stand-in:deck', shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url === 'stand-in:deck' ? { format: 'commonjs', shortCircuit: true, source: 'exports.mountPresentation = async (o) => { globalThis.__mounted.push(o); return { setInset() {}, goTo: async (index) => { await globalThis.__goes?.(index) }, destroy() {}, resize() {} } }' } : next(url, context)),
})
globalThis.__mounted = []

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123?present=1' })
const own = ['window', 'document', 'navigator', 'sessionStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const { default: LiveStage } = await import('../web/app/imports/ui/components/presentations/LiveStage.jsx')
const { Meteor } = await import('meteor/meteor')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')

const deck = { steps: [{ nodeIds: ['a'] }, { nodeIds: ['a'], lift: { move: 'rise' } }] }
const mounted = async (on) => {
  globalThis.Meteor = Meteor
  Meteor.settings.public = { ...Meteor.settings.public, solids: { on } }
  const root = createRoot(document.getElementById('host'))
  await act(async () => { root.render(React.createElement(LiveStage, { deck, slateJSON: { options: {}, nodes: [] } })) })
  await act(async () => root.unmount())
  return globalThis.__mounted.at(-1)
}

test('with 3D on, the plain page and the link an agent hands over play the steps in 3D', async () => {
  assert.equal(typeof (await mounted(true)).lift?.load, 'function')
})
test('with 3D off, nothing in the address turns it on', async () => {
  dom.reconfigure({ url: 'http://localhost/canvas/abc123?present=1&lift=1' })
  assert.equal((await mounted(false)).lift, null)
})

test('a step on another slate that does not open says so on the stage, until the talk goes on', async () => {
  const root = createRoot(document.getElementById('host')), stage = React.createRef()
  await act(async () => { root.render(React.createElement(LiveStage, { ref: stage, deck, slateJSON: { options: {}, nodes: [] } })) })
  const said = () => [...document.querySelectorAll('[role="status"]')].map((each) => each.textContent).join()
  const go = (index) => act(async () => { await stage.current.goTo(index)?.catch(() => {}) })
  const shut = () => { throw new Error('The slate could not be read.') }
  globalThis.__goes = (index) => (index === 1 ? shut() : null)
  await go(0)
  assert.equal(said(), '')
  await go(1)
  assert.equal(said(), 'This step is on another slate, which can\'t be opened here.')
  await go(0)
  assert.equal(said(), '')
  // a way broken off is no failure, and one that fails after the talk went on says nothing of the step it is at
  globalThis.__goes = () => { throw Object.assign(new Error('The presentation was closed.'), { name: 'AbortError' }) }
  await go(1)
  assert.equal(said(), '')
  let late
  globalThis.__goes = (index) => (index === 1 ? new Promise((_, fail) => { late = () => fail(new Error('The slate could not be read.')) }) : null)
  let first
  await act(async () => { first = stage.current.goTo(1).catch(() => {}) })
  await go(0)
  await act(async () => { late(); await first })
  assert.equal(said(), '')
  await act(async () => root.unmount())
  delete globalThis.__goes
})
