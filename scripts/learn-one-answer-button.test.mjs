// The one button at the lower right of a course (owner, 2026-12-25), the presenter's side (livePresenter setWay): quiet
// words while the answer is missing, Submit, then Next in the same spot. Only a press on it sends an answer: never an
// arrow key, a second press right after the first, or a key held down. And a station follows its board's height (fit).
// The answers' own rules are in learn-one-answer.test.mjs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'
import { Camera } from 'slateboxjs'
import 'slateboxjs/workshops/behaviour'
import { mountLiveDeck } from '../web/app/imports/ui/components/presentations/livePresenter.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { fitStations } from '../web/app/imports/api/common/learn/answer-view.mjs'
import { courseAsGiven } from './lib/as-given.mjs'

const AI = LIBRARY_COURSES.find((entry) => entry.slug === 'ai-2010-2026')
const { camera: _journeys, ...CLASSIC } = AI.script
const COURSE = courseAsGiven({ ...AI, script: CLASSIC })
const SLATE = COURSE.slates[0]
// (the server names no plate: the page finds each station's own, as here, before it mounts the course)
fitStations(SLATE.json, SLATE.boards, [])
const tour = () => ({ ...COURSE.tour, steps: COURSE.tour.steps.filter((s) => s.slate === SLATE.key).map((s) => ({ ...s })) })
const gate = tour().steps.findIndex((s) => s.gate && !s.gate.soft)
const id = tour().steps[gate].gate.component
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function stage(learn = {}) {
  const { window: win } = new JSDOM('<!doctype html><html><head></head><body><div id="host"></div></body></html>')
  const doc = win.document, host = doc.getElementById('host')
  Object.defineProperty(host, 'clientWidth', { value: 1440 })
  Object.defineProperty(host, 'clientHeight', { value: 900 })
  let vb = { x: 0, y: 0, width: 1000, height: 1000 }
  const nodes = new Map()
  const slate = {
    canvas: { viewbox(...args) { if (!args.length || args[0] == null) return { ...vb }; const [x, y, width, height] = args; vb = { x, y, width, height }; return this } },
    nodes: { allNodes: [], one: (key) => nodes.get(String(key)) ?? null },
    loadJSON: async () => {}, disablePanZoom() {}, enablePanZoom() {}, effect: () => true, destroy() {},
  }
  slate.camera = new Camera(slate)
  const attach = (_slate, model, opts) => ({ model, opts, setReadOnly() {}, whenDrawn: async () => {}, pulse: () => true, destroy() {} })
  const deck = tour()
  const player = await mountLiveDeck({
    host, Slatebox: { slate: function Facade() { this.init = async () => ({ v2: slate }) } }, reduced: true, name: SLATE.title, deck, mode: 'learn',
    slateJSON: { options: { containerStyle: { backgroundColor: '#10231c' } }, nodes: [] },
    learn: { boards: SLATE.boards, attach, onAnswer: async () => true, ...learn },
  })
  await player.goTo(gate, { instant: true })
  const next = host.querySelector('[data-learn-next]')
  const press = (init = {}) => next.dispatchEvent(new win.MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, ...init }))
  const key = (name, target = doc.body, init = {}) => { const event = new win.KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }); target.dispatchEvent(event); return event }
  return { win, doc, host, player, next, press, key, deck, nodes, words: () => [next.textContent, next.getAttribute('aria-disabled'), next.getAttribute('data-learn-way')] }
}

const HELD = { id, state: 'held', words: 'Choose an answer', name: 'Next, not ready: choose an answer', why: 'Choose an answer.', press: null }
const submit = (press) => ({ id, state: 'submit', words: 'Submit', name: 'Submit your answer', why: '', press })

