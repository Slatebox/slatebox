// The fonts a slate's words are measured and drawn with on the server, so an export wraps and reads
// as the canvas does (note-words.mjs lays the words out; slate-export-svg.mjs draws them).
//
//   a font the canvas hosts itself (public/fonts)  → that same file, at the note's own weight;
//   a font of the design studio (public/fonts/lib)  → the same, while the studio is on;
//   another bundled face (@fontsource)             → its file, regular or bold;
//   Arial, Helvetica, sans-serif and the like      → Roboto's letters set at Arial's widths, so every
//                                                    line breaks and ends where the canvas's does;
//   Times, Georgia, serif                          → PT Serif; Courier, monospace → Courier Prime.
//
// Words come back as path data, so a file needs no font where it is opened. A letter no bundled font
// holds (an emoji, Chinese, Hebrew) is left as text for the fonts where the file is drawn (missing), and
// the picture says so (slate-picture.mjs). Nothing is fetched.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import * as fontkit from 'fontkit'
import { fontHome } from '../methods/presentationCard.mjs'
import { designHere } from '../../imports/api/common/design/flag.mjs'
import { fontNamed } from '../../imports/api/common/design/fonts/find.mjs'
import { covers, findFontsDir, parseFontFaces } from './font-files.mjs'
import { lettersOf, RIGHT_TO_LEFT, UNSEEN, widthOfLetters } from './letters.mjs'

// The words kept as shaped (per font, and the letters of all of them together), the outlines they are made of, and the font
// files kept open. What is kept of a word holds outlines only, never the font: a file is let go once it is no longer open here.
const MAX_WORDS = 4000
const MAX_LETTERS = 120000
const MAX_PATHS = 12000
const MAX_FONTS = 48
/** What is kept now, for the test: files open, fonts named, outlines, letters of words. */
export const kept = () => ({ files: opened.size, fonts: fonts.size, paths: paths.size, letters: lettersKept })

// Arial's (Helvetica's) widths for the characters from space to ~, in thousandths of the size.
const ARIAL = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]
const ARIAL_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584]
const ARIAL_METRICS = { ascent: 0.905, descent: 0.212 }

const SERIF = /times|georgia|garamond|palatino|cambria|(^|[^-])\bserif\b/i
const MONO = /courier|mono|consolas|menlo/i

// The @fontsource files a character may be in, the likeliest first.
const subsetOf = (code) => {
  if (code < 0x100 || (code >= 0x2000 && code <= 0x206f) || code === 0x20ac || code === 0x2122) return ['latin', 'latin-ext']
  // (ı Œ œ and the accents that stand alone are in the files of the plain letters)
  if (code === 0x131 || code === 0x152 || code === 0x153 || (code >= 0x2c6 && code <= 0x2dc)) return ['latin', 'latin-ext']
  if (code < 0x250 || (code >= 0x1e00 && code <= 0x1eff)) return ['latin-ext', 'latin', 'vietnamese']
  if (code >= 0x370 && code < 0x400) return ['greek']
  if (code >= 0x400 && code < 0x530) return ['cyrillic', 'cyrillic-ext']
  if (code >= 0x900 && code < 0x980) return ['devanagari']
  return ['math', 'symbols', 'latin-ext']
}

// The font files open now, the last used at the end.
const opened = new Map()
const names = new WeakMap() // font → its file and weight
/** Whether an open font has a letter; one that cannot say has none, and the letter is borrowed. */
const holds = (font, code) => { try { return Boolean(font?.hasGlyphForCodePoint(code)) } catch { return false } }
/** One font file, open: → a fontkit font or null. weight: for a variable font. */
function open(file, weight = null) {
  const key = `${file}@${weight ?? ''}`
  if (opened.has(key)) {
    const had = opened.get(key)
    opened.delete(key)
    opened.set(key, had)
    return had
  }
  let font = null
  try {
    if (existsSync(file)) {
      const bytes = readFileSync(file)
      font = fontkit.create(bytes)
      if (weight !== null && font.variationAxes?.wght) font = atWeight(font, bytes, weight)
      // (a damaged file opens and fails at the first question: asked here, it costs its words their look, never the picture)
      if (![font.unitsPerEm, font.ascent, font.descent, font.glyphForCodePoint(32).advanceWidth].every(Number.isFinite) || !(font.unitsPerEm > 0)) throw new Error('damaged')
    }
  } catch (error) {
    font = null
    console.warn('A font for exports could not be read:', error.message)
  }
  if (opened.size >= MAX_FONTS) opened.delete(opened.keys().next().value)
  opened.set(key, font)
  if (font) names.set(font, key)
  return font
}

