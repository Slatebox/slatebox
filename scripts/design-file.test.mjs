// A design in a file the server draws (web/app/server/common/design-file.mjs, slate-picture.mjs): the words an agent's PNG, PDF and SVG
// hold are laid out as the canvas lays them out, drawings are drawn, and a page's edge cuts what crosses it. With the design
// studio off every file is drawn as it always was.
// Run: node --import ./scripts/one-engine.mjs --test scripts/design-file.test.mjs
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { test } from 'node:test'
import { slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { exportDeckFile, exportSlateFile } from '../web/app/server/common/slate-export.mjs'
import { leftOutOf } from '../web/app/server/common/left-out.mjs'
import { PICTURE_LIMITS, slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { librarySlateContent } from '../web/app/server/library/slate-pack.mjs'
import { DESIGN_STARTERS } from '../web/app/imports/api/common/library-designs/index.mjs'

const webApp = createRequire(new URL('../web/app/package.json', import.meta.url))
const sharp = webApp('sharp')
const { applyPlanToJSON } = webApp('slateboxjs/operations')
const { wordsKey } = webApp('slateboxjs/design')

const studio = (t, on) => { const was = process.env.SLATEBOX_DESIGN; process.env.SLATEBOX_DESIGN = on ? '1' : '0'; t.after(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was }) }
const note = (id, extra) => ({ options: { id, text: '', xPos: 0, yPos: 0, width: 400, height: 300, vectorPath: 'rectangle', borderWidth: 0, ...extra }, relationships: { associations: [] } })
const slateOf = (...nodes) => ({ shareId: 'D1', options: { name: 'Design', containerStyle: { backgroundColor: '#ffffff' } }, nodes })
const PAGE = { page: { preset: 'post', width: 400, height: 300, unit: 'px' }, backgroundColor: '#ffffff' }
const picture = (slate, limits) => slatePicture(slate, limits)
const leftOut = (view, what) => view.nodes.filter((node) => leftOutOf(node) === what).map((node) => node.id)
/** How many pixels of a slate's PNG are near a color, and the box they fill, in slate units from the slate's own corner. */
async function painted(slate, [r, g, b]) {
  const view = await picture(slate), made = await exportSlateFile(view, { format: 'png', scale: 1 })
  const { data, info } = await sharp(made.bytes).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  let count = 0, left = Infinity, right = -1, top = Infinity, bottom = -1
  for (let i = 0; i < data.length; i += info.channels) {
    if (Math.abs(data[i] - r) + Math.abs(data[i + 1] - g) + Math.abs(data[i + 2] - b) > 60) continue
    const x = (i / info.channels) % info.width, y = Math.floor(i / info.channels / info.width)
    count += 1; left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y)
  }
  return { count, width: right - left + 1, height: bottom - top + 1 }
}

test('words that shrink or fill are drawn at the size that fits, whole, and from their stored layout when it is still true', async (t) => {
  studio(t, true)
  const long = 'Bake sale for the school roof this Saturday at noon'
  for (const textFit of ['shrink', 'fill']) {
    const slate = slateOf(note('p', PAGE), note('w', { pageId: 'p', textFit, text: textFit === 'fill' ? 'May 9' : long, fontSize: textFit === 'fill' ? 14 : 60, width: 300, height: 90, xPos: 50, yPos: 50, fontColor: '#ff0000', backgroundColor: 'transparent' }))
    assert.doesNotMatch(slateSvg(await picture(slate)), /…/, 'nothing is cut')
    const ink = await painted(slate, [255, 0, 0])
    assert.ok(ink.width <= 300 && ink.height <= 90, `${textFit}: inside its box, ${ink.width} x ${ink.height}`)
    assert.ok(textFit === 'fill' ? ink.height > 40 : ink.width > 200, `${textFit}: as large as fits, ${ink.width} x ${ink.height}`)
  }
  const set = { ...note('w', { pageId: 'p', textFit: 'shrink', text: 'one two', fontSize: 40, width: 300, height: 200, fontColor: '#ff0000', backgroundColor: 'transparent' }).options }
  const drawn = async (extra) => (await painted(slateOf(note('p', PAGE), { options: { ...set, ...extra } }), [255, 0, 0])).height
  const textSet = { k: wordsKey(set), size: 40, lines: ['one ', 'two'] }
  assert.ok(await drawn({ textSet }) > 1.5 * (await drawn({})), 'the lines the canvas laid out')
  assert.equal(await drawn({ textSet: { ...textSet, k: 'old' } }), await drawn({}), 'a layout of other words is not used')
})

