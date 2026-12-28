// The picture of a slate that leaves the server (server/common/slate-picture.mjs): the agents' exports and files sent to
// other apps look like the canvas. Drawings are in place, words are whole, nothing the
// canvas does not show is drawn, and what is left out is said.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { inkNote, sanitizeArtwork } from '../web/app/node_modules/slateboxjs/dist/operations.mjs'
import { canvasShellBoard, canvasShellBoardHtml } from '../web/app/server/first-load/canvas-shell-board.mjs'
import { SvgRenderError } from '../web/app/server/common/render-svg.mjs'
import { exportDeckFile, exportSlateFile } from '../web/app/server/common/slate-export.mjs'
import { layoutOf, lettersNote, lineSvg, noteSvg, slateSvg, wordSteps } from '../web/app/server/common/slate-export-svg.mjs'
import { noteFont, partsOf } from '../web/app/server/common/note-fonts.mjs'
import { slatePicture, staysInside, PICTURE_LIMITS, VIEW_LIMITS } from '../web/app/server/common/slate-picture.mjs'
import { turns } from '../web/app/server/common/turns.mjs'
import { slateLineLayout } from '../web/app/node_modules/slateboxjs/dist/lines.mjs'
import { slateViewModel, viewModelSteps } from '../web/app/server/mcp/slate-view.mjs'

const sharp = createRequire(new URL('../web/app/package.json', import.meta.url))('sharp')

const note = (id, x, y, o = {}) => ({ options: { id, xPos: x, yPos: y, width: 100, height: 100, text: '', ...o }, relationships: { associations: [] } })
const slateOf = (...nodes) => ({ options: { name: 'Poster' }, nodes })
const FACE = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="#ff0000" data-sb-token-stop="sun"/><stop offset="1" stop-color="#ff0000"/></linearGradient></defs><rect width="10" height="10" fill="url(#g)"/></svg>'
const ART = { fit: 'meet', align: 'xMidYMid', viewBox: [0, 0, 10, 10], tokens: {} }
const drawing = (id, x, y, o = {}) => note(id, x, y, { svgContent: FACE, artwork: ART, backgroundColor: '#ffffff', borderWidth: 2, text: 'hidden', ...o })
const pixels = async (picture) => {
  const { data, info } = await sharp(Buffer.from((await exportSlateFile(picture, { format: 'png', scale: 1 })).bytes)).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return (x, y) => [...data.subarray((y * info.width + x) * 3, (y * info.width + x) * 3 + 3)]
}

