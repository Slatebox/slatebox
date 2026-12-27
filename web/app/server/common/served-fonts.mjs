// The words of the pictures the server draws (an agent's exports, a presentation's share card) in the slate's own fonts,
// as paths, so neither the PNG renderer nor whoever opens the file needs a font. Part of the design studio
// (settings.design.on): while it is off there is nothing here (null), and words are drawn as they always were
// (methods/presentationCard.mjs).
//
// The files are the ones the page itself is served (public/fonts), and only those that hold a letter the picture draws
// are opened. A letter the note's font lacks (Greek in a font with no Greek) is drawn in Roboto, Noto Sans or Open Sans,
// which between them write Latin, Cyrillic, Greek, Vietnamese, Devanagari and Hebrew. A letter none of them holds
// (Chinese, an emoji) stays text, for the server's own fonts in a PNG or PDF (common/server-letters.mjs) and its reader's
// in an SVG, and the picture is told of it (lacks).
//
// What it costs: a file opens in about 2 ms and holds about 0.6 MB. The server keeps at most MAX_OPEN open. One picture
// opens at most MAX_FILES of the fonts its notes name (a font past that is drawn in Roboto, and named: swapped). It
// spends at most MAX_MS on its words and draws at most MAX_DRAWN of them, past which it is refused, as any export is.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fontkit from 'fontkit'
import { fontNamed } from '../../imports/api/common/design/fonts/find.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { covers, findFontsDir, parseFontFaces } from './font-files.mjs'
import { languageOf, mayRunWide, widthOfLetters } from './letters.mjs'

export const MAX_FILES = 40
export const MAX_OPEN = 48
export const MAX_MS = 4000
const SPARE = ['Roboto', 'Noto Sans', 'Open Sans']
// How far a page leans a font that has no italic, and how much it thickens one that has no bold (in em).
const LEAN = 0.25
const THICKEN = 0.035

const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/
// What is no letter at all: controls, half characters, and signs that show nothing.
const NOTHING = /[\p{Cc}\p{Cs}\p{Default_Ignorable_Code_Point}\ufffe\uffff]/u
const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' })
const JOINS = new Set([0x200c, 0x200d])
// The letters methods/presentationCard.mjs holds in its own Roboto: words in it that need no others are left to it.
const PLAIN = /^[ -~\u00a0-\u00ff\u2013\u2014\u2018-\u201a\u201c-\u201e\u2020-\u2022\u2026\u20ac\u2122]*$/
// The words kept as shaped, and how many letters of a word are shaped at a time (a web address, a language with no spaces).
const MAX_WORDS = 6000
const LONG = 48

/** A picture's words took too long ('timeout') or came to too much ('too-large'): common/slate-export.mjs answers it as any export that does. */
export class PictureFontsError extends Error {
  constructor(code) {
    super(code === 'timeout' ? 'The words of this picture took too long to draw.' : 'The words of this picture are too many to draw.')
    this.name = 'PictureFontsError'
    this.code = code
    this.stops = true // (the picture, where a line the font code cannot draw is only left out: methods/presentationCard.mjs)
  }
}
// Past this much path data a picture's letters are drawn once each and used where they stand; past the second it is no
// file anyone gets (an export is at most 12 MB).
const SHARE_PAST = 2e6
const MAX_DRAWN = 12e6
const SHARE = Object.assign(new Error('share'), { stops: true })
const esc = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const round = (n) => Math.round(n * 100) / 100
const tenth = (n) => Math.round(n * 10) / 10

// ─── The files ─────────────────────────────────────────────────────────

let home
const sheets = new Map()
const sheet = (file) => {
  if (!sheets.has(file)) {
    let faces = []
    try { faces = parseFontFaces(readFileSync(join(home, file), 'utf8')) } catch (error) { console.warn('A list of fonts could not be read:', error.message) }
    sheets.set(file, faces)
  }
  return sheets.get(file)
}

