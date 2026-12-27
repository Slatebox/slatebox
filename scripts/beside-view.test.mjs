// The room for a panel beside what it is about (ui/common/besideView.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { besideView, roomBeside } from '../web/app/imports/ui/common/besideView.mjs'

const canvas = { width: 1096, height: 755 }, need = 468
const on = (view, thing) => { const zoom = canvas.width / view.width; return { left: (thing.x - view.x) * zoom, right: (thing.x + thing.width - view.x) * zoom, top: (thing.y - view.y) * zoom, zoom } }
const at = (zoom, left, top) => ({ x: -left / zoom, y: -top / zoom, width: canvas.width / zoom, height: canvas.height / zoom })

test('a drawing as wide as its page is moved out from under the panel, as large as before', () => {
  const thing = { x: 0, y: 590, width: 1080, height: 760 }, view = at(0.4713, 293, 60)
  const next = besideView({ view, canvas, thing, need }), was = on(view, thing), is = on(next, thing)
  assert.ok(Math.abs(is.zoom - was.zoom) < 1e-9 && Math.abs(is.top - was.top) < 0.01, 'only sideways')
  assert.ok(is.left >= 8 && is.right + 12 + need <= canvas.width - 8, JSON.stringify(is))
})

test('too wide for what is left: a little smaller, its middle at the same height', () => {
  const thing = { x: 0, y: 0, width: 1920, height: 1080 }, view = at(0.5, 60, 100)
  const is = on(besideView({ view, canvas, thing, need }), thing)
  assert.ok(is.zoom < 0.5 && is.left >= 7.9 && is.right + 12 + need <= canvas.width - 8)
  assert.ok(Math.abs(is.top + 540 * is.zoom - (100 + 540 * 0.5)) < 0.01)
})

test('nothing moves where there is room on a side, or none to be had', () => {
  assert.equal(besideView({ view: at(1, 40, 40), canvas, thing: { x: 0, y: 0, width: 300, height: 200 }, need }), null)
  assert.equal(besideView({ view: at(1, 700, 40), canvas, thing: { x: 0, y: 0, width: 300, height: 200 }, need }), null)
  assert.equal(besideView({ view: { x: 0, y: 0, width: 600, height: 400 }, canvas: { width: 600, height: 400 }, thing: { x: 0, y: 0, width: 500, height: 200 }, need }), null)
})

test('closed, the view is the one it was, unless somebody has moved it', () => {
  let view = at(0.4713, 293, 60); const from = { ...view }
  const engine = { element: { getBoundingClientRect: () => canvas }, canvas: { viewbox: () => view }, fitToWidth: (next) => { view = { ...next } }, frameViewChanged: () => { told += 1 } }; let told = 0
  const thing = { x: 0, y: 590, width: 1080, height: 760 }
  const back = roomBeside(engine, thing, need)
  assert.notDeepEqual(view, from); assert.equal(told, 1, 'the panel is placed again'); back(); assert.deepEqual(view, from); assert.equal(told, 2)
  const again = roomBeside(engine, thing, need); view = { ...view, x: view.x + 90 }; const theirs = view
  again(); assert.equal(view, theirs)
})
