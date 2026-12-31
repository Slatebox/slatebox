// Small blocks the calm templates share, written with the blocks of lib/flow.mjs.
import { Row, Stack, after as put } from '../lib/flow.mjs'
import { art, w } from '../lib/theme.mjs'
import { brushes } from './pens.mjs'
/** The gap under a block. A part with nothing in it stays nothing. */
export const after = (kid, gap) => (kid ? put({ ...kid }, gap) : null)
export const r = (n) => Math.round(n * 10) / 10
/** A block inside the page's margins. */
export const M = (kid, gap = 0) => (kid ? after(Stack([kid], { pad: [0, 'M'] }), gap) : null)
/** Room and nothing in it. */
export const Gap = (h) => ({ h: (_, c) => (Array.isArray(h) ? h[0] + (h[2] - h[0]) * c.g : h) * c.u, put() {} })
/** Any block that keeps its own `after` untouched: a kid used in two arrangements. */
export const wrap = (kid) => ({ h: kid.h, put: kid.put })
/** A line of any height, across its place or a share of it (0 to 1), in its middle. */
export const Rule = (id, { color = 'line', thick = 2, share = 1, align = 'center' } = {}) => ({ h: (_, c) => Math.max(2, thick * c.u), put: (x, y, w, h, c, out) => { const own = w * share, left = align === 'left' ? x : align === 'right' ? x + w - own : x + (w - own) / 2; out.push({ id, part: 'Line', x: r(left), y: r(y), w: r(own), h: r(Math.max(2, h)), style: { backgroundColor: c.color[color] } }) } })
/** A thick and a thin line together. */
export const Double = (id, { color = 'ink', up = 5, down = 1.6, gap = 3.6 } = {}) => ({ h: (_, c) => (up + gap) * c.u + Math.max(2, down * c.u), put: (x, y, w, h, c, out) => { const u = c.u; out.push({ id: `${id}_1`, part: 'Line', x: r(x), y: r(y), w: r(w), h: r(Math.max(2, up * u)), style: { backgroundColor: c.color[color] } }, { id: `${id}_2`, part: 'Line', x: r(x), y: r(y + (up + gap) * u), w: r(w), h: r(Math.max(2, down * u)), style: { backgroundColor: c.color[color] } }) } })
/** A block in a drawn frame, with a fill or without. pad: [top and foot, sides]. */
export const Boxed = (id, kid, { pad = [16, 18], line = 'ink', wide = 1.6, fill = null, part = 'Frame', round } = {}) => {
  const p = (c) => pad.map((v) => (Array.isArray(v) ? v[0] + (v[2] - v[0]) * c.g : v) * c.u)
  return { h: (w, c) => { const [a, b] = p(c); return kid.h(w - 2 * b, c) + 2 * a }, put(x, y, w, h, c, out) { const [a, b] = p(c), need = kid.h(w - 2 * b, c); const t = wide * Math.max(0.8, c.u), cc = typeof fill === 'function' ? { ...c, color: { ...c.color, box: fill(c.color) } } : c, q = brushes(cc.color); out.push(art(id, part, [x, y, w, h], [0, 0, w, h], `<rect x="${r(t / 2)}" y="${r(t / 2)}" width="${r(w - t)}" height="${r(h - t)}"${round ? ` rx="${round}"` : ''} ${fill ? q.fill(cc === c ? fill : 'box') : 'fill="none"'} ${line ? q.line(line, t).replace('fill="none" ', '') : ''}/>`, part, cc)); kid.put(x + b, y + (h - need) / 2, w - 2 * b, need, c, out) } }
}
/** Kids in rows of n, a gap between the rows. */
export const Rows = (kids, n, { gap = 24, down = [16, 22, 34], rules = null, cols = null } = {}) => { const all = []; for (let i = 0; i < kids.length; i += n) { const row = kids.slice(i, i + n); while (row.length < n && kids.length > n) row.push({ h: () => 0, put() {} }); all.push(after(Row(row, { gap, ...(rules && { rules: `${rules}${i}` }), ...(cols && { cols }) }), i + n < kids.length ? down : 0)) } return Stack(all) }
export const nothing = { h: () => 0, put() {} }
/** A picture as high as a share of its own width, whatever column it stands in. */
export const Tile = (share, draw) => ({ h: (w) => w * share, put(x, y, w, h, c, out) { out.push(...[draw(x, y, w, w * share, c)].flat()) } })
/** Sections shared out over n columns so that they come out about as long, in their order. */
export const share = (sections, n) => {
  const size = (s) => 2.4 + (s.items ?? []).reduce((a, x) => a + (x.more ? 1.75 : 1), 0), all = sections.map(size), total = all.reduce((a, b) => a + b, 0), cols = Array.from({ length: n }, () => []); let at = 0, sum = 0
  sections.forEach((s, i) => { if (at < n - 1 && cols[at].length && sum + all[i] * 0.55 > (total * (at + 1)) / n) at++; cols[at].push([s, i]); sum += all[i] })
  return cols.filter((c) => c.length)
}
/** How to reach them, at the foot: side by side, or under each other when one is too long a word for half the page. */
export const feet = (d, o = {}) => {
  const say = (id, part, more) => w(id, d[id], 'small', { quiet: 'soft', part, ...o, ...more }), long = [d.reach, d.reach2].some((v) => String(v?.text ?? v ?? '').split(/\s+/).some((word) => word.length > 26))
  if (!d.reach || !d.reach2 || !long) return Row([say('reach', 'How to reach us') ?? nothing, say('reach2', 'Web or phone', { align: 'right' }) ?? nothing], { cols: [1.5, 1], gap: 24 })
  return Stack([after(say('reach', 'How to reach us'), [5, 7, 10]), say('reach2', 'Web or phone')])
}