test('a drawing is drawn in place: its size, its turn, its colors, and the order the slate holds it in', async () => {
  const slate = slateOf(
    note('page', 0, 0, { width: 400, height: 300, backgroundColor: '#0000ff', borderWidth: 0 }),
    drawing('low', 50, 50),
    drawing('high', 100, 50, { artwork: { ...ART, tokens: { sun: '#00ff00' } }, rotate: { rotationAngle: 30 } }),
    note('over', 60, 60, { width: 20, height: 20, backgroundColor: '#ffffff', borderWidth: 0 }),
  )
  const picture = await slatePicture(slate)
  assert.equal(picture.warnings, undefined)
  const svg = slateSvg(picture)
  assert.deepEqual([...svg.matchAll(/data-note="([^"]+)"/g)].map((m) => m[1]), ['page', 'low', 'high', 'over'])
  assert.match(svg, /<g transform="rotate\(30 150 100\)" data-note="high"><svg x="100" y="50" width="100" height="100"[^>]* viewBox="0 0 10 10" preserveAspectRatio="xMidYMid meet"/)
  // each drawing's parts are its own: two drawings that name a part alike do not take each other's colors
  const ids = [...svg.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
  assert.equal(new Set(ids).size, ids.length)
  for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) assert.ok(ids.includes(id), id)
  // a drawing's note has no words, fill or border of its own
  assert.doesNotMatch(noteSvg(picture.nodes[1]).svg, /#ffffff|<path/)
  const at = await pixels(picture) // 40 px of margin
  assert.deepEqual(at(40 + 55, 40 + 140), [255, 0, 0])
  assert.deepEqual(at(40 + 70, 40 + 70), [255, 255, 255], 'the note after it is over it')
  const [r, g] = at(40 + 125, 40 + 100)
  assert.ok(g > 100 && r < 200, `its own color: ${at(165, 140)}`)
  assert.deepEqual(at(40 + 300, 40 + 200), [0, 0, 255])
})

test('a drawing goes out only as the shared cleaner writes it; one it refuses is left out and said', async () => {
  const bad = {
    script: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><script>alert(1)</script></svg>',
    handler: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9" onload="alert(1)"><rect width="9" height="9"/></svg>',
    outside: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><image href="https://evil.example/p.png" width="9" height="9"/></svg>',
    fill: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" fill="url(https://evil.example/x)"/></svg>',
    foreign: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><foreignObject><b>x</b></foreignObject></svg>',
    broken: '<svg viewBox="0 0 9 9"><rect',
  }
  for (const svg of Object.values(bad)) assert.equal(sanitizeArtwork(svg).ok, false)
  const slate = slateOf(...Object.entries(bad).map(([id, svgContent], i) => drawing(id, i * 120, 0, { svgContent })),
    ...Object.entries(bad).map(([id, svgContent], i) => note(`old-${id}`, i * 120, 200, { svgContent })), drawing('good', 0, 400))
  for (const limits of [PICTURE_LIMITS, VIEW_LIMITS]) {
    const picture = await slatePicture(slate, limits)
    assert.deepEqual(picture.nodes.filter((n) => n.drawing).map((n) => n.id), ['good'])
    assert.deepEqual(picture.warnings, ["12 drawings are left out: only a drawing that passes Slatebox's safety check is sent."])
    for (const out of [slateSvg(picture), JSON.stringify(picture)]) assert.doesNotMatch(out, /evil|alert|onload|foreignObject|<script/i)
  }
  const made = await exportSlateFile(await slatePicture(slate), { format: 'svg' })
  assert.match(String(made.warnings), /12 drawings are left out/)
  // the only addresses in the file are SVG's own names
  assert.deepEqual([...new Set(new TextDecoder().decode(made.bytes).match(/https?:[^"]+/g))], ['http://www.w3.org/2000/svg'])
})

test('a record the canvas cannot read draws nothing; an older icon fills its note', async () => {
  const picture = await slatePicture(slateOf(
    drawing('unread', 0, 0, { artwork: { fit: 'meet' } }),
    note('icon', 200, 0, { width: 200, svgContent: '<path d="M4 4h16v10H4z" fill="#ff0000"/>' }),
  ))
  assert.equal(picture.nodes[0].drawing, undefined)
  assert.match(picture.nodes[1].drawing, /viewBox="4 4 16 10" preserveAspectRatio="none"/)
  const at = await pixels(picture)
  for (const [x, y] of [[245, 45], [435, 135]]) assert.deepEqual(at(x, y), [255, 0, 0])
  assert.match(picture.warnings[0], /^1 drawing is left out/)
})

test('the canvas\'s own words: every note breaks, grows and measures as Chromium drew it', async () => {
  const { slate, canvas } = JSON.parse(readFileSync(new URL('./fixtures/slate-picture/canvas-words.json', import.meta.url), 'utf8'))
  const picture = await slatePicture(slate)
  assert.ok(canvas.length > 20)
  for (const real of canvas) {
    const drawn = picture.nodes.find((n) => n.id === real.id)
    const laid = layoutOf(drawn)
    assert.deepEqual(laid.lines.map((line) => line.text), real.lines, real.id)
    assert.ok(Math.abs(drawn.h - real.height) <= 1, `${real.id}: ${drawn.h} tall, ${real.height} on the canvas`)
    const width = Math.max(...laid.lines.map((line) => line.width))
    assert.ok(Math.abs(width - real.width) <= Math.max(3, real.width * 0.05), `${real.id}: ${width} wide, ${real.width} on the canvas`)
  }
})

test('weight, case, spacing and a see-through box are the canvas\'s; what it does not show is not drawn', async () => {
  const picture = await slatePicture(slateOf(
    note('words', 0, 0, { width: 300, text: 'Only words here', opacity: 0, borderWidth: 1, backgroundColor: '#ffffff' }),
    note('frame', 0, 200, { width: 300, backgroundColor: 'transparent', borderWidth: 0 }),
    note('clear', 0, 400, { width: 300, backgroundColor: 'none', borderOpacity: 0, borderWidth: 3 }),
    note('loud', 0, 600, { width: 300, text: 'side b', textTransform: 'uppercase', fontFamily: 'Manrope', fontWeight: 800, letterSpacing: 0.1, borderWidth: 0 }),
    note('light', 0, 800, { width: 300, text: 'side b', textTransform: 'uppercase', fontFamily: 'Manrope', fontWeight: 300, letterSpacing: 0.1, borderWidth: 0 }),
    note('faded', 0, 1000, { width: 300, text: 'Read me', opacity: 0.3 }),
  ))
  const [words, frame, clear, loud, light, faded] = picture.nodes.map((n) => noteSvg(n).svg)
  assert.match(words, /^<g data-note="words"><path d="M/)
  assert.doesNotMatch(words, /<rect|opacity/)
  assert.equal(frame, '<g data-note="frame"></g>')
  assert.equal(clear, '<g data-note="clear"></g>')
  assert.deepEqual(layoutOf(picture.nodes[3]).lines.map((l) => l.text), ['SIDE B'])
  assert.notEqual(loud.match(/ d="([^"]+)"/)[1], light.match(/ d="([^"]+)"/)[1], 'each weight has its own letters')
  assert.ok(layoutOf(picture.nodes[3]).lines[0].width > layoutOf(picture.nodes[4]).lines[0].width + 2)
  assert.match(faded, /<g opacity="0.3"><rect[\s\S]*<\/svg><\/g><path d="M/, 'the box is faded, its words are not')
  // in the file, no word is cut
  assert.doesNotMatch(slateSvg(picture), /…/)
})

test('one limit of size: what is past it is left out and said, and the smaller drawings after it still come', async () => {
  const big = FACE.replace('<rect', `<path d="M0 0${'l1 1'.repeat(5000)}"/><rect`)
  const nodes = Array.from({ length: 6 }, (_, i) => drawing(`d${i}`, i * 110, 0, i === 2 ? { svgContent: big } : {}))
  const picture = await slatePicture(slateOf(...nodes), { ...PICTURE_LIMITS, drawings: 8000 })
  assert.deepEqual(picture.nodes.filter((n) => n.drawing).map((n) => n.id), ['d0', 'd1', 'd3', 'd4', 'd5'])
  assert.match(picture.warnings[0], /^1 drawing is left out: together the drawings are more than this picture can carry\. Download from the slate/)
  assert.ok(picture.nodes.reduce((sum, n) => sum + (n.drawing?.length || 0), 0) <= 8000)
  const wordy = await slatePicture(slateOf(note('a', 0, 0, { text: 'word '.repeat(100) }), note('b', 200, 0, { text: 'word '.repeat(100) })), { ...PICTURE_LIMITS, words: 600 })
  assert.deepEqual(wordy.warnings, ['The words of 1 note are left out: the slate holds more words than one picture can carry.'])
})

test('a drawing that comes to more than a slate draws at once is left out of its picture too, as it is not stored', async () => {
  const painted = (shapes, times) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><pattern id="p" width="10" height="10" patternUnits="userSpaceOnUse">${'<rect width="1" height="1"/>'.repeat(shapes)}</pattern></defs>${'<rect fill="url(#p)" width="9" height="9"/>'.repeat(times)}</svg>`
  const picture = await slatePicture(slateOf(drawing('few', 0, 0, { svgContent: painted(20, 30) }), drawing('many', 110, 0, { svgContent: painted(200, 300) })))
  assert.deepEqual(picture.nodes.map((n) => Boolean(n.drawing)), [true, false])
  assert.match(picture.warnings[0], /^1 drawing is left out: together the drawings are more than this picture can carry\./)
})

test('one limit of time: cleaning stops when it is spent; the work gives way every few milliseconds', async () => {
  // every look at the clock is 400 ms later
  let clock = 0
  const nodes = Array.from({ length: 20 }, (_, i) => drawing(`d${i}`, i * 110, 0))
  const picture = await slatePicture(slateOf(...nodes), PICTURE_LIMITS, { now: () => (clock += 400) })
  const drawn = picture.nodes.filter((n) => n.drawing).length
  assert.ok(drawn > 0 && drawn < 10, String(drawn))
  assert.match(picture.warnings[0], /drawings are left out: together/)
  // a turn ends once it has run its time, never before
  let now = 0
  let other = 0
  const pause = turns({ ms: 20, now: () => now })
  const count = () => { other += 1 }
  setImmediate(count)
  await pause()
  assert.equal(other, 0)
  now = 25
  await pause()
  assert.equal(other, 1, 'others ran between')
})

test('a slate of many words holds each letter once and draws the same', async () => {
  const text = 'Plan the week with the whole team, then share it. '.repeat(3)
  const nodes = Array.from({ length: 80 }, (_, i) => note(`n${i}`, (i % 10) * 220, Math.floor(i / 10) * 200, { width: 200, height: 160, text, borderWidth: 0 }))
  const many = await slatePicture(slateOf(...nodes))
  const svg = slateSvg(many)
  assert.ok(svg.length < 80 * text.length * 90, `${svg.length} characters`)
  assert.equal(svg, slateSvg(await slatePicture(slateOf(...nodes))), 'the same bytes every time')
  const one = await pixels(await slatePicture(slateOf(nodes[0])))
  const all = await pixels(many)
  let off = 0
  for (let x = 40; x < 240; x += 1) for (let y = 40; y < 200; y += 3) if (Math.abs(one(x, y)[0] - all(x, y)[0]) > 48) off += 1
  assert.ok(off < 30, `${off} points differ`)
})

test('the plain view keeps its shape: a plain note says nothing new, and no drawing is in it', () => {
  const [plain, art, styled] = slateViewModel(slateOf(note('a', 0, 0, { text: 'Hi', fontWeight: 'bold' }), drawing('b', 200, 0), note('c', 400, 0, { letterSpacing: 0.1, elevation: 'e2', fillGradient: { type: 'linear', angle: 0, stops: [{ offset: 0, color: '#f00' }, { offset: 1, color: '#00f' }] } }))).nodes
  const keys = ['id', 'x', 'y', 'w', 'h', 'text', 'shape', 'path', 'fill', 'stroke', 'strokeWidth', 'dash', 'color', 'fontSize', 'fontFamily', 'bold', 'italic', 'alignX', 'alignY', 'rotate', 'opacity', 'borderOpacity', 'textOpacity', 'picture', 'under']
  assert.deepEqual(Object.keys(plain), keys)
  assert.deepEqual([Object.keys(art).filter((key) => key !== 'drawing'), art.drawing], [keys, true], 'only that it holds one')
  assert.deepEqual(Object.keys(styled), keys, 'nor what the pages in a conversation do not read')
})

test('the first paint of a public slate leaves a drawing\'s place empty, draws nothing unseen, and is no larger', () => {
  const slate = (nodes) => ({ options: { isPublic: true, isPrivate: false }, nodes })
  const words = note('t', 0, 0, { width: 300, text: 'side by side', textTransform: 'uppercase', borderOpacity: 0, borderWidth: 2 })
  const board = canvasShellBoard(slate([words, note('art', 0, 200, { artwork: { fit: 'meet' } }), note('hold', 0, 400, { backgroundColor: 'transparent', borderWidth: 0 })]))
  assert.deepEqual(board.notes.map((n) => [n.text, n.strokeWidth]), [['SIDE BY SIDE', 0]])
  assert.equal(board.h, 500 + 2 * (board.notes[0].y), 'the place it frames is the whole slate\'s')
  const html = canvasShellBoardHtml(board)
  assert.equal((html.match(/class="sb-n"/g) || []).length, 1)
})

test('a drawing\'s parts are found however it names them; a color it does not allow, or no record of colors, draws nothing, as on the canvas', async () => {
  const quoted = (quote) => FACE.replace('fill="url(#g)"', quote === '"' ? `fill='url("#g")'` : `fill="url(${quote}#g${quote})"`)
  const picture = await slatePicture(slateOf(
    drawing('plain', 0, 0), drawing('double', 150, 0, { svgContent: quoted('"') }), drawing('single', 300, 0, { svgContent: quoted("'") }),
    drawing('word', 450, 0, { artwork: { ...ART, tokens: { sun: 'rgb(0, 0, 255)' } } }),
    drawing('bad', 600, 0, { artwork: { ...ART, tokens: { sun: 'url(https://evil.example/x)' } } }),
    drawing('none', 750, 0, { artwork: { ...ART, tokens: undefined } }),
  ))
  const at = await pixels(picture)
  for (const x of [0, 150, 300]) assert.deepEqual(at(40 + x + 50, 90), [255, 0, 0], `at ${x}`)
  assert.ok(at(40 + 455, 90)[2] > 200, 'a color said another way is painted too')
  for (const x of [600, 750]) assert.deepEqual(at(40 + x + 50, 90), [255, 255, 255], `at ${x}`)
  assert.match(picture.warnings[0], /^2 drawings are left out/)
})

test('characters a file cannot hold do not end an export, wherever they stand', async () => {
  const odd = [...Array.from({ length: 32 }, (_, i) => String.fromCharCode(i)), '\u007f', '\uffff', '\ufffe', '\ud83d']
  const slate = { options: { name: 'My\u0002 plan' }, nodes: [
    ...odd.map((ch, i) => note(`n${i}${ch}`, (i % 8) * 120, Math.floor(i / 8) * 120, { text: `a${ch}b` })),
    drawing('art', 0, 800, { svgContent: FACE.replace('<defs>', '<title>A\u0003 face</title><defs>') }),
  ] }
  slate.nodes[0].relationships.associations.push({ id: 'l\u0004', parentId: 'n0\u0000', childId: 'n1\u0001', label: 'then\u0005 日' })
  const picture = await slatePicture(slate)
  for (const format of ['png', 'pdf']) assert.ok((await exportSlateFile(picture, { format, scale: 1 })).bytes.length > 100)
  const text = (ch) => layoutOf(picture.nodes[odd.indexOf(ch)]).lines.map((line) => line.text)
  assert.deepEqual([text('\u001f'), text('\u000b'), text('\n')], [['ab'], ['a b'], ['a', 'b']], 'gone; a slide\'s line break is a space; a new line stays')
})

test('letters no font for exports holds are said, and drawn in one piece where the note has them', async () => {
  const wide = { width: 400, fontSize: 28, borderWidth: 0 }
  const slate = slateOf(
    note('hebrew', 0, 0, { ...wide, text: 'שלום לכולם 2026' }), note('left', 0, 150, { ...wide, text: 'مهرجان الخريف', textXAlign: 'left' }),
    note('right', 0, 300, { ...wide, text: 'שלום Acme', textXAlign: 'right', fontWeight: 'bold', fontFamily: 'Lora' }), note('korean', 0, 450, { ...wide, text: '안녕하세요 세계' }),
    note('mixed', 0, 600, { ...wide, text: 'Launch 🚀 party' }), note('hindi', 0, 750, { ...wide, text: 'नमस्ते दुनिया' }),
    note('quiet', 0, 900, { ...wide, text: 'co\u00adoperate\u200b now\ufeff' }),
  )
  const picture = await slatePicture(slate)
  const runs = Object.fromEntries(picture.nodes.map((n) => [n.id, [...noteSvg(n).svg.matchAll(/<text ([^>]*)>([^<]*)</g)].map((m) => [m[2], m[1]])]))
  // right to left: the whole line is one run, so its words keep their order; it is set by the side the note is aligned to
  assert.equal(runs.hebrew[0][0], 'שלום לכולם 2026')
  assert.match(runs.hebrew[0][1], /^x="200" [^>]*text-anchor="middle"/)
  assert.equal(runs.left[0][0], 'مهرجان الخريف')
  assert.match(runs.left[0][1], /^x="5" (?!.*text-anchor)/)
  assert.match(runs.right[0][1], /^x="395" .*text-anchor="end" font-family="&#39;Lora&#39;, sans-serif" .*font-weight="700"/)
  assert.deepEqual(runs.korean.map(([text]) => text), ['안녕하세요 세계'])
  // an emoji among plain words: only it is text, in the middle of its place
  assert.deepEqual(runs.mixed.map(([text]) => text), ['🚀'])
  assert.match(noteSvg(picture.nodes[4]).svg, /<path d="M/)
  // a bundled font holds Hindi; a sign that shows nothing is nothing
  assert.deepEqual([runs.hindi, runs.quiet], [[], []])
  assert.equal(picture.warnings, undefined, 'a file says it, by the fonts it is drawn with')
  assert.equal(picture.lacking.notes.length, 5)
  assert.match(await lettersNote(picture, { letters: async () => () => false }), /^5 notes have letters or emoji that the fonts for exports do not hold \(ש ל .* and more\)\. They can look different or show as empty boxes\. Download from the slate/)
  assert.equal(await lettersNote(picture, { letters: async () => () => true }), null, 'a server that holds them all has nothing to say')
  assert.match((await exportSlateFile(picture, { format: 'svg' })).warnings.join(' '), /5 notes have letters .* An SVG keeps them as text/)
  // a view is drawn by the fonts of whoever looks at it
  assert.equal((await slatePicture(slate, VIEW_LIMITS)).lacking, undefined)
  // a line's label
  const [a, b] = [note('a', 0, 0), note('b', 400, 0)]
  a.relationships.associations.push({ id: 'l', parentId: 'a', childId: 'b', label: '次へ' })
  const labeled = await slatePicture(slateOf(a, b))
  assert.match(await lettersNote(labeled, { svg: true }), /^1 line label has letters/)
  assert.match(slateSvg(labeled), /<text [^>]*text-anchor="middle"[^>]*>次へ</)
})

test('a gradient fill, a cut text and shadows: drawn, or said', async () => {
  const picture = await slatePicture(slateOf(
    note('g', 0, 0, { borderWidth: 0, fillGradient: { type: 'linear', angle: 0, stops: [{ offset: 0, color: '#ff0000' }, { offset: 1, color: '#0000ff' }] } }),
    note('long', 200, 0, { text: 'word '.repeat(30) }), note('up', 400, 0, { elevation: 'e2' }), note('lit', 600, 0, { glow: { color: '#ff0', size: 8 } }),
  ), { ...PICTURE_LIMITS, text: 100 })
  const at = await pixels(picture)
  const [left, right] = [at(44, 90), at(136, 90)]
  assert.ok(left[0] > 200 && left[2] < 60 && right[2] > 200 && right[0] < 60, `${left} to ${right}`)
  assert.deepEqual(picture.warnings, [
    '1 note has more words than a picture holds: the first 100 letters are drawn.',
    'Effects such as shadows, glows and blur are left out (2 notes).',
  ])
})

const stroke = (id, x, y, points, o = {}) => {
  const ring = Array.from({ length: points }, (_, i) => { const a = (i / points) * Math.PI * 2; return [150 + 130 * Math.cos(a), 100 + 80 * Math.sin(a), 0.5] })
  return note(id, x, y, { ...inkNote({ tool: 'pen', color: '#d32f2f', size: 4, points: ring }).options, x, y, ...o })
}
test('a pen stroke is drawn as the line it is, however many points it has; one past the limit is left out and said, never a filled box', async () => {
  const under = note('n', 60, 30, { width: 150, height: 100, backgroundColor: '#ffffff', borderWidth: 0 })
  for (const points of [220, 2000]) {
    const slate = slateOf(under, stroke('ink', 0, 0, points))
    assert.ok(slate.nodes[1].options.vectorPath.length > 8000)
    const picture = await slatePicture(slate)
    const at = await pixels(picture)
    assert.deepEqual(at(40 + 130, 40 + 80), [255, 255, 255], `${points} points: what it is drawn around stays in sight`)
    assert.ok(at(40 + 1, 40 + 82)[0] > 180 && at(40 + 1, 40 + 82)[1] < 120, `${points} points: the stroke itself is there`)
    assert.equal(picture.warnings, undefined)
    // the pages outside apps draw are sent what they always were: no outline this long
    assert.equal(slateViewModel(slate, { own: true }).nodes[1].path, slate.nodes[1].options.vectorPath)
    assert.equal(slateViewModel(slate).nodes[1].path, null)
  }
  const slate = slateOf(under, stroke('ink', 0, 0, 220), stroke('more', 400, 0, 220))
  const size = slate.nodes[1].options.vectorPath.length
  const picture = await slatePicture(slate, { ...PICTURE_LIMITS, outlines: size + 10 })
  assert.deepEqual(picture.nodes.map((n) => Boolean(n.path)), [false, true, false])
  assert.doesNotMatch(noteSvg(picture.nodes[2]).svg, /<rect|<path/)
  assert.deepEqual(picture.warnings, ['1 pen stroke or shape is left out: its outline is more than this picture can carry. Download from the slate in Slatebox to keep it.'])
  const view = slateViewModel(slate, { own: true, outlines: 0 }).nodes[1]
  assert.deepEqual([view.path, view.fill, view.stroke, view.strokeWidth], [null, 'none', 'none', 0])
})

test('a drawing’s references stay inside it: one that names anything else is left out and said', async () => {
  const home = 'https://pics.example.com/a'
  const inner = (attribute) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><defs><linearGradient id="g"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient></defs><rect width="9" height="9" ${attribute}/></svg>`
  const ways = [`url(${home})`, `u\\72l(${home})`, `\\75rl('${home}')`, `ur/**/l(${home})`, `&#117;rl(${home})`, `image-set('${home}' 1x)`, `src('${home}')`]
  const slates = ['fill', 'stroke', 'mask', 'clip-path'].flatMap((name) => ways.map((way) => inner(`${name}="${way}"`)))
  const picture = await slatePicture(slateOf(...slates.map((svgContent, i) => drawing(`d${i}`, i * 110, 0, { svgContent }))))
  assert.deepEqual(picture.nodes.filter((n) => n.drawing).map((n) => n.id), [])
  assert.doesNotMatch(slateSvg(picture), /pics\.example/)
  assert.match(picture.warnings[0], /^28 drawings are left out/)
  const own = await slatePicture(slateOf(drawing('a', 0, 0, { svgContent: inner('fill="url(#g)"') }), drawing('b', 200, 0, { svgContent: inner(`fill="url('#g')"`) })))
  assert.ok(own.nodes.every((n) => n.drawing))
})

test('the second look at a drawing refuses what reaches outside it by itself, whatever the first let by', () => {
  const home = 'https://pics.example.com/a'
  const rect = (attributes) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="9" height="9" ${attributes}/></svg>`
  for (const own of ['fill="#c00"', 'fill="url(#g)"', `fill="url('#g')"`, 'mask="url( &quot;#g&quot; )"', `aria-label="see ${home}"`]) assert.equal(staysInside(rect(own)), true, own)
  assert.equal(staysInside('<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"><use href="#a"/><use xlink:href="&#35;a"/></svg>'), true)
  const ways = [`url(${home})`, `url('${home}')`, `URL(${home})`, `u\\72l(${home})`, `ur/**/l(${home})`, `&#117;rl(${home})`, `&#x75;rl&lpar;${home}&rpar;`, `url(#g) url(${home})`, `image-set('${home}' 1x)`, `-webkit-image-set('${home}' 1x)`, `src('${home}')`, `image('${home}')`, `cross-fade(${home})`, 'element(#page)']
  for (const way of ways) for (const name of ['fill', 'filter', 'style', 'cursor', 'data-x']) assert.equal(staysInside(rect(`${name}="${way}"`)), false, `${name} ${way}`)
  for (const more of [`href="${home}"`, `xlink:href="${home}"`, 'href="javascript:0"', 'href="&#104;ttps://pics.example.com"', 'href="data:image/png;base64,AA"', 'src="x"', `xml:base="${home}"`, "href='//pics.example.com'"]) assert.equal(staysInside(rect(more)), false, more)
  for (const long of ['.', 'a', 'a ', 'a:', '-', ' ']) {
    const from = performance.now()
    assert.equal(staysInside(rect(`${long.repeat(60000)} fill="#c00"`)), true)
    assert.equal(staysInside(rect(`${long.repeat(60000)} src="x"`)), false)
    assert.ok(performance.now() - from < 1000, `${long}: ${Math.round(performance.now() - from)} ms`)
  }
  for (const tag of ['style', 'script', 'foreignObject', 'iframe', 'animate', 'animateTransform', 'set', 'svg:script', 'STYLE']) assert.equal(staysInside(`<svg><${tag}>x</${tag}></svg>`), false, tag)
  // and it is asked about every drawing the first one passed
  assert.match(readFileSync(new URL('../web/app/server/common/slate-picture.mjs', import.meta.url), 'utf8'), /made\?\.ok && staysInside\(made\.svg\) \?/)
})

test('the canvas behind the notes: its gradient and glows are drawn, its picture and grain are said', async () => {
  const behind = async (containerStyle, more) => slatePicture({ ...slateOf(note('n', 0, 0, { backgroundColor: 'transparent', borderWidth: 0, text: '' }), note('m', 300, 100, { backgroundColor: 'transparent', borderWidth: 0 })), options: { name: 'P', containerStyle: { backgroundColor: '#ffffff', ...containerStyle } } }, { ...PICTURE_LIMITS, ...more })
  const across = await behind({ backgroundColorAsGradient: true, backgroundGradientType: 'linear', backgroundGradientAngle: 90, backgroundGradientColors: ['#ff0000', '#0000ff'] })
  let at = await pixels(across)
  assert.ok(at(3, 100)[0] > 240 && at(3, 100)[2] < 15 && at(476, 100)[2] > 240 && at(476, 100)[0] < 15, 'from the left edge to the right')
  // with no angle it runs from the top down; stops with places of their own win
  at = await pixels(await behind({ backgroundColorAsGradient: true, backgroundGradientStops: [{ offset: 0, color: '#ff0000' }, { offset: 0.5, color: '#00ff00' }, { offset: 1, color: '#0000ff' }] }))
  assert.ok(at(200, 2)[0] > 240 && at(200, 140)[1] > 240 && at(200, 277)[2] > 240)
  const round = await behind({ backgroundColorAsGradient: true, backgroundGradientType: 'radial', backgroundGradientColors: ['#ff0000', '#0000ff'] })
  at = await pixels(round)
  assert.ok(at(240, 140)[0] > 240 && at(1, 1)[2] > 240, 'from the middle to the corners')
  const lit = await behind({ backgroundColor: '#000000', backgroundGlows: [{ x: 50, y: 50, radius: 60, color: '#00ff00', opacity: 1 }] })
  at = await pixels(lit)
  assert.ok(at(90, 90)[1] > 230 && at(300, 200)[1] === 0, 'a glow is where it is on the slate')
  for (const picture of [across, round, lit]) assert.equal(picture.warnings, undefined)
  assert.deepEqual((await behind({ backgroundImage: 'https://pics.example.com/night.jpg' })).warnings, ['The slate\'s background picture is left out: its color is drawn.'])
  assert.deepEqual((await behind({ backgroundColorAsGradient: true, backgroundGradientColors: ['#111', '#222'], backgroundGrain: { opacity: 0.1 } })).warnings, ['The slate\'s background paper grain is left out: its colors are drawn.'])
  // the pages of a tiled file share one gradient, and only colors go into it
  const tile = slateSvg(across, { frame: { x: 0, y: 0, width: 100, height: 100 }, over: { x: -40, y: -40, width: 480, height: 280 } })
  assert.match(tile, /gradientUnits="userSpaceOnUse" x1="-40" y1="100" x2="440" y2="100"/)
  const odd = await behind({ backgroundColorAsGradient: true, backgroundGradientColors: ['url(https://pics.example.com/x)', '#111111'] })
  assert.equal(odd.backdrop, undefined)
})

test('effects of notes, of words and of lines are counted, by what they are', async () => {
  const [a, b] = [note('a', 0, 0, { filters: { vect: 'pencil', text: null } }), note('b', 300, 0, { text: 'Soft', filters: { vect: null, text: 'blur' } })]
  a.relationships.associations.push({ id: 'l', parentId: 'a', childId: 'b', lineEffect: 'dropShadow' })
  const picture = await slatePicture(slateOf(a, b, note('c', 600, 0, { filters: { vect: null, text: null } })))
  assert.deepEqual(picture.warnings, ['Effects such as shadows, glows and blur are left out (2 notes and 1 line).'])
})

test('a line with no color of its own is the canvas’s gray, and its dashes grow with it', async () => {
  const [a, b] = [note('a', 0, 0), note('b', 0, 400)]
  a.relationships.associations.push({ id: 'l', parentId: 'a', childId: 'b', lineWidth: 6, lineDash: 'dashed' }, { id: 'm', parentId: 'a', childId: 'b', lineWidth: 4, lineDash: 'dotted' })
  const svg = slateSvg(await slatePicture(slateOf(a, b)))
  assert.match(svg, /stroke="#666666" stroke-width="6" stroke-dasharray="24 18"/)
  assert.match(svg, /stroke="#666666" stroke-width="4" stroke-dasharray="0.1 10" stroke-linecap="round"/)
  assert.doesNotMatch(svg, /stroke="#333333" stroke-width="[46]"/)
})

const curly = (seed) => {
  let n = seed
  const next = () => ((n = (n * 16807) % 2147483647) / 2147483647 * 100).toFixed(1)
  return `M${next()} ${next()}${Array.from({ length: 12 }, () => ` C${Array.from({ length: 6 }, next).join(' ')}`).join('')}`
}
// Notes with outlines of their own, each joined to a few others by every kind of line.
const outlined = (count) => {
  const nodes = Array.from({ length: count }, (_, i) => note(`n${i}`, (i % 10) * 240, Math.floor(i / 10) * 180, {
    width: 120 + (i % 3) * 30, text: i % 4 ? 'Words here' : '', textYAlign: i % 5 ? 'middle' : 'top', rotate: { rotationAngle: i % 7 ? 0 : 20 },
    ...(i % 3 ? { shape: 'custom', vectorPath: curly(i + 3), fillRule: 'nonzero' } : { shape: ['ellipse', 'diamond', 'rectangle'][i % 9 / 3] }),
  }))
  for (let i = 1; i < count; i++) nodes[i].relationships.associations.push(...[1, 7].filter((back) => i >= back).map((back) => (
    { id: `l${i}-${back}`, parentId: `n${i - back}`, childId: `n${i}`, lineType: ['curved', 'orthogonal', 'straight'][(i + back) % 3], showParentArrow: i % 2 === 0, label: i % 6 ? '' : 'then' })))
  return slateOf(...nodes)
}

test('lines are laid out in parts, each exactly as the engine lays them all out at once', () => {
  const slate = outlined(80)
  const whole = slateLineLayout(slate)
  const steps = viewModelSteps(slate)
  let count = 0
  let made = steps.next()
  for (; !made.done; made = steps.next()) count += 1
  assert.ok(count >= 80 + 3, `${count} steps`)
  assert.equal(whole.lines.length, 152)
  const paths = new Map(made.value.lines.map((line) => [line.id, line.path]))
  for (const line of whole.lines) assert.equal(paths.get(line.id).d, line.d, line.id)
  assert.deepEqual(made.value.nodes.filter((n) => n.under).map((n) => n.id), whole.under)
  assert.deepEqual(slateViewModel(slate, { own: true }), made.value)
})

test('a very large slate is not read over and over for a few lines at a time', () => {
  const nodes = Array.from({ length: 8000 }, (_, i) => note(`n${i}`, (i % 40) * 240, Math.floor(i / 40) * 160))
  for (let i = 1; i < 8000; i += 1) nodes[i].relationships.associations.push({ id: `l${i}`, parentId: `n${i - 1}`, childId: `n${i}` })
  let parts = 0
  for (const _ of viewModelSteps(slateOf(...nodes))) parts += 1
  assert.ok(parts - 1500 < 80, `${parts - 1500} parts`)
})

test('a line’s label is measured and drawn in a turn of its own, once, and many labels share their letters', async () => {
  const slate = slateOf(...Array.from({ length: 40 }, (_, i) => note(`n${i}`, (i % 8) * 300, Math.floor(i / 8) * 300)))
  for (let i = 1; i < 40; i += 1) slate.nodes[i].relationships.associations.push({ id: `l${i}`, parentId: `n${i - 1}`, childId: `n${i}`, label: `Label number ${i}` })
  let clock = 0
  let turnsTaken = 0
  let on = true
  const tick = () => { turnsTaken += 1; if (on) setImmediate(tick) }
  setImmediate(tick)
  const picture = await slatePicture(slate, PICTURE_LIMITS, { now: () => (clock += 25) })
  on = false
  assert.ok(turnsTaken >= 40 * 2 + 39, `${turnsTaken} turns: the notes twice, and every label`)
  const first = lineSvg(picture.lines[0])
  assert.equal(lineSvg(picture.lines[0]), first, 'kept while the line is')
  assert.ok(slateSvg(picture).includes(first.svg))
  const many = structuredClone(slate)
  many.nodes.forEach((n) => { for (const line of n.relationships.associations) line.label = 'The quick brown fox jumps over the lazy dog. '.repeat(4) })
  const extra = many.nodes.slice(1).flatMap((n, i) => [1, 2].map((k) => ({ ...n.relationships.associations[0], id: `x${i}-${k}` })))
  many.nodes[0].relationships.associations.push(...extra)
  const svg = slateSvg(await slatePicture(many))
  assert.ok(svg.length / (39 * 3) < 14_000, `${Math.round(svg.length / (39 * 3))} letters a label`)
  assert.match(svg, /<defs><path id="[^"]+" d="/)
})

test('a picture gives way at every note and every part of its lines; an outline is measured on its own, and only so many are', async () => {
  // each look at the clock is a full turn later, so every pause lets others in
  const ticks = async (slate, limits) => {
    let clock = 0
    let count = 0
    let on = true
    const tick = () => { count += 1; if (on) setImmediate(tick) }
    setImmediate(tick)
    await slatePicture(slate, limits, { now: () => (clock += 25) })
    on = false
    return count
  }
  const drawings = slateOf(...Array.from({ length: 12 }, (_, i) => drawing(`d${i}`, i * 110, 0)))
  const words = slateOf(...Array.from({ length: 12 }, (_, i) => note(`w${i}`, i * 110, 0, { text: 'Words' })))
  // the view, the drawings or words, and the notes drawn: once a note in each
  for (const slate of [drawings, words]) {
    assert.ok(await ticks(slate, { ...PICTURE_LIMITS, ms: 1e9 }) >= 36)
    assert.ok(await ticks(slate, { ...VIEW_LIMITS, ms: 1e9 }) >= 24)
  }
  const shapes = outlined(30)
  const size = shapes.nodes[1].options.vectorPath.length
  const boxOf = (picture) => picture.nodes.filter((n) => n.textBox && n.textBox.join() !== '0.25,0.25,0.5,0.5').length
  const fresh = (slate) => ({ ...slate, nodes: slate.nodes.map((n, i) => (n.options.vectorPath ? { ...n, options: { ...n.options, vectorPath: `${n.options.vectorPath} L${i} ${i}` } } : n)) })
  assert.ok(boxOf(slateViewModel(fresh(shapes), { measure: size * 4, own: true })) <= 5)
  assert.ok(boxOf(slateViewModel(fresh(fresh(shapes)), { own: true })) > 10)
})

test('a line meets a note where its words made it end', async () => {
  const [a, b] = [note('a', 0, 0, { text: 'one two three four five six seven eight nine ten '.repeat(4) }), note('b', 0, 900)]
  a.relationships.associations.push({ id: 'l', parentId: 'a', childId: 'b', lineType: 'straight' })
  const picture = await slatePicture(slateOf(a, b))
  assert.ok(picture.nodes[0].h > 150)
  const [, y] = picture.lines[0].path.d.match(/^M[\d.-]+ ([\d.-]+)/)
  assert.ok(Math.abs(Number(y) - picture.nodes[0].h) < 2, `the line starts at ${y}, the note ends at ${picture.nodes[0].h}`)
})

test('drawings that take too long to draw: smaller first, then without the heaviest, and said; never a bare failure', async () => {
  const soft = FACE.replace('<rect', '<filter id="b"><feGaussianBlur stdDeviation="1"/><feOffset dx="1"/></filter><rect filter="url(#b)"')
  const slate = slateOf(...Array.from({ length: 8 }, (_, i) => drawing(`d${i}`, i * 110, 0)), drawing('soft', 0, 200, { width: 800, height: 800, svgContent: soft }), note('words', 900, 200, { text: 'Kept' }))
  const picture = await slatePicture(slate)
  // a renderer that draws only so many of the drawings, at a size
  const renderer = (able) => {
    const tries = []
    return { tries, render: async (svg, opts) => {
      const seen = { count: (svg.match(/preserveAspectRatio="xMidYMid meet"/g) || []).length - 1, soft: svg.includes('<feGaussianBlur'), width: Number(svg.match(/ width="([\d.]+)"/)[1]), ms: opts.timeoutMs }
      tries.push(seen)
      if (!able(seen)) throw new SvgRenderError('timeout', 'slow')
      return { png: new Uint8Array(4), width: seen.width, height: 10 }
    } }
  }
  const atOne = renderer(({ width }) => width < 1200)
  const smaller = await exportSlateFile(picture, { format: 'png', scale: 2, name: 'P', render: atOne.render })
  assert.deepEqual([smaller.scale, smaller.fileName, smaller.warnings], [1, 'p.png', ['This slate takes too long to draw at 2x: it is drawn at 1x.']])
  assert.equal(atOne.tries.at(-1).count, 9, 'every drawing is still in it')
  const light = renderer(({ soft: heavy }) => !heavy)
  const lighter = await exportSlateFile(picture, { format: 'png', scale: 1, render: light.render })
  assert.deepEqual(lighter.warnings, ['1 drawing is left out: with it the file takes too long to draw. Download from the slate in Slatebox to keep it.', 'This file does not show everything on the slate: 1 drawing or icon is missing. Give people the slate\'s link with it.'])
  assert.deepEqual(light.tries.map((t) => [t.count, t.ms]), [[9, 20000], [8, 8000]], 'the heaviest is the one left out, and the second try is short')
  const none = renderer(({ count }) => !count)
  const bare = await exportSlateFile(picture, { format: 'png', scale: 1, render: none.render })
  assert.match(bare.warnings[0], /^9 drawings are left out: with them/)
  // words alone are tried at a smaller size too; when that is too slow as well, trying again is never the advice
  const wordy = await slatePicture(slateOf(note('w', 0, 0, { text: 'Hi' })))
  const wide = renderer(({ width }) => width < 200)
  assert.deepEqual((await exportSlateFile(wordy, { format: 'png', scale: 2, render: wide.render })).warnings, ['This slate takes too long to draw at 2x: it is drawn at 1x.'])
  const never = renderer(() => false)
  await assert.rejects(exportSlateFile(wordy, { format: 'png', scale: 2, render: never.render }), (error) => error.status === 503 && error.code === 'too_slow' && /too heavy to draw/.test(error.message) && !/again shortly/.test(error.message))
  assert.equal(never.tries.length, 2)
  // a renderer that is busy is not a slate that is heavy
  await assert.rejects(exportSlateFile(picture, { format: 'png', render: async () => { throw new SvgRenderError('busy', 'busy') } }), { status: 503 })
  // the pages of one file wait once
  const pages = renderer(({ count }) => count < 9)
  const steps = [1, 2, 3].map(() => ({ box: null, fill: 0.9 }))
  await exportDeckFile(picture, steps, { render: pages.render }).catch(() => {}) // (the bytes are no picture: only the tries matter)
  assert.deepEqual(pages.tries.map((t) => t.ms), [20000, 8000, 8000, 8000, 8000])
})

// ---- What one export may hold, with the limits an export is made with ----
const TALK = 'Bring a chair, a friend and something to share. '
const talk = (letters) => TALK.repeat(Math.ceil(letters / TALK.length)).slice(0, letters)

test('an export holds the first 10,000 letters of a note, and says so', async () => {
  const picture = await slatePicture(slateOf(note('a', 0, 0, { text: talk(10_000) }), note('b', 200, 0, { text: talk(12_000) })))
  assert.deepEqual(picture.nodes.map((n) => n.text.length <= 10_000 && n.text.length > 9_900), [true, true])
  assert.deepEqual(picture.warnings, ['1 note has more words than a picture holds: the first 10,000 letters are drawn.'])
})

test('an export holds 150,000 letters of all its notes together: the words past them are left out and said', async () => {
  const picture = await slatePicture(slateOf(...Array.from({ length: 17 }, (_, i) => note(`n${i}`, i * 110, 0, { text: talk(9_900) }))))
  assert.deepEqual(picture.nodes.map((n) => n.text.length > 0), Array.from({ length: 17 }, (_, i) => i < 15))
  assert.deepEqual(picture.warnings, ['The words of 2 notes are left out: the slate holds more words than one picture can carry.'])
})

test('an export holds 4,000,000 letters of drawings: the ones past them are left out and said', async () => {
  const large = FACE.replace('<rect', `<path d="M0 0${'l1 1'.repeat(25_000)}"/><rect`)
  // (its clock stands still: the time spent reading them is another limit)
  const picture = await slatePicture(slateOf(...Array.from({ length: 45 }, (_, i) => drawing(`d${i}`, i * 110, 0, { svgContent: large }))), undefined, { now: () => 0, pause: async () => {} })
  const held = picture.nodes.filter((n) => n.drawing)
  const letters = held.reduce((sum, n) => sum + n.drawing.length, 0)
  assert.ok(letters <= 4_000_000 && letters > 3_800_000, `${letters}`)
  assert.equal(picture.warnings[0], `${45 - held.length} drawings are left out: together the drawings are more than this picture can carry. Download from the slate in Slatebox to keep them all.`)
})

test('what is kept of the drawn notes for the next page has a limit; past it a note is drawn again, the same', () => {
  const heavy = `<svg xmlns="http://www.w3.org/2000/svg">${' '.repeat(3_000_000)}</svg>`
  const picture = { nodes: Array.from({ length: 7 }, (_, i) => ({ id: `n${i}`, x: 0, y: 0, w: 10, h: 10, text: '', drawing: heavy })), lines: [] }
  const first = picture.nodes.map((n) => noteSvg(n, picture))
  const again = picture.nodes.map((n) => noteSvg(n, picture))
  assert.deepEqual(first.map((made, i) => made === again[i]), [true, true, true, true, true, false, false], '16,000,000 letters')
  assert.ok(first.every((made, i) => made.svg === again[i].svg))
})

test('a long note\'s words are measured a few at a time, and others are answered between them; a short note\'s at once', async () => {
  const stepsOf = (letters) => [...wordSteps({ text: talk(letters), fontSize: 14 })].length
  assert.equal(stepsOf(900), 0)
  assert.ok(stepsOf(8_000) >= 25, `${stepsOf(8_000)} steps for 8,000 letters`)
  const pausesFor = async (letters) => {
    let pauses = 0
    await slatePicture(slateOf(note('a', 0, 0, { text: talk(letters) })), undefined, { pause: async () => { pauses += 1 } })
    return pauses
  }
  assert.ok((await pausesFor(8_000)) - (await pausesFor(900)) >= 25)
})

test('a very long word is measured in parts of at most 80 letters, never cut inside an emoji', () => {
  assert.deepEqual(partsOf('a'.repeat(80)), ['a'.repeat(80)])
  for (const word of ['https://slatebox.com/'.repeat(60), '\u{1F389}'.repeat(500)]) {
    const parts = partsOf(word)
    assert.equal(parts.join(''), word)
    assert.ok(parts.every((part) => [...part].length <= 80 && !/^[\udc00-\udfff]/.test(part)))
  }
  // what the font reads at once: a word of one letter over and over is as wide as its parts, and only those are kept
  const font = noteFont({ family: 'Roboto' })
  assert.ok(Math.abs(font.width('n'.repeat(8_000)) - 100 * font.width('n'.repeat(80))) < 1e-6)
})
