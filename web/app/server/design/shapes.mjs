// Designs of type and shapes that code draws itself. When a drawing falls out (cut off, refused, nobody knows what it is), one of
// these takes its place at once, so there are still three to choose from: its own page color and type, a drawing of ours, and
// the words in the room the drawing leaves (`zone`, the page's margins in hundredths). Each is written the way the model
// writes one, with colors by name, and goes through the same reading and measuring. Pure.
import { along, seeded, smooth, taper } from '../../imports/api/common/library-designs/kit.mjs'
import { contrast, distance, readable, shade } from './color.mjs'
import { safeOf } from './idea.mjs'
import { PAIRS } from './pairs.mjs'

const f = (n) => Math.round(n * 10) / 10
const circle = (x, y, r, fill, more = '') => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}"${more}/>`
const rect = (x, y, w, h, fill, more = '') => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"${more}/>`
const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`
const drawn = ({ width, height }, says, main) => `<svg viewBox="0 0 ${width} ${height}"><title>${says}</title><g id="main">${main}</g></svg>`

// ---- cut paper --------------------------------------------------------------------------------------------------------
const TILES = [
  (s, a, b) => path(`M0 0A${s} ${s} 0 0 1 ${s} ${s}H0Z`, a) + circle(s * 0.24, s * 0.76, s * 0.12, b),
  (s, a, b) => circle(s / 2, s / 2, s * 0.42, a) + circle(s / 2, s / 2, s * 0.2, b),
  (s, a, b) => path(`M${s} 0A${s} ${s} 0 0 0 0 ${s}A${s} ${s} 0 0 0 ${s} 0Z`, a) + circle(s * 0.82, s * 0.82, s * 0.11, b),
  (s, a, b) => path(`M0 ${s / 2}A${s / 2} ${s / 2} 0 0 1 ${s} ${s / 2}Z`, a) + path(`M0 ${s}A${s / 2} ${s / 2} 0 0 1 ${s} ${s}Z`, b),
  (s, a) => path(`M0 0H${s}L0 ${s}Z`, a),
  (s, a, b) => path(`M0 0A${s} ${s} 0 0 0 ${s} ${s}V0Z`, a) + circle(s * 0.76, s * 0.24, s * 0.12, b),
]
function paper({ width: W, height: H }, { many, seed }) {
  const ratio = W / H, side = ratio > 1.15
  const across = side ? (ratio > 2.2 ? 3 : 2) : ratio < 0.45 ? 3 : 5, s = Math.ceil(side ? H / (ratio > 2.2 ? 2 : 4) : W / across), down = side ? Math.ceil(H / s) : ratio < 0.45 && !many ? 3 : many ? 1 : 2
  const x0 = side ? W - across * s : 0, next = seeded(seed), paints = ['main', 'second', 'loud', 'main-light', 'second-light']
  let marks = '', last = -1
  for (let i = 0; i < across * down; i += 1) {
    let k = Math.floor(next() * TILES.length)
    if (k === last) k = (k + 1) % TILES.length
    last = k
    const a = paints[(i * 2 + Math.floor(i / across)) % 3], b = paints[(i * 2 + 1 + Math.floor(i / across)) % 5]
    marks += `<g transform="translate(${x0 + (i % across) * s} ${Math.floor(i / across) * s})">${rect(0, 0, s + 0.5, s + 0.5, paints[(i + 1 + Math.floor(i / across) * 2) % 5], ' opacity="0.18"')}${TILES[k](s, a, b === a ? 'second-light' : b)}</g>`
  }
  return { says: 'Paper shapes', marks, zone: side ? { right: ((across * s) / W) * 100 + 4 } : { top: ((down * s) / H) * 100 + 5 } }
}

// ---- a sun over hills ----------------------------------------------------------------------------------------------------
function hills({ width: W, height: H }, { many }) {
  const high = H * (many ? 0.2 : W > H ? 0.3 : 0.28), y = H - high, r = Math.min(W * 0.16, high * 0.62)
  const hill = (lift, turn) => `${smooth(Array.from({ length: 8 }, (_, i) => [(i / 7) * (W + 80) - 40, y + lift + Math.sin(i * 1.7 + turn) * high * 0.13]))}L${W + 40} ${H + 10}L-40 ${H + 10}Z`
  return { says: 'A low sun over hills', marks: circle(W * 0.74, y + high * 0.05, r, 'loud') + path(hill(high * 0.2, 0.4), 'main') + path(hill(high * 0.5, 2.6), 'second'), zone: { bottom: ((high + r * 0.95) / H) * 100 + 3 } }
}

// ---- a shop's awning --------------------------------------------------------------------------------------------------------
function awning({ width: W, height: H }, { many }) {
  const n = 2 * Math.round(clamp(W / (Math.min(W, H) / 8), 6, 20) / 2) + 1, step = W / n, high = H * (many ? 0.09 : W > H * 1.6 ? 0.16 : 0.13)
  const marks = Array.from({ length: n }, (_, i) => path(`M${f(i * step - 0.3)} 0H${f((i + 1) * step + 0.3)}V${f(high)}A${f(step / 2 + 0.3)} ${f(step / 2)} 0 0 1 ${f(i * step - 0.3)} ${f(high)}Z`, i % 2 ? 'second' : 'main')).join('')
  return { says: 'Awning stripes', marks: marks + rect(0, 0, W, high * 0.16, 'loud'), zone: { top: ((high + step / 2) / H) * 100 + 5 } }
}

// ---- rings in a corner --------------------------------------------------------------------------------------------------------
function rings({ width: W, height: H }, { many }) {
  const wide = W > H * 1.15, r = wide ? Math.min(H * 0.72, W * 0.36) : Math.min(W * (many ? 0.36 : 0.56), H * 0.42), [x, y] = [W, H]
  const paints = ['main', 'second', 'loud', 'main', 'second']
  return { says: 'Rings of color', marks: paints.map((paint, i) => circle(x, y, r * (1 - i * 0.19), paint)).join(''), zone: wide ? { right: (r / W) * 100 + 3 } : { bottom: (r / H) * 100 + 3 } }
}

// ---- a frame, and sprigs ---------------------------------------------------------------------------------------------------------
function sprig(long, leaf, pairs, stemPaint, leafPaint) {
  const stem = Array.from({ length: 7 }, (_, i) => [Math.sin(i * 0.62) * long * 0.07, (-i / 6) * long]), at = along(stem, 60)
  const blade = (l) => path(`M0 0C${f(l * 0.28)} ${f(-l * 0.34)} ${f(l * 0.76)} ${f(-l * 0.3)} ${f(l)} 0C${f(l * 0.7)} ${f(l * 0.16)} ${f(l * 0.28)} ${f(l * 0.2)} 0 0Z`, leafPaint)
  let marks = path(taper(stem, [long * 0.03, long * 0.018, long * 0.006]), stemPaint)
  for (let i = 0; i < pairs; i += 1) {
    const [x, y] = at[Math.round(8 + (i / pairs) * 48)], l = leaf * (1 - (i / pairs) * 0.55)
    marks += `<g transform="translate(${f(x)} ${f(y)}) rotate(-34)">${blade(l)}</g><g transform="translate(${f(x)} ${f(y + leaf * 0.16)}) rotate(-146) scale(1 -1)">${blade(l * 0.94)}</g>`
  }
  const [x, y] = stem.at(-1)
  return `${marks}<g transform="translate(${f(x)} ${f(y)}) rotate(-86)">${blade(leaf * 0.5)}</g>`
}
function frame({ width: W, height: H }, { many }) {
  const unit = Math.min(W, H), edge = unit * 0.04, inner = edge + unit * 0.02, thin = W / H > 1.8 || W / H < 0.45, long = many || thin ? 0 : unit * 0.18
  const line = (at, wide) => `<rect x="${f(at)}" y="${f(at)}" width="${f(W - 2 * at)}" height="${f(H - 2 * at)}" fill="none" stroke="main" stroke-width="${f(Math.max(1, wide))}"/>`
  const top = inner + unit * 0.07, pair = long ? [-1, 1].map((way) => `<g transform="translate(${f(W / 2 + way * unit * 0.012)} ${f(top + long * 0.62)}) rotate(${way * 68})">${sprig(long, long * 0.3, 5, 'second', 'second')}</g>`).join('') : ''
  const across = ((inner + unit * 0.07) / W) * 100, down = ((inner + unit * 0.06) / H) * 100
  return { says: long ? 'A frame with two sprigs' : 'A frame of two lines', marks: line(edge, unit * 0.007) + line(inner, unit * 0.0025) + pair, align: 'center', zone: { left: across, right: across, top: long ? ((top + long * 0.95) / H) * 100 : down, bottom: down } }
}
function stem({ width: W, height: H }) {
  const side = W * (W > H ? 0.2 : 0.27), long = H * 0.86
  return { says: 'A tall stem with leaves', marks: `<g transform="translate(${f(side * 0.46)} ${f(H * 1.02)})">${sprig(long, side * 0.5, 8, 'main', 'main')}</g>`, zone: { left: (side / W) * 100 + 4 } }
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
const DRAWN = Object.freeze({ paper, hills, awning, rings, frame, stem })
const QUIET = /\b(?:memor(?:y|ial)|funeral|condolences?|sympathy|celebration of life|rest in peace|vigil|obituary|remember(?:ing|ance)?|en memoria|funérailles|trauer\w*)\b/i
const FORMAL = /\b(?:wedding|marriage|married|anniversary|engagement|baptism|christening|gala|recital|boda|mariage|hochzeit|nozze|casamento)\b/i
const SHOP = /\b(?:sale|off|shop|store|bakery|caf[eé]|market|menu|open(?:ing)?|closed|pizza|coffee|deli|restaurant|boutique|bar|oferta|tienda)\b/i
/** Ours for this request, the one that fits it best first. */
export function shapesFor(design) {
  const { width, height } = design.page, words = design.words ?? '', thin = width / height > 2.2 || width / height < 0.45
  const list = QUIET.test(words) ? ['stem', 'hills', 'frame'] : FORMAL.test(words) ? ['frame', 'stem', 'hills', 'rings'] : SHOP.test(words) ? ['awning', 'paper', 'rings', 'hills'] : ['paper', 'rings', 'hills', 'awning']
  return thin ? list.filter((name) => !['hills', 'stem'].includes(name)).concat('rings', 'paper').filter((name, i, all) => all.indexOf(name) === i) : list
}
const seedOf = (text) => [...String(text)].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) >>> 0, 7) || 1

/** One of ours on this page: { svg, zone, align } */
export function ourDrawing(name, design, words) {
  const { page } = design, safe = safeOf(design)
  const one = DRAWN[name](page, { many: words.length > 6 || words.reduce((sum, { text }) => sum + text.length, 0) > 190, seed: seedOf(design.words) })
  return { svg: drawn(page, one.says, one.marks), align: one.align ?? 'left', zone: Object.fromEntries(Object.entries(safe).map(([side, least]) => [side, Math.max(least, one.zone[side] ?? 0)])) }
}

/** An idea's colors on a page of another color than any in `used`: one of its own, or a deep or a light one of them. */
export function otherColors(colors, used) {
  const far = (hex) => used.every((page) => distance(page, hex) >= 60)
  const page = ['page', 'second', 'main', 'loud', 'words'].flatMap((slot) => [colors[slot], shade(colors[slot], 'dark')]).find(far) ?? shade(shade(colors.main, 'dark'), 'dark')
  if (page === colors.page) return colors
  const words = [colors.words, colors.page, '#ffffff', '#111111'].find((hex) => contrast(hex, page) >= 5) ?? readable(colors.words, page, 4.6) ?? '#ffffff'
  const rest = [...new Set([colors.main, colors.second, colors.loud, colors.page, colors.words])].filter((hex) => distance(hex, page) >= 90 && contrast(hex, page) >= 1.6)
  const at = (i) => rest[i % Math.max(1, rest.length)] ?? words
  return { page, words, main: at(0), second: at(1), loud: at(2) }
}

/**
 * The idea that takes a fallen one's place: { idea, svg } (svg: null for type alone), or null when every one of ours is on show.
 * from: the fallen idea, or any other when the answer held too few; used: { shapes, pages } on show already.
 */
export function spareIdea(from, design, words, { shapes = [], pages = [] } = {}) {
  const colors = otherColors(from.colors, pages), base = { ...from, colors, picture: '', touch: '', empty: '', places: new Map(), art: { left: 0, top: 0, width: 100, height: 100, off: [] } }
  if (design.noPictures) {
    if (shapes.length >= 2) return null
    // another voice for the same words, set from the middle
    const words = design.words ?? '', fit = QUIET.test(words) || FORMAL.test(words) ? PAIRS.filter(({ sound }) => /calm|warm|elegant/.test(sound)) : PAIRS
    const pair = fit[(Math.max(0, fit.findIndex(({ id }) => id === from.pair)) + (fit === PAIRS ? 3 : 1) + shapes.length) % fit.length].id
    return { name: `type-${shapes.length}`, svg: null, idea: { ...base, move: 'type', pair, idea: 'Their words, set another way.', align: shapes.length ? 'left' : 'center' } }
  }
  const name = shapesFor(design).find((each) => !shapes.includes(each))
  if (!name) return null
  const { svg, zone, align } = ourDrawing(name, design, words)
  return { name, svg, idea: { ...base, move: 'edges', idea: 'Their words with shapes cut from color.', zone, align } }
}
