// How much a drawing comes to when it is drawn, read from what the reader writes (imports/api/common/drawing-parts.mjs).
import assert from 'node:assert/strict'
import test from 'node:test'
import { MOST_PARTS, declarations, drawingTree, drawsTooMuchOf, roughParts } from '../web/app/imports/api/common/drawing-parts.mjs'
import { newReading, plainSetInTurns, plainStored } from '../web/app/server/common/plain-stored.mjs'
import { finish } from '../web/app/imports/api/common/steps.mjs'
import { readDrawing } from '../web/app/imports/api/common/svg-repair.mjs'
import { MOST_WORK, drawnParts, drawsTooMuch } from '../web/app/imports/api/common/svg-parts.mjs'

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

// The longest time a save keeps the server to itself, best of three after one to warm up.
const longestStep = async (svg) => {
  let best = Infinity
  for (let i = 0; i < 4; i++) {
    let longest = 0, last = performance.now(), on = true
    const beat = () => { const at = performance.now(); longest = Math.max(longest, at - last); last = at; if (on) setImmediate(beat) }
    beat()
    await plainSetInTurns({ nodes: [{ options: { id: 'n', svgContent: svg } }] }, { read: newReading() })
    on = false
    if (i > 0) best = Math.min(best, longest)
  }
  return best
}
const list = (k, f) => Array.from({ length: k }, (_, i) => f(i)).join('')
const drawing = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9">${inner}</svg>`
// Drawings whose groups hand their paints down to a great many parts, each at twice the size of the one before.
const handing = {
  'one chain of groups around many parts': (n) => drawing(`<pattern id="a0"/>${list(400, (i) => `<g fill="url(#a${i})">`)}${'<mask/>'.repeat(n * 120_000)}${'</g>'.repeat(400)}`),
  'each part in a small group with a paint of its own': (n) => drawing(`${list(120, (i) => `<g fill="url(#${i.toString(36)})" stroke="url(#b${i})" marker-end="url(#c${i})">`)}${list(n * 22_500, (i) => `<g fill="url(#z${i.toString(36)})"><mask/></g>`)}${'</g>'.repeat(120)}`),
  'the same, with the patterns there': (n) => drawing(`<defs>${list(120, (i) => `<pattern id="${i.toString(36)}"/>`)}</defs>${list(120, (i) => `<g fill="url(#${i.toString(36)})" stroke="url(#b${i})" marker-end="url(#c${i})">`)}${list(n * 22_500, (i) => `<g fill="url(#z${i.toString(36)})"><mask/></g>`)}${'</g>'.repeat(120)}`),
  'each level of groups with parts of its own': (n) => drawing(`<pattern id="a0"/>${list(n * 150, (i) => `<g fill="url(#a0) ${i}">${'<mask/>'.repeat(250)}`)}${'</g>'.repeat(n * 150)}`),
}

test('what groups hand down is counted once for everything inside them: a save twice the size keeps the server no more than about twice as long', async () => {
  for (const [what, made] of Object.entries(handing)) {
    const [half, whole] = [made(1), made(2)]
    assert.ok(whole.length > 500_000 && whole.length < 2.2 * half.length, what)
    const [a, b] = [await longestStep(half), await longestStep(whole)]
    // (a count that grows with the square of the drawing takes four times as long; a busy machine adds some to either)
    assert.ok(b < 3 * a + 100 && b < 1500, `${what}: ${Math.round(a)} ms, then ${Math.round(b)} ms at twice the size`)
  }
})

test('the count does no more work than it may: past that the drawing is too much, and the same drawing always gets the same answer', () => {
  for (const [what, made] of Object.entries(handing)) {
    const root = finish(drawingTree(made(2)))
    const all = { left: MOST_WORK }
    const answer = drawnParts(root, undefined, all)
    const needed = MOST_WORK - all.left
    assert.ok(needed > 0 && needed <= MOST_WORK, what)
    assert.deepEqual(drawnParts(root, undefined, { left: needed }), answer, what)
    const short = drawnParts(root, undefined, { left: needed - 1 })
    assert.equal(short[0], 1e9, what)
    assert.equal(drawsTooMuch(short), true, what)
  }
  // (an ordinary drawing given almost nothing to spend)
  assert.equal(drawnParts(finish(drawingTree(whole(many(3)))), undefined, { left: 5 })[0], 1e9)
})

test('a part that names itself in its own paint is drawn without it, as in a browser; two that name each other still come to too much', () => {
  assert.equal(kept(whole(`<pattern id="p" width="9" height="9" fill="url(#p)"><rect width="9" height="9"/></pattern><rect width="60" height="60" fill="url(#p)"/>`)), true)
  assert.equal(kept(whole(`<pattern id="p" fill="url(#q)"><rect/></pattern><pattern id="q" fill="url(#p)"><rect/></pattern><rect width="60" height="60" fill="url(#p)"/>`)), false)
})

test('ten heavy drawings in one save are counted one turn at a time, and once the save has done its share of work the rest are not counted', async () => {
  const heavy = (k) => drawing(`<pattern id="a"/>${list(3000, (i) => `<mask fill="${'url(#a)'.repeat(80)}" data-k="${k}-${i}"/>`)}`)
  const nodes = Array.from({ length: 10 }, (_, k) => ({ options: { id: `n${k}`, svgContent: heavy(k) } }))
  let longest = 0, last = performance.now(), on = true
  const beat = () => { const at = performance.now(); longest = Math.max(longest, at - last); last = at; if (on) setImmediate(beat) }
  beat()
  const read = newReading()
  const out = await plainSetInTurns({ nodes }, { read })
  on = false
  assert.deepEqual(out.nodes.map((node) => Boolean(node.options.svgContent)), nodes.map(() => false))
  assert.equal(read.work, 0)
  assert.ok(longest < 1500, `the longest step took ${Math.round(longest)} ms`) // (about 300 on a quiet machine)
})

