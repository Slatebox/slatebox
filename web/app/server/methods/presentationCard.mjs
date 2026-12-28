// The share card's words as paths. The PNG renderer (librsvg, in a child process) has none of
// the styles' web fonts and fetches nothing, so a card's title would fall back to a system serif.
// Each line is drawn here with opentype.js in a bundled font of the same kind (a condensed black
// for Anton, a serif for Fraunces, the hand of Caveat itself), as a <path> any renderer draws. Polish, Greek and
// Cyrillic letters come from the same face's other files. A line with a letter none of them holds (Chinese, Arabic)
// is left as text, for the server's own fonts (common/server-letters.mjs), and an emoji as a text of its own among the paths.
// With the design studio on, a caller hands the picture's own fonts (fonts: common/served-fonts.mjs pictureFonts),
// and a line in one of them, or with letters these faces lack, is drawn from the page's font files.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import opentype from 'opentype.js'
import { familiesOf, inColor, languageOf, lettersOf, plainText, UNSEEN, widthOfLetters } from '../common/letters.mjs'

// The style's font → a bundled @fontsource face of the same kind: [package, weight].
const FACES = {
  Anton: ['roboto-condensed', 900],
  Inter: ['roboto', 900],
  'Space Grotesk': ['ibm-plex-sans', 700],
  'IBM Plex Mono': ['ibm-plex-mono', 700],
  Fraunces: ['pt-serif', 700],
  'Abril Fatface': ['abril-fatface', 400],
  Caveat: ['caveat', 700],
  'PT Sans': ['pt-sans', 700],
}
const FALLBACK = ['roboto', 700]

// The node_modules that holds @fontsource: the Meteor server bundle's npm folder, or (outside
// Meteor, in the unit tests) the nearest one above this process's working directory.
export function fontHome() {
  const serverDir = globalThis.__meteor_bootstrap__?.serverDir
  const candidates = []
  if (serverDir) candidates.push(join(serverDir, 'npm'))
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    candidates.push(dir, join(dir, 'web', 'app'))
    if (dirname(dir) === dir) break
  }
  return candidates.find((dir) => existsSync(join(dir, 'node_modules', '@fontsource', 'roboto', 'package.json'))) || null
}

const drawnFace = (family, weight) => {
  const [pkg, w] = FACES[family] || FALLBACK
  const bold = weight === 'bold' || Number(weight) >= 600
  return { pkg, want: FACES[family] ? w : bold ? 700 : 400 }
}
const cache = new Map()
function face(family, weight, subset = 'latin') {
  const { pkg, want } = drawnFace(family, weight)
  const key = `${pkg}-${subset}-${want}`
  if (cache.has(key)) return cache.get(key)
  let font = null
  try {
    const home = fontHome()
    const file = home && join(home, 'node_modules', '@fontsource', pkg, 'files', `${pkg}-${subset}-${want}-normal.woff`)
    if (file && existsSync(file)) {
      const bytes = readFileSync(file)
      font = opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))
    }
  } catch (error) {
    console.warn('A share card font could not be read:', error.message)
  }
  cache.set(key, font)
  return font
}

// Every letter the plain file of every face holds: a line of these alone is drawn and measured in it, as it is.
const PLAIN = /^[\x20-\x7e\xa0-\xac\xae-\xff\u2013\u2014\u2018-\u201a\u201c-\u201e\u2022\u2026\u20ac]*$/
/** The files of a face a letter past those may be in, the likeliest first. */
const subsetsOf = (code) => {
  if (code < 0x250) return ['latin', 'latin-ext', 'vietnamese']
  if (code >= 0x370 && code < 0x400) return ['greek']
  if (code >= 0x400 && code < 0x530) return ['cyrillic', 'cyrillic-ext']
  if (code >= 0x1e00 && code < 0x1f00) return ['latin-ext', 'vietnamese']
  if (code >= 0x1f00 && code < 0x2000) return ['greek-ext']
  if (code < 0x2000 || code >= 0x2e80) return ['latin']
  return ['latin', 'latin-ext', 'cyrillic', 'math', 'symbols']
}

