// 3D pressed in the presenter on a computer whose graphics are too slow for it just then: the engine draws a few frames out
// of sight before the first step rises, and when they take too long it answers no for as long as it is there. Whoever
// pressed 3D has to read so, and a new press has to try again. The presenter (PresentSlate.jsx), its stage (LiveStage.jsx),
// the player and the 3D layer (liftStage.mjs) are the app's own, in jsdom; the slate's drawing and the engine's 3D view are
// stand-ins, the view one that gives up as the engine's does (solid-stage.ts, getReady).
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import test from 'node:test'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'

const STAND_INS = {
  'meteor/react-meteor-data': ['PresentSlate', 'exports.useTracker = (read) => read()'],
  './presentations/BasePresent': ['PresentSlate', 'exports.default = globalThis.__player'],
  './presentations/prepareSlateSurface': ['PresentSlate', 'exports.default = async () => globalThis.__drawing; exports.stageFollowsHidden = () => () => {}; exports.retakeStage = async () => {}'],
  slateboxjs: ['LiveStage', 'exports.Slatebox = globalThis.__Slatebox'],
  './liftLoader.mjs': ['LiveStage', 'exports.loadLift = () => globalThis.__loadLift()'],
}
registerHooks({
  resolve: (spec, context, next) => (Object.hasOwn(STAND_INS, spec) && (context.parentURL ?? '').endsWith(`/${STAND_INS[spec][0]}.jsx`) ? { url: `stand-in:${spec}`, shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url.startsWith('stand-in:') ? { format: 'commonjs', shortCircuit: true, source: STAND_INS[url.slice(9)][1] } : next(url, context)),
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123' })
const own = ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
dom.window.matchMedia = (query) => ({ matches: /reduce/.test(query), addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
Object.defineProperty(dom.window.HTMLElement.prototype, 'clientWidth', { get: () => 1440, configurable: true })
Object.defineProperty(dom.window.HTMLElement.prototype, 'clientHeight', { get: () => 900, configurable: true })
dom.window.HTMLCanvasElement.prototype.getContext = (kind) => (kind === 'webgl2' ? { getExtension: () => null, getParameter: () => 'A graphics card' } : null)
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const P = '../web/app/imports/ui/components/'
const { Meteor } = await import('meteor/meteor')
globalThis.Meteor = Meteor
Object.assign(Meteor, { subscribe: () => ({ ready: () => true }), status: () => ({ connected: true }), userId: () => null, user: () => null })
Meteor.settings.public = { ...Meteor.settings.public, solids: { on: true } }
const { Camera } = await import('slateboxjs')
const { currentPresentation } = await import('../web/app/imports/ui/jotai/atoms.js')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')
const { mountLift } = await import(`${P}presentations/liftStage.mjs`)
const { playableDeck } = await import(`${P}presentations/presentationBake.mjs`)
const { pushInDeckRecord } = await import(`${P}presentations/presentationPushIns.mjs`)
const { layoutOfNodes } = await import('../web/app/imports/api/common/slate-layout-core.mjs')
const { liftedSteps } = await import('../web/app/imports/api/common/presentation-lift.mjs')

// ── the slate's drawing: a group a note, and the engine's own camera ──
const NS = 'http://www.w3.org/2000/svg'
globalThis.__Slatebox = { slate: function Facade(opts) {
  this.init = async () => {
    const svg = document.createElementNS(NS, 'svg'), all = []
    document.getElementById(opts.container).append(svg)
    let vb = { x: 0, y: 0, width: 1440, height: 900 }
    const slate = {
      canvas: { get node() { return svg }, viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this } },
      nodes: { allNodes: all, one: (id) => all.find((each) => each.options.id === id) || null },
      async loadJSON(json) { for (const { options } of json.nodes) { const g = document.createElementNS(NS, 'g'); g.setAttribute('data-node-id', options.id); svg.append(g); all.push({ options: { ...options }, svgGroup: { node: g }, centerText() {} }) } },
      disablePanZoom() {}, enablePanZoom() {}, destroy() {},
    }
    slate.camera = new Camera(slate)
    return { v2: slate }
  }
} }

// ── the engine's 3D view ──
const chip = { slow: false, unread: false } // the computer's graphics: too busy; a picture nobody may read
let views = []
function mountView(host) {
  const view = { tired: 0, asked: 0, gone: false }
  views.push(view)
  return {
    async prepare() {
      view.asked += 1
      if (view.tired > 2 || view.gone || chip.unread) return false
      if (chip.slow) { view.tired = 3; return false }
      return true
    },
    cast() {}, async shot() {}, frameFor: () => ({ x: 0, y: 0, width: 1440, height: 900 }), refresh() {}, snapshot: async () => null,
    destroy() { view.gone = true; host.replaceChildren() },
  }
}
globalThis.__loadLift = async () => ({ mountLift, mountView, engine: { destroy() {} } })

// ── the page around the stage ──
const { useAtomValue } = appRequire('jotai')
const { default: LiveStage } = await import(`${P}presentations/LiveStage.jsx`)
let told = []
globalThis.__player = React.forwardRef(function Player(props, ref) {
  const talk = useAtomValue(currentPresentation), stage = React.useRef(null)
  React.useImperativeHandle(ref, () => ({ handleRestart() {}, setInitTransform() {} }))
  const { viewpoints, slateJSON, deckLook: look, currentView = 0 } = talk
  const deck = React.useMemo(() => (look && slateJSON ? playableDeck({ deck: look.deck, viewpoints, slateJSON }) : null), [look, slateJSON])
  React.useEffect(() => { void stage.current?.goTo(currentView, { instant: true }) }, [currentView])
  return React.createElement('div', { ref: props.containerRef },
    deck && React.createElement(LiveStage, { ref: stage, deck, slateJSON, onLift: (event) => { told.push(event); props.onLift?.(event) } }),
    props.renderCustomControls?.())
})
const { default: PresentSlate } = await import(`${P}PresentSlate.jsx`)

const note = (id, text, xPos, yPos, children = []) => ({ options: { id, text, xPos, yPos, width: 190, height: 90, backgroundColor: '#7c9cc4' }, relationships: { associations: children.map((childId) => ({ childId, parentId: id })) } })
const nodes = [note('root', 'The shop', 600, 0, ['g1', 'g2', 'g3']), ...['g1', 'g2', 'g3'].flatMap((group, i) => [
  note(group, `Group ${i + 1}`, i * 600, 300, ['a', 'b', 'c'].map((k) => group + k)),
  ...['a', 'b', 'c'].map((k, j) => note(group + k, `Point ${k} of ${i + 1}\nmore about it`, i * 600 - 150 + j * 220, 560)),
])]
const options = { name: 'The shop' }
const slateOf = (list) => ({ shareId: 'abc123', options, nodes: { allNodes: list, one: (id) => list.find((each) => each.options.id === id) }, exportJSON: () => JSON.stringify({ options, nodes: list }) })
const { layout } = layoutOfNodes(nodes)
globalThis.__drawing = { svg: '<svg/>', rawSvg: '<svg/>', orient: { x: 0, y: 0, width: 2000, height: 800 }, layout }
const automatic = pushInDeckRecord({ layout, name: options.name })
const middle = automatic.viewpoints.findIndex((step, index) => index > 1 && !['title', 'cover', 'finale'].includes(step.layout))

const settle = (ms = 20) => act(async () => { await new Promise((done) => { setTimeout(done, ms) }) })
async function until(what, why) { for (let i = 0; i < 250; i += 1) { const found = what(); if (found) return found; await settle() } throw new Error(`never came: ${why}`) }
const lift = () => document.querySelector('[data-present-side="3d"]') // the 3D side of the switch on the bar
const lit = () => lift().getAttribute('aria-pressed') === 'true'
const press = () => act(async () => { lift().click() })
const up = () => told.at(-1)?.up === true
const SLOW = '3D is too slow on this computer right now. The presentation plays in 2D. Press 3D to try again.'
const says = (words) => document.body.textContent.includes(words)

/** The presenter, open on the slate, its plan made without an agent and kept. kept: the steps in 3D it has already. */
async function present({ canAuthor = true, kept = [], list = nodes, slow = false } = {}) {
  chip.slow = slow; chip.unread = false; views = []; told = []
  const viewpoints = structuredClone(automatic.viewpoints).map((step, index) => (kept.includes(index) ? { ...step, lift: { move: 'rise' } } : step)), saved = []
  const row = { _id: 'deck', version: 1, automatic: true, name: 'The shop', viewpoints, direction: automatic.direction, style: automatic.style }
  Meteor.callAsync = async (name, input) => {
    if (/analyze/i.test(name)) return { ...structuredClone(row), presentationId: 'deck' }
    if (/update/i.test(name)) { saved.push(input); return { saved: true } }
    return canAuthor ? { presentations: [structuredClone(row)] } : { presentation: structuredClone(row) }
  }
  const store = createStore(), root = createRoot(document.getElementById('host'))
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(PresentSlate, { slate: slateOf(list), canAuthor }))) })
  const now = () => store.get(currentPresentation)
  await until(() => now().viewpoints.length && document.querySelector('.sbp-host'), 'its stage')
  if (canAuthor) await until(() => lift() && !lift().getAttribute('aria-disabled'), 'the 3D side of the switch')
  await settle(80)
  const at = async (currentView) => { await act(async () => { store.set(currentPresentation, (was) => ({ ...was, currentView })) }); await settle(80) }
  return { now, saved, at, close: () => act(async () => root.unmount()) }
}