/** The faces of a family of ours, `file` from public/fonts: [] for one a computer brings itself (Arial). */
function facesOf(font) {
  home ??= findFontsDir() || ''
  if (!home || !font || font.set === 'system') return []
  if (font.set === 'eager') return sheet('fonts.css').filter((face) => face.family === font.name)
  return sheet(join('lib', `${font.slug}.css`)).map((face) => ({ ...face, file: join('lib', face.file) }))
}

// The fonts open now, the last used at the end.
const opened = new Map()
export const openNow = () => opened.size
/** A font file open at a weight (a fontkit font), or null when it cannot be read. */
export function open(file, weight = null) {
  const key = `${file}@${weight ?? ''}`
  let font = opened.get(key)
  if (font === undefined) {
    font = null
    try {
      const bytes = readFileSync(file)
      font = fontkit.create(bytes)
      if (weight !== null && font.variationAxes?.wght) font = atWeight(font, bytes, weight)
    } catch (error) {
      console.warn('A font for the server\'s pictures could not be read:', file, error.message)
    }
  }
  opened.delete(key)
  opened.set(key, font)
  if (opened.size > MAX_OPEN) opened.delete(opened.keys().next().value)
  return font
}

/**
 * A variable woff2 font at one weight. fontkit follows the weight in such a file's widths but not in its outlines, so
 * each letter's points are moved here, by fontkit's own variation tables, the first time it is drawn.
 */
function atWeight(base, bytes, weight) {
  const axes = Object.entries(base.variationAxes)
  base.glyphForCodePoint(base.characterSet.at(-1)).path // (reads the letters)
  const plain = base._transformedGlyphs
  const Point = plain?.find((glyph) => glyph.points?.length)?.points[0].constructor
  if (!Point) return base
  const font = fontkit.create(bytes)
  font.variationCoords = axes.map(([tag, axis]) => (tag === 'wght' ? Math.min(axis.max, Math.max(axis.min, weight)) : axis.default))
  const moved = new Map()
  font._transformedGlyphs = new Proxy(plain, {
    get(list, at) {
      const glyph = list[at]
      if (typeof at !== 'string' || !/^\d+$/.test(at) || !glyph) return glyph
      if (!moved.has(at)) moved.set(at, moveGlyph(font, Number(at), glyph, Point))
      return moved.get(at)
    },
  })
  return font
}

function moveGlyph(font, id, glyph, Point) {
  const variation = font._variationProcessor
  const simple = glyph.numberOfContours > 0
  const source = simple ? glyph.points : glyph.components
  if (!variation || !source?.length) return glyph
  // A letter made of others moves their places, any other its points; four measuring points follow both.
  const points = simple ? source.map((p) => p.copy()) : source.map((c) => new Point(true, true, c.dx, c.dy))
  for (let i = 0; i < 4; i++) points.push(new Point(false, true, 0, 0))
  variation.transformPoints(id, points)
  if (simple) return { ...glyph, points: points.slice(0, -4) }
  return { ...glyph, components: source.map((c, i) => Object.assign(Object.create(Object.getPrototypeOf(c)), c, { dx: points[i].x, dy: points[i].y })) }
}

/** The files a family is drawn from at a weight and lean, as a page picks them, and what it draws on itself. */
function styleOf(font, weight, italic) {
  const faces = facesOf(font)
  if (!faces.length) return null
  const leaning = faces.filter((face) => (face.style === 'italic') === italic)
  const pool = leaning.length ? leaning : faces
  const off = (face) => (weight >= face.min && weight <= face.max ? 0 : Math.min(Math.abs(weight - face.min), Math.abs(weight - face.max)))
  const best = Math.min(...pool.map(off))
  const near = pool.filter((face) => off(face) === best)
  return { near, weight, thicken: weight >= 600 && near[0].max < 600, lean: italic && !leaning.length }
}

