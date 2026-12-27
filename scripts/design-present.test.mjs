// Whoever presents a design of their own sees what its link gives: page by page, each piece once (presentations/designPlay.mjs). The
// presentation's own steps stay the ones that are kept, and an empty photo place is named before a design is published or downloaded.
// PresentSlate.jsx in jsdom (its player a stand-in), then the player's own bar.
// Run: node --import ./scripts/one-engine.mjs --test scripts/design-present.test.mjs
import assert from 'node:assert/strict'
import { createRequire, registerHooks } from 'node:module'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { meteor } from './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'
import { absent } from './dom-assert.mjs'

const STAND_INS = {
  './presentations/prepareSlateSurface': 'exports.default = async () => globalThis.__surface; exports.retakeStage = async () => {}; exports.stageFollowsHidden = () => () => {}',
  './presentations/BasePresent': "const React = globalThis.__react; exports.default = React.forwardRef((props, ref) => { React.useImperativeHandle(ref, () => ({ handleRestart() { globalThis.__moves.push('start') }, setInitTransform() {}, handleNavigate() {}, goToStep(at) { globalThis.__moves.push(at) } })); globalThis.__player = props; return React.createElement('div', { ref: props.containerRef, className: 'sb-presentation-controls' }, props.renderCustomControls?.()) })",
  './presentations/liftLoader.mjs': 'exports.drawsSolids = () => true; exports.flatWords = String; exports.loadLift = async () => null',
  './PayNotice': 'exports.default = () => null',
  './library/PublishStatus': 'exports.default = () => null',
  './LiveStage': "const React = globalThis.__react; exports.default = React.forwardRef((props, ref) => { React.useImperativeHandle(ref, () => ({ goTo() {} })); React.useEffect(() => { props.onReady?.() }, []); globalThis.__stage = props; return null })",
}
registerHooks({
  resolve: (spec, context, next) => (Object.hasOwn(STAND_INS, spec) && /\/(PresentSlate|BasePresent)\.jsx$/.test(context.parentURL ?? '') ? { url: `stand-in:${spec}`, shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url.startsWith('stand-in:') ? { format: 'commonjs', shortCircuit: true, source: STAND_INS[url.slice(9)] } : next(url, context)),
})
globalThis.__react = React

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123' })
for (const k of ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'getSelection', ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.ResizeObserver = class { observe() {} disconnect() {} }
let phone = false
dom.window.matchMedia = (media) => ({ matches: phone && media.includes('599.95px'), media, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })

process.env.SLATEBOX_3D = '1'
const { Meteor } = meteor
Meteor.settings = { public: { env: 'dev', baseUrl: 'https://example.com', solids: { on: true }, design: { on: true } } }
globalThis.Meteor = Meteor
const ui = '../web/app/imports/ui/components/', design = '../web/app/imports/api/common/design/'
const { default: PresentSlate } = await import(`${ui}PresentSlate.jsx`)
const { default: BasePresent } = await import(`${ui}presentations/BasePresent.jsx`)
const { pageDeck } = await import(`${ui}presentations/designPlay.mjs`)
const { presenterView } = await import(`${ui}presentations/speakerNotesView.mjs`)
const { stageCopy } = await import(`${ui}presentations/stageCopy.mjs`)
const { currentPresentation, isPresentOpen } = await import('../web/app/imports/ui/jotai/atoms.js')
const { runDesignAction } = await import(`${design}actions.mjs`)
const { readPages } = await import(`${design}pages.mjs`)
const { piecesIn } = await import(`${design}piece.mjs`)
const { designHere } = await import(`${design}flag.mjs`)
const { liftedSteps } = await import('../web/app/imports/api/common/presentation-lift.mjs')
const { loadStarter, pagedPlans } = await import('../web/app/imports/api/common/make/starters.mjs')
const { Provider, createStore } = appRequire('jotai')
const { createRoot } = appRequire('react-dom/client')
const { act } = appRequire('react')
assert.equal(designHere(), true, 'THE SETUP IS WRONG: the design studio is off in this test')

const EMPTY = { options: { id: 's1', name: 'Wren and Otis', containerStyle: { backgroundColor: '#ffffff' } }, nodes: [], associations: [] }
const run = (slate, operations) => applyPlanToJSON(slate, { message: 'a change', operations }).slate
const PAGE_OF = { flyer: 'letter', 'business-card': 'us_front' }
async function finished(kind, name) {
  let starter = await loadStarter(name)
  if (starter.plain) starter = starter.example(kind)
  return pagedPlans(starter, { first: PAGE_OF[kind] ?? kind }).plans.reduce((slate, { operations }) => run(slate, operations), EMPTY)
}
const pagesOn = (slate) => readPages(slate.nodes)
const pageCalled = (slate, name) => pagesOn(slate).find((page) => page.name === name)
const acted = (slate, id, input, page) => run(slate, runDesignAction(id, input, { slate, target: { ids: [page.id], page: page.id }, newId: () => `new${slate.nodes.length}` }).ops)
const photoOn = (slate, name, id) => { const page = pageCalled(slate, name); return run(slate, [{ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: '', x: page.box.x + 20, y: page.box.y + 20, width: 90, height: 60, style: { design: { page: page.id, slot: 'picture' } } }]) }
const layoutOf = ({ nodes }) => ({ nodes: nodes.map(({ options: o }) => ({ nodeId: o.id, description: o.text ?? '', metrics: { bbox: { x: o.xPos, y: o.yPos, width: o.width, height: o.height }, rotation: 0 }, childrenNodes: [] })) })
const settle = async (times = 4) => { for (let i = 0; i < times; i += 1) await act(async () => { await new Promise((done) => { setTimeout(done, 15) }) }) }

/** Present on this design. changed: what somebody changed of its steps; plan: a promise of the agent's plan. → the page */
async function present(slate, { live = null, changed = null, plan = null, upright = false } = {}) {
  phone = upright
  globalThis.__moves = []
  globalThis.__surface = { svg: '<svg width="1000" height="200"/>', rawSvg: '<svg/>', orient: { left: 0, top: 0, width: 1000, height: 200 }, layout: layoutOf(slate) }
  const calls = [], picked = []
  Meteor.callAsync = async (name, args) => {
    calls.push([name, args])
    if (name === 'presentations.forPlayer') return args.asPublished ? { presentation: null } : { presentations: [{ _id: 'p1', version: 1, showNarrative: true, ...(changed && { viewpointsManuallyChanged: changed }) }], mayPublish: true }
    if (name === 'presentations.analyze') return (await plan) ?? { presentationId: 'p1', version: 1, automatic: true, trivial: true, name: 'Wren and Otis', viewpoints: [] }
    return name === 'presentations.publish' ? 'https://example.com/present/abc123' : null
  }
  const allNodes = slate.nodes, one = (id) => allNodes.find(({ options }) => options.id === id) ?? null
  const engine = { shareId: 'abc123', options: slate.options, nodes: { allNodes, one }, getNode: one, selectNodes: (nodes) => picked.push(...nodes.map(({ options }) => options.id)), exportJSON: () => JSON.stringify(slate) }
  const store = createStore(), host = document.getElementById('host'), root = createRoot(host)
  store.set(isPresentOpen, true)
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(PresentSlate, { slate: engine, canAuthor: true, workshop: null, live }))) })
  await settle()
  const find = (selector) => document.querySelector(selector), names = new Map(pagesOn(slate).map((page) => [page.id, page.name]))
  const press = async (selector) => { const el = find(selector); assert.ok(el, `there is ${selector}`); await act(async () => { el.click() }); await settle() }
  return {
    calls, picked, find, press, engine, open: () => store.get(isPresentOpen), now: () => store.get(currentPresentation), played: () => globalThis.__player.played ?? null, moves: () => globalThis.__moves,
    pages: () => globalThis.__player.played?.steps.map(({ nodeIds }) => names.get(nodeIds[0])) ?? null, sent: () => calls.filter(([name]) => name === 'presentations.publish'),
    at: (view) => act(async () => store.set(currentPresentation, (prev) => ({ ...prev, currentView: view }))),
    publish: async () => { if (!find('[data-more-tools], [data-share-buttons]')) await press('[data-present-more]'); await press('[aria-label="Publish presentation"]') },
    close: async () => { await act(async () => root.unmount()); await settle(1) },
  }
}

