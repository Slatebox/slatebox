import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import 'slateboxjs/workshops/behaviour'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { compiledCourse } from '../web/app/server/learn/course-pack.mjs'
import { componentsOf, gradeComponent, packCompiled, readComponentAnswer, releaseFor } from '../web/app/server/learn/component-answers.mjs'
import { applyResponse, isEstimate, isRound2 } from '../web/app/imports/api/common/learn/component-taking.mjs'
import { keyAnswerable } from '../web/app/imports/api/common/learn/key-focus.mjs'
import { round2KeyMode } from '../web/app/imports/api/common/learn/round2-keyboard.mjs'
import { rightAnswer } from './fixtures/course-right-answers.mjs'

// The strip under the course bar as a learner answers: the player's own hook (useComponentTaking.js) and strip
// (CheckBar.jsx), in jsdom, over boards of our own courses, graded and released by the server's own code.
//   - why the answer is right is said under the result, after it: a right answer's at once, a wrong one's with the last
//     hint, a badge check's only once the server gives it out
//   - an answer not quite right is reopened by the next move: no Try again, its truth off the board, the board framed whole
//   - Try again takes the truth of the last answer off the board
//   - a line's board is answered by keys on a slider, a board of columns by its chips
//   - an estimate with its truth on the board is answered once

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const { JSDOM } = await import(pathToFileURL(appRequire.resolve('jsdom')).href)
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'KeyboardEvent']) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
}
dom.window.matchMedia = (query) => ({ matches: false, media: query, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} })
globalThis.matchMedia = dom.window.matchMedia
globalThis.__paySheetTest ||= { settings: { public: {} }, userId: () => null, user: () => null, subscribe: () => ({ ready: () => true }), watch: () => () => {}, call: async () => { throw new Error('nothing is called here') } }
globalThis.IS_REACT_ACT_ENVIRONMENT = false
const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const learn = (file) => import(new URL(`../web/app/imports/ui/components/learn/${file}`, import.meta.url).href)
const { default: useComponentTaking } = await learn('useComponentTaking.js')
const { default: CheckBar } = await learn('CheckBar.jsx')

const all = LIBRARY_COURSES.flatMap((entry) => { const { content, secrets } = packCompiled(compiledCourse(entry)); return [...componentsOf(content, secrets).values()] }).filter((c) => c.keys && rightAnswer(c.model, c.keys))
const practice = all.filter((c) => !c.pathStepId && !c.checkStepId)
const rest = (ms = 60) => new Promise((resolve) => { setTimeout(resolve, ms) })
const q = (selector) => document.querySelector(selector)

/** The strip over board `c`; `hush` keeps back what the server would not give out yet. foot: as a course's player draws it, whose own button answers. */
async function strip(c, { badge = false, hush = () => false, foot = false } = {}) {
  const app = createRoot(document.getElementById('root')), released = [], sent = []
  let now = null
  const respond = async ({ answer }) => {
    const clean = readComponentAnswer(c, answer), graded = gradeComponent(c, clean)
    sent.push(answer)
    if (hush()) return { componentId: c.id, correct: null, score: undefined, perQuestion: [] }
    const release = releaseFor(c, { answered: true, perQuestion: graded.perQuestion, truth: graded.truth })
    return { componentId: c.id, correct: graded.score >= graded.max, ...graded, ...(release && { release }) }
  }
  function Strip() {
    now = useComponentTaking({
      source: { kind: 'course', itemId: 'item', componentId: c.id, stopId: c.stepId, board: c.model, saved: null, practice: !badge, assessment: badge ? { attempt: 1 } : null, respond },
      onRelease: (release, changes) => released.push([release, changes]),
    })
    return React.createElement(CheckBar, { check: now, docked: true, foot })
  }
  app.render(React.createElement(Strip))
  await rest()
  /** The learner's whole answer dropped on the board and, where it asks for it, submitted. */
  const answer = async (given) => {
    let drawn = now.check.view(c.model)
    if (isRound2(c.model)) drawn = applyResponse(c.model, given.t ? given : { t: 'placements', placements: given.placements })
    else drawn = { ...drawn, cards: drawn.cards.map((card) => ({ ...card, laneId: given.placements.find((p) => p.cardId === card.id)?.laneId ?? card.laneId })) }
    const moved = await now.check.onMove(drawn, { cardId: c.model.cards.find((card) => card.laneId !== undefined)?.id })
    await rest()
    if (now.attempt?.state === 'open') { await now.submit(); await rest() }
    return moved
  }
  return { answer, released, sent, taking: () => now, end: async () => { app.unmount(); await rest() } }
}
/** A wrong answer of the same shape. */
function wrongAnswer(c) {
  const right = rightAnswer(c.model, c.keys)
  if (right.t === 'values') return { t: 'values', at: Object.fromEntries(Object.keys(right.at).map((id) => [id, right.at[id] > (c.model.axis.min + c.model.axis.max) / 2 ? c.model.axis.min : c.model.axis.max])) }
  if (right.t === 'ranges') return { t: 'ranges', at: { guess: [c.model.axis.min, c.model.axis.min + (c.model.axis.max - c.model.axis.min) / 100] } }
  if (right.t === 'order') return { t: 'order', order: [...right.order].reverse() }
  if (right.t === 'parents') { const ids = Object.keys(right.parent); return { t: 'parents', parent: { ...right.parent, [ids[0]]: right.parent[ids.at(-1)], [ids.at(-1)]: right.parent[ids[0]] } } }
  const lanes = right.placements.map((p) => p.laneId)
  if (right.placements.length > 1) return { placements: right.placements.map((p, i) => ({ ...p, laneId: lanes[(i + 1) % lanes.length] })) }
  const ask = c.model.quiz.questions[0]
  return { placements: [{ ...right.placements[0], laneId: ask.lanes.find((id) => id !== lanes[0] && id !== c.model.quiz.tray) }] }
}
const reasonShown = () => q('[data-check-reason]')?.textContent ?? null

