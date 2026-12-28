// The letters of a course certificate (certificate-look.mjs), the same in the page's picture, the PNG and the PDF: EB
// Garamond for the name and the titles, IBM Plex Sans for the small words, IBM Plex Mono for its number, from the
// @fontsource files the server carries. EB Garamond writes Latin, Vietnamese, Greek and Cyrillic; Noto Sans adds
// Devanagari. A letter none of them holds (Chinese, Arabic, an emoji) is told apart, for the fonts of whoever draws it.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fontkit from 'fontkit'
import { fontHome } from '../methods/presentationCard.mjs'
import { breaksOf, lettersOf, mayRunWide, RIGHT_TO_LEFT, UNSEEN, widthOfLetters } from '../common/letters.mjs'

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
const opened = new Map() // file → { font, bytes } or null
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
        made = { file, bytes, font, spaces: true }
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

// How wide letters no font here holds come out in the one that draws them, em: a quarter more for those that may run wide.
const guess = (text) => widthOfLetters(text) * (mayRunWide(text) ? 1.25 : 1)

/** A text on one line, as plain words: no line breaks, controls or unseen signs that turn a line round. */
export const plainLine = (value) => String(value ?? '').toWellFormed().normalize('NFC').replace(/[\p{Cc}\u2028\u2029\u202a-\u202e\u2066-\u2069]/gu, ' ').replace(/\s+/g, ' ').trim()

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
      return laid.glyphs.map((glyph, i) => {
        const at = laid.positions[i]
        width += at.xAdvance * scale
        return { glyph, x: width - (at.xAdvance - at.xOffset) * scale, y: at.yOffset * scale, own: glyph.advanceWidth * scale, text: String.fromCodePoint(...glyph.codePoints) }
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

// Thai, Lao, Khmer and Burmese are written without spaces, yet a line breaks only between their words.
const JOINED_WORDS = /[\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u
const wordsIn = new Intl.Segmenter('th', { granularity: 'word' })
/** A line as the parts it may break between: [part, whether it goes on from the one before with no space]. */
const pieces = (line) => line.split(' ').flatMap((word) => (JOINED_WORDS.test(word) ? Array.from(wordsIn.segment(word), (part) => part.segment) : breaksOf(word)).map((part, i) => [part, i > 0]))

/** A text on at most `most` lines no wider than `width`, evenly broken, at the largest of `sizes` it fits; else at the smallest, ended with an ellipsis. */
export function fitLines(role, value, { width, sizes, most = 2, tracking = 0 }) {
  const line = plainLine(value)
  const parts = pieces(line)
  const lay = (size, wide) => {
    const lines = []
    let now = ''
    for (const [part, joined] of parts) {
      const next = now ? `${now}${joined ? '' : ' '}${part}` : part
      if (!now || widthOf(role, next, size, tracking) <= wide) now = next
      else { lines.push(now); now = part }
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
  let last = lettersOf(all.length > most ? all.slice(most - 1).join(' ') : lines.at(-1))
  while (last.length > 1 && widthOf(role, `${last.join('').trimEnd()}…`, size, tracking) > width) last.pop()
  if (all.length > most || last.length < lettersOf(lines.at(-1)).length) lines[lines.length - 1] = `${last.join('').trimEnd()}…`
  // (one long word on an earlier line)
  return { size, cut: true, lines: lines.map((one) => { let l = lettersOf(one); if (widthOf(role, one, size, tracking) <= width) return one; while (l.length > 1 && widthOf(role, `${l.join('')}…`, size, tracking) > width) l.pop(); return `${l.join('')}…` }) }
}
