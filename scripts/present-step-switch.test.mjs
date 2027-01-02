// 2D | 3D for the step on screen (LiftButton.jsx in the presenter's bar, the marks in SceneEditor.jsx's strip and its list on
// a phone), rendered: a press is about one step, a step on a board says why it stays, the keys reach all of it, and what the
// boxes for words promise is read without an agent.
// Run: node --import ./scripts/one-engine.mjs --test scripts/present-step-switch.test.mjs
import './pay-sheet-render-hooks.mjs'
import { misnamed } from './lib/spoken-names.mjs'
import assert from 'node:assert/strict'
import { none as noElement } from './dom-assert.mjs'
import { readFileSync } from 'node:fs'
import test, { after } from 'node:test'
import { createRequire, registerHooks } from 'node:module'
import { pathToFileURL } from 'node:url'

registerHooks({ load: (url, context, next) => (url.endsWith('.css') ? { format: 'module', source: '', shortCircuit: true } : next(url, context)) })
const { JSDOM } = await import(pathToFileURL(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('jsdom')).href)
const { window: win } = new JSDOM('<!doctype html><html><body></body></html>', { url: 'http://localhost/canvas/a1', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame']) Object.defineProperty(globalThis, k, { value: win[k], configurable: true, writable: true })
let phone = false, small = false
win.matchMedia = (query) => ({ matches: phone || (small && /min-width: 600px/.test(query)), addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.ResizeObserver = win.ResizeObserver = class { observe() {} disconnect() {} }
win.Element.prototype.scrollTo = () => {}
Object.defineProperty(win.HTMLElement.prototype, 'clientWidth', { get: () => (phone ? 390 : 1440) })
Object.defineProperty(win.HTMLElement.prototype, 'clientHeight', { get: () => 844 })
globalThis.self = win
globalThis.IS_REACT_ACT_ENVIRONMENT = true
globalThis.__paySheetTest = { settings: { public: {} } }

// a test that stops halfway leaves its page open, whose frames would keep this file running
after(() => win.close())

const React = (await import('app:react')).default
const { act } = await import('app:react')
const { createRoot } = await import('app:react-dom/client')
const { AngleButton, BOARD_2D, LiftOptions, REFINE_3D, StepSwitch, WHOLE_TALK, WholeTalkOffer, liftState, simple2D } = await import('../web/app/imports/ui/components/presentations/LiftButton.jsx')
const { default: SceneEditor } = await import('../web/app/imports/ui/components/presentations/SceneEditor.jsx')
const { liftAsk } = await import('../web/app/imports/api/common/lift-ask.mjs')
const { placed, sayWhich } = await import('../web/app/imports/api/common/step-words.mjs')
const { applyLiftHere } = await import('../web/app/imports/ui/components/presentations/liftApply.mjs')
const { FIXTURES } = await import('./lift-fixtures.mjs')
const h = React.createElement
async function mount(node) {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => { root.render(node) })
  return { host, root, find: (what) => host.querySelector(what), all: (what) => [...host.querySelectorAll(what)], done: async () => { await act(async () => root.unmount()); host.remove() } }
}
const click = (el) => act(async () => { el.click() })
const key = (el, name) => act(async () => { el.dispatchEvent(new win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })) })

const steps = (...lifts) => Array.from({ length: 5 }, (_, k) => ({ nodeIds: [`n${k}`], narrative: `Words ${k}`, box: { x: k * 300, y: 0, width: 200, height: 80 }, ...(lifts[k] && { lift: lifts[k] }) }))

test('the switch in the bar says how the step on screen plays, and a press changes that step only', async () => {
  const talk = steps(null, null, { move: 'rise' })
  assert.deepEqual([-1, 0, 1, 2].map((view) => { const { step, here, count } = liftState(talk, view); return [step, here, count] }), [[0, false, 1], [0, false, 1], [1, false, 1], [2, true, 1]])
  for (const [view, on, other, want] of [[1, '2D', '3D', 'on'], [2, '3D', '2D', 'off']]) {
    const asked = []
    const { all, find, done } = await mount(h(StepSwitch, { state: liftState(talk, view), onAsk: (what) => asked.push(what) }))
    const side = (name) => all('button').find((el) => el.textContent === name)
    assert.deepEqual(all('button').map((el) => [el.textContent, el.getAttribute('aria-pressed')]), [['2D', String(on === '2D')], ['3D', String(on === '3D')]])
    assert.equal(find('[role=group]').getAttribute('aria-label'), 'How this step plays')
    await click(side(on))
    assert.deepEqual(asked, [], 'the side it is on does nothing')
    await click(side(other))
    assert.deepEqual(asked, [{ want, step: view, quiet: true }])
    await done()
  }
})

test('a step on a board: 3D says why it stays in 2D, and can be pressed to be told; on its way, 3D says so', async () => {
  const asked = []
  const one = await mount(h(StepSwitch, { state: liftState(steps(), 1), why: BOARD_2D, onAsk: (what) => asked.push(what) }))
  const [flat, solid] = one.all('button')
  assert.deepEqual([flat, solid].map((el) => [el.getAttribute('aria-disabled'), el.disabled]), [[null, false], ['true', false]])
  assert.equal(solid.getAttribute('aria-description'), 'A board plays in 2D, so its cards stay easy to read.')
  await click(solid)
  assert.equal(asked.length, 1)
  await one.done()
  const two = await mount(h(StepSwitch, { state: liftState(steps(null, {}), 1), busy: true, onAsk() {} }))
  assert.deepEqual(two.all('button').map((el) => el.getAttribute('aria-busy')), [null, 'true'])
  await two.done()
})

test('what a side does is said while the mouse rests on it, and goes with a press or the mouse', async () => {
  const over = (el, type) => act(async () => { el.dispatchEvent(new win.MouseEvent(type, { bubbles: true, relatedTarget: document.body })); await new Promise((r) => setTimeout(r, 150)) })
  const tip = () => document.querySelector('[role=tooltip]:not(.MuiTooltip-popperClose)')?.textContent ?? ''
  const gone = () => act(async () => { await new Promise((r) => setTimeout(r, 400)) })
  for (const away of ['a press', 'the mouse elsewhere, and the button never told', 'a key', 'the side is now the one it is on']) {
    const draw = (here) => h(StepSwitch, { state: { ...liftState(steps(null, null), 1), here }, onAsk() {} })
    const { host, all, root, done } = await mount(draw(false))
    const solid = all('button')[1]
    await over(solid, 'mouseover')
    assert.equal(tip(), 'Play this step in 3D (Shift+3)')
    if (away === 'a press') await act(async () => { solid.dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true })) })
    else if (away === 'a key') await act(async () => { document.body.dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })) })
    else if (away.startsWith('the mouse')) await act(async () => { host.dispatchEvent(new win.MouseEvent('pointermove', { bubbles: true })) })
    else await act(async () => { root.render(draw(true)) })
    await gone()
    assert.equal(tip(), '', away)
    await done()
  }
})

