// What a page of type alone has besides its words: one graphic idea, drawn by code in the page's own colors (compose.mjs says where
// it stands, and no word is ever set on it but on a plain band or a disc). Rules, frames, dots to lead the eye to a price, and
// patterns that fill a strip of the page to its edges with whole pieces, so nothing is cut that was not meant to be. Pure.
import { seeded } from '../../imports/api/common/design/lines.mjs'

const f = (n) => Math.round(n * 10) / 10
const more = (attrs) => Object.entries(attrs).map(([key, value]) => ` ${key}="${typeof value === 'number' ? f(value) : value}"`).join('')
export const rect = (x, y, w, h, fill, attrs = {}) => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${fill}"${more(attrs)}/>`
export const circle = (x, y, r, fill, attrs = {}) => `<circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${fill}"${more(attrs)}/>`
export const path = (d, fill, attrs = {}) => `<path d="${d}" fill="${fill}"${more(attrs)}/>`
/** Four lines round a place, never a filled box: words stand inside it. */
export const frame = (x, y, w, h, wide, fill) => rect(x, y, w, wide, fill) + rect(x, y + h - wide, w, wide, fill) + rect(x, y + wide, wide, h - 2 * wide, fill) + rect(x + w - wide, y + wide, wide, h - 2 * wide, fill)
/** Small dots from a dish to its price, on the line both stand on. (A row under two units high is no drawing: drawing.mjs readDrawing.) */
export function leader(from, to, y, size) {
  const step = size * 0.42, n = Math.floor((to - from) / step)
  return n < 3 ? '' : Array.from({ length: n }, (_, i) => circle(to - i * step, y, Math.max(1.1, size * 0.045), 'words', { 'fill-opacity': '0.55' })).join('')
}
export const svgOf = ({ width, height }, marks) => `<svg viewBox="0 0 ${width} ${height}"><title>Behind the words</title><g id="back">${marks}</g></svg>`

// ---- patterns: (x, y, w, h) filled edge to edge with whole pieces, in the paints they are given, the ground first ---------------
const quarter = (x, y, s, t, turn, fill) => [
  `M${f(x)} ${f(y)}H${f(x + s)}A${f(s)} ${f(t)} 0 0 1 ${f(x)} ${f(y + t)}Z`, `M${f(x + s)} ${f(y)}V${f(y + t)}A${f(s)} ${f(t)} 0 0 1 ${f(x)} ${f(y)}Z`,
  `M${f(x + s)} ${f(y + t)}H${f(x)}A${f(s)} ${f(t)} 0 0 1 ${f(x + s)} ${f(y)}Z`, `M${f(x)} ${f(y + t)}V${f(y)}A${f(s)} ${f(t)} 0 0 1 ${f(x + s)} ${f(y + t)}Z`,
].map((d) => path(d, fill))[turn % 4]
/** How many whole tiles, about as wide as they are high, `side` of them along the short side. */
const tiles = (w, h, side) => { const s = Math.min(w, h) / side; return [Math.max(1, Math.round(w / s)), Math.max(1, Math.round(h / s))] }

