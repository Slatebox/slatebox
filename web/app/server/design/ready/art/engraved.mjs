// Pictures for a printed page of news: one drawn thing, or a small town at sunrise, in ink and gray lines like an old engraving.
import { circle, draw, group, known, mix, path, polar, r1, rect, screen, seeded, thingMarks, thingSays, thingShape, withColors, brushes } from './bold.mjs'

const GRAY = { main: 'ink', second: 'gray2', loud: 'gray1', words: 'ink', page: 'paper' }
const grays = (color) => ({ gray1: mix(color.ink, color.paper, 0.66), gray2: mix(color.ink, color.paper, 0.4), gray3: mix(color.ink, color.paper, 0.82) })
const soft = (a, b, v) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t) }

/** A small town: roofs, windows, trees, the sun coming up behind it. Its foot on the box's foot, w x h. */
function town(p, w, h) {
  const next = seeded(11), base = h * 0.9, s = Math.min(w / 560, h / 300)
  const house = (x, wide, high, roof, tone, face) => {
    const y = base - high, W = wide
    let out = rect(x, y, W, high + 2, p.fill(tone))
    if (roof === 'gable') out += path(`M${r1(x - 5 * s)} ${r1(y + 1)}L${r1(x + W / 2)} ${r1(y - W * 0.5)}L${r1(x + W + 5 * s)} ${r1(y + 1)}Z`, p.fill('ink'))
    if (roof === 'hip') out += path(`M${r1(x - 5 * s)} ${r1(y + 1)}L${r1(x + W * 0.22)} ${r1(y - W * 0.28)}H${r1(x + W * 0.78)}L${r1(x + W + 5 * s)} ${r1(y + 1)}Z`, p.fill('ink'))
    if (roof === 'flat') out += rect(x - 3 * s, y - 6 * s, W + 6 * s, 8 * s, p.fill('ink'))
    if (roof !== 'flat') out += rect(x + W * 0.7, y - W * 0.42, 9 * s, W * 0.36, p.fill('ink'))
    const cols = Math.max(2, Math.round(W / (22 * s))), rows = Math.max(1, Math.floor((high - 20 * s) / (30 * s))), gap = W / cols
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) out += rect(x + gap * (q + 0.5) - 4.6 * s, y + 13 * s + r * 29 * s, 9.2 * s, 14 * s, p.fill(next() > 0.3 ? face : tone === 'ink' ? 'gray2' : 'ink'))
    return out + rect(x + W / 2 - 5.5 * s, base - 16 * s, 11 * s, 18 * s, p.fill(tone === 'ink' ? 'gray1' : 'ink'))
  }
  const tree = (x, r, high) => rect(x - 1.8 * s, base - high, 3.6 * s, high, p.fill('ink')) + circle(x, base - high, r, p.fill('ink')) + circle(x - r * 0.7, base - high + r * 0.5, r * 0.66, p.fill('ink')) + circle(x + r * 0.75, base - high + r * 0.42, r * 0.6, p.fill('ink')) + circle(x - r * 0.3, base - high - r * 0.36, r * 0.16, p.fill('paper')) + circle(x + r * 0.34, base - high - r * 0.02, r * 0.13, p.fill('paper')) + circle(x - r * 0.75, base - high + r * 0.42, r * 0.12, p.fill('paper'))
  let out = '', x = -14 * s, i = 0
  const kinds = [[64, 74, 'gable', 'gray2', 'paper'], [86, 122, 'flat', 'ink', 'gray3'], [58, 62, 'gable', 'paper', 'ink'], [70, 96, 'hip', 'gray1', 'ink'], [52, 146, 'flat', 'gray2', 'paper'], [76, 66, 'gable', 'ink', 'paper'], [92, 108, 'hip', 'paper', 'ink'], [60, 82, 'gable', 'gray1', 'ink'], [66, 130, 'flat', 'ink', 'gray3']]
  while (x < w) { const [wide, high, roof, tone, face] = kinds[i % kinds.length]; out += house(x, wide * s, high * s, roof, tone, tone === face ? 'gray2' : face); x += wide * s + (i % 3 === 1 ? 26 * s : 7 * s); if (i % 3 === 1) out += tree(x - 15 * s, 12 * s, 40 * s); i += 1 }
  // the street, a fence of light on it
  out += rect(-2, base, w + 4, h - base + 2, p.fill('ink')); for (let k = 0; k < 26; k++) out += rect(next() * w, base + 5 * s + next() * (h - base - 8 * s), (14 + next() * 40) * s, 1.5 * s, p.fill('paper'))
  return out
}
/** Fine light lines over the thing, half a line below the dark ones: they are only seen on its gray, as if it were cut too. */
const cuts = (p, name, w, h, pitch) => { const one = thingShape(name), k = Math.min((w * 0.82) / one.w, (h * 0.82) / one.h), half = (one.w * k) / 2 + 4; let d = ''; for (let y = pitch; y < h * 0.9; y += pitch) d += `M${r1(w / 2 - half)} ${r1(y)}h${r1(half * 2)}`; return path(d, p.line('paper', Math.max(0.5, pitch * 0.16), 0.62)) }
/** The picture of a story: a thing of ours on lines that go round it, or the town. */
export function engraving(id, name, box, c0, { small = false, part = 'Picture' } = {}) {
  const c = withColors(c0, grays), p = brushes(c.color), [, , w, h] = box, is = known(name)
  const cx = w * 0.5, cy = is ? h * 0.52 : h * 0.86, far = Math.hypot(w / 2, h / 2), rays = is ? 28 : 36, pitch = small ? 3.4 : 4.2, u = c.u
  const dark = (x, y) => {
    // small ones: a plain sky that grows darker upward, and a floor; the rays stay with the lead picture
    if (is && small) { const near = soft(h * 0.34, h * 0.72, Math.hypot((x - cx) * 0.62, y - cy)); return y > h * 0.8 ? 0.5 : 0.06 + near * (0.16 + 0.4 * (1 - y / h)) }
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy), turn = (Math.atan2(dy, dx) / (Math.PI * 2)) * rays, ray = Math.abs((((turn % 1) + 1) % 1) - 0.5) * 2
    if (is) { const glow = soft(h * 0.42, h * 0.56, d), ground = small ? 0 : soft(h * 0.8, h * 0.86, y) * 0.4; return 0.05 + glow * (0.2 + 0.5 * soft(0.3, 0.7, ray)) * (0.75 + 0.35 * (d / far)) + ground }
    return d < h * 0.3 ? 0.02 : 0.1 + 0.52 * soft(0.34, 0.66, ray) * soft(h * 0.3, h * 0.36, d) + 0.22 * soft(h * 0.5, 0, y)
  }
  let marks = rect(-1, -1, w + 2, h + 2, p.fill('paper')) + screen(p, w, h, dark, { pitch: Math.max(pitch * u, h / 58), step: Math.max(7 * u, w / 64) })
  if (is) marks += thingMarks(name, [0, 0, w, h], c, { on: 'paper', roles: GRAY, pad: small ? 0.1 : 0.09 }) + cuts(p, name, w, h, Math.max(pitch * u, h / 58), small)
  else marks += town(p, w, h)
  return draw(id, is ? thingSays(name) : 'A small town at sunrise', box, marks + rect(0.7 * u, 0.7 * u, w - 1.4 * u, h - 1.4 * u, p.line('ink', 1.4 * u)), c, part)
}