/**
 * A variable woff2 font at one weight. fontkit reads such a file's letters only at its default weight
 * (its widths follow the weight, its outlines do not), so each letter's points are moved here, by
 * fontkit's own variation tables, the first time it is drawn.
 */
function atWeight(base, bytes, weight) {
  const axes = Object.entries(base.variationAxes)
  base.glyphForCodePoint(base.characterSet.at(-1)).path // (reads the letters)
  const plain = base._transformedGlyphs
  if (!plain) return base.getVariation ? base.getVariation({ wght: weight }) : base
  const font = fontkit.create(bytes)
  font.variationCoords = axes.map(([tag, axis]) => (tag === 'wght' ? Math.min(axis.max, Math.max(axis.min, weight)) : axis.default))
  const Point = plain.find((glyph) => glyph.points?.length)?.points[0].constructor
  if (!Point) return base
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
  const processor = font._variationProcessor
  const simple = glyph.numberOfContours > 0
  const source = simple ? glyph.points : glyph.components
  if (!processor || !source?.length) return glyph
  // A letter made of others moves their places; any other moves its points. Four measuring points follow both.
  const points = simple ? source.map((p) => p.copy()) : source.map((c) => new Point(true, true, c.dx, c.dy))
  for (let i = 0; i < 4; i++) points.push(new Point(false, true, 0, 0))
  processor.transformPoints(id, points)
  if (simple) return { ...glyph, points: points.slice(0, -4) }
  return { ...glyph, components: source.map((c, i) => Object.assign(Object.create(Object.getPrototypeOf(c)), c, { dx: points[i].x, dy: points[i].y })) }
}
let hosted = null
/** The canvas's own faces: { dir, faces } (no faces when this server has no font files). */
function hostedFaces() {
  if (hosted) return hosted
  const dir = findFontsDir()
  hosted = { dir, faces: dir ? parseFontFaces(readFileSync(join(dir, 'fonts.css'), 'utf8')) : [] }
  return hosted
}

const sheets = new Map()
/** The faces of a font of ours the page asks for by name (public/fonts/lib), while the design studio is on: [] otherwise. */
function libraryFaces(font) {
  const { dir } = hostedFaces()
  if (!dir || !designHere() || !font || font.set === 'system' || font.set === 'eager' || font.name === 'Roboto') return [] // (Roboto is bundled)
  if (!sheets.has(font.slug)) {
    let faces = []
    try {
      faces = parseFontFaces(readFileSync(join(dir, 'lib', `${font.slug}.css`), 'utf8')).map((face) => ({ ...face, file: join('lib', face.file) }))
    } catch (error) {
      console.warn('A list of fonts could not be read:', error.message)
    }
    sheets.set(font.slug, faces)
  }
  return sheets.get(font.slug)
}
/** The studio's fonts among these that this server has no files of, so their words are drawn in Roboto: their names. */
export const fontsMissing = (families) => (!designHere() ? [] : [...new Set(families.map(fontNamed).filter((font) => font?.set === 'design' && !libraryFaces(font).length).map((font) => font.name))])

const slugOf = (family) => family.toLowerCase().replace(/[^a-z0-9]+/g, '-')
let home
const packaged = (slug, subset, weight, italic) => {
  home ??= fontHome() || ''
  return home ? join(home, 'node_modules', '@fontsource', slug, 'files', `${slug}-${subset}-${weight}-${italic ? 'italic' : 'normal'}.woff`) : ''
}

