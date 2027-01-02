// Whoever presents a design of their own sees what its link gives: page by page, each piece once (presentations/designPlay.mjs). The
// presentation's own steps stay the ones that are kept, and an empty photo place is named before a design is published or downloaded.
// PresentSlate.jsx in jsdom (its player a stand-in), then the player's own bar.
// Run: node --import ./scripts/one-engine.mjs --test scripts/design-present.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { meteor } from './meteor-stubs.mjs'
import { React } from './jsx-render.mjs'
import { absent, none as noElement } from './dom-assert.mjs'

const STAND_INS = {
  './presentations/prepareSlateSurface': 'exports.default = async () => globalThis.__surface; exports.retakeStage = async (slate, set) => { const slateJSON = globalThis.__stageCopy(slate); set((prev) => ({ ...prev, slateJSON })) }; exports.stageFollowsHidden = () => () => {}',
  './presentations/BasePresent': "const React = globalThis.__react; exports.default = React.forwardRef((props, ref) => { if (globalThis.__realPlayer) return React.createElement(globalThis.__realPlayer, { ...props, ref }); React.useImperativeHandle(ref, () => ({ handleRestart() { globalThis.__moves.push('start') }, setInitTransform() {}, handleNavigate() {}, goToStep(at) { globalThis.__moves.push(at) } })); globalThis.__player = props; return React.createElement('div', { ref: props.containerRef, className: 'sb-presentation-controls' }, props.renderCustomControls?.()) })",
  './presentations/liftLoader.mjs': 'exports.drawsSolids = () => true; exports.flatWords = String; exports.loadLift = async () => null',
  'meteor/react-meteor-data': 'exports.useTracker = () => ({})', // (the room's own state: none is asked for)
  './presentations/SceneEditor': 'module.exports = (props) => { globalThis.__scenes = props; return null }',
  './PayNotice': 'exports.default = () => null',
  './library/PublishStatus': 'exports.default = () => null',
  './LiveStage': "const React = globalThis.__react; exports.default = React.forwardRef((props, ref) => { React.useImperativeHandle(ref, () => ({ goTo(at) { globalThis.__at = at } })); React.useEffect(() => { props.onReady?.() }, []); globalThis.__stage = props; return null })",
}
registerHooks({
  resolve: (spec, context, next) => (Object.hasOwn(STAND_INS, spec) && (spec === 'meteor/react-meteor-data' ? context.parentURL?.endsWith('/RoomChrome.jsx') : /\/(PresentSlate|BasePresent)\.jsx$/.test(context.parentURL ?? '')) ? { url: `stand-in:${spec}`, shortCircuit: true, format: 'commonjs' } : next(spec, context)),
  load: (url, context, next) => (url.startsWith('stand-in:') ? { format: 'commonjs', shortCircuit: true, source: STAND_INS[url.slice(9)] } : next(url, context)),
})
globalThis.__react = React

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = appRequire('jsdom')
const dom = new JSDOM('<!doctype html><div id="host"></div>', { pretendToBeVisual: true, url: 'http://localhost/canvas/abc123' })
for (const k of ['window', 'document', 'navigator', 'sessionStorage', 'localStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'getSelection', ...Object.getOwnPropertyNames(dom.window).filter((k) => /^[A-Z]/.test(k) && !(k in globalThis))]) Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
globalThis.IS_REACT_ACT_ENVIRONMENT = true
for (const k of ['CustomEvent', 'Event']) Object.defineProperty(globalThis, k, { value: dom.window[k], configurable: true, writable: true }) // (Node has its own, which jsdom refuses)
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
const { isJoinCard, pageDeck } = await import(`${ui}presentations/designPlay.mjs`)
const { joinCardPlan } = await import('../web/app/imports/api/common/rooms/layout.mjs')
const { presenterView } = await import(`${ui}presentations/speakerNotesView.mjs`)
const { stageCopy } = await import(`${ui}presentations/stageCopy.mjs`)
globalThis.__stageCopy = stageCopy
const { currentPresentation, isPresentOpen, openRoom, presentersOnScreen } = await import('../web/app/imports/ui/jotai/atoms.js')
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
async function present(slate, { live = null, changed = null, plan = null, upright = false, room = null } = {}) {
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
  store.set(openRoom, room)
  await act(async () => { root.render(React.createElement(Provider, { store }, React.createElement(PresentSlate, { slate: engine, canAuthor: true, workshop: null, live }))) })
  await settle()
  const find = (selector) => document.querySelector(selector), names = new Map(pagesOn(slate).map((page) => [page.id, page.name]))
  const press = async (selector) => { const el = find(selector); assert.ok(el, `there is ${selector}`); await act(async () => { el.click() }); await settle() }
  return {
    calls, picked, find, press, engine, store, open: () => store.get(isPresentOpen), now: () => store.get(currentPresentation), played: () => globalThis.__player.played ?? null, moves: () => globalThis.__moves,
    pages: () => globalThis.__player.played?.steps.map(({ nodeIds }) => names.get(nodeIds[0])) ?? null, sent: () => calls.filter(([name]) => name === 'presentations.publish'),
    at: (view) => act(async () => store.set(currentPresentation, (prev) => ({ ...prev, currentView: view }))),
    publish: async () => { if (!find('[data-more-tools], [data-share-buttons]')) await press('[data-present-more]'); await press('[data-present-publish]') },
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
    await page.press('[data-present-side="3d"]')
    const lifted = liftedSteps(page.now().viewpoints), at = page.moves().at(-1), saved = page.calls.find(([name, args]) => name === 'presentations.update' && args.scenes)
    assert.ok(lifted.length, 'in 3D')
    assert.equal(page.played(), null, 'its steps play, as they do for a visitor')
    assert.ok(Number.isInteger(at) && page.now().viewpoints[at].nodeIds.every((id) => its.has(String(id))), `on a step of the back, not ${at}`)
    assert.ok(lifted.includes(at) && saved[1].scenes.some(({ step }) => step === at), 'and that one is kept in 3D')
  } finally { await page.close() }
})

test('Edit step on a page opens the words of the step that shows it, and the words saved there are that step\'s', async () => {
  const slate = await finished('business-card', 'long-leash'), page = await present(slate)
  try {
    await page.at(1)
    const back = pageCalled(slate, 'Back'), its = new Set([back.id, ...back.parts.map(({ id }) => id)])
    // (the server's answer to a step somebody changed: which ones were)
    const answer = Meteor.callAsync
    Meteor.callAsync = async (name, args) => (name === 'presentations.update' && args.viewpoints ? (await answer(name, args), { updated: [args.updatedViewpoint ?? 1], deleted: [] }) : answer(name, args))
    await page.press('[data-step-edit]')
    const field = document.querySelector('.MuiPopover-root textarea, [role="dialog"] textarea')
    assert.ok(field, 'the form is open')
    await act(async () => { Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value').set.call(field, 'The back of the card'); field.dispatchEvent(new window.Event('input', { bubbles: true })) })
    const save = [...document.querySelectorAll('button')].find((el) => el.textContent.trim() === 'Save')
    await act(async () => { save.click() }); await settle()
    const said = page.now().viewpoints.filter(({ narrative }) => narrative === 'The back of the card')
    // Revert check: with the page's own number the words went to another step
    assert.equal(said.length, 1)
    assert.ok(said[0].nodeIds.every((id) => its.has(String(id))), 'on a step of the back')
    assert.equal(page.now().viewpoints[page.moves().at(-1)], said[0], `and the presenter is on it: ${JSON.stringify([page.moves(), Boolean(page.played()), page.calls.map(([name]) => name)])}`)
  } finally { await page.close() }
})

test('the list of steps shows the steps themselves, and closing it goes back to the page', async () => {
  const slate = await finished('business-card', 'long-leash'), page = await present(slate)
  try {
    await page.at(1)
    await page.press('[data-present-more]')
    await page.press('[data-present-scenes-options]')
    // Revert check: while the pages played on, the list had its mark on a step with the page's number
    assert.equal(page.played(), null, 'the steps play')
    const back = pageCalled(slate, 'Back'), its = new Set([back.id, ...back.parts.map(({ id }) => id)]), step = page.moves().at(-1)
    assert.ok(Number.isInteger(step) && page.now().viewpoints[step].nodeIds.every((id) => its.has(String(id))), `a step of the back is on the screen, not ${step}`)
    await page.at(step)
    await settle(10)
    await act(async () => { globalThis.__scenes.onClose() }); await settle()
    assert.deepEqual(page.pages(), ['Front', 'Back'], 'the pages play again')
    assert.equal(page.moves().at(-1), 1, 'from the back on')
  } finally { await page.close() }
})

/** The slate's pages as a plan with an overview and three steps for each page. */
const longPlan = (slate) => {
  const ids = pagesOn(slate).map((page) => [page.id, ...page.parts.map(({ id }) => id)])
  return { presentationId: 'p1', version: 1, name: 'A card', viewpoints: [ids.flat(), ...ids.flatMap((all) => [all, [all[1]], [all[2]]])].map((nodeIds) => ({ nodeIds, narrative: 'Look', duration: 3000 })) }
}
for (const playing of [false, true]) test(`from the steps back to the pages: the page whose step was on the screen (${playing ? 'playing' : 'standing still'}, with the real player)`, async () => {
  globalThis.__realPlayer = BasePresent
  const slate = await finished('business-card', 'long-leash'), page = await present(slate, { plan: Promise.resolve(longPlan(slate)) })
  try {
    await settle()
    const pageOf = new Map(pagesOn(slate).flatMap(({ id, name, parts }) => [id, ...parts.map((part) => part.id)].map((of) => [String(of), name])))
    const seen = () => { const step = globalThis.__stage.deck.steps[Math.max(0, globalThis.__at)]; return [...new Set((step.lit ?? step.nodeIds).map((id) => pageOf.get(String(id))))].join(' + ') }
    const counter = () => page.find('.sb-presentation-steps')?.textContent
    if (!page.find('[aria-label="Presentation settings"]')) await page.press('[data-present-more]')
    await page.press('[aria-label="Presentation settings"]')
    const boundaries = async () => { await act(async () => { [...document.querySelectorAll('input[type=checkbox]')].find((el) => /Scene Boundaries/i.test(el.closest('label')?.textContent ?? '')).click() }); await settle() }
    for (const name of ['Front', 'Back']) {
      await boundaries()
      const steps = page.now().viewpoints, last = steps.findLastIndex(({ nodeIds }) => nodeIds.length && nodeIds.every((id) => pageOf.get(String(id)) === name))
      assert.ok(last >= 2 && counter()?.endsWith(`/ ${steps.length - 1}`), `THE SETUP IS WRONG: step ${last}, ${counter()}`) // (the overview is 0)
      await page.at(last)
      if (playing) await act(async () => page.store.set(currentPresentation, (prev) => ({ ...prev, isPlaying: true })))
      await boundaries()
      assert.deepEqual([seen(), counter()], [name, `${pagesOn(slate).findIndex((one) => one.name === name) + 1} / 2`])
      await act(async () => page.store.set(currentPresentation, (prev) => ({ ...prev, isPlaying: false })))
    }
  } finally { globalThis.__realPlayer = null; await page.close() }
})

test('"Show join card here" puts the card on the step of the page that is on the screen', async () => {
  const { default: RoomChrome } = await import(`${ui}rooms/RoomChrome.jsx`)
  const slate = await finished('business-card', 'long-leash'), ids = pagesOn(slate).map((page) => [page.id, ...page.parts.map(({ id }) => id)])
  const viewpoints = [ids.flat(), ...ids].map((nodeIds) => ({ nodeIds, narrative: 'Look', duration: 3000 })), plan = { presentationId: 'p1', version: 1, name: 'A card', viewpoints }
  for (const [at, name] of [[1, 'Back'], [0, 'Front']]) {
    const page = await present(slate, { plan: Promise.resolve(plan) }), root = createRoot(document.body.appendChild(document.createElement('div'))), cards = []
    try {
      await page.at(at)
      Meteor.callAsync = async (method, input) => {
        if (method === 'rooms.showJoinCard') cards.push(input.stepIndex)
        return method === 'rooms.open' ? { room: { roomId: `r${at}` }, code: 'ABC-DEF', link: 'https://example.com/j' } : { asks: [], people: [] }
      }
      await act(async () => { root.render(React.createElement(Provider, { store: page.store }, React.createElement(RoomChrome, { shareId: 'abc123' }))) })
      await settle()
      assert.deepEqual(cards, [0], 'a new room draws its card on the first step')
      await act(async () => { page.store.set(presentersOnScreen, 1) }) // (the presenter's frame says so)
      const wide = window.innerWidth, hides = () => getComputedStyle(page.find('[data-room-badge-stack]')).visibility === 'hidden'
      for (const width of [wide, 390]) {
        window.innerWidth = width; await act(async () => { window.dispatchEvent(new Event('resize')) })
        const before = hides(); await page.press('[data-present-more]')
        assert.deepEqual([before, hides()], [false, width === 390], `${width}: the badge and the open More`)
        await act(async () => { document.querySelector('.MuiBackdrop-root').click() }); await settle(20)
        assert.equal(hides(), false, `${width}: back again`)
      }
      window.innerWidth = wide; await act(async () => { window.dispatchEvent(new Event('resize')) })
      await page.press('.sb-room-badge')
      const here = [...document.querySelectorAll('button')].find((button) => button.textContent === 'Show join card here')
      await act(async () => { here.click() }); await settle()
      const step = 1 + pagesOn(slate).findIndex((page) => page.name === name)
      assert.deepEqual(page.now().viewpoints[step].nodeIds, viewpoints[step].nodeIds, 'THE SETUP IS WRONG: the plan is not the presentation')
      assert.deepEqual(cards, [0, step], `on the step of the ${name}`)
      await page.close()
      await act(async () => { here.click() }); await settle()
      assert.deepEqual(cards, [0, step, 0], 'nobody presents any more: on the first step')
    } finally { await act(async () => root.unmount()) }
  }
})

/** The slate with a room's join card beside its pages, as rooms.showJoinCard draws it. */
const withRoom = (slate) => run(slate, joinCardPlan({ roomId: 'room1', code: 'ABC-DEF', shortLink: 'https://example.com/j/ABCDEF', qr: { url: 'https://example.com/qr.png', width: 300, height: 300 }, nodes: slate.nodes }).operations)

test('with a room open a design still plays by its pages, and the join card comes before them and is none of them', async () => {
  globalThis.__realPlayer = BasePresent
  try {
    for (const [kind, name, wide] of [['business-card', 'long-leash', ['Front', 'Back']], ['invitation', 'reef-knot', ['Invitation']]]) {
      const drawn = await finished(kind, name), slate = withRoom(drawn), card = slate.nodes.map(({ options }) => String(options.id)).filter((id) => !drawn.nodes.some(({ options }) => String(options.id) === id))
      assert.equal(card.length, 5, 'THE SETUP IS WRONG: no join card')
      assert.ok(card.every((id) => isJoinCard({ id })) && !drawn.nodes.some(({ options }) => isJoinCard(options)), 'its notes are known, and no others')
      const page = await present(slate, { room: 'room1' }), steps = () => globalThis.__stage.deck.steps, names = new Map(pagesOn(drawn).map((one) => [one.id, one.name])), counter = () => page.find('.sb-presentation-steps')?.textContent ?? null
      try {
        assert.deepEqual([...steps()[0].lit].map(String).sort(), [...card].sort(), 'the card first')
        assert.deepEqual(steps().slice(1).map(({ lit }) => names.get(lit[0])), wide, 'then each page once')
        assert.ok(steps().every(({ lit, hide }) => !lit.some((id) => hide.includes(id))) && steps().slice(1).every(({ hide }) => card.every((id) => hide.map(String).includes(id))) && [...names.keys()].every((id) => steps()[0].hide.includes(id)), 'and nothing of the one beside the other')
        await page.at(0); assert.equal(counter(), null, 'no page yet')
        for (const [i] of wide.entries()) { await page.press('[aria-label="Next"]'); assert.equal(counter(), wide.length > 1 ? `${i + 1} / ${wide.length}` : null) }
        noElement(page.find('[aria-label="Next"]'), 'and that was the last')
      } finally { await page.close() }
    }
  } finally { globalThis.__realPlayer = null }
})

test('on a room\'s join card there is no step to edit or to choose 2D or 3D for, also where the opening frames the card', async () => {
  const drawn = await finished('business-card', 'long-leash'), slate = withRoom(drawn), card = slate.nodes.map(({ options }) => String(options.id)).filter((id) => isJoinCard({ id }))
  const ids = pagesOn(drawn).map((page) => [page.id, ...page.parts.map(({ id }) => id)])
  const viewpoints = [[...ids.flat(), ...card], ...ids].map((nodeIds) => ({ nodeIds, narrative: 'Look', duration: 3000 }))
  const page = await present(slate, { room: 'room1', plan: Promise.resolve({ presentationId: 'p1', version: 1, name: 'A card', viewpoints }) })
  const changes = () => page.calls.filter(([name, args]) => name === 'presentations.update' && args.scenes).length, side = (to) => page.find(`[data-present-side="${to}"]`)
  try {
    await page.at(0)
    assert.equal(page.played().before, 1, 'THE SETUP IS WRONG: no join card')
    assert.deepEqual(['2d', '3d'].map((to) => [side(to).getAttribute('aria-pressed'), side(to).getAttribute('aria-disabled'), side(to).getAttribute('aria-description')]), [['false', 'true', 'Go to a step to choose 2D or 3D'], ['false', 'true', 'Go to a step to choose 2D or 3D']])
    assert.equal(page.find('[data-step-edit]').getAttribute('aria-disabled'), 'true')
    await page.press('[data-present-side="3d"]')
    await act(async () => { document.dispatchEvent(new window.KeyboardEvent('keydown', { key: '#', code: 'Digit3', shiftKey: true, bubbles: true, cancelable: true })) }); await settle()
    assert.deepEqual([liftedSteps(page.now().viewpoints), changes()], [[], 0], 'no step the person is not on')
    assert.match(document.body.textContent, /Go to a step to choose 2D or 3D\./, 'the keys say why')
    await page.at(1)
    await page.press('[data-present-side="3d"]')
    assert.deepEqual(liftedSteps(page.now().viewpoints), [1], 'and on page 1 it is that step')
  } finally { await page.close() }
})

test('a room that ends while its join card is on the screen goes on to page 1, and what plays by itself plays on', async () => {
  globalThis.__realPlayer = BasePresent
  const slate = withRoom(await finished('business-card', 'long-leash')), page = await present(slate, { room: 'room1' }), card = slate.nodes.map(({ options }) => String(options.id)).filter((id) => isJoinCard({ id }))
  const lit = () => globalThis.__stage.deck.steps[Math.max(0, page.now().currentView)].lit.map(String)
  try {
    await act(async () => page.store.set(currentPresentation, (prev) => ({ ...prev, currentView: 0, isPlaying: true }))); await settle()
    assert.ok(lit().some((id) => card.includes(id)), 'on the card')
    await act(async () => { page.store.set(openRoom, null) }); await settle()
    assert.equal(globalThis.__stage.deck.steps.length, 2)
    assert.ok(lit().length && !lit().some((id) => card.includes(id)), 'page 1, without the card')
    assert.deepEqual([page.now().currentView, page.now().isPlaying], [0, true])
    await act(async () => { page.store.set(openRoom, 'room1') }); await settle()
    assert.deepEqual([globalThis.__stage.deck.steps.length, page.now().currentView, page.now().isPlaying], [3, 1, true], 'opened again: still page 1')
    // asked for, the card stays until they go on
    const drawnNow = async (more) => { await act(async () => { window.dispatchEvent(new CustomEvent('slatebox:room-drawn', { detail: { shareId: 'abc123', noteIds: card, ...more } })); await new Promise((done) => { setTimeout(done, 500) }) }); await settle() }
    page.engine.nodes.allNodes = slate.nodes; page.engine.exportJSON = () => JSON.stringify(slate)
    page.engine.nodes.one = page.engine.getNode = (id) => slate.nodes.find(({ options }) => String(options.id) === String(id)) ?? null
    await act(async () => page.store.set(currentPresentation, (prev) => ({ ...prev, currentView: 2, isPlaying: true }))); await settle()
    await drawnNow({ show: true })
    assert.ok(lit().some((id) => card.includes(id)), 'the card, from page 2')
    assert.equal(page.now().isPlaying, false, 'and it does not leave by itself')
  } finally { globalThis.__realPlayer = null; await page.close() }
})

test('More and the settings leave what plays as it is, so a step that plays by itself keeps its time', async () => {
  const page = await present(await finished('business-card', 'long-leash'))
  try {
    await act(async () => page.store.set(currentPresentation, (prev) => ({ ...prev, currentView: 0, isPlaying: true }))); await settle()
    const playing = page.now()
    await page.press('[data-present-more]')
    assert.equal(page.now(), playing, 'opened')
    await act(async () => { document.querySelector('.MuiBackdrop-root').click() }); await settle(20)
    assert.equal(page.now(), playing, 'and closed') // (BasePresent.jsx starts a step's time again when this changes)
  } finally { await page.close() }
})

test('a note of the person\'s own beside the pages, or a question for the room, still plays the steps', async () => {
  const drawn = await finished('business-card', 'long-leash')
  for (const id of ['mine', 'ra0000001-q', 'rj-card']) {
    const page = await present(run(drawn, [{ kind: 'add_nodes', count: 1, ids: [id], shape: 'rectangle', text: 'Bring ten', x: 4000, y: 0, width: 200, height: 80 }]))
    try { assert.equal(page.played(), null, id) } finally { await page.close() }
  }
})

test('a join card drawn while page 2 is on the screen leaves page 2 there; asked for, it is shown', async () => {
  const drawn = await finished('business-card', 'long-leash'), slate = withRoom(drawn), page = await present(drawn, { room: 'room1' })
  try {
    await page.at(1)
    const before = page.moves().length, card = slate.nodes.map(({ options }) => String(options.id)).filter((id) => isJoinCard({ id }))
    page.engine.nodes.allNodes = slate.nodes; page.engine.exportJSON = () => JSON.stringify(slate)
    page.engine.nodes.one = page.engine.getNode = (id) => slate.nodes.find(({ options }) => String(options.id) === String(id)) ?? null
    const drawnNow = async (more) => { await act(async () => { window.dispatchEvent(new CustomEvent('slatebox:room-drawn', { detail: { shareId: 'abc123', noteIds: card, ...more } })); await new Promise((done) => { setTimeout(done, 500) }) }); await settle() }
    await drawnNow({})
    assert.equal(page.played().before, 1, 'the card is before the pages now')
    assert.deepEqual(page.moves().slice(before), [2], 'and page 2 is one further on')
    await drawnNow({ show: true })
    assert.equal(page.moves().at(-1), 0)
    const view = presenterView({ row: null, viewpoints: page.now().viewpoints, currentView: 0, presentationId: 'p1', loaded: true, page: { at: -1, total: 2 } })
    assert.deepEqual([view.heading, view.next, view.editable], ['Join by phone', 'Page 1', false], 'the notes beside it say so too')
    await page.at(2)
    await act(async () => { page.store.set(openRoom, null) }); await settle()
    assert.deepEqual([page.pages().length, page.played().before ?? 0, page.moves().at(-1)], [2, 0, 1], 'the room has ended: its card is gone from the pages, and page 2 stays')
    assert.ok(page.played().steps.every(({ hide }) => card.every((id) => hide.map(String).includes(id))), 'and it stands beside none of them')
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

test('Publish names a photo place that is empty, once for the same state, and publishes all the same', async () => {
  const drawn = await finished('business-card', 'long-leash'), page = await present(photoOn(drawn, 'Back', 'photo'))
  try {
    await page.publish()
    assert.equal(page.sent().length, 0, 'nothing yet')
    assert.match(page.find('[data-unfinished="publish"]').textContent, /The photo place on “Back” is still empty\.Visitors see a plain area there\./)
    await page.press('[data-unfinished-anyway]')
    assert.equal(page.sent().length, 1, 'published')
    await settle(30) // (the dialog has closed)
    absent(document, '[data-unfinished]', 'not asked again')
  } finally { await page.close() }
})

test('"Go to it" closes the presentation and selects the place on the canvas; nothing is published', async () => {
  // (the story of it has no such place, so everybody is shown this one page: it needs no name)
  const page = await present(photoOn(await finished('invitation', 'reef-knot'), 'Invitation', 'photo'))
  try {
    await page.publish()
    assert.match(page.find('[data-unfinished="publish"]').textContent, /^The photo place is still empty\./)
    await page.press('[data-unfinished-go]')
    assert.deepEqual([page.open(), page.picked, page.sent().length], [false, ['photo'], 0])
  } finally { await page.close() }
})

test('a design without a photo place is published without a word', async () => {
  // (a wide size of a post is seen by nobody who opens its link)
  const post = await finished('post', 'did-the-thing')
  for (const slate of [post, photoOn(post, 'Wide', 'photo')]) {
    const page = await present(slate)
    try {
      assert.deepEqual(page.pages(), slate === post ? ['Post'] : ['Post', 'Wide'], 'a size with a place of its own is a page again')
      await page.publish()
      if (slate === post) { absent(document, '[data-unfinished]'); assert.equal(page.sent().length, 1) } else assert.match(page.find('[data-unfinished]').textContent, /on “Wide”/)
    } finally { await page.close() }
  }
})

test('the words: which page, several places, and a place that has its photo', async () => {
  const { emptyPlaces, emptyPlacesWords } = await import(`${design}empty-place.mjs`)
  const place = (id, more) => ({ id, slot: 'picture', ...more }), pageOf = (name, ...parts) => ({ id: name, name, parts })
  const said = (pages, how) => emptyPlacesWords(emptyPlaces(pages), how)
  assert.equal(said([pageOf('Page 1', { id: 'w', text: 'Hi' }), pageOf('Page 2', place('a'))]), 'The photo place on page 2 is still empty.')
  assert.equal(said([pageOf('Flyer', place('a'))], { alone: true }), 'The photo place is still empty.')
  assert.equal(said([pageOf('Page 1', place('a'), place('b'))]), '2 photo places on page 1 are still empty.')
  assert.equal(said([pageOf('Page 1', place('a')), pageOf('Back', place('b'))]), 'The photo places on page 1 and “Back” are still empty.')
  assert.equal(said([1, 2, 3, 4].map((n) => pageOf(`Page ${n}`, place(`p${n}`)))), 'The photo places on 4 pages are still empty.')
  assert.equal(said([pageOf('Page 1', place('a', { image: '/files/a.jpg' }))]), '')
})

test('Download names the same place in the same words, once for the same state, and goes there or downloads anyway', async () => {
  const { useUnfinishedLine } = await import(`${ui}design/UnfinishedLine.jsx`)
  const slate = photoOn(await finished('business-card', 'long-leash'), 'Back', 'photo'), picked = [], done = []
  const one = (id) => slate.nodes.find(({ options }) => options.id === id), engine = { getNode: one, selectNodes: (nodes) => picked.push(...nodes.map(({ options }) => options.id)) }
  const Panel = ({ pages }) => { const empty = useUnfinishedLine(engine); return React.createElement('div', null, React.createElement('button', { id: 'go', onClick: () => empty.ask(pages, () => done.push('file')) }), empty.line) }
  const host = document.getElementById('host'), root = createRoot(host), press = async (selector) => { await act(async () => { host.querySelector(selector).click() }); await settle() }
  const show = (pages) => act(async () => { root.render(React.createElement(Panel, { pages })) })
  try {
    await show(pagesOn(slate))
    await press('#go')
    assert.match(host.querySelector('[data-unfinished="download"]').textContent, /^The photo place on “Back” is still empty\. The file has a plain area there\./)
    assert.deepEqual(done, [])
    await press('[data-unfinished-anyway]')
    assert.deepEqual(done, ['file'])
    absent(host, '[data-unfinished]')
    await press('#go')
    assert.deepEqual(done, ['file', 'file'], 'they said so once: the same page is not asked about again')
    // another place on it is another state
    const more = pagesOn(slate).map((page) => ({ ...page, parts: page.parts.map((part) => (part.id === 'photo' ? { ...part, id: 'photo2' } : part)) }))
    slate.nodes.push({ options: { id: 'photo2' } })
    await show(more)
    await press('#go'); await press('[data-unfinished-go]')
    assert.deepEqual([picked, done], [['photo2'], ['file', 'file']])
    await show([pageCalled(slate, 'Front')])
    await press('#go')
    assert.deepEqual(done, ['file', 'file', 'file'], 'a page without a place: at once')
  } finally { await act(async () => root.unmount()) }
})

test('the card a sentence ends in, and the page bar, ask the same before they download, and the check beside them does not say it too', async () => {
  const { DesignFileCard, DesignCheckCard } = await import(`${ui}design/PageCards.jsx`), { default: PageFindings } = await import(`${ui}design/PageFindings.jsx`)
  const slate = photoOn(await finished('business-card', 'long-leash'), 'Back', 'photo3'), page = pageCalled(slate, 'Back'), one = (id) => slate.nodes.find(({ options }) => options.id === id)
  window.slate = { options: slate.options, nodes: { allNodes: slate.nodes }, getAllNodes: () => slate.nodes, getNode: one }
  const host = document.getElementById('host'), show = async (element) => { const root = createRoot(host); await act(async () => { root.render(element) }); await settle(8); return () => act(async () => root.unmount()) }
  const empties = () => host.textContent.match(/empty/g)?.length ?? 0
  let close = await show(React.createElement(DesignCheckCard, { intent: { args: { page: page.id } } }))
  assert.equal(empties(), 1, 'the check says it')
  await close()
  close = await show(React.createElement(PageFindings, { slate: window.slate, pageId: page.id, rest: false }))
  assert.deepEqual([empties(), /nothing wrong/i.test(host.textContent)], [0, false], 'and nobody says that all is well')
  await close()
  close = await show(React.createElement(DesignFileCard, { intent: { args: { page: page.id } } }))
  try {
    assert.equal(empties(), 0)
    await act(async () => { host.querySelector('[data-design-download]').click() }); await settle()
    assert.equal(empties(), 1)
    assert.ok(host.querySelector('[data-unfinished-anyway]'))
  } finally { await close(); delete window.slate }
  const bar = readFileSync(new URL(`${ui}design/PageBar.jsx`, import.meta.url), 'utf8')
  assert.equal(bar.match(/unfinished\.ask\(pages, /g).length, 2, 'Send and Download')
  assert.match(bar, /quiet rest=\{false\}/)
})

test('More: the four share buttons stand in one row of four, and the window over the whole bar', async () => {
  const page = await present(await finished('invitation', 'reef-knot'))
  try {
    const bar = page.find('.sb-presentation-controls')
    bar.getBoundingClientRect = () => ({ x: 200, y: 700, left: 200, top: 700, right: 800, bottom: 760, width: 600, height: 60 })
    await page.press('[data-present-more]')
    const row = page.find('[data-share-buttons]')
    assert.deepEqual([row.querySelectorAll('[data-share]').length, getComputedStyle(row).gridTemplateColumns.replace(/\s+/g, ' ')], [4, 'repeat(4, minmax(0, 1fr))'])
    assert.equal(getComputedStyle(page.find('[aria-label="More presenter options"][role], .MuiPopover-paper')).maxHeight, '676px', 'it ends over the bar, however much it holds')
  } finally { await page.close() }
})

test('no setting without effect: the boundaries are drawn in every look, and the switch for the narratives is there where they are seen', async () => {
  globalThis.__realPlayer = BasePresent
  // (jsdom has no viewBox of an svg)
  Object.defineProperty(window.SVGSVGElement.prototype, 'viewBox', { configurable: true, get() { const [x, y, width, height] = (this.getAttribute('viewBox') ?? '0 0 0 0').split(' ').map(Number); return { baseVal: { x, y, width, height } } } })
  const plain = (count) => ({ ...EMPTY, nodes: Array.from({ length: count }, (_, k) => ({ options: { id: `n${k}`, text: `Step ${k}`, xPos: k * 300, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } })) })
  const slate = plain(5), viewpoints = [slate.nodes.map(({ options }) => options.id), ['n1'], ['n3']].map((nodeIds) => ({ nodeIds, narrative: `Words on ${nodeIds.length}`, duration: 3000, x: 0, y: 0, width: 300, height: 200 }))
  const steps = viewpoints.map((step) => ({ ...step, box: { x: 0, y: 0, width: 1500, height: 400 }, lit: step.nodeIds }))
  // [the look, whether its steps' narratives stand over what is played]
  const looks = {
    'no look, as over boards': [null, true],
    'a small talk': [{ stage: true, direction: null, style: null }, true],
    'a style of its own': [{ direction: { steps: [] }, style: { id: 'calm' }, deck: { version: 4, steps } }, true],
    'a style the slate wears': [{ direction: null, style: { id: 'neon' }, deck: { version: 5, style: { id: 'neon' }, steps } }, false],
    'steps in 3D': [{ direction: null, style: null, deck: { steps: steps.map((step) => ({ ...step, lift: { move: 'rise' } })) } }, true],
  }
  try { for (const [name, [deckLook, has]] of Object.entries(looks)) {
    const page = await present(slate, { plan: Promise.resolve({ presentationId: 'p1', version: 1, name: 'Five steps', viewpoints }) })
    try {
      await settle()
      await act(async () => page.store.set(currentPresentation, (prev) => ({ ...prev, viewpoints, deckLook, showNarrative: true, currentView: 1, slateJSON: JSON.stringify(slate), slateSVG: '<svg viewBox="0 0 1500 400" width="1500" height="400"><g data-node-id="n1"/></svg>' })))
      await settle()
      if (!page.find('[aria-label="Presentation settings"]')) await page.press('[data-present-more]')
      await page.press('[aria-label="Presentation settings"]')
      const setting = (label) => [...document.querySelectorAll('input[type=checkbox]')].find((el) => label.test(el.closest('label')?.textContent ?? ''))
      const scenes = () => setting(/Scene Boundaries/), words = () => setting(/narratives in scenes/)
      const flip = async (el) => { await act(async () => { el.click() }); await settle() }, said = () => document.querySelectorAll('.sb-presentation-narrative').length, drawn = () => document.querySelectorAll('.viewpoint-border').length
      const switches = async (where) => {
        assert.ok(said() > 0, `${where}: its words are there`); await flip(words()); assert.equal(said(), 0, `${where}: and gone`)
        await flip(words()); assert.ok(said() > 0, `${where}: and there again`)
      }
      assert.deepEqual([Boolean(scenes()), Boolean(words())], [true, has], name)
      if (has) await switches(name); else assert.equal(said(), 0, `${name}: the style says them itself`)
      assert.equal(drawn(), 0); await flip(scenes()); assert.equal(drawn(), viewpoints.length, `${name}: its boundaries are drawn`)
      await switches(`${name}, over its boundaries`)
      // a style chosen while they are shown: they are its own steps' still, and the switch takes every one of them and its buttons away
      await act(async () => page.store.set(currentPresentation, (prev) => ({ ...prev, deckLook: looks['a style the slate wears'][0] }))); await settle()
      assert.equal(drawn(), viewpoints.length, `${name}: drawn for the style too`); await flip(scenes())
      assert.deepEqual([drawn(), document.querySelectorAll('.viewpoint-overlay').length, document.querySelectorAll('.viewpoint-button-group').length, Boolean(words())], [0, 0, 0, false], `${name}: none of them stays, nor a button for one`)
    } finally { await page.close() }
  } } finally { globalThis.__realPlayer = null; delete window.SVGSVGElement.prototype.viewBox }
})