test('one spot: quiet words, then Submit, then Next, each with its own name for a screen reader', async () => {
  const s = await stage()
  s.player.setWay(HELD)
  assert.deepEqual(s.words(), ['Choose an answer', 'true', 'held'])
  assert.equal(s.next.getAttribute('aria-label'), HELD.name)
  s.player.setWay(submit(() => {}))
  assert.deepEqual(s.words(), ['Submit', 'false', 'submit'])
  assert.equal(s.next.getAttribute('aria-label'), 'Submit your answer')
  s.player.setWay({ id, state: 'busy', words: 'Submitting…', name: 'Submitting…', press: null })
  assert.equal(s.next.getAttribute('aria-busy'), 'true')
  s.player.setGate(id, { submitted: true, passed: true })
  s.player.setWay({ id, state: 'next', words: 'Next', name: 'Next', press: null })
  assert.deepEqual(s.words(), ['Next', 'false', 'next'])
  assert.equal(s.next.hasAttribute('aria-busy'), false)
  s.player.destroy()
})

test('a press on the quiet button says what is missing and goes nowhere', async () => {
  const s = await stage()
  s.player.setWay(HELD)
  s.press()
  assert.equal(s.player.index(), gate)
  assert.match(s.host.textContent, /Choose an answer\./)
  s.player.destroy()
})

test('only a press on the button sends the answer: no arrow key, no second press of a double one, no key held down', async () => {
  const s = await stage()
  let sent = 0
  s.player.setWay(submit(() => { sent += 1 }))
  for (const key of ['ArrowRight', 'PageDown', ' ']) s.key(key)
  s.player.next()
  assert.equal(sent, 0)
  assert.equal(s.player.index(), gate, 'and none of them walks past the question')
  s.press()
  assert.equal(sent, 1)
  s.press({ detail: 2 })
  s.press()
  assert.equal(sent, 1, 'a double press sends once')
  // the answer is in and Next is there: the end of the same double press does not skip the result
  s.player.setGate(id, { submitted: true, passed: true })
  s.player.setWay({ id, state: 'next', words: 'Next', name: 'Next', press: null })
  s.press()
  assert.equal(s.player.index(), gate)
  await wait(420)
  s.press()
  await wait(60)
  assert.equal(s.player.index(), gate + 1)
  assert.equal(s.key('Enter', s.next, { repeat: true }).defaultPrevented, true)
  s.player.destroy()
})

test('at another stop the button is the presenter\'s own, and a question only flown to says what it will ask', async () => {
  const s = await stage({ heldFor: () => ({ state: 'held', words: 'Choose an answer', name: 'x' }) })
  assert.equal(s.next.textContent, 'Choose an answer', 'before the host has its question')
  s.player.setWay(submit(() => {}))
  await s.player.goTo(Math.max(0, gate - 1), { instant: true })
  assert.equal(s.next.textContent, 'Next')
  s.player.destroy()
})

test('a station follows its board: shorter, taller again, its explanation with it, always from its first size', async () => {
  const s = await stage()
  const spec = SLATE.boards.find((b) => b.id === id)
  const step = s.deck.steps[gate]
  const node = (options) => ({ options, setSize(w, h) { options.width = w; options.height = h }, position(x, y) { options.x = x; options.y = y } })
  const foot = step.box.y + step.box.height
  const plate = node({ x: step.box.x, y: step.box.y, width: step.box.width, height: step.box.height })
  s.nodes.set(String(spec.plate), plate)
  // what stands under a station (the last card's next course) goes with its foot, and the stop ends with it
  const under = node({ x: step.box.x, y: foot + 18, width: 400, height: 70 })
  s.nodes.set('last__next', under)
  spec.under = 'last__next'
  step.box = { ...step.box, height: step.box.height + 88 }
  const note = spec.reveal?.note ? node({ x: step.box.x, y: foot - 200, width: 400, height: 120 }) : null
  if (note) s.nodes.set(String(spec.reveal.note), note)
  const was = step.box.height, now = () => s.deck.steps[gate]
  assert.equal(s.player.fit(id, 90), true)
  assert.equal(plate.options.height, was - 88 - 90)
  assert.equal(under.options.y, foot + 18 - 90)
  assert.equal(now().box.height, was - 90)
  if (note) assert.equal(note.options.y, foot - 290)
  assert.equal(s.player.fit(id, 90), false, 'the same again changes nothing')
  s.player.fit(id, 30)
  assert.equal(now().box.height, was - 30)
  s.player.fit(id, 0)
  assert.equal(plate.options.height, was - 88)
  assert.equal(under.options.y, foot + 18)
  assert.equal(now().box.height, was)
  delete spec.under
  s.player.destroy()
})
