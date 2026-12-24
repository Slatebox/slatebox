// 3D asked for in the presenter while Slatebox's plan is ready and waits to be used: the page still plays the automatic
// sequence, the plan is what is kept, and it has another number of steps. The presenter (PresentSlate.jsx) in jsdom, over the
// server's own way of keeping a scene; the player and the drawing are stand-ins.
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import test from 'node:test'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'

const PLAYER = 'exports.default = globalThis.__player'
const DRAWING = 'exports.default = async (slate) => globalThis.__drawing(slate); exports.stageFollowsHidden = () => () => {}; exports.retakeStage = async () => {}'
const STAND_INS = { 'meteor/react-meteor-data': 'exports.useTracker = (read) => read()', './presentations/BasePresent': PLAYER, './presentations/prepareSlateSurface': DRAWING }
registerHooks({
  resolve: (spec, context, next) => (Object.hasOwn(STAND_INS, spec) && /\/PresentSlate\.jsx$/.test(context.parentURL ?? '') ? { url: `stand-in:${spec}`, shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url.startsWith('stand-in:') ? { format: 'commonjs', shortCircuit: true, source: STAND_INS[url.slice(9)] } : next(url, context)),
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123' })
const own = ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

dom.window.HTMLCanvasElement.prototype.getContext = (kind) => (kind === 'webgl2' ? { getExtension: () => null, getParameter: () => 'A graphics card' } : null)

const P = '../web/app/imports/ui/components/'
const { Meteor } = await import('meteor/meteor')
globalThis.Meteor = Meteor
Object.assign(Meteor, { subscribe: () => ({ ready: () => true }), status: () => ({ connected: true }), userId: () => null, user: () => null })
Meteor.settings.public = { ...Meteor.settings.public, solids: { on: true } }
const { currentPresentation } = await import('../web/app/imports/ui/jotai/atoms.js')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')
globalThis.__player = React.forwardRef(function Player(props, ref) {
  React.useImperativeHandle(ref, () => ({ handleRestart() {}, setInitTransform() {} }))
  return React.createElement('div', { ref: props.containerRef }, props.renderCustomControls?.())
})
const { saveScenes } = await import('../web/app/server/methods/presentationScenes.mjs')
const { layoutOfNodes } = await import('../web/app/imports/api/common/slate-layout-core.mjs')
const { cleanLift, liftedSteps, patchedLift } = await import('../web/app/imports/api/common/presentation-lift.mjs')
const { stepKey } = await import('../web/app/imports/api/common/speaker-notes.mjs')
const { pushInDeckRecord } = await import(`${P}presentations/presentationPushIns.mjs`)
const { carryLifts, missingWords } = await import(`${P}presentations/liftApply.mjs`)
const { default: PresentSlate } = await import(`${P}PresentSlate.jsx`)

const note = (id, text, xPos, yPos, children = []) => ({ options: { id, text, xPos, yPos, width: 190, height: 90, backgroundColor: '#7c9cc4' }, relationships: { associations: children.map((childId) => ({ childId, parentId: id })) } })
const nodes = [note('root', 'The shop', 600, 0, ['g1', 'g2', 'g3']), ...['g1', 'g2', 'g3'].flatMap((group, i) => [
  note(group, `Group ${i + 1}`, i * 600, 300, ['a', 'b', 'c'].map((k) => group + k)),
  ...['a', 'b', 'c'].map((k, j) => note(group + k, `Point ${k} of ${i + 1}\nmore about it`, i * 600 - 150 + j * 220, 560)),
])]
const options = { name: 'The shop' }
const slate = { shareId: 'abc123', options, nodes: { allNodes: nodes, one: (id) => nodes.find((each) => each.options.id === id) }, exportJSON: () => JSON.stringify({ options, nodes }) }
const { layout } = layoutOfNodes(nodes)
globalThis.__drawing = async () => ({ svg: '<svg/>', rawSvg: '<svg/>', orient: { x: 0, y: 0, width: 2000, height: 800 }, layout })
const automatic = pushInDeckRecord({ layout, name: options.name })

const settle = (ms = 20) => act(async () => { await new Promise((done) => { setTimeout(done, ms) }) })
async function until(what, why) { for (let i = 0; i < 200; i += 1) { const found = what(); if (found) return found; await settle() } throw new Error(`never came: ${why}`) }
const button = (words) => [...document.querySelectorAll('button')].find((each) => (each.getAttribute('aria-label') || each.textContent.trim()) === words)
const press = (what) => act(async () => { what.click() })
const lifted = (steps) => liftedSteps(steps).map((index) => stepKey(steps[index]))
const put = (row, path, value) => { const parts = path.split('.'), last = parts.pop(), on = parts.reduce((at, part) => (at[part] ??= {}), row); if (value === undefined) delete on[last]; else on[last] = value }

/** The server with one kept deck, the agent's. */
function server(viewpoints, look = {}) {
  const row = { _id: 'plan', version: 1, automatic: false, name: 'The plan', viewpoints: structuredClone(viewpoints), ...structuredClone(look) }, refused = []
  let answer = null
  Meteor.callAsync = async (name, input) => {
    if (/analyze/i.test(name)) { await new Promise((done) => { answer = done }); return { ...structuredClone(row), presentationId: 'plan' } }
    if (!/update/i.test(name)) return { presentations: [structuredClone(row)] }
    assert.deepEqual(Object.keys(input).sort(), ['presentationId', 'scenes'], 'only the steps in 3D are sent')
    const { problem } = await saveScenes({ find: async () => structuredClone(row), update: async (_where, { $set = {}, $unset = {} }) => { for (const [path, value] of Object.entries($set)) put(row, path, value); for (const path of Object.keys($unset)) put(row, path); return 1 } }, input)
    if (problem) { refused.push(problem); throw Object.assign(new Error(problem), { error: problem, reason: 'This presentation changed somewhere else.' }) }
    return { saved: true }
  }
  return { row, refused, plan: async () => { await until(() => answer, 'the plan was asked for'); await act(async () => { answer() }) } }
}
/** The presenter, open on the slate. at(step): it goes there. */
async function present() {
  const store = createStore(), root = createRoot(document.getElementById('host'))
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(PresentSlate, { slate, canAuthor: true }))) })
  const now = () => store.get(currentPresentation)
  await until(() => now().viewpoints.length, 'its steps')
  return { now, at: (currentView) => act(async () => { store.set(currentPresentation, (was) => ({ ...was, currentView })) }), close: () => act(async () => root.unmount()) }
}
/** Past the start when the plan comes: it waits, and 3D is pressed on the step that is showing. */
async function pressed(kept, at) {
  const talk = await present()
  await talk.at(at)
  await kept.plan()
  await until(() => button('Use it'), 'the plan is offered')
  await until(() => button('Present in 3D') && !button('Present in 3D').disabled, 'the 3D button')
  await press(button('Present in 3D'))
  await until(() => liftedSteps(talk.now().viewpoints).includes(at), 'the step rises')
  await settle(80)
  return talk
}
/** The next showing, the plan being there before Next is pressed. */
async function nextShowing(kept) {
  const talk = await present()
  await kept.plan()
  await until(() => talk.now().presentationName === 'The plan', 'the plan plays')
  const { viewpoints } = talk.now()
  await talk.close()
  return viewpoints
}

