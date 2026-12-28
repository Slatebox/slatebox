// Words at the side of a box an agent draws keep room to its edge (server/actions/roomy-words.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { roomyPlan } from '../web/app/server/actions/roomy-words.mjs'

const box = { backgroundColor: '#ffffff', borderWidth: 2, fontSize: 24 }
const add = (style, more = {}) => ({ kind: 'add_nodes', text: 'Put it live', x: 0, y: 0, width: 400, height: 200, ...more, style: { ...box, ...style } })
const offsetOf = (op) => roomyPlan({ message: 'm', operations: [op] }).operations[0].style?.textOffset

test('words at a side move in from it, at both sides where they stand in a corner', () => {
  assert.deepEqual(offsetOf(add({ textXAlign: 'left' })), { x: 7, y: 0 })
  assert.deepEqual(offsetOf(add({ textXAlign: 'right', textYAlign: 'bottom' })), { x: -7, y: -7 })
  assert.deepEqual(offsetOf(add({ textYAlign: 'top' }, { shape: 'roundedrectangle' })), { x: 0, y: 7 })
})

test('what has no edge, is centered, has its own offset, another shape or no room stays as it was', () => {
  for (const op of [add({}), add({ textXAlign: 'middle' }), add({ textXAlign: 'left', backgroundColor: 'transparent', borderWidth: 0 }), add({ textXAlign: 'left', opacity: 0 }), add({ textXAlign: 'left' }, { shape: 'ellipse' }), add({ textXAlign: 'left' }, { width: 60 }), add({ textYAlign: 'top' }, { height: 50 }), add({ textXAlign: 'left' }, { text: ' ' }), add({ textXAlign: 'left' }, { preset: 'text' }), { kind: 'update_nodes', target: { ids: ['a'] }, changes: { textXAlign: 'left' } }]) {
    const plan = { message: 'm', operations: [op] }
    assert.equal(roomyPlan(plan), plan, JSON.stringify(op))
  }
  assert.deepEqual(offsetOf(add({ textXAlign: 'left', textOffset: { x: 0, y: 0 } })), { x: 0, y: 0 })
  assert.equal(roomyPlan(null), null)
})
