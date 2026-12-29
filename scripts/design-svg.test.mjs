// Export > SVG > For design tools, and Copy for design tools (web/app/imports/ui/common/designSvg.mjs): the engine's
// designTools drawing, finished so a design tool gets photos, real words and named layers. Drawn here by the
// engine's own export code from a canvas like the one it draws (its Images, Connector and Node markup), then
// read back: no pattern, marker, style or filter; every word a <text>; every photo an <image>; the arrowheads
// in their line's group.
// Run: node --import ./scripts/one-engine.mjs --test scripts/design-svg.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { JSDOM } from 'jsdom'

const { window } = new JSDOM('<!doctype html><body></body>', { pretendToBeVisual: true })
for (const name of ['window', 'document', 'DOMParser', 'XMLSerializer', 'Element', 'Node', 'SVGElement', 'HTMLElement', 'MutationObserver', 'getComputedStyle', 'FileReader', 'Blob'])
  Object.defineProperty(globalThis, name, { value: name === 'window' ? window : window[name], configurable: true, writable: true })

const { baselineDrop, designSvg, finishDesignSvg, fitBox, layerName, LINES_NOTE, markLayers, pathAtSize, picturesForAll, plainNotes } = await import('../web/app/imports/ui/common/designSvg.mjs')
const { slateSvg } = await import('../web/app/imports/ui/common/slatePicture.mjs')
const { createPictures } = await import('../web/app/imports/ui/common/exportPictures.mjs')
const engineModule = await import('slateboxjs').then((m) => m.ExportModule)

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='
const FORBIDDEN = ['pattern', 'marker', 'style', 'filter', 'foreignObject']
const parse = (svg) => new window.DOMParser().parseFromString(svg.replace(/^<\?xml[^>]*>\s*/, ''), 'image/svg+xml').documentElement
const measure = ({ size }) => ({ ascent: size, descent: size * 0.2 })

// The canvas as the engine draws it: a text note, a photo note (its outline stretched from its own small viewBox, its
// photo in a pattern whose longer side is 64), and a line with an arrowhead and a label.
function canvas({ photo = PNG } = {}) {
  document.body.innerHTML = `<svg id="stage" xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">
    <defs>
      <pattern id="SvgjsPattern1" width="100%" height="100%" patternUnits="objectBoundingBox" preserveAspectRatio="none" viewBox="0 0 64 32"><image href="${photo}" x="0" y="-16" width="64" height="64" preserveAspectRatio="xMidYMid slice"/></pattern>
      <marker id="target-triangle-1" markerWidth="12" markerHeight="9.6" viewBox="0 0 12 9.6" refX="0" refY="4.8" orient="auto" markerUnits="userSpaceOnUse"><path d="M 0 0 L 0 9.6 L 12 4.8 z" fill="#333"/></marker>
      <linearGradient id="sb-g-spare"><stop offset="0" stop-color="#123"/></linearGradient>
    </defs>
    <path id="line" d="M 200 50 L 390 50" stroke="#333" stroke-width="2" fill="none" marker-end="url(#target-triangle-1)" data-connection-id="a-&gt;b"/>
    <rect id="chip" x="280" y="40" width="40" height="18" fill="#ffffff"/>
    <text id="label" x="300" y="54" font-size="13" font-family="Arial, sans-serif">next</text>
    <g id="ga" data-node-id="a" transform="translate(0 0)"><rect width="200" height="100" fill="#fde68a"/>
      <text x="100" y="50" text-anchor="middle" dominant-baseline="central" font-family="Inter, sans-serif" font-size="20" font-weight="700" letter-spacing="0.1em"><tspan x="100">Plan the</tspan><tspan x="100" dy="26">launch</tspan></text></g>
    <g id="gb" data-node-id="b" transform="translate(400 0)"><svg width="300" height="150" viewBox="0 0 100 60" preserveAspectRatio="none"><path d="M0 0H100V60H0Z" fill="url(#SvgjsPattern1)" stroke="#111" stroke-width="2" opacity="0.9"/></svg></g>
  </svg>`
  const at = (id) => ({ node: document.getElementById(id) })
  const a = { id: 'a', options: { id: 'a', text: 'Plan the\nlaunch', x: 0, y: 0, width: 200, height: 100 }, svgGroup: at('ga') }
  const b = { id: 'b', options: { id: 'b', text: '', image: photo, x: 400, y: 0, width: 300, height: 150 }, svgGroup: at('gb') }
  const line = { source: a, target: b, connectable: { connector: at('line'), label: at('label'), labelBg: at('chip'), labelText: 'next' } }
  a.connector = { getConnections: () => [line] }
  b.connector = { getConnections: () => [] }
  const allNodes = [a, b]
  return { canvas: { node: document.getElementById('stage') }, nodes: { allNodes, one: (id) => allNodes.find((n) => n.id === id) }, options: { containerStyle: { backgroundColor: '#ffffff' } } }
}

test('the design SVG has no pattern, marker, style or filter, and every word and photo is there to edit', async () => {
  const { svg, notes } = await designSvg(canvas(), {}, { engineModule })
  const root = parse(svg)
  for (const name of FORBIDDEN) assert.equal(root.querySelectorAll(name).length, 0, name)
  assert.doesNotMatch(svg, /\s(style|class|filter|marker-end|marker-start|dominant-baseline|sb-[a-z]+)=/)
  const words = [...root.querySelectorAll('text')].map((t) => t.textContent)
  assert.deepEqual(words.sort(), ['Plan thelaunch', 'next'])
  const images = root.querySelectorAll('image')
  assert.equal(images.length, 1)
  assert.equal(images[0].getAttribute('href'), PNG)
  assert.ok(notes.includes(LINES_NOTE))
  assert.ok(notes.some((n) => /^Fonts are named, not included: .*Inter/.test(n)), notes.join(' | '))
  // only plain references: url(#id) with an ASCII id that is in the file
  for (const m of svg.matchAll(/url\(([^)]*)\)/g)) {
    assert.match(m[1], /^#[A-Za-z0-9_.:-]+$/)
    assert.ok(root.querySelector(`[id="${m[1].slice(1)}"]`), m[1])
  }
  assert.doesNotMatch(svg, /sb-g-spare/, 'a color nothing uses is not carried')
})