const sequence = automatic.viewpoints
// a step about one group: it is in the automatic sequence once
const middle = sequence.findIndex((step, index) => index > 0 && !['title', 'cover', 'finale'].includes(step.layout) && sequence.filter((each) => stepKey(each) === stepKey(step)).length === 1)
const words = (steps) => steps.map((step) => step.narrative ?? '')
// the agent's plan, with an art direction of its own: fewer steps
const fewer = (() => { const steps = automatic.direction.steps, keep = steps.filter((step, index) => index < 2 || index % 2 === 0 || stepKey(step) === stepKey(sequence[middle])); return pushInDeckRecord({ layout, name: options.name, direction: { ...automatic.direction, steps: keep } }) })()

test('the two decks here are as in the presenter: other steps, one of them about the same notes', () => {
  assert.ok(middle > 0 && sequence.length > 5)
  assert.notEqual(fewer.viewpoints.length, sequence.length)
  assert.ok(fewer.viewpoints.some((step) => stepKey(step) === stepKey(sequence[middle])))
})

test('a step put in 3D while the plan waits is in 3D in the plan: once it is used, and at the next showing', async () => {
  const kept = server(fewer.viewpoints, { direction: fewer.direction, style: fewer.style }), before = structuredClone(kept.row), key = stepKey(sequence[middle])
  const talk = await pressed(kept, middle)
  assert.deepEqual(kept.refused, [])
  assert.doesNotMatch(document.body.textContent, /could not be saved|for now only/)
  assert.equal(talk.now().viewpoints.length, sequence.length, 'nobody is moved: the sequence on the screen goes on')
  assert.ok(lifted(kept.row.viewpoints).includes(key), 'kept, on the step about the same notes')
  assert.deepEqual([kept.row.viewpoints.map(stepKey), words(kept.row.viewpoints), kept.row.style, kept.row.direction.steps.length], [before.viewpoints.map(stepKey), words(before.viewpoints), before.style, before.direction.steps.length], 'the plan is as it was')
  await press(button('Use it'))
  await until(() => talk.now().presentationName === 'The plan', 'the plan plays')
  assert.deepEqual(lifted(talk.now().viewpoints), lifted(kept.row.viewpoints), 'used now, it is in 3D where it is kept so')
  await talk.close()
  assert.ok(lifted(await nextShowing(kept)).includes(key))
})