test('beside it: the camera and the light; over it, once, the offer for the whole talk; in the options the talk\'s own', async () => {
  let open = 0, took = 0, closed = 0
  const button = await mount(h(AngleButton, { open: false, onToggle: () => { open += 1 } }))
  assert.equal(button.host.textContent, 'Angle & light')
  await click(button.find('button')); assert.equal(open, 1)
  await button.done()
  const tight = await mount(h(AngleButton, { open: true, tight: true, onToggle() {} }))
  assert.deepEqual([tight.host.textContent, tight.find('button').getAttribute('aria-label')], ['', 'Angle & light'])
  await tight.done()
  small = true
  const narrow = await mount(h(AngleButton, { open: false, onToggle() {} }))
  small = false
  assert.equal(narrow.host.textContent, '', 'a small window keeps the bar in one row')
  await narrow.done()
  const offer = await mount(h(WholeTalkOffer, { onTake: () => { took += 1 }, onClose: () => { closed += 1 } }))
  assert.equal(offer.host.textContent, WHOLE_TALK)
  for (const el of offer.all('button')) await click(el)
  assert.deepEqual([took, closed], [1, 1])
  await offer.done()
  const asked = []
  const options = (talk, more) => mount(h(LiftOptions, { state: liftState(talk, 0), more, onAsk: async (what) => { asked.push(what) }, onSteps: () => { asked.push('steps') } }))
  const none = await options(steps(), true)
  await click(none.find('input[type=checkbox]'))
  assert.deepEqual([asked.splice(0), none.find('[data-present-whole-options]')], [[{ want: 'on' }], null], 'the one press for a talk with no step in 3D is the switch')
  await none.done()
  const some = await options(steps(null, {}), true)
  await click(some.find('[data-present-whole-options]')); await click(some.find('[data-present-scenes-options]'))
  assert.deepEqual(asked, [{ want: 'on', whole: true }, 'steps'])
  await some.done()
  const all = await options(steps(null, {}), false)
  noElement(all.find('[data-present-whole-options]'), 'none where there is no other step to choose')
  await all.done()
})