const DRAWN = {
  quarters(x, y, w, h, [ground, a, b], next) {
    const [n, m] = tiles(w, h, Math.min(w, h) / Math.max(w, h) > 0.45 ? 3 : Math.min(w, h) / Math.max(w, h) > 0.2 ? 2 : 1), s = w / n, t = h / m
    let out = rect(x, y, w, h, ground), turn = 0
    for (let j = 0; j < m; j += 1) for (let i = 0; i < n; i += 1) { turn = (turn + 1 + Math.floor(next() * 3)) % 4; out += quarter(x + i * s, y + j * t, s, t, turn, (i + j) % 3 === 1 ? b : a) }
    return out
  },
  dots(x, y, w, h, [ground, a]) {
    const short = Math.min(w, h), step = short / (short / Math.max(w, h) > 0.4 ? 7 : 4), n = Math.round(w / step), m = Math.round(h / step), s = w / n, t = h / m, down = h >= w
    let out = rect(x, y, w, h, ground)
    for (let j = 0; j < m; j += 1) for (let i = 0; i < n; i += 1) out += circle(x + (i + 0.5) * s, y + (j + 0.5) * t, Math.min(s, t) * (0.1 + 0.36 * ((down ? j + 0.5 : i + 0.5) / (down ? m : n))), a)
    return out
  },
  waves(x, y, w, h, [ground, a, b]) {
    const n = Math.max(3, Math.round(h / Math.max(w * 0.055, h / 6))), t = h / (n + 0.5), k = Math.max(2, Math.round(w / (t * 3.2))), long = w / k, high = t * 0.64
    let out = rect(x, y, w, h, ground)
    // (whole waves from edge to edge; every other one begins the other way up)
    for (let j = 0; j < n; j += 1) {
      const top = y + (j + 0.75) * t, up = j % 2 ? 1 : -1, there = Array.from({ length: 2 * k }, (_, i) => `q${f(long / 4)} ${f(up * (i % 2 ? -high : high))} ${f(long / 2)} 0`).join(''), back = Array.from({ length: 2 * k }, (_, i) => `q${f(-long / 4)} ${f(up * (i % 2 ? high : -high))} ${f(-long / 2)} 0`).join('')
      out += path(`M${f(x)} ${f(top)}${there}V${f(top + t * 0.44)}${back}Z`, j % 2 ? b : a)
    }
    return out
  },
  rays(x, y, w, h, [ground, a]) {
    const n = 15, cx = x + w / 2, cy = y + h
    // (cut to its own strip: a ray that ran on would cross the words above it)
    const cutOff = (i) => { const turn = Math.PI + (i / n) * Math.PI, dx = Math.cos(turn), dy = Math.sin(turn), k = Math.min(dy < -1e-6 ? h / -dy : Infinity, Math.abs(dx) > 1e-6 ? w / 2 / Math.abs(dx) : Infinity); return [cx + dx * k, cy + dy * k] }
    let out = rect(x, y, w, h, ground)
    for (let i = 0; i < n; i += 2) {
      const [p, q] = [cutOff(i), cutOff(i + 1)], corner = Math.abs(p[1] - y) > 0.5 !== Math.abs(q[1] - y) > 0.5 ? `L${f(p[0] < cx ? x : x + w)} ${f(y)}` : ''
      out += path(`M${f(cx)} ${f(cy)}L${f(p[0])} ${f(p[1])}${corner}L${f(q[0])} ${f(q[1])}Z`, a)
    }
    return out
  },
  checks(x, y, w, h, [ground, a]) {
    const [n, m] = tiles(w, h, Math.min(w, h) / Math.max(w, h) > 0.4 ? 5 : 3), s = w / n, t = h / m
    let out = rect(x, y, w, h, ground)
    for (let j = 0; j < m; j += 1) for (let i = j % 2; i < n; i += 2) out += rect(x + i * s, y + j * t, s, t, a)
    return out
  },
  confetti(x, y, w, h, [ground, a, b, c], next) {
    const step = Math.min(Math.min(w, h) / 2.6, Math.max(w, h) / 7), n = Math.max(2, Math.floor(w / step)), m = Math.max(1, Math.floor(h / step)), s = w / n, t = h / m
    let out = ground === 'page' ? '' : rect(x, y, w, h, ground)
    for (let j = 0; j < m; j += 1) for (let i = 0; i < n; i += 1) {
      const r = Math.min(s, t) * (0.13 + next() * 0.1), cx = x + (i + 0.5 + (next() - 0.5) * 0.34) * s, cy = y + (j + 0.5 + (next() - 0.5) * 0.34) * t, paint = [a, b, c ?? a][(i + j * 2) % 3], kind = (i * 2 + j + Math.floor(next() * 2)) % 4, turn = Math.floor(next() * 180)
      out += kind === 0 ? circle(cx, cy, r, paint) : kind === 1 ? circle(cx, cy, r * 0.8, 'none', { stroke: paint, 'stroke-width': r * 0.45 }) : `<g transform="translate(${f(cx)} ${f(cy)}) rotate(${turn})">${kind === 2 ? rect(-r * 1.15, -r * 0.4, r * 2.3, r * 0.8, paint) : path(`M0 ${f(-r)}L${f(r)} ${f(r * 0.8)}H${f(-r)}Z`, paint)}</g>`
    }
    return out
  },
  arches(x, y, w, h, [ground, a, b]) {
    const n = Math.max(2, Math.round(w / (h * 1.15))), s = w / n, r = Math.min(s / 2, h)
    let out = rect(x, y, w, h, ground)
    for (let i = 0; i < n; i += 1) for (const [k, paint] of [[1, a], [0.76, ground], [0.54, b], [0.3, ground]]) { const cx = x + (i + 0.5) * s, q = r * 0.94 * k; out += path(`M${f(cx - q)} ${f(y + h)}V${f(y + h - Math.max(0, h - r) * k)}A${f(q)} ${f(q)} 0 0 1 ${f(cx + q)} ${f(y + h - Math.max(0, h - r) * k)}V${f(y + h)}Z`, paint) }
    return out
  },
  stripes(x, y, w, h, [ground, a, b]) {
    const across = w >= h, long = across ? w : h, short = across ? h : w, n = Math.max(6, Math.round(long / (short * 0.32))), s = long / n
    let out = rect(x, y, w, h, ground)
    for (let i = 0; i < n; i += 1) { const wide = s * (0.18 + 0.62 * ((i + 1) / n)), paint = i % 4 === 2 ? b : a; out += across ? rect(x + i * s + (s - wide) / 2, y, wide, h, paint) : rect(x, y + i * s + (s - wide) / 2, w, wide, paint) }
    return out
  },
  lines(x, y, w, h, [ground, a]) {
    const n = Math.max(3, Math.min(14, Math.round(h / Math.max(5, Math.min(w, h) * 0.07)))), t = h / n
    return (ground === 'page' ? '' : rect(x, y, w, h, ground)) + Array.from({ length: n }, (_, i) => rect(x, y + (i + 0.5) * t - t * 0.05, w, Math.max(1, t * 0.1), a)).join('')
  },
}
export const PATTERNS = Object.freeze(Object.keys(DRAWN))

