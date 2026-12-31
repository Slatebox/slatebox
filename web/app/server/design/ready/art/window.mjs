// A window cut out of sheets of colored paper that lie on each other, each hole larger than the one under it, with leaves, flakes, fruit or stars
// between the sheets. In the middle there is room for a name.
import { cut } from './bits.mjs'
import { brushes, circle, group, path, r1, rect } from '../../../../imports/api/common/design/lines.mjs'

/** A wavy closed line round x, y: n soft bumps. */
function wavy(x, y, a, b, n, deep, turn) {
  const pts = Array.from({ length: n * 2 }, (_, i) => { const t = (i * Math.PI) / n + turn, k = 1 + (i % 2 ? deep : -deep) * (0.7 + 0.5 * Math.sin(i * 2.4 + turn * 9)); const c = Math.cos(t), s = Math.sin(t), q = (Math.abs(c) ** 2.7 + Math.abs(s) ** 2.7) ** (-1 / 2.7); return [x + a * k * q * c, y + b * k * q * s] })
  const mid = (i) => { const [p, q] = [pts[i % pts.length], pts[(i + 1) % pts.length]]; return [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] }
  return `M${mid(0).map(r1).join(' ')}` + pts.map((_, i) => `Q${pts[(i + 1) % pts.length].map(r1).join(' ')} ${mid(i + 1).map(r1).join(' ')}`).join('') + 'Z'
}
const LEAF = 'M0 0C22 -20 26 -58 0 -92C-26 -58 -22 -20 0 0Z'
const sprig = (p, tone, vein) => cut(p, 'M-2.4 8C-1 -40 2 -90 0 -128L3 -128C6 -88 4 -40 3 8Z', tone, { by: 3 }) + [[-20, -58, 0.62], [-48, 56, 0.6], [-76, -50, 0.52], [-98, 48, 0.46], [-120, 0, 0.44]].map(([y, a, s]) => group(cut(p, LEAF, tone, { by: 5 }) + path('M0 -6V-78', p.line(vein, 2.6, 0.45)), `translate(1 ${y}) rotate(${a}) scale(${s})`)).join('')
const palm = (p, tone, vein) => cut(p, `M0 6C-30 -14 -46 -50 -40 -84L-26 -62L-24 -100L-10 -72L0 -118L10 -72L24 -100L26 -62L40 -84C46 -50 30 -14 0 6Z`, tone, { by: 5 }) + path('M0 0V-88M0 -20L-26 -54M0 -20L26 -54M0 -40L-15 -76M0 -40L15 -76', p.line(vein, 2.4, 0.4))
const bloom = (p, tone, heart) => Array.from({ length: 8 }, (_, i) => group(cut(p, 'M0 -8C16 -16 19 -44 0 -52C-19 -44 -16 -16 0 -8Z', tone, { by: 3 }), `rotate(${i * 45})`)).join('') + cut(p, 'M0 -13A13 13 0 1 1 0 13A13 13 0 1 1 0 -13Z', heart, { by: 3 })
const flake = (p, tone) => { const arm = 'M-3.4 0V-54H3.4V0Z M0 -30L-17 -47L-12 -52L0 -40L12 -52L17 -47Z M0 -14L-11 -25L-7 -30L0 -23L7 -30L11 -25Z'; return Array.from({ length: 6 }, (_, i) => group(cut(p, arm, tone, { by: 3 }), `rotate(${i * 60})`)).join('') + circle(0, 0, 7, p.fill(tone)) }
const fir = (p, tone) => cut(p, 'M0 -120L24 -84H12L34 -50H18L42 -10H6V8H-6V-10H-42L-18 -50H-34L-12 -84H-24Z', tone, { by: 5 })
const star = (p, tone) => cut(p, `M${Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, r = i % 2 ? 21 : 48; return `${r1(r * Math.cos(a))} ${r1(r * Math.sin(a))}` }).join('L')}Z`, tone, { by: 5 })
const moon = (p, tone) => cut(p, 'M22 -46A50 50 0 1 0 44 30A40 40 0 1 1 22 -46Z', tone, { by: 5 })
const cloud = (p, tone) => cut(p, 'M-60 18C-76 18 -78 -8 -56 -10C-54 -34 -22 -40 -12 -24C0 -44 36 -38 36 -12C58 -14 64 18 44 18Z', tone, { by: 5 })
const gourd = (p, tone, stalk) => cut(p, 'M-6 -34L-2 -56L12 -52L8 -34Z', stalk, { by: 3 }) + [[-30, 0.8], [30, 0.8], [-15, 0.95], [15, 0.95], [0, 1]].map(([x, s]) => group(cut(p, 'M0 -38C26 -40 30 34 0 36C-30 34 -26 -40 0 -38Z', tone, { by: 3 }), `translate(${x} 0) scale(1 ${s})`)).join('')
const oak = (p, tone, vein) => cut(p, 'M0 8L-2 -8C-20 0 -34 -8 -28 -22C-46 -26 -46 -46 -30 -48C-42 -62 -30 -78 -16 -72C-18 -92 -6 -102 0 -108C6 -102 18 -92 16 -72C30 -78 42 -62 30 -48C46 -46 46 -26 28 -22C34 -8 20 0 2 -8Z', tone, { by: 5 }) + path('M0 -2V-88M0 -26L-22 -36M0 -26L22 -36M0 -50L-20 -62M0 -50L20 -62', p.line(vein, 2.4, 0.45))
const acorn = (p, tone, cap) => cut(p, 'M-20 -4C-22 26 -6 34 0 44C6 34 22 26 20 -4Z', tone, { by: 3 }) + cut(p, 'M-26 -2C-26 -24 26 -24 26 -2C14 4 -14 4 -26 -2ZM-3 -18L0 -34L6 -33L4 -18Z', cap, { by: 3 })
/** What lies between the sheets, from the lowest to the top one: [sheet, along x, down y (shares), size, turn, drawing]. */
export const BETWEEN = {
  leaves: { says: 'leaves and flowers', theme: 'fern', of: (p) => [[0, 0.115, 0.4, 0.8, 74, sprig(p, 'mid', 'paper')], [0, 0.885, 0.42, 0.8, -74, sprig(p, 'mid', 'paper')], [1, 0.1, 0.72, 0.9, 52, palm(p, 'sun', 'deep')], [1, 0.9, 0.2, 0.86, -128, palm(p, 'sun', 'deep')], [2, 0.075, 0.13, 1.05, 128, sprig(p, 'leaf', 'paper')], [2, 0.925, 0.86, 1.05, -52, sprig(p, 'leaf', 'paper')], [2, 0.93, 0.5, 0.9, -92, palm(p, 'main', 'paper')], [2, 0.07, 0.48, 0.86, 92, palm(p, 'main', 'paper')], [3, 0.12, 0.9, 0.94, 0, bloom(p, 'accent', 'sun')], [3, 0.06, 0.74, 0.6, 20, bloom(p, 'paper', 'sun')], [3, 0.885, 0.1, 0.9, 12, bloom(p, 'accent', 'sun')], [3, 0.945, 0.26, 0.58, 30, bloom(p, 'paper', 'sun')], [3, 0.94, 0.95, 0.5, 0, bloom(p, 'sun', 'accent')], [3, 0.055, 0.06, 0.5, 0, bloom(p, 'sun', 'accent')]] },
  winter: { says: 'snowflakes and fir trees', theme: 'frost', of: (p) => [[0, 0.14, 0.24, 0.56, 0, flake(p, 'mid')], [0, 0.86, 0.3, 0.5, 14, flake(p, 'mid')], [1, 0.115, 0.93, 1, -4, fir(p, 'leaf')], [1, 0.885, 0.95, 0.94, 4, fir(p, 'leaf')], [2, 0.05, 1, 1.5, -3, fir(p, 'main')], [2, 0.95, 1.01, 1.5, 3, fir(p, 'main')], [2, 0.18, 1, 0.76, 0, fir(p, 'main')], [2, 0.82, 1, 0.7, 0, fir(p, 'main')], [3, 0.08, 0.16, 0.95, 10, flake(p, 'paper')], [3, 0.93, 0.14, 1.05, 0, flake(p, 'paper')], [3, 0.055, 0.46, 0.5, 20, flake(p, 'paper')], [3, 0.95, 0.46, 0.46, 0, flake(p, 'paper')], [3, 0.2, 0.06, 0.4, 0, flake(p, 'paper')], [3, 0.8, 0.07, 0.36, 10, flake(p, 'paper')]] },
  harvest: { says: 'pumpkins, oak leaves and acorns', theme: 'october', of: (p) => [[0, 0.12, 0.36, 0.8, 80, oak(p, 'mid', 'paper')], [0, 0.88, 0.4, 0.8, -80, oak(p, 'mid', 'paper')], [1, 0.1, 0.16, 0.95, 130, oak(p, 'sun', 'deep')], [1, 0.9, 0.7, 0.9, -60, oak(p, 'sun', 'deep')], [2, 0.925, 0.12, 1.1, -140, oak(p, 'leaf', 'paper')], [2, 0.07, 0.56, 1, 84, oak(p, 'leaf', 'paper')], [3, 0.11, 0.88, 1.25, 0, gourd(p, 'accent', 'leaf')], [3, 0.045, 0.95, 0.8, 0, gourd(p, 'sun', 'leaf')], [3, 0.89, 0.92, 1, 0, gourd(p, 'accent', 'leaf')], [3, 0.95, 0.5, 0.66, -14, acorn(p, 'sun', 'main')], [3, 0.95, 0.96, 0.62, 10, acorn(p, 'sun', 'main')], [3, 0.055, 0.09, 0.7, 160, acorn(p, 'sun', 'main')]] },
  stars: { says: 'stars, a moon and clouds', theme: 'midnight', of: (p) => [[0, 0.15, 0.24, 0.4, 0, star(p, 'mid')], [0, 0.86, 0.74, 0.44, 12, star(p, 'mid')], [1, 0.12, 0.82, 0.9, 0, cloud(p, 'paper')], [1, 0.885, 0.36, 0.76, 0, cloud(p, 'paper')], [2, 0.09, 0.2, 1.06, 0, moon(p, 'sun')], [2, 0.91, 0.9, 1.1, 0, cloud(p, 'paper')], [3, 0.935, 0.16, 0.95, 14, star(p, 'sun')], [3, 0.055, 0.58, 0.6, -8, star(p, 'sun')], [3, 0.955, 0.55, 0.44, 0, star(p, 'accent')], [3, 0.18, 0.07, 0.38, 8, star(p, 'accent')], [3, 0.045, 0.94, 0.5, 20, star(p, 'accent')], [3, 0.8, 0.07, 0.32, 0, star(p, 'sun')]] },
}
/** The window W x H. sheets: the paper from the lowest to the top one. */
export function windowOf(p, W, H, name, sheets) {
  const u = Math.min(W / 816, H / 300), all = BETWEEN[name].of(p), holes = [[0.4, 0.37], [0.43, 0.41], [0.46, 0.448], [0.49, 0.485]]
  return rect(W * 0.04, H * 0.06, W * 0.92, H * 0.88, p.fill('paper')) + holes.map(([a, b], i) => {
    const hole = wavy(W / 2, H / 2, W * a, H * b, 9 + i, 0.022 + i * 0.004, i * 1.3), low = `M-20 -20H${r1(W + 20)}V${r1(H + 30 * u)}H-20Z${hole}`, d = i === 3 ? `M-20 -20H${r1(W + 20)}V${r1(H * 3)}H-20Z${hole}` : low, shadow = `<g transform="translate(${r1(2 * u)} ${r1(7 * u)})">${path(low, `${p.fill('deep', 0.26)} fill-rule="evenodd"`)}</g>`
    return shadow + path(d, `${p.fill(sheets[i])} fill-rule="evenodd"`) + all.filter((x) => x[0] === i).map(([, x, y, s, a, marks]) => group(marks, `translate(${r1(x * W)} ${r1(y * H)}) rotate(${a}) scale(${r1(s * u * 100) / 100})`)).join('')
  }).join('')
}
/** One small thing of the scene, for a card without a picture of its own. */
export const small = (p, name, i) => { const all = BETWEEN[name].of(p); return all[(i * 5 + 3) % all.length][5] }
export { brushes, circle, group, path, r1, rect }
