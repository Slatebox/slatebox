// Patterns for a page that needs no thing, or has none of ours: each a family with a mood, over the words or beside them. In letters
// for colors, as the things are (pen.mjs). → { says, marks, zone }. Pure.
import { box, corners, disc, leaf, line, path, star, times } from './pen.mjs'

const f = (n) => Math.round(n * 10) / 10
/** Where a pattern of square tiles goes: over the words, or beside them on a wide page. */
export function area(W, H, many) {
  const ratio = W / H, side = ratio > 1.15
  const across = side ? (ratio > 2.2 ? 3 : 2) : ratio < 0.45 ? 3 : 5, s = Math.ceil(side ? H / (ratio > 2.2 ? 2 : 4) : W / across), down = side ? Math.ceil(H / s) : ratio < 0.45 && !many ? 3 : many ? 1 : 2
  const x = side ? W - across * s : 0
  return { s, across, down, x, w: across * s, h: down * s, zone: side ? { right: ((across * s) / W) * 100 + 4 } : { top: ((down * s) / H) * 100 + 5 } }
}
const tiled = ({ s, across, down, x }, make) => times(across * down, (i) => `<g transform="translate(${f(x + (i % across) * s)} ${f(Math.floor(i / across) * s)})">${make(i % across, Math.floor(i / across), i, s)}</g>`)
const turned = (s, turn, marks) => `<g transform="rotate(${turn} ${f(s / 2)} ${f(s / 2)})">${marks}</g>`