/** The face a family is drawn with: { at(code) → open font | null, bold, slant: drawn on, arial }. */
function faceFor(family, weight, italic) {
  const heavy = weight >= 600
  const names = String(family || '').split(',').map((name) => name.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean)
  for (const name of names) {
    const { dir, faces } = hostedFaces()
    const served = faces.filter((face) => face.family.toLowerCase() === name.toLowerCase())
    const own = served.length ? served : libraryFaces(fontNamed(name))
    if (own.length) {
      const styled = own.filter((face) => (face.style === 'italic') === italic)
      const pool = styled.length ? styled : own
      const off = (face) => (weight >= face.min && weight <= face.max ? 0 : Math.min(Math.abs(weight - face.min), Math.abs(weight - face.max)))
      const best = Math.min(...pool.map(off))
      const near = pool.filter((face) => off(face) === best)
      return {
        at: (code) => {
          for (const face of near) {
            if (!covers(face, code)) continue
            const font = open(join(dir, face.file), face.max > face.min ? Math.min(face.max, Math.max(face.min, weight)) : null)
            // (the file says which letters it has: its list names whole ranges, and a font may lack some of one)
            if (holds(font, code)) return font
          }
          return null
        },
        // The browser thickens or leans a face it has no bold or italic of; so does the export.
        bold: heavy && near[0].max < 600,
        slant: italic && !styled.length,
        own: true,
      }
    }
    const slug = slugOf(name)
    if (/^[a-z]/.test(slug) && existsSync(packaged(slug, 'latin', 400, false))) return { ...bundled(slug, heavy, italic), own: true }
  }
  const list = names.join(',')
  if (MONO.test(list)) return bundled('courier-prime', heavy, italic)
  if (SERIF.test(list) && !/sans-serif/i.test(list)) return bundled('pt-serif', heavy, italic)
  return { ...bundled('roboto', heavy, italic), arial: heavy ? ARIAL_BOLD : ARIAL }
}

function bundled(slug, heavy, italic) {
  const bold = heavy && existsSync(packaged(slug, 'latin', 700, false))
  const weight = bold ? 700 : 400
  const leans = italic && existsSync(packaged(slug, 'latin', weight, true))
  return {
    at: (code) => {
      for (const subset of subsetOf(code)) {
        const font = open(packaged(slug, subset, weight, leans))
        if (holds(font, code)) return font
      }
      return null
    },
    bold: heavy && !bold,
    slant: italic && !leans,
  }
}

const JOINERS = new Set([0x200d, 0xfe0e, 0xfe0f])

/** A character's Arial width in em (an accented letter's is its plain letter's), or null. */
function arialWidth(table, ch) {
  const code = ch.normalize('NFD').codePointAt(0)
  return code >= 32 && code <= 126 ? table[code - 32] / 1000 : null
}

const round = (n) => Math.round(n * 100) / 100
// A letter's outline at one size, from the point its left edge and baseline meet: drawn once, then only placed.
const MAX_OUTLINES = 6000
const outlines = new Map()
const paths = new Map()
let pathCount = 0
/** A letter's own outline, as { id, commands }: the same one however often its file is opened again. */
function pathOf(font, glyph) {
  const key = `${names.get(font)} ${glyph.id}`
  let path = paths.get(key)
  if (!path) {
    if (paths.size >= MAX_PATHS) paths.delete(paths.keys().next().value)
    paths.set(key, path = { id: ++pathCount, commands: glyph.path.commands })
  }
  return path
}
/** The box around a letter's points, which its lines stay in. */
function boxOf(path) {
  if (!path.box) {
    const box = { left: Infinity, right: -Infinity, up: -Infinity, down: Infinity }
    for (const { args } of path.commands) for (let i = 0; i + 1 < args.length; i += 2) { box.left = Math.min(box.left, args[i]); box.right = Math.max(box.right, args[i]); box.up = Math.max(box.up, args[i + 1]); box.down = Math.min(box.down, args[i + 1]) }
    path.box = box
  }
  return path.box
}
function outline({ path, scale, sx }, size, lean) {
  const key = `${path.id} ${size} ${sx} ${lean}`
  const had = outlines.get(key)
  if (had !== undefined) return had
  let d = ''
  // Each point is told from the last, as rounded, so nothing drifts.
  let [px, py, startX, startY] = [0, 0, 0, 0]
  const tell = (value, first) => (first || value < 0 ? '' : ' ') + round(value)
  for (const { command, args } of path.commands) {
    if (command === 'closePath') {
      d += 'z'
      px = startX
      py = startY
      continue
    }
    d += command === 'moveTo' ? 'm' : command === 'lineTo' ? 'l' : command === 'quadraticCurveTo' ? 'q' : 'c'
    let [nx, ny] = [px, py]
    for (let i = 0; i < args.length; i += 2) {
      const up = args[i + 1] * scale
      nx = round((args[i] * scale * sx + up * lean) * size)
      ny = round(-up * size)
      d += tell(nx - px, i === 0) + tell(ny - py)
    }
    px = nx
    py = ny
    if (command === 'moveTo') {
      startX = px
      startY = py
    }
  }
  if (outlines.size >= MAX_OUTLINES) outlines.delete(outlines.keys().next().value)
  const made = { d, id: `L${createHash('sha1').update(d).digest('base64url').slice(0, 8)}` } // the same letter has the same name in every file
  outlines.set(key, made)
  return made
}

