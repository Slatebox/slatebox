// What an agent exports is in the slate's own fonts, the design studio's too (web/app/server/common/note-fonts.mjs):
// exports.slate and its GET address and exports.presentation draw words from the page's own font files, in every script
// those write, and never as empty boxes. While the design studio is off nothing changes. Letters are checked against the
// font files themselves, read here on their own.
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import * as letters from '../web/app/server/common/note-fonts.mjs'
import { lettersNote, slateSvg } from '../web/app/server/common/slate-export-svg.mjs'
import { slatePicture } from '../web/app/server/common/slate-picture.mjs'
import { exportDeckFile, exportSlateFile } from '../web/app/server/common/slate-export.mjs'
import { FAMILIES } from '../web/app/imports/api/common/design/fonts/catalog.mjs'

const web = createRequire(new URL('../web/app/package.json', import.meta.url))
const fontkit = web('fontkit')
const sharp = web('sharp')
const FONTS = new URL('../web/app/public/fonts/', import.meta.url)

const was = process.env.SLATEBOX_DESIGN
beforeEach(() => { process.env.SLATEBOX_DESIGN = '1' })
afterEach(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was })

const { noteFont } = letters
const STUDIO = FAMILIES.filter((f) => f.set === 'design')
const LETTERS = { Cyrillic: 'ЖщюЇ', Greek: 'Ωψήξ', Vietnamese: 'ởạ', Devanagari: 'नमस' }
const POLISH = 'ŁźąęćŚ'
const WESTERN = 'Aéñüßø'
const note = (id, text, fontFamily, more = {}) => ({ options: { id, xPos: 0, yPos: 0, width: 900, height: 120, text, fontFamily, fontSize: 40, foregroundColor: '#1f2328', backgroundColor: '#ffffff', borderWidth: 0, ...more } })
const pictureOf = (...nodes) => slatePicture({ options: {}, nodes })
const svgOf = async (...nodes) => slateSvg(await pictureOf(...nodes))
const wordsOf = (svg) => [...svg.matchAll(/<path d="(M[^"]*)" fill="#1f2328"[^>]*>/g)].map((m) => m[1])
const inkOf = (text, font, size = 1000) => noteFont(font).draw(text, 0, 0, size)