test('presented by its maker, a design is what its link gives: each piece once, in the size for the screen', async () => {
  for (const [kind, name, wide, tall] of [['invitation', 'reef-knot', ['Invitation'], ['Story']], ['post', 'did-the-thing', ['Post'], ['Story']], ['business-card', 'long-leash', ['Front', 'Back'], ['Front', 'Back']]]) {
    const slate = await finished(kind, name)
    for (const upright of [false, true]) {
      const page = await present(slate, { upright })
      try {
        assert.deepEqual(page.pages(), upright ? tall : wide, `${kind}${upright ? ' on a phone' : ''}`)
        const copy = JSON.parse(stageCopy(page.engine))
        const link = pageDeck({ viewpoints: page.now().viewpoints, slateJSON: JSON.stringify({ ...copy, options: { ...copy.options, pieces: piecesIn(slate.nodes) } }) }, { upright })
        assert.deepEqual(page.played().steps, link.steps, 'step for step, with what is out of sight')
        assert.ok(page.now().viewpoints.length > wide.length, 'its own steps are as they were')
      } finally { await page.close() }
    }
  }
})

test('a page somebody added is presented too, and what is published are the presentation\'s own steps', async () => {
  const drawn = await finished('invitation', 'reef-knot'), page = await present(acted(drawn, 'addPage', {}, pageCalled(drawn, 'Invitation')))
  try {
    assert.equal(page.pages().length, 2)
    const kept = page.now().viewpoints
    await page.publish()
    assert.equal(page.sent().length, 1)
    assert.deepEqual(page.sent()[0][1].viewpoints, kept)
  } finally { await page.close() }
})

