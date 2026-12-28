// With "Show Scene Boundaries" on, every step's number can be pressed: none lies on another, however close the steps are
// (numberPlaces.mjs, drawn by PresentSlate.jsx).
// Run: node --test scripts/step-numbers.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { numberPlaces } from '../web/app/imports/ui/components/presentations/numberPlaces.mjs'

// a number is 40 wide and high
const apart = (places) => places.every((a, i) => places.every((b, k) => k <= i || Math.abs(a.x - b.x) >= 40 || Math.abs(a.y - b.y) >= 40))

test('a board: numbers a little apart from each other, as of a column and the cards in it, do not cover each other', () => {
  const board = [[0, 0], [8, 6], [300, 0], [308, 6], [600, 0], [608, 6], [0, 30], [20, 14]].map(([x, y]) => ({ x, y })), places = numberPlaces(board)
  assert.ok(apart(places), JSON.stringify(places))
  assert.deepEqual(places[0], board[0]); assert.deepEqual(places[2], board[2])
  // and each stays by its own step
  places.forEach((place, k) => assert.ok(Math.hypot(place.x - board[k].x, place.y - board[k].y) <= 3 * 44, `${k}`))
})

test('eighty steps over the same notes, and eighty close together', () => {
  assert.ok(apart(numberPlaces(Array.from({ length: 80 }, () => ({ x: 5, y: 5 })))))
  assert.ok(apart(numberPlaces(Array.from({ length: 80 }, (_n, k) => ({ x: (k * 17) % 90, y: (k * 29) % 70 })))))
})

test('steps far apart keep their corner, and one with no place on the drawing has no number', () => {
  const far = [{ x: 0, y: 0 }, null, { x: 44, y: 0 }, { x: 0, y: 400 }]
  assert.deepEqual(numberPlaces(far), far)
})
