// How much a drawing comes to when it is drawn, read from what the reader writes (imports/api/common/drawing-parts.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { MOST_PARTS, declarations, drawingTree, drawsTooMuchOf, roughParts } from '../web/app/imports/api/common/drawing-parts.mjs'
import { newReading, plainSetInTurns } from '../web/app/server/common/plain-stored.mjs'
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

test('a drawing with more parts than any real one is refused before it is read: counted roughly from its text, and one by one as its tree is made', () => {
  assert.equal(roughParts('<svg a="1" style="b:c;d:e"><style>x{}</style></svg>'), 8)
  assert.equal(roughParts('<a/>'.repeat(50), 10), 11, 'stops counting past the most')
  const dense = `<svg xmlns="http://www.w3.org/2000/svg">${'<rect/>'.repeat(MOST_PARTS)}</svg>`
  const t = performance.now()
  assert.equal(finish(drawsTooMuchOf(dense)), true)
  assert.ok(performance.now() - t < 200, 'refused without reading it')
  // the tree charges each element, attribute, declaration and piece of words
  const svg = '<svg><g a="1" style="fill:red;stroke:blue"><text>hi</text></g></svg>'
  assert.ok(finish(drawingTree(svg, 11)))
  assert.equal(finish(drawingTree(svg, 10)), null)
  assert.equal(finish(drawingTree('<svg>' + '<g a="1" b="2" c="3"/>'.repeat(4) + '</svg>', 16)), null, 'attributes count')
})

test('two drawings read at the same time, in turns, are each read as it is', () => {
  const one = `<svg>${'<rect width="1"/>'.repeat(3000)}</svg>`
  const two = `<svg>${'<circle r="1"/>'.repeat(2500)}<g><rect/></g></svg>`
  const a = drawingTree(one), b = drawingTree(two)
  let x = { done: false }, y = { done: false }
  while (!x.done || !y.done) {
    if (!x.done) x = a.next()
    if (!y.done) y = b.next()
  }
  assert.equal(x.value?.children.length, 3000)
  assert.equal(y.value?.children.length, 2501)
})

test("a save's drawings together have a budget of parts too: once it is spent, the next drawing is not taken", async () => {
  const drawing = (i) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><desc>${i}</desc>${'<rect width="1" height="1"/>'.repeat(10)}</svg>`
  const read = newReading()
  read.parts = 100
  const out = await plainSetInTurns({ nodes: [0, 1, 2].map((i) => ({ options: { id: `n${i}`, svgContent: drawing(i) } })) }, { read })
  assert.deepEqual(out.nodes.map((n) => Boolean(n.options.svgContent)), [true, true, false])
  assert.equal(read.why.get(drawing(2)), 'It is more than a slate can draw at once.')
})
