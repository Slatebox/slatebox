// A talk whose plan did not come (the connection broke while Present asked for it) plays Slatebox's own sequence and has no
// saved copy. What somebody changes about its scenes is not saved then, and the page says so: "Not saved yet." with Save,
// which keeps the sequence as it plays, without asking the agent, and sends the scenes. The presenter (PresentSlate.jsx) with
// its scene editor in jsdom, over the server's own methods; the player and the drawing are stand-ins.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/scenes-not-saved.test.mjs
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import test, { after, afterEach, beforeEach } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'
import { absent } from './dom-assert.mjs'
import { misnamed } from './lib/spoken-names.mjs'

const PLAYER = 'exports.default = globalThis.__player'
const DRAWING = 'exports.default = async (slate) => globalThis.__drawing(slate); exports.stageFollowsHidden = () => () => {}; exports.retakeStage = async () => {}'
const STAND_INS = { 'meteor/react-meteor-data': 'exports.useTracker = (read) => read()', './presentations/BasePresent': PLAYER, './presentations/prepareSlateSurface': DRAWING }
const FRAME = { './LazyPresentSlate': 'exports.default = (props) => { globalThis.__presenter = props; return null }', './presentations/PresenterFrame': 'exports.default = ({ onExit, children }) => { globalThis.__exit = onExit; return children }; exports.PRESENTER_ESCAPE = "x"', '../common/confirm': 'exports.default = { show: (props) => globalThis.__confirm(props) }', '../router': 'exports.useParams = () => ({ id: "four" })', '../../api/client/creativeSlateStates': 'exports.CreativeStates = { findOne: () => null, find: () => ({ fetch: () => [] }) }; exports.NativePresentationStates = { findOne: () => null }', 'meteor/react-meteor-data': 'exports.useTracker = (read) => read()' }
const EDITOR = { './PresenterFrame': 'exports.PRESENTER_ESCAPE = "x"' }
const BY = { page: STAND_INS, frame: FRAME, editor: EDITOR }
const TABLES = [[/\/PresentSlate\.jsx$/, STAND_INS, 'page'], [/\/PresentSlateDialogue\.jsx$/, FRAME, 'frame'], [/\/SceneEditor\.jsx$/, EDITOR, 'editor']]
registerHooks({
  resolve: (spec, context, next) => { const [, , name] = TABLES.find(([from, table]) => from.test(context.parentURL ?? '') && Object.hasOwn(table, spec)) ?? []; return name ? { url: `stand-in:${name}:${spec}`, shortCircuit: true, format: 'commonjs' } : next(spec, context) },
  load: (url, context, next) => {
    if (url.endsWith('.css')) return { format: 'module', source: '', shortCircuit: true }
    const [, name, spec] = /^stand-in:(\w+):(.+)$/.exec(url) ?? []
    return name ? { format: 'commonjs', shortCircuit: true, source: BY[name][spec] } : next(url, context)
  },
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/four' })
after(() => dom.window.close())
const own = ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.ResizeObserver = dom.window.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.self = dom.window
globalThis.IS_REACT_ACT_ENVIRONMENT = true
for (const [side, px] of [['clientWidth', 1280], ['clientHeight', 800]]) Object.defineProperty(dom.window.HTMLElement.prototype, side, { get: () => px, configurable: true })
dom.window.Element.prototype.scrollTo = () => {}
dom.window.HTMLCanvasElement.prototype.getContext = (kind) => (kind === 'webgl2' ? { getExtension: () => null, getParameter: () => 'A graphics card' } : null)

const answers = []
let sent = []
meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/common/s3Utils', { putS3Object: async () => {}, copyS3Object() {}, deleteS3Object() {}, listS3Keys() {}, openS3Object() {}, readS3Object() {}, s3ObjectExists() {}, createCloudFrontInvalidation() {} })
meteor.mock('server/ai-control', { snapshotHolder: { current: () => null } })
meteor.mock('server/common/photo-clean', { PHOTO_CLEAN_LIMITS: { maxBytes: 1e6 }, PhotoRefused: class extends Error {}, photoKind: () => 'png', cleanPhoto: async (bytes) => ({ bytes, type: 'image/png', ext: 'png', width: 10, height: 10 }) })
meteor.mock('server/methods/ai/req', { default: async (opts) => { sent.push(opts); return answers.shift() ?? { abort: true, abortMessage: 'no provider in this test' } } })
meteor.mock('server/methods/ai/ai-settings', { auxCredential: async () => null, aiSettings: async () => ({}), resolveRequestConnection: async () => null, surfaceOffFor: async () => null, guardedFetch: () => fetch })
const { Meteor } = await import('meteor/meteor')
globalThis.Meteor = Meteor
Meteor.settings = { public: { env: 'dev', solids: { on: true } }, aws: { imageBucket: 'pictures', cloudUrl: 'https://files.example' } }
await import('../web/app/server/methods/presentations.js')
let connected = true
Object.assign(Meteor, { subscribe: () => ({ ready: () => true }), status: () => ({ connected }) })

const P = '../web/app/imports/ui/components/'
const { currentPresentation, isPresentOpen } = await import('../web/app/imports/ui/jotai/atoms.js')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')
globalThis.__player = React.forwardRef(function Player(props, ref) {
  React.useImperativeHandle(ref, () => ({ handleRestart() {}, setInitTransform() {}, goTo() {}, stage: () => null }))
  return React.createElement('div', null, React.createElement('div', { ref: props.containerRef }), props.renderCustomControls?.())
})
const { liftedSteps } = await import('../web/app/imports/api/common/presentation-lift.mjs')
const { stepKey } = await import('../web/app/imports/api/common/speaker-notes.mjs')
const { slateLayout } = await import('../web/app/server/methods/presentationLayout.mjs')
const { default: PresentSlate } = await import(`${P}PresentSlate.jsx`)
const { default: PresentSlateDialogue } = await import(`${P}PresentSlateDialogue.jsx`)

const note = (id, text, xPos, yPos) => ({ options: { id, text, xPos, yPos, width: 190, height: 90, vectorPath: 'rectangle', backgroundColor: '#7c9cc4' }, relationships: { associations: [] } })
const nodes = [['a', 'Rivers start as rain', 0, 0], ['b', 'Snow', 300, 0], ['c', 'Glaciers', 600, 0], ['d', 'Towns drink', 0, 900], ['e', 'Farms', 300, 900], ['f', 'The sea', 600, 900]].map((one) => note(...one))
const options = { id: 's1', name: 'Rivers' }
const slate = { shareId: 'four', options, nodes: { allNodes: nodes, one: (id) => nodes.find((each) => each.options.id === id) }, exportJSON: () => JSON.stringify({ options, nodes }) }
const { layout } = slateLayout({ options: {}, nodes })
globalThis.__drawing = async () => ({ svg: '<svg/>', rawSvg: '<svg/>', orient: { x: 0, y: 0, width: 900, height: 1000 }, layout })
const PLAN = { json: { content: [{ type: 'tool_use', id: 't1', input: { name: 'The river', description: 'Water', openingNotes: '', closingNotes: '', segments: [
  { nodeIds: ['a', 'b', 'c'], narrative: 'Where it starts', duration: 3000, layout: 'group' }, { nodeIds: ['d', 'e', 'f'], narrative: 'Who drinks it', duration: 3000, layout: 'group' }] } }] } }

const settle = (ms = 20) => act(async () => { await new Promise((done) => { setTimeout(done, ms) }) })
async function until(what, why) { for (let i = 0; i < 200; i += 1) { const found = what(); if (found) return found; await settle() } throw new Error(`never came: ${why}. ${document.body.textContent.slice(0, 400)}`) }
const button = (words) => [...document.querySelectorAll('button')].find((each) => (each.getAttribute('aria-label') || each.textContent.trim()) === words)
const press = (what) => act(async () => { what.click() })
const page = () => document.body.textContent
const rows = () => meteor.db.slatePresentations.find({ slateShareId: 'four' }, { sort: { version: 1 } }).toArray()

/** The page's own calls, to the real server. broken(name, input): whether this one's connection breaks: 'before' the server has it, 'after' (it did its work, and the answer is lost), or 'none' (asked before the plan was kept: there are no decks). */
let broken = () => ''
const calls = []
const { error: printed } = console
beforeEach(async () => {
  meteor.resetDb()
  answers.length = 0; sent = []; calls.length = 0; connected = true; broken = () => ''
  await meteor.db.users.insertMany([{ _id: 'ana', profile: { name: 'Ana' } }])
  await meteor.db.slates.insertOne({ _id: 's1', shareId: 'four', userId: 'ana', options, nodes })
  Meteor.callAsync = async (name, input) => {
    calls.push({ name, input })
    const how = broken(name, input)
    if (how === 'none') return { presentations: [] }
    if (how === 'before') throw new Error('It took too long')
    const answer = await meteor.call(name, { userId: 'ana' }, structuredClone(input))
    if (how === 'after') throw new Error('The connection broke')
    return answer
  }
  console.error = (...what) => { if (!/connection broke|too long|Not connected|saved copy/i.test(what.map((one) => one?.message ?? one).join(' '))) printed(...what) }
})
const open = new Set() // (a test that fails leaves its page up)
afterEach(async () => { for (const close of open) await close() })
after(() => { console.error = printed })

async function present() {
  const store = createStore(), host = document.createElement('div'), leaving = { current: false }
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(PresentSlate, { slate, canAuthor: true, leaving }))) })
  const now = () => store.get(currentPresentation)
  await until(() => now().viewpoints.length, 'its steps')
  const close = async () => { open.delete(close); await act(async () => root.unmount()); host.remove() }
  open.add(close)
  return { now, leaving, at: (currentView) => act(async () => { store.set(currentPresentation, (was) => ({ ...was, currentView })) }), close }
}
/** The presenter where the plan did not come, on a step that is in 3D now, with the editor open. */
async function lost(how = 'before') {
  broken = (name, { asItPlays } = {}) => (/analyze/i.test(name) && !asItPlays ? how : /forPlayer/i.test(name) && how === 'after' ? 'none' : '')
  const talk = await present()
  const at = talk.now().viewpoints.findIndex((step, k) => k > 0 && step.nodeIds.length > 1)
  await talk.at(at)
  await press(await until(() => { const found = button('3D'); return found && !found.getAttribute('aria-disabled') && found }, 'the switch'))
  await until(() => liftedSteps(talk.now().viewpoints).includes(at), 'the step rises')
  await settle(60)
  return { ...talk, step: at, key: stepKey(talk.now().viewpoints[at]) }
}
const editor = async () => { await press(button('Angle & light')); return until(() => document.querySelector('[data-scene-panel]'), 'the editor') }

