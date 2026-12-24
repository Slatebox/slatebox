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
  load: (url, context, next) => (url === 'stand-in:deck' ? { format: 'commonjs', shortCircuit: true, source: 'exports.mountPresentation = async (o) => { globalThis.__mounted.push(o); return { setInset() {}, goTo: async () => {}, destroy() {}, resize() {} } }' } : next(url, context)),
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