test('what a group hands down counts for every mask in it, not only for the first: a mask used again outside the group', () => {
  const pattern = `<pattern id="p" width="3" height="3">${'<circle r="3"/>'.repeat(40)}</pattern>`
  const of = (inside, id) => drawing(`${pattern}<g fill="url(#p)">${inside}</g>${`<rect width="9" height="9" mask="url(#${id})"/>`.repeat(1500)}`)
  const mask = (id) => `<mask id="${id}">${'<rect width="9" height="9"/>'.repeat(20)}</mask>`
  assert.equal(kept(of(mask('m'), 'm')), false)
  assert.equal(kept(of(`<mask id="first"/>${mask('m')}`, 'm')), false)
})

test('a photo of several million characters written into a drawing is kept', () => {
  assert.equal(kept(drawing(`<image width="9" height="9" href="data:image/png;base64,${'iVBO'.repeat(1_600_000)}"/>`)), true)
})

// Small drawings made at random: groups handing paints to patterns, masks, markers and uses, which name each other.
const madeAtRandom = (count, seed = 7) => {
  const next = (n) => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) % n }
  const ids = ['p0', 'p1', 'm0', 'k0', 'c0', 'f0', 'g0', 'x']
  const tags = ['g', 'g', 'g', 'pattern', 'mask', 'marker', 'clipPath', 'filter', 'rect', 'path', 'use', 'text', 'symbol']
  const paint = () => [`url(#${ids[next(8)]})`, `url('#${ids[next(8)]}')`, 'red', `url(#${ids[next(8)]}) blue`, 'context-fill', 'none'][next(6)]
  const attribute = () => [['fill', paint()], ['stroke', paint()], ['mask', paint()], ['clip-path', paint()], ['filter', paint()], ['marker-mid', paint()], ['marker-end', paint()], ['href', `#${ids[next(8)]}`], ['d', `M0 0${'h1'.repeat(next(20))}`], ['id', ids[next(8)]], ['style', `fill:${paint()}`]][next(11)]
  const element = (depth) => {
    const tag = tags[next(tags.length)]
    const attrs = Array.from({ length: next(4) }, attribute).map(([k, v]) => `${k}="${v.replace(/"/g, "'")}"`).join(' ')
    const inside = depth > 0 ? Array.from({ length: next(4) }, () => element(depth - 1)).join('') : tag === 'text' ? 'words' : ''
    return `<${tag} ${attrs}>${inside}</${tag}>`
  }
  return Array.from({ length: count }, () => `<svg xmlns="http://www.w3.org/2000/svg">${Array.from({ length: 1 + next(4) }, () => element(2 + next(4))).join('')}</svg>`)
}

test('what is shared counts the same as each part walking what is handed to it, on thousands of small drawings', () => {
  let compared = 0, handed = 0
  for (const svg of madeAtRandom(4000)) {
    const root = finish(drawingTree(svg))
    if (!root) continue
    const shared = drawnParts(root)
    const plain = drawnParts(root, undefined, { left: MOST_WORK, plain: true })
    compared += 1
    if (/<g [^>]*(fill|stroke|marker)/.test(svg)) handed += 1
    // (counts past what a number holds exactly differ only in their last digits)
    const same = shared[1] === plain[1] && (shared[0] === plain[0] || Math.abs(shared[0] - plain[0]) <= 1e-9 * Math.abs(plain[0]))
    assert.ok(same, `${JSON.stringify(shared)} against ${JSON.stringify(plain)}: ${svg}`)
  }
  assert.ok(compared > 3500 && handed > 1000, `${compared} compared, ${handed} with groups handing paints down`)
})

test('an ordinary drawing with a photo of 8 MB written into it is kept', () => {
  const photo = `<image x="10" y="10" width="300" height="200" href="data:image/jpeg;base64,${'/9j/4AAQSkZJRgABAQ'.repeat(444_445)}"/>`
  const svg = drawing(`<rect width="320" height="240" fill="#fde68a"/>${photo}<text x="12" y="230">Our trip</text><path d="M10 10 L300 10" stroke="#333"/>`)
  assert.ok(svg.length > 8_000_000)
  assert.equal(kept(svg), true)
})

// (large ones wait for each other across the server: none of them is left waiting, and small ones do not queue with them)
test('large drawings saved side by side are all stored, and a small one does not wait behind them', async () => {
  const large = (k) => drawing(`${list(9000, (i) => `<rect x="${i % 90}" y="${k}" width="1" height="1" fill="#${(i % 4096).toString(16).padStart(3, '0')}"/>`)}`)
  const done = []
  const save = (id, svg) => plainSetInTurns({ nodes: [{ options: { id, svgContent: svg } }] }, { read: newReading() }).then((out) => { done.push(id); return Boolean(out.nodes[0].options.svgContent) })
  assert.ok(large(1).length > 100_000)
  const kept = await Promise.all([save('first', large(1)), save('second', large(2)), save('small', drawing('<rect width="9" height="9"/>'))])
  assert.deepEqual(kept, [true, true, true])
  assert.ok(done.indexOf('small') < done.indexOf('second'), done.join(', '))
})
