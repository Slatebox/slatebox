// A talk given live keeps the steps it was started with until it ends: for its presenter, also after a reload of the page, and
// for everyone who follows. The presenter (PresentSlate.jsx) and the follower's page (FollowPresentation.jsx) in jsdom, over
// the server's own keeping of the deck; the player and the drawing are stand-ins.
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import test from 'node:test'
import './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'

const PLAYER = 'exports.default = globalThis.__player'
const DRAWING = 'exports.default = async (slate) => globalThis.__drawing(slate); exports.stageFollowsHidden = () => () => {}; exports.retakeStage = async () => {}'
const STAND_INS = { 'meteor/react-meteor-data': 'exports.useTracker = (read) => read()', './presentations/BasePresent': PLAYER, './BasePresent': PLAYER, './presentations/prepareSlateSurface': DRAWING, './prepareSlateSurface': DRAWING }
registerHooks({
  resolve: (spec, context, next) => (Object.hasOwn(STAND_INS, spec) && /\/(PresentSlate|FollowPresentation)\.jsx$/.test(context.parentURL ?? '') ? { url: `stand-in:${spec}`, shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url.startsWith('stand-in:') ? { format: 'commonjs', shortCircuit: true, source: STAND_INS[url.slice(9)] } : next(url, context)),
})

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123' })
const own = ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle']
for (const k of [...own, ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
dom.window.matchMedia ??= () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const P = '../web/app/imports/ui/components/'
const { Meteor } = await import('meteor/meteor')
globalThis.Meteor = Meteor
Object.assign(Meteor, { subscribe: () => ({ ready: () => true }), status: () => ({ connected: true }), userId: () => null, user: () => null })
const { currentPresentation } = await import('../web/app/imports/ui/jotai/atoms.js')
const { playableDeck } = await import(`${P}presentations/presentationBake.mjs`)
const { Provider, createStore, useAtomValue } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')

// The player: what it plays on the live canvas is made when the look or the copy of the slate changes, as in BasePresent.jsx.
globalThis.__player = React.forwardRef(function Player(props, ref) {
  globalThis.__captions = Boolean(props.captions)
  const { deckLook: look, slateJSON, viewpoints } = useAtomValue(currentPresentation)
  React.useImperativeHandle(ref, () => ({ handleRestart() {}, setInitTransform() {} }))
  globalThis.__stage = React.useMemo(() => ((look?.deck || look?.direction?.steps) && slateJSON ? playableDeck({ deck: look.deck, viewpoints, slateJSON }) : null), [look, slateJSON])
  return React.createElement('div', { ref: props.containerRef })
})

const { commandLiveSession, visibleLiveSession } = await import('../web/app/server/methods/live-presentation.mjs')
const { layoutOfNodes, wordless } = await import('../web/app/imports/api/common/slate-layout-core.mjs')
const { hiddenNotes, hideInFiles } = await import('../web/app/imports/ui/common/hiddenNotes.mjs')
const { decksWithoutHidden } = await import('../web/app/server/methods/hidden-decks.mjs')
const { default: PresentSlate } = await import(`${P}PresentSlate.jsx`)
const { default: FollowPresentation } = await import(`${P}presentations/FollowPresentation.jsx`)
globalThis.__drawing = async (slate) => ({ svg: '<svg/>', rawSvg: '<svg/>', orient: { x: 0, y: 0, width: 2000, height: 800 }, layout: wordless(layoutOfNodes(slate.nodes.allNodes).layout, hiddenNotes(slate)) })
const turn3d = (on) => { Meteor.settings.public = { ...Meteor.settings.public, solids: { on } } }

// ---- a slate whose automatic sequence goes up close to single notes ----------------------------------------------------
const note = (id, text, xPos, yPos, children = []) => ({ options: { id, text, xPos, yPos, width: 190, height: 90 }, relationships: { associations: children.map((childId) => ({ childId, parentId: id })) } })
const nodes = [note('root', 'The shop', 600, 0, ['g1', 'g2', 'g3']), ...['g1', 'g2', 'g3'].flatMap((group, i) => [
  note(group, `Group ${i + 1}`, i * 600, 300, ['a', 'b', 'c'].map((k) => group + k)),
  ...['a', 'b', 'c'].map((k, j) => note(group + k, `Point ${k} of ${i + 1}\nmore about it`, i * 600 - 150 + j * 220, 560)),
])]
const page = (notes = nodes) => { const options = { name: 'The shop' }; return { shareId: 'abc123', options, nodes: { allNodes: notes, one: (id) => notes.find((each) => each.options.id === id) }, exportJSON: () => JSON.stringify({ options, nodes: notes }) } }
const BOARD = { version: 1, title: 'Shop', lanes: ['one', 'two'].map((id) => ({ id, label: id })), cards: [{ id: 'c1', label: 'A card', laneId: 'one' }] }
const withBoard = () => page([note('lane-one', 'One', 0, 900), note('lane-two', 'Two', 300, 900), note('card-c1', 'A card', 0, 1000), ...nodes])
const LIFT = { move: 'rise', turn: -20, tilt: 40 }
const byHand = [
  { nodeIds: ['root', 'g1'], narrative: 'How the shop works', duration: 3000 },
  { nodeIds: ['g2'], narrative: 'Where the money goes', duration: 3000, lift: LIFT },
  { nodeIds: ['g3a'], narrative: 'It was Grace Hopper', duration: 3000 },
  { nodeIds: nodes.map((each) => each.options.id), narrative: 'All of it', duration: 3000 },
]
const stepsOf = (steps) => steps.map((step) => step.nodeIds.map(String).sort().join(' '))
const settle = () => act(async () => { await new Promise((done) => { setTimeout(done, 20) }) })

/** A page with that on it, until done(): what its player has then. */
async function opened(element, done) {
  globalThis.__stage = null
  const store = createStore(), root = createRoot(document.getElementById('host'))
  await act(async () => { root.render(React.createElement(Provider, { store }, element)) })
  for (let i = 0; i < 100 && !done(store.get(currentPresentation)); i += 1) await settle()
  await settle()
  const { viewpoints, deckLook } = store.get(currentPresentation), stage = globalThis.__stage
  await act(async () => root.unmount())
  return { viewpoints, deckLook, stage }
}
// a server takes a moment: until it answers the page plays the slate's automatic sequence
const answers = (give) => { Meteor.callAsync = async (name) => { await new Promise((done) => { setTimeout(done, 60) }); return give(name) } }
/** The presenter's page: starting a talk (→ told, the deck it sends), or back in the one it leads. saved: the deck kept of the slate. */
async function presenter({ slate = page(), saved = null, planned = null, resume = null, alone = null, workshop = null } = {}) {
  answers((name) => (/analyze/i.test(name) ? planned ?? { automatic: true, reason: 'No plan' } : { presentation: saved, presentations: [] }))
  let told = null
  const live = { onDeck: (deck) => { told = JSON.parse(JSON.stringify(deck)) }, onViewChange() {}, onFail(message) { throw new Error(message) }, resume }
  // (alone: Present on this screen, by somebody who may edit; until the talk has that name)
  if (alone) return opened(React.createElement(PresentSlate, { slate, canAuthor: true }), (state) => state.presentationName === alone && state.viewpoints.length)
  const now = await opened(React.createElement(PresentSlate, { slate, live, workshop }), (state) => told || (resume && state.presentationName === resume.deck.name && state.viewpoints.length))
  return { ...now, told }
}
const follower = (deck, slate = page(), workshop = null) => opened(React.createElement(FollowPresentation, { slate, deck, step: 1, workshop }), (state) => state.viewpoints.length)
/** What the server keeps of the deck a presenter sends. */
async function kept(deck) {
  const board = { _id: 'board', userId: 'owner', orgId: null, options: {}, nodes }
  await commandLiveSession({
    now: () => 100, fail: (code, message) => Object.assign(new Error(message), { code }),
    resolve: async () => ({ slateBase: structuredClone(board), canEdit: true }),
    boards: { findOneAndUpdate: async (_query, update) => { board.livePresentation = structuredClone(update.$set.livePresentation); return structuredClone(board) } },
  }, 'owner', 'abc123', 'start', { deck })
  return visibleLiveSession(board, 100).deck
}

for (const on of [true, false]) {
  const with3D = `3D ${on ? 'on' : 'off'}`
  for (const [what, start, count] of [
    ['an automatic talk nobody touched', {}, null],
    ['a talk whose steps were set by hand', { saved: { automatic: false, name: 'The shop', viewpoints: byHand } }, byHand.length],
    ['a talk an agent planned without a look', { planned: { automatic: false, name: 'The shop', viewpoints: byHand } }, byHand.length],
  ]) test(`${with3D}: ${what} has the same steps for its presenter and for who follows, before a reload and after`, async () => {
    turn3d(on)
    const before = await presenter(start), steps = stepsOf(before.told.viewpoints)
    if (count) assert.deepEqual(steps, stepsOf(byHand), 'the steps set by hand are the talk')
    else assert.ok(steps.length > 5)
    assert.deepEqual([stepsOf(before.viewpoints), stepsOf(before.stage.steps)], [steps, steps], 'the presenter starts with them, on the stage too')
    const deck = await kept(before.told)
    // with 3D off a talk goes out with the look it always had; with it on, steps set by hand go out plain, for their words to be read
    if (on && count) assert.deepEqual([deck.stage, deck.direction], [true, undefined])
    else assert.ok(deck.direction.steps.length && deck.style && !deck.stage)
    for (const [who, now] of [['the presenter, back', await presenter({ ...start, resume: { deck, step: 1 } })], ['a follower', await follower(deck)], ['the follower, back', await follower(deck)]]) {
      assert.deepEqual(stepsOf(now.viewpoints), steps, who)
      assert.deepEqual(stepsOf(now.stage.steps), steps, `${who}, on the live canvas`)
      assert.deepEqual(now.viewpoints.map((step) => step.narrative ?? ''), deck.viewpoints.map((step) => step.narrative), who)
      if (on && count) assert.deepEqual(now.stage.steps.map((step) => step.lift ?? null), [null, LIFT, null, null], `${who}: its step in 3D`)
    }
  })
}

for (const on of [true, false]) test(`3D ${on ? 'on' : 'off'}: presented on this screen, steps set by hand are what the live canvas plays`, async () => {
  turn3d(on)
  const now = await presenter({ planned: { automatic: false, name: 'By hand', viewpoints: byHand }, alone: 'By hand' })
  assert.deepEqual([stepsOf(now.viewpoints), stepsOf(now.stage.steps)], [stepsOf(byHand), stepsOf(byHand)])
  assert.ok(now.deckLook.direction?.steps, 'and the look can still be changed from here')
})

test('a step of an automatic talk put in 3D stays in 3D, at its place, after the presenter\'s reload', async () => {
  turn3d(true)
  const plain = await presenter()
  const lifted = plain.viewpoints.map((step, index) => (index === 2 ? { ...step, lift: LIFT } : step))
  const before = await presenter({ planned: { automatic: true, viewpoints: lifted } })
  const where = (steps) => steps.flatMap((step, index) => (step.lift ? [index] : []))
  assert.deepEqual(where(before.told.viewpoints), [2])
  const now = await presenter({ resume: { deck: await kept(before.told), step: 2 } })
  assert.deepEqual([where(now.viewpoints), where(now.stage.steps), stepsOf(now.viewpoints)], [[2], [2], stepsOf(before.told.viewpoints)])
})

// Grace Hopper stands on a note a board can hide, and a line of the talk says so
const answer = nodes.find((each) => each.options.id === 'g3a').options
const talkOfHer = async (slate) => { answer.text = 'Grace Hopper'; return kept((await presenter({ slate, saved: { automatic: false, name: 'The shop', viewpoints: byHand } })).told) }
const saidIn = (now) => now.viewpoints.map((step) => step.narrative)
const LINES = byHand.map((step) => step.narrative)

for (const on of [true, false]) test(`3D ${on ? 'on' : 'off'}: a note a board hides since the talk began is in no line of it, for its presenter back from a reload and for whoever joins now; the steps are the same`, async (t) => {
  turn3d(on)
  const slate = page(), deck = await talkOfHer(slate)
  assert.deepEqual(saidIn(await follower(deck, slate)), LINES, 'before, it says so')
  t.after(hideInFiles(slate, 'main', () => ['g3a']))
  // whoever may not edit is sent it without the line already
  const hiding = { version: 1, title: 'Guess', lanes: ['tray', 'yes', 'no'].map((id) => ({ id, label: id })), cards: [{ id: 'chip', label: 'chip', laneId: 'tray' }],
    quiz: { mode: 'practice', tray: 'tray', questions: [{ qid: 'q', prompt: 'Well?', lanes: ['yes', 'no'], cards: ['chip'] }] },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'r', kind: 'reveal', on: true, severity: 'warn', set: { by: 'own', at: '2026-12-01T00:00:00.000Z', via: 'canvas' }, after: 'answer', notes: ['g3a'] }] } }
  const [guests] = decksWithoutHidden([deck], { nodes, creative: { revision: 1, model: { kind: 'workshop', workshop: hiding } } })
  assert.equal(guests.viewpoints[2].narrative, '')
  for (const [who, now] of [['the presenter, back', await presenter({ slate, resume: { deck, step: 2 } })], ['a follower who may edit', await follower(deck, slate)], ['a guest', await follower(guests, slate)]]) {
    assert.deepEqual(stepsOf(now.viewpoints), stepsOf(byHand), who)
    assert.deepEqual(saidIn(now), [LINES[0], LINES[1], '', LINES[3]], who)
    assert.doesNotMatch(JSON.stringify(now), /Grace|Hopper/, who)
  }
})

