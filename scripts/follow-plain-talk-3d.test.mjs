// People who follow a live talk that wears no style see its 3D steps, as its presenter does. The kept deck used to hold a
// look only for a talk with a style, so a plain one, or one after "Revert to original", was followed flat, in the slate's
// drawing. Here: what the server keeps of the deck a presenter (or an agent) starts with, and the follower's page playing it
// (useLivePresentation.jsx and FollowPresentation.jsx in jsdom, the player and the drawing stand-ins). With 3D off the
// kept deck is byte for byte what it was, and no word of the talk's direction is ever sent on for it.
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import test from 'node:test'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'

const STAND_INS = {
  'meteor/react-meteor-data': 'exports.useTracker = (read) => read()',
  '../LazyPresentSlate': 'exports.default = () => null',
  './PresenterFrame': 'exports.default = ({ children }) => children',
  '../SlateLoading': 'exports.default = () => null',
  '../../../api/client/creativeSlateStates': "exports.NativePresentationStates = { findOne: () => globalThis.__state }; exports.livePresentationTicket = () => ({ sessionId: 's1' })",
  // (loaded with import(), so the component is what the module exports)
  './FollowPresentation': 'const follow = (props) => { globalThis.__followed = props; return null }; module.exports = Object.assign(follow, { default: follow })',
  './BasePresent': 'exports.default = () => null',
  './prepareSlateSurface': "exports.default = async () => ({ svg: '<svg/>', orient: null, layout: { nodes: [] } }); exports.stageFollowsHidden = () => () => {}",
}
registerHooks({
  resolve: (spec, context, next) => (Object.hasOwn(STAND_INS, spec) && /\/(useLivePresentation|FollowPresentation)\.jsx$/.test(context.parentURL ?? '') ? { url: `stand-in:${spec}`, shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url.startsWith('stand-in:') ? { format: 'commonjs', shortCircuit: true, source: STAND_INS[url.slice(9)] } : next(url, context)),
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123' })
const own = ['window', 'document', 'navigator', 'sessionStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const { Meteor } = await import('meteor/meteor')
const { commandLiveSession, visibleLiveSession } = await import('../web/app/server/methods/live-presentation.mjs')
const { liveDeckFrom } = await import('../web/app/server/actions/presentations-live.mjs')
const { cameraDeck } = await import('../web/app/imports/ui/components/presentations/presentationBake.mjs')
const { stageOf } = await import('../web/app/imports/ui/components/presentations/stageCopy.mjs')
const { hideInFiles } = await import('../web/app/imports/ui/common/hiddenNotes.mjs')
const { useLivePresentation } = await import('../web/app/imports/ui/components/presentations/useLivePresentation.jsx')
const { default: FollowPresentation } = await import('../web/app/imports/ui/components/presentations/FollowPresentation.jsx')
const { currentPresentation } = await import('../web/app/imports/ui/jotai/atoms.js')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')

globalThis.Meteor = Meteor
Object.assign(Meteor, { subscribe: () => ({ ready: () => true }), status: () => ({ connected: true }) })
const turn3d = (on) => { Meteor.settings.public = { ...Meteor.settings.public, solids: { on } } }

const note = (id, x) => ({ options: { id, text: id, xPos: x, yPos: 0, width: 200, height: 100 }, relationships: { associations: [] } })
const slate = { options: { name: 'The shop', containerStyle: { backgroundColor: '#ffffff' } }, nodes: [note('a', 0), note('b', 400), note('answer', 800)] }
const LIFT = { move: 'rise', turn: -20, tilt: 40 }
const viewpoints = [
  { nodeIds: ['a', 'b'], narrative: 'How the shop works', duration: 3000 },
  { nodeIds: ['b'], narrative: 'Where the money goes', duration: 3000, lift: LIFT },
]
// After "Revert to original" the talk keeps the direction it was styled with, whose words were written while a board had
// been answered: one of them quotes the note the board hides again.
const direction = { title: 'The shop', kicker: 'Tour', steps: [{ layout: 'group', nodeIds: ['b'], headline: 'Grace Hopper wrote it', caption: 'The answer is Grace Hopper' }] }
const plain = { name: 'The shop', viewpoints }
/** What PresentSlate.jsx sends as it starts: the talk on its stage, 3D on or off. */
const sent = (look, on) => JSON.parse(JSON.stringify({ ...plain, style: look.style, direction: look.direction, ...(on && { stage: true }) }))

async function kept(deck) {
  const board = { _id: 'board', userId: 'owner', orgId: null, options: {}, nodes: slate.nodes }
  await commandLiveSession({
    now: () => 100, fail: (code, message) => Object.assign(new Error(message), { code }),
    resolve: async () => ({ slateBase: structuredClone(board), canEdit: true }),
    boards: { findOneAndUpdate: async (_query, update) => { board.livePresentation = structuredClone(update.$set.livePresentation); return structuredClone(board) } },
  }, 'owner', 'abc123', 'start', { deck })
  return visibleLiveSession(board, 100).deck
}

/** The kept deck on a follower's page: as the header's hook hands it on, then as the page plays it. */
async function followed(deck, engine = { options: slate.options, exportJSON: () => JSON.stringify(slate) }) {
  globalThis.__state = { livePresentation: { sessionId: 's1', step: 1, revision: 1 }, liveDeck: { sessionId: 's1', ...deck } }
  globalThis.__followed = null
  const host = document.getElementById('host')
  const Header = () => useLivePresentation({ shareId: 'abc123', title: 'The shop' }).view
  const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 20) }) })
  const store = createStore()
  let root = createRoot(host)
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(Header))) })
  for (let i = 0; i < 50 && !globalThis.__followed; i += 1) await settle()
  await act(async () => root.unmount())
  root = createRoot(host)
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(FollowPresentation, { slate: engine, deck: globalThis.__followed.deck, step: 1, workshop: null }))) })
  await settle()
  const now = store.get(currentPresentation)
  await act(async () => root.unmount())
  return now
}
/** The lifts of the steps the follower's live canvas plays; null where it plays the slate's drawing. */
const stage = (now) => (now.deckLook ? now.deckLook.deck.steps.map((step) => step.lift ?? null) : null)