/** The editor on a talk whose third step shows a board. */
async function editor(talk, { more = false, current = 1, list = false } = {}) {
  const asked = [], went = []
  const frame = { current: document.createElement('div') }
  document.createElement('div').append(frame.current)
  const player = { current: { stage: () => null, goTo: (k) => went.push(k) } }
  const page = await mount(h(SceneEditor, { steps: talk, current, boardBoxes: [{ x: 900, y: 0, width: 50, height: 50 }], slate: { options: {}, nodes: [] }, engine: null, ground: '#ffffff', player, frame, more, list,
    edits: { change() {}, undo() {}, canUndo: false, words: '', failed: 0 }, planned: () => null, onAsk: (what) => { asked.push(what); return true }, onRoom() {}, onClose() {} }))
  return { ...page, asked, went, marks: () => page.all('[data-scene-mark]') }
}

test('in the strip every step\'s own mark changes it, by hand and by keys, and is called what it shows; the step itself is still where it leads', async () => {
  const { host, find, marks, asked, went, done } = await editor(steps(null, null, { move: 'rise', set: true }))
  assert.deepEqual(marks().map((el) => [el.textContent, el.title, el.getAttribute('aria-label')]), [
    ['2D', 'Change to 3D', 'The opening: 2D'], ['2D', 'Change to 3D', 'Step 1: 2D'], ['3D', 'Change to 2D', 'Step 2: 3D'], ['2D', 'A board plays in 2D, so its cards stay easy to read.', 'Step 3: 2D'], ['2D', 'Change to 3D', 'Step 4: 2D']])
  assert.deepEqual(misnamed(host), [], 'the joints between them too')
  await click(marks()[4]); await click(marks()[2])
  assert.deepEqual(asked.splice(0), [{ want: 'on', step: 4 }, { want: 'off', step: 2 }])
  assert.deepEqual(went, [], 'the talk stays where it is')
  await click(find('[data-scene-step="4"] .sb-scene-step'))
  assert.deepEqual(went, [4])
  // the Tab key comes to one step and its mark; the arrows go from mark to mark
  await act(async () => { marks()[1].focus() })
  assert.deepEqual(marks().map((el) => el.tabIndex), [-1, 0, -1, -1, -1])
  await key(document.activeElement, 'ArrowRight')
  assert.equal(document.activeElement.dataset.sceneMark, '2')
  // a board
  const board = marks()[3]
  assert.deepEqual([board.getAttribute('aria-disabled'), board.getAttribute('aria-description')], ['true', 'A board plays in 2D, so its cards stay easy to read.'])
  await click(board)
  assert.deepEqual(asked, [{ want: 'on', step: 3 }], 'asked all the same: the answer says why')
  await done()
})

test('the whole talk is offered in the panel until somebody has begun to direct it', async () => {
  for (const [talk, more, there] of [[steps(), true, true], [steps(null, {}), true, true], [steps(null, { turn: 20, set: true }), true, false], [steps(null, {}, {}), true, false], [steps(), false, false]]) {
    const { find, asked, done } = await editor(talk, { more })
    assert.equal(Boolean(find('[data-scene-whole]')), there, JSON.stringify([talk.map(({ lift }) => lift), more]))
    if (there) { await click(find('[data-scene-whole]')); assert.deepEqual(asked, [{ want: 'on', whole: true, quiet: false }]) }
    await done()
  }
})

test('on a phone it opens with the step on screen, or with the list, which has the same marks, each beside its step', async () => {
  phone = true
  try {
    // "Angle & light" opens the step on screen; "step by step" opens all of them
    const one = await editor(steps(null, { move: 'rise' }))
    assert.deepEqual([one.find('h2').textContent, one.marks().length, Boolean(one.find('[aria-label="Seen from"]'))], ['Step 1 of 4', 0, true])
    await click(one.find('[aria-label="All steps"]'))
    assert.equal(one.marks().length, 5)
    await one.done()
    const { find, marks, asked, went, done } = await editor(steps(null, { move: 'rise' }), { list: true })
    assert.deepEqual(marks().map((el) => el.textContent), ['2D', '3D', '2D', '2D', '2D'])
    await click(marks()[4])
    assert.deepEqual([asked, went], [[{ want: 'on', step: 4 }], []])
    await click(find('.sb-scene-list li button'))
    assert.deepEqual(went, [0])
    await done()
  } finally { phone = false }
})

