// The share pictures' words are in the slate's own fonts (web/app/server/common/served-fonts.mjs): drawn from the page's
// own font files, in every script those write, and never as empty boxes. While the design studio is off nothing changes.
// Letters are checked against the font files themselves, read here on their own. (An agent's exports: note-fonts.test.mjs.)
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { MAX_OPEN, openNow, pictureFonts, spareFont } from '../web/app/server/common/served-fonts.mjs'
import { ogCardReady } from '../web/app/server/methods/presentationDeck.mjs'
import { loadFaces, measure, textPath } from '../web/app/server/learn/course-og.mjs'
import { FAMILIES } from '../web/app/imports/api/common/design/fonts/catalog.mjs'

const web = createRequire(new URL('../web/app/package.json', import.meta.url))
const fontkit = web('fontkit')
const FONTS = new URL('../web/app/public/fonts/', import.meta.url)

const was = process.env.SLATEBOX_DESIGN
beforeEach(() => { process.env.SLATEBOX_DESIGN = '1' })
afterEach(() => { if (was === undefined) delete process.env.SLATEBOX_DESIGN; else process.env.SLATEBOX_DESIGN = was })

const STUDIO = FAMILIES.filter((f) => f.set === 'design')
const LETTERS = { Cyrillic: 'ЖщюЇ', Greek: 'Ωψήξ', Vietnamese: 'ởạ', Hebrew: 'שלם', Devanagari: 'नमस' }
const POLISH = 'ŁźąęćŚ'
const WESTERN = 'Aéñüßø'

/** Every file of a family, opened here, not by the code under test. */
const filesOf = (font) => {
  const dir = new URL(`lib/${font.slug}/`, FONTS)
  return readdirSync(dir).filter((file) => file.endsWith('.woff2') && !/italic/.test(file)).map((file) => fontkit.create(readFileSync(new URL(file, dir))))
}