test('as many steps in another order: the step with the same notes is meant, never the one with the same number', async () => {
  const turned = [sequence[0], ...sequence.slice(1, -1).reverse(), sequence.at(-1)].map(({ nodeIds, narrative, duration, layout: as }) => ({ nodeIds, narrative, duration, layout: as }))
  const at = sequence.findIndex((step, index) => index > 0 && index < sequence.length - 1 && stepKey(step) !== stepKey(turned[index]) && sequence.filter((each) => stepKey(each) === stepKey(step)).length === 1)
  const kept = server(turned), talk = await pressed(kept, at)
  assert.deepEqual(kept.refused, [])
  assert.deepEqual(new Set(lifted(kept.row.viewpoints)), new Set(lifted(talk.now().viewpoints)))
  await talk.close()
})

test('settled again while the plan waits, it is flat there too', async () => {
  const kept = server(fewer.viewpoints, { direction: fewer.direction, style: fewer.style }), talk = await pressed(kept, middle), key = stepKey(sequence[middle])
  await press(await until(() => button('Present flat'), 'the button turns'))
  await settle(80)
  assert.deepEqual(kept.refused, [])
  assert.ok(!lifted(kept.row.viewpoints).includes(key) && !lifted(talk.now().viewpoints).includes(key))
  await talk.close()
})

const HAND = { move: 'follow', turn: 40, tilt: 66, light: { warmth: 0.4 }, look: 'night', set: true }
const inFewer = fewer.viewpoints.findIndex((step) => stepKey(step) === stepKey(sequence[middle]))
// another step about one group, which the first press puts in 3D too
const beside = fewer.viewpoints.findIndex((step, k) => k > 0 && k !== inFewer && !['title', 'cover', 'finale'].includes(step.layout) && step.nodeIds.length === 4)
const planWith = (at, lift) => server(fewer.viewpoints.map((step, k) => (k === at ? { ...step, lift } : step)), { direction: fewer.direction, style: fewer.style })
test('a scene somebody set by hand in the plan stays as it is: on the step that is pressed, and on every other', async () => {
  assert.ok(inFewer > 0 && beside > 0)
  for (const at of [inFewer, beside]) {
    const kept = planWith(at, HAND), talk = await pressed(kept, middle)
    assert.deepEqual([kept.refused, cleanLift(kept.row.viewpoints[at].lift)], [[], cleanLift(HAND)], `step ${at}`)
    assert.ok(lifted(kept.row.viewpoints).includes(stepKey(sequence[middle])))
    await talk.close()
  }
})
test('a step somebody made flat in the plan: it rises where it is pressed, with its scene, and stays flat where another is', async () => {
  for (const [at, off] of [[inFewer, undefined], [beside, true]]) {
    const kept = planWith(at, { ...HAND, off: true }), talk = await pressed(kept, middle)
    assert.deepEqual([kept.refused, cleanLift(kept.row.viewpoints[at].lift)], [[], cleanLift({ ...HAND, off })], `step ${at}`)
    await talk.close()
  }
})
test('what another window changed on that scene meanwhile stays too: only what was asked for is written', async () => {
  const kept = planWith(inFewer, HAND), talk = await present()
  await talk.at(middle)
  await kept.plan()
  await until(() => button('Use it'), 'the plan is offered')
  for (const steps of [kept.row.viewpoints, kept.row.deck?.steps ?? []]) if (steps[inFewer]) steps[inFewer].lift = { ...HAND, turn: 90 }
  await press(await until(() => button('Present in 3D') && !button('Present in 3D').disabled && button('Present in 3D'), 'the 3D button'))
  await settle(80)
  assert.deepEqual([kept.refused, cleanLift(kept.row.viewpoints[inFewer].lift)], [[], cleanLift({ ...HAND, turn: 90 })])
  await talk.close()
})
test('pressed and settled again: the scene set by hand is there still, turned off', async () => {
  const kept = planWith(inFewer, HAND), talk = await pressed(kept, middle)
  await press(await until(() => button('Present flat'), 'the button turns'))
  await settle(80)
  assert.deepEqual([kept.refused, cleanLift(kept.row.viewpoints[inFewer].lift)], [[], cleanLift({ ...HAND, off: true })])
  await talk.close()
})

