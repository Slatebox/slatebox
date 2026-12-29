// The editor of scenes, rendered (SceneEditor.jsx, SceneDials.jsx): the app's own JSX, React and MUI under jsdom, on a
// stage that only writes down what it is told. What a person chose is kept however soon they leave it, one drag is one
// change, and steps can be chosen by keys alone.
// Run: node --import ./scripts/one-engine.mjs --test scripts/scene-editor-render.test.mjs
import './pay-sheet-render-hooks.mjs'
import assert from 'node:assert/strict'
import test, { after } from 'node:test'
import { same } from './dom-assert.mjs'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

registerHooks({ load: (url, context, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context)) })
const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
after(() => win.close()) // a test that fails leaves its page up, and the drawing of it would keep this file running for good
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
win.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} disconnect() {} }
win.Element.prototype.scrollTo = () => {}
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => 1280 })
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 800 })
globalThis.self = win // (the color field asks for it)
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} } }

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { default: SceneEditor, Space } = await import('../web/app/imports/ui/components/presentations/SceneEditor.jsx')
const { LengthSlider } = await import('../web/app/imports/ui/components/presentations/SceneDials.jsx')
const { default: useSceneEdits } = await import('../web/app/imports/ui/components/presentations/useSceneEdits.jsx')
const { applyLift } = await import('../web/app/imports/ui/components/presentations/liftApply.mjs')
const { stepOf } = await import('../web/app/imports/ui/components/presentations/presentationSteps.mjs')
const { liftTime } = await import('../web/app/imports/ui/components/presentations/livePresenter.mjs')
const { undosFor, unheard } = await import('../web/app/imports/ui/components/presentations/sceneUndo.mjs')
const { keepNotes, notesForSteps, stepKey, withNotes } = await import('../web/app/imports/api/common/speaker-notes.mjs')
const { default: SpeakerNotes } = await import('../web/app/imports/ui/components/presentations/SpeakerNotes.jsx')
const { cleanLift, heldDeck } = await import('../web/app/imports/api/common/presentation-lift.mjs')
const { saveScenes } = await import('../web/app/server/methods/presentationScenes.mjs')
const { table } = await import('./lib/scene-table.mjs')
const h = React.createElement
const wait = (ms) => act(async () => { await new Promise((go) => { setTimeout(go, ms) }) })
async function mount(node) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => { root.render(node) })
  return { host, find: (what) => host.querySelector(what), draw: (next) => act(async () => { root.render(next) }), done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const key = (el, name, more = {}) => act(async () => { el.dispatchEvent(new win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...more })) })