test('layers are named: a note by its words, a line and its arrowhead one group named by the notes it joins', async () => {
  const live = canvas()
  const root = parse((await designSvg(live, {}, { engineModule })).svg)
  const named = [...root.querySelectorAll('g[id], text[id]')].map((el) => el.getAttribute('id'))
  assert.ok(named.includes('Plan the launch'), named.join(' | '))
  assert.ok(named.includes('Photo'))
  assert.ok(named.includes('next label'))
  const line = root.querySelector('[id="Plan the launch to Photo"]')
  assert.equal(line.localName, 'g')
  assert.deepEqual([...line.children].map((el) => el.localName), ['path', 'g'], 'the line and its arrowhead')
  assert.equal(line.lastElementChild.querySelector('path').getAttribute('d'), 'M 0 0 L 0 9.6 L 12 4.8 z')
  // the live canvas is left as it was
  assert.equal(document.querySelectorAll('[sb-layer],[sb-line],[sb-heads]').length, 0)
  assert.equal(live.canvas.node.querySelectorAll('pattern').length, 1)
})

test('words a drawing took the place of are no layer\'s name, nor a line\'s', async () => {
  const live = canvas()
  Object.assign(live.nodes.one('a').options, { text: 'wombat words', svgContent: '<svg viewBox="0 0 10 10"><path d="M0 0H10V10H0Z"/></svg>' })
  document.querySelector('#ga text').remove()
  const { svg } = await designSvg(live, {}, { engineModule })
  assert.doesNotMatch(svg, /wombat/i)
  const named = [...parse(svg).querySelectorAll('[id]')].map((el) => el.getAttribute('id'))
  assert.ok(named.includes('Drawing') && named.includes('Drawing to Photo'), named.join(' | '))
})

test('a photo lies where the note shows it, clipped by the note\'s outline, under the note\'s border', async () => {
  const root = parse((await designSvg(canvas(), {}, { engineModule })).svg)
  const image = root.querySelector('image')
  // the pattern's 64 x 32 box over a 300 x 150 note: 64 units are 300, so the square photo is 300 x 300, centered
  assert.deepEqual(['x', 'y', 'width', 'height'].map((n) => Number(image.getAttribute(n))), [0, -75, 300, 300])
  assert.equal(image.getAttribute('opacity'), '0.9')
  assert.ok(!image.hasAttribute('transform'))
  const holder = image.parentNode
  const clip = root.querySelector(`[id="${/#([^)]+)/.exec(holder.getAttribute('clip-path'))[1]}"]`)
  assert.equal(clip.localName, 'clipPath')
  assert.equal(clip.firstElementChild.getAttribute('d'), 'M0 0 H300 V150 H0 Z', 'the outline at the note\'s own size')
  assert.ok(!clip.firstElementChild.hasAttribute('transform'))
  // the outline, with its border and no fill, is drawn after the photo
  const outline = holder.nextElementSibling
  assert.deepEqual(['d', 'fill', 'stroke', 'stroke-width'].map((n) => outline.getAttribute(n)), ['M0 0 H300 V150 H0 Z', 'none', '#111', '2'])
})

test('no drawing is left inside the drawing: an outline is written at its real size with its border as set, other art in a sized group', () => {
  const finish = (inner) => parse(finishDesignSvg(`<svg xmlns="http://www.w3.org/2000/svg">${inner}</svg>`, { measure }).svg)
  const one = finish('<g transform="translate(5 5)"><svg width="1000" height="60" viewBox="0 0 100 60" preserveAspectRatio="none"><path d="M 50 0 A 50 30 0 1 1 50 60 A 50 30 0 1 1 50 0 Z" stroke="#111" stroke-width="1" vector-effect="non-scaling-stroke"/></svg><rect width="1000" height="60" fill-opacity="0" fill="#000" stroke-width="0"/><text x="4"><tspan/></text></g><g/>')
  assert.equal(one.querySelectorAll('svg').length, 0)
  assert.equal(one.querySelector('path').getAttribute('d'), 'M500 0 A500 30 0 1 1 500 60 A500 30 0 1 1 500 0 Z')
  assert.equal(one.querySelector('path').getAttribute('stroke-width'), '1')
  assert.deepEqual([...one.querySelectorAll('*')].map((el) => el.localName), ['g', 'path'], 'the unseen box, the empty text and the empty group are gone')
  const art = finish('<svg x="10" width="200" height="100" viewBox="0 0 100 50"><circle cx="5" cy="5" r="5"/><path d="M0 0L5 5"/></svg>')
  assert.equal(art.firstElementChild.localName, 'g')
  assert.equal(art.firstElementChild.getAttribute('transform'), 'matrix(2 0 0 2 10 0)')
  assert.equal(art.firstElementChild.children.length, 2)
  assert.equal(finish('<svg width="100%" viewBox="0 0 1 1"><path d="M0 0"/></svg>').querySelectorAll('svg').length, 1, 'with no size to take a share of, it is left as it is')
})

