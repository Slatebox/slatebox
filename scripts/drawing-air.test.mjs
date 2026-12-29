// A new person's first drawing (seen on TEST 2026-12-29: a support team's move to another help desk): rows 20 apart, lines that left a
// wide row at its far corner and came back, words on the very edge. server/exec/drawing-air.mjs puts it right before it is shown.
import assert from 'node:assert/strict'
import test from 'node:test'
import { applyPlanToJSON } from 'slateboxjs/operations'
import { slateLineLayout } from 'slateboxjs/lines'
import { airOperations, lookOperations } from '../web/app/server/exec/drawing-air.mjs'

const add = (id, x, y, width, height, more = {}) => ({ kind: 'add_nodes', count: 1, shape: more.shape ?? 'rectangle', ids: [id], text: more.text ?? id, x, y, width, height, style: more.style ?? {} })
const join = (from, to, style) => ({ kind: 'connect_nodes', from: { ids: [from] }, to: { ids: [to] }, ...(style && { style }) })
const apply = (operations, slate = { options: {}, nodes: [] }) => applyPlanToJSON(structuredClone(slate), { message: 'm', operations }, { requireMatches: false }).slate
const at = (slate, id) => { const { options: o } = slate.nodes.find((n) => n.options.id === id); return { ...o, x: o.x ?? o.xPos, y: o.y ?? o.yPos } }
const start = (slate, from, to) => {
  const line = slateLineLayout(slate).lines.find((l) => (l.from ?? l.parentId) === from && (l.to ?? l.childId) === to)
  assert.ok(line, `${from} to ${to}`)
  return /M\s*(-?[\d.]+)[ ,](-?[\d.]+)/.exec(typeof line.d === 'string' ? line.d : JSON.stringify(line)).slice(1).map(Number)
}
const KIDS = ['setup', 'data', 'training', 'cover']
const PLAN = [
  add('work', 0, 0, 970, 40, { shape: 'roundedrectangle' }), ...KIDS.map((id, i) => add(id, i * 248, 60, 226, 88, { style: { textXAlign: 'left', textYAlign: 'top' } })),
  add('stages', 0, 168, 970, 40, { shape: 'roundedrectangle' }), ...KIDS.map((id) => join('work', id)), ...KIDS.map((id) => join(id, 'stages')),
]
const put = (operations, before = { options: {}, nodes: [] }) => {
  const drawn = apply(operations, before), air = airOperations(drawn.nodes, new Set(before.nodes.map((n) => n.options.id)))
  return { drawn, air, slate: apply([...operations, ...air], before) }
}

test('rows that a line joins stand 56 apart, in their order and at their places from side to side', () => {
  const { slate } = put(PLAN)
  for (const id of KIDS) assert.ok(at(slate, id).y - 40 >= 56, id)
  assert.ok(at(slate, 'stages').y - (at(slate, 'setup').y + at(slate, 'setup').height) >= 56)
  assert.deepEqual(KIDS.map((id) => at(slate, id).x), [0, 248, 496, 744])
  assert.equal(new Set(KIDS.map((id) => at(slate, id).y)).size, 1)
})

test('a line of a wide row leaves from its foot, not from its far corner', () => {
  const { slate } = put(PLAN)
  for (const id of KIDS) {
    const [x, y] = start(slate, 'work', id)
    assert.ok(Math.abs(x - 485) < 2 && Math.abs(y - 40) < 2, `${id} starts at ${x}, ${y}`)
    const [out, foot] = start(slate, id, 'stages')
    assert.ok(Math.abs(out - at(slate, id).x - 113) < 2 && Math.abs(foot - at(slate, id).y - at(slate, id).height) < 2, `${id} leaves at ${out}, ${foot}`)
  }
})