/** What the header's hook asks the server for on a page opened at `address`, and what it knows before and after the answer. */
async function liveState(address, props = {}) {
  dom.reconfigure({ url: `http://localhost${address}` })
  const asked = [], { subscribe } = Meteor, root = createRoot(document.getElementById('host')), known = []
  let here = false
  globalThis.__state = undefined
  Meteor.subscribe = (...args) => { asked.push(args); return { ready: () => here } }
  const Header = () => { known.push(useLivePresentation({ shareId: 'abc123', title: 'The shop', ...props }).known); return null }
  const draw = () => act(async () => { root.render(React.createElement(Provider, { store: createStore() }, React.createElement(Header))) })
  try {
    await draw()
    const before = known.at(-1)
    here = true
    await draw()
    return { asked, before, after: known.at(-1) }
  } finally {
    await act(async () => root.unmount())
    Meteor.subscribe = subscribe
    dom.reconfigure({ url: 'http://localhost/canvas/abc123' })
  }
}

test('a slate\'s live state: asked for with the project link the page was opened with, and known only once it is here', async () => {
  const projectKey = 'Kq3'.repeat(8), mine = await liveState('/canvas/abc123'), shared = await liveState(`/canvas/abc123?p=${projectKey}`)
  // (the same words as the canvas subscribes with, so both share one subscription: nothing after the slate's id without a link)
  for (const args of mine.asked) assert.deepEqual(args, ['slates.presentationState', 'abc123'])
  for (const args of shared.asked) assert.deepEqual(args, ['slates.presentationState', 'abc123', { projectKey }], 'without it, who came by the link sees no live talk')
  for (const { asked, before, after } of [mine, shared]) {
    assert.ok(asked.length)
    assert.equal(before, false, 'a presentation\'s link waits for this')
    assert.equal(after, true)
  }
  // (off, as on a slate that its own view presents: nothing is asked for, so nothing is ever known)
  const off = await liveState('/canvas/abc123', { enabled: false })
  assert.deepEqual(off.asked, [])
  assert.ok(!off.before && !off.after)
})

test('3D on: a talk without a style is followed on the live canvas, its step in 3D', async () => {
  turn3d(true)
  for (const [what, look] of [['after Revert to original', { style: null, direction }], ['without a direction either', { style: null, direction: null }], ['whose style has no direction', { style: { id: 'calm' }, direction: null }]]) {
    const deck = await kept(sent(look, true))
    assert.deepEqual(stage(await followed(deck)), [null, LIFT], what)
    assert.deepEqual(deck, { ...plain, stage: true }, `${what}: the steps, and where they play`)
  }
})

