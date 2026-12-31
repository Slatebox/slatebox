// The fair, the market and the sale table, drawn in the page's few print colors: a big top with a wheel behind it, stalls with
// striped awnings, a table of odds and ends.
import { along, brushes, circle, known, oval, path, polar, r1, rect, smooth, thingMarks } from './bold.mjs'

/** Flags on a rope from a to b that hangs by sag. */
export function bunting(p, [x1, y1], [x2, y2], sag, n, size, tones = ['accent', 'sun', 'main']) {
  const pts = [[x1, y1], [(x1 + x2) / 2, (y1 + y2) / 2 + sag], [x2, y2]], all = along(pts, n * 2); let out = path(smooth(pts), p.line('main', size * 0.07))
  for (let i = 1; i < n * 2; i += 2) { const [x, y] = all[i], a = all[i - 1], b = all[i + 1], t = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI; out += `<g transform="translate(${r1(x)} ${r1(y)}) rotate(${r1(t)})">${path(`M${r1(-size * 0.42)} 0H${r1(size * 0.42)}L0 ${r1(size)}Z`, p.fill(tones[((i - 1) / 2) % tones.length]))}</g>` }
  return out
}
const flag = (p, x, y, s, tone) => path(`M${r1(x)} ${r1(y)}V${r1(y - 30 * s)}`, p.line('main', 2.4 * s)) + path(`M${r1(x)} ${r1(y - 30 * s)}Q${r1(x + 11 * s)} ${r1(y - 33 * s)} ${r1(x + 26 * s)} ${r1(y - 24 * s)}Q${r1(x + 11 * s)} ${r1(y - 18 * s)} ${r1(x)} ${r1(y - 16 * s)}Z`, p.fill(tone))
/** A big top standing on y, w wide. */
function tent(p, x, y, w, h, [a, b]) {
  const eave = y - h * 0.46, top = y - h, n = 11; let out = ''
  // walls in stripes, the roof in wedges that meet at the top, a scalloped edge between them
  for (let i = 0; i < n; i++) out += rect(x - w * 0.43 + (w * 0.86 * i) / n, eave, (w * 0.86) / n + 0.5, y - eave, p.fill(i % 2 ? a : b))
  for (let i = 0; i < n; i++) { const l = x - w / 2 + (w * i) / n, r = l + w / n; out += path(`M${r1(x - 3)} ${r1(top)}Q${r1(x + (l - x) * 0.42)} ${r1(eave - h * 0.16)} ${r1(l)} ${r1(eave)}H${r1(r + 0.4)}Q${r1(x + (r - x) * 0.42)} ${r1(eave - h * 0.16)} ${r1(x + 3)} ${r1(top)}Z`, p.fill(i % 2 ? b : a)) + path(`M${r1(l)} ${r1(eave - 0.5)}H${r1(r + 0.4)}A${r1(w / n / 2)} ${r1(w / n / 2)} 0 0 1 ${r1(l)} ${r1(eave - 0.5)}Z`, p.fill(i % 2 ? a : b)) }
  out += path(`M${r1(x - w * 0.115)} ${r1(y)}C${r1(x - w * 0.1)} ${r1(y - h * 0.18)} ${r1(x - w * 0.04)} ${r1(y - h * 0.3)} ${r1(x)} ${r1(y - h * 0.36)}C${r1(x + w * 0.04)} ${r1(y - h * 0.3)} ${r1(x + w * 0.1)} ${r1(y - h * 0.18)} ${r1(x + w * 0.115)} ${r1(y)}Z`, p.fill('main'))
  return out + flag(p, x, top + 2, h / 150, 'sun')
}
/** A wheel with cabins, its feet on y. */
function wheel(p, x, y, r) {
  const cy = y - r * 1.2, n = 12, tones = ['accent', 'sun', 'main']; let out = path(`M${r1(x)} ${r1(cy)}L${r1(x - r * 0.46)} ${r1(y)}M${r1(x)} ${r1(cy)}L${r1(x + r * 0.46)} ${r1(y)}`, p.line('main', r * 0.05)) + circle(x, cy, r, p.line('main', r * 0.034)) + circle(x, cy, r * 0.84, p.line('main', r * 0.018))
  let spokes = ''; for (let i = 0; i < n; i++) { const a = (360 / n) * i + 8, e = polar(x, cy, a, r); spokes += `M${r1(x)} ${r1(cy)}L${r1(e[0])} ${r1(e[1])}` } out += path(spokes, p.line('main', r * 0.014))
  for (let i = 0; i < n; i++) { const [a, b] = polar(x, cy, (360 / n) * i + 8, r), s = r * 0.115; out += path(`M${r1(a - s)} ${r1(b + s * 0.7)}H${r1(a + s)}L${r1(a + s * 0.72)} ${r1(b + s * 2)}H${r1(a - s * 0.72)}Z`, p.fill(tones[i % 3])) + path(`M${r1(a - s * 1.15)} ${r1(b + s * 0.35)}Q${r1(a)} ${r1(b - s * 0.7)} ${r1(a + s * 1.15)} ${r1(b + s * 0.35)}Z`, p.fill(tones[(i + 1) % 3])) + path(`M${r1(a - s * 0.86)} ${r1(b + s * 0.3)}V${r1(b + s * 0.9)}M${r1(a + s * 0.86)} ${r1(b + s * 0.3)}V${r1(b + s * 0.9)}`, p.line('main', r * 0.012)) }
  return out + circle(x, cy, r * 0.11, p.fill('sun')) + circle(x, cy, r * 0.045, p.fill('main'))
}
/** A stall: posts, a striped awning, a counter with crates of round fruit. */
function stall(p, x, y, w, h, [a, b], goods, n = 7) {
  const roof = y - h, edge = y - h * 0.66; let out = rect(x - w * 0.44, edge, w * 0.03, y - edge, p.fill('main')) + rect(x + w * 0.41, edge, w * 0.03, y - edge, p.fill('main'))
  const counter = y - h * 0.3
  goods.forEach((tone, k) => { const cw = (w * 0.76) / goods.length, cx = x - w * 0.38 + cw * k; for (let i = 0; i < 4; i++) out += circle(cx + cw * (0.17 + i * 0.22), counter - h * 0.065, cw * 0.125, p.fill(tone)); for (let i = 0; i < 3; i++) out += circle(cx + cw * (0.28 + i * 0.22), counter - h * 0.125, cw * 0.125, p.fill(tone)); out += rect(cx + cw * 0.03, counter - h * 0.055, cw * 0.94, h * 0.06, p.fill('wood')) })
  out += rect(x - w * 0.46, counter, w * 0.92, y - counter, p.fill(a)) + rect(x - w * 0.48, counter - h * 0.012, w * 0.96, h * 0.04, p.fill('main'))
  for (let i = 0; i < 5; i++) out += path(`M${r1(x - w * 0.36 + i * w * 0.18)} ${r1(counter + h * 0.09)}V${r1(y - h * 0.05)}`, p.line(b, w * 0.014))
  for (let i = 0; i < n; i++) { const l = x - w * 0.42 + (w * 0.84 * i) / n, r = l + (w * 0.84) / n, L = x - w / 2 + (w * i) / n, R = L + w / n; out += path(`M${r1(l)} ${r1(roof)}H${r1(r + 0.4)}L${r1(R + 0.4)} ${r1(edge)}A${r1(w / n / 2)} ${r1(w / n / 2)} 0 0 1 ${r1(L)} ${r1(edge)}Z`, p.fill(i % 2 ? b : a)) }
  out += rect(x - w * 0.43, roof - h * 0.02, w * 0.86, h * 0.036, p.fill('main'), h * 0.018)
  return out
}
/** The light behind: a round sun that sets on the ground line. */
const glow = (p, x, y, up, r) => { const cy = y - up, half = Math.sqrt(r * r - up * up); return path(`M${r1(x - half)} ${r1(y)}A${r1(r)} ${r1(r)} 0 1 1 ${r1(x + half)} ${r1(y)}Z`, p.fill('glow')) }
const ground = (p, w, h, y) => rect(-1, y, w + 2, Math.min(h - y + 2, w * 0.03), p.fill('main'))
export const FAIRS = {
  fair: { says: 'A big top, a wheel and stalls', draw(p, w, h) { const y = h * 0.93, s = Math.min(h / 326, w / 760); return glow(p, w * 0.5, y, 90 * s, 172 * s) + wheel(p, w * 0.8, y, 112 * s) + wheel(p, w * 0.1, y, 64 * s) + tent(p, w * 0.45, y, 300 * s, 268 * s, ['accent', 'paper']) + tent(p, w * 0.215, y, 150 * s, 132 * s, ['sun', 'accent']) + stall(p, w * 0.655, y, 118 * s, 104 * s, ['sun', 'main'], ['accent', 'paper']) + ground(p, w, h, y) } },
  market: { says: 'Market stalls with striped awnings', draw(p, w, h) { const y = h * 0.93, s = Math.min(h / 300, w / 700); return glow(p, w * 0.5, y, 80 * s, 184 * s) + stall(p, w * 0.17, y, 232 * s, 210 * s, ['sun', 'accent'], ['accent', 'leaf', 'sun']) + stall(p, w * 0.83, y, 232 * s, 210 * s, ['main', 'sun'], ['sun', 'accent', 'leaf']) + stall(p, w * 0.5, y, 290 * s, 258 * s, ['accent', 'paper'], ['leaf', 'sun', 'accent']) + ground(p, w, h, y) } },
  bake: { says: 'A stall with bread and cakes', draw(p, w, h, c, names) {
    const y = h * 0.93, s = Math.min(h / 300, w / 660), W = 560 * s, H = 268 * s, counter = y - H * 0.3 - H * 0.012, some = names?.filter(known).length >= 3 ? names.filter(known) : ['bread', 'cake', 'cupcake', 'croissant'], each = (W * 0.78) / Math.min(5, some.length)
    let out = glow(p, w * 0.5, y, 80 * s, 184 * s) + stall(p, w * 0.5, y, W, H, ['accent', 'paper'], [], 11)
    some.slice(0, 5).forEach((name, i) => { const hi = [70, 88, 76, 60, 78][i] * s, wi = each * 0.94; out += thingMarks(name, [w * 0.5 - W * 0.39 + each * (i + 0.5) - wi / 2, counter - hi, wi, hi], c, { on: 'paper', pad: 0.01, stand: 'floor' }) })
    return out + ground(p, w, h, y)
  } },
  sale: { says: 'A table of odds and ends', draw(p, w, h, c, names) {
    const y = h * 0.93, s = Math.min(h / 300, w / 660), table = y - 92 * s, some = names?.filter(known).length >= 3 ? names.filter(known) : ['teapot', 'lamp', 'books', 'record', 'camera'], on = 'glow', each = (w * 0.74) / some.length; let out = glow(p, w * 0.5, y, 84 * s, 182 * s)
    some.slice(0, 6).forEach((name, i) => { const hi = [118, 176, 104, 120, 96, 130][i] * s, wi = Math.min(each * 1.12, hi * 1.3); out += thingMarks(name, [w * 0.13 + each * (i + 0.5) - wi / 2, table - hi, wi, hi], c, { on, pad: 0.01, stand: 'floor', turned: i % 2 === 1 }) })
    out += thingMarks('chair', [w * 0.005, y - 176 * s, 118 * s, 176 * s], c, { on: 'paper', pad: 0.01, stand: 'floor' }) + thingMarks('bike', [w * 0.985 - 176 * s, y - 122 * s, 176 * s, 122 * s], c, { on: 'paper', pad: 0.01, stand: 'floor', turned: true })
    // the cloth over the table, in checks
    const l = w * 0.15, r = w * 0.8, n = 14, cw = (r - l) / n; out += rect(l, table, r - l, y - table, p.fill('accent')); for (let i = 0; i < n; i += 2) out += rect(l + i * cw, table, cw, y - table, p.fill('paper', 0.32)); for (let k = 0; k < 2; k++) out += rect(l, table + (k * 2 + 0.6) * cw * 0.72, r - l, cw * 0.72, p.fill('paper', 0.32))
    return out + rect(l - 5 * s, table - 3 * s, r - l + 10 * s, 9 * s, p.fill('main')) + ground(p, w, h, y)
  } },
}
/** A printed border: a heavy line, a row of dots, a fine line, a star in each corner. */
export function border(p, w, h, m, u) {
  const l = m, t = m, r = w - m, b = h - m, g = 11 * u; let dots = ''
  const nx = Math.round((r - l - 60 * u) / (13 * u)), ny = Math.round((b - t - 60 * u) / (13 * u))
  for (let i = 0; i <= nx; i++) { const x = l + 30 * u + ((r - l - 60 * u) * i) / nx; dots += `M${r1(x)} ${r1(t + g)}l0.1 0M${r1(x)} ${r1(b - g)}l0.1 0` } for (let i = 0; i <= ny; i++) { const y = t + 30 * u + ((b - t - 60 * u) * i) / ny; dots += `M${r1(l + g)} ${r1(y)}l0.1 0M${r1(r - g)} ${r1(y)}l0.1 0` }
  const star = (x, y) => `M${Array.from({ length: 10 }, (_, i) => polar(x, y, -90 + i * 36, (i % 2 ? 4 : 10) * u).map(r1).join(' ')).join('L')}Z`
  return rect(l, t, r - l, b - t, p.line('main', 4.5 * u)) + rect(l + 2 * g, t + 2 * g, r - l - 4 * g, b - t - 4 * g, p.line('main', 1.5 * u)) + path(dots, p.line('accent', 5 * u)) + path([[l, t], [r, t], [l, b], [r, b]].map(([x, y]) => star(x + (x === l ? g : -g), y + (y === t ? g : -g))).join(''), p.fill('main'))
}
/** Small stars and lines on both sides of a middle: what stands between two parts. */
export const divider = (p, w, h) => { const y = h / 2, star = (x, r) => `M${Array.from({ length: 10 }, (_, i) => polar(x, y, -90 + i * 36, i % 2 ? r * 0.42 : r).map(r1).join(' ')).join('L')}Z`; return path([-1, 0, 1].map((k) => star(w / 2 + k * h * 1.5, k ? h * 0.36 : h * 0.5)).join(''), p.fill('accent')) + rect(0, y - 1, w / 2 - h * 2.5, 2, p.fill('main')) + rect(w / 2 + h * 2.5, y - 1, w / 2 - h * 2.5, 2, p.fill('main')) }
export { brushes }
