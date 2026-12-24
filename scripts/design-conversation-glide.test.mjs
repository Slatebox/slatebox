// Ask Slatebox's conversation moves to its new place instead of jumping there (2026-12-24, ui/common/glide.mjs): for the frame that
// changes, what was said stands where it stood.
import test from 'node:test'
import assert from 'node:assert/strict'
import { glide, placesOf } from '../web/app/imports/ui/common/glide.mjs'

const turnAt = (top, isConnected = true) => ({ isConnected, top, getBoundingClientRect() { return { top: this.top } } })
const boxOf = (turns) => ({ ran: [], querySelectorAll: () => turns, animate(frames, options) { this.ran.push([frames, options]); return { cancel() {} } } })
const still = (matches, work) => { const was = globalThis.window; globalThis.window = { matchMedia: () => ({ matches }) }; try { work() } finally { globalThis.window = was } }

test('what stayed starts from where it stood', () => still(false, () => {
  const [a, b] = [turnAt(100), turnAt(160)], box = boxOf([a, b]), before = placesOf(box)
  a.top = 40; b.top = 100
  assert.ok(glide(box, before))
  assert.deepEqual(box.ran[0][0], [{ transform: 'translateY(60px)' }, { transform: 'none' }])
}))

test('a turn that went is not asked where it is', () => still(false, () => {
  const [a, b] = [turnAt(100), turnAt(160)], box = boxOf([a, b]), before = placesOf(box)
  b.isConnected = false; b.top = 0; a.top = 90
  glide(box, before)
  assert.equal(box.ran[0][0][0].transform, 'translateY(10px)')
}))

test('nothing moves when nothing moved, with nothing said, or where less motion is asked for', () => {
  still(false, () => { const box = boxOf([turnAt(100)]); assert.equal(glide(box, placesOf(box)), null); assert.equal(glide(box, []), null); assert.equal(glide(box, null), null); assert.equal(glide(null, placesOf(box)), null) })
  still(true, () => { const a = turnAt(100), box = boxOf([a]), before = placesOf(box); a.top = 10; assert.equal(glide(box, before), null); assert.equal(box.ran.length, 0) })
})
