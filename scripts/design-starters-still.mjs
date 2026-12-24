// A design starter's page, checked and drawn without a browser: the words measured with the font files the app
// serves (fontkit) and wrapped the way the engine wraps them (slateboxjs core/wrapText), and the page's shapes and
// drawings put into one SVG a picture library can draw, so a test can read the colors behind every word.
//
// This is a stand-in for the canvas, for tests that run in seconds: scripts/design-starters.spec.mjs draws the same
// pages with the real engine in Chromium. Where the two disagree, the browser is right.
import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { open } from '../web/app/server/common/served-fonts.mjs'
import { SMALLEST_WORDS, pagePlaces } from '../web/app/imports/api/common/library-designs/kit.mjs'

const require = createRequire(new URL('../web/app/package.json', import.meta.url))
const fontkit = require('fontkit')
const fontFile = (path) => fileURLToPath(new URL(`../web/app/public/fonts/${path}`, import.meta.url))

// The faces a starter's pages may use: the families the app serves itself, at the weights it serves
// (public/fonts/fonts.css). Not Manrope: it is served as one variable font, which fontkit can't set a weight on.
export const SERVED = {
  Anton: { stem: 'anton/anton-latin', weights: [400] },
  'Abril Fatface': { stem: 'abril-fatface/abril-fatface-latin', weights: [400] },
  'Space Grotesk': { stem: 'space-grotesk/space-grotesk-latin', weights: [400, 500, 700] },
  Fraunces: { stem: 'fraunces/fraunces-latin', weights: [400, 600, 700, 800], italics: [400] },
  Inter: { stem: 'inter/inter-latin', weights: [400, 500, 600, 700, 800, 900] },
  'IBM Plex Mono': { stem: 'ibm-plex-mono/ibm-plex-mono-latin', weights: [400, 700] },
  'PT Sans': { stem: 'pt-sans/pt-sans-latin', weights: [400, 700] },
  Lora: { stem: 'lora/lora-latin', weights: [400, 700] },
  Caveat: { stem: 'caveat/caveat-latin', weights: [400, 700] },
  'Courier Prime': { stem: 'courier-prime/courier-prime-latin', weights: [400, 700] },
}

/** Whether the app serves this exact face itself, so nothing is asked of a font host and no weight is faked. */
export const isServed = ({ family, weight = 400, italic = false }) =>
  Boolean(SERVED[family]) && (italic ? SERVED[family].italics || [] : SERVED[family].weights).includes(weight)

const faces = new Map()
export function face({ family, weight = 400, italic = false }) {
  const key = `${family}/${weight}/${italic}`
  if (!faces.has(key)) {
    const f = SERVED[family]
    if (!f) throw new Error(`no served face for ${key}`)
    // (a family whose license reserves its name is served whole: one file a weight, or one that holds them all)
    const folder = f.stem.split('/')[0]
    const files = [`${f.stem}-${weight}-${italic ? 'italic' : 'normal'}.woff2`, ...(italic ? [] : [`${folder}/roman-${weight}.woff2`, `${folder}/roman.woff2`])].map(fontFile)
    const file = files.find((path) => existsSync(path))
    const font = file && open(file, weight)
    if (!font) throw new Error(`no file for ${key}`)
    faces.set(key, font)
  }
  return faces.get(key)
}

const familyOf = (o) => String(o.fontFamily).split(',')[0].trim()
export const faceOf = (o) => ({ family: familyOf(o), weight: Number(o.fontWeight) || 400, italic: o.fontStyle === 'italic' })
const drawn = (o) => (o.textTransform === 'uppercase' ? String(o.text).toUpperCase() : String(o.text))
const lineHeight = (o) => Number(o.lineHeight) || 1.3