test('very long words cost no more than the picture allows', async (t) => {
  studio(t, true)
  const slate = slateOf(note('w', { textFit: 'shrink', text: 'lorem ipsum dolor '.repeat(5000), fontSize: 20, fontFamily: 'Fraunces' })), view = await picture(slate)
  assert.equal(view.nodes[0].design.options.text, view.nodes[0].text, 'the letters the picture holds')
  assert.ok(slateSvg(view).length < 1_000_000)
})

test('what crosses its page is cut at the edge, on a turned page too', async (t) => {
  studio(t, true)
  const over = { pageId: 'p', xPos: 300, yPos: 100, width: 200, height: 100, backgroundColor: '#0000ff' }
  const cut = await painted(slateOf(note('p', PAGE), note('o', over)), [0, 0, 255])
  assert.ok(Math.abs(cut.width - 100) <= 2 && Math.abs(cut.height - 100) <= 2, `half of it is on the page: ${cut.width} x ${cut.height}`)
  const free = await painted(slateOf(note('p', PAGE), note('o', { ...over, pageId: undefined })), [0, 0, 255])
  assert.ok(Math.abs(free.width - 200) <= 2, 'a note of no page is never cut')
  const turned = await painted(slateOf(note('p', { ...PAGE, rotate: { rotationAngle: 90 } }), note('o', { ...over, xPos: 150, yPos: 300, width: 100, height: 100 })), [0, 0, 255])
  assert.ok(Math.abs(turned.height - 50) <= 2 && Math.abs(turned.width - 100) <= 2, `a turned page cuts at its own edge: ${turned.width} x ${turned.height}`)
})