// What the page can't tell keeps the talk's steps all the same: a line about an answered note stays blank when it was read before
// the board said so, and one with words the note no longer has stays as it was written.
test('a board that says late what is answered, or a hidden note with other words by now: the same steps', async (t) => {
  turn3d(true)
  const slate = page(), deck = await talkOfHer(slate)
  let waiting = ['g3a']
  t.after(hideInFiles(slate, 'main', () => waiting)); t.after(() => { answer.text = 'Grace Hopper' })
  setTimeout(() => { waiting = [] }, 60)
  const late = await presenter({ slate, resume: { deck, step: 2 } })
  waiting = ['g3a']; answer.text = 'Ada Lovelace'
  for (const now of [late, await presenter({ slate, resume: { deck, step: 2 } })]) {
    assert.deepEqual(stepsOf(now.viewpoints), stepsOf(byHand))
    assert.deepEqual(saidIn(now).filter((_line, index) => index !== 2), LINES.filter((_line, index) => index !== 2))
    assert.doesNotMatch(JSON.stringify(now.stage), /Lovelace/)
  }
})

for (const on of [true, false]) for (const [where, slateOf, workshop] of [['a plain slate', page, null], ['a slate with a board', withBoard, BOARD]]) test(`3D ${on ? 'on' : 'off'}: a talk in a style ${where} wears comes back to the same steps, on the live canvas as everyone sees it`, async () => {
  turn3d(on)
  const direction = { title: 'The shop', steps: byHand.map((step) => ({ layout: 'group', nodeIds: step.nodeIds, headline: step.narrative })) }
  const saved = { automatic: false, name: 'The shop', viewpoints: byHand, style: { id: 'cosmic' }, direction, deck: { ...playableDeck({ viewpoints: byHand, slateJSON: slateOf().exportJSON() }), style: { id: 'cosmic' } } }
  const before = await presenter({ slate: slateOf(), saved, workshop }), deck = await kept(before.told)
  for (const now of [before, await presenter({ slate: slateOf(), saved, workshop, resume: { deck, step: 1 } }), await follower(deck, slateOf(), workshop)]) {
    assert.deepEqual([stepsOf(now.viewpoints), stepsOf(now.stage.steps)], [stepsOf(byHand), stepsOf(byHand)])
    assert.deepEqual(now.stage.steps.map((step) => step.lift ?? null), [null, LIFT, null, null])
  }
})