test('nothing here says "flat" where it means 2D', async () => {
  for (const talk of [steps(), steps(null, { move: 'rise' })]) {
    for (const current of [1, 3]) {
      const { host, all, done } = await editor(talk, { current })
      const said = [...all('*').flatMap((el) => [...el.childNodes].filter((one) => one.nodeType === 3).map((one) => one.data)), ...all('[aria-label],[title],[aria-description]').flatMap((el) => ['aria-label', 'title', 'aria-description'].map((name) => el.getAttribute(name) ?? ''))].join('\n')
      assert.doesNotMatch(said, /\bflat\b/i)
      assert.match(said, /2D/)
      await done()
    }
  }
})

test('what the boxes for words promise is read at once, for the step on screen, with nothing left for the agent', () => {
  const words = [...REFINE_3D.matchAll(/“([^”]+)”/g)].map(([, one]) => one)
  assert.equal(words.length, 5)
  const said = [...words, 'step 3 flat', 'this step in 2D', 'step 3 in 3D', 'camera from the right', 'cooler light', 'light from the left', 'show step 3 in 2D', 'present this in 2D']
  const read = Object.fromEntries(said.map((one) => [one, placed(liftAsk(one, { presenting: true }), 2)]))
  assert.deepEqual(read, {
    'this step in 3D': { want: 'on', step: 2 }, 'step 3 in 2D': { want: 'off', step: 3 }, 'camera from the left': { want: 'scene', set: { turn: -32, tilt: 42 } }, 'warmer light': { want: 'scene', set: { light: { warmth: 0.5 } } },
    'pull the layers apart in step 3': { want: 'on', step: 3, move: 'layers' },
    'step 3 flat': { want: 'off', step: 3 }, 'this step in 2D': { want: 'off', step: 2 }, 'step 3 in 3D': { want: 'on', step: 3 }, 'camera from the right': { want: 'scene', set: { turn: 32, tilt: 42 } },
    'cooler light': { want: 'scene', set: { light: { warmth: -0.5 } } }, 'light from the left': { want: 'scene', set: { light: { from: 180 } } }, 'show step 3 in 2D': { want: 'off', step: 3 }, 'present this in 2D': { want: 'off' },
  })
})

test('the shortest words, too: of the step on screen, of the talk, or of its light, and never a turn of the agent', () => {
  const read = (words) => { const { more, ...ask } = liftAsk(words, { presenting: true }) ?? {}; assert.equal(more, undefined, words); return ask.want ? placed(ask, 2) : null }
  for (const words of ['3D', 'in 3D', 'this in 3D', '3D please', '3-D', 'here in 3D', '3D on', 'now in 3D']) assert.deepEqual(read(words), { want: 'on', step: 2 }, words)
  for (const words of ['2D', 'in 2D', 'this in 2D', '2D please']) assert.deepEqual(read(words), { want: 'off', step: 2 }, words)
  for (const words of ['all steps in 3D', 'put all steps in 3D', 'every step 3D', 'everything in 3D', 'the whole talk in 3D']) assert.deepEqual(read(words), { want: 'on', whole: true }, words)
  for (const words of ['all steps in 2D', 'everything in 2D']) assert.deepEqual(read(words), { want: 'off' }, words)
  const scene = (set) => ({ want: 'scene', set })
  assert.deepEqual(['night', 'dusk', 'brighter', 'darker please', 'blue light', 'orange light', 'golden light'].map(read),
    [scene({ look: 'night' }), scene({ look: 'dusk' }), scene({ look: 'day' }), scene({ look: 'night' }), scene({ light: { warmth: -0.5 } }), scene({ light: { warmth: 0.5 } }), scene({ light: { warmth: 0.8 } })])
  // what the talk says is still the agent's, and in the chat of the canvas none of these is about a talk
  for (const words of ['a 3D printer', 'make it brighter and shorter', 'one night in Paris', 'add a blue light', 'bright colors', 'all steps shorter', 'this is 2D art']) assert.equal(liftAsk(words, { presenting: true })?.want, undefined, words)
  for (const words of ['3D', 'this in 3D', 'night', 'brighter', 'blue light']) assert.equal(liftAsk(words), null, words)
})