test('path data is stretched in every form: steps, repeats, tight arcs; what it cannot stretch it leaves', () => {
  const by = { sx: 2, sy: 10, tx: 1, ty: 0 }
  assert.equal(pathAtSize('M1,2 3 4h5v-1l1-1z', by), 'M3 20 7 40 h10 v-10 l2 -10 z')
  assert.equal(pathAtSize('m1 2 3 4', by), 'm3 20 6 40', 'the first small m is a place, what follows it are steps')
  assert.equal(pathAtSize('M0 0a5 5 0 015 5', by), 'M1 0 a10 50 0 0 1 10 50')
  assert.equal(pathAtSize('M0 0C1 1 2 2 3 3S.5.5 1 1Q1 1 2 2T3 3', by), 'M1 0 C3 10 5 20 7 30 S2 5 3 10 Q3 10 5 20 T7 30')
  assert.equal(pathAtSize('M0 0A5 3 30 0 1 5 5', by), null, 'a turned arc under an uneven stretch')
  assert.equal(pathAtSize('M0 0A5 3 30 0 1 5 5', { sx: 2, sy: 2, tx: 0, ty: 0 }), 'M0 0 A10 6 30 0 1 10 10')
  for (const bad of ['', 'L1 1', 'M0', 'M0 0 X1', 'M0 0 L1 foo']) assert.equal(pathAtSize(bad, by), null, bad)
})

test('a shadow drawn as plain shapes is said', () => {
  const shadow = finishDesignSvg('<svg xmlns="http://www.w3.org/2000/svg"><g transform="translate(0 3)"><rect width="9" height="9" fill="#000" fill-opacity="0.1" stroke="#000" stroke-opacity="0.05" stroke-width="3" stroke-linejoin="round"/></g></svg>', { measure })
  assert.equal(shadow.shadows, true)
  assert.deepEqual(plainNotes([], shadow), ['Shadows and glows are drawn as plain see-through shapes.'])
})

