// What the vouchers share: what it is worth, large, and the lines that are filled in at the till. What is written by hand is a line and
// nothing else, with its label before it; what they gave stands on its line in type. Content: families.mjs, `voucher`.
import { Stack, wideOf } from '../lib/flow.mjs'
import { face, said, w } from '../lib/theme.mjs'
import { after } from './blocks.mjs'
import { path, rect } from './bold.mjs'

// (sizes as they are on a third of a Letter sheet, 8.5 x 3.67 inches; the page's own unit is smaller there)
const U = Math.sqrt((816 * 352) / (816 * 1056)), real = (list) => list.map((n) => n / U), r = (n) => Math.round(n * 10) / 10
export const type = (family, weight, sizes, tall, more = {}) => face(family, weight, real(sizes), tall, more)
export const room = (...list) => real(list)
export const filled = (v) => Boolean(String(said(v ?? '').text ?? '').trim())
/** A page that stands up: a phone. */
export const upright = (c) => c.page.height > c.page.width
const at = (v, t) => (Array.isArray(v) ? (t < 0.5 ? v[0] + (v[1] - v[0]) * t * 2 : v[1] + (v[2] - v[1]) * (t - 0.5) * 2) : v)
/** The lines in the order they are filled in: { id, label, value? } each. two: in two columns where there are more than two. */
export function Lines(d, { ink = 'ink', soft = 'soft', line = 'soft', two = false, high = [21, 26, 34], gap = 26, quiet = 'quiet', role = 'fill' } = {}) {
  const all = d.lines ?? [], cols = two && all.length > 2 ? 2 : 1, per = Math.ceil(all.length / cols), columns = Array.from({ length: cols }, (_, k) => all.slice(k * per, (k + 1) * per)).filter((one) => one.length)
  const kids = new Map(all.map((one) => [one.id, { label: w(`${one.id}_label`, one.label, 'labelX', { color: soft, part: `${said(one.label).text}, label` }), value: filled(one.value) && w(one.id, one.value, role, { color: ink, quiet, part: said(one.label).text }) }]))
  const measure = (W, c) => {
    const E = (W - (cols - 1) * (gap / U) * c.u) / cols, pad = (7 / U) * c.u, lift = (4.5 / U) * c.u
    const sized = columns.map((column) => { const own = Math.min(E * 0.5, Math.max(...column.map((one) => wideOf(said(one.label).text, 'labelX', c))) + pad + 1); return { own, rows: column.map((one) => { const { label, value } = kids.get(one.id), vh = value ? value.h(E - own, c) : 0, lh = label.h(own - pad + 1, c); return { one, label, value, vh, lh, h: Math.max((at(high, c.g) / U) * c.u, vh + lift * 2.4, lh + lift * 2) } }) } })
    return { E, pad, lift, sized, h: Math.max(...sized.map(({ rows }) => rows.reduce((sum, row) => sum + row.h, 0))) }
  }
  return !all.length ? null : { h: (W, c) => measure(W, c).h, put(x, y, W, H, c, out) {
    const { E, pad, lift, sized } = measure(W, c)
    sized.forEach(({ own, rows }, k) => { const left = x + k * (E + (gap / U) * c.u); let top = y
      for (const { one, label, value, vh, lh, h } of rows) {
        const foot = top + h
        label.put(left, foot - lift - lh, own - pad + 1, lh, c, out)
        if (value) value.put(left + own, foot - lift - vh, E - own, vh, c, out)
        out.push({ id: `${one.id}_line`, part: `Line, ${said(one.label).text}`, x: r(left + own), y: r(foot), w: r(E - own), h: Math.max(2, r((1.1 / U) * c.u)), style: { backgroundColor: c.color[line] ?? line } })
        top = foot
      } })
  } }
}
/** Whose it is, what it is called, what it is worth and what for. */
export function Says(d, { align = 'left', host = 'accentWord', title = 'ink', worth = 'mainWord', soft = 'soft', quiet = 'quiet', gaps = {}, head = 'head' } = {}) {
  const on = (id, v, role, part, color, o = {}) => w(id, v, role, { align, color, quiet, part, ...o })
  const all = [filled(d.host) && after(on('host', d.host, 'host', 'Whose it is', host), gaps.host ?? room(6, 9, 13)), filled(d.title) && after(on('title', d.title, 'title', 'What it is', title), gaps.title ?? room(13, 19, 27)), after(on('worth', d.worth, head, 'What it is worth', worth), gaps.worth ?? room(9, 14, 20)), filled(d.more) && on('more', d.more, 'line', 'What it is for', soft)].filter(Boolean)
  return Stack(all.map((one, i) => (i === all.length - 1 ? after(one, 0) : one)))
}
/** How it is used, and how to reach them. */
export function Small(d, { align = 'left', ink = 'soft', label = 'accentWord' } = {}) {
  const all = [filled(d.notes) && w('notes', d.notes, 'smallX', { align, color: ink, part: 'How to use it' }), filled(d.reach) && w('reach', d.reach, 'smallX', { align, color: label, quiet: 'quiet', part: 'How to reach us' })].filter(Boolean)
  return all.length ? Stack(all.map((one, i) => after(one, i === all.length - 1 ? 0 : room(8.6, 9.8, 12.5)))) : null
}
/** Two loops, two tails and the knot, round the middle [x, y]; s: how far a loop reaches. */
export const bow = (p, x, y, s) => { const g = (d, tone) => path(d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, a, b) => `${(x + Number(a) * s).toFixed(1)} ${(y + Number(b) * s).toFixed(1)}`), p.fill(tone))
  return g('M-0.05 0.05L-0.62 0.98L-0.4 0.93L-0.27 1.12L0.06 0.1Z', 'fold') + g('M0.05 0.05L0.62 0.98L0.4 0.93L0.27 1.12L-0.06 0.1Z', 'fold')
    + g('M0 0C-0.3 -0.62 -0.98 -0.72 -1.02 -0.24C-1.05 0.2 -0.5 0.3 0 0Z', 'accent') + g('M0 0C0.3 -0.62 0.98 -0.72 1.02 -0.24C1.05 0.2 0.5 0.3 0 0Z', 'accent')
    + g('M-0.1 -0.03C-0.36 -0.36 -0.76 -0.44 -0.8 -0.2C-0.82 0.02 -0.46 0.1 -0.1 -0.03Z', 'fold') + g('M0.1 -0.03C0.36 -0.36 0.76 -0.44 0.8 -0.2C0.82 0.02 0.46 0.1 0.1 -0.03Z', 'fold')
    + g('M-0.17 -0.15C-0.08 -0.2 0.08 -0.2 0.17 -0.15C0.2 -0.05 0.2 0.05 0.17 0.15C0.08 0.2 -0.08 0.2 -0.17 0.15C-0.2 0.05 -0.2 -0.05 -0.17 -0.15Z', 'knot') }
/** A present for a voucher that is for no one thing: a box with its lid, its ribbon and the bow. [x, y]: its middle, s: half its width. */
export const present = (p, x, y, s) => rect(x - s, y - s * 0.12, s * 2, s * 1.12, p.fill('main'), s * 0.05) + rect(x - s * 1.12, y - s * 0.42, s * 2.24, s * 0.4, p.fill('lid'), s * 0.05) + rect(x - s * 0.17, y - s * 0.42, s * 0.34, s * 1.42, p.fill('accent')) + bow(p, x, y - s * 0.5, s * 0.72)
