// How much the canvas shrinks a note's words, worked out on the server for the editable PowerPoint file
// (pptx-native.mjs fitted). The canvas never cuts a word in two while a smaller size can keep it whole
// (slateboxjs core/wrapText.ts wrapWords, Node.ts fitTextToNode); PowerPoint cuts it between letters. The rule is the
// engine's; the widths are measured with the bundled faces (presentationCard.mjs), so a size may differ by a few
// percent from the canvas's.
// The server answers everyone else while a long slate is measured: the work stops every few milliseconds to let them in
// (FIT_LIMITS.turnMs), and past one limit for the whole file the notes that are left keep their words at their own size,
// which the export's card says (unfittedWarnings).
import { shapeTextBox } from 'slateboxjs/shapes'
import { infographicPptxBuilder } from '../../imports/api/common/infographics/pptx-native.mjs'
import { ogCardMeasure } from '../methods/presentationCard.mjs'

// The engine's floors: a word up to twice the line stays whole, text is never drawn under 0.3 of its size.
const SHRINK_FLOOR = 0.3
const SOFT_FLOOR = 0.5
const BREAK_AFTER = /(?<=[/.\-_?&=#])(?=.)/u
// PowerPoint measures its letters a little differently: a shrunk word gets this much of the line.
const SURE = 0.97
// A narrow face is measured with the narrow bundled one.
const NARROW = /condensed|narrow|compressed|oswald|bebas|league gothic|fjalla|antonio|teko/i
const WIDE_LETTER = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]|\p{Extended_Pictographic}/u

/** One file's words: how many letters are measured, how long that may take in all, and how long at a time. */
export const FIT_LIMITS = Object.freeze({ letters: 2_000_000, workMs: 3000, turnMs: 12 })

const { textPlaceOf, MAX_TEXT } = infographicPptxBuilder()
const plainFamily = (family) => String(family || '').split(',')[0].trim().replace(/^['"]|['"]$/g, '')

/** How wide some words are drawn, in canvas units: Latin letters by the bundled face, others by the space they take. */
export function measureWords(text, { size, family = '', bold = false, tracking = 0 }) {
  const letters = Array.from(text)
  let latin = ''
  let width = letters.length * tracking * size
  for (const ch of letters) {
    if (ch.codePointAt(0) < 0x250) latin += ch
    else width += size * (WIDE_LETTER.test(ch) ? 1 : 0.55)
  }
  if (!latin) return width
  const name = plainFamily(family)
  return width + (ogCardMeasure({ text: latin, size, family: NARROW.test(name) ? 'Anton' : name, weight: bold ? 'bold' : 'normal' }) || latin.length * size * 0.55)
}

class OutOfTime extends Error {}

/** The time one file's words may take, handed out in short turns. clock and rest are a test's own. */
export function pacer({ workMs, turnMs } = FIT_LIMITS, { clock = () => performance.now(), rest = () => new Promise((done) => { setImmediate(done) }) } = {}) {
  let worked = 0
  let since = clock()
  return {
    /** Whether this turn is over: then await rest(). */
    due: () => clock() - since >= turnMs,
    /** Lets the server answer others. */
    async rest() {
      worked += clock() - since
      await rest()
      since = clock()
    },
    /** Whether the whole file's time is used up. */
    spent: () => worked >= workMs,
  }
}
async function nextTurn(pace) {
  await pace.rest()
  if (pace.spent()) throw new OutOfTime()
}

const LATIN = /[\u0000-\u024f]/
/** A width, or Infinity past `most`: a very long word is read only as far as that takes. */
function widthUpTo(text, most, measure) {
  for (let read = 256; read < text.length; read *= 2) if (measure(text.slice(0, read)) > most) return Infinity
  return measure(text)
}
/** One look's widths, each word measured once. */
export function rulerOf(look) {
  const words = new Map()
  const joins = new Map()
  const measure = (text) => {
    let width = words.get(text)
    if (width === undefined) {
      width = measureWords(text, look)
      if (text.length <= 64) words.set(text, width) // (a longer one hardly comes twice)
    }
    return width
  }
  // What a line grows by between two pieces: the space, and how its neighbors lean on it.
  const between = (before, space, next) => {
    if (!space && !(before && next)) return 0
    const key = `${before}|${space}|${next}`
    let width = joins.get(key)
    if (width === undefined) joins.set(key, (width = measure(before + space + next) - measure(before) - measure(next)))
    return width
  }
  return { measure, between }
}
const firstLatin = (text) => LATIN.exec(text)?.[0] ?? ''
const lastLatin = (text) => { for (let i = text.length - 1; i >= 0; i -= 1) if (LATIN.test(text[i])) return text[i]; return '' }

/** A word too long for any line in pieces that fit one, each found by halving. → [{ text, width }] */
async function cutWord(word, width, measure, pace) {
  const letters = Array.from(word)
  const out = []
  for (let at = 0; at < letters.length;) {
    const upTo = (count) => letters.slice(at, at + count).join('')
    const left = letters.length - at
    let fits = 1 // (a piece holds one letter at least)
    let over = 2
    while (over <= left && measure(upTo(over)) <= width) { fits = over; over *= 2 }
    over = Math.min(over, left + 1)
    while (over - fits > 1) {
      const middle = (fits + over) >> 1
      if (measure(upTo(middle)) <= width) fits = middle
      else over = middle
    }
    const text = upTo(fits)
    out.push({ text, width: measure(text) })
    at += fits
    if (pace.due()) await nextTurn(pace)
  }
  return out
}

/**
 * A paragraph as the engine wraps it: { lines (how many), widest (its widest unbroken piece), scale }.
 * (slateboxjs core/wrapText.ts wrapWords, which the package does not export.)
 */
export async function wrapWords(text, maxWidth, { measure, between }, pace = pacer()) {
  const width = Math.max(1, maxWidth)
  const floorWidth = width / SHRINK_FLOOR
  const tokens = []
  let widest = 0
  const keep = (token) => { widest = Math.max(widest, token.width); tokens.push(token) }
  for (const word of String(text).split(/\s+/)) {
    if (!word) continue
    if (pace.due()) await nextTurn(pace)
    const whole = widthUpTo(word, width / SOFT_FLOOR, measure)
    if (whole <= width / SOFT_FLOOR) {
      keep({ text: word, width: whole, joined: false })
      continue
    }
    let joined = false
    for (const piece of word.split(BREAK_AFTER)) {
      if (!piece) continue
      const long = widthUpTo(piece, floorWidth, measure)
      for (const part of long <= floorWidth ? [{ text: piece, width: long }] : await cutWord(piece, width, measure, pace)) {
        keep({ ...part, joined })
        joined = true
      }
      if (pace.due()) await nextTurn(pace)
    }
  }
  const wrapAt = Math.min(Math.max(width, widest), floorWidth)
  let lines = 0
  let line = 0 // the width of the line so far; end: its last Latin letter
  let end = ''
  let first = 0 // the line's first piece
  for (const [i, token] of tokens.entries()) {
    if (pace.due()) await nextTurn(pace)
    const space = token.joined ? '' : ' '
    let longer = line + between(end, space, firstLatin(token.text)) + token.width
    // (added up, so a line just as wide as its room could fall on either side of it: that one is measured whole)
    if (Math.abs(longer - wrapAt) < 1e-6) longer = measure(tokens.slice(first, i + 1).reduce((words, piece, k) => `${words}${k && !piece.joined ? ' ' : ''}${piece.text}`, ''))
    const last = lastLatin(token.text)
    if (lines && longer <= wrapAt) {
      line = longer
      end = last || space || end
    } else {
      lines += 1
      first = i
      line = token.width
      end = last
    }
  }
  return { lines: Math.max(1, lines), widest, scale: Math.max(SHRINK_FLOOR, Math.min(1, width / wrapAt)) }
}

const isTapered = (place, box) => place.area.h < box.height * 0.9

/**
 * What the canvas does to one note's words, for its PowerPoint shape: { scale?, textBox? } (nothing when they fit).
 * loose: how much wider than its line a word must measure before it counts (an infographic's boxes are made to fit
 * their words, so only a clear overflow does). spend(letters) is asked before the words are measured and may throw.
 */
async function fittedNote(o, out, { loose, pace, rulerFor, textBoxOf, spend }) {
  // (as many of its words as the file holds)
  const words = String(o?.text ?? '').slice(0, 2 * MAX_TEXT).replace(/\r\n?/g, '\n').slice(0, MAX_TEXT)
  if (!words.trim()) return
  const path = String(o.vectorPath || '')
  if (o.textBox === undefined && /^\s*m/i.test(path) && (o.fillRule || o.shapeRef) && (!o.shape || o.shape === 'custom')) {
    const measured = textBoxOf(path, o.fillRule || 'nonzero')
    if (measured) out.textBox = measured
  }
  const box = { width: Number(o.width) || 100, height: Number(o.height) || 60 }
  const place = textPlaceOf(o, out.textBox)
  const size = Number(o.fontSize) || 14
  const tapered = isTapered(place, box)
  let widest = 0 // the widest word, as a share of the line
  let height = 0
  let scale = 1
  let asked = false
  for (const [i, text] of words.split('\n').entries()) {
    if (pace.due()) await pace.rest()
    const style = Array.isArray(o.textLines) && o.textLines[i] && typeof o.textLines[i] === 'object' ? o.textLines[i] : {}
    const own = Number(style.fontSize) || size
    let longest = 0
    for (const word of text.split(/\s+/)) longest = Math.max(longest, word.length)
    const bold = style.weight ? style.weight === 'bold' : o.fontWeight === 'bold' || Number(o.fontWeight) >= 600
    const tracking = Number(o.letterSpacing) || 0
    // No word can overflow (a letter is never much wider than its size), and the box takes any number of lines.
    if (!tapered && longest * own * (1.1 + Math.max(0, tracking)) <= Math.min(place.wrap, place.room)) continue
    if (!asked) spend(words.length)
    asked = true
    const shown = o.textTransform === 'uppercase' ? text.toUpperCase() : text
    const wrapped = await wrapWords(shown, place.wrap, rulerFor({ size: own, family: o.fontFamily, bold, tracking }), pace)
    if (wrapped.widest > place.wrap * loose) scale = Math.min(scale, wrapped.scale)
    widest = Math.max(widest, wrapped.widest)
    height += wrapped.lines * own * 1.3
  }
  // A shape whose words sit in its calm part shrinks them until every line fits in it, too.
  if (tapered && height * scale > place.area.h - 10) scale = Math.min(scale, Math.max(SHRINK_FLOOR, (place.area.h - 10) / height))
  // A word that must stay whole gets a little less than the line PowerPoint has (an ellipse's is narrower than the canvas's).
  if (widest * scale > place.room * (scale < 1 ? SURE : loose)) scale = Math.max(SHRINK_FLOOR, Math.min(scale, (place.room * SURE) / widest))
  if (scale < 0.995) out.scale = Math.round(scale * 1000) / 1000
}

/**
 * What the canvas does to the words of a slate's notes: { fitted: by note id (slateToEditablePptx fitted), unfitted: the
 * notes past the file's limit, whose words keep their own size }.
 */
export async function fittedWords(notes, { loose = 1, limits = FIT_LIMITS, pace = pacer(limits) } = {}) {
  const fitted = {}
  const unfitted = []
  const rulers = new Map()
  const boxes = new Map()
  let letters = limits.letters
  const kit = {
    loose,
    pace,
    rulerFor(look) {
      const key = `${look.size} ${look.bold} ${look.tracking} ${look.family}`
      if (!rulers.has(key)) rulers.set(key, rulerOf(look))
      return rulers.get(key)
    },
    textBoxOf(path, rule) {
      const key = `${rule} ${path}`
      if (!boxes.has(key)) {
        if (pace.spent()) throw new OutOfTime()
        boxes.set(key, shapeTextBox(path, rule))
      }
      return boxes.get(key)
    },
    spend(count) {
      if (pace.spent() || count > letters) throw new OutOfTime()
      letters -= count
    },
  }
  for (const o of notes) {
    // (a drawing's note keeps old words that are neither shown nor in the file)
    if (o?.svgContent || (o?.artwork && !o.image)) continue
    const out = {}
    try {
      if (pace.due()) await pace.rest()
      await fittedNote(o, out, kit)
    } catch (error) {
      if (!(error instanceof OutOfTime)) throw error
      unfitted.push(o)
    }
    if (Object.keys(out).length) fitted[String(o.id)] = out
  }
  return { fitted, unfitted }
}

const NAMED = 5
/** The notes whose words were not measured, by their first words, for the export's card. */
export function unfittedWarnings(notes) {
  const called = (o) => { const words = String(o.text).slice(0, 200).replace(/\s+/g, ' ').trim(); return words.length > 40 ? `${words.slice(0, 39).trimEnd()}…` : words }
  const out = notes.slice(0, NAMED).map((o) => `The words on "${called(o)}" keep their own size and may run past their note: this slate has more text than one file can fit.`)
  const more = notes.length - out.length
  if (more > 0) out.push(`The words on ${more} more ${more === 1 ? 'note keep' : 'notes keep'} their own size, too.`)
  return [...new Set(out)]
}
