// A slate of one or two notes, presented (smallTalk.mjs). Where 3D is on it plays on the live stage as a larger one does,
// with its simple steps, its words over the stage and the 3D button; where 3D is off it plays the slate's drawing, as it
// always did. Here: PresentSlate.jsx in jsdom (the drawing, the player and the graphics chip stand-ins), the player itself
// (BasePresent.jsx, its stage a stand-in), the rule that chooses the steps, publishing over a database in memory, and what a
// published talk and a follower are given.
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'
import { misnamed } from './lib/spoken-names.mjs'
import { absent, none } from './dom-assert.mjs'

const STAND_INS = {
  './presentations/prepareSlateSurface': 'exports.default = async () => globalThis.__surface; exports.retakeStage = async () => {}; exports.stageFollowsHidden = () => () => {}',
  './presentations/BasePresent': "const React = require('react'); exports.default = React.forwardRef((props, ref) => { React.useImperativeHandle(ref, () => ({ handleRestart() {}, setInitTransform() {}, handleNavigate() {} })); globalThis.__player = props; return React.createElement('div', { ref: props.containerRef }, props.renderCustomControls ? props.renderCustomControls() : null) })",
  './presentations/liftLoader.mjs': 'export const drawsSolids = () => true; export const flatWords = String; export const loadLift = async () => null',
  './PayNotice': 'exports.default = () => null',
  './library/PublishStatus': 'exports.default = () => null',
  './liveDeckStack.mjs': 'export const mountPresentation = async (o) => { const it = { deck: o.deck, lifts: null, at: null }; globalThis.__stage = it; return { setInset() {}, setWords() {}, setLifts(list) { it.lifts = list }, goTo: async (i) => { it.at = i }, destroy() { it.gone = true }, resize() {} } }',
}
const HERE = createRequire(import.meta.url).resolve('../web/app/package.json')
// a stand-in is the kind of module it stands in for (jsx-render.mjs keeps an .mjs file an import)
const kind = (name) => (name.endsWith('.mjs') ? 'module' : 'commonjs')
registerHooks({
  resolve: (spec, context, next) => (Object.hasOwn(STAND_INS, spec) && /\/(PresentSlate|LiveStage)\.jsx$/.test(context.parentURL ?? '') ? { url: `stand-in:${spec}`, shortCircuit: true, format: kind(spec) }
    : spec === 'react' && context.parentURL?.startsWith('stand-in:') ? next(createRequire(HERE).resolve('react'), context) : next(spec, context)),
  load: (url, context, next) => (url.startsWith('stand-in:') ? { format: kind(url), shortCircuit: true, source: STAND_INS[url.slice(9)].replace("require('react')", 'globalThis.__react') } : next(url, context)),
})
globalThis.__react = React

process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const appRequire = createRequire(HERE)
const { Meteor } = await import('meteor/meteor')
await import('../web/app/server/permissions.js')
const { createPresentationFor } = await import('../web/app/server/methods/presentations.js')
const { liveDeckFrom } = await import('../web/app/server/actions/presentations-live.mjs')
const { deckRecord, liveDeckLook } = await import('../web/app/server/methods/presentationDeck.mjs')

const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123' })
const own = ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'getSelection']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
// (jsdom has none, and lays nothing out)
globalThis.ResizeObserver = class { observe() {} disconnect() {} }

const ui = '../web/app/imports/ui/components/'
const { default: PresentSlate } = await import(`${ui}PresentSlate.jsx`)
const { default: BasePresent } = await import(`${ui}presentations/BasePresent.jsx`)
const { playerCanPlay, publishedLook } = await import(`${ui}presentations/libraryPlay.mjs`)
const { pageSteps } = await import(`${ui}presentations/designPlay.mjs`)
const { frameOf } = await import(`${ui}presentations/presentationSteps.mjs`)
const { default: buildFallbackPresentation } = await import(`${ui}presentations/buildFallbackPresentation.mjs`)
const { normalizePresentationPlan } = await import(`${ui}presentations/presentationPlan.mjs`)
const { cameraDeck } = await import(`${ui}presentations/presentationBake.mjs`)
const { WHY_FLAT, liftPlan } = await import(`${ui}presentations/liftPlan.mjs`)
const { liftedSteps } = await import('../web/app/imports/api/common/presentation-lift.mjs')
const { currentPresentation } = await import('../web/app/imports/ui/jotai/atoms.js')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')
globalThis.Meteor = Meteor

const turn3d = (on) => { process.env.SLATEBOX_3D = on ? '1' : '0'; Meteor.settings.public = { ...Meteor.settings.public, solids: { on } } }
const COLORS = ['#ffd54f', '#37474f', '#7cb342']
const note = (id, k, more = {}) => ({ options: { id, text: `The ${id}`, xPos: k * 500, yPos: 0, width: 200, height: 120, shape: 'rectangle', vectorPath: 'rectangle', backgroundColor: COLORS[k], foregroundColor: '#222222', fontSize: 24, fontFamily: 'Arial', opacity: 1, ...more }, relationships: { associations: [] } })
const slateOf = (count, more) => ({ options: { name: 'Plan', containerStyle: { backgroundColor: '#ffffff' } }, nodes: ['sun', 'moon', 'star'].slice(0, count).map((id, k) => note(id, k, more)) })
const layoutOf = ({ nodes }) => ({ nodes: nodes.map(({ options: o }) => ({ nodeId: o.id, description: o.text, metrics: { bbox: { x: o.xPos, y: o.yPos, width: o.width, height: o.height }, rotation: 0 }, childrenNodes: [] })) })
const settle = async (times = 4) => { for (let i = 0; i < times; i += 1) await act(async () => { await new Promise((done) => { setTimeout(done, 15) }) }) }