/** The served file with a face's other Latin letters (Polish, Vietnamese's plain ones), or null. */
const more = new Map()
function wider({ family, weight, italic }) {
  const key = `${family}/${weight}/${italic}`
  if (!more.has(key)) {
    let f = null
    try { f = fontkit.openSync(fontFile(`${SERVED[family].stem.replace(/latin$/, 'latin-ext')}-${weight}-${italic ? 'italic' : 'normal'}.woff2`)) } catch { /* served without them */ }
    more.set(key, f)
  }
  return more.get(key)
}
// The same words are measured many times over, for every rule and length: each run is shaped once.
const shaped = new Map()
function shape(font, text) {
  if (!shaped.has(font)) shaped.set(font, new Map())
  const runs = shaped.get(font)
  if (!runs.has(text)) runs.set(text, font.layout(text))
  return runs.get(text)
}
/** A run of words as pieces, each in the file that has its letters: [{ font, run }] (a letter neither has is measured in the first). */
function pieces(o, text) {
  const [plain, ext] = [face(faceOf(o)), wider(faceOf(o))]
  const out = []
  for (const letter of text) {
    const code = letter.codePointAt(0)
    const font = !plain.hasGlyphForCodePoint(code) && ext?.hasGlyphForCodePoint(code) ? ext : plain
    if (out.at(-1)?.font === font) out.at(-1).text += letter
    else out.push({ font, text: letter })
  }
  return out.map(({ font, text }) => ({ font, run: shape(font, text) }))
}

/** A run of words' width in the note's face and size (its tracking after every letter, as the canvas counts it). */
export function widthOf(o, text) {
  const wide = pieces(o, text).reduce((sum, { font, run }) => sum + run.advanceWidth / font.unitsPerEm, 0)
  return wide * o.fontSize + (Number(o.letterSpacing) || 0) * o.fontSize * Array.from(text).length
}