const MOST_KEPT = 20_000
const kept = new Map() // face → letter → { font, glyphs, shown, width (em) }, or { font: null, shown, width }
/** What a face knows of a letter (one of lettersOf), found once: its file, or none, and how far it moves the pen, in em. */
function letterIn(family, weight, letter) {
  const { pkg, want } = drawnFace(family, weight)
  const key = `${pkg}-${want}`
  if (!kept.has(key)) kept.set(key, new Map())
  const letters = kept.get(key)
  const had = letters.get(letter)
  if (had) return had
  const shown = [...letter].filter((ch) => !UNSEEN.test(ch))
  let font = null
  if (!inColor(letter)) for (const subset of subsetsOf(letter.codePointAt(0))) {
    const one = face(family, weight, subset)
    if (one && shown.every((ch) => one.charToGlyphIndex(ch) > 0)) { font = one; break }
  }
  const glyphs = font ? shown.map((ch) => font.charToGlyph(ch)) : null
  const found = { font, glyphs, shown: font ? shown.join('') : letter, width: font ? glyphs.reduce((sum, glyph) => sum + (glyph.advanceWidth || 0), 0) / font.unitsPerEm : widthOfLetters(letter) }
  if (letters.size >= MOST_KEPT) letters.clear()
  letters.set(letter, found)
  return found
}

/** A line past the plain letters in runs of one file, [{ font (null: none holds it), emoji (one alone), text, width (em) }]. Each letter is looked at once. */
function runsOf(line, family, weight) {
  const runs = []
  let last = null
  for (const letter of lettersOf(line)) {
    const { font, glyphs, shown, width } = letterIn(family, weight, letter)
    const run = runs.at(-1)
    const emoji = !font && inColor(letter)
    if (run && run.font === font && !emoji && !run.emoji) {
      if (font && last && glyphs.length) run.width += font.getKerningValue(last, glyphs[0]) / font.unitsPerEm
      run.text += shown
      run.width += width
    } else runs.push({ font, emoji, text: shown, width })
    last = glyphs?.at(-1) ?? null
  }
  return runs
}

// (a label may hold a line break: here it is a space)
const lineOf = (text) => plainText(text).replace(/[\t\n\r]/g, ' ').normalize('NFC')

/** The letters of a text no face of ours holds: the server's own fonts draw those, in a picture (server-letters.mjs). */
export function ogCardLacks(text, family, weight = 'normal') {
  if (PLAIN.test(text)) return []
  return readable(lineOf(text), (words) => [...new Set(lettersOf(words))].filter((letter) => letter.trim() && ![...letter].every((ch) => UNSEEN.test(ch)) && !letterIn(family, weight, letter).font), [])
}