const click = (el) => act(async () => { el.click() })
const pointer = (el, name) => act(async () => { el.dispatchEvent(new win.MouseEvent(name, { bubbles: true, button: 0 })) })
const slide = (el, value) => act(async () => { Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value').set.call(el, String(value)); el.dispatchEvent(new win.Event('input', { bubbles: true })) })

const LIGHT = { from: 40, high: 55, strength: 1, warmth: 0 }
const step = (k, lift) => ({ nodeIds: [`n${k}`], narrative: `Words ${k}`, ...(lift && { lift }) })
/** The editor on five steps of which the second and third are in 3D, and what it did. */
/** What each small picture shows, as it stands on the page. */
const pictured = () => [...document.querySelectorAll('.sb-scene-thumb')].map((el) => el.style.backgroundImage.replace(/^url\("?(?:data|blob):|"?\)$/g, ''))
async function editor({ current = 1, board = null, answer = null, steps = null, engine = null, picture = async () => null, stills = null, ground = '#ffffff', own = 'day', chosen = [] } = {}) {
  const log = { drawn: [], saved: [], hand: [], closed: 0, asked: [], went: [] }
  const scene = { open: async () => ({ free: true }), hold: async () => ({ turn: -20, tilt: 40, lens: 0.5, light: LIGHT }), hand: (to) => log.hand.push(to), rest() {}, standUp: async () => true, jump: async (to) => { log.went.push(`back ${to}`) }, look: (auto) => (auto ? own : 'day'), picture, seen: () => ({ turn: -20, tilt: 40, lens: 0.5, light: LIGHT }) }
  const player = { current: { stage: () => ({ scene: () => scene, goTo: async () => {} }), goTo: (k) => log.went.push(k) } }
  const frame = { current: document.createElement('div') }
  document.createElement('div').append(frame.current)
  const start = steps ?? [step(0), step(1, { move: 'rise', glide: { ms: 400 } }), step(2, { move: 'rise' }), step(3), step(4)]
  function Page({ open = true }) {
    const [id, setId] = React.useState('p'), [row, setRow] = React.useState({ viewpoints: start, deck: { steps: start } }), [stage, setStage] = React.useState({ options: {}, nodes: engine?.nodes.allNodes ?? [] }), [at, setAt] = React.useState(current)
    log.show = (k) => act(async () => { setAt(k) })
    const edits = useSceneEdits({ id, row, saved: start, keep: (next) => setRow((was) => ({ ...was, ...next })), send: async (change) => { log.saved.push(change); return answer?.(change) }, land: (k) => { log.landed = k; setAt(k) } })
    log.steps = row.deck.steps
    log.edits = edits
    log.restage = (nodes) => setStage({ options: {}, nodes })
    log.setRow = setRow
    log.open = (other, steps) => act(async () => { setId(other); setRow({ viewpoints: steps, deck: { steps } }) })
    log.wear = (deck) => setRow({ viewpoints: deck.steps, deck }) // as the page does for a style
    if (!open) return null
    // (drawn: the pictures at each drawing of the page, before anything follows from it)
    return h(React.Profiler, { id: 'scenes', onRender: () => log.drawn.push(pictured()) }, h(SceneEditor, { steps: row.deck.steps, ...(stills && { deck: row.deck, stills }), current: at, boardBoxes: board === null ? [] : [{ x: 0, y: 0, width: 1, height: 1 }], slate: stage, engine, ground, player, frame, edits, planned: () => null, onAsk: (what) => { log.asked.push(what); return true }, onTake: (list) => { log.why = edits.steps({ take: { steps: list.map((k) => ({ step: k })) } }) }, chosen,
      onNotes: (kind, k, nodeIds) => { log.why = edits.steps({ [kind]: { step: k, nodeIds, look: { layout: 'group', box: { x: 0, y: 0, width: 10, height: 10 }, lit: nodeIds, own: [], hide: [], camera: {}, reveal: 'fade' } } }) }, onRoom() {}, onClose: () => { log.closed += 1 } }))
  }
  const page = await mount(h(Page))
  return { ...page, log, close: () => page.draw(h(Page, { open: false })), written: () => log.saved.flatMap(({ scenes }) => scenes.map(({ set }) => set)) }
}

test('Undo is saved, not only shown: of a change, of the one before it, and with a change made in between', async () => {
  const kept = { viewpoints: [step(0), step(1, { turn: 20, tilt: 40, light: { from: 90 }, set: true }), step(2, { move: 'rise' }), step(3), step(4)] }
  const table_ = table(structuredClone(kept))
  const { log, done } = await editor({ steps: kept.viewpoints, answer: async ({ scenes }) => { const { problem, back } = await saveScenes({ find: table_.find, update: table_.update.bind(table_) }, { scenes }); assert.equal(problem, null); return { saved: true, back } } })
  const server = () => table_.row.viewpoints[1].lift
  const change = async (set) => { await act(async () => { log.edits.change({ scenes: [{ step: 1, set }] }) }); await wait(20) }
  const undo = async () => { await act(async () => { log.edits.undo() }); await wait(20) }
  try {
    await change({ light: { warmth: 0.4 } })
    await change({ light: { strength: 1.4 } })
    await change({ turn: 180, tilt: 46 })
    assert.deepEqual(server(), { turn: 180, tilt: 46, light: { from: 90, strength: 1.4, warmth: 0.4 }, set: true })
    await undo()
    assert.deepEqual(server(), { turn: 20, tilt: 40, light: { from: 90, strength: 1.4, warmth: 0.4 }, set: true })
    await undo()
    await change({ lens: 0.5 })
    assert.deepEqual(server(), { turn: 20, tilt: 40, lens: 0.5, light: { from: 90, warmth: 0.4 }, set: true })
    await undo(); await undo()
    assert.deepEqual(table_.row, kept, 'all of it is as it was, on the server too')
    assert.deepEqual(log.steps[1].lift, kept.viewpoints[1].lift, 'and on the page')
    assert.equal(log.saved.length, 8, 'every change and every Undo was sent')
    assert.equal(log.edits.canUndo, false)
  } finally { await done() }
})

// three steps over the same notes, as a talk about one whole drawing has them; and the same talk in a style
const over = (narrative, layout, lift) => ({ nodeIds: ['a', 'b'], narrative, layout, ...(lift && { lift }) })
const PLAIN = [over('One', 'group'), over('Two', 'group'), over('Three', 'group')]
const styled = (row) => heldDeck(row, { steps: [over('A title', 'title'), over('All of it', 'overview'), over('One', 'hero'), over('Two', 'split'), over('Three', 'hero'), over('The end', 'finale')] }).deck
/** The editor on a talk that is kept in a table, as the server keeps it. refuse: what the server says to the next changes, in their order. */
const onTable = async (steps, refuse = []) => {
  const kept = table({ viewpoints: structuredClone(steps), deck: { steps: structuredClone(steps) } })
  const page = await editor({ steps, answer: async (change) => {
    const { problem, back } = await saveScenes({ find: kept.find, update: kept.update.bind(kept) }, change)
    const no = refuse.shift() || problem
    if (no) throw Object.assign(new Error(no), { error: no })
    return { saved: true, back }
  } })
  return {
    ...page, kept, server: () => kept.row.deck.steps,
    act: async (run) => { await act(async () => { await run(page.log.edits) }); await wait(20) },
    // the steps move on the page first, and on the server once every change is answered (PresentSlate.jsx)
    wear: async (make = styled) => { await act(async () => { page.log.wear(make({ deck: { steps: page.log.steps } })); await page.log.edits.done?.(); const { steps: next } = make(kept.row); await kept.update({}, { $set: { viewpoints: next, deck: { steps: next } } }) }); await wait(20) },
  }
}
const seen = (steps) => Object.fromEntries(steps.flatMap(({ narrative, lift }) => (lift ? [[narrative, lift.turn ?? 'other']] : [])))

test('Undo after a style is worn, and after it is taken off, is about the same step, on the page and on the server', async () => {
  const { log, server, act: go, wear, done } = await onTable(PLAIN)
  try {
    await go((edits) => edits.change({ scenes: [{ step: 1, set: { turn: 20 } }] }))
    await go((edits) => edits.change({ scenes: [{ step: 2, set: { turn: 50 } }] }))
    await wear()
    assert.equal(log.steps.length, 6)
    assert.equal(log.edits.canUndo, true)
    for (const [name, steps] of [['page', log.steps], ['server', server()]]) assert.deepEqual(seen(steps), { Two: 20, Three: 50 }, name)
    await go((edits) => edits.undo())
    for (const [name, steps] of [['page', log.steps], ['server', server()]]) assert.deepEqual(seen(steps), { Two: 20 }, name)
    await wear(({ deck }) => heldDeck({ deck }, { steps: PLAIN }).deck)
    await go((edits) => edits.undo())
    for (const [name, steps] of [['page', log.steps], ['server', server()]]) assert.deepEqual([steps.length, seen(steps)], [3, {}], name)
    assert.equal(log.edits.words, '')
    assert.equal(log.edits.canUndo, false)
  } finally { await done() }
})

test('one more scene, then a style: Undo takes that scene away and no step of the style', async () => {
  const { log, server, act: go, wear, done } = await onTable(PLAIN)
  try {
    await go((edits) => edits.change({ addScene: { step: 1 } }))
    await go((edits) => edits.change({ scenes: [{ step: 2, set: { turn: 33 } }] }))
    await wear()
    await go((edits) => edits.undo())
    await go((edits) => edits.undo())
    for (const [name, steps] of [['page', log.steps], ['server', server()]]) assert.deepEqual(steps.map(({ narrative, lift }) => [narrative, lift ?? null]), [['A title', null], ['All of it', null], ['One', null], ['Two', null], ['Three', null], ['The end', null]], name)
    assert.equal(log.edits.words, '')
  } finally { await done() }
})

const STAYS = 'Somebody has written on this step since. Delete it yourself if you don\'t need it.'
test('Undo of an added scene somebody has worked on since: it stays, a sentence says so, and Undo goes on with what was done before it', async () => {
  // elsewhere, which only the server knows, and on this page
  for (const here of [false, true]) {
    const { log, server, kept, act: go, done } = await onTable(PLAIN)
    try {
      await go((edits) => edits.change({ scenes: [{ step: 2, set: { turn: 50 } }] }))
      await go((edits) => edits.change({ addScene: { step: 1 } }))
      const work = (steps) => steps.map((one, k) => (k === 2 ? { ...one, narrative: 'Seen from below' } : one))
      await kept.update({}, { $set: { viewpoints: work(kept.row.viewpoints), deck: { steps: work(kept.row.deck.steps) } } })
      if (here) await go(() => log.wear({ steps: work(log.steps) }))
      let answer = null
      await go((edits) => { answer = edits.undo() })
      assert.equal(log.edits.words, STAYS)
      // (asked in words with the editor closed, this is all one hears of it)
      assert.equal(answer, here ? STAYS : '')
      assert.equal(server()[2].narrative, 'Seen from below')
      assert.deepEqual([log.steps.length, server().length], [4, 4])
      assert.deepEqual(log.steps[2].lift, { set: true })
      assert.deepEqual(log.steps.map(({ lift }) => lift?.turn), [undefined, undefined, undefined, 50])
      // the change made before it was of the third step, which is the fourth now
      assert.equal(log.edits.canUndo, true)
      await go((edits) => edits.undo())
      for (const steps of [log.steps, server()]) assert.deepEqual(steps.map(({ lift }) => lift ?? null), [null, null, { set: true }, null])
      assert.equal(log.edits.words, '')
    } finally { await done() }
  }
})

test('two scenes added after one step, the later one worked on elsewhere: Undo leaves it and takes the earlier one', async () => {
  const { log, server, kept, act: go, done } = await onTable(PLAIN)
  try {
    await go((edits) => edits.change({ addScene: { step: 1 } }))
    await go((edits) => edits.change({ scenes: [{ step: 2, set: { turn: 33 } }] }))
    await go((edits) => edits.change({ addScene: { step: 1 } }))
    const work = (steps) => steps.map((one, k) => (k === 2 ? { ...one, narrative: 'Seen from below' } : one))
    await kept.update({}, { $set: { viewpoints: work(kept.row.viewpoints), deck: { steps: work(kept.row.deck.steps) } } })
    await go((edits) => edits.undo())
    assert.equal(log.edits.words, STAYS)
    await go((edits) => edits.undo())
    await go((edits) => edits.undo())
    assert.equal(log.edits.words, '')
    assert.deepEqual(server().map(({ narrative }) => narrative), ['One', 'Two', 'Seen from below', 'Three'])
    assert.equal(log.steps.length, 4)
    assert.equal(log.edits.canUndo, false)
  } finally { await done() }
})

test('a change or an Undo the server will not have is not shown as if it had, and what was changed since stays', async () => {
  const { log, act: go, done } = await onTable(PLAIN, [null, 'scene_changed', 'scene_changed', null])
  try {
    await go((edits) => edits.change({ scenes: [{ step: 1, set: { turn: 20 } }] }))
    await go((edits) => edits.undo())
    assert.deepEqual(seen(log.steps), { Two: 20 }, 'the Undo that was refused')
    assert.equal(log.edits.words, 'This scene was changed somewhere else since.')
    await go((edits) => { edits.change({ scenes: [{ step: 0, set: { turn: 5 } }] }); edits.change({ scenes: [{ step: 2, set: { turn: 50 } }] }) })
    assert.deepEqual(seen(log.steps), { Two: 20, Three: 50 }, 'the one after it was taken')
    await go((edits) => edits.undo())
    assert.deepEqual(seen(log.steps), { Two: 20 })
    assert.equal(log.edits.canUndo, false, 'what was refused is nothing to take back')
  } finally { await done() }
  const add = await onTable(PLAIN, ['no_room'])
  try {
    await add.act((edits) => edits.change({ addScene: { step: 1 } }))
    assert.deepEqual(add.log.steps, PLAIN)
    assert.equal(add.log.edits.canUndo, false)
  } finally { await add.done() }
})

test('a line hidden while a change is on its way stays hidden when the next one is refused, on the step and in the strip', async () => {
  const said = 'Our price is 4,200', steps = [step(0), { ...step(1, { move: 'rise', glide: { ms: 400 } }), narrative: said }, step(2, { move: 'rise' }), step(3), step(4)]
  for (const [what, change, turns] of [
    ['a scene', { scenes: [{ step: 2, set: { turn: 88 } }] }, [undefined, 50, undefined, undefined, undefined]],
    ['a scene added', { addScene: { step: 2 } }, [undefined, 50, undefined, undefined, undefined]],
  ]) {
    const answers = [], { host, log, done } = await editor({ steps, answer: () => new Promise((go, no) => { answers.push({ go, no }) }) })
    try {
      await act(async () => { log.edits.change({ scenes: [{ step: 1, set: { turn: 50 } }] }) })
      // a board hides the note, and the page leaves the line out
      const blank = (list) => list.map((one, k) => (k === 1 ? { ...one, narrative: '' } : one))
      await act(async () => { log.setRow((was) => ({ ...was, viewpoints: blank(was.viewpoints), deck: { steps: blank(was.deck.steps) } })) })
      await act(async () => { log.edits.change(change) })
      assert.ok(!host.innerHTML.includes(said))
      await act(async () => { answers.shift().go({ saved: true }) }); await wait(20)
      await act(async () => { answers.shift().no(Object.assign(new Error('x'), { error: 'presentation_changed' })) }); await wait(20)
      assert.equal(log.steps[1].narrative, '', what)
      assert.ok(!host.innerHTML.includes(said), what)
      assert.deepEqual(log.steps.map(({ lift }) => lift?.turn), turns, `${what}: only what was refused is taken back`)
    } finally { await done() }
  }
})

test('a scene the server refuses while a style is put on goes back on the step it is now', async () => {
  const { log, act: go, wear, done } = await onTable(PLAIN, ['scene_changed'])
  try {
    await act(async () => { log.edits.change({ scenes: [{ step: 1, set: { turn: 20 } }] }); log.wear(styled({ deck: { steps: PLAIN.map((one, k) => (k === 1 ? { ...one, lift: { turn: 20, set: true } } : one)) } })) })
    await wait(20)
    assert.equal(log.steps.length, 6)
    assert.deepEqual(seen(log.steps), {})
    assert.equal(log.edits.canUndo, false)
  } finally { await done() }
})

test('another version of the presentation is opened: the undos of the one before go with it', async () => {
  const { log, done } = await editor()
  try {
    await act(async () => { log.edits.change({ scenes: [{ step: 1, set: { turn: 90 } }] }) }); await wait(20)
    assert.equal(log.edits.canUndo, true)
    await log.open('q', log.steps.map((one) => ({ ...one }))); await wait(20)
    assert.equal(log.edits.canUndo, false)
    await act(async () => { log.edits.undo() }); await wait(20)
    assert.equal(log.saved.length, 1, 'nothing of it is sent to the other')
  } finally { await done() }
})

test('undos go with their steps: one whose step is gone goes too', () => {
  const list = [{ scenes: [{ step: 0, unset: ['turn'] }, { step: 1, unset: ['turn'] }] }, { addScene: { step: 2, gone: true } }, { scenes: [{ step: 2, unset: ['tilt'] }] }]
  const next = { deck: { steps: [over('t', 'title'), PLAIN[1], PLAIN[1]] } }
  assert.deepEqual(undosFor(list, [-1, 1, 2], next).map(({ of: _of, ...one }) => one), [
    { scenes: [{ step: 1, unset: ['turn'], notes: stepKey(PLAIN[1]) }] }, { addScene: { step: 2, gone: true } }, { scenes: [{ step: 2, unset: ['tilt'], notes: stepKey(PLAIN[1]) }] },
  ])
  assert.deepEqual(undosFor(list, [-1, -1, -1], next), [])
})

test('3D off for the whole talk, from a page that has not heard of one raised elsewhere: Undo brings that one back too', async () => {
  for (const late of [false, true]) {
    let go = null
    const gate = new Promise((free) => { go = free })
    // on the server the fourth step was raised, and the third turned off, since this page opened
    const kept = { viewpoints: [step(0), step(1, { move: 'rise', glide: { ms: 400 } }), step(2, { move: 'rise', off: true }), step(3, { turn: 40, set: true }), step(4)] }
    const table_ = table(structuredClone(kept))
    const { log, done } = await editor({ answer: async ({ scenes }) => { if (late) await gate; const { problem, back } = await saveScenes({ find: table_.find, update: table_.update.bind(table_) }, { scenes }); if (problem) throw Object.assign(new Error(problem), { error: problem }); return { saved: true, back } } })
    try {
      const { scenes } = applyLift({ ask: { want: 'off' }, deck: { steps: log.steps }, slate: { options: {}, nodes: [] } })
      await act(async () => { log.edits.change({ scenes }) })
      if (late) { await act(async () => { log.edits.undo() }); go() }
      await wait(30)
      if (!late) {
        assert.deepEqual(table_.row.viewpoints.map(({ lift }) => (lift ? lift.off === true : null)), [null, true, true, true, null], 'every step is flat')
        await act(async () => { log.edits.undo() })
        await wait(30)
      }
      assert.deepEqual(table_.row.viewpoints.map(({ lift }) => lift ?? null), kept.viewpoints.map(({ lift }) => lift ?? null), `all of it is back, and what was flat before stays flat (${late ? 'Undo before the answer' : 'after it'})`)
      assert.equal(log.edits.words, '')
      assert.equal(log.edits.canUndo, false)
    } finally { await done() }
  }
  // nothing here is in 3D, one step is elsewhere: that one goes flat, and can be taken back
  const one = table({ viewpoints: [step(0), step(1, { turn: 9, set: true }), step(2)] })
  const { scenes } = applyLift({ ask: { want: 'off' }, deck: { steps: [step(0), step(1), step(2)] }, slate: { options: {}, nodes: [] } })
  const { back } = await saveScenes({ find: one.find, update: one.update.bind(one) }, { scenes })
  assert.equal(one.row.viewpoints[1].lift.off, true)
  assert.deepEqual(unheard(undefined, back).map((each) => each.step), [1])
})
test('arrow keys on a dial, then Escape at once: the angle is kept and the editor closes', async () => {
  const { find, log, written, done } = await editor()
  const dial = find('[data-scene-turn]')
  await key(dial, 'ArrowRight'); await key(dial, 'ArrowRight')
  await key(dial, 'Escape')
  assert.equal(log.closed, 1)
  assert.deepEqual(written(), [{ turn: -10, tilt: 40 }])
  await done()
})
test('arrow keys on a dial, then Undo at once: that change is the one taken back', async () => {
  const { find, log, written, done } = await editor()
  await click(find('[data-scene-stop="left"]'))
  await key(find('[data-scene-turn]'), 'ArrowRight')
  await key(find('[data-scene-turn]'), 'z', { ctrlKey: true })
  assert.equal(written()[0].turn, -32)
  assert.equal(written()[1].turn, -15)
  assert.equal(log.steps[1].lift.turn, -32)
  // and a named angle chosen right after keys is the last word
  await key(find('[data-scene-turn]'), 'ArrowRight')
  await click(find('[data-scene-stop="right"]'))
  await wait(700)
  assert.equal(log.steps[1].lift.turn, 32)
  await done()
})
test('a slider held still in the middle of a drag: one change and one Undo, once it is let go', async () => {
  const { find, log, written, done } = await editor()
  const slider = find('[data-scene-near]')
  await pointer(slider, 'pointerdown')
  await slide(slider, 0.3)
  await wait(750)
  assert.deepEqual(written(), [])
  await slide(slider, 0.6)
  assert.deepEqual(log.hand.map(({ near }) => near), [1.45, 1.9])
  await act(async () => { win.dispatchEvent(new win.MouseEvent('pointerup')) })
  assert.deepEqual(written(), [{ near: 1.9 }])
  await act(async () => { log.edits.undo() })
  assert.equal(log.edits.canUndo, false)
  await done()
})
test('Copy to steps by keys alone: the keys start on a step that can be chosen, pass the ones that cannot, and end on the button', async () => {
  const { host, find, log, done } = await editor()
  const at = () => Number(document.activeElement.closest('[data-scene-step]')?.dataset.sceneStep ?? -1)
  await act(async () => { find('[data-scene-copy]').focus() })
  await click(find('[data-scene-copy]'))
  assert.equal(at(), 2, 'the current step, 1, is no choice')
  assert.deepEqual([...host.querySelectorAll('.sb-scene-step[tabindex="0"]')].map((el) => el.disabled), [false], 'the Tab key comes to one step')
  await click(document.activeElement)
  await key(document.activeElement, 'ArrowLeft')
  assert.equal(at(), 0)
  await key(document.activeElement, 'ArrowRight'); await key(document.activeElement, 'ArrowRight')
  assert.equal(at(), 3)
  await click(document.activeElement)
  await act(async () => { find('[data-scene-copy-now]').focus() })
  await click(find('[data-scene-copy-now]'))
  assert.deepEqual(log.asked, [{ want: 'copy', step: 1, to: [2, 3] }])
  same(document.activeElement, find('[data-scene-copy]'))
  await click(find('[data-scene-copy]'))
  await key(document.activeElement, 'Escape')
  same(document.activeElement, find('[data-scene-copy]'))
  assert.equal(log.closed, 0)
  await done()
})
test('a board hides a note while the scenes are open, and lets it go again: no small picture from before is shown any longer, and both kinds are taken again from what may be seen', async (t) => {
  const { hideInFiles, hiddenNotes, hiddenSettled } = await import('../web/app/imports/ui/common/hiddenNotes.mjs')
  // (jsdom draws nothing: a picture says how many notes were hidden as it was taken)
  let taken = 0, ids = [], up = true
  const say = (kind) => `${kind}-${ids.length}-${taken += 1}`
  const canvas = win.HTMLCanvasElement.prototype, { getContext, toDataURL } = canvas, bitmap = globalThis.createImageBitmap, { createObjectURL, revokeObjectURL } = URL
  canvas.getContext = () => ({ translate() {}, rotate() {}, scale() {}, drawImage() {} })
  canvas.toDataURL = () => `data:${say('flat')}`
  globalThis.createImageBitmap = async () => ({ width: 100, height: 100, close() {} })
  URL.createObjectURL = () => `blob:${say('scene')}`; URL.revokeObjectURL = () => {}
  t.after(() => { Object.assign(canvas, { getContext, toDataURL }); globalThis.createImageBitmap = bitmap; Object.assign(URL, { createObjectURL, revokeObjectURL }) })
  const notes = [0, 1, 2, 3, 4].map((k) => ({ id: `n${k}`, options: { id: `n${k}`, text: `Words ${k}`, xPos: k * 300, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }))
  const engine = { options: {}, nodes: { allNodes: notes, one: (id) => notes.find((one) => one.id === id) }, png: () => new Blob(['x']) }
  const boxed = [step(0), step(1, { move: 'rise', glide: { ms: 400 } }), step(2, { move: 'rise' }), step(3), step(4)].map((one, k) => ({ ...one, box: { x: k * 300, y: 0, width: 200, height: 80 }, camera: { fill: 0.86, roll: 0 } }))
  const stop = hideInFiles(engine, 'main', () => ids)
  const { host, log, done } = await editor({ engine, steps: boxed, picture: async () => (up ? new Blob(['x']) : null) })
  const shown = pictured
  const kinds = () => shown().map((one) => one.replace(/-\d+$/, ''))
  try {
    await wait(1700)
    const first = shown()
    assert.deepEqual(kinds(), ['flat-0', 'scene-0', 'flat-0', 'flat-0', 'flat-0'])
    log.drawn.length = 0
    // hidden: the very next frame has none of those; the stage still draws the note, so no picture of it is taken yet
    ids = ['n1']; await act(async () => { hiddenSettled(engine) })
    assert.deepEqual([...hiddenNotes(engine)], ['n1'])
    assert.ok(log.drawn.length); assert.deepEqual(log.drawn.flat().filter((one) => first.includes(one)), [], 'none from before, at once')
    await wait(1700)
    assert.deepEqual(kinds(), ['flat-1', 'flat-1', 'flat-1', 'flat-1', 'flat-1'], 'the flat ones are drawn again, and no scene while the stage has the note')
    // the stage goes without it, and takes a moment to stand again
    up = false
    await act(async () => { log.restage(notes.map((one) => (one.id === 'n1' ? { options: { id: 'n1', xPos: 300, yPos: 0, width: 200, height: 80, text: '', opacity: 0 } } : one))) })
    await wait(1500)
    up = true
    await wait(1100)
    const second = shown()
    assert.deepEqual(kinds(), ['flat-1', 'scene-1', 'flat-1', 'flat-1', 'flat-1'])
    // answered: it is there again
    ids = []; await act(async () => { hiddenSettled(engine); log.restage(notes) })
    assert.deepEqual(shown().filter((one) => one && second.includes(one)), [])
    await wait(1700)
    assert.deepEqual(kinds(), ['flat-0', 'scene-0', 'flat-0', 'flat-0', 'flat-0'])
  } finally { stop(); await done() }
})
test('the editor calls a step what the presenter\'s bar calls it: the opening, step 1, step 2', async () => {
  const { host, find, log, done } = await editor()
  const { step, total } = stepOf(1, log.steps, { live: true })
  assert.equal(find('[data-scene-panel] h2').textContent, `Step ${step}`)
  const row = [...host.querySelectorAll('[data-scene-step]')]
  assert.deepEqual(row.map((el) => el.querySelector('.sb-scene-num b').textContent), log.steps.map((_one, view) => String(stepOf(view, log.steps, { live: true }).step)))
  assert.equal(row.at(-1).querySelector('.sb-scene-num b').textContent, String(total))
  assert.match(row[0].querySelector('.sb-scene-step').getAttribute('aria-label'), /^The opening, /)
  assert.match(row[1].querySelector('.sb-scene-step').getAttribute('aria-label'), /^Step 1, /)
  await done()
  // and the step a move starts from
  for (const [current, before] of [[1, 'the opening'], [2, 'step 1']]) {
    const { host, find, done } = await editor({ current })
    await click([...host.querySelectorAll('[role="tab"]')].find((el) => el.textContent === 'Move'))
    const said = () => [...host.querySelectorAll('.sb-scene-hint')].map((el) => el.textContent).find((words) => /this one/.test(words))
    assert.match(said(), new RegExp(`^From ${before} to this one, `))
    await click(find('[data-scene-cut]')); assert.match(said(), new RegExp(`^From ${before} straight to this one, `))
    await done()
  }
})
test('a drawing of plates has a button that pulls its layers apart, and puts them back as they were', async () => {
  const plate = (id, x, y, width, height) => ({ options: { id, text: id, xPos: x, yPos: y, width, height }, relationships: { associations: [] } })
  const drawing = ['Web', 'Data'].flatMap((name, k) => [plate(name, k * 700, 0, 600, 300), plate(`${name}1`, k * 700 + 40, 120, 200, 80), plate(`${name}2`, k * 700 + 320, 120, 200, 80)])
  const all = drawing.map(({ options }) => options.id), of = (nodeIds, lift) => ({ nodeIds, narrative: '', ...(lift && { lift }) })
  const talk = [of(all), of(all, { move: 'rise', turn: 20, set: true }), of(all.slice(0, 3), { move: 'rise' }), of(all, { move: 'layers' })]
  const { find, log, done } = await editor({ steps: talk })
  const button = () => find('[data-scene-layers]')
  try {
    await act(async () => { log.restage(drawing) }); await wait(20)
    assert.equal(button().textContent, 'Pull the layers apart')
    await click(button()); await wait(20)
    assert.deepEqual(log.steps[1].lift, { move: 'layers', turn: 20, set: true }, 'the angle somebody set stays')
    assert.equal(button().textContent, 'Put the layers together')
    await act(async () => { log.edits.undo() }); await wait(20)
    assert.deepEqual(log.steps[1].lift, talk[1].lift)
    await log.show(2); await wait(20); assert.equal(button(), null, 'one plate alone')
    await log.show(3); await wait(20); await click(button()); await wait(20)
    assert.notEqual(log.steps[3].lift.move, 'layers')
    await log.open('exact', [of(all), of(all, { move: 'rise', exact: true })]); await log.show(1); await wait(20)
    assert.equal(button(), null, 'heights that are numbers')
  } finally { await done() }
})
test('a picture moved out of the middle goes back with one press, and nothing else of its scene does', async () => {
  const { find, log, done } = await editor({ steps: [step(0), step(1, { move: 'rise', turn: 20, tilt: 40, near: 1.5, x: 0.4, y: -0.2, set: true }), step(2, { move: 'rise', turn: 20, set: true })] })
  try {
    await wait(1900)
    const center = find('[data-scene-center]')
    assert.equal(center?.textContent, 'Center')
    await click(center); await wait(20)
    assert.deepEqual(log.steps[1].lift, { move: 'rise', turn: 20, tilt: 40, near: 1.5, set: true })
    assert.equal(find('[data-scene-center]'), null, 'in the middle there is nothing to put back')
    await act(async () => { log.edits.undo() }); await wait(20)
    assert.deepEqual([log.steps[1].lift.x, log.steps[1].lift.y], [0.4, -0.2])
  } finally { await done() }
})

test('the strip says how long each step stays, and how long all of it is as it plays by itself', async () => {
  const steps = [{ ...step(0), duration: 2400 }, { ...step(1, { move: 'rise', glide: { ms: 2000 } }), duration: 3600 }, step(2), { ...step(3, { glide: { cut: true } }), duration: 60000 }]
  const { host, find, done } = await editor({ steps })
  try {
    assert.deepEqual([...host.querySelectorAll('[data-scene-seconds]')].map((el) => el.textContent), ['2.4 s', '3.6 s', '3 s', '60 s'])
    const all = 2400 + 3600 + 3000 + 60000 + liftTime(steps[1].lift) + liftTime(steps[3].lift), s = Math.round(all / 1000)
    assert.equal(find('[data-scene-total]').textContent, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}in all`)
  } finally { await done() }
})

test('where no scene can be added after a step, a press on the button is answered with why', async () => {
  for (const [current, steps, why] of [[0, [{ ...step(0, { set: true }), layout: 'title' }, step(1), step(2)], /^The opening is a title\. Add a scene after a step with notes\.$/], [1, Array.from({ length: 40 }, (_, k) => step(k, k === 1 ? { set: true } : null)), /at most 40 steps/], [1, null, null]]) {
    const { find, log, done } = await editor({ current, ...(steps && { steps }) })
    const button = find('[data-scene-add]')
    await click(button)
    const off = button.getAttribute('aria-disabled'), pressed = button.disabled
    await done()
    assert.deepEqual([off, pressed], [why ? 'true' : null, false])
    assert.deepEqual(log.asked, [{ want: 'add', step: current }], 'it is asked for, and the answer is the page\'s')
    const said = applyLift({ ask: log.asked[0], deck: { steps: log.steps }, slate: { options: {}, nodes: [] } })
    assert.equal(said.refused, Boolean(why)); if (why) assert.match(said.say, why)
  }
})
test('every change is saved: the panel says so, and asks for nothing more', async () => {
  let answer
  const { host, find, done } = await editor({ answer: () => new Promise((go) => { answer = go }) })
  assert.equal(find('[data-scene-saved]').textContent, 'Every change is saved.')
  await click(find('[data-scene-stop="left"]'))
  assert.equal(find('[data-scene-saved]').textContent, 'Saving…')
  await act(async () => { answer({ saved: true, back: [] }) }); await wait(10)
  assert.equal(find('[data-scene-saved]').textContent, 'Every change is saved.')
  assert.doesNotMatch(host.textContent, /Set this scene|Scene set/)
  await done()
})
test('a scene is somebody\'s own from the moment a hand turns it', async () => {
  const { find, log, done } = await editor()
  assert.equal(find('[data-scene-state]').textContent, 'Automatic')
  await key(find('[data-scene-turn]'), 'ArrowRight')
  assert.equal(log.saved.length, 0, 'nothing is kept yet')
  assert.equal(find('[data-scene-state]').textContent, 'Set by you')
  await wait(700)
  assert.equal(find('[data-scene-state]').textContent, 'Set by you')
  await done()
})
test('the length of a glide by keys, then another tab at once: it is kept, once', async () => {
  const kept = []
  const slider = (ms) => h(LengthSlider, { ms, usual: 1400, onKeep: (to) => kept.push(to) })
  const one = await mount(slider(undefined))
  await slide(one.find('input'), 2000); await slide(one.find('input'), 2100)
  await one.draw(null)
  assert.deepEqual(kept, [2100])
  await wait(700)
  assert.deepEqual(kept, [2100])
  await one.draw(slider(2100))
  await slide(one.find('input'), 2200)
  await wait(700)
  assert.deepEqual(kept, [2100, 2200])
  // under a hand: no quiet moment ends it
  await pointer(one.find('input'), 'pointerdown')
  await slide(one.find('input'), 3000)
  await wait(700)
  assert.deepEqual(kept, [2100, 2200])
  await act(async () => { win.dispatchEvent(new win.MouseEvent('pointerup')) })
  assert.deepEqual(kept, [2100, 2200, 3000])
  await one.done()
})
test('a color of one\'s own: kept when another tab is chosen at once, and on the scene while the hand moves', async () => {
  const kept = []
  const space = (hands) => h(Space, { lift: { move: 'rise' }, slate: { options: {}, nodes: [] }, ground: '#ffffff', hands, onSet: (set) => kept.push(set) })
  const open = async (page) => { await click([...page.host.querySelectorAll('button')].find((el) => el.textContent === 'Another color')); await wait(50); return page.find('[aria-label="Hex color"]') }
  const one = await mount(space(null))
  await slide(await open(one), '#AA0011')
  await one.done()
  assert.deepEqual(kept, [{ space: { color: '#aa0011' } }])
  // with a scene that follows
  const log = []
  const hands = { take: () => log.push('take'), move: (to) => log.push(to().space.color), nudge: (to) => log.push(`key ${to().space.color}`), letGo: () => { log.push('go') } }
  const two = await mount(space(hands))
  const hex = await open(two)
  const field = two.find('.sb-scene-picker > div')
  await pointer(field, 'pointerdown')
  await slide(hex, '#bb0011'); await slide(hex, '#cc0011')
  await act(async () => { win.dispatchEvent(new win.MouseEvent('pointerup')) })
  await slide(hex, '#dd0011') // the field tells its last place after the pointer is up
  await wait(100)
  await slide(hex, '#ee0011')
  assert.deepEqual(log, ['take', '#bb0011', '#cc0011', '#dd0011', 'go', 'key #ee0011'])
  assert.equal(kept.length, 1)
  await two.done()
})

test('speaker notes open while a scene is added, here or in another window: they stay open for writing, and the words go to the step they were written for', async () => {
  const TALK = [step(0), step(1), step(2)], added = { ...TALK[2], lift: { set: true } }
  const kept = table({ _id: 'p', viewpoints: structuredClone(TALK), speakerNotes: keepNotes(TALK, ['first', '', 'third']) })
  const change = (what) => saveScenes({ find: kept.find, update: kept.update.bind(kept) }, what)
  const calls = []
  globalThis.__paySheetTest.call = async (name, input) => {
    calls.push(name)
    if (name !== 'presentations.notes.set') return { presentations: [structuredClone(kept.row)] }
    await kept.update({}, { $set: { speakerNotes: withNotes(kept.row.viewpoints, kept.row.speakerNotes, input.notes) } })
    return {}
  }
  const said = () => notesForSteps(kept.row.viewpoints, kept.row.speakerNotes)
  const at = (viewpoints, currentView, settled = true) => h(SpeakerNotes, { shareId: 's', presentationId: 'p', viewpoints, currentView, settled, onClose() {} })
  const page = await mount(at(TALK, 2))
  await wait(20)
  const box = () => page.find('[data-speaker-notes-text]'), wait_ = () => page.find('[data-speaker-notes-wait]')?.textContent ?? null
  const write = async (text) => { await act(async () => { Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box(), text); box().dispatchEvent(new win.Event('input', { bubbles: true })) }); await act(async () => { box().focus(); box().blur() }); await wait(20) }
  try {
    assert.equal(box().value, 'third')
    // another window adds a scene after the second step: the third is the fourth there now
    await change({ addScene: { step: 1, notes: stepKey(TALK[1]) } })
    await write('third, and more')
    assert.deepEqual(said(), ['first', '', '', 'third, and more'])
    assert.deepEqual([box().value, wait_()], ['third, and more', null], 'the box stays open')
    // the same in this window: shown at once, saved a moment after
    const mine = [...TALK, added]
    await page.draw(at(mine, 2, false))
    assert.deepEqual([box().value, wait_()], ['third, and more', null])
    await page.draw(at(mine, 3, false))
    assert.equal(wait_(), 'This step is being saved. Its notes show here in a moment.')
    await change({ addScene: { step: 3, notes: stepKey(TALK[2]) } })
    await page.draw(at(mine, 3, true))
    await wait(20)
    assert.deepEqual([box()?.value, wait_()], ['', null])
    await write('and what is said on the new one')
    assert.deepEqual(said(), ['first', '', '', 'third, and more', 'and what is said on the new one'])
    // steps that change while something is half written leave it there
    await page.draw(at(mine, 0))
    await act(async () => { Object.getOwnPropertyDescriptor(win.HTMLTextAreaElement.prototype, 'value').set.call(box(), 'half'); box().dispatchEvent(new win.Event('input', { bubbles: true })) })
    await kept.update({}, { $set: { speakerNotes: withNotes(kept.row.viewpoints, kept.row.speakerNotes, [{ step: 0, text: 'from an agent' }]) } })
    await page.draw(at([...mine, { ...added, lift: { set: true, turn: 9 } }], 0))
    await wait(20)
    assert.equal(box().value, 'half')
    // another talk altogether is still being planned
    await page.draw(at([step(0), step(1)], 0))
    await wait(20)
    assert.match(wait_(), /still being planned/)
  } finally { await page.done() }
})

test('the small pictures of steps in 3D that were never on screen are their scenes, drawn on a second stage that goes again; one being turned keeps its last picture', async (t) => {
  const { hideInFiles, hiddenSettled } = await import('../web/app/imports/ui/common/hiddenNotes.mjs')
  const canvas = win.HTMLCanvasElement.prototype, { getContext, toDataURL } = canvas, bitmap = globalThis.createImageBitmap, { createObjectURL, revokeObjectURL } = URL
  canvas.getContext = () => ({ translate() {}, rotate() {}, scale() {}, drawImage() {} })
  canvas.toDataURL = () => 'data:flat'
  globalThis.createImageBitmap = async () => ({ width: 100, height: 100, close() {} })
  let taken = 0; const gone = []
  URL.createObjectURL = (blob) => `blob:${blob.name ?? 'scene'}-${taken += 1}`; URL.revokeObjectURL = (url) => gone.push(url)
  t.after(() => { Object.assign(canvas, { getContext, toDataURL }); globalThis.createImageBitmap = bitmap; Object.assign(URL, { createObjectURL, revokeObjectURL }) })
  const notes = [0, 1, 2, 3, 4].map((k) => ({ id: `n${k}`, options: { id: `n${k}`, text: `Words ${k}`, xPos: k * 300, yPos: 0, width: 200, height: 80 }, relationships: { associations: [] } }))
  const engine = { options: {}, nodes: { allNodes: notes, one: (id) => notes.find((one) => one.id === id) }, png: () => new Blob(['x']) }
  let ids = []
  const stop = hideInFiles(engine, 'main', () => ids)
  const boxed = [step(0), step(1, { move: 'rise', glide: { ms: 400 } }), step(2, { move: 'rise' }), step(3), step(4, { move: 'sweep' })].map((one, k) => ({ ...one, box: { x: k * 300, y: 0, width: 200, height: 80 }, camera: { fill: 0.86, roll: 0 } }))
  const open = [], stills = async ({ slateJSON, deck }) => { const one = { drawn: [], notes: slateJSON.nodes.map(({ options }) => options.text), lifts: deck.steps.map(({ lift }) => lift), closed: false }; open.push(one); return { picture: async (k) => { one.drawn.push(k); return Object.assign(new Blob(['x']), { name: `still${k}` }) }, close: () => { one.closed = true } } }
  const { host, log, done } = await editor({ engine, steps: boxed, stills, picture: async () => new Blob(['x']) })
  const kinds = () => pictured().map((one) => one.replace(/-\d+$/, '')), leans = () => [...host.querySelectorAll('.sb-scene-thumb')].flatMap((el, k) => (el.dataset.leans ? [k] : []))
  // (act draws once it is over: many short ones, as a page does)
  const turns = async (n) => { for (let k = 0; k < n; k += 1) await wait(200) }
  try {
    await wait(200)
    assert.deepEqual(leans(), [1, 2, 4], 'a step in 3D looks it from the start')
    await turns(11)
    assert.deepEqual(kinds(), ['flat', 'scene', 'still2', 'flat', 'still4'])
    assert.deepEqual(leans(), [])
    assert.deepEqual(open.map(({ drawn, closed }) => [drawn.filter((k) => k !== 1), closed]), [[[2, 4], true]], 'one second stage, and it is gone again')
    // turned: the picture it had stays until the new one is there, and nothing flat comes between
    log.drawn.length = 0
    await key(host.querySelector('[data-scene-turn]'), 'ArrowLeft')
    await turns(10)
    assert.ok(log.drawn.length > 1); assert.ok(log.drawn.every((all) => /^scene/.test(all[1])), JSON.stringify(log.drawn.map((all) => all[1])))
    assert.notEqual(log.drawn[0][1], pictured()[1])
    // a board hides a note: none of those is shown any longer, and none is drawn while the stage still has it
    const before = open.length, shown = pictured()
    ids = ['n4']; await act(async () => { hiddenSettled(engine) })
    assert.ok(pictured().every((one) => !shown.includes(one) || one === 'flat'))
    await turns(7)
    assert.equal(open.length, before)
    await act(async () => { log.restage(notes.map((one) => (one.id === 'n4' ? { options: { id: 'n4', xPos: 1200, yPos: 0, width: 200, height: 80, text: '', opacity: 0 } } : one))) })
    await turns(12)
    assert.ok(open.slice(before).every(({ notes: said }) => !said.includes('Words 4')))
    assert.deepEqual(kinds(), ['flat', 'scene', 'still2', 'flat', 'still4'])
  } finally { stop(); await done() }
  assert.ok(open.every(({ closed }) => closed))
})

test('Play this move goes back to the step before in one jump, as it stands, and plays from there', async () => {
  const { host, find, log, done } = await editor()
  await click(host.querySelector('.sb-scene-joint'))
  await click(find('[data-scene-play]'))
  assert.equal(find('[data-scene-play]').textContent, 'Playing…')
  await wait(500)
  assert.ok(log.went.includes('back 0'), JSON.stringify(log.went))
  assert.equal(find('[data-scene-play]').textContent, 'Play this move')
  await done()
})

test('the light Automatic is on this step is said while choosing it would change nothing', async () => {
  const page = await editor({ own: 'dusk' })
  await click([...page.host.querySelectorAll('[role="tab"]')].find((el) => el.textContent === 'Light'))
  const said = () => page.host.querySelector('[data-scene-auto-light]')?.textContent ?? null, light = (name) => click([...page.host.querySelectorAll('[aria-label="Light"] button')].find((el) => el.textContent === name))
  assert.equal(said(), 'Automatic is Dusk on this step.')
  await light('Dusk'); assert.equal(said(), 'Automatic is Dusk on this step.')
  await light('Night'); assert.equal(said(), null)
  await light('Automatic'); assert.equal(said(), 'Automatic is Dusk on this step.')
  await page.done()
})

test('Add after: the new step is the same view, so its angles come up and the slate says what is next, until it is turned', async () => {
  const two = [step(0), step(1, { move: 'rise', turn: -20, tilt: 40, set: true }), step(2, { move: 'rise', turn: -20, tilt: 40, set: true }), step(3)]
  const { host, log, draw, done } = await editor({ steps: two })
  const tab = () => host.querySelector('[role="tab"][aria-selected="true"]').textContent, said = () => host.querySelector('[data-scene-drag]')?.textContent ?? null
  await click([...host.querySelectorAll('[role="tab"]')].find((el) => el.textContent === 'Move'))
  await click(host.querySelector('[data-scene-add]'))
  assert.deepEqual([log.asked.at(-1), log.went.at(-1), tab()], [{ want: 'add', step: 1 }, 2, 'Angle'])
  await log.show(2); await wait(1900)
  assert.equal(said(), 'The same view as step 1. Drag to turn it')
  await click(host.querySelector('[data-scene-stop="right"]')); await wait(20)
  assert.equal(said(), null)
  await done()
})

test('on a dark slate only the lights one can see there are offered, and Dusk and Night bring a light with them', async () => {
  const names = (host) => [...host.querySelectorAll('[aria-label="Light"] button')].map((el) => el.textContent)
  const light = async (more) => { const page = await editor(more); await click([...page.host.querySelectorAll('[role="tab"]')].find((el) => el.textContent === 'Light')); return page }
  const pale = await light({})
  assert.deepEqual(names(pale.host), ['Automatic', 'Day', 'Dusk', 'Night', 'Paper', 'Drafting'])
  await click([...pale.host.querySelectorAll('[aria-label="Light"] button')][2])
  assert.deepEqual(pale.written(), [{ look: 'dusk' }])
  await pale.done()
  const dark = await light({ ground: '#101624' })
  assert.deepEqual(names(dark.host), ['Automatic', 'Day', 'Dusk', 'Night', 'Drafting'])
  await click([...dark.host.querySelectorAll('[aria-label="Light"] button')][2])
  const [{ look, light: own }] = dark.written()
  assert.equal(look, 'dusk'); assert.ok(own.warmth > 0.5 && own.high < 35)
  await click([...dark.host.querySelectorAll('[aria-label="Light"] button')][1])
  assert.equal(cleanLift(dark.log.steps[1].lift).light, undefined, 'and Day takes it away again')
  await dark.done()
})

test('several steps are chosen in the strip and go with one press, and one Undo brings them all back', async () => {
  const { host, log, done } = await editor(), words = () => log.steps.map(({ narrative }) => narrative), at = (k) => host.querySelector(`[data-scene-step="${k}"] .sb-scene-step`)
  await click(host.querySelector('[data-steps-choose]'))
  assert.deepEqual([0, 1, 2, 3, 4].map((k) => [at(k).getAttribute('role'), at(k).disabled]), Array.from({ length: 5 }, () => ['checkbox', false]), 'the one on screen can be chosen too')
  const go = () => host.querySelector('[data-steps-delete]')
  assert.equal(go().disabled, true)
  for (const k of [0, 2, 3]) await click(at(k))
  assert.equal(go().textContent, 'Delete 3 steps')
  await click(go())
  assert.deepEqual([words(), log.landed, log.edits.canUndo], [['Words 1', 'Words 4'], 0, true])
  assert.deepEqual(log.saved.at(-1).steps.take.steps.map(({ step: k, notes }) => [k, notes]), [0, 2, 3].map((k) => [k, stepKey(step(k))]))
  await click(host.querySelector('[data-scene-undo]')); await wait(20)
  assert.deepEqual([words(), Object.keys(log.saved.at(-1).steps), log.saved.at(-1).steps.put], [[0, 1, 2, 3, 4].map((k) => `Words ${k}`), ['put'], log.saved.at(-2).steps.take.id])
  // all of them: one stays
  await click(host.querySelector('[data-steps-choose]'))
  for (const k of [0, 1, 2, 3, 4]) await click(at(k))
  assert.equal(go().disabled, true); assert.match(host.textContent, /keeps at least one step/)
  await done()
})

test('Start with one step: the one on screen stays, a scene set before is still taken back after the steps are', async () => {
  const { host, log, done } = await editor(), words = () => log.steps.map(({ narrative }) => narrative)
  await click(host.querySelector('[data-scene-stop="right"]')); await wait(20)
  const set = JSON.stringify(log.steps[1].lift)
  await click(host.querySelector('[data-steps-choose]')); await click(host.querySelector('[data-steps-one]')); await wait(20)
  assert.deepEqual([words(), log.landed], [['Words 1'], 0])
  await click(host.querySelector('[data-scene-undo]')); await wait(20)
  assert.deepEqual([words().length, JSON.stringify(log.steps[1].lift)], [5, set])
  await click(host.querySelector('[data-scene-undo]')); await wait(20)
  assert.notEqual(JSON.stringify(log.steps[1].lift), set); assert.equal(log.edits.canUndo, false)
  await done()
})

test('Add a step: on the notes chosen on the slate, more by a press, and Its notes shows a step others; each is one Undo', async () => {
  const nodes = [0, 1, 2, 3, 4].map((k) => ({ id: `n${k}`, options: { id: `n${k}`, text: `Note ${k}`, xPos: 5000 + 300 * k, yPos: 5000, width: 200, height: 80 } }))
  const engine = { nodes: { allNodes: nodes } }, { host, log, done } = await editor({ engine, chosen: ['n3'] }), notes = (k) => log.steps[k].nodeIds
  await click(host.querySelector('[data-step-add]'))
  const pick = (id) => host.querySelector(`[data-pick="${id}"]`), on = () => [...host.querySelectorAll('[data-pick][aria-checked="true"]')].map((el) => el.dataset.pick).sort()
  assert.deepEqual([on(), pick('n4').getAttribute('aria-label')], [['n3'], 'Note 4'])
  // (no picture of the slate here, as before it is drawn: the words stand on the notes)
  assert.equal(pick('n4').textContent, 'Note 4')
  await click(pick('n4'))
  await click(host.querySelector('[data-notes-show]')); await wait(20)
  assert.deepEqual([log.steps.length, notes(2), log.landed, host.querySelector('[data-note-picker]')], [6, ['n3', 'n4'], 2, null])
  await click(host.querySelector('[data-step-notes]'))
  assert.deepEqual(on(), ['n3', 'n4'], 'what the step shows now')
  await click(pick('n3')); await click(pick('n0')); await click(host.querySelector('[data-notes-show]')); await wait(20)
  assert.deepEqual([log.steps.length, [...notes(2)].sort()], [6, ['n0', 'n4']])
  await click(host.querySelector('[data-scene-undo]')); await wait(20)
  assert.deepEqual(notes(2), ['n3', 'n4'])
  await click(host.querySelector('[data-scene-undo]')); await wait(20)
  assert.deepEqual([log.steps.length, notes(2), log.edits.canUndo], [5, ['n2'], false])
  // Escape leaves the choosing first, then the editor
  await click(host.querySelector('[data-step-add]')); await key(document.body, 'Escape')
  assert.deepEqual([host.querySelector('[data-note-picker]'), log.closed], [null, 0])
  await done()
})

test('steps the server will not take off are there again, and it is said why', async () => {
  const { host, log, done } = await editor({ answer: (change) => { if (change.steps) throw Object.assign(new Error('no'), { error: 'presentation_changed' }) } })
  await click(host.querySelector('[data-steps-choose]')); await click(host.querySelector('[data-steps-one]')); await wait(30)
  assert.deepEqual([log.steps.length, log.edits.canUndo], [5, false]); assert.match(log.edits.words, /changed somewhere else/)
  await done()
})

test('a list of steps that is on the page before its deck is: the next change goes to the step that is shown, and a deleted one stays deleted', async () => {
  const start = [step(0), step(1), step(2), step(0)], { log, done } = await editor({ steps: start })
  try {
    const left = start.slice(1)
    // (as a page puts away a step it deleted: the list at once, the deck with the server's answer)
    await act(async () => { log.setRow((was) => ({ ...was, viewpoints: left })) })
    await act(async () => { log.setRow((was) => ({ ...was, deck: { steps: left } })) })
    await act(async () => { log.edits.change({ scenes: [{ step: 2, set: { move: 'cut' } }] }) })
    await wait(20)
    assert.deepEqual(log.steps.map(({ narrative }) => narrative), ['Words 1', 'Words 2', 'Words 0'])
    assert.deepEqual(log.steps.map(({ lift }) => lift?.move), [undefined, undefined, 'cut'])
    assert.deepEqual(log.saved.at(-1).scenes.map(({ step: at, notes }) => [at, notes]), [[2, stepKey(start[3])]])
  } finally { await done() }
})