// A note's outline with its shadow, as the engine draws one: the filter on a group in the outline's own small drawing, or on
// a plain outline itself. The shadow is Paint.ts's elevation e3; the glow is its glow.
const raised = (fill, more = '', filter = 'sb-elev-s1-a') => `<defs><filter id="${filter}"><feGaussianBlur in="SourceAlpha" stdDeviation="4"/><feOffset dy="4"/></filter></defs><svg width="200" height="100" viewBox="0 0 200 100" overflow="visible"><g data-sb-filtered="" filter="url(#${filter})"><path d="M0 0H200V100H0Z" fill="${fill}" stroke="#334155" stroke-width="1" ${more}/></g></svg>`
const SHADOWS = '[stroke-linejoin="round"][stroke-opacity][fill-opacity]'
const LEFT_OUT = 'Notes you can see through, even in part, have no shadow or glow.'
const DRAWN = 'Shadows and glows are drawn as plain see-through shapes.'
async function withShadow(html, options = {}, opts = {}, drawing = {}) {
  const c = canvas()
  Object.assign(c.nodes.allNodes[0].options, { elevation: 'e3', ...options })
  document.getElementById('ga').innerHTML = html
  const was = document.getElementById('ga').outerHTML
  const { svg, notes } = await designSvg(c, opts, { engineModule, ...drawing })
  assert.doesNotMatch(svg, /sb-(shadow|covers)/)
  assert.equal(document.querySelectorAll('[sb-shadowed]').length, 0)
  const now = document.getElementById('ga')
  for (const el of now.querySelectorAll('[filter]')) assert.match(el.getAttribute('filter'), /^url\(#/)
  assert.equal(parse(now.outerHTML).querySelectorAll('[filter]').length, parse(was).querySelectorAll('[filter]').length, 'the live note keeps its shadow')
  return { copies: parse(svg).querySelectorAll(SHADOWS).length, notes, svg }
}

const grad = (id, ...stops) => `<linearGradient id="${id}">${stops.map((more, i) => `<stop offset="${i}" ${more}/>`).join('')}</linearGradient>`

test('a note keeps its shadow or glow only when nothing shows through it: no gray box behind any other, and each is said', async () => {
  const solid = grad('g-solid', 'stop-color="#2563eb"', 'stop-color="rgb(1, 2, 3)" stop-opacity="1"')
  for (const fill of ['#ffffff', '#fff', '#2563ebff', 'white', 'rgb(37, 99, 235)', 'rgba(37, 99, 235, 1)', 'hsl(210 50% 40%)', 'url(#g-solid)']) {
    const { copies, notes } = await withShadow(raised(fill) + solid)
    assert.equal(copies, 2, fill)
    assert.ok(notes.includes(DRAWN) && !notes.includes(LEFT_OUT), notes.join(' | '))
  }
  const clear = [grad('g-stop', 'stop-color="#2563eb"', 'stop-color="#2563eb" stop-opacity="0.2"'), grad('g-rgba', 'stop-color="rgba(37, 99, 235, 0.9)"', 'stop-color="#fff"'), grad('g-style', 'style="stop-color:#2563eb80"', 'stop-color="#fff"')].join('')
  for (const fill of ['none', 'transparent', 'rgba(255,255,255,0)', '#ffffff00', '#fff" fill-opacity="0',
    'rgba(37, 99, 235, 0.4)', 'rgb(37 99 235 / 90%)', 'hsla(210, 50%, 40%, 0.5)', '#2563eb80', '#25e8', '#fff" fill-opacity="0.5', '#fff" opacity="0.4', 'url(#g-stop)', 'url(#g-rgba)', 'url(#g-style)', 'url(#not-here)']) for (const options of [{}, { glow: { color: '#22c55e', radius: 14, opacity: 0.7 } }, { elevation: 'e0', glow: { color: '#22c55e', radius: 14, opacity: 0.7 } }]) {
    const { copies, notes, svg } = await withShadow(raised(fill) + clear, options)
    assert.equal(copies, 0, fill)
    assert.doesNotMatch(svg, /#22c55e/)
    assert.ok(notes.includes(LEFT_OUT) && !notes.includes(DRAWN), `${fill}: ${notes.join(' | ')}`)
  }
  // a shape stretched to its note (a diamond) is in one more drawing while it has a shadow (the engine's shapeFilter.ts)
  const diamond = (fill, more = '') => raised(fill, more).replace('viewBox="0 0 200 100"', 'viewBox="0 0 100 100" preserveAspectRatio="none"').replace(/<path[^>]*\/>/, (path) => `<svg x="0" y="0" width="100" height="100" viewBox="0 0 100 100" overflow="visible">${path.replace('M0 0H200V100H0Z', 'M50 0L100 50L50 100L0 50Z')}</svg>`)
  for (const [fill, more, copies] of [['#fff', '', 2], ['transparent', '', 0], ['#fff', 'opacity="0.4"', 0]]) assert.equal((await withShadow(diamond(fill, more))).copies, copies, `a diamond: ${fill} ${more}`)
  // nothing of it was on the canvas: nothing to say; nor for a note that is not in the picture
  assert.ok(!(await withShadow(raised('none', 'opacity="1"').replace('stroke-width="1"', 'stroke-width="0"'))).notes.includes(LEFT_OUT))
  assert.ok(!(await withShadow(raised('none'), {}, { nodes: ['b'] })).notes.includes(LEFT_OUT))
})

test('a photo keeps its note\'s shadow only when it is solid and fills the note', async () => {
  // As the engine writes one: a pattern as wide as the note (200 x 100), its longer side 1, the photo cropped to it or whole.
  const filled = (whole, more = '') => `<pattern id="p1" width="100%" height="100%" patternUnits="objectBoundingBox" preserveAspectRatio="${whole ? 'xMidYMid meet' : 'xMidYMid slice'}" viewBox="0 0 1 0.5"><image href="${PNG}" width="1" height="0.5" preserveAspectRatio="${whole ? 'xMidYMid meet' : 'xMidYMid slice'}"/></pattern>${raised('url(#p1)', more)}`
  const cases = [
    ['a solid photo, cropped to fill', filled(false), { width: 300, height: 300, solid: true }, 2],
    ['a logo on a clear background', filled(false), { width: 300, height: 300, solid: false }, 0],
    ['a whole photo of the note\'s own shape', filled(true), { width: 400, height: 201, solid: true }, 2],
    ['a whole photo that leaves two sides empty', filled(true), { width: 300, height: 300, solid: true }, 0],
    ['a photo on a note set see-through', filled(false, 'opacity="0.5"'), { width: 300, height: 300, solid: true }, 0],
    ['a photo the browser cannot open', filled(false), null, 0],
  ]
  for (const [what, html, photo, copies] of cases) for (const [options, more] of [[{}, 0], [{ glow: { color: '#22c55e', radius: 14, opacity: 0.7 } }, 1]]) {
    const made = await withShadow(html, options, { nodes: ['a'] }, { look: async () => { if (!photo) throw new Error('no'); return photo } })
    assert.equal(made.copies, copies && copies + more, what)
    assert.equal(parse(made.svg).querySelectorAll('image').length, 1, what)
    assert.deepEqual([made.notes.includes(DRAWN), made.notes.includes(LEFT_OUT)], [copies > 0, !copies], `${what}: ${made.notes.join(' | ')}`)
  }
})

test('an effect no shape can stand in for is said to be left out', async () => {
  const none = 'Some effects on notes and words are left out.'
  const other = (filter) => `<filter id="odd"><feGaussianBlur stdDeviation="2"/></filter>${filter}`
  const note = await withShadow(raised('#fff').replace(/<defs>.*?<\/defs>/, '').replace('url(#sb-elev-s1-a)', 'url(#odd)') + other(''), { elevation: undefined })
  assert.equal(note.copies, 0)
  assert.ok(note.notes.includes(none) && !note.notes.includes(DRAWN) && !note.notes.includes(LEFT_OUT), note.notes.join(' | '))
  const words = await withShadow(other('<rect width="200" height="100" fill="#fde68a"/><text x="9" y="9" filter="url(#odd)">Hi</text>'), { elevation: undefined })
  assert.ok(words.notes.includes(none) && !words.notes.includes(DRAWN), words.notes.join(' | '))
  assert.ok(!(await withShadow('<rect width="200" height="100" fill="#fde68a"/>')).notes.includes(none))
})

test('a note, words or a line with a pencil edge is in the file, its edge drawn smooth, and that is said', async () => {
  const pencil = 'filter="url(#sb-pencil-filter-s1)"'
  const c = canvas()
  document.getElementById('ga').innerHTML = `<filter id="sb-pencil-filter-s1"><feTurbulence type="fractalNoise" baseFrequency="0.03"/><feDisplacementMap in="SourceGraphic" scale="3"/></filter><svg width="200" height="100" viewBox="0 0 200 100"><g data-sb-filtered="" ${pencil}><path d="M0 0H200V100H0Z" fill="#fde68a"/></g></svg><text x="100" y="50" font-size="20" ${pencil}>Sketch</text>`
  const line = document.getElementById('line')
  line.setAttribute('filter', 'url(#sb-pencil-filter-s1)')
  const { svg, notes } = await designSvg(c, {}, { engineModule })
  const root = parse(svg)
  assert.ok(root.querySelector('path[fill="#fde68a"]'), 'the outline')
  assert.ok([...root.querySelectorAll('text')].some((el) => el.textContent === 'Sketch'), 'the words')
  assert.ok(root.querySelector('path[d="M 200 50 L 390 50"]'), 'the line')
  assert.equal(root.querySelectorAll('filter,[filter]').length, 0)
  assert.ok(notes.includes('Pencil edges are drawn smooth.') && !notes.includes('Paper grain is left out.'), notes.join(' | '))
  assert.equal(document.querySelectorAll('[filter="url(#sb-pencil-filter-s1)"]').length, 3, 'the live drawing keeps them')
  // a line to a note that is not in the picture says nothing
  document.getElementById('ga').innerHTML = '<rect width="200" height="100" fill="#fde68a"/>'
  assert.ok(!(await designSvg(c, { nodes: ['a'] }, { engineModule })).notes.includes('Pencil edges are drawn smooth.'))
})

test('artwork with a shadow has no slab behind it, and keeps its own effects', async () => {
  const outline = raised('none').replace('stroke-width="1"', 'stroke-width="0"')
  const { copies, svg } = await withShadow(`${outline}<svg width="200" height="100" x="0" y="0" data-sb-artwork=""><svg x="0" y="0" width="100%" height="100%" viewBox="0 0 100 100"><filter id="sbart-a-f"><feGaussianBlur stdDeviation="2"/></filter><path d="M10 10H90V90H10Z" fill="none" stroke="#dc2626" filter="url(#sbart-a-f)"/></svg></svg>`)
  assert.equal(copies, 0)
  assert.equal(parse(svg).querySelectorAll('[filter="url(#sbart-a-f)"]').length, 1)
})

test('words sit on a plain baseline worked out from the font, and spacing is in units', () => {
  const { svg } = finishDesignSvg('<svg xmlns="http://www.w3.org/2000/svg"><g font-size="20"><text y="50" dominant-baseline="central" letter-spacing="0.1em"><tspan x="1">a</tspan><tspan x="1" dy="24">b</tspan></text><text y="5" dominant-baseline="hanging">c</text><text y="90" dominant-baseline="auto">d</text></g></svg>', { measure })
  const [a, c, d] = parse(svg).querySelectorAll('text')
  assert.equal(a.getAttribute('y'), '58') // 50 + (20 - 4) / 2
  assert.equal(a.getAttribute('letter-spacing'), '2')
  assert.equal(c.getAttribute('y'), '21') // 5 + 0.8 x 20
  assert.equal(d.getAttribute('y'), '90')
  assert.doesNotMatch(svg, /dominant-baseline/)
  assert.equal(baselineDrop('auto', { ascent: 9, descent: 3 }), 0)
})

test('each line sits by its own font, also after an empty line, whose step is not left in the file', () => {
  // As the engine writes "Big title", an empty line, "small", "last": the browser moves nothing for the empty one.
  const { svg } = finishDesignSvg('<svg xmlns="http://www.w3.org/2000/svg"><text y="60" font-size="30" dominant-baseline="central"><tspan dy="0" x="9">Big title</tspan><tspan dy="39" x="9"/><tspan dy="27" x="9" font-size="10">small</tspan><tspan dy="20" x="9" font-size="20">last</tspan></text></svg>', { measure })
  const text = parse(svg).querySelector('text')
  // (measure: a font's middle is 0.4 of its size above its baseline: 12, 4 and 8)
  assert.equal(text.getAttribute('y'), '72')
  assert.deepEqual([...text.children].map((t) => [t.textContent, Number(t.getAttribute('dy'))]), [['Big title', 0], ['small', 27 + 4 - 12], ['last', 20 + 8 - 4]])
})

test('selected notes only: their lines come along, a line to any other note does not', async () => {
  const both = parse((await designSvg(canvas(), { nodes: ['a', 'b'] }, { engineModule })).svg)
  assert.ok(both.querySelector('[id="Plan the launch to Photo"]'))
  const one = await designSvg(canvas(), { nodes: ['a'], noBackground: true }, { engineModule })
  const root = parse(one.svg)
  assert.equal(root.querySelector('[id="Plan the launch to Photo"]'), null)
  assert.deepEqual([...root.querySelectorAll('text')].map((t) => t.textContent), ['Plan thelaunch'], 'nor the line\'s label')
  assert.equal(root.querySelectorAll('image').length, 0)
  assert.ok(!one.notes.includes(LINES_NOTE))
  assert.equal(document.querySelectorAll('[data-export-never]').length, 0)
})

test('the infographic card\'s design SVG is the same file: slateSvg in designTools mode writes no fonts in', async () => {
  const live = canvas()
  live.svg = () => { throw new Error('the web drawing is not used') }
  const svg = await slateSvg(live, { mode: 'designTools' }, { doc: document, fetcher: async () => { throw new Error('no font is read') } })
  assert.doesNotMatch(svg, /<style|font-face|<pattern/)
  assert.match(svg, /<image /)
})

test('a photo kept at an address is written into the file by the one reader every export has; one that cannot be read is a gray box, and said', async () => {
  const JPG = 'https://files.example/2026/12/22/a.png?x=1&y=2'
  const asked = []
  const pictures = (answer) => createPictures({ inline: async () => engineModule.inlinePictures, base: 'https://app.example/', fetcher: async (url) => { asked.push(url); return answer() }, shrink: async (blob, need) => { asked.push(need); return blob } })
  const file = new Blob([Buffer.from(PNG.split(',')[1], 'base64')], { type: 'image/png' })
  const had = await designSvg(canvas({ photo: JPG.replace('&', '&amp;') }), {}, { engineModule, pictures: pictures(() => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'image/png' }), blob: async () => file })) })
  assert.equal(asked[0], JPG)
  assert.deepEqual([...parse(had.svg).querySelectorAll('image')].map((el) => el.getAttribute('href')), [PNG])
  assert.doesNotMatch(had.notes.join(' '), /could not be/)
  const gone = await designSvg(canvas({ photo: 'https://files.example/gone.png' }), {}, { engineModule, redraw: async (href) => { assert.match(href, /^data:image\/svg/); return `${PNG}#gray` }, pictures: pictures(() => ({ ok: false, status: 404 })) })
  assert.deepEqual([...parse(gone.svg).querySelectorAll('image')].map((el) => el.getAttribute('href')), [`${PNG}#gray`], 'as a PNG, which every tool reads')
  assert.ok(gone.notes.includes('1 picture could not be included. A gray box marks its place.'), gone.notes.join(' | '))
  // canceled while its photos were on their way: no file
  const stop = new AbortController()
  stop.abort()
  await assert.rejects(designSvg(canvas({ photo: 'https://files.example/slow.png' }), { wait: { signal: stop.signal } }, { engineModule }), (error) => error.canceled === true)
})