test('no saved copy: the page never says "saved"; Save makes the copy without the agent, sends the scenes, and they are there when the talk is opened again', async () => {
  const talk = await lost()
  assert.match(page(), /Not saved yet\. Press Angle & light, then Save\./)
  assert.equal((await rows()).length, 0)
  assert.equal(talk.leaving.current, true, 'closing would ask first')
  const panel = await editor()
  assert.match(panel.textContent, /Not saved yet\./)
  assert.doesNotMatch(panel.textContent, /is saved/)
  await press(document.querySelector('[data-scene-stop="left"]'))
  await settle(40)
  assert.doesNotMatch(panel.textContent, /is saved|Saving/)
  // the connection is still away
  connected = false
  await press(document.querySelector('[data-scene-save]')); await settle(40)
  assert.match(panel.textContent, /Not saved\. Check your connection and try again\./)
  connected = true
  broken = (name) => (/analyze/i.test(name) ? 'before' : '')
  await press(document.querySelector('[data-scene-save]')); await settle(40)
  assert.match(panel.textContent, /Not saved\. Check your connection and try again\./)
  assert.equal((await rows()).length, 0)
  // and back
  broken = () => ''
  const asked = sent.length
  await press(document.querySelector('[data-scene-save]'))
  await until(() => /Every change is saved\./.test(panel.textContent), 'it is saved')
  assert.equal(sent.length, asked, 'no agent is asked')
  absent(document, '[data-scene-save]')
  assert.equal(talk.leaving.current, false)
  const [row, more] = await rows()
  assert.equal(more, undefined, 'one copy')
  const kept = row.viewpoints.find((step) => stepKey(step) === talk.key && step.lift)
  assert.ok(kept.lift.set && kept.lift.turn < 0, JSON.stringify(kept.lift))
  // Undo goes on over what was changed before there was a copy
  const mine = talk.now().viewpoints[talk.step].lift
  await press(document.querySelector('[data-scene-undo]')); await settle(60)
  assert.equal((await rows())[0].viewpoints[talk.step].lift.turn, undefined, 'taken back on the server too')
  await press(document.querySelector('[data-scene-stop="left"]')); await settle(60)
  await talk.close()
  const again = await present()
  await until(() => liftedSteps(again.now().viewpoints).length, 'its 3D is there again')
  assert.deepEqual(again.now().viewpoints[talk.step].lift.turn, mine.turn)
  await again.close()
})

