// The strip's small pictures and the colors offered behind a scene (docs/3d.md): what is decided before anything is drawn.
import test from 'node:test'
import assert from 'node:assert/strict'
import { cameraDeck } from '../web/app/imports/ui/components/presentations/presentationBake.mjs'
import { spaceColors, spaceGradients, THUMB, thumbPlan } from '../web/app/imports/ui/components/presentations/sceneThumbs.mjs'
import { cleanLift } from '../web/app/imports/api/common/presentation-lift.mjs'
import { doc, note, systemMap } from './lift-fixtures.mjs'

const step = (nodeIds) => ({ nodeIds, narrative: 'x', duration: 2000 })

test('the steps of a talk are cut from one drawing, and one that hides notes gets its own', () => {
  const slate = systemMap(), { steps } = cameraDeck(slate, [step(['web', 'api', 'db', 'queue', 'mail']), step(['api', 'db']), step(['db'])])
  const all = thumbPlan(steps)
  assert.deepEqual([...all.shared], [0, 1, 2])
  for (const { bounds } of all.views) assert.ok(bounds.x >= all.frame.x - 1e-6 && bounds.x + bounds.width <= all.frame.x + all.frame.width + 1e-6)
  assert.ok(Math.max(all.frame.width, all.frame.height) * all.scale <= 2601)
  assert.deepEqual([...thumbPlan(steps.map((one, k) => (k === 1 ? { ...one, hide: ['mail'] } : one))).shared], [0, 2])
})
test('a small step of a very large slate gets a drawing of its own, never a smear', () => {
  const far = doc([note('a', 'A', 0, 0, 200, 90), note('b', 'B', 40000, 0, 200, 90)]), { steps } = cameraDeck(far, [step(['a', 'b']), step(['a'])])
  const { views, shared, scale } = thumbPlan(steps)
  assert.ok(shared.has(0) && !shared.has(1))
  assert.ok(views[1].width * scale < THUMB.width * 0.6)
})
test('eight different colors, the slate\'s own among them, from light to dark, and all of them are kept as they are', () => {
  const colors = spaceColors(systemMap()), odd = spaceColors({ nodes: [{ options: { backgroundColor: 'javascript:1' } }, { options: { backgroundColor: '#ABCDEF' } }], options: {} })
  for (const list of [colors, odd, spaceColors(null)]) {
    assert.equal(list.length, 8)
    assert.equal(new Set(list).size, 8)
    for (const color of list) assert.deepEqual(cleanLift({ space: { color } }).space, { color })
    for (const gradient of spaceGradients(list)) assert.deepEqual(cleanLift({ space: { gradient } }).space, { gradient })
  }
  assert.ok(colors.includes('#ffffff'))
  assert.ok(odd.includes('#abcdef'))
})