// The canvas's own wrapping (slateboxjs core/wrapText wrapWords): between words; a word too wide for the line stays
// whole and widens every line, down to 0.3 of the size; a web address breaks after its slashes and dots.
const FLOOR = 0.3
const BREAK_AFTER = /(?<=[/.\-_?&=#])(?=.)/u
function wrapped(o, room) {
  const paragraphs = drawn(o).split('\n').map((para) => para.split(/\s+/).filter(Boolean).flatMap((word) => {
    const parts = widthOf(o, word) <= room * 2 ? [word] : word.split(BREAK_AFTER).filter(Boolean)
    return parts.map((text, i) => ({ text, joined: i > 0 }))
  }))
  const widest = Math.max(0, ...paragraphs.flat().map((t) => widthOf(o, t.text)))
  const at = Math.min(Math.max(room, widest), room / FLOOR)
  const lines = []
  for (const tokens of paragraphs) {
    let line = ''
    for (const { text, joined } of tokens) {
      const next = !line ? text : joined ? line + text : `${line} ${text}`
      if (line && widthOf(o, next) > at) { lines.push(line); line = text } else line = next
    }
    lines.push(line)
  }
  return lines
}

/** The part of a note its words are placed in: the text box of an outline of its own, else the whole note. */
function areaOf(o) {
  const b = o.shape === 'custom' ? o.textBox || require('slateboxjs/shapes').shapeTextBox(o.vectorPath, o.fillRule || 'nonzero') || { x: 0.25, y: 0.25, w: 0.5, h: 0.5 } : { x: 0, y: 0, w: 1, h: 1 }
  return { x: b.x * o.width, y: b.y * o.height, w: b.w * o.width, h: b.h * o.height }
}

// Words on a page of a design are laid out by the page's own rules (slateboxjs src/design/fit.ts, content.ts drawWords), with
// the engine's own code: it comes in a part of its own, so a script that draws pages asks for it first.
let content = null
export async function pageWords() { content ??= await (await import('slateboxjs/design')).loadContent() }
function onPage(o) {
  const f = face(faceOf(o)), [up, down] = [f.ascent / f.unitsPerEm, -f.descent / f.unitsPerEm]
  const laid = content.layWords(o, (line, options, size) => widthOf({ ...options, fontSize: size }, line)), area = content.wordArea(o)
  const lines = content.linesOf(o, laid), high = lines.reduce((sum, line) => sum + line.height, 0)
  let y = area.y + (o.textYAlign === 'top' ? 5 : o.textYAlign === 'bottom' ? area.h - 5 - high : (area.h - high) / 2)
  return { scale: laid.size / o.fontSize, size: laid.size, height: Math.ceil(high) + 14, tooLong: laid.tooLong, lines: lines.map(({ text, size, height }) => {
    const width = widthOf({ ...o, textTransform: 'none', fontSize: size }, text), middle = y + height / 2
    y += height
    return { text, width, room: area.w - 14, x: area.x + (o.textXAlign === 'left' ? 7 : o.textXAlign === 'right' ? area.w - 7 - width : (area.w - width) / 2), y: middle - ((up + down) / 2) * size, height: (up + down) * size, baseline: middle + ((up - down) / 2) * size }
  }) }
}

/**
 * The note's words as the canvas lays them out: { lines: [{ text, x, y, width, height, baseline, room }] in the note's own
 * space (y is the top of the line's letters, room how wide a line may be before it breaks), scale: how much the canvas shrinks them all to fit, size: the size they
 * are then drawn at, height: what they need at their own size }.
 */
export function layoutWords(o) {
  if (content && o.pageId) return onPage(o)
  const area = areaOf(o)
  const f = face(faceOf(o))
  const [up, down] = [f.ascent / f.unitsPerEm, -f.descent / f.unitsPerEm]
  const room = Math.max(24, area.w - 14)
  const lines = wrapped(o, room)
  const step = lineHeight(o) * o.fontSize
  const block = (lines.length - 1) * step + (up + down) * o.fontSize
  const widths = lines.map((line) => widthOf(o, line))
  const scale = Math.max(FLOOR, Math.min(1, (area.w - 12) / Math.max(1, ...widths), (area.h - 10) / block))
  // Where the canvas puts the first line's own box (Node.centerText): top-aligned words hang from their hanging line (0.8
  // of the ascent) 5 px down, bottom-aligned ones stand on the line 5 px up, the rest are centered. Shrunk words
  // keep the edge they are aligned to (Node.fitTextToNode).
  const first = area.y + (o.textYAlign === 'top' ? 5 - 0.2 * up * o.fontSize : o.textYAlign === 'bottom' ? area.h - 5 + down * o.fontSize - block : (area.h - block) / 2)
  const top = o.textYAlign === 'top' ? first : o.textYAlign === 'bottom' ? first + block * (1 - scale) : first + (block * (1 - scale)) / 2
  return {
    scale, size: o.fontSize * scale, height: Math.ceil(block) + 10,
    lines: lines.map((text, i) => {
      const width = widths[i] * scale
      const x = area.x + (o.textXAlign === 'left' ? 5 : o.textXAlign === 'right' ? area.w - 5 - width : (area.w - width) / 2)
      const y = top + i * step * scale
      return { text, x, width, room, y, height: (up + down) * o.fontSize * scale, baseline: y + up * o.fontSize * scale }
    }),
  }
}

/** The box a note's letters fill (their ink, not their line boxes), in the note's own space. */
export function inkBox(o) {
  const laid = layoutWords(o)
  const track = (Number(o.letterSpacing) || 0) * laid.size
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity }
  for (const line of laid.lines) {
    let x = line.x
    for (const { font, run } of pieces(o, line.text)) {
      const scale = laid.size / font.unitsPerEm
      const { minX, minY, maxX, maxY } = run.bbox
      box.left = Math.min(box.left, x + minX * scale); box.right = Math.max(box.right, x + maxX * scale + track * (run.glyphs.length - 1))
      box.top = Math.min(box.top, line.baseline - maxY * scale); box.bottom = Math.max(box.bottom, line.baseline - minY * scale)
      x += run.advanceWidth * scale + track * run.glyphs.length
    }
  }
  return box
}

/** The same box on the note's page: the upright box round it when the note is turned. */
export function lettersBox(o, at) {
  const ink = inkBox(o)
  const p = placeOf(o)
  const turn = ((Number(o.rotate?.rotationAngle) || 0) * Math.PI) / 180
  const [cx, cy] = [p.x - at.x + p.width / 2, p.y - at.y + p.height / 2]
  const corners = [[ink.left, ink.top], [ink.right, ink.top], [ink.left, ink.bottom], [ink.right, ink.bottom]].map(([x, y]) => {
    const [dx, dy] = [x - p.width / 2, y - p.height / 2]
    return [cx + dx * Math.cos(turn) - dy * Math.sin(turn), cy + dx * Math.sin(turn) + dy * Math.cos(turn)]
  })
  return { left: Math.min(...corners.map((c) => c[0])), right: Math.max(...corners.map((c) => c[0])), top: Math.min(...corners.map((c) => c[1])), bottom: Math.max(...corners.map((c) => c[1])) }
}

/** One line `share` wider (to half a percent) or a little more, with letters of its own: what a longer name or a translation does to it. */
function stretched(o, line, share) {
  const letters = Array.from(o.textTransform === 'uppercase' ? line.toUpperCase() : line)
  const want = widthOf(o, letters.join('')) * (0.995 + share)
  let out = line
  // a line of several words gets more words, a single word more letters
  if (line.trim().includes(' ')) out += ' '
  for (let i = 0; widthOf(o, o.textTransform === 'uppercase' ? out.toUpperCase() : out) < want; i++) out += Array.from(line)[i % letters.length]
  return out
}
/** Every line of a note's words made `share` longer. */
export const longer = (o, share = 0.6) => String(o.text).split('\n').map((line) => stretched(o, line, share)).join('\n')
/** Every word of a note made `share` longer. */
export const longerWords = (o, share = 0.6) => String(o.text).replace(/[\p{L}\p{N}]+/gu, (word) => stretched(o, word, share))

/** Every line of a note's words made `share` shorter. */
export const shorter = (o, share = 0.6) => String(o.text).split('\n').map((line) => { const letters = Array.from(line); return letters.slice(0, Math.max(1, Math.round(letters.length * (1 - share)))).join('').trim() }).join('\n')

// Ordinary words a person types over a headline: names, other languages, and very short ones.
export const NAMES = ['Spring Carnival', 'Houseplant and seed exchange', 'Christopher is thirty-five!', 'Grand opening Wednesday.', 'We are closed on Mondays now.',
  'Eröffnung am Donnerstag.', 'Wielkie otwarcie w środę', 'Fête de fin d’année', 'Chào mừng bạn đến chơi']
export const SHORT = ['No.', 'Al is 5']
/** A headline: the page's title, but not a word of four letters or fewer, which is lettering, part of its picture ("Side" and "B"). */
export const isHeadline = (o) => o.sbRole === 'title' && Array.from(String(o.text).trim()).length > 4
/** Every length and wording a note's words are checked at: [[what, the note with those words]]. */
export const versions = (o) => [
  ['as made', o], ['lines 60% longer', { ...o, text: longer(o) }], ['words 60% longer', { ...o, text: longerWords(o) }], ['lines 60% shorter', { ...o, text: shorter(o) }],
  ...(isHeadline(o) ? [...NAMES, ...SHORT].map((text) => [`“${text}”`, { ...o, text }]) : []),
]

// ─── One page as a picture ─────────────────────────────────────────────────────────────────────
export const placeOf = (o) => ({ x: Number(o.xPos), y: Number(o.yPos), width: Number(o.width), height: Number(o.height) })

/** Whether place a wholly holds the smaller place b. */
export const holds = (a, b) => a.width * a.height > b.width * b.height && a.x <= b.x && a.y <= b.y && a.x + a.width >= b.x + b.width && a.y + a.height >= b.y + b.height

/**
 * The notes in the order the canvas paints them once a slate is loaded (slateboxjs core/frameLayer framesBehind): a note
 * that wholly holds a smaller one drawn before it is put behind that one, whatever order the slate stores.
 */
export function paintOrder(notes) {
  const out = []
  for (const note of notes) {
    const at = out.findIndex((below) => holds(placeOf(note), placeOf(below)))
    out.splice(at < 0 ? out.length : at, 0, note)
  }
  return out
}

/** The notes on each page of an opened starter, in paint order: [{ shape, at, notes }]. */
export function pagesOf(slate, starter) {
  const places = pagePlaces(starter.pages)
  const painted = paintOrder(slate.nodes.map((node) => node.options))
  return places.map((at, i) => ({
    shape: starter.pages[i].shape, at,
    notes: painted.filter((o) => o.id.startsWith(`${at.id}_`) && !/_(label|hint)$/.test(o.id)),
  }))
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
let serial = 0

function shapeMarks(o) {
  const { width: w, height: h } = placeOf(o)
  const g = o.fillGradient
  let fill = o.backgroundColor === 'transparent' ? 'none' : o.backgroundColor
  let defs = ''
  if (g) {
    const id = `g${serial++}`
    const stops = g.stops.map((s) => `<stop offset="${s.offset}" stop-color="${s.color}" stop-opacity="${s.opacity ?? 1}"/>`).join('')
    if (g.type === 'linear') {
      const a = ((g.angle ?? 90) * Math.PI) / 180
      const half = (Math.abs(Math.cos(a)) + Math.abs(Math.sin(a))) / 2
      defs = `<linearGradient id="${id}" x1="${0.5 - Math.cos(a) * half}" y1="${0.5 - Math.sin(a) * half}" x2="${0.5 + Math.cos(a) * half}" y2="${0.5 + Math.sin(a) * half}">${stops}</linearGradient>`
    } else defs = `<radialGradient id="${id}" cx="${g.center?.x ?? 0.5}" cy="${g.center?.y ?? 0.5}" r="${g.radius ?? 0.5}">${stops}</radialGradient>`
    fill = `url(#${id})`
  }
  const paint = `fill="${fill}" fill-opacity="${o.opacity ?? 1}"${o.borderWidth ? ` stroke="${o.borderColor}" stroke-width="${o.borderWidth}"` : ''}`
  const name = o.shape === 'custom' ? 'custom' : String(o.shape).toLowerCase()
  if (name === 'ellipse') return `${defs}<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}" ${paint}/>`
  if (name === 'circle') return `${defs}<circle cx="${w / 2}" cy="${h / 2}" r="${Math.min(w, h) / 2}" ${paint}/>`
  if (name === 'roundedrectangle') return `${defs}<rect width="${w}" height="${h}" rx="${Math.min(12, w / 2, h / 2)}" ${paint}/>`
  if (name === 'custom') {
    // A stored outline is at 0,0 with its longer side 100 (slateboxjs/shapes): stretched to the note.
    const { d, aspect } = require('slateboxjs/shapes').normalizeShapePath(o.vectorPath)
    const [bw, bh] = aspect >= 1 ? [100, 100 / aspect] : [100 * aspect, 100]
    return `${defs}<g transform="scale(${w / bw} ${h / bh})"><path d="${d}" fill-rule="${o.fillRule || 'nonzero'}" ${paint}/></g>`
  }
  if (name !== 'rectangle') throw new Error(`the still can't draw ${name}`)
  return `${defs}<rect width="${w}" height="${h}" ${paint}/>`
}

function wordMarks(o) {
  const laid = layoutWords(o)
  const track = (Number(o.letterSpacing) || 0) * laid.size
  return laid.lines.map((line) => {
    let x = line.x
    return pieces(o, line.text).map(({ font, run }) => {
      const scale = laid.size / font.unitsPerEm
      return run.glyphs.map((glyph, i) => {
        const d = glyph.path.toSVG()
        const at = run.positions[i]
        const out = d ? `<path transform="translate(${x + at.xOffset * scale} ${line.baseline - at.yOffset * scale}) scale(${scale} ${-scale})" d="${d}" fill="${o.fontColor || o.foregroundColor}"/>` : ''
        x += at.xAdvance * scale + track
        return out
      }).join('')
    }).join('')
  }).join('')
}

/** One note as it is drawn on its page. whole: a drawing with what its note's box cuts off, too. */
const noteMarks = (o, at, words = true, whole = false) => {
  const { x, y, width, height } = placeOf(o)
  const turn = Number(o.rotate?.rotationAngle) || 0
  let inside
  if (o.svgContent) {
    const scope = `a${serial++}-`
    inside = o.svgContent.replace(/<title>.*?<\/title>/, '').replace(/ data-sb-token-[a-z]+="[^"]*"/g, '')
      .replace(/ id="/g, ` id="${scope}`).replace(/url\(#/g, `url(#${scope}`)
      .replace(/^<svg/, `<svg width="${width}" height="${height}" preserveAspectRatio="xMidYMid meet"${whole ? ' overflow="visible"' : ''}`)
  } else inside = shapeMarks(o) + (words && String(o.text || '').trim() ? wordMarks(o) : '')
  return `<g transform="translate(${x - at.x} ${y - at.y})${turn ? ` rotate(${turn} ${width / 2} ${height / 2})` : ''}">${inside}</g>`
}
const sheet = (at, marks) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${at.width} ${at.height}" width="${at.width}" height="${at.height}"><title>${esc(at.id)}</title>${marks}</svg>`

/** One page as an SVG: its notes in their order. words: false leaves the words out (to read the colors behind them). */
export const pageStill = ({ at, notes }, { words = true } = {}) => sheet(at, notes.map((o) => noteMarks(o, at, words)).join(''))

/**
 * What one note paints at a point of its page: (x, y) → its color there ([r, g, b]), or null where it paints nothing.
 * whole: a drawing as if its note's box cut nothing off.
 */
export async function paintOf(o, at, scale = Math.max(0.25, 270 / at.width), whole = false) {
  const sharp = require('sharp')
  const { data, info } = await sharp(Buffer.from(sheet(at, noteMarks(o, at, false, whole))), { unlimited: true }).resize({ width: Math.round(at.width * scale) }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return (x, y) => {
    const [px, py] = [Math.floor(x * scale), Math.floor(y * scale)]
    const i = (py * info.width + px) * 4
    return px >= 0 && py >= 0 && px < info.width && py < info.height && data[i + 3] > 64 ? [data[i], data[i + 1], data[i + 2]] : null
  }
}

/** How fine a page's picture is read: half size, or finer where the page itself is small. */
export const readAt = (at) => Math.max(0.5, 540 / at.width)
/** A picture's colors: of an SVG, or of a PNG (a Buffer), at `scale`. */
export async function pixels(picture, scale = 1) {
  const sharp = require('sharp')
  const full = Buffer.isBuffer(picture) ? (await sharp(picture).metadata()).width : Number(/width="([\d.]+)"/.exec(picture)[1])
  const { data, info } = await sharp(Buffer.from(picture), { unlimited: true }).resize({ width: Math.round(full * scale) }).flatten({ background: '#ffffff' }).removeAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height, scale }
}

// ─── Contrast (WCAG 2) ─────────────────────────────────────────────────────────────────────────
const channel = (c) => { const v = c / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
export const luminance = (r, g, b) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
export const hexRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
export const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
/** Large words (WCAG: 24 px and up, or 18.66 bold) at a phone's size: a whole page is about 390 wide there. */
export const wanted = (o, page) => {
  const onPhone = (layoutWords(o).size * 390) / page.width
  return onPhone >= 24 || (onPhone >= 18.66 && (Number(o.fontWeight) || 400) >= 700) ? 3 : 4.5
}
export { SMALLEST_WORDS }

/** The page with nothing drawn but one note's words, black on white: which pixels its letters cover. */
export const lettersStill = ({ at }, o) => {
  const { x, y, width, height } = placeOf(o)
  const turn = Number(o.rotate?.rotationAngle) || 0
  const black = { ...o, fontColor: '#000000', foregroundColor: '#000000' }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${at.width} ${at.height}" width="${at.width}" height="${at.height}"><g transform="translate(${x - at.x} ${y - at.y})${turn ? ` rotate(${turn} ${width / 2} ${height / 2})` : ''}">${wordMarks(black)}</g></svg>`
}

/**
 * The lowest contrast between a note's words and what is under or just beside its letters, but for the least 0.5% of
 * those pixels (a soft edge crossing a letter). bare is the page's picture without its words, drawn (optional) a picture
 * of these words alone, black on white; both at the same scale.
 */
export async function leastContrast(bare, page, o, drawn = null) {
  const text = luminance(...hexRgb(o.fontColor || o.foregroundColor))
  const letters = drawn || (await pixels(lettersStill(page, o), bare.scale))
  const { width: w, height: h } = bare
  const near = Math.max(1, Math.round(4 * bare.scale))
  const place = placeOf(o)
  const [x0, x1] = [Math.max(0, Math.floor((place.x - page.at.x) * bare.scale) - 40), Math.min(w, Math.ceil((place.x - page.at.x + place.width) * bare.scale) + 40)]
  const [y0, y1] = [Math.max(0, Math.floor((place.y - page.at.y) * bare.scale) - 40), Math.min(h, Math.ceil((place.y - page.at.y + place.height) * bare.scale) + 40)]
  const covered = (x, y) => x >= 0 && y >= 0 && x < w && y < h && letters.data[(y * w + x) * 3] < 128
  const seen = []
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      if (!(covered(x, y) || covered(x - near, y) || covered(x + near, y) || covered(x, y - near) || covered(x, y + near))) continue
      const i = (y * w + x) * 3
      seen.push(contrast(text, luminance(bare.data[i], bare.data[i + 1], bare.data[i + 2])))
    }
  }
  seen.sort((a, b) => a - b)
  return seen.length ? seen[Math.floor(seen.length * 0.005)] : Infinity
}