test('the plan did get there and only its answer was lost: Save finds it, offers it, and the scene is on its step with the same notes', async () => {
  answers.push(PLAN)
  const talk = await lost('after')
  await editor()
  const asked = sent.length
  assert.equal((await rows()).length, 1)
  broken = () => ''
  await press(document.querySelector('[data-scene-save]'))
  await until(() => button('Use it'), 'the plan is offered')
  await until(() => !document.querySelector('[data-scene-save]'), 'it is saved')
  await settle(80)
  assert.equal(sent.length, asked)
  const kept = await rows()
  assert.equal(kept.length, 1)
  assert.equal(kept[0].automatic, false)
  assert.deepEqual(liftedSteps(kept[0].viewpoints).map((k) => stepKey(kept[0].viewpoints[k])), [talk.key])
  await talk.close()
})

test('what was changed while nothing was saved goes in its order: taken back it is not there, and one more step is', async () => {
  const talk = await lost(), count = talk.now().viewpoints.length
  await editor()
  await press(document.querySelector('[data-scene-stop="right"]'))
  await press(document.querySelector('[data-scene-undo]'))
  await press(document.querySelector('[data-scene-add]')); await settle(40)
  assert.equal(talk.now().viewpoints.length, count + 1)
  await press(document.querySelector('[data-scene-save]'))
  await until(() => /Every change is saved\./.test(page()), 'it is saved')
  const [row] = await rows()
  assert.equal(row.viewpoints.length, count + 1)
  assert.deepEqual(row.viewpoints.map((step) => step.lift?.turn ?? null), talk.now().viewpoints.map((step) => step.lift?.turn ?? null))
  await talk.close()
})