test('steps somebody changed play as they made them, and so does what is presented to everyone', async () => {
  const slate = await finished('invitation', 'reef-knot')
  let page = await present(slate, { changed: { updated: [1], deleted: [] } })
  try { assert.equal(page.played(), null) } finally { await page.close() }
  page = await present(slate, { live: { onDeck() {}, onViewChange() {}, onFail() {}, resume: null } })
  try { assert.equal(page.played(), null) } finally { await page.close() }
})

test('3D pressed on a page is kept with the step that shows it, and the presenter goes on there', async () => {
  const slate = await finished('business-card', 'long-leash'), page = await present(slate)
  try {
    await page.at(1)
    const back = pageCalled(slate, 'Back'), its = new Set([back.id, ...back.parts.map(({ id }) => id)])
    await page.press('[data-present-lift]')
    const lifted = liftedSteps(page.now().viewpoints), at = page.moves().at(-1), saved = page.calls.find(([name, args]) => name === 'presentations.update' && args.scenes)
    assert.ok(lifted.length, 'in 3D')
    assert.equal(page.played(), null, 'its steps play, as they do for a visitor')
    assert.ok(Number.isInteger(at) && page.now().viewpoints[at].nodeIds.every((id) => its.has(String(id))), `on a step of the back, not ${at}`)
    assert.ok(lifted.includes(at) && saved[1].scenes.some(({ step }) => step === at), 'and that one is kept in 3D')
  } finally { await page.close() }
})

test('the agent\'s plan arriving on the second page moves nobody and asks nothing', async () => {
  const slate = await finished('business-card', 'long-leash'), ids = pagesOn(slate).map((page) => [page.id, ...page.parts.map(({ id }) => id)])
  let answer
  const page = await present(slate, { plan: new Promise((done) => { answer = done }) })
  try {
    await page.at(1)
    const before = page.moves().length
    await act(async () => { answer({ presentationId: 'p1', version: 1, name: 'A card', viewpoints: [{ nodeIds: ids.flat(), narrative: 'All', duration: 3000 }, ...ids.map((nodeIds) => ({ nodeIds, narrative: 'One', duration: 3000 }))] }) })
    await settle()
    assert.ok(page.now().viewpoints.some(({ narrative }) => narrative === 'One'), 'the plan is there')
    assert.deepEqual([page.pages(), page.now().currentView, page.moves().length], [['Front', 'Back'], 1, before])
    assert.doesNotMatch(document.body.textContent, /Use it/)
  } finally { await page.close() }
})

test('speaker notes say which page is on the screen, and are written for the step kept for it', () => {
  const row = { viewpoints: [{ nodeIds: ['a', 'b'] }, { nodeIds: ['a'] }, { nodeIds: ['b'] }] }, on = (currentView, page) => presenterView({ row, viewpoints: row.viewpoints, currentView, presentationId: 'p1', loaded: true, live: true, page })
  assert.deepEqual([on(1, { at: 0, total: 2 }).heading, on(1, { at: 0, total: 2 }).next, on(1, { at: 0, total: 2 }).editable], ['Page 1 of 2', 'Page 2', true])
  assert.deepEqual([on(2, { at: 0, total: 1 }).heading, on(2, { at: 0, total: 1 }).next], ['The page', 'The end of the presentation.'])
  assert.equal(on(-1, { at: 1, total: 2 }).editable, false)
})

test('the bar: one page has nothing to play, no Next and no counter; two pages are counted', async () => {
  for (const [kind, name, count] of [['invitation', 'reef-knot', null], ['business-card', 'long-leash', '1 / 2']]) {
    const slate = await finished(kind, name), shown = await present(slate), played = shown.played(), kept = shown.now(), slateJSON = JSON.stringify(slate)
    await shown.close()
    assert.ok(played, 'THE SETUP IS WRONG: no pages')
    const store = createStore(), host = document.getElementById('host'), root = createRoot(host)
    store.set(currentPresentation, (prev) => ({ ...prev, ...kept, slateJSON, deckLook: kept.deckLook, viewpoints: kept.viewpoints, currentView: -1, isPlaying: false, isAnalyzing: false }))
    await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(BasePresent, { containerRef: { current: null }, isEditable: true, stageJSON: slateJSON, played }))) })
    await settle()
    try {
      assert.equal(globalThis.__stage.deck.steps.length, played.steps.length, 'the stage has the pages')
      if (count) assert.equal(host.querySelector('.sb-presentation-steps').textContent, count)
      else for (const none of ['.sb-presentation-steps', '[aria-label="Next"]', '[aria-label="Play presentation"]']) absent(host, none)
    } finally { await act(async () => root.unmount()) }
  }
})