test('the stand-ins hold: with a computer that keeps up, a press puts the step in 3D and nothing is said', async () => {
  const talk = await present()
  await talk.at(middle)
  await press()
  await until(up, 'the step rises')
  assert.ok(lit() && liftedSteps(talk.now().viewpoints).includes(middle) && !says('3D is too slow'))
  assert.equal(views.length, 1)
  await talk.close()
})

test('too slow for 3D: whoever pressed it reads so, the switch stands on 2D, and a new press tries again from the start', async () => {
  const talk = await present()
  await talk.at(middle)
  chip.slow = true
  await press()
  await until(() => says(SLOW), 'what it is')
  assert.deepEqual([lit(), lift().getAttribute('aria-label'), lift().hasAttribute('aria-busy')], [false, '3D', false])
  assert.equal(document.querySelector('[data-present-side="2d"]').getAttribute('aria-pressed'), 'true')
  assert.equal(up(), false)
  // still too slow: said again, and it was really tried
  const before = views.length
  await press()
  await until(() => views.length > before && views.at(-1).asked, 'a new try')
  assert.ok(views.slice(0, -1).every((view) => view.gone), 'one 3D view at a time')
  await until(() => !lit() && says(SLOW), 'the same words')
  // the computer has a moment
  chip.slow = false
  await press()
  await until(up, 'the step rises')
  assert.ok(lit())
  assert.ok(liftedSteps(talk.now().viewpoints).includes(middle))
  await talk.close()
  assert.ok(views.every((view) => view.gone))
})

