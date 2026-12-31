// Patterns of the seventies in the page's own colors: round daisies, rainbows row over row, stripes that sway.
import { brushes, circle, path, polar, r1, rect, smooth } from './bold.mjs'
const daisy = (p, x, y, r, tone, heart, turn = 0) => Array.from({ length: 8 }, (_, i) => { const [a, b] = polar(x, y, i * 45 + turn, r * 0.6); return circle(a, b, r * 0.34, p.fill(tone)) }).join('') + circle(x, y, r * 0.44, p.fill(tone)) + circle(x, y, r * 0.3, p.fill(heart))
export const GROOVY = {
  daisy: { says: 'Round daisies', ground: 'accent', draw(p, w, h, s = 1) {
    const step = 118 * s, tones = [['paper', 'sun'], ['sun', 'main'], ['paper', 'accent'], ['main', 'sun']]; let out = rect(-1, -1, w + 2, h + 2, p.fill('accent'))
    for (let r = -1; r * step * 0.5 < h + step; r++) for (let q = -1; q * step < w + step; q++) { const x = (q + (r % 2 ? 0.5 : 0)) * step + step * 0.32, y = r * step * 0.5 + step * 0.16, [tone, heart] = tones[(((q * 3 + r * 2) % 4) + 4) % 4]; out += daisy(p, x, y, step * 0.4, tone, heart, (q + r) * 11) }
    return out
  } },
  rainbow: { says: 'Rainbows, row over row', ground: 'paper', draw(p, w, h, s = 1) {
    const R = 80 * s, tones = ['main', 'accent', 'sun', 'peach', 'accent']; let out = rect(-1, -1, w + 2, h + 2, p.fill('paper'))
    for (let r = 0; (r - 1) * R * 0.92 < h; r++) for (let q = -1; q * 2 * R < w + 2 * R; q++) { const x = q * 2 * R + (r % 2 ? R : 0), y = r * R * 0.92 + R * 0.3; tones.forEach((tone, i) => { const k = R * (0.985 - i * 0.2); out += path(`M${r1(x - k)} ${r1(y + R * 0.95)}V${r1(y)}A${r1(k)} ${r1(k)} 0 0 1 ${r1(x + k)} ${r1(y)}V${r1(y + R * 0.95)}Z`, p.fill(tone)) }) }
    return out
  } },
  sway: { says: 'Stripes that sway', ground: 'sun', draw(p, w, h, s = 1) {
    const tones = ['accent', 'sun', 'paper', 'main', 'peach'], band = 30 * s; let out = rect(-1, -1, w + 2, h + 2, p.fill('sun'))
    for (let i = Math.ceil((w + 160 * s) / band); i > -6; i--) { const line = (x) => { let d = `M-90 -10L-90 ${h + 10}`; const pts = []; for (let k = 0; k <= 12; k++) { const y = -20 + ((h + 40) * k) / 12; pts.push([x + Math.sin((k / 12) * Math.PI * 3.4) * 46 * s, y]) } d = smooth(pts); return `${d}L-200 ${r1(h + 20)}L-200 -20Z` }; out += path(line(i * band), p.fill(tones[((i % 5) + 5) % 5])) }
    return out
  } },
}
/** A field for words with a scalloped edge, two tones. */
export function scallop(p, x, y, rx, ry, n, fill, line) {
  const ring = (k) => { let d = ''; for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, X = x + Math.cos(a) * rx * k, Y = y + Math.sin(a) * ry * k; if (!i) d = `M${r1(X)} ${r1(Y)}`; else { const b = ((i - 1) / n) * Math.PI * 2, L = Math.hypot(X - (x + Math.cos(b) * rx * k), Y - (y + Math.sin(b) * ry * k)); d += `A${r1(L * 0.56)} ${r1(L * 0.56)} 0 0 1 ${r1(X)} ${r1(Y)}` } } return `${d}Z` }
  return path(ring(1.05), p.fill(line)) + path(ring(1), p.fill(fill)) + path(ring(0.925), p.line(line, rx * 0.012))
}
export { daisy, brushes, rect }
