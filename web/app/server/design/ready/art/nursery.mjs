// A garland of leaves and small flowers, and who sits under it: a rabbit, a bird, a shell, or only flowers. Our own drawings.
import { along, circle, cut, dot, group, leaf, oval, path, polar, r1, rect, scenic, seeded, smooth, taper, twig } from './pens.mjs'
import { mix } from '../lib/theme.mjs'

export const petals = (c) => ({ leaf1: mix(c.main, c.paper, 0.18), leaf2: mix(c.main, c.paper, 0.42), leaf3: mix(c.main, c.paper, 0.62), rose: mix(c.accent, c.paper, 0.36), rose2: mix(c.accent, c.paper, 0.62), butter: mix(c.sun, c.paper, 0.18), fur: mix(mix(c.wood, c.paper, 0.42), c.sun, 0.12), fur2: mix(mix(c.wood, c.paper, 0.2), c.sun, 0.1), cream: mix(c.sun, c.paper, 0.78), mist: mix(c.main, c.paper, 0.8) })
/** A flower seen from above: five round petals, a middle. */
const bloom = (p, x, y, r, tone, next, turn = next() * 72) => group([0, 1, 2, 3, 4].map((i) => { const [a, b] = polar(0, 0, turn + i * 72, r * 0.52); return `<ellipse cx="${r1(a)}" cy="${r1(b)}" rx="${r1(r * 0.52)}" ry="${r1(r * 0.43)}" transform="rotate(${r1(turn + i * 72)} ${r1(a)} ${r1(b)})" ${p.fill(tone)}/>` }).join('') + path([0, 1, 2, 3, 4].map((i) => { const [a, b] = polar(0, 0, turn + i * 72, r * 0.2), [c, d] = polar(0, 0, turn + i * 72, r * 0.62); return cut(a, b, c, d, r * 0.045) }).join(''), p.fill('accent', 0.5)) + circle(0, 0, r * 0.2, p.fill('butter')), `translate(${r1(x)} ${r1(y)})`)
/** A flower from the side on its stalk, for the ground. */
const stalk = (p, x, y, h, lean, tone, s, next) => { const top = [x + lean, y - h]; return path(taper([[x, y], [x + lean * 0.3, y - h * 0.55], top], [2.2 * s, 1.4 * s]), p.fill('leaf1')) + ((a, b) => path(a.up + b.up, p.fill('leaf2')) + path(a.down + b.down, p.fill('leaf1')))(leaf(x + lean * 0.12, y - h * 0.24, -38, h * 0.36, h * 0.09), leaf(x + lean * 0.2, y - h * 0.38, -142, h * 0.33, h * 0.08)) + bloom(p, top[0], top[1], 9.5 * s, tone, next) }
/** The garland: two swags that meet in the middle, hung at the corners. */
function garland(p, W, high, s, next, { swags = 2 } = {}) {
  let back = '', up = '', down = '', stem = '', flowers = ''
  const sw = W / swags
  for (let k = 0; k < swags; k++) {
    const x0 = k * sw, pts = [[x0 - 4, -6], [x0 + sw * 0.24, high * 0.62], [x0 + sw * 0.5, high * 0.78], [x0 + sw * 0.76, high * 0.62], [x0 + sw + 4, -6]], at = along(pts, 34)
    stem += taper(pts, [3 * s, 3 * s])
    at.slice(1, -1).forEach(([x, y, nx, ny], i) => { const a = (Math.atan2(-nx, ny) * 180) / Math.PI, way = i < 16 ? 0 : 180; for (const side of [-1, 1]) { const l = (21 + next() * 11) * s, one = leaf(x, y, a + way + side * (36 + next() * 22), l, l * 0.27, { bend: 0.08 * side }); if (next() < 0.36) back += one.all; else { up += one.up; down += one.down } } })
    for (const [f, r, tone] of [[0.17, 12, 'rose'], [0.3, 9, 'rose2'], [0.42, 13.5, 'rose2'], [0.52, 16, 'rose'], [0.635, 10, 'rose2'], [0.75, 13, 'rose'], [0.87, 9, 'rose2']]) { const [x, y] = at[Math.round(f * 34)]; flowers += bloom(p, x, y + (next() - 0.5) * 8 * s, r * s, tone, next) }
    for (let i = 3; i < 32; i += 4) { const [x, y] = at[i], [a, b] = [x + (next() - 0.5) * 22 * s, y + (8 + next() * 12) * s]; flowers += circle(a, b, (2.3 + next() * 1.4) * s, p.fill('butter')) }
  }
  const mid = swags > 1 ? bloom(p, W / 2, 8 * s, 19 * s, 'rose', next, 18) : ''
  return path(back, p.fill('leaf3')) + path(stem, p.fill('leaf1')) + path(up, p.fill('leaf2')) + path(down, p.fill('leaf1')) + flowers + mid
}
/** Grass and flowers along the foot, higher at the sides. */
function meadow(p, W, H, s, next, room = 0) {
  let far = '', near = '', d = ''
  for (let i = 0; i < 74; i++) { const x = (i / 73) * W * 1.04 - W * 0.02, side = Math.min(1, Math.abs(x - W / 2) / (W * 0.5)), l = (13 + next() * 15 + side * 26) * s, b = (next() - 0.5) * 20 * s; if (i % 2) far += cut(x, H + 4, x + b, H - l * 1.25, 2.6 * s, 4 * s); else near += cut(x, H + 4, x + b, H - l, 3 * s, 5 * s) }
  for (const [f, h, l, tone] of [[0.045, 74, -7, 'rose'], [0.115, 52, 8, 'rose2'], [0.185, 34, -4, 'butter'], [0.82, 36, 5, 'rose2'], [0.89, 58, -8, 'butter'], [0.955, 78, 7, 'rose']]) d += stalk(p, W * f, H + 2, h * s, l * s, tone, s, next)
  return path(far, p.fill('leaf3')) + d + path(near, p.fill('leaf2'))
}
const RABBIT = {
  far: 'M118 62C104 40 98 8 112 -4C126 -2 134 30 136 56Z', ear: 'M132 60C126 34 134 2 150 -6C163 4 162 40 152 64Z', inner: 'M138 54C135 34 141 14 149 8C156 18 154 40 149 56Z',
  body: 'M28 168C16 124 44 88 84 88C100 88 108 86 114 78C112 54 132 42 152 48C176 56 190 74 188 88C186 100 172 104 160 104C160 128 154 148 150 164L152 198C152 206 134 206 130 198L126 184C118 192 110 196 100 198L108 204C112 212 60 212 48 204C36 196 30 182 28 168Z',
  haunch: 'M54 202C36 176 48 138 84 136C112 136 122 164 106 186C100 194 96 198 100 204', tail: [24, 176, 14],
}
const rabbit = (p, x, y, s) => group(circle(...RABBIT.tail, p.fill('cream')) + path(RABBIT.far, p.fill('fur2')) + path(RABBIT.body, p.fill('fur')) + path(RABBIT.ear, p.fill('fur')) + path(RABBIT.inner, p.fill('rose2')) + path('M116 110C126 118 146 116 158 106C160 128 154 148 150 164C140 160 122 140 116 110Z', p.fill('cream', 0.7)) + path(RABBIT.haunch, p.line('fur2', 3.4)) + circle(160, 74, 4.6, p.fill('ink')) + circle(161.6, 72.4, 1.4, p.fill('paper')) + oval(187, 82, 4, 3.2, p.fill('accent')) + circle(166, 90, 7, p.fill('rose', 0.5)) + path('M178 92C186 94 194 92 200 88M178 95C186 98 194 98 200 97', p.line('fur2', 1.3)), `translate(${r1(x - 104 * s)} ${r1(y - 208 * s)}) scale(${r1(s * 100) / 100})`)
const bird = (p, x, y, s) => group(path('M34 118L-22 142L-12 122L-26 116L26 96Z', p.fill('leaf1')) + path('M22 112C20 70 56 40 98 44C104 24 126 12 146 20C162 26 168 42 166 58C164 104 136 140 92 142C54 144 28 134 22 112Z', p.fill('leaf2')) + path('M166 58C164 104 136 140 92 142C76 143 62 141 51 137C98 134 124 108 128 72C140 74 156 70 166 58Z', p.fill('cream')) + path('M40 104C46 76 76 62 104 72C104 104 76 122 40 104Z', p.fill('leaf1')) + path(cut(56, 102, 90, 84, 1.8) + cut(64, 108, 94, 94, 1.6), p.fill('leaf3')) + path('M164 36L186 44L165 51Z', p.fill('butter')) + circle(144, 42, 4.6, p.fill('ink')) + circle(145.6, 40.4, 1.4, p.fill('paper')) + circle(146, 58, 6, p.fill('rose', 0.6)) + path('M84 142L80 168M102 140L102 168M72 170H88M94 170H110', p.line('wood', 3)), `translate(${r1(x - 84 * s)} ${r1(y - 171 * s)}) scale(${r1(s * 100) / 100})`)
/** A scallop shell, its ribs from one point. */
export function shell(p, x, y, s, { a = 'rose2', b = 'rose', line = 'accent' } = {}) {
  const n = 9, from = 200, to = 340, R = 100, pts = (i) => polar(0, 0, from + ((to - from) * i) / n, R * (0.86 + 0.14 * Math.sin(((i / n) * Math.PI)))), step = (to - from) / n
  const fan = Array.from({ length: n }, (_, i) => { const [ax, ay] = pts(i), [bx, by] = pts(i + 1), [cx, cy] = polar(0, 0, from + step * (i + 0.5), R * (1.02 + 0.13 * Math.sin((((i + 0.5) / n) * Math.PI)))); return [`M0 0L${r1(ax)} ${r1(ay)}Q${r1(cx)} ${r1(cy)} ${r1(bx)} ${r1(by)}Z`, i] })
  return group(path('M-26 -6L-34 12Q0 24 34 12L26 -6Z', p.fill(b)) + fan.map(([d, i]) => path(d, p.fill(i % 2 ? b : a))).join('') + path(Array.from({ length: n - 1 }, (_, i) => { const [ax, ay] = polar(0, 0, from + step * (i + 1), 16), [bx, by] = pts(i + 1); return cut(ax, ay, bx * 0.97, by * 0.97, 1.5) }).join(''), p.fill(line, 0.6)) + path('M-52 -54Q0 -84 52 -54M-68 -76Q0 -112 68 -76', p.line('paper', 2.2, 0.65)) + oval(0, -1, 10, 6, p.fill(line, 0.55)), `translate(${r1(x)} ${r1(y)}) scale(${r1(s * 100) / 100})`)
}
const waves = (p, W, H, s) => [[30, 'leaf3', 0], [18, 'leaf2', 20], [6, 'leaf1', 44]].map(([up, tone, off]) => { let d = `M${-60 + off} ${H + 6}V${r1(H - up * s)}`; for (let x = -60 + off; x < W + 60; x += 46 * s) d += `q${r1(11.5 * s)} ${r1(-13 * s)} ${r1(23 * s)} 0t${r1(23 * s)} 0`; return path(`${d}V${H + 6}Z`, p.fill(tone)) }).join('')
const sits = (who) => function draw(p, W, H, { top = 0.2, foot = 0.24 } = {}) {
  const next = seeded(61), s = Math.min(W / 480, H / 640), big = (H * foot) / 214
  return garland(p, W, H * top, s * 1.04, next) + (who === 'shell' ? waves(p, W, H, s) + shell(p, W / 2, H - 20 * s, big * 1.32) : meadow(p, W, H, s, next) + (who === 'rabbit' ? rabbit(p, W / 2, H - 5 * s, big * 0.92) : who === 'bird' ? group(oval(W / 2, H - 2 * s, 74 * s, 17 * s, p.fill('mist')), '') + bird(p, W / 2, H - 14 * s, big * 0.96) : ''))
}
export const SITS = { rabbit: [sits('rabbit'), 'A rabbit in the grass under a garland of leaves and flowers'], bird: [sits('bird'), 'A small bird in the grass under a garland of leaves and flowers'], shell: [sits('shell'), 'A scallop shell over small waves, under a garland'], flowers: [sits('flowers'), 'A garland of leaves above, flowers and grass below'] }
export const nursery = (name, o) => scenic(SITS[name][0], SITS[name][1], { ...o, more: petals })
