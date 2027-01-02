// The presenter (PresentSlate.jsx) in jsdom, open on a slate of three groups; the player and the drawing are stand-ins. The
// server is the test's: Meteor.callAsync.
import { createRequire, registerHooks } from 'node:module'
import '../meteor-stubs.mjs'
import { React } from '../jsx-render.mjs'

const PLAYER = 'exports.default = globalThis.__player'
const DRAWING = 'exports.default = async (slate) => globalThis.__drawing(slate); exports.stageFollowsHidden = () => () => {}; exports.retakeStage = async () => {}'
const STAND_INS = { 'meteor/react-meteor-data': 'exports.useTracker = (read) => read()', './presentations/BasePresent': PLAYER, './presentations/prepareSlateSurface': DRAWING }
registerHooks({
  resolve: (spec, context, next) => (Object.hasOwn(STAND_INS, spec) && /\/PresentSlate\.jsx$/.test(context.parentURL ?? '') ? { url: `stand-in:${spec}`, shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url.startsWith('stand-in:') ? { format: 'commonjs', shortCircuit: true, source: STAND_INS[url.slice(9)] } : next(url, context)),
})

const appRequire = createRequire(new URL('../../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123' })
const own = ['window', 'document', 'location', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

// (jsdom has no viewBox to read)
Object.defineProperty(dom.window.SVGSVGElement.prototype, 'viewBox', { get() { const [x, y, width, height] = (this.getAttribute('viewBox') ?? '0 0 2000 800').split(' ').map(Number); return { baseVal: { x, y, width, height } } } })
dom.window.HTMLCanvasElement.prototype.getContext = (kind) => (kind === 'webgl2' ? { getExtension: () => null, getParameter: () => 'A graphics card' } : null)

const P = '../../web/app/imports/ui/components/'
const { Meteor } = await import('meteor/meteor')
globalThis.Meteor = Meteor
Object.assign(Meteor, { subscribe: () => ({ ready: () => true }), status: () => ({ connected: true }) })
Meteor.userId ??= () => null
Meteor.user ??= () => null
Meteor.settings.public = { ...Meteor.settings.public, solids: { on: true } }
const { currentPresentation } = await import('../../web/app/imports/ui/jotai/atoms.js')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
export const { act } = appRequire('react')
globalThis.__player = React.forwardRef(function Player(props, ref) {
  React.useImperativeHandle(ref, () => ({ handleRestart() {}, setInitTransform() {}, handleNavigate() {}, goTo: (step) => globalThis.__goTo?.(step) }))
  // the live stage's own canvas; or the slate's drawing, whose corner is the slate's first note: this one begins at 5000, 5000
  const drawing = React.createElement('div', { className: 'sb-presentation-camera' }, React.createElement('svg', { viewBox: '5000 5000 2000 800' }))
  return React.createElement('div', { ref: props.containerRef }, props.onDrawing ? drawing : React.createElement('svg', { viewBox: '0 0 2000 800' }), props.renderCustomControls?.())
})
export const { layoutOfNodes } = await import('../../web/app/imports/api/common/slate-layout-core.mjs')
export const { pushInDeckRecord } = await import(`${P}presentations/presentationPushIns.mjs`)
const { default: PresentSlate } = await import(`${P}PresentSlate.jsx`)

const note = (id, text, xPos, yPos, children = []) => ({ options: { id, text, xPos, yPos, width: 190, height: 90, backgroundColor: '#7c9cc4' }, relationships: { associations: children.map((childId) => ({ childId, parentId: id })) } })
export const nodes = [note('root', 'The shop', 600, 0, ['g1', 'g2', 'g3']), ...['g1', 'g2', 'g3'].flatMap((group, i) => [
  note(group, `Group ${i + 1}`, i * 600, 300, ['a', 'b', 'c'].map((k) => group + k)),
  ...['a', 'b', 'c'].map((k, j) => note(group + k, `Point ${k} of ${i + 1}\nmore about it`, i * 600 - 150 + j * 220, 560)),
])]
export const options = { name: 'The shop' }
let drawn = nodes // (the notes on the slate of the page that is open)
const slate = { shareId: 'abc123', options, nodes: { get allNodes() { return drawn }, one: (id) => drawn.find((each) => each.options.id === id) }, exportJSON: () => JSON.stringify({ options, nodes: drawn }) }
export const { layout } = layoutOfNodes(nodes)
globalThis.__drawing = async () => ({ svg: '<svg/>', rawSvg: '<svg/>', orient: { x: 0, y: 0, width: 2000, height: 800 }, layout: drawn === nodes ? layout : layoutOfNodes(drawn).layout })
/** The sequence the page plays by itself. */
export const automatic = pushInDeckRecord({ layout, name: options.name })

export const settle = (ms = 20) => act(async () => { await new Promise((done) => { setTimeout(done, ms) }) })
export async function until(what, why) { for (let i = 0; i < 200; i += 1) { const found = what(); if (found) return found; await settle() } throw new Error(`never came: ${why}`) }
export const button = (words) => [...document.querySelectorAll('button')].find((each) => (each.getAttribute('aria-label') || each.textContent.trim()) === words)
/** Publish, whatever it says now. */
export const publishButton = () => document.querySelector('[data-present-publish]') ?? undefined
export const press = (what) => act(async () => { what.click() })
const open = new Set()
/** Closes what a test left open (one that failed): the page would keep the run alive. */
export const closeAll = async () => { for (const close of [...open]) await close() }
/** The presenter, open on the slate. at(step): it goes there. */
export async function present({ canAuthor = true, workshop = null, notes = nodes } = {}) {
  drawn = notes
  const store = createStore(), root = createRoot(document.getElementById('host'))
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(PresentSlate, { slate, canAuthor, workshop }))) })
  const now = () => store.get(currentPresentation)
  if (notes.length) await until(() => now().viewpoints.length, 'its steps')
  const close = async () => { if (open.delete(close)) await act(async () => root.unmount()) }
  open.add(close)
  globalThis.__goTo = (currentView) => store.set(currentPresentation, (was) => ({ ...was, currentView }))
  return { now, set: (change) => store.set(currentPresentation, change), at: (currentView) => act(async () => { store.set(currentPresentation, (was) => ({ ...was, currentView })) }), close }
}