// (nearly all of our own courses' reasons belong to badge checks, a course somebody made may give any question one: here
// two boards of every kind of practice question have one)
const asks = practice.filter((c) => !isEstimate(c.model) && c.model.behaviour.rules.find((r) => r.kind === 'answer').questions.length === 1)
const told = [...new Set(asks.map((c) => c.component))].flatMap((kind) => asks.filter((c) => c.component === kind).slice(0, 2))
  .map((c) => ({ ...c, release: { ...c.release, explain: { [c.model.behaviour.rules.find((r) => r.kind === 'answer').questions[0].qid]: `Because of what ${c.id} taught.` } } }))
for (const foot of [true, false]) test(`why it is right${foot ? ', in a course' : ''}: at once after a right answer, with the last hint after wrong ones (${told.length} boards)`, async () => {
  assert.ok(new Set(told.map((c) => c.component)).size > 3, 'columns, a timeline, a tree and a flow at least')
  for (const c of told) {
    const words = Object.values(c.release.explain)[0].trim(), at = await strip(c, { foot })
    assert.equal(reasonShown(), null, `${c.id}: before an answer`)
    const region = q('[data-check-wrong-said] + [role="status"][aria-live="polite"]')
    assert.ok(region, 'there before it has anything to say')
    for (const n of [1, 2, 3]) {
      await at.answer(wrongAnswer(c))
      assert.equal(at.taking().attempt.correct, false, `${c.id}: wrong, try ${n}`)
      assert.equal(q('[data-check-again]'), null, `${c.id}: a move answers it again, no Try again`)
      assert.equal(reasonShown(), n < 3 ? null : words, `${c.id}: wrong try ${n}`)
    }
    await at.answer(rightAnswer(c.model, c.keys))
    assert.equal(at.taking().attempt.correct, true, `${c.id}: right`)
    assert.equal(reasonShown(), words, `${c.id}: right`)
    // said by the region that stood there before the words did, after the result
    assert.ok(region.isConnected && region.contains(q('[data-check-reason]')))
    assert.ok(q('[data-check-status]').compareDocumentPosition(region) & Node.DOCUMENT_POSITION_FOLLOWING)
    await at.end()
    const once = await strip(c, { foot })
    await once.answer(rightAnswer(c.model, c.keys))
    assert.equal(reasonShown(), words, `${c.id}: right the first time`)
    await once.end()
  }
})

for (const foot of [true, false]) test(`a badge check says nothing until the server gives its reasons out${foot ? ', in a course' : ''}`, async () => {
  const c = all.find((one) => one.checkStepId && one.release?.explain && !isRound2(one.model))
  let quiet = true
  const at = await strip(c, { badge: true, hush: () => quiet, foot })
  for (let n = 0; n < 4; n++) {
    await at.answer(wrongAnswer(c))
    assert.equal(reasonShown(), null, 'not passed yet')
    await at.taking().again()
    await rest()
  }
  quiet = false
  await at.answer(rightAnswer(c.model, c.keys))
  assert.equal(reasonShown(), Object.values(c.release.explain)[0].trim())
  await at.end()
})

