// Designs with a drawing code sets itself: one of our own things (things/), a pattern, or a plain shape. An idea about a thing we
// have gets ours at once, and so does the place of a drawing that fell out (cut off, refused, nobody knows what it is), so there are
// always three to choose from: each with its own page color and type, and the words in the room the drawing leaves (`zone`, the
// page's margins in hundredths). Each is written the way the model writes one, with colors by name, and goes through the
// same reading and measuring. Pure.
import { along, seeded, smooth, taper } from '../../imports/api/common/design/lines.mjs'
import { contrast, distance, hslOf, shade } from './color.mjs'
import { safeOf, withTheirColors } from './idea.mjs'
import { PAIRS } from './pairs.mjs'
import { THINGS } from './things/index.mjs'
import { lettersFor, painted } from './things/paint.mjs'
import { PATTERNS } from './things/patterns.mjs'
import { QUIET, thingsFor, unwanted } from './things/pick.mjs'
import { notChristmas, stage, waysFor } from './things/stage.mjs'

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
const FORMAL = /\b(?:wedding|marriage|married|anniversary|engagement|baptism|christening|gala|recital|boda|mariage|hochzeit|nozze|casamento|bauti[sz]o|batizado|bapt[eê]me|taufe)\b/i
/** A place with an awning over its door. "Open", "sale" and "bar" alone are said of much else ("Center first, then open"). */
const SHOP = /\b(?:shops?|stores?|bakery|caf[eé]|coffee (?:shop|cart|bar|house)|market|deli|pizzeria|taquer[ií]a|boutique|grocer\w*|florist|butcher|ice cream|gelateria|(?:food|farm|coffee|flower|fruit|taco) (?:stall|stand|cart|truck)|tienda|mercado|panader[ií]a|cafeter[ií]a|padaria|loja|boulangerie|march[eé]|magasin|b[aä]ckerei|laden)\b/i
const PARTY = /\b(?:birthday|party|celebrat\w+|congratulations|hooray|fiesta|cumplea[nñ]os|festa|f[eê]te|geburtstag|new year|carnival|carnaval|parade|festival|kermes)\b/i
const CHILDREN = /\b(?:kids?|child(?:ren)?|toddlers?|preschool|kindergarten|elementary|playgroup|story ?time|babysit\w*|summer camp|ni[nñ]os|crian[cç]as|enfants|kinder)\b/i
const EVENING = /\b(?:movie|night|evening|moody|album|vespers?|dessert|bedtime|stargaz\w*|noche|noite|nuit|nacht|gig|jazz)\b/i
const LOST = /\b(?:lost|missing|stolen|perdid[oa]|desaparecid[oa]|perdue?|vermisst|entlaufen)\b/i
const WATER = /\b(?:tides?|harbou?r|sea|ocean|beach|swim\w*|pool|sail\w*|boats?|surf\w*|lake|river|playa|mar|mer|meer|strand|praia)\b/i
/** Ours without a thing for this request, the one that fits it best first. */
export function shapesFor(design) {
  const { width, height } = design.page, words = design.words ?? '', thin = width / height > 2.2 || width / height < 0.45
  const wet = WATER.test(words) ? ['tide'] : []
  const list = QUIET.test(words) ? ['leaves', 'stem', ...wet, 'hills', 'frame'] : FORMAL.test(words) ? ['frame', 'leaves', 'stem', 'scales', 'hills'] : SHOP.test(words) ? ['awning', 'paper', 'arcs', 'scales', 'rings']
    : CHILDREN.test(words) && !PARTY.test(words) ? ['blocks', 'paper', 'party', 'arcs'] : PARTY.test(words) ? ['party', 'paper', 'blocks', 'rings'] : [...wet, ...(EVENING.test(words) ? ['night'] : []), 'paper', 'arcs', 'scales', 'rings', 'hills']
  return thin ? list.filter((name) => !['hills', 'stem', 'tide', 'night'].includes(name)).concat('rings', 'paper').filter((name, i, all) => all.indexOf(name) === i) : list
}
const seedOf = (text) => [...String(text)].reduce((sum, letter) => (sum * 31 + letter.codePointAt(0)) >>> 0, 7) || 1
const manyOf = (words) => words.length > 6 || words.reduce((sum, { text }) => sum + text.length, 0) > 190
/** A drawing's room, never less than the page's own margins. */
const roomOf = (design, zone) => Object.fromEntries(Object.entries(safeOf(design)).map(([side, least]) => [side, Math.max(least, zone[side] ?? 0)]))