export const PATTERNS = {
  // calm: scales, row over row
  scales(W, H, { many }) {
    const at = area(W, H, many), n = at.across * 2, step = at.w / n, rows = Math.round(at.h / (step * 0.62)), paints = ['A', 'B', 'C', 'B', 'A', 'L']
    let marks = box(at.x, 0, at.w, at.h - step * 0.6, 'B-')
    for (let row = rows - 1; row >= 0; row -= 1) for (let i = row % 2 ? -1 : 0; i < n; i += 1) {
      const x = at.x + (i + (row % 2 ? 1 : 0.5)) * step, y = row * step * 0.62, half = step / 2, x1 = Math.max(at.x, x - half), paint = paints[(row * 2 + (i % 5 === 3 ? 1 : 0)) % 6]
      if (x1 >= at.x + at.w - 1) continue
      marks += path(`M${f(x - half)} ${f(y)}A${f(half)} ${f(half)} 0 0 0 ${f(x + half)} ${f(y)}Z`, paint) + path(`M${f(x - half * 0.62)} ${f(y)}A${f(half * 0.62)} ${f(half * 0.62)} 0 0 0 ${f(x + half * 0.62)} ${f(y)}Z`, `${paint}${paint === 'C' ? '-' : '+'}`) + path(`M${f(x - half * 0.26)} ${f(y)}A${f(half * 0.26)} ${f(half * 0.26)} 0 0 0 ${f(x + half * 0.26)} ${f(y)}Z`, paint)
    }
    return { says: 'Scales', marks, zone: at.zone }
  },
  // festive: paper thrown in the air, thinner toward the words
  party(W, H, { many, next }) {
    const at = area(W, H, many), n = at.across * 2, step = at.w / n, rows = Math.floor(at.h / step), paints = ['A', 'L', 'C', 'B']
    let marks = ''
    for (let i = 0; i < n * rows; i += 1) {
      const row = Math.floor(i / n), wide = W / H > 1.15, thin = wide ? 0 : (row / rows) * 0.45
      if (next() < thin) continue
      const x = at.x + ((i % n) + 0.3 + next() * 0.4) * step, y = (row + 0.3 + next() * 0.4) * step, r = step * (0.2 + next() * 0.12), paint = paints[(i + row) % 4], turn = Math.round(next() * 360)
      const kind = Math.floor(next() * 5)
      marks += `<g transform="translate(${f(x)} ${f(y)}) rotate(${turn})">${[disc(0, 0, r * 0.8, paint), box(-r, -r * 0.34, r * 2, r * 0.68, paint, r * 0.3), corners(0, 0, r * 1.05, 3, paint), star(0, 0, r * 1.15, r * 0.5, 5, paint), line(`M${f(-r * 1.2)} 0q${f(r * 0.4)} ${f(-r)} ${f(r * 0.8)} 0t${f(r * 0.8)} 0t${f(r * 0.8)} 0`, paint, f(r * 0.36))][kind]}</g>`
    }
    return { says: 'Confetti', marks, zone: at.zone }
  },
  // for children: large plain blocks, a star, a sun, stripes
  blocks(W, H, { many, next }) {
    const at = area(W, H, many), grounds = ['A', 'B', 'L', 'C'], fits = { A: ['C', 'L'], B: ['C', 'A'], L: ['C', 'A'], C: ['A', 'B'] }
    const marks = tiled(at, (col, row, i, s) => {
      const ground = grounds[(col + row * 3) % 4], [one, two] = fits[ground], kind = (i * 2 + row + Math.floor(next() * 2)) % 6
      return box(0, 0, s + 0.6, s + 0.6, ground) + [
        star(s / 2, s * 0.53, s * 0.4, s * 0.17, 5, one),
        times(9, (k) => turned(s, -90 + k * 22.5, box(s / 2 - s * 0.03, s * 0.08, s * 0.06, s * 0.16, one, s * 0.03))) + disc(s / 2, s / 2, s * 0.2, one),
        times(3, (k) => box(0, s * (0.14 + k * 0.29), s + 0.6, s * 0.145, one)),
        path(`M0 ${f(s)}L${f(s / 2)} ${f(s * 0.2)}L${f(s)} ${f(s)}Z`, one) + disc(s * 0.5, s * 0.72, s * 0.11, two),
        disc(s / 2, s / 2, s * 0.38, one) + disc(s / 2, s / 2, s * 0.2, two) + disc(s / 2, s / 2, s * 0.08, ground),
        line(`M${f(s * 0.12)} ${f(s * 0.36)}l${f(s * 0.19)} ${f(-s * 0.16)}l${f(s * 0.19)} ${f(s * 0.16)}l${f(s * 0.19)} ${f(-s * 0.16)}l${f(s * 0.19)} ${f(s * 0.16)}M${f(s * 0.12)} ${f(s * 0.74)}l${f(s * 0.19)} ${f(-s * 0.16)}l${f(s * 0.19)} ${f(s * 0.16)}l${f(s * 0.19)} ${f(-s * 0.16)}l${f(s * 0.19)} ${f(s * 0.16)}`, one, f(s * 0.09)),
      ][kind]
    })
    return { says: 'Building blocks', marks, zone: at.zone }
  },
  // for remembrance and quiet days: leaves, tile by tile, all the same but for one
  leaves(W, H, { many }) {
    const at = area(W, H, many), odd = at.across + Math.floor(at.across / 2)
    const marks = tiled(at, (col, row, i, s) => turned(s, (col + row) % 2 ? 90 : 0, `<g transform="translate(${f(s * 0.1)} ${f(s * 0.9)}) rotate(-45)">${leaf(s * 1.13, s * 0.36, i === odd % (at.across * at.down) ? 'C' : (col + row) % 2 ? 'B' : 'A')}</g>`))
    return { says: 'Leaves', marks, zone: at.zone }
  },
  // plain and modern: quarter rings turned this way and that
  arcs(W, H, { many, next }) {
    const at = area(W, H, many), quarter = (s, r, paint) => path(`M0 0H${f(r)}A${f(r)} ${f(r)} 0 0 1 0 ${f(r)}Z`, paint)
    const marks = tiled(at, (col, row, i, s) => { const [a, b, c] = [['A', 'C', 'B'], ['B', 'A', 'C'], ['C', 'B', 'L'], ['A', 'B', 'L']][(i + row) % 4]; return turned(s, 90 * Math.floor(next() * 4), quarter(s, s, a) + quarter(s, s * 0.72, b) + quarter(s, s * 0.44, c) + quarter(s, s * 0.2, a)) })
    return { says: 'Arcs', marks, zone: at.zone }
  },
  // evening: small stars and one moon
  night(W, H, { many, next }) {
    const at = area(W, H, many), n = at.across * 2, step = at.w / n, rows = Math.floor(at.h / step), moon = { x: at.x + at.w * 0.72, y: at.h * 0.46, r: Math.min(at.w, at.h) * 0.27 }
    let marks = path(`M${f(moon.x + moon.r * 0.25)} ${f(moon.y - moon.r)}A${f(moon.r)} ${f(moon.r)} 0 1 0 ${f(moon.x + moon.r)} ${f(moon.y + moon.r * 0.35)}A${f(moon.r * 0.84)} ${f(moon.r * 0.84)} 0 0 1 ${f(moon.x + moon.r * 0.25)} ${f(moon.y - moon.r)}Z`, 'A')
    for (let i = 0; i < n * rows; i += 1) {
      const x = at.x + ((i % n) + 0.25 + next() * 0.5) * step, y = (Math.floor(i / n) + 0.25 + next() * 0.5) * step, big = next() > 0.62
      if (Math.hypot(x - moon.x, y - moon.y) < moon.r * 1.35 || next() < 0.25) continue
      marks += big ? star(x, y, step * 0.24, step * 0.07, 4, i % 3 ? 'C' : 'L') : disc(x, y, step * 0.05, 'C')
    }
    return { says: 'Night sky', marks, zone: at.zone }
  },
  // calm water: bands of waves along the foot of the page
  tide(W, H, { many }) {
    const high = H * (many ? 0.2 : W > H ? 0.36 : 0.32), n = Math.max(3, Math.round(W / (high * 0.62))), step = W / n
    const band = (y, shift, fill) => path(`M${f(-step + shift)} ${f(y)}${times(n + 2, () => `q${f(step / 4)} ${f(-high * 0.13)} ${f(step / 2)} 0t${f(step / 2)} 0`)}V${H + 2}H${f(-step + shift)}Z`, fill)
    return { says: 'Waves', marks: ['A+', 'A', 'B', 'B-'].map((paint, i) => band(H - high + (i * high) / 4 + high * 0.06, (i % 2) * step * 0.5, paint)).join(''), zone: { bottom: (high / H) * 100 + 5 } }
  },
}