/** Present on this slate, its server's answer to the plan call `kept`. → the page */
async function present(slate, { on = true, kept = null, canAuthor = true, live = null, saved = null, nodes = [], published = 'https://example.com/present/abc123', up = false, decks = null } = {}) {
  turn3d(on)
  const layout = layoutOf(slate)
  globalThis.__surface = { svg: '<svg width="1000" height="200"/>', rawSvg: '<svg/>', orient: { left: 0, top: 0, width: 1000, height: 200 }, layout }
  const calls = []
  Meteor.callAsync = async (name, args) => {
    calls.push([name, args])
    if (name === 'presentations.forPlayer') return args.asPublished ? { presentation: saved } : { presentations: decks ?? [{ _id: 'p1', version: 1, showNarrative: true, ...(up && { isPublished: true }) }], mayPublish: true }
    if (name === 'presentations.analyze') return kept ?? { presentationId: 'p1', version: 1, automatic: true, trivial: true, name: 'Plan', viewpoints: [] }
    if (name === 'presentations.update') return { presentationId: 'p1' } // (null is the answer to somebody who is signed out)
    if (name === 'presentations.publish') return published
    return null
  }
  const engine = { shareId: 'abc123', options: slate.options, nodes: { allNodes: nodes, one: (id) => nodes.find(({ options }) => options.id === id) ?? null }, exportJSON: () => JSON.stringify(slate) }
  const store = createStore(), host = document.getElementById('host'), root = createRoot(host)
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(PresentSlate, { slate: engine, canAuthor, workshop: null, live }))) })
  await settle()
  const now = () => store.get(currentPresentation)
  const button = (side = '3d') => host.querySelector(`[data-present-side="${side}"]`)
  return {
    now, calls, button, host, look: () => now().deckLook, player: () => globalThis.__player, lifted: () => liftedSteps(now().viewpoints),
    at: (view) => act(async () => store.set(currentPresentation, (prev) => ({ ...prev, currentView: view }))),
    press: async (el) => { await act(async () => { el.click() }); await settle() },
    close: () => act(async () => root.unmount()),
  }
}

test('3D on: one note or two play on the live stage with the 3D button, their steps the simple ones, and no agent is asked', async () => {
  for (const [count, steps] of [[1, 1], [2, 4]]) {
    const slate = slateOf(count), page = await present(slate)
    try {
      assert.deepEqual(page.look(), { stage: true, direction: null, style: null }, `${count}: the live stage, and nothing worn`)
      assert.ok(page.button(), `${count}: the 3D button`)
      assert.ok(page.host.querySelector('[data-present-more]'), 'and the sheet, where a phone has its 3D switch')
      assert.equal(page.player().captions, true, 'its words stand over the stage')
      assert.deepEqual(JSON.parse(page.player().stageJSON).nodes.map(({ options }) => options.id), slate.nodes.map(({ options }) => options.id))
      const { viewpoints } = page.now(), simple = buildFallbackPresentation(layoutOf(slate), 'Plan').viewpoints
      assert.deepEqual(viewpoints.map(({ nodeIds, narrative, duration }) => ({ nodeIds, narrative, duration })), simple.map(({ nodeIds, narrative, duration }) => ({ nodeIds, narrative, duration })))
      assert.equal(viewpoints.length, steps)
      assert.ok(viewpoints.every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y)), 'each still has its place in the drawing, for a published talk and its scenes')
      assert.ok(page.calls.every(([name]) => name.startsWith('presentations.')))
    } finally { await page.close() }
  }
})