const SUITS = [
  [/\b(?:sea|tides?|harbor|harbour|beach|boats?|sail\w*|swim\w*|pool|ocean|coast|surf|river|lake|marsh|mud\w*|kayak|fish\w*|ducks?|lighthouse|boat ?shed)\b/i, ['waves']],
  [/\b(?:chess|checkers|taquer[ií]a|tacos|diner|pizza|picnic|barbecue|bbq|burgers?|cart|caf[eé]|coffee|bistro|brunch)\b/i, ['checks', 'quarters']],
  [/\b(?:birthday|party|baby shower|graduation|cumplea[ñn]os|confetti|new year|housewarming|celebrat\w+)\b/i, ['confetti', 'arches']],
  [/\b(?:run|race|10k|5k|marathon|sale|raffle|festival|fair|grand opening|movie|film|concert|gig|band|music|dance)\b/i, ['rays', 'stripes', 'dots']],
  [/\b(?:school|kids?|children|class|lessons|library|bautizo|baptism|babysit\w*|escuela)\b/i, ['arches', 'quarters']],
]
/** The patterns that suit some words, the best first; the rest follow, another one first for other words. */
export function patternsFor(words, seed = 1) {
  const suits = SUITS.filter(([is]) => is.test(words ?? '')).flatMap(([, names]) => names), rest = ['dots', 'quarters', 'arches', 'stripes', 'rays', 'waves'], from = seed % rest.length
  return [...new Set([...suits, ...rest.slice(from), ...rest.slice(0, from)])]
}
/** Whether a pattern looks like itself in a box: rays need room to open, waves and arches a wide one. */
export const suitsBox = (name, { w, h }) => (name === 'rays' ? w / h > 0.7 && w / h < 3.4 : name === 'waves' ? w / h > 0.75 : name === 'arches' ? w / h > 1.4 : name === 'confetti' ? Math.min(w, h) / Math.max(w, h) > 0.16 : true)
/** A strip or a field of the page filled with one of them. */
export const pattern = (name, box, paints, seed = 1) => DRAWN[name](box.x, box.y, box.w, box.h, paints, seeded(seed))