test('a plan without such a step: the step stays in 3D on the screen, the plan is not touched, and the page says so', async () => {
  const kept = server([{ nodeIds: ['root', 'g1a'], narrative: 'One', duration: 3000 }, { nodeIds: ['g2b', 'g3c'], narrative: 'Two', duration: 3000 }, { nodeIds: ['g1b', 'g3a'], narrative: 'Three', duration: 3000 }]), before = structuredClone(kept.row)
  const talk = await pressed(kept, middle)
  assert.deepEqual(kept.refused, [])
  assert.ok(liftedSteps(talk.now().viewpoints).includes(middle))
  assert.deepEqual(kept.row, before)
  assert.match(document.body.textContent, /This step is in 3D for now only\. Slatebox's plan, which plays next time, has no step like it: press Use it, then 3D\./)
  await talk.close()
})

test('with the plan on the screen, 3D is kept as always', async () => {
  const kept = server(fewer.viewpoints, { direction: fewer.direction, style: fewer.style }), talk = await present()
  await kept.plan()
  await until(() => talk.now().presentationName === 'The plan', 'the plan plays')
  const at = talk.now().viewpoints.findIndex((step) => stepKey(step) === stepKey(sequence[middle]))
  await talk.at(at)
  await press(await until(() => button('Present in 3D') && !button('Present in 3D').disabled && button('Present in 3D'), 'the 3D button'))
  await until(() => liftedSteps(talk.now().viewpoints).includes(at), 'the step rises')
  await settle(80)
  assert.deepEqual(kept.refused, [])
  assert.deepEqual(liftedSteps(kept.row.viewpoints), liftedSteps(talk.now().viewpoints))
  await talk.close()
})

test('what is asked in words changes that one thing of a scene there: the move, the light or the calm', () => {
  const from = [{ nodeIds: ['a'] }, { nodeIds: ['b'], lift: { move: 'rise', turn: 10 } }], onto = [{ nodeIds: ['a'] }, { nodeIds: ['b'], lift: { ...HAND, calm: true } }]
  const there = (ask, lift, on = onto) => carryLifts({ ask, lifts: [{ step: 1, lift }], from, onto: on }).changes.map((change) => patchedLift(on[1].lift, change))[0]
  const { light: _light, ...unlit } = HAND
  assert.deepEqual(there({ want: 'on', step: 1, move: 'layers' }, { move: 'layers', turn: 10 }), cleanLift({ ...HAND, calm: true, move: 'layers' }))
  assert.deepEqual(there({ want: 'look', look: 'day' }, { move: 'rise', turn: 10, look: 'day' }), cleanLift({ ...unlit, calm: true, look: 'day' }), 'another look brings its own light')
  assert.deepEqual(there({ want: 'calm', on: false }, { move: 'rise', turn: 10 }), cleanLift(HAND))
  assert.deepEqual(there({ want: 'calm' }, { move: 'rise', turn: 10, calm: true }, [from[0], { nodeIds: ['b'], lift: { ...HAND, off: true } }]), cleanLift({ ...HAND, calm: true, off: true }), 'what is flat stays flat')
})

test('lifts go to the step with the same notes, at the same turn, and never to a title or an ending instead', () => {
  const step = (ids, as) => ({ nodeIds: ids.split(''), ...(as && { layout: as }) }), lift = cleanLift({ move: 'rise' })
  const from = [step('abcd', 'title'), step('abcd', 'overview'), step('ab'), step('cd')]
  const all = [1, 2, 3].map((at) => ({ step: at, lift }))
  assert.deepEqual(carryLifts({ lifts: all, from, onto: [step('dcba', 'title'), step('cd'), step('abcd'), step('a')] }), { changes: [{ step: 1, lift }, { step: 2, lift }], missing: [2] })
  assert.deepEqual(carryLifts({ lifts: [all[0]], from, onto: [step('abcd', 'title'), step('ab'), step('abcd', 'finale')] }), { changes: [], missing: [1] })
  const up = carryLifts({ lifts: [], from, onto: [step('a'), { ...step('ab'), lift }], flat: true }).changes
  assert.deepEqual(up, [{ step: 1, set: { off: true }, unset: ['set'] }], 'the whole talk flat: what only the plan has in 3D too')
  assert.equal(missingWords(0, 3), '')
  assert.match(missingWords(1, 3), /^3D is kept for 2 of 3 steps\./)
  assert.match(missingWords(2, 2), /^These steps are in 3D for now only\..* no steps like them/)
})
