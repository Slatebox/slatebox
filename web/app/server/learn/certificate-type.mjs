// The letters of a course certificate (certificate-look.mjs), the same in the page's picture, the PNG and the PDF: EB
// Garamond for the name and the titles, IBM Plex Sans for the small words, IBM Plex Mono for its number, from the
// @fontsource files the server carries. EB Garamond writes Latin, Vietnamese, Greek and Cyrillic; Noto Sans adds
// Devanagari. A letter none of them holds (Chinese, Arabic, an emoji) is told apart, for the fonts of whoever draws it.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fontkit from 'fontkit'
import { fontHome } from '../methods/presentationCard.mjs'
import { breaksOf, drawable, lettersOf, mayRunWide, RIGHT_TO_LEFT, UNSEEN, widthOfLetters } from '../common/letters.mjs'

// role → [package, weight, style]
export const FACES = Object.freeze({
  name: ['eb-garamond', 500, 'normal'],
  title: ['eb-garamond', 600, 'normal'],
  serif: ['eb-garamond', 500, 'normal'],
  italic: ['eb-garamond', 400, 'italic'],
  text: ['ibm-plex-sans', 400, 'normal'],
  strong: ['ibm-plex-sans', 600, 'normal'],
  mono: ['ibm-plex-mono', 400, 'normal'],
})
const SUBSETS = ['latin', 'latin-ext', 'vietnamese', 'greek', 'greek-ext', 'cyrillic', 'cyrillic-ext', 'devanagari']
// What a letter the face lacks is drawn in: the serif's own letters first, then the widest face there is.
const SPARE = Object.freeze({ 400: [['eb-garamond', 400], ['noto-sans', 400]], 500: [['eb-garamond', 500], ['noto-sans', 500]], 600: [['eb-garamond', 600], ['noto-sans', 600]] })

let home
// Two of each: `font` only shapes, `ink` only draws. fontkit keeps one glyph of each shape for as long as the server runs, and drawing
// an Á makes an A that knows of no letter: in the font that shapes it would take the A out of every later paper.
const opened = new Map() // file → { font, ink, bytes } or null
function open(name, subset, weight, style) {
  home ??= fontHome() || ''
  const file = home && join(home, 'node_modules', '@fontsource', name, 'files', `${name}-${subset}-${weight}-${style}.woff`)
  if (!file) return null
  if (!opened.has(file)) {
    let made = null
    try {
      if (existsSync(file)) {
        const bytes = readFileSync(file)
        const font = fontkit.create(bytes)
        made = { file, bytes, font, ink: fontkit.create(bytes), spaces: true }
        // (fontkit cannot read the empty letter at the end of some of these files: their spaces are left out of a PDF's words)
        try { font.layout(' ').advanceWidth } catch { made.spaces = false }
      }
    } catch (error) {
      console.warn('A font for certificates could not be read:', error.message)
    }
    opened.set(file, made)
  }
  return opened.get(file)
}

const holds = (face, code) => { try { return Boolean(face?.font.hasGlyphForCodePoint(code)) } catch { return false } }
function faceOf(role, code) {
  const [name, weight, style] = FACES[role] || FACES.text
  for (const [family, heavy, leaning] of [[name, weight, style], ...SPARE[weight].map(([n, w]) => [n, w, 'normal'])]) {
    for (const subset of SUBSETS) {
      const face = open(family, subset, heavy, leaning)
      if (holds(face, code)) return face
    }
  }
  return null
}

// How wide letters no font here holds come out in the one that draws them, em: a quarter more for those that may run wide. Khmer and
// Tamil never come out wider than they are counted (letters.mjs), in the image's fonts, regular and bold.
const AS_COUNTED = /[ー\p{Script=Khmer}\p{Script=Tamil}]/gu
const guess = (text) => widthOfLetters(text) * (mayRunWide(text.replace(AS_COUNTED, '')) ? 1.25 : 1)

/** A text on one line, as plain words: no line breaks, controls or unseen signs that turn a line round. */
export const plainLine = (value) => drawable(value).normalize('NFC').replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim()

/**
 * What of a word a glyph stands for, from `at` on; '' for one that adds to the glyph before it. The font's own list is asked, as
 * one glyph can stand for several letters (Ω, Ohm); the glyph itself only where that list has none: letters joined in one (ffi).
 */
function textOf(font, glyph, word, at) {
  const own = [...font.stringsForGlyph(glyph.id), String.fromCodePoint(...glyph.codePoints)].filter((text) => text && word.startsWith(text, at)).sort((a, b) => b.length - a.length)[0]
  return own ?? (glyph.isMark ? '' : String.fromCodePoint(word.codePointAt(at) ?? 0x20))
}