/** A path's box, from its points. */
function boxOf(d) {
  const points = [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  return { w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys), points: points.length }
}
const commands = (path) => path.commands.map((c) => ({ moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' }[c.command])).join('')

test('while the studio is off there are no fonts to hand out', () => {
  process.env.SLATEBOX_DESIGN = '0'
  assert.equal(pictureFonts(), null)
  assert.equal(spareFont(0x416), undefined)
})

test('every font of the studio draws its own letters, in every script it writes, and no letter is an empty box', () => {
  assert.ok(STUDIO.length > 50)
  for (const font of STUDIO) {
    const files = filesOf(font)
    const fonts = pictureFonts({ on: true })
    const sample = WESTERN + POLISH + font.scripts.map((name) => LETTERS[name]).join('')
    let own = 0
    for (const ch of sample) {
      const line = fonts.line({ text: ch, size: 1000, family: font.name })
      const d = /<path d="([^"]+)"/.exec(line.draw({ x: 0, y: 0, fill: '#000' }))?.[1]
      assert.ok(d, `${font.name}: ${ch} is drawn`)
      const held = files.filter((file) => file.hasGlyphForCodePoint(ch.codePointAt(0)))
      const shapes = held.map((file) => file.layout(ch).glyphs.map((glyph) => commands(glyph.path)).join(''))
      if (held.length) {
        // The same strokes in the same order as the letter in the file (its weight moves points, never adds one).
        assert.ok(shapes.includes(d.replace(/[^A-Z]/g, '')), `${font.name}: ${ch} is the letter of its own file`)
        own += 1
      }
      for (const file of files) {
        const box = commands(file.getGlyph(0).path)
        if (box && !shapes.includes(box)) assert.notEqual(d.replace(/[^A-Z]/g, ''), box, `${font.name}: ${ch} is not the empty box`)
      }
    }
    assert.equal(fonts.lacks.size, 0, font.name)
    assert.equal(fonts.swapped.size, 0, font.name)
    assert.ok(own >= WESTERN.length, `${font.name} draws ${own} of ${sample.length} itself`)
    for (const name of font.scripts) assert.ok([...LETTERS[name]].every((ch) => files.some((file) => file.hasGlyphForCodePoint(ch.codePointAt(0)))), `${font.name} says it writes ${name}`)
  }
  assert.ok(openNow() <= MAX_OPEN, `${openNow()} files are open`)
})

test('Hebrew runs from right to left among words that do not', () => {
  const at = (text) => {
    const line = pictureFonts({ on: true }).line({ text, size: 100, family: 'Rubik' })
    return line.draw({ x: 0, y: 0, fill: '#000' })
  }
  const strokes = (svg) => svg.replace(/[^A-Z]/g, '').length
  assert.equal(strokes(at('שלום עולם')), strokes(at('עולם שלום')))
  assert.notEqual(at('שלום עולם'), at('עולם שלום'))
  const first = (svg) => Number(/d="M(-?[\d.]+)/.exec(svg)[1])
  assert.ok(first(at('plan שלום')) < 30)
})

test('only the files a slate\'s letters are in are opened, and the most a picture may open is kept to', () => {
  const opens = (text, more = {}) => {
    const fonts = pictureFonts({ on: true, ...more })
    fonts.line({ text, size: 20, family: 'Alegreya' })
    return fonts
  }
  assert.equal(opens('Night market').files.size, 1)
  assert.equal(opens('Zażółć').files.size, 2)
  assert.equal(opens('Привіт').files.size, 2, 'its Cyrillic, and the space between words')
  const few = opens('Привіт', { maxFiles: 1 })
  assert.deepEqual([...few.swapped], ['Alegreya'])
  assert.equal(few.lacks.size, 0, 'drawn in a plain font, not as boxes')
})

test('a share picture: a styled deck\'s card and a library page\'s title are drawn in letters, not boxes', async () => {
  const card = await ogCardReady({ direction: { title: 'Как мы растём', kicker: 'План' }, style: null })
  assert.doesNotMatch(card, /<text/)
  process.env.SLATEBOX_DESIGN = '0'
  const before = await ogCardReady({ direction: { title: 'Как мы растём', kicker: 'План' }, style: null })
  assert.notEqual(card, before)
  process.env.SLATEBOX_DESIGN = '1'
  const faces = loadFaces()
  const title = (text) => textPath(faces.display, { text, x: 0, y: 0, size: 60, fill: '#fff' })
  const strokes = (svg) => svg.replace(/[^A-Z]/gi, '')
  assert.notEqual(strokes(title('Ж')), strokes(title('Щ')), 'two letters, not one box twice')
  assert.ok(measure(faces.display, 'Привіт', 60) > 100)
  assert.match(title('中'), /^<text [^<]*xml:lang="zh-Hans"[^<]*>中<\/text>$/, 'a letter no font holds is left to the server\'s own')
  const plain = title('Night market')
  process.env.SLATEBOX_DESIGN = '0'
  assert.match(title('Ж'), /^<text [^<]*>Ж<\/text>$/, 'off: the server\'s own fonts draw it')
  assert.equal(title('Night market'), plain)
})

test('a font of many weights is drawn at the weight asked for, and one with no bold or italic is thickened or leaned as a page does', () => {
  const file = fontkit.create(readFileSync(new URL('lib/oswald/roman-latin.woff2', FONTS)))
  assert.ok(file.variationAxes.wght, 'one file holds every weight')
  const drawn = (text, family, more = {}) => pictureFonts({ on: true }).line({ text, size: 1000, family, ...more }).draw({ x: 0, y: 0, fill: '#000' })
  const wide = (svg) => boxOf(/d="([^"]+)"/.exec(svg)[1]).w
  assert.ok(wide(drawn('l', 'Oswald', { weight: 700 })) > wide(drawn('l', 'Oswald', { weight: 400 })) * 1.2)
  assert.match(drawn('Night', 'Bebas Neue', { weight: 'bold' }), /stroke-linejoin="round"/)
  assert.doesNotMatch(drawn('Night', 'Bebas Neue'), /stroke-linejoin/)
  assert.ok(wide(drawn('HHHH', 'Bebas Neue', { italic: true })) > wide(drawn('HHHH', 'Bebas Neue')), 'leaned')
  // What it borrows has a bold of its own, and is not thickened over it.
  assert.doesNotMatch(drawn('Γειά', 'Bebas Neue', { weight: 'bold' }), /stroke-linejoin/)
  assert.equal(boxOf(/d="([^"]+)"/.exec(drawn('Γειά σου Κόσμε', 'Great Vibes'))[1]).points, boxOf(/d="([^"]+)"/.exec(drawn('Γειά σου Κόσμε', 'Alegreya', { family: 'Roboto' }))[1]).points, 'a letter a font lacks is a plain font\'s')
})

test('letters no font holds are said and never a box, and words past the limits are refused', () => {
  const fonts = pictureFonts({ on: true })
  const svg = fonts.line({ text: 'Plan 中文 👨‍👩‍👧 مرحبا ok\u0007', size: 40, family: 'Oswald' }).draw({ x: 0, y: 0, fill: '#000' })
  assert.match(svg, /<text [^<]*text-anchor="middle"[^<]*xml:lang="zh-Hans"[^<]*>中文<\/text>/)
  assert.match(svg, /<text [^<]*data-room="[\d.]+"[^<]*>مرحبا<\/text>/, 'Arabic keeps to its place')
  assert.doesNotMatch(svg, /\u0007/)
  assert.deepEqual([...fonts.lacks].slice(0, 3), ['中', '文', '👨‍👩‍👧'])
  let clock = 0
  const slow = pictureFonts({ on: true, maxMs: 100, now: () => (clock += 60) })
  assert.throws(() => { for (const text of ['one', 'two', 'three']) slow.line({ text, size: 20, family: 'Oswald' }) }, { code: 'timeout' })
})

test('a space after a borrowed letter is a space, not an empty box: a name in Cyrillic, Greek or Vietnamese on a share picture', () => {
  const faces = loadFaces()
  const shapes = (text) => (textPath(faces.strong, { text, x: 0, y: 0, size: 32, fill: '#fff' }).match(/M/g) || []).length
  for (const [first, last] of [['Нина', 'Орлова'], ['Μαρία', 'Παππά'], ['Thị', 'Minh'], ['Ada', 'Lovelace']]) {
    assert.ok(shapes(first) && shapes(last), first)
    assert.equal(shapes(`${first} ${last}`), shapes(first) + shapes(last), `${first} ${last}`)
    assert.ok(measure(faces.strong, `${first} ${last}`, 32) > measure(faces.strong, first, 32) + measure(faces.strong, last, 32) + 4, 'and it is as wide as one')
  }
})