test('3D off: one note or two play the slate\'s drawing, with no 3D button and no stage, and nothing of 3D is published', async () => {
  window.matchMedia = (query) => ({ matches: /min-width/.test(query), media: query, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) // (a wide screen)
  for (const count of [1, 2]) {
    const page = await present(slateOf(count), { on: false })
    try {
      assert.equal(page.look(), null)
      assert.equal(page.now().slateJSON, null)
      none(page.button())
      assert.ok(!page.player().captions)
      absent(page.host, '[data-present-more]', 'its bar is the one it had')
    } finally { await page.close() }
  }
  delete window.matchMedia
})

test('an empty slate has no stage and no 3D button: there is nothing to show', async () => {
  const page = await present({ ...slateOf(0) })
  try { assert.equal(page.look(), null); none(page.button()) } finally { await page.close() }
})

test('3D on: a press puts the note\'s step in 3D and keeps it, the offer over it does the other note\'s too, and 2D lays one flat again', async () => {
  const page = await present(slateOf(2))
  try {
    await page.at(1)
    await page.press(page.button())
    assert.deepEqual(page.lifted(), [1], 'this step only')
    assert.equal(page.button().getAttribute('aria-pressed'), 'true')
    await page.press(page.host.querySelector('[data-present-whole] button'))
    assert.deepEqual(page.lifted(), [1, 2], 'each note; it opens and ends flat')
    await settle()
    const saves = page.calls.filter(([name]) => name === 'presentations.update')
    assert.deepEqual(saves.map(([, args]) => [args.presentationId, [...new Set(args.scenes.map(({ step }) => step))]]), [['p1', [1]], ['p1', [2]]])
    await page.press(page.button('2d'))
    assert.deepEqual(page.lifted(), [2])
    assert.equal(page.look().stage, true, 'on the same stage')
  } finally { await page.close() }
})

test('3D on: after a reload its steps are in 3D where they were, of an automatic talk and of one somebody edited', async () => {
  const slate = slateOf(2), steps = buildFallbackPresentation(layoutOf(slate), 'Plan').viewpoints.map((step, k) => (k === 2 ? { ...step, lift: { turn: 30, set: true } } : step))
  for (const automatic of [true, false]) {
    const page = await present(slate, { kept: { presentationId: 'p1', version: 1, automatic, trivial: automatic, name: 'Plan', viewpoints: automatic ? steps : steps.slice(1) } })
    try {
      assert.equal(page.look().stage, true)
      assert.deepEqual(page.now().viewpoints.map(({ lift }) => lift ?? null), automatic ? [null, null, { turn: 30, set: true }, null] : [null, { turn: 30, set: true }, null])
    } finally { await page.close() }
  }
})

test('3D on: whoever leads it live says that it plays on the stage, and goes on there after a reload with its words', async () => {
  const slate = slateOf(2), decks = [], live = { onDeck: (deck) => decks.push(deck), onViewChange() {}, onFail() {}, resume: null }
  const steps = buildFallbackPresentation(layoutOf(slate), 'Plan').viewpoints.map((step, k) => (k === 1 ? { ...step, lift: {} } : step))
  let page = await present(slate, { live, saved: { viewpoints: steps, automatic: false, name: 'Plan' } })
  try {
    assert.equal(decks.length, 1)
    assert.deepEqual([decks[0].stage, decks[0].style, decks[0].direction], [true, null, null])
    assert.deepEqual(liftedSteps(decks[0].viewpoints), [1])
    assert.equal(page.look().stage, true)
    assert.ok(page.now().viewpoints.every(({ x }) => Number.isFinite(x)))
  } finally { await page.close() }
  page = await present(slate, { live: { ...live, resume: { step: 1, deck: { name: 'Plan', viewpoints: decks[0].viewpoints, stage: true } } } })
  try {
    assert.equal(page.look().stage, true)
    assert.equal(page.player().captions, true)
    assert.deepEqual(page.lifted(), [1])
  } finally { await page.close() }
  page = await present(slate, { on: false, live, saved: { viewpoints: steps, automatic: false, name: 'Plan' } })
  try { assert.equal(decks.at(-1).stage, undefined, '3D off: said as before') } finally { await page.close() }
})

test('the frame: a talk without a style keeps the bar over it and its slate\'s own ink; a styled one fills the screen', () => {
  assert.deepEqual(frameOf(null), { immersive: false, ownInk: false })
  assert.deepEqual(frameOf({ direction: {}, style: { id: 'calm' } }), { immersive: true, ownInk: false })
  assert.deepEqual(frameOf({ stage: true }), { immersive: false, ownInk: true })
})

// ── the player ──
async function player(look) {
  turn3d(true)
  const slate = slateOf(2), store = createStore(), host = document.getElementById('host'), root = createRoot(host), containerRef = { current: null }
  const viewpoints = buildFallbackPresentation(layoutOf(slate), 'Plan').viewpoints.map((step, k) => ({ ...step, x: k * 10, y: 0, scale: 1, width: 200, height: 120 }))
  store.set(currentPresentation, (prev) => ({ ...prev, slateSVG: '<svg width="1000" height="200"><g data-node-id="sun"><rect/></g></svg>', presentationData: layoutOf(slate), orientData: { left: 0, top: 0, width: 1000, height: 200 }, viewpoints, deckLook: look, slateJSON: JSON.stringify(slate), currentView: -1, isPlaying: false, showNarrative: true }))
  globalThis.__stage = null
  const show = (onDrawing) => act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(BasePresent, { containerRef, isEditable: true, stageJSON: JSON.stringify(slate), captions: look?.stage || null, onDrawing }))) })
  await show(false)
  await settle()
  return { show, host, store, viewpoints, stage: () => globalThis.__stage, drawing: () => Boolean(host.querySelector('.sb-presentation-camera svg')), said: () => host.querySelector('.sb-presentation-narrative')?.textContent ?? null,
    next: async () => { await act(async () => { host.querySelector('button[aria-label="Next"]').click() }); await settle(2) }, close: () => act(async () => root.unmount()) }
}

