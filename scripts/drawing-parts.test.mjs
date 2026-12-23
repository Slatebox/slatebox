// How much a drawing comes to when it is drawn, read from what the reader writes (imports/api/common/drawing-parts.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { declarations, drawingTree, drawsTooMuchOf } from '../web/app/imports/api/common/drawing-parts.mjs'
import { finish } from '../web/app/imports/api/common/steps.mjs'
import { readDrawing } from '../web/app/imports/api/common/svg-repair.mjs'
import { drawnParts } from '../web/app/imports/api/common/svg-parts.mjs'

const written = (svg) => finish(readDrawing(svg, { pictures: 'linked' })).svg
const parts = (svg) => drawnParts(finish(drawingTree(written(svg))))
const tooMuch = (svg) => finish(drawsTooMuchOf(written(svg)))
const SVG = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${inner}</svg>`
const tiles = (shapes) => `<defs><pattern id="p" width="10" height="10" patternUnits="userSpaceOnUse">${'<rect width="1" height="1"/>'.repeat(shapes)}</pattern></defs>`

test('an ordinary drawing comes to about its own size, and is taken', () => {
  assert.deepEqual(parts(SVG('<rect width="9" height="9"/><rect width="9" height="9"/>')), [3, 3])
  assert.deepEqual(parts(SVG('<linearGradient id="g"><stop offset="0"/><stop offset="1"/></linearGradient><rect fill="url(#g)" width="9" height="9"/>')), [5, 5])
  assert.deepEqual(parts(SVG(`${tiles(3)}<rect fill="url(#p)" width="9" height="9"/><rect fill="url(#p)" width="9" height="9"/>`)), [16, 8], 'a pattern counts where it is painted')
  for (const svg of [SVG('<g fill="red"><circle r="4"/></g>'), SVG(`${tiles(100)}${'<rect fill="url(#p)" width="9" height="9"/>'.repeat(100)}`)]) assert.equal(tooMuch(svg), false)
})

test('a style is read as a browser reads it: each declaration, and marker as all three markers', () => {
  assert.deepEqual(declarations('fill: red; Marker: url(#m); background: url("a;b")'), [['fill', 'red'], ['marker-start', 'url(#m)'], ['marker-mid', 'url(#m)'], ['marker-end', 'url(#m)'], ['background', 'url("a;b")']])
  const viaStyle = parts(SVG(`${tiles(3)}<rect style="fill: url(#p)" width="9" height="9"/>`))
  assert.deepEqual(viaStyle, parts(SVG(`${tiles(3)}<rect fill="url(#p)" width="9" height="9"/>`)))
  const tree = finish(drawingTree(written(SVG('<text x="1">Hello <tspan>world</tspan></text>'))))
  assert.equal(tree.children[0].textContent, 'Hello world')
})

test('a drawing that comes to more than a browser draws at once is not taken', () => {
  assert.equal(tooMuch(SVG(`${tiles(200)}${'<rect fill="url(#p)" width="9" height="9"/>'.repeat(300)}`)), true)
  assert.equal(finish(drawsTooMuchOf('<svg><g></svg>')), true, 'and one that is no drawing')
})

test('a custom property that points at a part of the drawing is not written', () => {
  const out = written(SVG(`${tiles(1)}<g style="--p: url(#p); --q: 4px; fill: red"><rect style="fill: var(--p)" width="9" height="9"/></g>`))
  assert.doesNotMatch(out, /--p:/)
  assert.match(out, /--q: 4px; fill: red/)
})
