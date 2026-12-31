// Covers drawn with lines alone, from a seed: the heights of an unknown land, a ribbon of threads, paths round a sun, currents. The
// lines run over the whole page and grow quiet where the words stand. Our own drawings.
import { circle, dot, path, polar, r1, rect, scenic, seeded } from './pens.mjs'
import { mix } from '../lib/theme.mjs'

export const seedOf = (text) => [...String(text)].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) >>> 0, 7) % 9973
export const inks = (c) => ({ field: c.main, field2: mix(c.main, '#000000', 0.28), linea: mix(c.sun, c.paper, 0.25), lineb: mix(c.main, c.paper, 0.55), linec: mix(c.accent, c.paper, 0.12), glowa: mix(c.main, c.paper, 0.2) })
/** A smooth height at any point: a few round hills and hollows. */
function land(next, n) { const hills = Array.from({ length: n }, () => [next() * 1.9 - 0.05, next() * 1.1 - 0.05, 0.14 + next() * 0.26, (next() < 0.74 ? 1 : -0.8) * (0.5 + next() * 0.8), 0.6 + next() * 0.9, next() * Math.PI]); return (x, y) => hills.reduce((s, [a, b, q, h, e, t]) => { const dx = x - a, dy = y - b, u = dx * Math.cos(t) + dy * Math.sin(t), v = -dx * Math.sin(t) + dy * Math.cos(t); return s + h * Math.exp(-(u * u * e + (v * v) / e) / (q * q)) }, 0.1 * Math.sin(x * 7 + y * 3)) }
/** The line where the land is just `level` high, as smooth paths. */
function levelLine(z, nx, ny, W, H, level) {
  const next = new Map(), px = (k) => { const [i, j, side] = k, a = z[j][i], b = side ? z[j + 1][i] : z[j][i + 1], f = (level - a) / (b - a); return side ? [(i * W) / nx, ((j + f) * H) / ny] : [((i + f) * W) / nx, (j * H) / ny] }, key = (i, j, s) => `${i},${j},${s}`, link = (a, b) => { for (const [p, q] of [[a, b], [b, a]]) { if (!next.has(p)) next.set(p, []); next.get(p).push(q) } }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = z[j][i] > level, b = z[j][i + 1] > level, c = z[j + 1][i + 1] > level, d = z[j + 1][i] > level, on = []
    if (a !== b) on.push(key(i, j, 0)); if (b !== c) on.push(key(i + 1, j, 1)); if (d !== c) on.push(key(i, j + 1, 0)); if (a !== d) on.push(key(i, j, 1))
    if (on.length === 2) link(on[0], on[1]); else if (on.length === 4) { link(on[0], on[1]); link(on[2], on[3]) }
  }
  const seen = new Set(), out = [], walk = (start) => { const line = [start]; seen.add(start); let at = start; for (;;) { const to = next.get(at).find((k) => !seen.has(k)); if (!to) break; seen.add(to); line.push(to); at = to } return [line, next.get(at).includes(start) && line.length > 3] }
  const ends = [...next.keys()].filter((k) => next.get(k).length === 1)
  for (const k of [...ends, ...next.keys()]) if (!seen.has(k)) { const [line, closed] = walk(k), pts = line.map((s) => { const [i, j, side] = s.split(',').map(Number); return px([i, j, side]) }).filter((_, i, all) => i % 2 === 0 || i === all.length - 1); if (pts.length > 4) out.push([pts, closed]) }
  return out.map(([pts, closed]) => { // through the middles of the pieces, each corner a soft bend
    const f = (n) => Math.round(n), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], list = closed ? [...pts, pts[0], pts[1]] : pts; let [cx, cy] = closed ? mid(pts[0], pts[1]) : pts[0], d = `M${f(cx)} ${f(cy)}`; cx = f(cx); cy = f(cy)
    for (let i = 1; i < list.length - 1; i++) { const m = mid(list[i], list[i + 1]), q = [f(list[i][0]), f(list[i][1])], e = [f(m[0]), f(m[1])]; d += `q${q[0] - cx} ${q[1] - cy} ${e[0] - cx} ${e[1] - cy}`; [cx, cy] = e } return d + (closed ? 'Z' : '') })
}
function contour(p, W, H, next) {
  const nx = 96, ny = 54, z0 = land(next, 17), z = Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => z0(((i / nx) * W) / H, j / ny))), flat = z.flat(), lo = Math.min(...flat), hi = Math.max(...flat), n = 31
  let thin = '', thick = '', top = [-9]
  for (let k = 1; k < n; k++) { const d = levelLine(z, nx, ny, W, H, lo + ((hi - lo) * k) / n).join(''); if (k % 5 === 0) thick += d; else thin += d }
  for (let j = 4; j < ny - 4; j++) for (let i = Math.round(nx * 0.58); i < nx - 6; i++) if (z[j][i] > top[0]) top = [z[j][i], (i * W) / nx, (j * H) / ny]
  return path(thin, p.line('lineb', 2.1)) + path(thick, p.line('linea', 3.6)) + path(dot(top[1], top[2], 9), p.fill('linec')) + circle(top[1], top[2], 21, p.line('linec', 3))
}
/** Threads between two curves that cross: each thread a mix of both. */
function ribbon(p, W, H, next) {
  const curve = (y0, up, turn) => { const a = next() * 1.2, b = 0.75 + next() * 0.35; return (f) => H * (y0 + up * Math.sin((f * b + a) * Math.PI * 2) + turn * Math.sin((f * 0.6 + a * 0.7) * Math.PI * 2)) }
  const two = [[curve(0.32, 0.13, 0.1), curve(0.86, 0.12, -0.16), 'lineb', 40, 2.2], [curve(0.7, 0.2, 0.08), curve(0.42, 0.1, 0.18), 'linea', 26, 2.5]]
  return two.map(([a, b, tone, n, wide], k) => { let d = ''; for (let i = 0; i < n; i++) { const t = i / (n - 1), pts = Array.from({ length: 13 }, (_, j) => { const f = -0.03 + (1.06 * j) / 12, s = t + 0.13 * Math.sin((f * 1.6 + k * 0.4) * Math.PI * 2) * (t - 0.5); return [f * W, a(f) + (b(f) - a(f)) * s] }); d += `M${r1(pts[0][0])} ${r1(pts[0][1])}`; for (let j = 0; j < pts.length - 1; j++) { const p0 = pts[Math.max(0, j - 1)], p1 = pts[j], p2 = pts[j + 1], p3 = pts[Math.min(12, j + 2)], g = (u, v) => `${Math.round(u)} ${Math.round(v)}`; d += `C${g(p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6)} ${g(p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6)} ${g(p2[0], p2[1])}` } } return path(d, p.line(tone, wide, k ? 0.95 : 0.9)) }).join('')
}
/** Paths round one light, with small worlds on some of them. */
function orbits(p, W, H, next) {
  const x = W * 0.79, y = H * 0.47, n = 21; let d = '', dash = '', worlds = ''
  for (let i = 0; i < n; i++) { const r = 74 + i * 34 + i * i * 2.6, seg = `M${r1(x - r)} ${y}a${r1(r)} ${r1(r)} 0 1 1 ${r1(2 * r)} 0a${r1(r)} ${r1(r)} 0 1 1 ${r1(-2 * r)} 0`; if (i % 4 === 3) dash += seg; else d += seg
    if (i % 3 === 1) { const [a, b] = polar(x, y, 130 + next() * 280, r), q = 6 + next() * 12; if (b > 24 && b < H - 24 && a < W - 24) worlds += circle(a, b, q + 9, p.fill('field')) + circle(a, b, q, p.fill(i % 2 ? 'linec' : 'linea')) } }
  const ticks = Array.from({ length: 180 }, (_, i) => { const r = 74 + 9 * 34 + 81 * 2.6, [a, b] = polar(x, y, i * 2, r - (i % 15 ? 9 : 20)), [e, f] = polar(x, y, i * 2, r); return `M${Math.round(a)} ${Math.round(b)}L${Math.round(e)} ${Math.round(f)}` }).join('')
  return path(d, p.line('lineb', 2.1)) + path(dash, p.line('linea', 2.6)) + path(ticks, p.line('lineb', 1.5)) + circle(x, y, 40, p.fill('linea')) + worlds
}
/** Lines that start as one and go apart as they climb: what may come of a thing. */
function rise(p, W, H, next) {
  const x0 = W * 0.36, y0 = H * 0.86, n = 30; let thin = '', dots = ''; const f = Math.round
  const line = (i) => { const t = i / (n - 1), end = H * (1.02 - 1.12 * t ** 0.8), m = W * (0.7 + (next() - 0.5) * 0.05); return [`M${f(-W * 0.02)} ${f(H * 0.93 - t * 14)}C${f(W * 0.18)} ${f(H * 0.9 - t * 14)} ${f(x0)} ${f(y0 - t * 34)} ${f(W * 0.5)} ${f(y0 - t * H * 0.17)}S${f(m)} ${f(end + (H * 0.75 - end) * 0.28)} ${f(W * 1.02)} ${f(end)}`, t] }
  for (let i = 0; i < n; i++) if (i !== 23) thin += line(i)[0]
  const grid = Array.from({ length: 24 }, (_, i) => Array.from({ length: 13 }, (_, j) => dot((W * (i + 0.5)) / 24, (H * (j + 0.5)) / 13, 1.7)).join('')).join('')
  const main = line(23)[0]
  return path(grid, p.fill('lineb', 0.5)) + path(thin, p.line('lineb', 2.2)) + path(main, p.line('linea', 6)) + dots
}
const DRAWN = { contour: [contour, 'Contour lines of a mountain land'], ribbon: [ribbon, 'A ribbon of fine threads that cross'], orbits: [orbits, 'Circles round a sun with small planets'], rise: [rise, 'Fine lines that climb and go apart'] }
/** calm: how far the quiet field for the words reaches from the left, in shares of the width. */
export const linesOf = (scene, seed, { calm = 0.5, ...o } = {}) => scenic((p, W, H) => `<defs><linearGradient id="calm" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0.05"/><stop offset="${r1(calm * 80) / 100}" stop-color="#fff" stop-opacity="0.09"/><stop offset="${r1((calm + 0.12) * 100) / 100}" stop-color="#fff" stop-opacity="1"/></linearGradient><mask id="calmly" maskUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="url(#calm)"/></mask><radialGradient id="warm" cx="0.86" cy="0.3" r="0.8">${p.stop('glowa', 0, 0.7)}${p.stop('glowa', 1, 0)}</radialGradient></defs>` + rect(0, 0, W, H, p.fill('field')) + `<rect width="${W}" height="${H}" fill="url(#warm)"/><g mask="url(#calmly)">${DRAWN[scene][0](p, W, H, seeded(seed))}</g>`, DRAWN[scene][1], { ...o, more: inks })