/** One of our shapes or patterns on this page: { svg, zone, align } */
export function ourDrawing(name, design, words, colors) {
  const { page } = design, more = { many: manyOf(words), seed: seedOf(design.words) }
  const one = PATTERNS[name] ? PATTERNS[name](page.width, page.height, { ...more, next: seeded(more.seed) }) : DRAWN[name](page, more)
  return { svg: drawn(page, one.says, PATTERNS[name] ? painted(one, lettersFor(colors, 'page', { hue: { tide: 205, night: 46, leaves: 125 }[name] ?? null })) : one.marks), align: one.align ?? 'left', zone: roomOf(design, one.zone) }
}

const INKS = ['#fff6e6', '#ffffff', '#111111']
const inkFor = (colors, page) => [colors.words, colors.page].find((hex) => contrast(hex, page) >= 7) ?? [colors.words, colors.page, ...INKS].sort((a, b) => contrast(b, page) - contrast(a, page))[0]
/** An idea's colors on a page of another color than any in `used`: one of its own, or a deep one of them, and never a middling one that no words stand out on (mustard, slate blue) while there is another. */
export function otherColors(colors, used) {
  const far = (hex) => used.every((page) => distance(page, hex) >= 60), clear = (hex) => contrast(inkFor(colors, hex), hex) >= 6
  const slots = ['page', 'second', 'main', 'loud', 'words'], deep = (hex) => shade(hex, 'dark')
  const pages = [...slots.map((slot) => colors[slot]), ...slots.map((slot) => deep(colors[slot])), ...slots.map((slot) => deep(deep(colors[slot]))), INKS[0]].filter(far)
  const page = pages.find(clear) ?? pages[0] ?? shade(shade(colors.main, 'dark'), 'dark')
  if (page === colors.page) return colors
  const words = inkFor(colors, page)
  const rest = [...new Set([colors.main, colors.second, colors.loud, colors.page, colors.words])].filter((hex) => distance(hex, page) >= 90 && contrast(hex, page) >= 1.6)
  const at = (i) => rest[i % Math.max(1, rest.length)] ?? words
  return { page, words, main: at(0), second: at(1), loud: at(2) }
}
/** The same colors where small words read at a glance: a middling page goes deeper, unless it is theirs. */
export function clearColors(colors, design) {
  if (contrast(colors.words, colors.page) >= 6 || design.colors?.length) return colors
  const page = contrast(inkFor(colors, colors.page), colors.page) >= 6 ? colors.page : shade(colors.page, 'dark')
  return { ...colors, page, words: inkFor(colors, page) }
}

// Two of our things that belong beside each other, where one alone would be thin.
const FRIENDS = { cake: ['balloon', 'gift'], pawn: ['knight'], knight: ['pawn'], cup: ['croissant', 'teapot'], pencil: ['apple'], apple: ['pencil', 'book'], boot: ['tent', 'mitten'], couch: ['plant', 'lamp'], plant: ['cactus'], cactus: ['plant'], lamp: ['couch', 'mug'], record: ['mug', 'lamp'], flask: ['atom', 'bulb'], atom: ['flask'], taco: ['corn', 'orange'], tamal: ['corn', 'flowers'], clapper: ['popcorn'], popcorn: ['ticket'], fork: ['spoon'], rings: ['dove', 'heart'], dove: ['sprig'], candle: ['sprig'], shoe: ['medal'], coat: ['mitten', 'boot'], tag: ['bag'], balloons: ['gift', 'cake'], book: ['cup'], books: ['cup'], basket: ['apple', 'bread'], bread: ['whisk', 'croissant'], whisk: ['bread', 'cupcake'], hammer: ['wrench'], scissors: ['comb'], duck: ['star'], moon: ['star'], boat: ['lighthouse'], wave: ['sun'], guitar: ['note'], piano: ['note'], note: ['trumpet', 'piano'], laptop: ['clock', 'bulb'],  bus: ['pine'], tent: ['pine'], campfire: ['tent'], pan: ['orange'], pear: ['cake'], wheel: ['bowl'], phone: ['envelope'], snowflake: ['mitten'] }
/** What stands beside a thing here: one they named themselves, or one that goes with it, never one they don't want. */
function friendOf(key, design, asked) {
  const goes = FRIENDS[key] ?? []
  return goes.find((one) => asked.includes(one)) ?? goes.find((one) => !unwanted(design, one)) ?? null
}