// A word past this many letters (a code, a web address, a language written without spaces) is shaped in parts: shaping
// takes longer than in step with its length.
const LONG = 80
/** A word as the parts it is shaped in: nearly always itself. */
export function partsOf(word) {
  if (word.length <= LONG) return [word]
  const letters = [...word]
  return Array.from({ length: Math.ceil(letters.length / LONG) }, (_, i) => letters.slice(i * LONG, (i + 1) * LONG).join(''))
}

const fonts = new Map()
let lettersKept = 0
/**
 * The font a note's words are set in.
 * → { ascent, descent (em), width(word) (em), draw(line, x, y, size, spacing) → { d, missing, whole, failed }, bold, slant, lacks(line) }
 *   width and draw take plain words; the space between two is `space` em wide. missing: the runs of letters
 *   no bundled font holds, each { text, x, width }, to be drawn as text in the middle of its place. whole: the
 *   line reads right to left, or is all such letters: it is one run of text, for the caller to set where the
 *   line goes (there is no d). failed: why letters of the line could not be drawn, or null. lacks: the letters of a line no bundled font holds. draw with `shared` (a Map)
 *   puts each letter's outline there once (id → path data) and answers with uses of them, for a slate of many words.
 *   long(word, spacing): how far draw goes on for this word. places(word, spacing): where draw puts its letters, [{ text, from, to }] in em from the word's start (letters joined in one sign are one text), or null when that cannot be told.
 */