const esc = (text) => String(text || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const ANCHORS = { middle: ['middle', 0.5], right: ['end', 1] }
const nameOf = (family, weight) => drawnFace(family, weight).pkg.split('-').map((word) => ({ ibm: 'IBM', pt: 'PT' }[word] ?? word[0].toUpperCase() + word.slice(1))).join(' ')

// The invisible second halves of characters (which form a sign or a letter is shown in): opentype.js throws on a text of
// nothing else.
const FORMS = /[\u180B-\u180D\uFE00-\uFE0F\u{E0100}-\u{E01EF}]/gu

/**
 * read(text), without the invisible letters where the font code cannot read it with them; else `none`: one text
 * never fails a whole picture. failed(error) is told of one that is left out. */
function readable(text, read, none, failed = () => {}) {
  let why = null
  for (const words of [String(text), String(text).replace(FORMS, '')]) {
    try { return read(words) } catch (error) { why = error }
  }
  failed(why)
  return none
}

// (never the words themselves in the log)
const cardTextFailed = (error) => console.warn('A line of a share card could not be drawn:', error?.message)

// A line in the picture's own fonts (common/served-fonts.mjs): what read(line) makes of it, or null for one the card's own
// face draws. One its font code cannot draw is the card's own face's too; only a picture past its limits stops here.
function inOwnFonts(fonts, how, read) {
  try {
    const line = fonts?.line(how)
    return line ? read(line) : null
  } catch (error) {
    if (error?.stops) throw error
    return null
  }
}

/**
 * One line of the card as a path (or, when no face of ours holds all its letters, as text; each emoji is a text either way).
 * For a line drawn as text, whose true width only the font that draws it knows: width, how wide it was taken to be, and
 * align, the side of that it keeps to ('left', 'middle', 'right'); room, how wide it may be at most (render-svg.mjs
 * keeps to it); around, the language written around it, for Chinese characters that could be of several.
 * failed(error): told when it cannot be drawn.
 */
export function ogCardText({ text, x, y, size, family, weight = 'normal', italic = false, fill, opacity = 1, fonts = null, failed = cardTextFailed, align = 'left', width = 0, room = null, around = null }) {
  const own = inOwnFonts(fonts, { text, size, family, weight, italic }, (line) => line.draw({ x, y, fill, opacity }))
  if (own !== null) return own
  const font = face(family, weight)
  const pathOf = (words) => font.getPath(words, x, y, size).toPathData(2)
  const drawn = (d) => `<path d="${d}" fill="${esc(fill)}" opacity="${opacity}"/>`
  if (font && PLAIN.test(text)) return drawn(readable(text, pathOf, '', failed))
  const line = lineOf(text)
  const asText = (words, left, wide, side, most = null) => {
    const language = languageOf(words, around)
    const [anchor, part] = ANCHORS[side] ?? []
    return `<text x="${anchor ? Math.round((left + wide * part) * 100) / 100 : left}" y="${y}"${anchor ? ` text-anchor="${anchor}"` : ''} font-family="${esc(familiesOf(font ? nameOf(family, weight) : family))}" font-weight="${font ? drawnFace(family, weight).want : weight}" font-size="${size}"${language ? ` xml:lang="${esc(language)}"` : ''} fill="${esc(fill)}" opacity="${opacity}"${most ? ` data-room="${Math.round(most * 100) / 100}"` : ''}>${esc(words)}</text>`
  }
  // (null: a letter no face of ours holds)
  const set = font && readable(line, (words) => {
    const runs = runsOf(words, family, weight)
    if (runs.some((run) => !run.font && !run.emoji)) return null
    let at = x
    let d = ''
    let emoji = ''
    for (const run of runs) {
      const wide = run.width * size
      if (run.emoji) emoji += asText(run.text, at, wide, 'middle')
      else d += run.font.getPath(run.text, at, y, size).toPathData(2)
      at += wide
    }
    return (d || !emoji ? drawn(d) : '') + emoji
  }, drawn(''), failed)
  return set || asText(line, x, width, align, room)
}

// A face's letters and the space between two of them, read once each.
const rulers = new WeakMap()
/**
 * How wide a line of plain letters is, added up letter by letter: the same number as the font code's own getAdvanceWidth,
 * which reads the line again from its start for every letter (15 seconds for one of 30,000).
 */
function plainWidth(font, text, size) {
  let ruler = rulers.get(font)
  if (!ruler) rulers.set(font, (ruler = { glyphs: new Map(), pairs: new Map() }))
  const scale = (1 / font.unitsPerEm) * size
  let x = 0
  let last = null
  for (const ch of text) {
    let glyph = ruler.glyphs.get(ch)
    if (!glyph) ruler.glyphs.set(ch, (glyph = font.charToGlyph(ch)))
    if (last) {
      const pair = last.index * 65536 + glyph.index
      let space = ruler.pairs.get(pair)
      if (space === undefined) ruler.pairs.set(pair, (space = font.getKerningValue(last, glyph)))
      x += space * scale
    }
    if (glyph.advanceWidth) x += glyph.advanceWidth * scale
    last = glyph
  }
  return x
}

/** How wide a line is drawn (0 with no font: the card keeps its own size). */
export function ogCardMeasure({ text, size, family, weight = 'normal', italic = false, fonts = null }) {
  const own = inOwnFonts(fonts, { text, size, family, weight, italic }, (line) => line.width)
  if (own !== null) return own
  const font = face(family, weight)
  if (!font) return 0
  if (PLAIN.test(text)) return readable(text, (words) => plainWidth(font, words, size), 0)
  return readable(lineOf(text), (words) => runsOf(words, family, weight).reduce((sum, run) => sum + run.width, 0) * size, 0)
}