/**
 * A design with one of our drawings, for an idea or in a fallen one's place: { name, svg, idea } (svg: null for type alone), or null when
 * every one of ours is on show. from: the idea whose type and colors it takes; keep: whether its page color is its own (an idea
 * drawn by us), or is another than those in use. used: { shapes, pages } on show already. thing: the one the idea is of. fits: whether
 * the words can be set in the room that is left.
 */
export function spareIdea(from, design, words, { shapes = [], pages = [] } = {}, { thing = null, keep = false, fits = () => true } = {}) {
  const colors = notChristmas(keep ? clearColors(from.colors, design) : otherColors(from.colors, pages), design), base = { ...from, colors, picture: '', touch: '', empty: '', places: new Map(), art: { left: 0, top: 0, width: 100, height: 100, off: [] } }
  if (design.noPictures) {
    if (shapes.length >= 2) return null
    // another voice for the same words, set from the middle
    const words = design.words ?? '', fit = QUIET.test(words) || FORMAL.test(words) ? PAIRS.filter(({ sound }) => /calm|warm|elegant/.test(sound)) : PAIRS
    const pair = fit[(Math.max(0, fit.findIndex(({ id }) => id === from.pair)) + (fit === PAIRS ? 3 : 1) + shapes.length) % fit.length].id
    return { name: `type-${shapes.length}`, svg: null, idea: { ...base, move: 'type', pair, idea: 'Their words, set another way.', align: shapes.length ? 'left' : 'center' } }
  }
  const quiet = QUIET.test(design.words ?? ''), asked = thingsFor(design), dressed = withTheirColors({ ...base, move: 'edges' }, design).colors
  const seen = (key) => shapes.filter((name) => name.startsWith(`${key}:`)), ways = shapes.map((name) => name.split(':')[1])
  // the thing the idea is of; then those the request is about, no thing twice before each has been there once and never more than twice
  const things = [...new Set([...(thing ? [thing] : []), ...asked, ...(LOST.test(design.words ?? '') ? [] : asked.slice(0, 2).flatMap((key) => FRIENDS[key] ?? []))])].filter((key) => !unwanted(design, key))
  const byTurn = thing ? things : [...things].sort((a, b) => seen(a).length - seen(b).length)
  const patterns = shapes.filter((name) => !name.includes(':')).length
  // after two things, one pattern, if it is needed at all; none on a page about something lost, where it says nothing
  const lone = !thing && things.length && shapes.length > 1 && !patterns && !LOST.test(design.words ?? '')
  const shaped = () => {
    for (const name of shapesFor(design)) {
      if (shapes.includes(name) || (name === 'night' && contrast('#ffffff', dressed.page) < 5)) continue
      const { svg, zone, align } = ourDrawing(name, design, words, dressed)
      const idea = { ...base, move: 'edges', idea: 'Their words with shapes cut from color.', zone, align }
      if (fits(idea)) return { name, svg, idea }
    }
    return null
  }
  if (lone) { const one = shaped(); if (one) return one }
  for (const key of byTurn) {
    if (seen(key).length > 1) continue
    // (a yellow duck needs a page that is not yellow)
    const hides = !design.colors?.length && THINGS[key].hue !== null && hslOf(dressed.page).s > 0.4 && Math.abs(hslOf(dressed.page).h - THINGS[key].hue) < 22 && hslOf(dressed.page).l > 0.3
    const colors = hides ? notChristmas(otherColors(dressed, [...pages, dressed.page]), design) : dressed
    const all = waysFor(design.page, key, words, { many: from.move === 'many' }), fresh = all.filter((way) => !ways.includes(way))
    for (const way of [...fresh, ...all.filter((one) => ways.includes(one) && !shapes.includes(`${key}:${one}`))]) for (const less of [1, 0.8, 0.62]) {
      const made = stage(way, key, design.page, colors, words, { friend: friendOf(key, design, asked), quiet, less })
      if (!made) break
      const idea = { ...base, colors: hides ? colors : base.colors, move: 'edges', idea: from.thing && key === thing ? from.idea : `Their words with ${made.says.toLowerCase()}.`, zone: roomOf(design, made.zone), align: made.align }
      if (fits(idea)) return { name: `${key}:${way}`, svg: made.svg, idea }
    }
  }
  return shaped()
}