/**
 * The open font of a style that holds a character, or null. may(key): whether the picture may open that file; one it may
 * not is told to refused().
 */
function holding(style, code, may = null, refused = null) {
  for (const face of style?.near || []) {
    if (!covers(face, code)) continue
    const weight = face.max > face.min ? Math.min(face.max, Math.max(face.min, style.weight)) : null
    if (may && !may(`${face.file}@${weight}`)) {
      refused?.()
      continue
    }
    const font = open(join(home, face.file), weight)
    if (font?.hasGlyphForCodePoint(code)) return font
  }
  return null
}

/**
 * The font a share picture's title borrows for a letter its own faces lack (learn/course-og.mjs): undefined while the
 * studio is off, null when no font here holds it.
 */
export function spareFont(code, { on = designHere() } = {}) {
  if (!on || !(home ??= findFontsDir() || '')) return undefined
  if (NOTHING.test(String.fromCodePoint(code))) return null
  for (const name of SPARE) {
    const font = holding(styleOf(fontNamed(name), 700, false), code)
    if (font) return font
  }
  return null
}

// ─── A picture's words ─────────────────────────────────────────────────

/**
 * The words of a line in the order they stand on it, as the canvas sets them: the line runs from left to right, and
 * within it Hebrew, with the numbers and signs that follow it, runs from right to left.
 */
export function asSeen(words) {
  if (!words.some((word) => RIGHT_TO_LEFT.test(word))) return words
  const runs = []
  let held = [] // numbers and signs after Hebrew: they are part of its run only when more Hebrew, or a number, says so
  for (const word of words) {
    const last = runs.at(-1)
    if (RIGHT_TO_LEFT.test(word)) {
      if (last?.back) last.words.push(...held, word)
      else runs.push({ back: true, words: [word] })
      held = []
    } else if (last?.back && !/\p{L}/u.test(word)) {
      held.push(word)
      if (/\p{N}/u.test(word)) last.words.push(...held.splice(0))
    } else {
      if (!last || last.back) runs.push({ back: false, words: [...held, word] })
      else last.words.push(word)
      held = []
    }
  }
  if (held.length) runs.push({ back: false, words: held })
  return runs.flatMap((run) => (run.back ? run.words.reverse() : run.words))
}

/** A word as the parts it is shaped in: nearly always itself. */
function partsOf(word) {
  if (word.length <= LONG) return [word]
  const letters = [...word]
  return Array.from({ length: Math.ceil(letters.length / LONG) }, (_, i) => letters.slice(i * LONG, (i + 1) * LONG).join(''))
}

/**
 * The fonts of one picture (or one presentation): null while the design studio is off, or with no font files here.
 * → line({ text, size, family, weight, italic }) → { width, draw({ x, y, fill, opacity }) → SVG }, or null for words that
 *     need none of this (plain Roboto, or a font of the computer's own) and are drawn as they always were;
 *   files: the font files its notes' own fonts opened; lacks: the letters no font holds; swapped: the fonts past the picture's limit;
 *   whole(draw): a picture's document, drawn in steps (draw() is a generator), and defs(): the letters it keeps once, when
 *     its words come to very much (sharing()), kept(): how long those are;
 *   drew(): how much its words come to so far, and again(n): words of that much are used as they were drawn before.
 */