test('the player: its steps on the stage, whole on a phone, with their words, and a step\'s 3D changes it where it is', async () => {
  const page = await player({ stage: true, direction: null, style: null })
  try {
    assert.equal(page.drawing(), false)
    assert.deepEqual(page.stage().deck.steps.map(({ nodeIds, camera }) => [nodeIds, camera.fitFrame]), page.viewpoints.map(({ nodeIds }) => [nodeIds, true]))
    assert.equal(page.said(), page.viewpoints[0].narrative)
    await page.next()
    assert.deepEqual([page.stage().at, page.said()], [1, page.viewpoints[1].narrative])
    const first = page.stage()
    await act(async () => page.store.set(currentPresentation, (prev) => ({ ...prev, deckLook: { ...prev.deckLook }, viewpoints: prev.viewpoints.map((step, k) => (k === 1 ? { ...step, lift: {} } : step)) })))
    await settle(2)
    assert.equal(page.stage(), first, 'the same stage')
    assert.deepEqual(first.lifts, [undefined, {}, undefined, undefined])
  } finally { await page.close() }
})

test('the player: a presentation without a style shows a step\'s words over the stage, whatever made its steps; a worn style and an infographic have theirs on the slate', async () => {
  const slate = slateOf(2), { viewpoints } = buildFallbackPresentation(layoutOf(slate), 'Plan'), deck = cameraDeck(slate, viewpoints)
  for (const [look, shows] of [[{ direction: { steps: viewpoints }, deck: { version: 4, style: { id: 'calm' }, steps: viewpoints }, style: { id: 'calm' } }, true], [{ deck }, true], [{ deck: { ...deck, style: { id: 'voyage' } } }, false], [{ deck: { ...deck, infographic: true } }, false]]) {
    const page = await player(look)
    try {
      assert.equal(page.drawing(), false)
      await page.next()
      assert.equal(page.said(), shows ? page.viewpoints[1].narrative : null)
    } finally { await page.close() }
  }
})

test('the player: while its scenes are edited the slate\'s drawing stands there, and after it the stage, on the step it was on', async () => {
  const page = await player({ stage: true, direction: null, style: null })
  try {
    await page.next()
    await page.show(true)
    await settle(2)
    assert.equal(page.drawing(), true)
    assert.equal(page.said(), page.viewpoints[1].narrative)
    await page.show(false)
    await settle()
    assert.equal(page.drawing(), false)
    assert.equal(page.stage().at, 1)
  } finally { await page.close() }
})

// ── which steps ──
const planOf = (slate, count) => { const steps = buildFallbackPresentation(layoutOf(slate), 'Plan').viewpoints; assert.equal(steps.length, count); return liftPlan({ deck: cameraDeck(JSON.stringify(slate), steps), slate }) }
test('the steps: the only one of a single note; each note of a pair, which opens and ends flat', () => {
  assert.deepEqual([...planOf(slateOf(1), 1).lifts.keys()], [0])
  assert.deepEqual([...planOf(slateOf(2), 4).lifts.keys()], [1, 2])
  // (one filled, one outline: the filled one)
  const half = slateOf(2); half.nodes[1].options.backgroundColor = 'transparent'
  assert.deepEqual([...planOf(half, 4).lifts.keys()], [1])
})
test('the steps: with nothing filled, or nothing but words, it stays flat and says why', () => {
  assert.equal(planOf(slateOf(2, { backgroundColor: 'transparent' }), 4).why, WHY_FLAT.few)
  // (a single filled note full of text: another filled note would not help)
  for (const text of ['word '.repeat(80), 'word '.repeat(640)]) assert.equal(planOf(slateOf(1, { text }), 1).why, WHY_FLAT.words)
})
test('a talk of two notes planned again keeps the 3D of its steps', () => {
  const layout = layoutOf(slateOf(2)), steps = buildFallbackPresentation(layout, 'Plan').viewpoints
  assert.deepEqual(liftedSteps(normalizePresentationPlan({ viewpoints: steps.map((step, k) => (k === 1 ? { ...step, lift: { turn: 20 } } : step)) }, layout, { name: 'Plan' }).viewpoints), [1])
  assert.deepEqual(liftedSteps(normalizePresentationPlan({ viewpoints: steps }, layout, { name: 'Plan' }).viewpoints), [])
  const one = layoutOf(slateOf(1))
  assert.deepEqual(liftedSteps(normalizePresentationPlan({ viewpoints: [{ nodeIds: ['sun'], narrative: 'Sun', lift: {} }] }, one, { name: 'Plan' }).viewpoints), [0])
})

// ── published ──
const { db } = meteor
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40"><g data-node-id="sun"><text>The sun</text></g></svg>'
async function talk(slate, { on = true, more = {} } = {}) {
  turn3d(on)
  meteor.resetDb()
  await db.users.insertOne({ _id: 'own', orgId: 'A', isOrgOwner: true, teams: [{ orgId: 'A', owner: true, via: 'invite' }], profile: { firstName: 'Ana' }, emails: [{ address: 'ana@example.com', verified: true }] })
  await db.organizations.insertOne({ _id: 'A', name: 'A' })
  await db.slates.insertOne({ _id: 'plan', shareId: 'planShare', userId: 'own', orgId: 'A', revision: 1, options: { ...slate.options, isPublic: true, isPrivate: false }, nodes: slate.nodes, ...more })
  await createPresentationFor({ userId: 'own', shareId: 'planShare' })
  const row = await db.slatePresentations.findOne({})
  return row.viewpoints
}
const publish = (slate, viewpoints, more = {}) => meteor.call('presentations.publish', { userId: 'own' }, { marks: true, slateShareId: 'planShare', version: 1, svg: SVG, rawSVG: '', presentationData: layoutOf(slate), viewpoints, slateJSON: JSON.stringify(slate), ...more })
const visitor = async () => JSON.parse(JSON.stringify((await meteor.call('presentations.forPlayer', { userId: null }, { slateShareId: 'planShare', asPublished: true })).presentation))
const raised = (steps, at) => steps.map((step, k) => (k === at ? { ...step, lift: {} } : step))

