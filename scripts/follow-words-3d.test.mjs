// What a follower of a talk without a style reads while 3D is on: the talk plays on the live canvas, whose deck writes none
// of the steps' words, so each step's narrative stands over it as over the slate's drawing, the camera is told how far down
// it comes, and a phone shows each step whole. FollowPresentation.jsx and BasePresent.jsx in jsdom; the stage they mount is
// a stand-in that keeps what it is given (what the camera makes of it: presentation-slides.test.mjs).
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import test from 'node:test'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'

const STAND_INS = {
  './liveDeckStack.mjs': 'export const mountPresentation = async (o) => { const it = { deck: o.deck, words: null }; globalThis.__stage = it; return { setInset() {}, setWords(list) { it.words = list }, setCovers(all) { it.covers = all }, setLifts() {}, goTo: async (i) => { it.at = i }, destroy() {}, resize() {} } }',
  './prepareSlateSurface': "exports.default = async () => ({ svg: '<svg width=\"1000\" height=\"200\"><g data-node-id=\"a\"><rect/></g></svg>', orient: null, layout: { nodes: ['a', 'b'].map((id, k) => ({ nodeId: id, metrics: { bbox: { x: k * 400, y: 0, width: 200, height: 100 }, rotation: 0 } })) } }); exports.stageFollowsHidden = () => () => {}",
  'meteor/react-meteor-data': 'exports.useTracker = (read) => read()',
}
// a stand-in is the kind of module it stands in for (jsx-render.mjs keeps an .mjs file an import)
const kind = (name) => (name.endsWith('.mjs') ? 'module' : 'commonjs')
registerHooks({
  resolve: (spec, context, next) => (Object.hasOwn(STAND_INS, spec) && /\/(FollowPresentation|LiveStage)\.jsx$/.test(context.parentURL ?? '') ? { url: `stand-in:${spec}`, shortCircuit: true, format: kind(spec) } : next(spec, context)),
  load: (url, context, next) => (url.startsWith('stand-in:') ? { format: kind(url), shortCircuit: true, source: STAND_INS[url.slice(9)] } : next(url, context)),
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123' })
const own = ['window', 'document', 'navigator', 'sessionStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'getSelection']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
// jsdom lays nothing out: a box with words stands 12 px from the top and is 40 px high for every 20 letters of them
dom.window.Element.prototype.getBoundingClientRect = function () { const height = 40 * Math.ceil(this.textContent.length / 20); return { left: 0, top: 12, width: 300, height, right: 300, bottom: this.className === 'top' ? 0 : 12 + height } }

const { Meteor } = await import('meteor/meteor')
const { default: FollowPresentation } = await import('../web/app/imports/ui/components/presentations/FollowPresentation.jsx')
const { default: BasePresent } = await import('../web/app/imports/ui/components/presentations/BasePresent.jsx')
const { currentPresentation } = await import('../web/app/imports/ui/jotai/atoms.js')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')
globalThis.Meteor = Meteor

const note = (id, x) => ({ options: { id, text: id, xPos: x, yPos: 0, width: 200, height: 100 }, relationships: { associations: [] } })
const slate = { options: { name: 'The shop', containerStyle: { backgroundColor: '#ffffff' } }, nodes: [note('a', 0), note('b', 400)] }
const LONG = 'Where the money goes, and what is left of it'
const viewpoints = [{ nodeIds: ['a', 'b'], narrative: 'How it works', duration: 3000 }, { nodeIds: ['b'], narrative: LONG, duration: 3000, lift: { move: 'rise' } }, { nodeIds: ['a'], narrative: '', duration: 3000 }]

/** A follower's page at `step` of this deck. → { said: the words over the stage, words: what the camera was told, deck, drawing } */
async function follower(deck, step, on) {
  Meteor.settings.public = { ...Meteor.settings.public, solids: { on } }
  globalThis.__stage = null
  const host = document.getElementById('host'), root = createRoot(host), store = createStore()
  const engine = { options: slate.options, exportJSON: () => JSON.stringify(slate) }
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(FollowPresentation, { slate: engine, deck, step, workshop: null }))) })
  for (let i = 0; i < 5; i += 1) await act(async () => { await new Promise((done) => { setTimeout(done, 20) }) })
  const out = {
    said: [...host.querySelectorAll('.sb-presentation-narrative')].map((el) => el.textContent), all: host.textContent,
    words: globalThis.__stage?.words ?? null, whole: globalThis.__stage?.deck.steps.map((one) => one.camera?.fitFrame === true) ?? null, drawing: Boolean(host.querySelector('.sb-presentation-camera svg')),
  }
  await act(async () => root.unmount())
  return out
}
const plain = { name: 'The shop', viewpoints }