test('the plan is asked for again: what was changed is saved first, and is in the new one', async () => {
  const talk = await lost()
  assert.deepEqual(misnamed(document.body), [], 'the chip that says who directed it is called so')
  await press(document.querySelector('.sb-presentation-plan-chip'))
  const again = await until(() => document.querySelector('.sb-presentation-plan-retry'), 'Try again')
  broken = (name) => (/analyze/i.test(name) ? 'before' : '')
  await press(again); await settle(60)
  assert.match(page(), /Not saved\. Check your connection and try again\./)
  assert.ok(liftedSteps(talk.now().viewpoints).includes(talk.step), 'nothing is thrown away')
  broken = () => ''
  answers.push(PLAN)
  await press(document.querySelector('.sb-presentation-plan-retry'))
  await until(() => talk.now().presentationName === 'The river', 'the plan plays')
  assert.deepEqual(liftedSteps(talk.now().viewpoints).map((k) => stepKey(talk.now().viewpoints[k])), [talk.key])
  await talk.close()
})

test('closing with changes that are not saved asks first; with none it closes', async () => {
  const store = createStore(), host = document.createElement('div'), asked = []
  document.body.append(host)
  let answer = false
  globalThis.__confirm = async (props) => { asked.push(props); return answer }
  store.set(isPresentOpen, true)
  const root = createRoot(host)
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(PresentSlateDialogue, { slate }))) })
  const exit = () => act(async () => { await globalThis.__exit() })
  globalThis.__presenter.leaving.current = true
  await exit()
  assert.deepEqual(asked[0].actionItems.map(({ label }) => label), ['Close without saving', 'Keep editing'])
  assert.equal(store.get(isPresentOpen), true, 'kept open')
  answer = true
  await exit()
  assert.equal(store.get(isPresentOpen), false)
  await act(async () => { store.set(isPresentOpen, true) })
  globalThis.__presenter.leaving.current = false
  await exit()
  assert.equal(asked.length, 2, 'nothing to lose, nothing asked')
  assert.equal(store.get(isPresentOpen), false)
  await act(async () => root.unmount()); host.remove()
})