test('published with 3D on: a visitor plays it on the live stage, its step in 3D and its words over it, and the drawing is kept', async () => {
  for (const [count, at] of [[1, 0], [2, 1]]) {
    const slate = slateOf(count), steps = raised(await talk(slate), at)
    await db.slatePresentations.updateMany({}, { $set: { viewpoints: steps } })
    assert.ok(await publish(slate, steps))
    for (const again of [false, true]) {
      if (again) assert.ok(await meteor.call('presentations.publishAgain', { userId: 'own' }, { slateShareId: 'planShare' }), 'Publish again')
      const row = await visitor(), look = publishedLook(row)
      assert.equal(row.svg, SVG, 'with 3D turned off later, it plays its drawing')
      assert.equal(row.direction ?? null, null)
      assert.equal(row.style ?? null, null)
      assert.equal(look.stage, true)
      assert.equal(look.background, '#ffffff')
      assert.deepEqual(liftedSteps(look.deck.steps), [at])
      assert.ok(look.deck.steps.every(({ camera }) => camera.fitFrame), 'a phone shows each step whole')
      assert.deepEqual(look.deck.steps.map(({ narrative }) => narrative), steps.map(({ narrative }) => narrative))
    }
  }
})

test('with 3D off it is published and played as it was, also one that was published while 3D was on', async () => {
  const slate = slateOf(2)
  let steps = await talk(slate, { on: false })
  await publish(slate, steps)
  let row = await visitor()
  assert.equal('slateJSON' in row, false)
  assert.equal(publishedLook(row), null)
  assert.equal(playerCanPlay(row), true)
  steps = await talk(slate)
  await publish(slate, steps)
  turn3d(false)
  row = await visitor()
  assert.equal(publishedLook(row), null, 'over its drawing')
  assert.equal(playerCanPlay(row), true)
})

test('a published talk keeps its drawing alone where the stage would show less: a photo, a board, a slate that has grown', async () => {
  const photo = slateOf(2); photo.nodes[0].options.image = 'https://example.com/a.png'
  const board = { creative: { revision: 1, model: { kind: 'workshop', workshop: { version: 1, title: 'Plan', lanes: [{ id: 'todo', label: 'To do' }], cards: [] } } } }
  for (const [what, slate, more] of [['a photo', photo, {}], ['a board', slateOf(2), board], ['three notes, two of them presented', slateOf(3), {}]]) {
    const steps = await talk(slate, { more })
    await publish(slate, steps, { slateJSON: undefined, presentationData: layoutOf(slate) })
    const row = await visitor()
    assert.equal(row.svg, SVG, what)
    if (what !== 'three notes, two of them presented') assert.equal('slateJSON' in row, false, what)
  }
  // and a copy kept from before goes once the slate is not that small any more
  const slate = slateOf(2), steps = await talk(slate)
  await publish(slate, steps)
  assert.ok((await visitor()).slateJSON)
  await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: slateOf(3).nodes } })
  await publish(slate, steps)
  assert.equal('slateJSON' in (await visitor()), false)
})

// What the visitor sees is what the presenter sees: the copy the stage plays has it, or the talk plays the slate's drawing.
const lined = (line = {}) => { const slate = slateOf(2); slate.nodes[0].relationships.associations = [{ id: 'sun->moon', parentId: 'sun', childId: 'moon', lineColor: '#444444', lineWidth: 3, lineOpacity: 1, showChildArrow: true, ...line }]; return slate }
const LONG = `${'word '.repeat(640)}THE-LAST-WORD`
const seenBy = async (slate, more) => {
  const steps = await talk(slate)
  await publish(slate, steps, more)
  const row = await visitor(), look = publishedLook(row)
  return { row, look, nodes: look ? JSON.parse(row.slateJSON).nodes : null }
}
for (const [what, slate, there] of [
  ['the words on a line', lined({ label: 'within 30 days' }), ([sun]) => sun.relationships.associations[0].label === 'within 30 days'],
  ['a long text', slateOf(1, { text: LONG }), ([sun]) => sun.options.text === LONG],
  ['an end on a chosen point', lined({ sourceAnchor: { x: 0.5, y: 0 }, targetAnchor: { x: 0.5, y: 0 } }), ([sun]) => sun.relationships.associations[0].sourceAnchor?.y === 0 && sun.relationships.associations[0].targetAnchor?.y === 0],
  ['an end free on the canvas', lined({ childId: '__free_1', targetPoint: { x: 400, y: 300 } }), ([sun]) => sun.relationships.associations[0].targetPoint?.x === 400],
]) test(`a published talk loses nothing its slate shows: ${what}`, async () => {
  const { row, look, nodes } = await seenBy(slate)
  assert.equal(row.svg, SVG)
  assert.ok(!look || there(nodes), 'on the stage, or the drawing plays')
  if (!look) assert.equal('slateJSON' in row, false)
})
test('a published line without any of it plays on the stage', async () => { assert.equal((await seenBy(lined())).look?.stage, true) })
const photo = slateOf(2); photo.nodes[1].options.image = 'https://example.com/a.png'
for (const [what, saved, now] of [['a picture', slateOf(2), photo], ['a picture note of its own', { ...photo, nodes: photo.nodes.slice(0, 1) }, photo], ['a note', slateOf(1), slateOf(2)], ['the words on a line', lined(), lined({ label: 'within 30 days' })], ['a line', slateOf(2), lined()]]) {
  test(`put on the slate and not saved yet when it is published, it is not lost: ${what}`, async () => {
    const steps = await talk(saved)
    await publish(now, steps)
    const row = await visitor()
    assert.equal(row.svg, SVG)
    assert.equal(publishedLook(row), null, 'the drawing has it')
  })
}