test('the words of steps set by hand stand over the live canvas for who follows with 3D on; with it off a follower sees what they always did', async () => {
  for (const on of [true, false]) {
    turn3d(on)
    const now = await follower(await kept((await presenter({ saved: { automatic: false, name: 'The shop', viewpoints: byHand } })).told))
    assert.deepEqual([Boolean(now.stage), globalThis.__captions, saidIn(now)], [true, on, LINES])
  }
})

test('a published talk without a look plays its own steps for whoever opens it', async () => {
  turn3d(true)
  answers(() => ({ presentation: { automatic: false, name: 'Mine', viewpoints: byHand }, presentations: [] }))
  const now = await opened(React.createElement(PresentSlate, { slate: page() }), (state) => state.presentationName === 'Mine')
  assert.deepEqual([stepsOf(now.viewpoints), stepsOf(now.stage.steps), now.stage.steps.map((step) => step.lift ?? null)], [stepsOf(byHand), stepsOf(byHand), [null, LIFT, null, null]])
})

test('where everyone follows a talk on the live canvas its presenter comes back to it there, also on a slate whose own sequence plays over the drawing', async () => {
  turn3d(false)
  const slate = page(nodes.slice(0, 2))
  const steps = [{ nodeIds: ['root', 'g1'], narrative: 'Both', duration: 3000 }, { nodeIds: ['g1'], narrative: 'One', duration: 3000 }]
  const deck = await kept({ name: 'Worn', viewpoints: steps, style: { id: 'calm' }, direction: { title: 'Worn', steps: [{ layout: 'group', nodeIds: ['g1'] }] } })
  for (const now of [await follower(deck, slate), await presenter({ slate, resume: { deck, step: 1 } })]) assert.deepEqual([stepsOf(now.stage.steps), stepsOf(now.viewpoints)], [stepsOf(steps), stepsOf(steps)])
})