test('words at an edge get air and stay inside; words in the middle and an offset of their own are left alone', () => {
  const { slate } = put(PLAN)
  assert.deepEqual([at(slate, 'setup').textOffset, at(slate, 'setup').height], [{ x: 4, y: 5 }, 93])
  assert.equal(at(slate, 'work').textOffset, undefined)
  const own = put([add('a', 0, 0, 200, 80, { style: { textXAlign: 'left', textOffset: { x: 20, y: 0 } } })])
  assert.deepEqual(own.air, [])
})

test('a drawing that needs nothing is left as drawn: a mind map, a flow with room, a line whose ends are set', () => {
  assert.deepEqual(put([add('idea', 300, 200, 160, 80), add('one', 0, 0, 160, 80), add('two', 600, 0, 160, 80), join('idea', 'one'), join('idea', 'two')]).air, [])
  assert.deepEqual(put([add('a', 0, 0, 160, 80), add('b', 0, 160, 160, 80), join('a', 'b')]).air, [])
  const { air } = put([add('row', 0, 0, 900, 40), add('k', 0, 140, 200, 80), join('row', 'k'), { kind: 'update_connections', from: { ids: ['row'] }, to: { ids: ['k'] }, changes: { fromEnd: 'left', toEnd: 'left' } }])
  assert.deepEqual(air, [])
})

test('what was on the slate is never moved, and nothing new is moved onto it', () => {
  const before = apply([add('old', 0, 170, 900, 60)])
  const { slate, air } = put([add('row', 0, 0, 900, 40), add('k', 0, 60, 200, 80), join('row', 'k')], before)
  assert.equal(at(slate, 'old').y, 170)
  assert.ok(!air.some((op) => op.changes.y !== undefined), 'the note under the new ones keeps them where they are')
})

const FIRST = { fontFamily: 'Inter', fontSize: 18, borderColor: '#e8c266', borderWidth: 2, textXAlign: 'left', backgroundColor: '#fff4e0' }
const three = (name, x, style) => [0, 1, 2].map((i) => add(name + i, x, i * 120, 300, 90, { style }))
const beside = (operations, before) => {
  const ids = new Set(before.nodes.map((n) => n.options.id)), look = lookOperations(apply(operations, before).nodes, ids, operations)
  return { look, slate: apply([...operations, ...look], before) }
}
const seen = ({ fontFamily, fontSize, borderColor, borderWidth, textXAlign }) => ({ fontFamily, fontSize, borderColor, borderWidth, textXAlign })

test('three more notes beside three look like them, where the plan said nothing of it', () => {
  const before = apply(three('day', 0, FIRST)), { slate } = beside(three('more', 360, { backgroundColor: '#fff4e0' }), before)
  for (const i of [0, 1, 2]) assert.deepEqual(seen(at(slate, `more${i}`)), seen(at(slate, 'day0')))
  assert.deepEqual(before.nodes.map((n) => n.options), slate.nodes.slice(0, 3).map((n) => n.options), 'the first three stay as they are')
})

test('what the plan says of a look stands, and a fill is never changed', () => {
  const before = apply(three('day', 0, FIRST)), { slate } = beside(three('red', 360, { borderColor: '#c81e1e', backgroundColor: '#ffe4e4' }), before)
  assert.deepEqual([at(slate, 'red0').borderColor, at(slate, 'red0').backgroundColor, at(slate, 'red0').fontSize], ['#c81e1e', '#ffe4e4', 18])
})

test('other kinds keep their own look: a sticky, a note of another size, a drawing with lines, one note alone', () => {
  const before = apply(three('day', 0, FIRST))
  assert.deepEqual(beside([add('s', 360, 0, 300, 90, { shape: 'stickynote' })], before).look, [])
  assert.deepEqual(beside([add('title', 360, 0, 900, 40)], before).look, [])
  assert.deepEqual(beside([...three('flow', 360, {}), join('flow0', 'flow1')], before).look, [])
  assert.deepEqual(beside(three('more', 360, {}), apply([add('only', 0, 0, 300, 90, { style: FIRST })])).look, [])
})