const cached = new Map()
/**
 * A line shaped in a role's face: { width (em), runs: [{ face, x, width, glyphs: [{ x, y, glyph, own, text }] } | { text, x, width, hangs }] }.
 * own: how wide the letter is by itself, em; glyph: null for a space. A run with no face holds the letters no font here has.
 */
export function shape(role, value) {
  const line = plainLine(value)
  const key = `${role}\u0000${line}`
  if (cached.has(key)) return cached.get(key)
  const parts = []
  if (RIGHT_TO_LEFT.test(line)) parts.push({ face: null, text: line })
  else for (const letter of lettersOf(line)) {
    const last = parts.at(-1)
    const codes = [...letter].filter((ch) => !UNSEEN.test(ch)).map((ch) => ch.codePointAt(0))
    let face = letter === ' ' && last ? last.face : last?.face && codes.every((code) => holds(last.face, code)) && faceOf(role, codes[0]) === last.face ? last.face : null
    if (!face && letter !== ' ') {
      const first = codes.length ? faceOf(role, codes[0]) : null
      face = first && codes.every((code) => holds(first, code)) ? first : null
    }
    if (last && last.face === face) last.text += letter
    else parts.push({ face, text: letter })
  }
  // letters whose width only the font that draws them knows: the whole line is left to it, so there is no gap beside them
  if (parts.length > 1 && parts.some((part) => !part.face && mayRunWide(part.text.replaceAll('ー', '')))) parts.splice(0, parts.length, { face: null, text: line })
  // a space between letters no font holds and words of ours belongs to the words: at the end of the letters it would be lost
  for (const [i, part] of parts.entries()) {
    const next = parts[i + 1]
    if (!part.face && next && part.text.endsWith(' ')) { part.text = part.text.trimEnd(); next.text = ` ${next.text}` }
  }
  let width = 0
  const runs = parts.map(({ face, text }, i) => {
    const x = width
    if (!face) {
      width += guess(text)
      // (its width is a guess: what follows words, with nothing after it, starts at them)
      return { text, x, width: width - x, hangs: i > 0 && i === parts.length - 1 ? 'start' : 'middle' }
    }
    const scale = 1 / face.font.unitsPerEm
    const glyphs = text.split(/( )/).filter(Boolean).flatMap((word) => {
      if (word === ' ') {
        const { metrics } = face.font.hmtx
        const own = metrics.get(Math.min(face.font.glyphForCodePoint(32).id, metrics.length - 1)).advance * scale
        width += own
        return [{ glyph: null, x: width - own, y: 0, own, text: ' ' }]
      }
      const laid = face.font.layout(word)
      let told = 0
      return laid.glyphs.map((glyph, i) => {
        const at = laid.positions[i], from = told
        width += at.xAdvance * scale
        return { glyph: face.ink.getGlyph(glyph.id), x: width - (at.xAdvance - at.xOffset) * scale, y: at.yOffset * scale, own: glyph.advanceWidth * scale, text: (told += textOf(face.font, glyph, word, told).length, word.slice(from, told)) }
      })
    })
    return { face, text, x, width: width - x, glyphs }
  })
  const made = { line, width, runs, letters: lettersOf(line).length }
  if (cached.size > 400) cached.delete(cached.keys().next().value)
  cached.set(key, made)
  return made
}

/** How wide a line is at a size, with `tracking` (em) after each letter but the last. */
export function widthOf(role, text, size, tracking = 0) {
  const made = shape(role, text)
  return (made.width + tracking * Math.max(0, made.letters - 1)) * size
}

// How far over and under its line the ink of a script goes in the server's fonts, em: the tallest marks and the deepest, measured in
// drawings with the fonts the images carry (scripts/letters), a little more than either cut has.
const INK = [[/\p{Script=Arabic}/u, 1.3, 0.43], [/[\p{Script=Thai}\p{Script=Lao}]/u, 1.18, 0.46], [/\p{Script=Myanmar}/u, 1.03, 0.55], [/[\p{Script=Khmer}\p{Script=Bengali}\p{Script=Tamil}\p{Script=Telugu}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Gujarati}\p{Script=Gurmukhi}\p{Script=Sinhala}\p{Script=Devanagari}]/u, 1, 0.53], [/\p{Extended_Pictographic}/u, 0.93, 0.23]]
const boxes = new WeakMap()
const boxOf = (glyph) => { if (!boxes.has(glyph)) boxes.set(glyph, glyph.bbox); return boxes.get(glyph) }
/**
 * The ink of shaped runs as boxes, em: { from, to } along the line, { up, down } over and under it. Letters no font here holds are one
 * box. `tracking` (em) comes after each glyph, as shapesSvg draws it: Hindi has more glyphs than letters, so its lines end further on.
 */