test('3D on, no style: each step\'s words stand over the stage, the camera is told how far down, and every step is framed whole on a phone', async () => {
  for (const [step, said] of [[0, ['How it works']], [1, [LONG]], [2, []]]) {
    const page = await follower({ ...plain, stage: true }, step, true)
    assert.equal(page.drawing, false, 'on the live canvas')
    assert.deepEqual(page.said, said, `step ${step}`)
    // one line, three lines, none; 8 px of air below them
    assert.ok(page.words[0] > 12 && page.words[1] > page.words[0] && page.words[2] === 0, String(page.words))
    assert.deepEqual(page.whole, [true, true, true])
    // what was measured leaves nothing behind
    assert.equal(page.all.split(LONG).length - 1, step === 1 ? 2 : 0, page.all)
  }
})

test('a presentation whose slate wears its style has its words there: none over it, its camera and phone frames its own', async () => {
  const direction = { title: 'The shop', kicker: '', steps: viewpoints.map(({ nodeIds, narrative }) => ({ layout: 'group', nodeIds, headline: narrative, caption: '' })) }
  slate.options.style = { id: 'calm' }
  const worn = await follower({ ...plain, style: { id: 'calm' }, direction }, 1, true)
  delete slate.options.style
  assert.deepEqual([worn.drawing, worn.said, worn.words, worn.whole], [false, [], null, [false, false, false]])
  // a style that is only named writes nothing on the slate: what somebody typed for the step is shown over it
  const named = await follower({ ...plain, style: { id: 'calm' }, direction }, 1, true)
  assert.deepEqual([named.drawing, named.said, named.whole], [false, [LONG], [false, false, false]])
})

test('3D off: over the slate\'s drawing with its words, as it was', async () => {
  for (const deck of [plain, { ...plain, stage: true }]) {
    const page = await follower(deck, 1, false)
    assert.deepEqual([page.drawing, page.said, page.words], [true, [LONG], null])
  }
})

test('beside the scene editor the words stand over the stage, not over the panel, and are measured there', async () => {
  Meteor.settings.public = { ...Meteor.settings.public, solids: { on: true } }
  const host = document.getElementById('host'), root = createRoot(host), store = createStore(), containerRef = { current: null }
  store.set(currentPresentation, (was) => ({ ...was, viewpoints, currentView: 1, showNarrative: true, slateSVG: '<svg></svg>', slateJSON: JSON.stringify(slate), deckLook: { stage: true } }))
  const stage = { left: 50, top: 12, width: 1000, height: 570 }
  const show = (room) => act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(BasePresent, { containerRef, captions: true, isEditable: true, showControls: false, viewIndex: 1, room }))) })
  const over = () => host.querySelector('.sb-presentation-narrative').parentElement.parentElement.style
  await show(null)
  assert.equal(over().display, 'contents', 'the whole screen is the stage')
  await show({ stage, bar: { left: 0, bottom: 0, width: 900 }, ground: '#eee' })
  assert.deepEqual([over().position, over().left, over().top, over().width, over().height, over().pointerEvents], ['absolute', '50px', '12px', '1000px', '570px', 'none'])
  assert.equal(host.querySelector('.sb-presentation-narrative').parentElement.parentElement.querySelectorAll('[aria-hidden]').length, 1, 'what the camera keeps below is measured in the same place')
  assert.ok(Array.isArray(globalThis.__stage.covers?.all) && Array.isArray(globalThis.__stage.covers.steps), 'the stage is told what lies over it')
  await act(async () => root.unmount())
})