test('names: any language, no markup, never empty, never twice', () => {
  assert.equal(layerName('  Plan\n the <b>launch</b> url(#x) '), 'Plan the b launch b url x')
  assert.equal(layerName('خطة الإطلاق'), 'خطة الإطلاق')
  assert.equal(layerName('計画を立てる'), '計画を立てる')
  assert.equal(layerName('→ !!'), 'Note')
  assert.ok([...layerName('word '.repeat(50))].length <= 60)
  const g = (name) => `<g sb-layer="${name}"><path d="M0 0H1"/></g>`
  const { svg } = finishDesignSvg(`<svg xmlns="http://www.w3.org/2000/svg">${g('Idea')}${g('Idea')}${g('Idea')}</svg>`, { measure })
  assert.deepEqual([...parse(svg).children].map((el) => el.id), ['Idea', 'Idea 2', 'Idea 3'])
  assert.equal(typeof markLayers({}), 'function')
})

test('what is left out is said in plain words', () => {
  assert.deepEqual(plainNotes(['Fonts are not embedded for design tools; the tool needs: Inter 800, Inter 400 italic, Source Serif 4 400.', 'Paper grain was left out: design tools have no noise filter.', 'Effects on 2 elements were drawn as flat shapes (design tools do not keep SVG filters).', 'CSS with no attribute form was left out: x.'], { missed: 1, gray: 2, lines: true }), [
    'Fonts are named, not included: Inter, Source Serif 4. A tool without one of them uses another.',
    'Paper grain is left out.',
    'Shadows and glows are drawn as plain see-through shapes.',
    'One photo could not be placed and is left out.',
    '2 pictures could not be included. A gray box marks each place.',
    LINES_NOTE,
  ])
  assert.deepEqual(fitBox({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 40, h: 20 }, 'none'), { sx: 4, sy: 2, tx: 0, ty: 0 })
  assert.deepEqual(fitBox({ x: 0, y: 0, w: 10, h: 10 }, { x: 0, y: 0, w: 40, h: 20 }, 'xMidYMid meet'), { sx: 2, sy: 2, tx: 10, ty: 0 })
})