test('"put this in 3D" is the step on the screen, as "make this flat" is, and the answer says how to have all of them', () => {
  const talk = (words) => liftAsk(words, { presenting: true })
  for (const words of ['put this in 3D', 'make this 3D', 'Please turn this into 3D.', 'can you put this in 3D?', 'make this in 3D now']) assert.deepEqual([talk(words)?.want, placed(talk(words), 2)?.step], ['on', 2], words)
  for (const words of ['present this in 3D', 'make it 3D', 'make this presentation 3D']) assert.deepEqual(talk(words), { want: 'on' }, `${words}: all of it`)
  assert.equal(talk('print this in 3D'), null)
  const { deck, slate } = FIXTURES.system(), plain = { ...deck, steps: deck.steps.map(({ lift: _lift, ...step }) => step) }, step = 1
  const done = applyLiftHere({ ask: placed(talk('put this in 3D'), step), here: null, deck: plain, slate })
  assert.deepEqual([done.refused, done.steps], [false, [step]])
  assert.ok(done.say.endsWith('For the whole presentation, say "put all steps in 3D".'), done.say)
  assert.deepEqual(talk('put all steps in 3D'), { want: 'on', whole: true }, 'and that is what it does')
  assert.doesNotMatch(applyLiftHere({ ask: placed(talk('3D'), step), here: null, deck: plain, slate }).say, /whole presentation/)
})

test('the same words in Ask Slatebox: the camera is one step\'s, the one everybody is on, or the answer asks which', () => {
  for (const [words, turn] of [['camera from the left', -32], ['camera from behind', 180], ['straight on camera', 0], ['a low camera angle', -16]]) {
    const ask = liftAsk(words)
    assert.deepEqual([ask?.want, ask?.here, ask?.set?.turn], ['scene', true, turn], words)
    assert.deepEqual([placed(ask, 2).step, placed(ask, -1)], [2, null], words)
    assert.equal(sayWhich(ask), 'Say which step by its number, as in "show step 3 from the left". Nothing was changed.')
  }
  // something to draw on the slate, or done to it: the agent's, as before
  for (const words of ['add a camera from the front', 'move the camera from the left to the right', 'take the camera away from the left side', 'lower the camera', 'a low angle', 'change the camera angle from the left', 'show me the camera from the back', 'angle from the side', 'camera from the front to the back']) assert.equal(liftAsk(words), null, words)
  // a note called Camera, a picture of one: not of the talk
  for (const words of ['move the camera to the left', 'move the camera note behind', 'draw a camera from the left', 'camera icon from the left', 'the 3D camera from the left', 'from the left']) assert.equal(liftAsk(words)?.here, undefined, words)
})

test('a talk that is not on the live canvas (a board, no notes, no look yet) has the switch too, and says why it stays in 2D', async () => {
  const asked = []
  const said = [simple2D(true, true), simple2D(false, true), simple2D(false, false)]
  assert.match(said[0], /board, in 2D/); assert.match(said[1], /no notes to show yet/); assert.match(said[2], /no look yet, so it plays in 2D/)
  assert.ok(said.every((one) => one.length < 90))
  const { all, done } = await mount(h(StepSwitch, { state: { ...liftState(steps(), -1), here: false }, why: said[0], onAsk: (what) => asked.push(what) }))
  const [flat, solid] = all('button')
  assert.deepEqual([flat, solid].map((el) => el.getAttribute('aria-pressed')), ['true', 'false'])
  assert.equal(solid.getAttribute('aria-description'), said[0])
  await click(solid)
  assert.deepEqual(asked, [{ want: 'on', step: 0, quiet: true }])
  await done()
  // on the page: both kinds of talk have the same tools of the step (one bar for the two), and whatever asks for 3D gets the sentence
  const page = readFileSync(new URL('../web/app/imports/ui/components/PresentSlate.jsx', import.meta.url), 'utf8')
  assert.equal(page.split('{liftButton || stepEditButton()}').length, 2)
  assert.match(page, /const handleLiftAsk = async[^\n]+\n\s*if \(!curPresentation\.deckLook && stageJSON\) \{ sayLift\([^\n]*plainWhy\(\)/)
  // an Undo asked for in words says when it could not be done
  assert.match(page, /const stays = edits\.undo\(\); sayLift\(stays \|\| 'The last change is taken back\.'\)/)
})