test('a drawing is drawn, cleaned, and two of the same keep their own names', async (t) => {
  studio(t, true)
  const svgContent = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="g"><stop offset="0" stop-color="#ff0000"/></linearGradient></defs><script>alert(1)</script><circle cx="5" cy="5" r="5" fill="url(#g)"/></svg>'
  const artwork = { fit: 'meet', align: 'xMidYMid', tokens: {}, viewBox: [0, 0, 10, 10], v: 1 }
  const clean = svgContent.replace(/<script>.*<\/script>/, '')
  const svg = slateSvg(await picture(slateOf(note('a', { svgContent: clean, artwork }), note('b', { svgContent: clean, artwork, xPos: 500 }))))
  assert.equal((svg.match(/<circle/g) || []).length, 2)
  const names = [...svg.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
  assert.equal(new Set(names).size, names.length, 'no name twice')
  assert.doesNotMatch(slateSvg(await picture(slateOf(note('a', { svgContent, artwork })))), /<script|alert/)
})

test('a starter is whole in an agent’s file, and draws as any slate does with the studio off', async (t) => {
  const { slate } = librarySlateContent(DESIGN_STARTERS[0], applyPlanToJSON)
  const drawings = slate.nodes.filter((n) => n.options.svgContent).length
  assert.ok(drawings > 0)
  studio(t, true)
  const on = slateSvg(await picture(slate))
  assert.doesNotMatch(on, /…/)
  assert.equal((on.match(/<svg /g) || []).length - 1, drawings, 'every drawing is in the file')
  process.env.SLATEBOX_DESIGN = '0'
  assert.ok((await picture(slate)).nodes.every((node) => !node.design), 'off: nothing of a design is asked')
  const plain = slateOf(note('n', { text: 'An ordinary note', borderWidth: 1 })), before = slateSvg(await picture(plain))
  process.env.SLATEBOX_DESIGN = '1'
  assert.equal(slateSvg(await picture(plain)), before, 'an ordinary note is drawn the same either way')
})

// ─── The limits every file is drawn within ─────────────────────────────

const FLOWER = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#ff0000"/></svg>'
const ARTWORK = { fit: 'meet', align: 'xMidYMid', tokens: {}, viewBox: [0, 0, 10, 10], v: 1 }
const WORDS = 'Bake sale for the school roof this Saturday at noon, with cakes from every class and tea for all who come'
/** A design of many parts: a page, and on it fitted words in a studio font and drawings by turns. */
const large = async (count, extra) => {
  const slate = slateOf(note('p', { ...PAGE, width: 4000, height: 3000 }), ...Array.from({ length: count }, (_, i) => note(`n${i}`, {
    pageId: 'p', xPos: (i % 20) * 190, yPos: Math.floor(i / 20) * 90, width: 180, height: 80, backgroundColor: 'transparent',
    ...(i % 2 ? { svgContent: FLOWER, artwork: ARTWORK } : { text: `${i} ${WORDS}`, textFit: 'shrink', fontSize: 40, fontFamily: 'Fraunces' }), ...extra,
  })))
  return { slate, view: await picture(slate) }
}
const blank = async () => ({ png: await sharp({ create: { width: 4, height: 3, channels: 3, background: '#fff' } }).png().toBuffer() })

test('others are answered while a design is drawn, and it is the drawing made at once', async (t) => {
  studio(t, true)
  let answered = 0, over = false
  setImmediate(function others() { answered += 1; if (!over) setImmediate(others) })
  const { view } = await large(300)
  const drawnBy = answered
  const made = await exportSlateFile(view, { format: 'svg' })
  over = true
  assert.ok(drawnBy > 1, `${drawnBy} others answered`)
  const svg = Buffer.from(made.bytes).toString()
  assert.equal((svg.match(/<circle/g) || []).length, 150, 'every drawing')
  assert.equal(svg.slice(svg.indexOf('<g>')), slateSvg(await picture((await large(300)).slate)).replace(/^[^]*?(?=<g>)/, ''))
})

test('a design that takes longer than the export has stops there, and one holds no more drawings than a file may', async (t) => {
  studio(t, true)
  const { view } = await large(200)
  let asked = 0, drawn = 0
  const opts = { now: () => (asked += 1), deadline: 40, render: async () => { drawn += 1; return blank() } }
  for (const format of ['svg', 'png', 'pdf']) {
    asked = 0
    await assert.rejects(exportSlateFile(view, { ...opts, format }), (e) => e.status === 503 && e.code === 'too_slow', format)
    assert.ok(asked < 60, `${format}: stopped at once`)
  }
  assert.equal(drawn, 0)
  const heavy = FLOWER.replace('<circle', `<path d="M0 0${'L1.25 1.25'.repeat(9000)}"/><circle`)
  const { view: big } = await large(1400, { svgContent: heavy, artwork: ARTWORK })
  const held = big.nodes.filter((node) => node.drawing)
  assert.ok(held.length > 10 && held.reduce((sum, node) => sum + node.drawing.length, 0) <= PICTURE_LIMITS.drawings, `${held.length} drawings of 1,400`)
  assert.equal(leftOut(big, 'drawing').length, 1400 - held.length)
  const whole = await exportSlateFile(big, { format: 'svg' })
  assert.match(whole.warnings.join(' '), new RegExp(`${(1400 - held.length).toLocaleString('en-US').replace(',', ',?')} drawings are left out`))
})

test('the drawings of one picture come to no more together than those of one save, and the file says what is left out', async (t) => {
  studio(t, true)
  // each draws its 1,000 circles 60 times over: more than a slate takes at once
  const circles = '<circle r="1"/>'.repeat(1000), uses = '<use href="#a"/>'.repeat(60)
  const bomb = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><g id="a">${circles}</g></defs>${uses}</svg>`
  const view = await picture(slateOf(note('a', { svgContent: bomb, artwork: ARTWORK }), note('b', { svgContent: FLOWER, artwork: ARTWORK, xPos: 500 })))
  const { warnings } = await exportSlateFile(view, { format: 'svg' })
  assert.deepEqual(leftOut(view, 'drawing'), ['a'])
  assert.match(warnings.join(' '), /1 drawing or icon is missing/)
  const one = (limits) => picture(slateOf(note('b', { svgContent: FLOWER, artwork: ARTWORK })), { ...PICTURE_LIMITS, ...limits })
  assert.deepEqual(leftOut(await one({ parts: 1 }), 'drawing'), ['b'], 'no room left for its parts')
  assert.deepEqual(leftOut(await one({ work: 0 }), 'drawing'), ['b'], 'nor for its count')
  assert.match((await one({})).nodes[0].drawing, /<circle/)
})

test('a drawing and an outline that are drawn are not said to be missing; words past the most a note is drawn with are', async (t) => {
  studio(t, true)
  const outline = { shape: 'custom', vectorPath: 'M0 0L100 30L36 100Z', pageId: 'p' }
  const view = await picture(slateOf(note('p', PAGE), note('d', { svgContent: FLOWER, artwork: ARTWORK }), note('o', outline), note('w', { pageId: 'p', textFit: 'shrink', text: 'word '.repeat(2400) })))
  const { warnings } = await exportSlateFile(view, { format: 'svg', link: { href: 'https://x.test/1' } })
  assert.deepEqual([leftOut(view, 'drawing'), leftOut(view, 'words')], [[], ['w']])
  assert.deepEqual(warnings, ['1 note has more words than a picture holds: the first 10,000 letters are drawn.', "This file does not show everything on the slate: 1 note has more words than fit. Give people the slate's link with it: https://x.test/1"])
})

test('the pages of a file read a design once, and words their font code cannot draw are drawn in another, alone', async (t) => {
  studio(t, true)
  const looks = async (pages) => {
    const { view } = await large(30), drawn = new Set()
    let read = 0
    for (const node of view.nodes.filter((each) => each.design)) { const { options } = node.design; Object.defineProperty(node.design, 'options', { get: () => { read += 1; return options } }) }
    await exportDeckFile(view, Array.from({ length: pages }, () => ({ box: null, fill: 0.9 })), { render: async (svg, { raw }) => { if (!raw) drawn.add(svg); return blank() } }) // (raw: a look at a page for its words)
    assert.equal(drawn.size, 1)
    return read
  }
  assert.equal(await looks(12), await looks(1), 'twelve pages look at the notes as often as one')
  const fontkit = webApp('fontkit'), { findFontsDir } = await import('../web/app/server/common/font-files.mjs')
  const { readFileSync, readdirSync } = await import('node:fs')
  const dir = `${findFontsDir()}/`, any = fontkit.create(readFileSync(dir + readdirSync(dir, { recursive: true }).find((name) => name.endsWith('.woff2'))))
  const proto = Object.getPrototypeOf(any).layout ? Object.getPrototypeOf(any) : Object.getPrototypeOf(Object.getPrototypeOf(any)), layout = proto.layout
  proto.layout = function (text, ...rest) { if (/Broken/.test(text)) throw new Error('no such glyph'); return layout.call(this, text, ...rest) }
  t.after(() => { proto.layout = layout })
  const odd = await picture(slateOf(note('p', PAGE), note('a', { pageId: 'p', text: 'Broken', fontFamily: 'Fraunces' }), note('b', { pageId: 'p', text: 'Whole', fontFamily: 'Fraunces', yPos: 200 })))
  const svg = Buffer.from((await exportSlateFile(odd, { format: 'svg' })).bytes).toString()
  assert.equal((svg.match(/<path d="M/g) || []).length, 2, 'both are drawn')
})