// ─── Artwork, control characters, patterned fills (review of 2026-12-21) ─────
const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')
/** The box of the orange pixels in a drawing, in slate units (the drawing is 800 x 600). */
async function orangeBox(svg) {
  const { data, info } = await sharp(Buffer.from(svg)).flatten({ background: '#ffffff' }).raw().toBuffer({ resolveWithObject: true })
  let box = null
  for (let y = 0; y < info.height; y += 1) for (let x = 0; x < info.width; x += 1) {
    const at = (y * info.width + x) * info.channels
    if (data[at] < 220 || data[at + 1] > 180 || data[at + 1] < 130 || data[at + 2] > 60) continue
    box = box ? [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x + 1), Math.max(box[3], y + 1)] : [x, y, x + 1, y + 1]
  }
  return box
}
// As the engine draws a note's artwork: a sized drawing (what is outside the note is cut) around the art's own viewBox.
const artwork = (width, height, fit, more = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" x="0" y="0" data-sb-artwork=""><svg x="0" y="0" width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="${fit}"><circle cx="50" cy="50" r="45" fill="#f59e0b"/>${more}</svg></svg>`
const page = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600">${inner}</svg>`

test('artwork keeps its size, place and crop: whole, filling, at a corner and stretched', async () => {
  for (const [fit, width, height] of [['xMidYMid meet', 200, 100], ['xMidYMid slice', 260, 100], ['xMinYMax meet', 200, 100], ['none', 200, 100], ['xMaxYMin slice', 100, 240]]) {
    const drawn = page(`<g transform="translate(320 140)">${artwork(width, height, fit)}</g><g transform="translate(20 20)"><rect width="50" height="50" fill="#123456"/></g>`)
    const { svg } = finishDesignSvg(drawn, { measure })
    const [want, got] = [await orangeBox(drawn), await orangeBox(svg)]
    assert.ok(want, fit)
    want.forEach((v, i) => assert.ok(Math.abs(v - got[i]) <= 1, `${fit}: ${got} is not ${want}`))
    const root = parse(svg)
    assert.equal(root.querySelectorAll('svg').length, 0, 'no drawing inside the drawing')
    assert.doesNotMatch(svg, /="100%"/)
  }
})

test('a line width given as a share on the drawing itself is a share of the drawing', async () => {
  const drawn = page('<g transform="translate(50 50)"><svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" x="0" y="0" data-sb-artwork=""><svg x="0" y="0" width="100%" height="100%" viewBox="0 0 1 1" stroke="#f59e0b" stroke-width="5%" stroke-dasharray="50% 0"><circle cx="0.5" cy="0.5" r="0.3" fill="#ffffff"/></svg></svg></g>')
  const { svg } = finishDesignSvg(drawn, { measure })
  assert.deepEqual([parse(svg).querySelector('[stroke-width]').getAttribute('stroke-width'), parse(svg).querySelector('[stroke-dasharray]').getAttribute('stroke-dasharray')], ['0.05', '0.5 0'])
  // a ring 120 across, its line 10 wide
  assert.deepEqual(await orangeBox(svg), [85, 85, 215, 215])
})

test('artwork on a note, through the engine\'s own export; its colors, set on the drawing, stay on its parts', async () => {
  const c = canvas()
  document.getElementById('gb').innerHTML = artwork(300, 150, 'xMidYMid slice').replace('<circle cx="50" cy="50" r="45" fill="#f59e0b"/>', '<g fill="#f59e0b"><path d="M0 0H100V100H0Z"/></g>').replace('data-sb-artwork=""', 'data-sb-artwork="" fill-rule="evenodd"')
  const { svg } = await designSvg(c, {}, { engineModule })
  const root = parse(svg)
  const path = [...root.querySelectorAll('path')].find((el) => el.closest('[fill="#f59e0b"]'))
  assert.ok(path, 'the art is there')
  assert.ok(path.closest('[clip-path]'), 'cut to its note')
  assert.ok(path.closest('[fill-rule="evenodd"]'), 'what the drawing set still holds')
  assert.equal(root.querySelectorAll('svg').length, 0)
  const [vx, vy] = root.getAttribute('viewBox').split(/\s+/).map(Number)
  const [x1, y1, x2, y2] = await orangeBox(svg)
  const scale = (await sharp(Buffer.from(svg)).metadata()).width / Number(root.getAttribute('viewBox').split(/\s+/)[2])
  assert.deepEqual([x1 / scale + vx, y1 / scale + vy, x2 / scale + vx, y2 / scale + vy].map(Math.round), [400, 0, 700, 150])
})

test('a control character in a note (PowerPoint\'s soft line break) is dropped, never fatal; the web SVG and the PNG drawn from it too', async () => {
  const c = canvas()
  document.querySelector('#ga tspan').textContent = 'Plan\u000bthe\u0007'
  const root = parse((await designSvg(c, {}, { engineModule })).svg)
  assert.equal(root.localName, 'svg')
  assert.ok([...root.querySelectorAll('text')].some((t) => t.textContent === 'Plan thelaunch'))
  const live = { ...canvas(), svg: () => '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><text>a\u000bb\u0007&#11;\ud83d</text></svg>' }
  const web = await slateSvg(live, {}, { doc: document, fetcher: async () => { throw new Error('no font is read') } })
  assert.equal(parse(web).textContent, 'a b ')
  await assert.doesNotReject(sharp(Buffer.from(web)).png().toBuffer())
})

test('a patterned fill with no photo in it is drawn in one color, and said; no pattern is left', () => {
  const { svg, flat } = finishDesignSvg(page('<defs><pattern id="dots" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="#fde68a"/><circle cx="4" cy="4" r="1" fill="#111111"/></pattern></defs><rect width="50" height="50" fill="url(#dots)"/>'), { measure })
  assert.doesNotMatch(svg, /<pattern|url\(#dots/)
  assert.match(svg, /fill="#fde68a"/)
  assert.ok(flat)
  assert.ok(plainNotes([], { flat }).includes('Patterned fills are drawn in one color.'))
})

test('a stretched outline written at its real size keeps what its drawing handed down: opacity, color', () => {
  const { svg } = finishDesignSvg('<svg xmlns="http://www.w3.org/2000/svg"><g><svg width="200" height="60" viewBox="0 0 100 60" preserveAspectRatio="none" opacity="0.4" stroke="#0f172a"><path d="M0 0H100V60H0Z" fill="#111" opacity="0.5"/></svg></g></svg>', { measure })
  assert.match(svg, /<path d="M0 0 H200 V60 H0 Z" fill="#111" opacity="0.2" stroke="#0f172a"\/>/)
})

test('a photo drawn in its note\'s own proportions (engine 04f24e8b on) comes out in place, neither stretched nor uncropped', () => {
  // a 200 x 160 note, its outline drawn 100 x 60 and stretched; a 2:1 photo that covers it
  const { svg } = finishDesignSvg(`<svg xmlns="http://www.w3.org/2000/svg"><defs><pattern id="p" width="100%" height="100%" patternUnits="objectBoundingBox" viewBox="0 0 64 51.2" preserveAspectRatio="none"><image x="-19.2" y="0" width="102.4" height="51.2" preserveAspectRatio="none" href="data:image/png;base64,AA"/></pattern></defs><g><svg width="200" height="160" viewBox="0 0 100 60" preserveAspectRatio="none"><path d="M0 0H100V60H0Z" fill="url(#p)"/></svg></g></svg>`, { measure })
  assert.match(svg, /<image x="-60" y="0" width="320" height="160"/)
  assert.match(svg, /<clipPath id="sb-photo-1"><path d="M0 0 H200 V160 H0 Z"/)
})

test('a WebP, GIF or SVG photo and one a phone stored sideways are written again for tools that cannot read them; a PNG and an upright JPEG are not', async () => {
  const photo = sharp({ create: { width: 60, height: 30, channels: 3, background: '#7dd3fc' } })
  const data = async (type, made) => `data:image/${type};base64,${(await made.toBuffer()).toString('base64')}`
  const png = await data('png', photo.clone().png())
  const upright = await data('jpeg', photo.clone().jpeg())
  const odd = [await data('webp', photo.clone().webp()), await data('gif', photo.clone().gif()), await data('jpeg', photo.clone().jpeg().withMetadata({ orientation: 6 })), 'data:image/svg+xml,%3Csvg/%3E']
  const page = (...hrefs) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink">${hrefs.map((href) => `<image width="60" height="30" xlink:href="${href}"/>`).join('')}</svg>`
  const asked = []
  const redraw = async (href, size) => { asked.push([href, size]); return png }
  const { svg, odd: left } = await picturesForAll(page(png, upright, ...odd, odd[0]), { redraw })
  assert.deepEqual(asked, odd.map((href) => [href, { width: 60, height: 30 }]), 'each once, however many notes show it')
  assert.equal(left, 0)
  assert.doesNotMatch(svg, /image\/(webp|gif|svg)/)
  assert.equal(svg.split(png).length - 1, 6)
  assert.ok(svg.includes(upright))
  // one that cannot be drawn stays as it was, and the card says so
  const kept = await picturesForAll(page(odd[0]), { redraw: async () => { throw new Error('no') } })
  assert.equal(kept.odd, 1)
  assert.ok(kept.svg.includes(odd[0]))
  assert.deepEqual(plainNotes([], { odd: 1 }), ['One picture is of a kind that some tools leave out.'])
})

// ─── What a drawing does to itself as a whole (third review of 2026-12-21) ─────

const PURPLE = '<rect width="100" height="100" fill="#7c3aed"/>'
const drawnArt = (attrs, inner, [width, height, fit] = [260, 120, 'xMidYMid meet']) => page(`<g transform="translate(60 50)" data-node-id="n"><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" x="0" y="0" data-sb-artwork=""><svg ${attrs} x="0" y="0" width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="${fit}">${inner}</svg></svg></g>`)
const COLORS = { purple: [124, 58, 237], red: [220, 38, 38], white: [255, 255, 255], 'faint purple': [203, 176, 248], 'half purple': [190, 157, 246], 'pale red': [234, 125, 125], gray: null }

test('artwork\'s own clip, mask, filter, turn and opacity, and the edge of a drawing inside it, look as on the canvas', async () => {
  const CIRCLE = '<clipPath id="k"><circle cx="50" cy="50" r="40"/></clipPath>'
  const round = { purple: [[50, 50], [50, 15]], white: [[50, 5], [5, 50], [15, 15]] }
  // What Chromium draws for each on the canvas, at points of the art (100 x 100); px: at points of its note instead.
  const cases = {
    clip: ['clip-path="url(#k)"', CIRCLE + PURPLE, round],
    'clip in shares of the art': ['clip-path="url(#k)"', `<clipPath id="k" clipPathUnits="objectBoundingBox"><circle cx="0.5" cy="0.5" r="0.4"/></clipPath>${PURPLE}`, round],
    mask: ['mask="url(#k)"', `<mask id="k"><circle cx="50" cy="50" r="30" fill="#fff"/></mask>${PURPLE}`, { purple: [[50, 50], [50, 25]], white: [[50, 10], [10, 50]] }],
    filter: ['filter="url(#k)"', `<filter id="k"><feColorMatrix type="saturate" values="0"/></filter>${PURPLE}`, { gray: [[50, 50], [5, 95]] }],
    opacity: ['opacity="0.4"', PURPLE, { 'faint purple': [[50, 50], [5, 95]] }],
    move: ['transform="translate(20 10)"', PURPLE, { purple: [[95, 60], [205, 60], [150, 115]], white: [[80, 60], [215, 60], [150, 5]] }, 'px'],
    turn: ['transform="rotate(20 50 50)"', PURPLE, { purple: [[110, 30], [75, 60]], white: [[180, 20], [60, 60], [75, 5]] }, 'px'],
    'all together': ['clip-path="url(#k)" transform="translate(10 5)" opacity="0.5"', CIRCLE + PURPLE, { 'half purple': [[140, 65], [96, 65], [140, 22]], white: [[88, 65], [140, 12]] }, 'px'],
    'a drawing inside': ['', '<svg x="10" y="10" width="40" height="40" viewBox="0 0 20 20"><circle cx="10" cy="10" r="18" fill="#dc2626"/></svg>', { red: [[30, 30], [12, 12], [48, 30]], white: [[55, 30], [30, 55], [6, 30]] }],
    'a drawing inside, filling its box': ['', '<svg x="10" y="10" width="60" height="30" viewBox="0 0 20 20" preserveAspectRatio="xMidYMid slice"><rect x="-10" y="4" width="60" height="8" fill="#dc2626"/></svg>', { red: [[12, 20], [68, 20], [40, 12]], white: [[6, 20], [75, 20], [40, 8], [40, 35]] }],
    'a drawing inside with its own clip': ['', '<clipPath id="k"><circle cx="10" cy="10" r="6"/></clipPath><svg x="10" y="10" width="40" height="40" viewBox="0 0 20 20" clip-path="url(#k)" opacity="0.6"><rect width="20" height="20" fill="#dc2626"/></svg>', { 'pale red': [[30, 30], [30, 20]], white: [[30, 14], [14, 14]] }],
  }
  for (const [name, [attrs, inner, wanted, px]] of Object.entries(cases)) for (const [box, sx, tx] of px ? [[[260, 120, 'xMidYMid meet'], 1, 0]] : [[[260, 120, 'xMidYMid meet'], 1.2, 70], [[200, 120, 'none'], 2, 0]]) {
    const { svg } = finishDesignSvg(drawnArt(attrs, inner, box), { measure })
    assert.equal(parse(svg).querySelectorAll('svg').length, 0, name)
    const { data, info } = await sharp(Buffer.from(svg)).flatten({ background: '#ffffff' }).raw().toBuffer({ resolveWithObject: true })
    for (const [color, points] of Object.entries(wanted)) for (const [x, y] of points) {
      const at = (Math.round(50 + y * (px ? 1 : 1.2)) * info.width + Math.round(60 + tx + x * sx)) * info.channels
      const got = [...data.subarray(at, at + 3)]
      const right = COLORS[color] ? COLORS[color].every((v, i) => Math.abs(v - got[i]) <= 6) : Math.max(...got) - Math.min(...got) <= 3 && got[0] < 200
      assert.ok(right, `${name}, ${box}: ${got} at ${x}, ${y}, not ${color}`)
    }
  }
})

test('artwork\'s own filter comes through the engine\'s export, and is said; the live drawing is left as it was', async () => {
  const c = canvas()
  const art = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150" x="0" y="0" data-sb-artwork=""><svg filter="url(#sbart-b-f)" x="0" y="0" width="100%" height="100%" viewBox="0 0 100 100"><g><filter id="sbart-b-f"><feGaussianBlur stdDeviation="3"/></filter></g><circle cx="50" cy="50" r="30" fill="#7c3aed"/><g filter="url(#sbart-b-f)"><path d="M0 0H9V9Z"/></g></svg></svg>'
  document.getElementById('gb').innerHTML = art
  const live = () => [...document.querySelectorAll('#gb *')].map((el) => [el.localName, [...el.attributes].map((a) => `${a.name}=${a.value}`).sort()])
  const was = live()
  const { svg, notes } = await designSvg(c, {}, { engineModule })
  const root = parse(svg)
  assert.equal(root.querySelectorAll('filter').length, 1, 'written once')
  assert.equal(root.querySelectorAll('[filter="url(#sbart-b-f)"]').length, 2)
  assert.doesNotMatch(svg, /sb-effect/)
  assert.ok(notes.includes('Blurs and other effects in artwork are included. Some tools leave them out.'), notes.join(' | '))
  assert.deepEqual(live(), was)
  // Send to Canva takes the file as it is
  const { checkGraphicSvg } = await import('../web/app/server/infographics/export.mjs')
  assert.doesNotThrow(() => checkGraphicSvg(svg))
})