// What the page shows is the drawing it sends. A change it has not saved, or one of a teammate's it has not seen, is in the
// page's slate or in the stored one alone: the drawing plays then, never an older slate on the stage.
const with0 = (more) => { const slate = slateOf(2); Object.assign(slate.nodes[0].options, more); return slate }
for (const [what, saved, now] of [
  ['words rewritten', slateOf(2), with0({ text: 'Quite other words' })], ['one word put right', slateOf(2), with0({ text: 'The son' })], ['words taken away', slateOf(2), with0({ text: 'The' })],
  ['all words taken away', slateOf(2), with0({ text: '' })], ['another color', slateOf(2), with0({ backgroundColor: '#d32f2f' })], ['moved', slateOf(2), with0({ xPos: -900 })], ['a note deleted', slateOf(2), slateOf(1)],
  ['a gradient', slateOf(2), with0({ fillGradient: { type: 'linear', stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff' }] } })], ['a line\'s words rewritten', lined({ label: 'within 30 days' }), lined({ label: 'at once' })],
  ['a line\'s color', lined(), lined({ lineColor: '#ff0000' })], ['the background', slateOf(2), { ...slateOf(2), options: { name: 'Plan', containerStyle: { backgroundColor: '#000000' } } }],
]) for (const [whose, stored, sent] of [['not saved yet', saved, now], ['a teammate\'s, not on this page', now, saved]]) {
  test(`published with a change ${whose}: ${what}`, async () => {
    const steps = await talk(stored)
    await publish(sent, steps)
    const row = await visitor()
    assert.equal(row.svg, SVG)
    assert.equal(publishedLook(row), null, 'the drawing plays')
    assert.equal('slateJSON' in row, false)
    // saved, and published again: on the stage
    await db.slates.updateOne({ _id: 'plan' }, { $set: { nodes: sent.nodes, 'options.containerStyle': sent.options.containerStyle } })
    await publish(sent, steps)
    assert.equal(publishedLook(await visitor())?.stage, true)
  })
}
for (const [key, value] of [
  ['fillGradient', { type: 'linear', angle: 135, stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff' }] }], ['elevation', 'e3'], ['glow', { color: '#ff0000', radius: 30, opacity: 0.5 }], ['shadowColor', '#551122'],
  ['textLines', [{ fontSize: 40, weight: 700 }, null]], ['borderStyle', 'dashed'], ['filters', { vect: 'dropShadow' }],
]) test(`a published talk loses nothing its slate shows: ${key}`, async () => {
  const { look, nodes } = await seenBy(with0({ text: 'A title\nand more', [key]: value }))
  assert.equal(look?.stage, true)
  assert.deepEqual(nodes[0].options[key], value)
})
test('a design\'s place that waits for a photo keeps its talk on the stage, without its words', async () => {
  const before = Meteor.settings.public
  try {
    const slate = slateOf(2); Object.assign(slate.nodes[0].options, { slot: 'picture', text: 'Put your photo here' })
    const steps = await talk(slate)
    Meteor.settings.public = { ...Meteor.settings.public, design: { on: true } }
    await publish(slate, steps)
    const row = await visitor()
    assert.equal(publishedLook(row)?.stage, true)
    assert.deepEqual(JSON.parse(row.slateJSON).nodes.map(({ options }) => [options.text, options.backgroundColor]), [['', COLORS[0]], ['The moon', COLORS[1]]])
  } finally { Meteor.settings.public = before }
})

test('a design of one page and one line is the page alone to a visitor, with 3D off as well; a plain slate that small is not', async () => {
  const before = Meteor.settings.public
  try {
    for (const on of [true, false]) for (const page of [true, false]) {
      const slate = slateOf(2)
      if (page) { slate.nodes[0].options.page = { v: 1, unit: 'in', w: 8.5, h: 11 }; slate.nodes[1].options.pageId = slate.nodes[0].options.id }
      const steps = await talk(slate, { on })
      Meteor.settings.public = { ...Meteor.settings.public, design: { on: true } }
      await publish(slate, steps)
      const row = await visitor()
      assert.equal(Boolean(publishedLook(row)), on || page, `3D ${on}, page ${page}`)
      assert.deepEqual(pageSteps(row)?.map(({ nodeIds, narrative }) => [nodeIds.length, narrative]) ?? null, page ? [[2, '']] : null)
      assert.equal(row.svg, SVG)
    }
  } finally { Meteor.settings.public = before }
})
test('a look the copy could not take plays the drawing', async () => { assert.equal((await seenBy(with0({ fillGradient: { type: 'linear' } }))).look, null) })

test('Publish says how many photos visitors won\'t see before it is pressed, only where there are some and the talk plays the copy without them', async () => {
  // (a slate of one or two notes with a photo plays its own drawing, which has it)
  const withPhotos = (count, notes) => { const slate = slateOf(notes); slate.nodes.slice(0, count).forEach(({ options }) => { options.image = 'https://example.com/photo.jpg' }); return slate }
  const made = (slate) => { const { direction, style } = deckRecord({ layout: layoutOf(slate), name: 'Plan', style: { id: 'editorial' } }); return { presentationId: 'p1', version: 1, automatic: false, name: 'Plan', direction, style, viewpoints: slate.nodes.map(({ options }) => ({ nodeIds: [options.id], narrative: options.text, duration: 3000 })) } }
  for (const [count, look, said] of [[2, 'worn', "2 photos on this slate aren't shown to visitors."], [1, 'worn', "1 photo on this slate isn't shown to visitors."], [0, 'worn', null], [2, 'automatic', "2 photos on this slate aren't shown to visitors."], [2, null, null]]) {
    const slate = withPhotos(count, look ? 3 : 2), page = await present(slate, { ...(look === 'worn' && { kept: made(slate) }), nodes: slate.nodes })
    try {
      assert.equal(Array.isArray(page.look()?.direction?.steps), Boolean(look), 'also an automatic talk is given one')
      const line = () => document.querySelector('[data-photos-not-shown]')?.textContent ?? null, button = () => document.querySelector('[data-present-publish]')
      assert.ok(line() === null, 'not over the talk')
      const more = page.host.querySelector('[data-present-more]')
      if (more) await page.press(more)
      assert.ok(button() && !button().disabled)
      assert.ok(line() === said, `${line()}, not ${said}`)
      assert.equal(button().getAttribute('aria-description').endsWith(said ?? 'after publication.'), true, 'and a screen reader hears it with the button')
      assert.equal(page.calls.some(([name]) => name === 'presentations.publish'), false)
    } finally { await page.close() }
  }
})

test('a version that is published already has nothing to press, and nothing is said of its photos', async () => {
  const slate = slateOf(3); slate.nodes[0].options.image = 'https://example.com/photo.jpg'
  const before = Meteor.settings.public; Meteor.settings.public = { ...before, baseUrl: 'https://example.com' }
  const page = await present(slate, { nodes: slate.nodes, up: true })
  try {
    await page.press(page.host.querySelector('[data-present-more]'))
    assert.equal(document.querySelector('[data-present-publish]').disabled, true)
    assert.equal(document.querySelector('[data-photos-not-shown]')?.textContent ?? null, null)
  } finally { await page.close(); Meteor.settings.public = before }
})

test('while the talk is being planned, what waits in the menu and in the bar can be read: the color it has when it is ready, paler', async () => {
  const slate = slateOf(3), page = await present(slate, { kept: new Promise(() => {}), nodes: slate.nodes })
  try {
    await page.press(page.host.querySelector('[data-present-more]'))
    const dark = /rgba\(0, ?0, ?0/, publish = document.querySelector('[data-present-publish]'), words = document.querySelector('[data-present-lift-options] .MuiFormControlLabel-label')
    for (const [name, el] of [['Publish', publish], ['Present in 3D', words], ['Wear a style', page.host.querySelector('[data-present-style-button]')], ['Refine', page.host.querySelector('button[aria-label="Refine presentation"]')]]) {
      assert.ok(el?.classList.contains('Mui-disabled'), `${name} waits`)
      // (the last rule for it while it waits: jsdom doesn't know a color with a variable, a browser does)
      const rules = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules]).filter(({ selectorText = '' }) => selectorText.split(',').some((one) => one.includes('.Mui-disabled') && el.matches(one.trim())))
      const last = (key) => rules.map(({ style }) => style.getPropertyValue(key)).filter(Boolean).at(-1)
      assert.ok(last('color'), `${name} has a color while it waits`)
      assert.doesNotMatch(last('color'), dark, `${name}: ${last('color')}`)
      assert.ok(Number(last('opacity')) >= 0.6 && Number(last('opacity')) < 1, `${name}: ${last('opacity')}`)
    }
    // (3D can be pressed while it waits, as it can on a board: it says so to who hears the page)
    const solid = page.button(), { opacity, color } = getComputedStyle(solid)
    assert.equal(solid.getAttribute('aria-disabled'), 'true', '3D waits')
    assert.ok(Number(opacity) >= 0.6 && Number(opacity) < 1, `3D: ${opacity}`)
    assert.doesNotMatch(color, dark, `3D: ${color}`)
  } finally { await page.close() }
})

test('once it is published, Publish says that the photos are seen after all when the talk is shown as it was drawn', async () => {
  const slate = slateOf(3); slate.nodes[0].options.image = 'https://example.com/photo.jpg'
  const { direction, style } = deckRecord({ layout: layoutOf(slate), name: 'Plan', style: { id: 'editorial' } }), kept = { presentationId: 'p1', version: 1, automatic: false, name: 'Plan', direction, style, viewpoints: slate.nodes.map(({ options }) => ({ nodeIds: [options.id], narrative: options.text, duration: 3000 })) }
  for (const asDrawn of [true, false]) {
    const page = await present(slate, { kept, nodes: slate.nodes, published: { url: 'https://example.com/present/abc123', shortened: '', ...(asDrawn && { asDrawn }) } })
    try {
      await page.press(page.host.querySelector('[data-present-more]')); await page.press(document.querySelector('[data-present-publish]'))
      assert.ok(page.calls.some(([name]) => name === 'presentations.publish'))
      assert.match(page.host.textContent, /Published!/)
      assert.equal(page.host.textContent.includes('This presentation shows your photo, because it is shown as you drew it.'), asDrawn)
    } finally { await page.close() }
  }
})

test('Publish waits for a save that is on its way, a little while, and says so', async () => {
  const { trackSave } = await import('../web/app/imports/api/client/connectionWatch.js')
  const page = await present(slateOf(2)), published = () => page.calls.some(([name]) => name === 'presentations.publish')
  try {
    let answer
    trackSave(new Promise((done) => { answer = done }))
    const more = page.host.querySelector('[data-present-more]')
    if (more) await page.press(more) // (a narrow bar keeps it there)
    const button = document.querySelector('[data-present-publish]')
    assert.ok(button, 'there is a Publish button')
    await page.press(button)
    assert.equal(published(), false, 'not before the save is answered')
    assert.match(document.body.textContent, /Saving your last change first/)
    answer()
    await settle(8)
    assert.equal(published(), true)
    // one that is never answered holds it back 3 seconds and no more
    page.calls.length = 0
    trackSave(new Promise((done) => { answer = done }))
    await page.press(button)
    await settle(100)
    assert.equal(published(), false)
    await settle(130)
    assert.equal(published(), true)
    answer()
  } finally { await page.close() }
})

test('a talk of three notes without a style is played as before, whatever its row holds', () => {
  turn3d(true)
  const slate = slateOf(3), viewpoints = [{ nodeIds: ['sun', 'moon', 'star'], narrative: 'All', duration: 3000 }]
  assert.equal(publishedLook({ slateJSON: JSON.stringify(slate), viewpoints }), null)
  assert.equal(publishedLook({ slateJSON: JSON.stringify(slateOf(2)), viewpoints: [] }), null)
})

test('an agent that presents it live says that it plays on the stage, with 3D on alone', () => {
  const row = { name: 'Plan', viewpoints: [{ nodeIds: ['sun'], narrative: 'Sun', duration: 3000, lift: {} }] }
  const deck = liveDeckFrom(row, slateOf(2))
  assert.equal(deck.stage, true)
  assert.deepEqual([liveDeckLook(deck, { solids: true }), liveDeckLook(deck, { solids: false })], [{ stage: true }, {}])
  assert.equal(liveDeckFrom(row, slateOf(3)).stage, undefined)
  assert.equal(liveDeckFrom(row, { ...slateOf(2), creative: { model: { kind: 'workshop', workshop: { version: 1, title: 'P', lanes: [{ id: 'a', label: 'A' }], cards: [] } } } }).stage, undefined)
})

test('each button of the presenter is called what it says, and Publish in every state it has', async () => {
  const deck = (version, more) => ({ _id: `p${version}`, version, showNarrative: true, ...more }), before = Meteor.settings.public
  Meteor.settings.public = { ...before, baseUrl: 'https://example.com' }
  const states = [
    ['Publish to anyone with the link', [deck(1)]], ['Publish changes', [deck(1, { isPublished: true, changedSince: true })]], ['Publish again', [deck(1, { isPublished: true, publishAgain: true })]],
    ['Publish this version', [deck(1), deck(0, { isPublished: true })]], ['Anyone with the link', [deck(1, { isPublished: true })]],
  ]
  try {
    for (const [words, decks] of states) {
      const page = await present(slateOf(2), { nodes: slateOf(2).nodes, decks }), wrong = misnamed(document.body)
      try {
        const more = page.host.querySelector('[data-present-more]')
        if (more) await page.press(more)
        const publish = [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === words)
        assert.ok(publish, `${words}: there is one`)
        assert.deepEqual([...wrong, ...misnamed(document.body)], [], words)
        if (publish.disabled) continue
        // (and while it is on its way)
        let answer
        const usual = Meteor.callAsync
        Meteor.callAsync = (name, args) => (name === 'presentations.publish' ? new Promise((done) => { answer = done }) : usual(name, args))
        await page.press(publish)
        assert.ok(answer, `${words}: it is being published`); assert.deepEqual(misnamed(document.body), [], `${words}, being published`)
        await act(async () => { answer('https://example.com/present/abc123') }); await settle()
        assert.deepEqual(misnamed(document.body), [], `${words}, published`)
      } finally { await page.close() }
    }
  } finally { Meteor.settings.public = before }
})