test('pressed on the opening, it is about the opening: that step says so, and no other is in 3D', async () => {
  const talk = await present()
  chip.slow = true
  await press()
  assert.deepEqual(liftedSteps(talk.now().viewpoints), [0])
  await talk.at(0)
  await until(() => says(SLOW), 'what it is')
  await talk.close()
})

test('nobody pressed 3D: the talk plays flat and says nothing, for its owner and for who only watches', async () => {
  for (const canAuthor of [true, false]) {
    const talk = await present({ canAuthor, kept: [middle], slow: true })
    await talk.at(middle)
    await until(() => told.some((event) => event.late), `the step stays flat, for ${canAuthor ? 'its owner' : 'who watches'}`)
    await settle(200)
    assert.ok(!says('3D is too slow') && !says('plays in 2D'), canAuthor ? 'its owner' : 'who watches')
    // the owner's button says what a press does: it tries
    if (canAuthor) {
      assert.equal(lit(), false)
      chip.slow = false
      await press()
      await until(up, 'the step rises')
      assert.ok(liftedSteps(talk.now().viewpoints).includes(middle))
    }
    await talk.close()
  }
})

test('said once a press: the steps after it stay flat quietly', async () => {
  const talk = await present({ kept: [middle + 1] })
  await talk.at(middle)
  chip.slow = true
  await press()
  await until(() => says(SLOW), 'what it is')
  const next = liftedSteps(talk.now().viewpoints).find((index) => index > middle)
  assert.ok(next, 'another step in 3D')
  let again = 0
  const watch = new dom.window.MutationObserver((changes) => { if (changes.some(({ type, addedNodes }) => type === 'characterData' || [...addedNodes].some((el) => el.textContent.includes(SLOW)))) again += 1 })
  watch.observe(document.body, { subtree: true, childList: true, characterData: true })
  const heard = told.length
  await talk.at(next)
  await until(() => told.length > heard, 'it stays flat too')
  await settle(200)
  watch.disconnect()
  assert.equal(again, 0)
  await talk.close()
})

test('a picture on the slate may be the reason: then the computer is not called slow', async () => {
  const talk = await present({ list: nodes.map((each) => ({ ...each, options: { ...each.options, image: 'https://pictures.example/a.png' } })) })
  await talk.at(middle)
  chip.unread = true
  await press()
  await until(() => says('This step could not be shown in 3D just now. It plays in 2D. Press 3D to try again.'), 'what it is')
  assert.ok(!says('too slow') && !lit())
  await talk.close()
})