export const inkBoxes = (runs, tracking = 0) => { let count = 0; return runs.flatMap((run) => {
  if (!run.face) {
    const own = INK.filter(([script]) => script.test(run.text))
    const letters = lettersOf(run.text).length, from = run.x + count * tracking
    count += letters
    return [{ from, to: from + run.width + (letters - 1) * tracking, up: Math.max(0.9, ...own.map(([, over]) => over)), down: Math.max(0.25, ...own.map(([, , under]) => under)) }]
  }
  const scale = 1 / run.face.font.unitsPerEm
  return run.glyphs.flatMap(({ glyph, x: at, y }) => {
    const box = glyph && boxOf(glyph), x = at + count * tracking
    count += 1
    return box && Number.isFinite(box.maxY) ? [{ from: x + box.minX * scale, to: x + box.maxX * scale, up: box.maxY * scale + y, down: -box.minY * scale - y }] : []
  })
}) }
/** How far over and under its line the ink of shaped runs goes, em. */
export const inkOf = (runs) => inkBoxes(runs).reduce((most, { up, down }) => ({ up: Math.max(most.up, up), down: Math.max(most.down, down) }), { up: 0, down: 0 })
/** How far apart, in em, the lines of one text stand: as `usual`, or further where the ink of two would touch. */
export const leadOf = (role, lines, usual) => lines.slice(1).reduce((most, line, i) => Math.max(most, inkOf(shape(role, lines[i]).runs).down + inkOf(shape(role, line).runs).up + 0.06), usual)

// Thai, Lao, Khmer and Burmese are written without spaces, yet a line breaks only between their words.
const JOINED_WORDS = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
const wordsIn = new Intl.Segmenter('th', { granularity: 'word' })
/** A line as the parts it may break between: [part, whether it goes on from the one before with no space]. */
export const linePieces = (line) => line.split(' ').flatMap((word) => (JOINED_WORDS.test(word) ? Array.from(wordsIn.segment(word), (part) => part.segment) : breaksOf(word)).map((part, i) => [part, i > 0]))

/** A text on at most `most` lines no wider than `width`, evenly broken, at the largest of `sizes` it fits; else at the smallest, ended with an ellipsis. */
export function fitLines(role, value, { width, sizes, most = 2, tracking = 0 }) {
  const line = plainLine(value)
  const parts = linePieces(line)
  // (one line more than there may be says that it is too long: nobody needs the rest)
  const lay = (size, wide) => {
    const lines = []
    let now = ''
    for (const [part, joined] of parts) {
      const next = now ? `${now}${joined ? '' : ' '}${part}` : part
      if (!now || widthOf(role, next, size, tracking) <= wide) now = next
      else { lines.push(now); now = part }
      if (lines.length > most) return lines
    }
    if (now) lines.push(now)
    return lines
  }
  const fits = (lines, size, wide) => lines.length <= most && lines.every((one) => widthOf(role, one, size, tracking) <= wide)
  for (const size of sizes) {
    const lines = lay(size, width)
    if (!fits(lines, size, width)) continue
    // evenly: the narrowest measure that takes no more lines, so no last line holds a single word
    let even = lines
    for (let wide = width * 0.96; lines.length > 1 && wide > width * 0.4; wide -= width * 0.03) {
      const next = lay(size, wide)
      if (next.length > lines.length || !fits(next, size, wide)) break
      even = next
    }
    return { size, lines: even, cut: false }
  }
  const size = sizes.at(-1)
  const all = lay(size, width)
  const lines = all.slice(0, most)
  // as many letters as go with an ellipsis: tried from where they are just too wide, not from the end of a long text
  const cutTo = (letters) => {
    const wide = (count) => widthOf(role, `${letters.slice(0, count).join('').trimEnd()}…`, size, tracking) > width
    let count = 1
    while (count < letters.length && !wide(count)) count = Math.min(letters.length, count * 2)
    while (count > 1 && wide(count)) count -= 1
    return letters.slice(0, count)
  }
  const last = cutTo(lettersOf(all.length > most ? all.slice(most - 1).join(' ') : lines.at(-1)))
  if (all.length > most || last.length < lettersOf(lines.at(-1)).length) lines[lines.length - 1] = `${last.join('').trimEnd()}…`
  // (one long word on an earlier line)
  return { size, cut: true, lines: lines.map((one) => (widthOf(role, one, size, tracking) <= width ? one : `${cutTo(lettersOf(one)).join('')}…`)) }
}