export function pictureFonts({ on = designHere(), maxFiles = MAX_FILES, maxMs = MAX_MS, now = () => performance.now() } = {}) {
  if (!on || !(home ??= findFontsDir() || '')) return null
  const files = new Set()
  const styles = new Map()
  let words = new Map()
  const lacks = new Set()
  const swapped = new Set()
  let shared = null
  let spent = 0
  let drew = 0
  const may = (key) => files.has(key) || (files.size < maxFiles && Boolean(files.add(key)))

  /** Words that come to so much more: the picture's letters are drawn once each past SHARE_PAST, and it is refused past MAX_DRAWN. */
  const add = (n) => {
    drew += n
    if (drew > MAX_DRAWN) throw new PictureFontsError('too-large')
    if (!shared && drew > SHARE_PAST) throw SHARE
  }

  const spend = (from) => {
    spent += now() - from
    if (spent > maxMs) throw new PictureFontsError('timeout')
  }

  /** The style a family's words are drawn in, and the spare fonts behind it. */
  const styleFor = (family, weight, italic) => {
    const key = `${family}|${weight}|${italic}`
    if (!styles.has(key)) {
      const font = fontNamed(family)
      const own = styleOf(font, weight, italic)
      const spares = SPARE.filter((name) => name !== font?.name).map((name) => styleOf(fontNamed(name), weight, italic)).filter(Boolean)
      styles.set(key, { key, name: own ? font.name : null, own, spares })
    }
    return styles.get(key)
  }

  /** → [the font a letter is drawn in or null, whether it is the family's own] */
  const fontFor = (style, code) => {
    const own = holding(style.own, code, may, () => swapped.add(style.name))
    if (own) return [own, true]
    for (const spare of style.spares) {
      const font = holding(spare, code)
      if (font) return [font, false]
    }
    return [null, false]
  }

  /** Part of a word in a style: its width and its letters from where it starts (em), and the letters nothing holds. */
  const shape = (style, word) => {
    const id = `${style.key}\n${word}`
    const had = words.get(id)
    if (had) return had
    const from = now()
    const made = { width: 0, letters: [], gaps: [] }
    let run = ''
    let font
    let own = false
    const flush = () => {
      if (run && font) {
        const laid = font.layout(run)
        const scale = 1 / font.unitsPerEm
        laid.glyphs.forEach((glyph, i) => {
          const p = laid.positions[i]
          made.letters.push({ glyph, scale, own, x: made.width + p.xOffset * scale, y: p.yOffset * scale })
          made.width += p.xAdvance * scale
        })
      } else if (run) {
        for (const { segment } of segmenter.segment(run)) lacks.add(segment)
        const width = widthOfLetters(run)
        made.gaps.push({ text: run, x: made.width, width })
        made.width += width
      }
      run = ''
    }
    for (const ch of word) {
      const code = ch.codePointAt(0)
      const joins = JOINS.has(code)
      if (joins ? !font : NOTHING.test(ch)) {
        if (run && !font && !/[\p{Cc}\p{Cs}]/u.test(ch)) run += ch // (part of a sign kept as text: an emoji of several)
        continue
      }
      // A mark stays with the letter it sits on, where that letter's font holds it.
      const [next, mine] = joins || (font && /\p{M}/u.test(ch) && font.hasGlyphForCodePoint(code)) ? [font, own] : fontFor(style, code)
      if (next !== font) flush()
      font = next
      own = mine
      run += ch
    }
    flush()
    spend(from)
    if (words.size >= MAX_WORDS) words = new Map()
    words.set(id, made)
    return made
  }

  /** A letter's outline: as path data where it stands, or (shared) once in the picture and used there. */
  const letter = ({ glyph, scale, y: up }, x, y, size, lean) => {
    const at = x + up * lean * size
    const line = y - up * size
    if (shared) {
      let kept = shared.get(glyph)?.[lean ? 1 : 0]
      if (!kept) {
        const both = shared.get(glyph) || []
        kept = both[lean ? 1 : 0] = { id: `sb-l${shared.count++}`, d: pathOf(glyph, scale * 1000, 0, 0, lean, tenth) }
        shared.set(glyph, both)
        shared.letters += kept.d.length + 30
      }
      return kept.d && `<use href="#${kept.id}" transform="translate(${round(at)} ${round(line)}) scale(${Math.round(size * 1000) / 1e6})"/>`
    }
    return pathOf(glyph, scale * size, at, line, lean, round)
  }

  return {
    files,
    lacks,
    swapped,
    line({ text, size, family, weight = 'normal', italic = false }) {
      const heavy = weight === 'bold' ? 700 : Number(weight) || 400
      const style = styleFor(family || '', heavy, Boolean(italic))
      if ((!style.own || (style.name === 'Roboto' && !italic)) && PLAIN.test(text ?? '')) return null
      const said = String(text ?? '').replace(/\s/g, ' ').normalize('NFC')
      const parts = asSeen(said.split(' ')).map((word) => partsOf(word).map((part) => shape(style, part)))
      const space = shape(style, '\u00a0').width
      const width = parts.reduce((sum, word) => word.reduce((all, part) => all + part.width, sum), space * (parts.length - 1))
      const draw = ({ x, y, fill, opacity = 1 }) => {
        const from = now()
        // (what a font with no bold or italic is given is not given to the letters it borrows, which have their own)
        const lean = style.own?.lean ? LEAN : 0
        let d = ''
        let borrowed = ''
        let rest = ''
        let pen = 0
        for (const word of parts) {
          for (const part of word) {
            for (const one of part.letters) {
              if (one.own || !(style.own?.thicken || lean)) d += letter(one, x + (pen + one.x) * size, y, size, lean)
              else borrowed += letter(one, x + (pen + one.x) * size, y, size, 0)
            }
            for (const gap of part.gaps) rest += asText(gap, x + (pen + gap.x + gap.width / 2) * size, y, size, `font-weight="${heavy}" fill="${esc(fill)}" opacity="${opacity}"`)
            pen += part.width
          }
          pen += space
        }
        const thick = style.own?.thicken ? ` stroke="${esc(fill)}" stroke-linejoin="round" stroke-width="${shared ? THICKEN * 1000 : round(THICKEN * size)}"` : ''
        const paint = `fill="${esc(fill)}" opacity="${opacity}"`
        spend(from)
        add(d.length + borrowed.length)
        const drawn = (words, more) => words && (shared ? `<g ${paint}${more}>${words}</g>` : `<path d="${words}" ${paint}${more}/>`)
        return drawn(d, thick) + drawn(borrowed, '') + rest
      }
      return { width: width * size, draw }
    },
    drew: () => drew,
    again: add,
    sharing: () => Boolean(shared),
    kept: () => shared?.letters ?? 0,
    /** The picture draw() makes, drawn again with each letter once when its words come to very much. */
    * whole(draw) {
      shared = null
      drew = 0
      spent = 0
      try {
        return yield* draw()
      } catch (stop) {
        if (stop !== SHARE) throw stop
      }
      shared = Object.assign(new Map(), { count: 0, letters: 0 })
      drew = 0
      return yield* draw()
    },
    defs: () => (shared?.size ? `<defs>${[...shared.values()].flat().filter((one) => one?.d).map(({ id, d }) => `<path id="${id}" d="${d}"/>`).join('')}</defs>` : ''),
  }
}

/** Letters no font here holds, as text in the middle of their place: only the font that draws them knows their width. */
function asText({ text, width }, x, y, size, paint) {
  const language = languageOf(text)
  return `<text x="${round(x)}" y="${round(y)}" text-anchor="middle" font-family="sans-serif" font-size="${size}"${language ? ` xml:lang="${esc(language)}"` : ''}${mayRunWide(text) ? ` data-room="${round(width * size)}"` : ''} ${paint}>${esc(text)}</text>`
}

const COMMANDS = { moveTo: 'M', lineTo: 'L', quadraticCurveTo: 'Q', bezierCurveTo: 'C', closePath: 'Z' }
function pathOf(glyph, scale, x, y, lean, tidy) {
  let d = ''
  for (const { command, args } of glyph.path.commands) {
    d += COMMANDS[command]
    for (let i = 0; i < args.length; i += 2) d += `${i ? ' ' : ''}${tidy(x + (args[i] + args[i + 1] * lean) * scale)} ${tidy(y - args[i + 1] * scale)}`
  }
  return d
}