/** Every upright file of a family, opened here, not by the code under test. */
const filesOf = (font) => {
  const dir = new URL(`lib/${font.slug}/`, FONTS)
  return readdirSync(dir).filter((file) => file.endsWith('.woff2') && !/italic/.test(file)).map((file) => fontkit.create(readFileSync(new URL(file, dir))))
}
// A letter's strokes in order. (Each point is told from the last, so a letter is written small.)
const strokes = (d) => d.replace(/[^a-z]/gi, '').toUpperCase()
const commands = (path) => path.commands.map((c) => ({ moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' }[c.command])).join('')
const own = (d) => strokes(d.replace(/^M[-\d.]+ [-\d.]+/, ''))

/** How wide a drawn line's ink is, from sharp's own reading of it. */
async function wide(d, view = '-200 -500 2400 600') {
  const { info } = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="2400" height="600" viewBox="${view}"><path d="${d}"/></svg>`)).png().trim().toBuffer({ resolveWithObject: true })
  return info.width
}

test('while the studio is off there is nothing new: a note in one of its fonts is drawn in Roboto, as it was', async () => {
  const words = [['Night market', 'Great Vibes', 400], ['Friday, 19:00', 'Oswald', 700]]
  process.env.SLATEBOX_DESIGN = '0'
  for (const [text, family, weight] of words) assert.equal(inkOf(text, { family, weight }).d, inkOf(text, { family: 'Arial', weight }).d, family)
  const off = await svgOf(note('a', 'Night market', 'Great Vibes'))
  process.env.SLATEBOX_DESIGN = '1'
  for (const [text, family, weight] of words) assert.notEqual(inkOf(text, { family, weight }).d, inkOf(text, { family: 'Arial', weight }).d, family)
  assert.notEqual(await svgOf(note('a', 'Night market', 'Great Vibes')), off, 'on: its own letters')
})

test('a slate with none of the studio\'s fonts is drawn the same with it on or off, byte for byte', async () => {
  const nodes = [note('a', 'Plan the launch: “Café façade”, 50 % – now…', null), note('b', 'Ship it', 'Arial, sans-serif', { yPos: 200, fontWeight: 700 }), note('c', 'Tell people', 'Roboto', { yPos: 400 }), note('d', 'Naïve', 'Georgia', { yPos: 600, fontStyle: 'italic' })]
  const on = await svgOf(...nodes)
  process.env.SLATEBOX_DESIGN = '0'
  assert.equal(on, await svgOf(...nodes))
})

test('every font of the studio draws its own letters, in every script it writes, and no letter is an empty box', () => {
  assert.ok(STUDIO.length > 50)
  for (const font of STUDIO) {
    const files = filesOf(font)
    const sample = WESTERN + POLISH + font.scripts.map((name) => LETTERS[name] ?? '').join('')
    let mine = 0
    for (const ch of sample) {
      const { d, missing } = inkOf(ch, { family: font.name })
      assert.ok(d && !missing.length, `${font.name}: ${ch} is drawn`)
      const held = files.filter((file) => file.hasGlyphForCodePoint(ch.codePointAt(0)))
      const shapes = held.map((file) => file.layout(ch).glyphs.map((glyph) => commands(glyph.path)).join(''))
      if (held.length) {
        // The same strokes in the same order as the letter in the file (its weight moves points, never adds one).
        assert.ok(shapes.includes(own(d)), `${font.name}: ${ch} is the letter of its own file`)
        mine += 1
      }
      for (const file of files) {
        const box = commands(file.getGlyph(0).path)
        if (box && !shapes.includes(box)) assert.notEqual(own(d), box, `${font.name}: ${ch} is not the empty box`)
      }
    }
    assert.ok(mine >= WESTERN.length, `${font.name} draws ${mine} of ${sample.length} itself`)
    for (const name of font.scripts) assert.ok([...(LETTERS[name] ?? '')].every((ch) => files.some((file) => file.hasGlyphForCodePoint(ch.codePointAt(0)))), `${font.name} says it writes ${name}`)
  }
})

test('a letter no file of a font holds is borrowed, whatever its list of letters says: no empty box and no gap in a name', () => {
  let borrowed = 0
  for (const font of STUDIO) {
    const files = filesOf(font), boxes = files.map((file) => commands(file.getGlyph(0).path))
    for (const ch of 'łżřůğışșțễịậộửỆ') {
      if (files.some((file) => file.hasGlyphForCodePoint(ch.codePointAt(0)))) continue
      const { d } = inkOf(ch, { family: font.name })
      assert.ok(d, `${font.name}: ${ch} is drawn`)
      for (const box of boxes) if (box) assert.notEqual(own(d), box, `${font.name}: ${ch} is not the empty box`)
      borrowed += 1
    }
  }
  assert.ok(borrowed > 100, String(borrowed))
})

test('a letter a font lacks is borrowed from a plain font, and stands in the line', () => {
  const line = 'Γειά σου Κόσμε'
  assert.ok(inkOf(line, { family: 'Great Vibes' }).d.length > 1000)
  assert.equal(own(inkOf(line, { family: 'Great Vibes' }).d), own(inkOf(line, { family: 'Roboto' }).d))
  assert.deepEqual(inkOf(line, { family: 'Great Vibes' }).missing, [])
  assert.deepEqual(inkOf('Łódź', {}).missing, [])
  for (const ch of 'ıœŒ') for (const weight of [400, 700]) assert.ok(inkOf(ch, { weight }).d, `${ch} is drawn, not left to another font`)
})

test('a damaged font file costs its words their look, never the picture', async () => {
  const root = mkdtempSync(join(tmpdir(), 'letters-')), fonts = join(root, 'web.browser/app/fonts'), had = globalThis.__meteor_bootstrap__
  try {
    for (const folder of [join(fonts, 'lib/dm-sans'), join(root, 'server')]) mkdirSync(folder, { recursive: true })
    for (const file of ['fonts.css', 'lib/dm-sans.css']) writeFileSync(join(fonts, file), readFileSync(new URL(file, FONTS)))
    const files = readdirSync(new URL('lib/dm-sans/', FONTS)), whole = new Map(files.map((file) => [file, readFileSync(new URL(`lib/dm-sans/${file}`, FONTS))]))
    globalThis.__meteor_bootstrap__ = { serverDir: join(root, 'server') }
    const harm = { middle: (b) => Buffer.from(b).fill(0x55, Math.floor(b.length * 0.4), Math.floor(b.length * 0.5)), half: (b) => b.subarray(0, b.length >> 1), end: (b) => Buffer.from(b).fill(0, b.length - 400), empty: () => Buffer.alloc(0) }
    for (const [how, harmed] of Object.entries(harm)) {
      for (const [file, bytes] of whole) writeFileSync(join(fonts, 'lib/dm-sans', file), harmed(bytes))
      const fresh = await import(`../web/app/server/common/note-fonts.mjs?damaged=${how}`) // (its own open files)
      for (const weight of [400, 700]) {
        const font = fresh.noteFont({ family: 'DM Sans', weight }), { d, missing, failed } = font.draw('Plan Nguyễn', 0, 0, 1000)
        assert.equal(d, inkOf('Plan Nguyễn', { family: 'Roboto', weight }).d, `${how} ${weight}: in the plain font, whole`)
        assert.deepEqual([missing, failed], [[], null])
        assert.ok(font.ascent > 0 && font.width('Plan') > 1)
      }
    }
  } finally { globalThis.__meteor_bootstrap__ = had; rmSync(root, { recursive: true, force: true }) }
})

test('a font of many weights is drawn at the note\'s own, and one with no bold or italic is thickened or leaned as a page does', async () => {
  const stem = (weight) => wide(inkOf('l', { family: 'Oswald', weight }).d)
  const [light, bold] = [await stem(400), await stem(700)]
  assert.ok(bold > light * 1.2, `${light} to ${bold}`)
  // The weight a saved note has, light or black, reaches the picture.
  const widths = []
  for (const fontWeight of [300, 400, 700, 900]) widths.push(await wide(wordsOf(await svgOf(note('a', 'H', 'Montserrat', { fontWeight, width: 100, height: 60 })))[0], '0 0 100 100'))
  assert.deepEqual([...widths].sort((a, b) => a - b), widths)
  assert.equal(new Set(widths).size, 4)
  assert.equal(noteFont({ family: 'Bebas Neue', weight: 700 }).bold, true)
  assert.equal(noteFont({ family: 'Bebas Neue' }).bold, false)
  assert.equal(noteFont({ family: 'Oswald', weight: 700 }).bold, false, 'it has a bold of its own')
  assert.equal(noteFont({ family: 'Bebas Neue', italic: true }).slant, true)
  assert.match(await svgOf(note('a', 'Night', 'Bebas Neue', { fontWeight: 700 })), /stroke="#1f2328"/)
  assert.doesNotMatch(await svgOf(note('a', 'Night', 'Bebas Neue')), /stroke="#1f2328"/)
})

test('a line that reads from right to left is outlines when a font of ours holds it, else one run of text, never letters out of order', async () => {
  const held = await pictureOf(note('a', 'שלום עולם', 'Rubik'), note('b', 'עולם שלום', 'Rubik', { yPos: 300 }))
  const svg = slateSvg(held)
  assert.doesNotMatch(svg, /<text/)
  const [one, other] = wordsOf(svg)
  assert.equal(strokes(one).length, strokes(other).length)
  assert.notEqual(own(one), own(other))
  assert.equal(held.warnings, undefined)
  const arabic = await pictureOf(note('a', 'سلام عليكم', 'Rubik'))
  assert.match(slateSvg(arabic), /<text [^>]*font-family="[^"]*Rubik[^>]*>سلام عليكم<\/text>/)
  assert.match(await lettersNote(arabic, { svg: true }), /letters or emoji/)
  process.env.SLATEBOX_DESIGN = '0'
  assert.match(slateSvg(await pictureOf(note('a', 'שלום עולם', 'Rubik'))), /<text [^>]*>שלום עולם<\/text>/, 'off: as it was')
})

test('an export says which letters no font of ours holds, kept as text in an SVG and never a box', async () => {
  const nodes = [note('a', 'Plan 中文 ok\u0007', 'Oswald')]
  const picture = await slatePicture({ options: {}, nodes })
  const svg = await exportSlateFile(picture, { format: 'svg' })
  const words = Buffer.from(svg.bytes).toString()
  assert.match(words, />中文<\/text>/)
  assert.doesNotMatch(words, /\u0007/)
  // (which of them a picture lacks depends on the server's own fonts: here, one that has none)
  assert.match(await lettersNote(picture, { letters: async () => () => false }), /中/)
  // A slate in fonts the server holds says nothing.
  assert.deepEqual((await exportSlateFile(await pictureOf(note('a', 'Привіт, Łódź', 'Great Vibes')), { format: 'svg' })).warnings, [])
})

test('the picture itself: a PNG and a PDF page show the words, in ink where the letters are', async () => {
  for (const text of ['Привіт світ', 'Zażółć gęślą', 'Night market']) {
    const out = await exportSlateFile(await pictureOf(note('a', text, 'Playfair Display')), { format: 'png', scale: 1 })
    const { data } = await sharp(Buffer.from(out.bytes)).flatten({ background: '#ffffff' }).greyscale().raw().toBuffer({ resolveWithObject: true })
    assert.ok(data.reduce((sum, v) => sum + (v < 128 ? 1 : 0), 0) > 400, text)
  }
  const pdf = await exportDeckFile(await pictureOf(note('a', 'Привіт', 'Lobster')), [{ box: { x: 0, y: 0, width: 900, height: 120 }, fill: 0.8 }])
  assert.equal(Buffer.from(pdf.bytes.slice(0, 5)).toString(), '%PDF-')
  assert.deepEqual(pdf.warnings, [])
})

test('very many words in one of the studio\'s fonts: each letter is kept once and used, and the file stays small', async () => {
  const words = 'plan the launch and tell people about the new night market '.repeat(6).trim()
  const svg = await svgOf(...Array.from({ length: 60 }, (_, i) => note(`n${i}`, words, 'Special Elite', { xPos: (i % 10) * 460, yPos: Math.floor(i / 10) * 460, width: 440, height: 440, fontSize: 18 })))
  assert.match(svg, /<use href="#L/)
  assert.ok(svg.length < 3e6, `${svg.length}`)
  assert.ok((await sharp(Buffer.from(svg)).png().toBuffer()).length > 10_000)
})

test('many fonts one after another: a file is let go once it is no longer open, and what is kept of their words has an end', async () => {
  const families = STUDIO.map((font) => font.name)
  assert.ok(families.length > 48, 'THE SETUP IS WRONG: fewer fonts than are kept open')
  const first = families.map((family) => inkOf('Bake sale', { family }).d)
  assert.ok(letters.kept, 'what is kept can be counted')
  const before = letters.kept()
  assert.ok(before.files <= 48, `${before.files} files are open`)
  // shaped once more under another name, when most of the files have to be opened again: the same letters, and not one outline more
  assert.deepEqual(families.map((family) => inkOf('Bake sale', { family: `${family}, Arial` }).d), first)
  assert.equal(letters.kept().paths, before.paths, 'a file opened a second time gives the outlines it gave')
  // no end of words: the letters kept have one
  for (let n = 0; n < 40; n += 1) for (const family of families.slice(0, 4)) for (let i = 0; i < 100; i += 1) inkOf(`${'abcdefghij'.repeat(4)}${n}x${i}`, { family })
  const after = letters.kept()
  assert.ok(after.letters <= 120100 && after.paths <= 12000 && after.files <= 48 && after.fonts <= 96, JSON.stringify(after))
})

test('a font in somebody\'s hands writes on after its file was let go, and what it kept holds no font', async () => {
  const [mine, ...others] = STUDIO.map((font) => font.name), held = noteFont({ family: mine }), was = held.draw('Bake sale', 0, 0, 40).d
  for (const family of others) inkOf('Bake sale', { family })
  assert.equal(held.draw('Bake sale', 0, 0, 40).d, was)
  assert.equal(held.draw('a new word', 0, 0, 40).d, noteFont({ family: mine }).draw('a new word', 0, 0, 40).d)
  assert.doesNotMatch(readFileSync(new URL('../web/app/server/common/note-fonts.mjs', import.meta.url), 'utf8'), /\[\{ glyph[,:]/, 'a letter kept is an outline, never the glyph, which holds its whole font')
})

test('ı, Œ and œ, which the ranges of two files name and only one file holds, are drawn as letters in every font, the studio on or off', () => {
  const dirs = { Inter: 'inter/', ...Object.fromEntries(STUDIO.map((font) => [font.name, `lib/${font.slug}/`])) }
  for (const on of ['0', '1']) {
    process.env.SLATEBOX_DESIGN = on
    for (const family of ['Roboto', 'Arial', ...Object.keys(dirs)]) assert.deepEqual(noteFont({ family }).lacks('Şanlıurfa cœur Œuvre'), [], `${family}, the studio ${on}`)
  }
  for (const [family, dir] of Object.entries(dirs)) {
    const files = readdirSync(new URL(dir, FONTS)).filter((file) => file.endsWith('.woff2') && !/italic/.test(file)).map((file) => fontkit.create(readFileSync(new URL(`${dir}${file}`, FONTS))))
    for (const letter of 'ıŒœ') {
      const code = letter.codePointAt(0), there = files.filter((font) => font.hasGlyphForCodePoint(code)).map((font) => strokes(font.layout(letter).glyphs[0].path.toSVG()))
      if (there.length) assert.ok(there.includes(own(inkOf(letter, { family }).d)), `${letter} in ${family}`)
    }
  }
})
