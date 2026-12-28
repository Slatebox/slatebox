// What the canvas shows when the agent has finished drawing (web/app/imports/api/common/finished-view.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { READABLE_LETTER, finishedView } from '../web/app/imports/api/common/finished-view.mjs'
import { watchView } from '../web/app/imports/ui/common/view-moves.mjs'

const note = (id, x, y, more) => ({ id, x, y, width: 200, height: 100, fontSize: 18, text: id, ...more })
const DESKTOP = { width: 1440, height: 800 }
const PHONE = { width: 390, height: 420 }
const holds = (view, n) => n.x >= view.x && n.y >= view.y && n.x + n.width <= view.x + view.width && n.y + n.height <= view.y + view.height

test('a drawing whose words can be read whole is shown whole', () => {
  assert.equal(finishedView({ notes: [note('a', 0, 0), note('b', 600, 300)], canvas: DESKTOP }), null)
  assert.equal(finishedView({ notes: [], canvas: DESKTOP }), null)
  assert.equal(finishedView({ notes: [note('a', 0, 0, { text: '' })], canvas: DESKTOP }), null)
  assert.equal(finishedView({ notes: [note('a', 0, 0)], canvas: { width: 0, height: 0 } }), null)
})

test('a very wide drawing shows its beginning, readable, on a desktop and on a phone', () => {
  const notes = Array.from({ length: 26 }, (_, i) => note(`n${i}`, i * 1300, (i % 2) * 300))
  for (const canvas of [DESKTOP, PHONE]) {
    const view = finishedView({ notes, canvas })
    const zoom = canvas.width / view.width
    assert.ok(18 * zoom >= READABLE_LETTER, `letters ${18 * zoom}px`)
    assert.ok(Math.abs(canvas.height / view.height - zoom) < 1e-9, 'the same zoom both ways')
    assert.ok(holds(view, notes[0]), 'its first note is in view, whole')
    assert.equal(view.x, -50, 'and nothing empty before it')
  }
})

test('a wide tree begins at the note its lines start from', () => {
  const root = note('root', 6000, 0)
  const leaves = Array.from({ length: 12 }, (_, i) => note(`n${i}`, i * 1100, 400))
  const view = finishedView({ notes: [root, ...leaves], canvas: DESKTOP, children: leaves.map((n) => n.id) })
  assert.ok(holds(view, root))
  assert.ok(leaves.some((n) => holds(view, n)), 'with some of what it leads to')
})

test('a note larger than the canvas is shown whole rather than at the letters\' size', () => {
  const view = finishedView({ notes: [note('a', 0, 0, { width: 900 }), note('b', 40000, 0)], canvas: PHONE })
  assert.ok(view.width >= 900)
})

test('a person who moved the view keeps it; the page\'s own moves and a new canvas size are not theirs', () => {
  const heard = {}, waiting = []
  let view = { x: 0, y: 0, width: 100, height: 100 }, size = { width: 500, height: 500 }, clock = 0
  const target = { addEventListener: (name, run) => { heard[name] = run }, removeEventListener: (name) => { delete heard[name] } }
  const watch = watchView({ view: () => ({ ...view }), size: () => ({ ...size }), target, now: () => clock, later: (check) => waiting.push(check) })
  const does = (type, change = () => {}) => { heard[type]({ type }); change() }
  const settle = () => { while (waiting.length) waiting.shift()() }
  watch.note()
  does('pointerdown'); does('pointerup'); settle()
  assert.equal(watch.moved(), false, 'a click')
  does('wheel', () => { size = { width: 700, height: 500 }; view = { ...view, width: 140 } }); settle()
  assert.equal(watch.moved(), false, 'a panel closed')
  does('keydown', () => watch.show(() => { view = { x: 9, y: 9, width: 50, height: 50 } })); settle()
  assert.equal(watch.moved(), false, 'the page showed the drawing')
  does('pointerdown', () => { view = { ...view, x: 60 } }); does('pointerup'); settle()
  assert.equal(watch.moved(), true, 'a drag')
  clock = 10000; watch.note(); assert.equal(watch.moved(), true, 'more notes of the same drawing')
  clock = 50000; watch.note(); assert.equal(watch.moved(), false, 'a new drawing')
  does('wheel', () => { view = { ...view, width: 25, height: 25 } }); settle()
  assert.equal(watch.moved(), true, 'a zoom')
  watch.stop(); assert.deepEqual(heard, {})
})
