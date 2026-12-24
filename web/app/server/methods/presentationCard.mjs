// The share card's words as paths. The PNG renderer (librsvg, in a child process) has none of
// the styles' web fonts and fetches nothing, so a card's title would fall back to a system serif.
// Each line is drawn here with opentype.js in a bundled font of the same kind (a condensed black
// for Anton, a serif for Fraunces, the hand of Caveat itself), as a <path> any renderer draws. With the
// design studio on, a caller hands the picture's own fonts (fonts: common/served-fonts.mjs pictureFonts),
// and a line in one of them, or with letters these faces lack, is drawn from the page's font files.
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import opentype from 'opentype.js'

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

const cache = new Map()
function face(family, weight) {
  const [pkg, w] = FACES[family] || FALLBACK
  const bold = weight === 'bold' || Number(weight) >= 600
  const want = FACES[family] ? w : bold ? 700 : 400
  const key = `${pkg}-${want}`
  if (cache.has(key)) return cache.get(key)
  let font = null
  try {
    const home = fontHome()
    const file = home && join(home, 'node_modules', '@fontsource', pkg, 'files', `${pkg}-latin-${want}-normal.woff`)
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

const esc = (text) => String(text || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))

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

/** One line of the card as a path (or, with no font to draw it, as text). failed(error): told when it cannot be drawn. */
export function ogCardText({ text, x, y, size, family, weight = 'normal', italic = false, fill, opacity = 1, fonts = null, failed = cardTextFailed }) {
  const own = inOwnFonts(fonts, { text, size, family, weight, italic }, (line) => line.draw({ x, y, fill, opacity }))
  if (own !== null) return own
  const font = face(family, weight)
  if (!font) return `<text x="${x}" y="${y}" font-family="${esc(family)}, sans-serif" font-weight="${weight}" font-size="${size}" fill="${esc(fill)}" opacity="${opacity}">${esc(text)}</text>`
  const d = readable(text, (words) => font.getPath(words, x, y, size).toPathData(2), '', failed)
  return `<path d="${d}" fill="${esc(fill)}" opacity="${opacity}"/>`
}

/** How wide a line is drawn (0 with no font: the card keeps its own size). */
export function ogCardMeasure({ text, size, family, weight = 'normal', italic = false, fonts = null }) {
  const own = inOwnFonts(fonts, { text, size, family, weight, italic }, (line) => line.width)
  if (own !== null) return own
  const font = face(family, weight)
  return font ? readable(text, (words) => font.getAdvanceWidth(words, size), 0) : 0
}