test('3D on: none of the direction\'s words go out with it, so none that quote a hidden note', async () => {
  turn3d(true)
  const deck = await kept(sent({ style: null, direction }, true))
  assert.doesNotMatch(JSON.stringify(deck), /Grace|Hopper|Tour|headline|caption|direction/)
})

test('3D on: an agent that presents its person\'s talk without a style is followed in 3D too', async () => {
  turn3d(true)
  const baked = cameraDeck(JSON.stringify(slate), viewpoints)
  assert.equal(baked.style ?? null, null)
  for (const row of [{ ...plain, deck: baked, direction, style: null }, { ...plain, direction, style: null }]) {
    const deck = await kept(JSON.parse(JSON.stringify(liveDeckFrom(row))))
    assert.deepEqual(stage(await followed(deck)), [null, LIFT])
    assert.doesNotMatch(JSON.stringify(deck), /Grace|direction/)
  }
  // a talk over the slate's drawing (a board's lanes) stays one
  assert.equal((await kept(liveDeckFrom(plain))).stage, undefined)
})

test('3D on: a presenter who reloads goes on over the same steps', () => {
  turn3d(true)
  const { slateJSON, deck } = stageOf({ exportJSON: () => JSON.stringify(slate) }, viewpoints)
  assert.deepEqual(deck.steps.map((step) => step.lift ?? null), [null, LIFT])
  assert.deepEqual(JSON.parse(slateJSON).nodes.map((one) => one.options.id), ['a', 'b', 'answer'])
  assert.equal(stageOf({ exportJSON: () => null }, viewpoints), null)
})

test('3D on: a note a board still hides is an empty place for who follows a plain talk, and for its presenter back from a reload', async (t) => {
  turn3d(true)
  const words = structuredClone(slate)
  words.nodes[2].options.text = 'Grace Hopper'
  words.nodes[0].relationships.associations = [{ childId: 'answer', parentId: 'a', lineText: 'wrote it' }]
  const steps = [...viewpoints, { nodeIds: ['answer'], narrative: 'Who wrote it?', duration: 3000, lift: LIFT }]
  const engine = { options: words.options, exportJSON: () => JSON.stringify(words), nodes: { one: (id) => words.nodes.find((one) => one.options.id === id) } }
  const shown = await followed(await kept({ ...plain, viewpoints: steps, stage: true }), engine)
  assert.match(shown.slateJSON, /Grace Hopper/)
  t.after(hideInFiles(engine, 'main', () => ['answer']))
  const now = await followed(await kept({ ...plain, viewpoints: steps, stage: true }), engine)
  // the step still plays in 3D and is framed where the note stands; nothing of what it says, nor the line to it
  assert.deepEqual(stage(now), [null, LIFT, LIFT])
  assert.deepEqual(now.deckLook.deck.steps[2].nodeIds, ['answer'])
  for (const one of [now, stageOf(engine, steps)]) assert.doesNotMatch(JSON.stringify(one), /Grace|Hopper|wrote it"/)
})

test('a styled talk is kept the same with 3D on and off', async () => {
  const look = { style: { id: 'calm' }, direction }
  turn3d(false)
  const off = JSON.stringify(await kept(sent(look, false)))
  turn3d(true)
  assert.equal(JSON.stringify(await kept(sent(look, true))), off)
  assert.match(off, /"style":\{"id":"calm"\},"direction":\{/)
})

test('3D off: the kept deck is byte for byte what it was, and is followed over the drawing, whoever sends what', async () => {
  turn3d(false)
  const was = '{"name":"The shop","viewpoints":[{"nodeIds":["a","b"],"narrative":"How the shop works","duration":3000},{"nodeIds":["b"],"narrative":"Where the money goes","duration":3000,"lift":{"move":"rise","turn":-20,"tilt":40}}]}'
  for (const deck of [sent({ style: null, direction }, false), sent({ style: null, direction }, true), sent({ style: { id: 'calm' }, direction: null }, true), liveDeckFrom({ ...plain, direction, deck: cameraDeck(JSON.stringify(slate), viewpoints) })]) assert.equal(JSON.stringify(await kept(deck)), was)
  assert.equal(stage(await followed(JSON.parse(was))), null)
  // (a walkthrough recorded while 3D was on keeps its word for it: it plays over the drawing while 3D is off)
  assert.equal(stage(await followed({ ...plain, stage: true })), null)
})