test('an answer not quite right is reopened by the next move: its truth comes off, a board framed on its explanation is framed whole', async () => {
  const drawnTruth = practice.find((c) => isRound2(c.model) && !isEstimate(c.model) && c.revealTruth), revealed = practice.find((c) => c.release?.reveal && !isRound2(c.model))
  assert.ok(drawnTruth && revealed)
  for (const c of [drawnTruth, revealed]) {
    const at = await strip(c)
    await at.answer(wrongAnswer(c))
    assert.equal(at.taking().retry, true)
    if (c === drawnTruth) assert.ok(at.taking().release.truth, 'the grade is read with what it released')
    const before = at.released.length
    await at.answer(rightAnswer(c.model, c.keys))
    assert.deepEqual(at.released[before], [null, []], `${c.id}: the player is told the board is answered afresh`)
    assert.equal(at.taking().attempt.correct, true)
    assert.equal(at.sent.length, 2)
    await at.end()
  }
})

test('an estimate with its truth on the board is answered once, and says so in sight and aloud', async () => {
  const c = practice.find((one) => isEstimate(one.model) && one.revealTruth)
  const at = await strip(c)
  await at.answer(wrongAnswer(c))
  assert.equal(at.taking().once, true)
  assert.equal(q('[data-check-again]'), null)
  assert.match(q('[data-check-wrong-said]').textContent, /^Answered: here’s the truth\.$/)
  assert.equal(await at.answer(rightAnswer(c.model, c.keys)), false, 'a second guess is refused')
  assert.equal(at.sent.length, 1)
  await at.end()
})

test('Try again takes the truth off the board, and the reason from the strip, before the new answer', async () => {
  const c = all.find((one) => isRound2(one.model) && one.revealTruth && one.release?.explain && !isEstimate(one.model))
  const at = await strip(c, { badge: true })
  await at.answer(wrongAnswer(c))
  assert.ok(at.taking().release.truth)
  assert.ok(reasonShown(), 'given out with the grade')
  const before = at.released.length
  await at.taking().again()
  await rest()
  assert.deepEqual(at.released[before], [null, []])
  assert.equal(at.taking().release ?? null, null)
  assert.equal(at.taking().attempt.state, 'open')
  assert.equal(reasonShown(), null)
  await at.end()
})

test('answered by keys: a marker is moved on a slider that says where it is, a card by its chip and its column', async () => {
  const line = practice.find((c) => round2KeyMode(c.model) === 'axis' && keyAnswerable(c.model)), columns = practice.find((c) => round2KeyMode(c.model) === null && keyAnswerable(c.model))
  const press = async (key) => { document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })); await rest() }
  for (const [c, chip, place, other] of [[line, '[data-round2-key-chip]', '[data-round2-key-slider]', '[data-check-key-chip]'], [columns, '[data-check-key-chip]', '[data-check-key-lane]', '[data-round2-key-chip]']]) {
    const at = await strip(c)
    assert.ok(q(chip), `${c.id}: its own row`)
    assert.equal(q(other), null)
    q(chip).focus()
    await rest()
    await press('Enter')
    assert.ok(document.activeElement.matches(place), `${c.id}: picked up`)
    if (c === line) {
      const slider = document.activeElement
      assert.equal(slider.getAttribute('role'), 'slider')
      const was = slider.getAttribute('aria-valuetext')
      assert.ok(was)
      await press('ArrowRight')
      assert.notEqual(q(place).getAttribute('aria-valuetext'), was)
    } else await press('ArrowRight')
    const before = JSON.stringify(at.taking().attempt)
    await press('Enter')
    assert.notEqual(JSON.stringify(at.taking().attempt), before, `${c.id}: put down, as a drag is`)
    await at.end()
  }
})

test('the course player\'s strip: with the board\'s own explanation on the slate no nudge, but the way to the lesson stays', async () => {
  const model = practice.find((c) => round2KeyMode(c.model) === null && !isRound2(c.model)).model
  const board = { taking: true, board: model, count: 1, index: 0, left: [], attempt: { state: 'submitted', correct: false }, tip: { level: 1, text: 'Think of the first stop.' }, review: () => {}, turn() {}, again() {} }
  for (const explained of [false, true]) {
    const app = createRoot(document.getElementById('root'))
    app.render(React.createElement(CheckBar, { check: { ...board, explained }, docked: true, foot: true }))
    await rest()
    assert.equal(Boolean(q('[data-check-hint]')), !explained, explained ? 'the explanation says more than the nudge' : 'a nudge where there is none')
    assert.equal(document.querySelectorAll('[data-check-review]').length, 1, 'one way to the lesson')
    app.unmount()
    await rest()
  }
})