export function noteFont({ family = '', weight = 400, italic = false } = {}) {
  const key = `${family}|${weight}|${italic}|${designHere()}`
  const known = fonts.get(key)
  if (known) return known
  const face = faceFor(family, weight, italic)
  const fallback = face.arial ? null : bundled('roboto', weight >= 600, italic)
  // The widest of the bundled faces, for letters the others lack (Hindi).
  const last = bundled('noto-sans', weight >= 600, italic)
  const main = face.at(72) || fallback?.at(72)
  const em = main?.unitsPerEm || 1000
  const words = new Map()

  /** A word shaped once: its width and its letters' outlines, in em. loose: letters apart, so none are joined. */
  const shape = (word, loose) => {
    const id = loose ? `\u0000${word}` : word
    const had = words.get(id)
    if (had) return had
    const letters = []
    const missing = []
    const stands = [] // how many characters each sign stands for, and where: { chars, from, to, at }
    let width = 0
    let run = ''
    let from = null
    let count = 0
    let own = false
    let failed = null
    const flush = () => {
      if (!run) return
      const start = width
      if (!from) {
        width += widthOfLetters(run)
        const chars = [...run].length, each = (width - start) / chars
        missing.push({ text: run, x: start, at: count, width: width - start, count: chars })
        for (let i = 0; i < chars; i += 1) stands.push({ chars: 1, from: start + i * each, to: start + (i + 1) * each, at: count + i })
      } else try {
        own ||= /\p{L}/u.test(run)
        const how = loose ? { liga: false, clig: false } : undefined
        let font = from
        let laid
        try {
          laid = from.layout(run, how)
          for (const { path } of laid.glyphs) path.commands.length // (read here, so one that cannot be is known now)
        } catch (error) {
          // letters this font's own code cannot read are drawn in the plain one
          font = fallback?.at(run.codePointAt(0))
          if (!font || font === from) throw error
          laid = font.layout(run, how)
        }
        const scale = 1 / font.unitsPerEm
        let natural = 0
        for (const p of laid.positions) natural += p.xAdvance * scale
        // Arial's own width for these letters, when they are set in place of Arial.
        const asArial = face.arial ? [...run].reduce((sum, ch) => (sum === null ? null : (arialWidth(face.arial, ch) ?? NaN) + sum), 0) : null
        const target = asArial !== null && Number.isFinite(asArial) ? asArial : natural
        const sx = natural > 0 ? target / natural : 1
        let x = 0
        const placed = laid.glyphs.flatMap((glyph, i) => {
          const p = laid.positions[i]
          const left = x
          x += p.xAdvance * scale
          stands.push({ chars: glyph.codePoints?.length ?? 0, from: start + left * sx, to: start + x * sx, at: count + i })
          return glyph.path.commands.length ? [{ path: pathOf(font, glyph), scale, sx, x: start + (left + p.xOffset * scale) * sx, y: p.yOffset * scale, at: count + i }] : []
        })
        letters.push(...placed)
        width += target
      } catch (error) {
        // letters the font code cannot read are left out alone, their place kept: one odd word never fails a picture
        failed = String(error?.message)
        width = start + [...run].length * 0.56
      }
      count += [...run].length
      run = ''
    }
    for (const ch of word) {
      const code = ch.codePointAt(0)
      const font = JOINERS.has(code) ? from : face.at(code) || fallback?.at(code) || last.at(code) || null
      if (!font && !JOINERS.has(code) && UNSEEN.test(ch)) continue
      if (run && font !== from) flush()
      from = font
      run += ch
    }
    flush()
    const made = { width, letters, missing, stands, count, own, failed }
    if (words.size >= MAX_WORDS) {
      const [oldest, { count: letters }] = words.entries().next().value
      words.delete(oldest)
      lettersKept = Math.max(0, lettersKept - letters)
    }
    // (past what all fonts together may keep, every font starts anew)
    if (lettersKept > MAX_LETTERS) { fonts.clear(); lettersKept = 0 }
    words.set(id, made)
    lettersKept += count
    return made
  }

  const space = face.arial ? face.arial[0] / 1000 : main ? (main.glyphForCodePoint(32)?.advanceWidth ?? em * 0.28) / em : 0.28
  const made = {
    ascent: face.arial ? ARIAL_METRICS.ascent : main ? main.ascent / em : 0.9,
    descent: face.arial ? ARIAL_METRICS.descent : main ? -main.descent / em : 0.22,
    space,
    bold: face.bold,
    slant: face.slant,
    long: (word, spacing = 0) => partsOf(word).reduce((sum, part) => { const { width, count } = shape(part, Boolean(spacing)); return sum + width + count * spacing }, 0),
    width: (word, loose = false) => partsOf(word).reduce((sum, part) => sum + shape(part, loose).width, 0),
    places(word, spacing = 0) {
      const out = []
      let pen = 0
      for (const part of partsOf(word)) {
        const { width, count, stands } = shape(part, Boolean(spacing)), signs = lettersOf(part)
        // (the font code forgets what a sign stands for that was first drawn as a part of another, as the A of an Å: one character then, or none, whichever comes to the word)
        const sum = stands.reduce((all, { chars }) => all + chars, 0), bare = stands.filter(({ chars }) => !chars).length, each = sum + bare === [...part].length ? 1 : 0
        let text = '', has = 0, told = 0, from = null, to = 0
        // (a letter of several signs, and several letters in one, end where both do)
        for (const sign of stands) {
          from ??= sign.from + sign.at * spacing; to = Math.max(to, sign.to + (sign.at + 1) * spacing); told += sign.chars || each
          while (has < told && signs.length) { const next = signs.shift(); text += next; has += [...next].length }
          if (has === told && text) { out.push({ text, from: pen + from, to: pen + to }); text = ''; from = null }
        }
        if (signs.length || text || told !== has) return null
        pen += width + count * spacing
      }
      return out
    },
    /** How far a word's ink reaches past its width and its line, in em: { left, right, up, down }, below 0 where it does not. Of its letters no bundled font holds nothing is said. */
    past(word, spacing = 0) {
      const box = { left: Infinity, right: -Infinity, up: -Infinity, down: Infinity }, lean = face.slant ? 0.25 : 0, more = face.bold ? 1 / 60 : 0
      let pen = 0
      for (const part of partsOf(word)) {
        const { width, count, letters } = shape(part, Boolean(spacing))
        for (const { path, scale, sx, x, y, at } of letters) {
          const { left, right, up, down } = boxOf(path), start = pen + x + at * spacing + y * lean
          box.left = Math.min(box.left, start + left * scale * sx + Math.min(0, down * scale * lean)); box.right = Math.max(box.right, start + right * scale * sx + Math.max(0, up * scale * lean))
          box.up = Math.max(box.up, y + up * scale); box.down = Math.min(box.down, y + down * scale)
        }
        pen += width + count * spacing
      }
      return box.right > box.left ? { left: more - box.left, right: box.right + more - pen, up: box.up + more - 1, down: more - box.down - 0.25 } : {}
    },
    lacks: (line) => line.split(' ').filter(Boolean).flatMap(partsOf).flatMap((word) => shape(word, false).missing).flatMap((gap) => lettersOf(gap.text)),
    /** How far a line's letters reach up and down from its middle (em), or null when one of them is drawn in another font than the note's own. */
    reach(line, loose = false) {
      if (!face.own || [...line].some((ch) => !UNSEEN.test(ch) && ch !== ' ' && !face.at(ch.codePointAt(0)))) return null
      let up = -Infinity, down = -Infinity
      for (const word of line.split(' ').filter(Boolean).flatMap(partsOf).map((each) => shape(each, loose))) {
        if (word.failed || word.missing.length) return null
        for (const { path, scale, y } of word.letters) for (const { args } of path.commands) for (let i = 1; i < args.length; i += 2) {
          up = Math.max(up, y + args[i] * scale)
          down = Math.max(down, -y - args[i] * scale)
        }
      }
      // (a face the browser thickens grows by a little on every side)
      const middle = (made.ascent - made.descent) / 2, more = face.bold ? 0.02 : 0
      return up > -Infinity ? { up: up - middle + more, down: down + middle + more } : null
    },
    /** One line as path data, its first letter's left edge at x and its baseline at y. */
    draw(line, x, y, size, spacing = 0, shared = null) {
      const loose = Boolean(spacing)
      const words = line.split(' ').filter(Boolean).flatMap(partsOf).map((word) => shape(word, loose))
      if (RIGHT_TO_LEFT.test(line) || (words.some((word) => word.missing.length) && !words.some((word) => word.own))) return { d: '', missing: [], whole: true, failed: null }
      let d = ''
      let pen = 0
      const missing = []
      const lean = face.slant ? 0.25 : 0
      for (const part of line.split(/( )/).flatMap(partsOf)) {
        if (!part) continue
        if (part === ' ') {
          pen += space + spacing
          continue
        }
        const word = shape(part, loose)
        for (const letter of word.letters) {
          const left = pen + letter.x + letter.at * spacing + letter.y * lean
          const at = [round(x + left * size), round(y - letter.y * size)]
          const made = outline(letter, size, lean)
          if (shared) {
            shared.set(made.id, made.d)
            d += `<use href="#${made.id}" x="${at[0]}" y="${at[1]}"/>`
          } else d += `M${at[0]} ${at[1]}${made.d}`
        }
        for (const gap of word.missing) {
          const at = x + (pen + gap.x + gap.at * spacing) * size
          const wide = (gap.width + gap.count * spacing) * size
          // Words beside each other that are all such letters are one run: their own font spaces them.
          const before = missing.at(-1)
          if (before?.open && !gap.at) Object.assign(before, { text: `${before.text} ${gap.text}`, width: at + wide - before.x })
          else missing.push({ text: gap.text, x: at, width: wide })
          missing.at(-1).open = gap.at + gap.count === word.count && (gap.at === 0)
        }
        if (!word.missing.length && missing.length) missing.at(-1).open = false
        pen += word.width + word.count * spacing
      }
      return { d, missing, whole: false, failed: words.find((word) => word.failed)?.failed ?? null }
    },
  }
  if (fonts.size >= MAX_FONTS * 2) { fonts.clear(); lettersKept = 0 }
  fonts.set(key, made)
  return made
}
