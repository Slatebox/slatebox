// Colors by role from two or four of theirs, type by role, words that may be samples, drawings as notes. What every template is written with.
import { T, at, wideOf } from './flow.mjs'
import { brushes, rect } from '../../../../imports/api/common/design/lines.mjs'
import { THINGS } from '../../things/index.mjs'
import { lettersFor, painted } from '../../things/paint.mjs'
import { shade } from '../../color.mjs'

// ---- colors: from two of theirs, or ours ----------------------------------------------------------------------------
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), hex = (c) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`
export const mix = (a, b, k) => { const [p, q] = [rgb(a), rgb(b)]; return hex(p.map((v, i) => v + (q[i] - v) * k)) }
const lum = (h) => rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 }).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
export const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
const bare = (h) => { const [r, g, b] = rgb(h), v = r * 0.299 + g * 0.587 + b * 0.114; return hex([v, v, v]) }
const until = (color, to, on, least) => { for (let k = 0; k <= 1; k += 0.04) { const c = mix(color, to, k); if (contrast(c, on) >= least) return c } return to }
export function colors({ main = '#1b4a5c', accent = '#cf4229', sun = '#f0b440', paper = '#fbf7ee' } = {}) {
  // (a dark page: its words and its band go toward white)
  const night = lum(paper) < 0.2, ink = night ? until(mix(main, '#ffffff', 0.86), '#ffffff', paper, 11) : until(mix(main, '#101418', 0.72), '#000000', paper, 12), band = until(main, night ? '#ffffff' : '#0c1116', paper, 7)
  const all = { paper, ink, main: band, accent, sun, soft: mix(ink, paper, 0.3), quiet: until(mix(ink, paper, 0.42), ink, paper, 4.6), line: mix(ink, paper, 0.8), tint: mix(band, paper, 0.86),
    accentWord: until(accent, night ? '#ffffff' : '#000000', mix(band, paper, 0.86), 4.6), onBand: paper, onBandQuiet: until(mix(paper, band, 0.3), paper, band, 4.6), sunWord: until(sun, night ? '#000000' : '#ffffff', band, 4.6),
    // the picture's own
    hill1: mix(band, paper, 0.26), hill2: mix(band, paper, 0.5), hill3: mix(band, paper, 0.76), shade: mix(band, paper, 0.85), deep: mix(band, '#000000', 0.3), pine: mix(band, '#0b3a2a', 0.5), far: mix(band, paper, 0.36), leaf: mix(band, '#4f9a5b', 0.62), bark: mix(accent, '#2a1a14', 0.72), wood: mix(sun, '#7a3d18', 0.42), skin: '#e8b28e' }
  // (theirs have no color at all, for a printer with black ink only: neither have the leaves, the wood and the faces)
  return [main, accent, sun, paper].every((one) => Math.max(...rgb(one)) - Math.min(...rgb(one)) < 6) ? Object.fromEntries(Object.entries(all).map(([key, one]) => [key, bare(one)])) : all
}
export const face = (family, weight, size, tall, more = {}) => ({ family, weight, size, tall, spacing: 0, ...more })

// ---- pictures as notes ----------------------------------------------------------------------------------------------
export function art(id, part, box, view, marks, says, c, extra = {}) {
  const used = [...new Set([...marks.matchAll(/data-sb-token-(?:fill|stroke|stop)="([^"]+)"/g)].map((m) => m[1]))]
  const [x, y, w, h] = box.map((n) => Math.round(n * 10) / 10)
  return { id, part, x, y, w, h, art: true, ...extra, style: { artwork: { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${view.map((n) => Math.round(n * 10) / 10).join(' ')}"><title>${says}</title>${marks}</svg>`, fit: 'meet', align: 'xMidYMid', tokens: Object.fromEntries(used.map((n) => [n, c.color[n]])) } } }
}

