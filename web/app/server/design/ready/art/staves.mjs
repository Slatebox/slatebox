// Five fine lines that wander over the page like a ribbon, with notes sitting on them as lights. Our own drawing: the melody comes from the
// title, so every concert has another one.
import { along, brushes, circle, oval, path, r1, rect, seeded, smooth } from './bold.mjs'

const line = (points, n) => smooth(points.filter((_, i) => i % n === 0 || i === points.length - 1))
/** points: where the middle line goes. gap: [at its start, at its end] between two lines. notes: how many. tones: roles of the note heads. */
export function ribbon(p, points, { gap = [9, 16], wide = 1.3, notes = 14, from = 0.05, to = 0.97, seed = 1, lines = 'staff', tones = ['sun', 'sun', 'sun', 'accent'] }) {
  const N = 240, at = along(points, N), next = seeded(seed), g = (f) => gap[0] + (gap[1] - gap[0]) * f
  const spot = (f, k) => { const [x, y, nx, ny] = at[Math.max(0, Math.min(at.length - 1, Math.round(f * (at.length - 1))))], up = ny > 0 ? -1 : 1; return [x + nx * up * k * g(f), y + ny * up * k * g(f)] }
  const staff = [-2, -1, 0, 1, 2].map((k) => path(line(at.map((_, i) => spot(i / (at.length - 1), k)), 6), p.line(lines, wide))).join('')
  // the melody: small steps, now and then a leap
  let step = 0, out = ''
  const heads = Array.from({ length: notes }, (_, i) => { step = Math.max(-3, Math.min(3, step + [-2, -1, -1, 1, 1, 2, 3][Math.floor(next() * 7)])); return { f: from + ((to - from) * (i + 0.25 + next() * 0.3)) / notes, k: step / 2, tone: tones[Math.floor(next() * tones.length)] } })
  for (let i = 0; i < heads.length; i += 1) {
    const pair = i + 1 < heads.length && next() > 0.55, some = pair ? [heads[i], heads[i + 1]] : [heads[i]], s = g(heads[i].f), up = some.reduce((sum, { k }) => sum + k, 0) <= 0.2 ? 1 : -1, tip = up * Math.max(...some.map(({ k }) => up * k)) + up * 3.2
    const ends = some.map(({ f, k }) => { const [x, y] = spot(f, k), [ax, ay] = spot(f + 0.002, k + 0.5), [bx, by] = spot(f + 0.002, k - 0.5), turn = (Math.atan2(ay - by, ax - bx) * 180) / Math.PI + 90, far = spot(f, tip), side = up * s * 0.56, cos = Math.cos((turn * Math.PI) / 180), sin = Math.sin((turn * Math.PI) / 180); return { x, y, turn, sx: x + cos * side, sy: y + sin * side, ex: far[0] + cos * side, ey: far[1] + sin * side } })
    out += ends.map(({ sx, sy, ex, ey }, n) => path(`M${r1(sx)} ${r1(sy)}L${r1(ex)} ${r1(ey)}`, p.line(some[n].tone, Math.max(1.5, s * 0.12)))).join('')
    if (pair) out += path(`M${r1(ends[0].ex)} ${r1(ends[0].ey)}L${r1(ends[1].ex)} ${r1(ends[1].ey)}`, p.line(some[0].tone, s * 0.42))
    out += ends.map(({ x, y, turn }, n) => oval(x, y, s * 0.66, s * 0.46, p.fill(some[n].tone), turn - 22)).join('')
    if (pair) i += 1
  }
  return staff + out
}
/** The outside of a folded sheet, or a tall page: night, a pale moon, and the ribbon rising from the back over the fold to the front. */
// clear: [x, y, w, h] in shares of it where words stand: no flake falls there
export function evening(p, W, H, { points, moon, seed, winter, clear = [], ...how }) {
  const next = seeded(seed + 5), flakes = winter ? Array.from({ length: Math.round((W * H) / 14000) }, () => { const x = next() * W, y = next() * H * winter, r = (0.8 + next() * 1.6) * (W > H ? W / 1056 : W / 528); return clear.some(([a, b, w, h]) => x > a * W && x < (a + w) * W && y > b * H && y < (b + h) * H) ? '' : circle(x, y, r, p.fill('flake')) }).join('') : ''
  return rect(-1, -1, W + 2, H + 2, p.fill('main')) + (moon ? circle(moon[0], moon[1], moon[2], p.fill('moon')) + circle(moon[0], moon[1], moon[2] * 0.72, p.fill('moon2')) : '') + flakes + ribbon(p, points, { seed, ...how })
}
export { brushes }
