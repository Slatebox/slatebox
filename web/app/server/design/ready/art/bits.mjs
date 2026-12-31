// Small helpers the warm templates share: a value of ours or theirs, a list on one line, cut paper with its shadow.
export const textOf = (v) => (typeof v === 'object' && v ? v.text : v) || ''
const sampled = (v) => Boolean(typeof v === 'object' && v?.sample)
/** Several values as one, on lines or with a mark between them; a sample when one of them is. */
export const joined = (list, mark = '\n') => { const some = list.filter((v) => textOf(v)); return some.length ? { text: some.map(textOf).join(mark), sample: some.some(sampled) } : null }
/** The things that happen there, up to `most`, as one line. */
export const things = (d, most = 4) => joined((d.what ?? []).slice(0, most).map((x) => x?.text !== undefined && typeof x.text === 'object' ? x.text : x), '  ·  ')
/** A paper shape with the soft shadow it throws. d must start at a point of its own (M x y). */
export const cut = (p, d, tone, { by = 5, dark = 'deep', k = 0.22, more = '' } = {}) => `<g transform="translate(${by * 0.55} ${by})">${path(d, p.fill(dark, k), more)}</g>${path(d, p.fill(tone), more)}`
/** The same with several marks in it: the shadow under them all. */
export const lifted = (p, d, marks, { by = 5, dark = 'deep', k = 0.22 } = {}) => `<g transform="translate(${by * 0.55} ${by})">${path(d, p.fill(dark, k))}</g>${marks}`
/** Colors a drawing needs beside the page's own: names to add to c.color. */
export const withColors = (c, more) => ({ ...c, color: { ...c.color, ...more } })
import { art, contrast, mix, thing } from '../lib/theme.mjs'
/** The first of these colors that words can be read in on `on`; black or white when none can. */
export const readable = (c, on, names = ['ink', 'paper'], least = 4.6) => names.find((n) => contrast(c.color[n] ?? n, c.color[on] ?? on) >= least) ?? (contrast('#ffffff', c.color[on] ?? on) > contrast('#111111', c.color[on] ?? on) ? '#ffffff' : '#111111')
/** The names of the colors one of our drawn things is painted with, as this page has them. */
const LETTERS = { main: 'main', second: 'accent', loud: 'sun', words: 'ink', page: 'paper' }
/** One of our drawn things as marks, for a drawing of the template's own: [marks, its colors by name]. box: where it stands. on: main | second | loud | page, what is behind it. */
export function thingMarks(name, [x, y, w, h], c, { on = 'page', stand = 'floor', turned = false, pad = 0 } = {}) {
  const one = thing('t', name, [0, 0, w, h], c, { on, stand, turned, pad }), { svg: raw, tokens: own } = one.style.artwork
  // (the plain colors go by the page's own names: a drawing may name sixteen colors and no more)
  const svg = raw.replace(/data-sb-token-(fill|stroke)="(second|loud|words|page)"/g, (_, key, n) => `data-sb-token-${key}="${LETTERS[n]}"`), tokens = Object.fromEntries(Object.entries(own).map(([n, v]) => [LETTERS[n] ?? n, v]))
  return [`<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">${svg.replace(/^<svg[^>]*><title>[^<]*<\/title>/, '').replace(/<\/svg>$/, '')}</g>`, tokens, svg.match(/<title>([^<]*)/)[1]]
}
/** A drawing note that also holds some of our drawn things: marks of ours, and [marks, tokens] of theirs. */
export function scene(id, box, view, marks, says, c, tokens = {}, part = 'Picture') {
  const note = art(id, part, box, view, marks, says, c)
  for (const [n, hex] of Object.entries(tokens)) note.style.artwork.tokens[n] = hex
  for (const n of Object.keys(note.style.artwork.tokens)) note.style.artwork.tokens[n] ??= c.color[LETTERS[n]]
  // (sixteen names at most: past that the rarest ones keep their color and lose their name, shaded tones first)
  const one = note.style.artwork, uses = (n) => one.svg.split(`="${n}"`).length, names = Object.keys(one.tokens).sort((a, b) => a.includes('-') - b.includes('-') || uses(b) - uses(a))
  for (const n of names.slice(16)) { one.svg = one.svg.replaceAll(new RegExp(` data-sb-token-(?:fill|stroke|stop)="${n}"`, 'g'), ''); delete one.tokens[n] }
  return note
}
export { contrast, mix }
import { at } from '../lib/flow.mjs'
import { brushes, path } from '../../../../imports/api/common/design/lines.mjs'
import { THINGS } from '../../things/index.mjs'
const f1 = (n) => Math.round(n * 10) / 10
/** Corners cut by hand: a box whose sides are not quite straight. seed: which one. In the box's own units. */
export const handCut = (w, h, seed = 1, k = 4) => { const n = (i) => { const v = Math.sin(seed * 12.9898 + i * 78.233) * 43758.5453; return (v - Math.floor(v)) * k }; return `M${f1(n(1))} ${f1(n(2))}L${f1(w * 0.5)} ${f1(n(9) * 0.5)}L${f1(w - n(3))} ${f1(n(4))}L${f1(w - n(5))} ${f1(h - n(6))}L${f1(w * 0.46)} ${f1(h - n(10) * 0.5)}L${f1(n(7))} ${f1(h - n(8))}Z` }
export const rounded = (w, h, r) => { const q = Math.min(r, w / 2, h / 2); return `M${f1(q)} 0H${f1(w - q)}A${f1(q)} ${f1(q)} 0 0 1 ${f1(w)} ${f1(q)}V${f1(h - q)}A${f1(q)} ${f1(q)} 0 0 1 ${f1(w - q)} ${f1(h)}H${f1(q)}A${f1(q)} ${f1(q)} 0 0 1 0 ${f1(h - q)}V${f1(q)}A${f1(q)} ${f1(q)} 0 0 1 ${f1(q)} 0Z` }
/** A card behind a block: one drawing (its paper and its shadow), whose outline d(w, h) is drawn for its size. pad: [top and bottom, sides]. hug: as wide as its words. grow: takes all the height it is given. */
export function Card(kid, { id, part = 'Card', fill = 'paper', pad = [12, 14], d = (w, h) => rounded(w, h, 10), by = 0, more = null, hug = null, says = 'A card', middle = false } = {}) {
  const P = (c) => pad.map((v) => at(v, c.g) * c.u), wide = (w, c) => (hug ? Math.min(w, hug(w, c)) : w)
  return {
    h: (w, c) => { const [py, px] = P(c); return kid.h(wide(w, c) - 2 * px, c) + 2 * py },
    put(x, y, w0, h, c0, out) {
      const own = fill[0] === '#', c = own ? withColors(c0, { card: fill }) : c0, [py, px] = P(c), w = wide(w0, c), left = x + (w0 - w) / 2, s = by * c.u, p = brushes(c.color), outline = d(w, h, c), need = kid.h(w - 2 * px, c)
      const marks = (s ? `<g transform="translate(${f1(s * 0.5)} ${f1(s)})">${path(outline, p.fill('deep', 0.2))}</g>` : '') + path(outline, p.fill(own ? 'card' : fill)) + (more?.(p, w, h, c) ?? '')
      out.push(art(id, part, [left, y, w + s, h + s], [0, 0, w + s, h + s], marks, says, c))
      kid.put(left + px, y + (middle ? (h - need) / 2 : py), w - 2 * px, middle ? need : h - 2 * py, c, out)
    },
  }
}
/** A block and the room under it, or nothing when the block has nothing to say. */
export const under = (kid, gap) => (kid ? Object.assign(kid, { after: gap }) : null)
/** A color to stand behind words, and the words' own: theirs as it is when dark or light words read on it, else a little darker. → { fill, word } */
export function behindWords(c, name, least = 4.8) {
  const has = c.color[name] ?? name
  if (contrast(c.color.paper, has) >= least) return { fill: has, word: c.color.paper }
  if (contrast(c.color.ink, has) >= 5.6) return { fill: has, word: c.color.ink }
  for (let k = 0.04; k < 1; k += 0.04) { const one = mix(has, c.color.ink, k); if (contrast(c.color.paper, one) >= least) return { fill: one, word: c.color.paper } }
  return { fill: c.color.ink, word: c.color.paper }
}
export { THINGS }
/** A flowing page on a drawing that covers all of it: the drawing is one note, the blocks flow on it. colors: names the page's words and the drawing use besides their own. */
export const On = (draw, tree, colors = {}) => ({ h: (w, c) => tree.h(w, withColors(c, colors)), put(x, y, w, h, c0, out) { const c = withColors(c0, colors); out.push(...[draw(0, 0, c.page.width, c.page.height, c)].flat()); tree.put(x, y, w, h, c, out) } })
/** A color moved toward another until words in it read on `on`. */
export const until = (color, to, on, least) => { for (let k = 0; k <= 1; k += 0.04) { const one = mix(color, to, k); if (contrast(one, on) >= least) return one } return to }
/** One of our drawn things as a sketch: every shape an outline over the ground, the shaded ones a little lighter. */
export function sketch(name, [x, y, w, h], p, { ink = 'chalk', ground = 'board', tone = 'dust', width = 3.4 } = {}) {
  const one = THINGS[name], k = Math.min(w / one.w, h / one.h), line = p.line(ink, width / k).replace(/fill="none" /, '')
  const marks = one.marks.replace(/<(path|circle|ellipse|rect)([^>]*?) fill="(none|[A-Z][+-]?)"([^>]*?)\/>/g, (all, tag, a, fill, b) => { const rest = `${a}${b}`.replace(/ (stroke|stroke-width|stroke-linecap|stroke-linejoin)="[^"]*"/g, ''), stroke = /stroke-width="([\d.]+)"/.exec(all); return fill === 'none' ? `<${tag}${rest} fill="none" ${line.replace(/stroke-width="[^"]*"/, `stroke-width="${f1(Math.min(Number(stroke?.[1] ?? 4), 2 * width / k))}"`)}/>` : `<${tag}${rest} ${p.fill(fill.endsWith('-') ? tone : ground)} ${line}/>` })
  return `<g transform="translate(${f1(x + (w - one.w * k) / 2)} ${f1(y + h - one.h * k)}) scale(${k.toFixed(4)})">${marks}</g>`
}