/** One of our wide scenes in a box: its foot stands on the box's foot, its middle on the middle, its sky takes what is over. c.free: how much of the top the words need. */
export function landscape({ draw, foot, high, says }, [x, y, w, h], c, { id = 'picture', sky = 'main' } = {}) {
  const free = c.free ?? 0, k = Math.max(w / 1700, h / 1100, Math.min(w / 816, (h - free) / high)), vw = w / k, vh = h / k, p = { ...brushes(c.color), clearTo: foot - vh + free / k } // (clearTo: how far down words stand; nothing falls on them)
  // (the sky is part of the drawing: one note, nothing behind it; it ends behind the hills, so its color never shows as a line at the foot)
  return art(id, 'Picture', [x, y, w, h], [408 - vw / 2, foot - vh, vw, vh], rect(408 - vw / 2 - 2, foot - vh - 2, vw + 4, vh - foot + 302, p.fill(sky)) + draw(p, Math.max(96, foot - vh + free / k + 72)), says, c)
}
/** One of our drawn things (server/design/things) in a box, whole, on a tile of a color or on what is there. One note: the tile and the thing never come apart. */
export function thing(id, name, box, c, { tile = null, on = tile ?? 'page', pad = 0.12, stand = 'middle', turned = false, part = 'Picture' } = {}) {
  const one = THINGS[name], [x, y, w, h] = box, own = { main: c.color.main, second: c.color.accent, loud: c.color.sun, words: c.color.ink, page: c.color.paper }
  if (!one) throw new Error(`no drawing called ${name}`)
  const hexOf = (n) => { const [slot, tone] = n.split('-'); return tone ? shade(own[slot], tone) : own[slot] }, edge = Math.min(w, h) * pad, k = Math.min((w - 2 * edge) / one.w, (h - 2 * edge) / one.h)
  const marks = painted(one, lettersFor(own, on, { hue: one.hue }), { turned }).replace(/\b(fill|stroke)="([a-z]+(?:-dark|-light)?)"/g, (all, key, n) => (n === 'none' ? all : `${key}="${hexOf(n)}" data-sb-token-${key}="${n}"`))
  const top = stand === 'floor' ? h - one.h * k : (h - one.h * k) / 2
  const note = art(id, part, box, [0, 0, w, h], `${tile ? `<rect width="${w}" height="${h}" fill="${own[tile]}" data-sb-token-fill="${tile}"/>` : ''}<g transform="translate(${((w - one.w * k) / 2).toFixed(1)} ${top.toFixed(1)}) scale(${k.toFixed(4)})">${marks}</g>`, one.says, c)
  note.style.artwork.tokens = Object.fromEntries([...new Set([...note.style.artwork.svg.matchAll(/data-sb-token-(?:fill|stroke)="([^"]+)"/g)].map((m) => m[1]))].map((n) => [n, hexOf(n)]))
  return note
}
/** A phone that is what the page is for: nobody comes to a babysitter, they call her. (An address on the web breaks nowhere: it keeps its line.) */
export const callsOut = (d) => { const { text = '', sample } = said(d.reach ?? {}); return Boolean(text) && !d.day && !d.place && text.length <= (sample ? 32 : 26) && (sample || /\d{3}/.test(text)) && !/[@/]|\.\p{L}/u.test(text) }
// ---- words ----------------------------------------------------------------------------------------------------------
export const said = (v) => (typeof v === 'object' && v ? v : { text: v })
/** An empty line to write on, at the place and in the size of the words that would stand there. v: { pen, sign: "€" before it, label: what goes there, full: from side to side }. */
// (HAND: 8 millimeters over the line on paper, for a pen; the line runs over two thirds of its field, or 170 where that is less than the field)
const HAND = 30.5
function Pen(id, { sign = null, label = null, full = false }, role, o) {
  const before = sign ? T(id, sign, role, { ...o, align: 'left' }) : label ? T(`${id}_label`, label, 'labelX', { ...o, align: 'left' }) : null, wide = role.startsWith('head') || role === 'tall'
  const measure = (W, c) => { const f = c.type[role], size = at(f.size, c.t) * c.u, h = Math.max(size * (!wide ? 1.3 : sign ? 0.86 : 0.42), (wide || c.page?.unit === 'px' ? 24 : HAND) * c.u, before?.h(W, c) ?? 0), own = before ? Math.min(W * 0.5, wideOf(sign ?? label, sign ? role : 'labelX', c) + (sign ? 0.14 * size : 8 * c.u)) : 0, all = Math.min(W, Math.max(own + h * 2.2, wide ? W * (o.align !== 'center' ? 0.94 : W < 480 * c.u ? 1 : 0.72) : full ? W : Math.max(W * 0.67, Math.min(W * 0.86, 170 * c.u)))); return { size, h, own, all } }
  return { h: (W, c) => measure(W, c).h, put(x, y, W, H, c, out) {
    const { h, own, all } = measure(W, c), left = o.align === 'center' ? x + (W - all) / 2 : o.align === 'right' ? x + W - all : x, foot = y + h, thick = Math.max(2, (wide ? 2.4 : 1.3) * c.u), high = before?.h(own + 2, c) ?? 0
    before?.put(left, foot - high, own + 2, high, c, out)
    out.push({ id: `${id}_line`, part: `Line to write on, ${o.part ?? id}`, x: Math.round((left + own) * 10) / 10, y: Math.round((foot - thick) * 10) / 10, w: Math.round((all - own) * 10) / 10, h: Math.round(thick * 10) / 10, style: { backgroundColor: c.color[o.color ?? 'ink'] ?? o.color } })
  } }
}
export const w = (id, v, role, o = {}) => {
  const { text, sample, pen } = said(v)
  if (pen) return Pen(id, said(v), role, o)
  // (full: the color it has when it is theirs, so that check.mjs can tell whether a stand-in is really lighter)
  return text ? T(id, text, role, { ...o, sample, ...(sample && { full: o.color ?? 'ink' }), ...(sample && o.quiet && { color: o.quiet }) }) : null
}

const TITLE_NEXT = /(?:^|\s)(?:in|at|to|for|on|the|our|my|your|a|an|this|share|attend|en|a|para|el|la|los|las|nuestr[ao]s?|un|una|compartir|em|no|na|ao|à|às|o|os|as|noss[ao]s?|uma?|partilhar|compartilhar|au|aux|pour|dans|sur|le|les|notre|une|partager|zu|zur|zum|für|bei|beim|unser(?:e[mnrs]?)?|der|die|das|dem|den)$/iu, NAMES_NEXT = /(?:^|\s)(?:of|de|del|da|do|dos|von|und|and|with|con|com|avec|mit)$/iu
/** What an opening line runs on into: "We invite you to share in" wants the title behind it, "Please join us for the wedding of" the names. → 'title' | 'names' | null (it stands by itself) */
export const runsInto = (lead) => { const text = String(said(lead)?.text ?? '').trim().replace(/[:…]$/, ''); return TITLE_NEXT.test(text) ? 'title' : NAMES_NEXT.test(text) ? 'names' : null }
