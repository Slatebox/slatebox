import './pay-sheet-render-hooks.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { same } from './dom-assert.mjs'
import 'slateboxjs/workshops/behaviour'
import { compileCourse, forClient } from '../web/app/imports/api/common/learn/course-compile.mjs'
import { LIBRARY_COURSES } from '../web/app/imports/api/common/learn/library-courses/index.mjs'
import { keyAnswerable } from '../web/app/imports/api/common/learn/key-focus.mjs'
import { KEYBOARD_WORDS } from '../web/app/imports/api/common/learn/check-keyboard.mjs'
import { ROUND2_KEY_WORDS, round2KeyMode } from '../web/app/imports/api/common/learn/round2-keyboard.mjs'

// One press of Enter in the keyboard's answer row counts, and the focus is never lost with the button it was on
// (CheckKeys.jsx, Round2Keys.jsx, useRowFocus.mjs). The real rows, in jsdom:
//   - Enter pressed right as something from the server is drawn (the class's counts, the grade)
//   - an answer graded while a chip is held
//   - the next question coming up by itself
//   - a key that does nothing says why, in sight and to a screen reader

const appRequire = createRequire(new URL('../web/app/package.json', import.meta.url))
const appImport = (name) => import(pathToFileURL(appRequire.resolve(name)).href)
const { JSDOM } = await appImport('jsdom')
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true })
for (const k of ['window', 'document', 'navigator', 'HTMLElement', 'Element', 'Node', 'SVGElement', 'DocumentFragment', 'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'KeyboardEvent']) {
  Object.defineProperty(globalThis, k, { value: k === 'window' ? dom.window : dom.window[k], configurable: true, writable: true })
}
// drawn as in a browser, not by act()
globalThis.IS_REACT_ACT_ENVIRONMENT = false
const React = (await import('app:react')).default
const { createRoot } = await import('app:react-dom/client')
const learn = (file) => import(new URL(`../web/app/imports/ui/components/learn/${file}`, import.meta.url).href)
const { default: CheckKeys } = await learn('CheckKeys.jsx')
const { default: Round2Keys } = await learn('Round2Keys.jsx')

const { script, steps } = LIBRARY_COURSES.find(({ slug }) => slug === 'ai-2010-2026')
const course = forClient(compileCourse(script, { path: steps }))
const models = course.slates.flatMap((slate) => slate.boards || []).map(({ model }) => model).filter(keyAnswerable)
const ROWS = [
  { name: 'columns', Row: CheckKeys, board: models.find((model) => round2KeyMode(model) === null), chip: '[data-check-key-chip]', place: '[data-check-key-lane]', said: '[data-check-keys-said]', words: KEYBOARD_WORDS },
  { name: 'a line', Row: Round2Keys, board: models.find((model) => round2KeyMode(model) === 'axis'), chip: '[data-round2-key-chip]', place: '[data-round2-key-slider]', said: '[data-round2-keys-said]', words: ROUND2_KEY_WORDS },
]

const rest = (ms = 40) => new Promise((resolve) => { setTimeout(resolve, ms) })
const press = (key) => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
const on = (selector) => document.activeElement.matches(selector)
const OPEN = { state: 'open', placements: [] }

// Drawn after the row: calls `then` once the row is on the page and before the effects of that drawing have run. In a
// browser a key pressed at that moment gets there first. jsdom runs the effects right after a drawing, so a key pressed from
// outside always comes too late to show it; pressed from here it comes in the browser's order every time.
function Drawn({ then }) {
  React.useLayoutEffect(() => { then?.() }, [then])
  return null
}
async function row({ Row, board, chip }, more = {}) {
  const app = createRoot(document.getElementById('root'))
  const moves = []
  let check = { board, attempt: OPEN, qid: board.quiz?.questions?.[0]?.id ?? null, busy: false, retry: false, once: false, check: { onMove: async (drawn) => { moves.push(drawn); return true } }, ...more }
  const draw = (next = {}, then = null) => { check = { ...check, ...next }; app.render(React.createElement(React.Fragment, null, React.createElement(Row, { check }), React.createElement(Drawn, { then }))) }
  draw()
  await rest()
  document.querySelector(chip).focus()
  await rest()
  return { draw, moves, end: async () => { app.unmount(); await rest() } }
}
test('the course has a board for each row', () => { for (const { name, board } of ROWS) assert.ok(board, name) })

for (const kind of ROWS) {
  test(`${kind.name}: Enter pressed as something new is drawn picks the chip up, and the focus goes along`, async () => {
    const at = await row(kind, { busy: true })
    let pressed = 0
    at.draw({ busy: false }, () => { pressed += 1; press('Enter') })
    await rest()
    assert.equal(pressed, 1)
    assert.ok(on(kind.place), `the focus is on ${document.activeElement.outerHTML.slice(0, 80)}`)
    press('ArrowRight')
    await rest()
    press('Enter')
    await rest()
    assert.equal(at.moves.length, 1, 'one press put it down')
    assert.ok(on(kind.chip), 'back on the chip')
    await at.end()
  })

  test(`${kind.name}: graded while a chip is held, Enter says so in sight and the focus is back on the chip`, async () => {
    const at = await row(kind)
    press('Enter')
    await rest()
    assert.ok(on(kind.place))
    at.draw({ attempt: { ...OPEN, state: 'submitted', correct: true } })
    await rest()
    press('Enter')
    await rest()
    assert.equal(at.moves.length, 0)
    assert.ok(on(kind.chip), `the focus is on ${document.activeElement.outerHTML.slice(0, 80)}`)
    const said = document.querySelector(kind.said)
    assert.equal(said.textContent, kind.words.submitted('Try again'))
    // (jsdom knows :focus-within only on the focused element itself: that the line is in sight while the row is open is
    // looked at in a browser, learn-course-keys-read.spec.mjs)
    assert.equal(getComputedStyle(said).fontSize, '14px', 'drawn as the reason, not for a screen reader only')
    assert.equal(document.querySelector('[data-check-keys], [data-round2-keys]').contains(said), false, 'not in the part that scrolls in a low window')
    press('ArrowRight')
    await rest()
    assert.notEqual(said.textContent, kind.words.submitted('Try again'), 'the next key says its own words')
    assert.notEqual(getComputedStyle(said).fontSize, '14px')
    assert.equal(getComputedStyle(said).position, 'absolute')
    await at.end()
  })

  test(`${kind.name}: the reason names the button that is there: Change answer in a badge check not graded yet, else Try again`, async () => {
    for (const [assessment, correct, word] of [[{ attempt: 1 }, null, 'Change answer'], [{ attempt: 1 }, true, 'Try again'], [null, true, 'Try again']]) {
      const at = await row(kind, { assessment, attempt: { ...OPEN, state: 'submitted', correct } })
      press('Enter')
      await rest()
      assert.match(document.querySelector(kind.said).textContent, new RegExp(`Choose ${word} to answer again`))
      await at.end()
    }
  })

  test(`${kind.name}: while the last answer is being checked Enter says so; a not-quite answer is answered again`, async () => {
    const at = await row(kind, { busy: true })
    press('Enter')
    await rest()
    assert.equal(document.querySelector(kind.said).textContent, kind.words.busy)
    assert.ok(on(kind.chip))
    at.draw({ busy: false, retry: true, attempt: { ...OPEN, state: 'submitted', correct: false } })
    await rest()
    assert.ok(on(kind.chip), 'the press that didn’t count is not kept: nothing is picked up by itself')
    assert.equal(document.querySelector(kind.said).textContent, '', 'and nobody is told to wait any more')
    assert.equal(at.moves.length, 0)
    press('Enter')
    await rest()
    assert.ok(on(kind.place), 'answered again by a move')
    assert.notEqual(document.querySelector(kind.said).textContent, kind.words.busy)
    await at.end()
  })
}

test('an estimate answered once says that, not Try again', async () => {
  const kind = ROWS[1]
  const at = await row(kind, { once: true, attempt: { ...OPEN, state: 'submitted', correct: false } })
  press('Enter')
  await rest()
  assert.equal(document.querySelector(kind.said).textContent, ROUND2_KEY_WORDS.once)
  assert.equal(ROUND2_KEY_WORDS.once, 'Answered: here’s the truth. An estimate is answered once.')
  await at.end()
})

test('another question by itself: the focus goes to its first chip, and is never taken from elsewhere on the page', async () => {
  const kind = ROWS[0]
  const other = structuredClone(kind.board)
  for (const card of other.cards) card.id = `next-${card.id}`
  const question = other.quiz?.questions?.[0]
  if (question?.cards) question.cards = question.cards.map((id) => `next-${id}`)
  const outside = document.body.appendChild(document.createElement('button'))
  for (const elsewhere of [false, true]) {
    const at = await row(kind)
    if (elsewhere) outside.focus()
    at.draw({ board: other, qid: 'another' })
    await rest()
    const chips = document.querySelectorAll(kind.chip)
    assert.ok(chips.length, 'the other question is drawn')
    same(document.activeElement, elsewhere ? outside : chips[0])
    await at.end()
  }
  outside.remove()
})
