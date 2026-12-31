// Large plain forms for the first page of a presentation or a report: rings that turn, columns that rise, a field of dots.
import { brushes, circle, path, polar, r1, rect } from './bold.mjs'
const arc = (x, y, r, from, to) => { const [a, b] = [polar(x, y, from, r), polar(x, y, to, r)]; return `M${r1(a[0])} ${r1(a[1])}A${r1(r)} ${r1(r)} 0 ${to - from > 180 ? 1 : 0} 1 ${r1(b[0])} ${r1(b[1])}` }
export const FORMS = {
  rings: { says: 'A road of stripes with two bends', draw(p, w, h) {
    // stripes side by side: over the first bend, under the second; what is outside on one is inside on the other
    const r = h * 0.215, band = h * 0.054, x1 = w * 0.4, x2 = x1 + r * 2, top = h * 0.36, low = h * 0.6, tones = ['tint', 'main', 'sun', 'accent', 'main', 'tint'], off = (i) => (i - 2.5) * band
    const road = tones.map((tone, i) => { const a = r - off(i), b = r + off(i), left = x1 - r + off(i), mid = x1 + r - off(i), right = x2 + r + off(i); return path(`M${r1(left)} ${r1(h + 5)}V${r1(top)}A${r1(a)} ${r1(a)} 0 0 1 ${r1(mid)} ${r1(top)}V${r1(low)}A${r1(b)} ${r1(b)} 0 0 0 ${r1(right)} ${r1(low)}V-5`, p.line(tone, band * 1.02).replace(/"round"/g, '"butt"').replace('linejoin="butt"', 'linejoin="round"')) }).join('')
    return road + circle(x2, h * 0.165, h * 0.095, p.fill('sun')) + circle(x1, h * 0.84, h * 0.062, p.fill('accent'))
  } },
  steps: { says: 'Columns that rise', draw(p, w, h) {
    const n = 5, gap = w * 0.018, cw = (w - gap * n) / n, tones = ['tint', 'accent', 'main', 'sun', 'main'], caps = ['tint', 'accent', 'hill2', 'sun', 'main']; let out = ''
    for (let i = 0; i < n; i++) {
      const x = i * (cw + gap) + gap, high = h * (0.26 + i * 0.165), y = h - high, r = cw
      out += path(`M${r1(x)} ${r1(h + 2)}V${r1(y + r)}A${r1(r)} ${r1(r)} 0 0 1 ${r1(x + r)} ${r1(y)}V${r1(h + 2)}Z`, p.fill(tones[i]))
      if (i === 2) out += circle(x + cw / 2, y + cw * 1.45, cw * 0.3, p.fill('sun'))
      if (i === 4) for (let k = 0; k < 7; k++) out += rect(x, y + r * 1.25 + k * cw * 0.34, cw, cw * 0.13, p.fill('accent'))
      if (i === 3) out += path(`M${r1(x)} ${r1(h + 2)}V${r1(h - cw)}A${r1(cw)} ${r1(cw)} 0 0 1 ${r1(x + cw)} ${r1(h + 2)}Z`, p.fill('accent'))
      if (i === 1) out += path(`M${r1(x + cw)} ${r1(h + 2)}V${r1(h - cw)}A${r1(cw)} ${r1(cw)} 0 0 0 ${r1(x)} ${r1(h + 2)}Z`, p.fill('main'))
    }
    return out
  } },
  field: { says: 'A field of dots in two waves', draw(p, w, h) {
    const n = 25, step = w / n; let out = ''
    for (let r = 0; r * step < h; r++) for (let q = 0; q < n; q++) {
      const x = (q + 0.5) * step, y = (r + 0.5) * step, u = x / w, v = y / h, a = Math.sin(u * 5.2 + v * 3.4), b = Math.cos(u * 2.4 - v * 6.1 + 0.6), k = (a + b + 2) / 4, size = step * (0.08 + 0.4 * k) * Math.min(1, u * 2.2 + 0.1)
      out += circle(x, y, size, p.fill(a > 0.72 ? 'accent' : b > 0.7 ? 'sun' : 'main'))
    }
    return out
  } },
}
