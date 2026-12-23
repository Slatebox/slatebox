// How much a drawing comes to when it is drawn, read from what the reader writes (imports/api/common/drawing-parts.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { MOST_PARTS, declarations, drawingTree, drawsTooMuchOf, roughParts } from '../web/app/imports/api/common/drawing-parts.mjs'
import { newReading, plainSetInTurns, plainStored } from '../web/app/server/common/plain-stored.mjs'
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

// Drawings as a save keeps them (plainStored): what a browser draws anew for each element is counted each time; ordinary
// ones, and a pattern or marker that stands inside the group it paints, are kept.
const many = (n, more = '') => `<rect width="60" height="60" fill="#f00" ${more}/>`.repeat(n)
const whole = (x) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 60 60">${x}</svg>`
const takenOver = (prop, tag, say, style) => whole(`<${tag} id="m">${tag === 'filter' ? '<feOffset dx="0"/>'.repeat(400) : many(400)}</${tag}><g ${prop}="url(#m)">${many(400, style ? `style="${prop}:${say}"` : `${prop}="${say}"`)}</g>`)
const nested = (k) => whole([1, 2, 3].map((i) => `<mask id="m${i}"><g ${i < 3 ? `mask="url(#m${i + 1})"` : ''}>${many(k, i < 3 ? 'mask="inherit"' : '')}</g></mask>`).join('') + `<g mask="url(#m1)">${many(4, 'mask="inherit"')}</g>`)
const marker = (inner) => `<marker id="k" markerWidth="99" markerHeight="99" markerUnits="userSpaceOnUse">${inner}</marker>`
const pattern = (n) => `<pattern id="p" width="60" height="60" patternUnits="userSpaceOnUse">${many(n)}</pattern>`
const kept = (svg) => {
  const read = newReading()
  return Boolean(plainStored({ options: { id: 'n', svgContent: svg } }, 'nodes', false, 1, read, undefined, 'n').options.svgContent)
}

test('a mask, clip or filter each element takes over from its group is counted for each of them, however it is written', () => {
  const ways = {
    'mask attribute': takenOver('mask', 'mask', 'inherit'),
    'three masks deep': nested(60),
    'clip-path attribute': takenOver('clip-path', 'clipPath', 'inherit'),
    'filter attribute': takenOver('filter', 'filter', 'inherit'),
    'a custom property with a fallback': takenOver('mask', 'mask', 'var(--a,inherit)'),
    'a style': takenOver('mask', 'mask', 'inherit', true),
    'a style in capitals, important': takenOver('mask', 'mask', 'INHERIT !important', true),
    'a style sheet': whole(`<style>rect.a{mask:inherit}</style><mask id="m">${many(400)}</mask><g mask="url(#m)">${many(400, 'class="a"')}</g>`),
    'after a comment': whole(`<mask id="m">${many(400)}</mask><g mask="url(#m)">${many(400, 'style="/*x*/mask:inherit"')}</g>`),
    'after a quote in a comment': whole(`<mask id="m">${many(400)}</mask><g mask="url(#m)">${many(400, `style="color:/*'*/red;mask:/*;*/inherit;font-family:'a'"`)}</g>`),
    'between quoted comment marks': whole(`<mask id="m">${many(400)}</mask><g mask="url(#m)">${many(400, `style="font-family:'/*';mask:inherit;font-family:'*/'"`)}</g>`),
    'the mask itself, each time': takenOver('mask', 'mask', 'url(#m)'),
  }
  for (const [way, svg] of Object.entries(ways)) assert.equal(kept(svg), false, way)
})

test('a marker handed down into a pattern, and a marker that takes the paint of what it stands on, are counted where they are drawn', () => {
  const handed = whole(marker(many(10)) + `<g marker-mid="url(#k)"><pattern id="p" width="60" height="60" patternUnits="userSpaceOnUse"><path fill="none" d="M0 0${'h1h-1'.repeat(500)}"/></pattern></g>${'<rect width="60" height="60" fill="url(#p)"/>'.repeat(100)}`)
  const context = whole(pattern(200) + marker('<rect width="60" height="60" fill="context-fill"/>'.repeat(100)) + `<g marker-mid="url(#k)"><path fill="url(#p)" d="M0 0${'h1h-1'.repeat(60)}"/></g>`)
  assert.equal(kept(handed), false)
  assert.equal(kept(context), false)
})

test('ordinary drawings are kept: a style with a comment, a pattern or a marker inside the group it paints, fill and clip-rule inherit', () => {
  const ordinary = {
    'a style with a comment': whole('<rect style="/* sky */fill:#abc;filter:none;stroke:inherit"/>'),
    'a pattern inside the group it paints': whole(`<g fill="url(#p)"><defs>${pattern(1)}</defs><rect width="60" height="60"/></g>`),
    'a marker inside the group it marks': whole(`<g marker-end="url(#k)">${marker('<path d="M0 0L5 5" stroke="red"/>')}<path stroke="#00f" d="M0 0h20"/></g>`),
    'fill and clip-rule inherit': whole(`<g fill="red">${many(5, 'clip-rule="inherit"').replace(/fill="#f00"/g, 'fill="inherit"')}</g>`),
  }
  for (const [what, svg] of Object.entries(ordinary)) assert.equal(kept(svg), true, what)
  assert.deepEqual(declarations("color:/*'*/red;mask:/*;*/inherit;font-family:'a'"), [['color', 'red'], ['mask', 'inherit'], ['font-family', "'a'"]])
})

test('what a group hands down is read once for all the parts inside it, so a drawing of many such parts is counted quickly', () => {
  const groups = 400
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><pattern id="a0"/>${Array.from({ length: groups }, (_, i) => `<g fill="url(#a${i})">`).join('')}${'<mask/>'.repeat(40_000)}${'</g>'.repeat(groups)}</svg>`
  const root = finish(drawingTree(svg))
  const t = performance.now()
  drawnParts(root)
  assert.ok(performance.now() - t < 1500, `counted in ${Math.round(performance.now() - t)} ms`) // (about 150 on a quiet machine)
})
