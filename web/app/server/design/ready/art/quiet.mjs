// One thing drawn with care on much paper: a twig, a bird on a twig, grasses, a feather. For the cards that say little. Our own drawings.
import { along, circle, cut, drawTwig, group, leaf, oval, path, polar, r1, rect, scenic, seeded, smooth, taper, twig } from './pens.mjs'
import { mix } from '../lib/theme.mjs'

export const hush = (c) => ({ wash: mix(c.sun, c.paper, 0.8), wash2: mix(c.main, c.paper, 0.9), leaf1: mix(c.main, c.paper, 0.18), leaf2: mix(c.main, c.paper, 0.46), leaf3: mix(c.main, c.paper, 0.66), stem: mix(c.main, c.accent, 0.3), berry: mix(c.accent, c.paper, 0.1), berry2: mix(c.accent, c.paper, 0.45), breast: mix(c.accent, c.paper, 0.22), cream: mix(c.sun, c.paper, 0.62), wing: mix(c.main, '#000000', 0.12), eye: '#1d2126' })
/** All in a space 480 x 672, its middle on the page's. */
const DRAWN = {
  // a branch that comes in from the upper right and bends down with its leaves
  branch(p) {
    const next = seeded(17), main = [[500, 26], [404, 66], [300, 100], [206, 164], [142, 262]], off = [[[402, 66], [382, 124], [388, 196]], [[296, 102], [262, 176], [268, 258]], [[330, 90], [270, 72], [214, 78]]]
    const o = { wide: 0.23, open: 44, next, bend: 0.12, fat: 0.4 }, all = [twig(main, { ...o, n: 9, long: [78, 54], stem: [6, 1.6], start: 0.14 }), ...off.map((pts, i) => twig(pts, { ...o, n: 4, long: [64, 46], stem: [3.2, 1.2], start: 0.3 + i * 0.03 }))]
    return all.map((t) => drawTwig(p, t, { stem: 'stem', up: 'leaf2', down: 'leaf1', rib: 'cream', wide: 1.1 })).join('') + [[372, 150], [250, 212], [196, 196], [320, 128]].map(([x, y]) => path(cut(x, y - 20, x, y, 1), p.fill('stem')) + circle(x, y + 6, 7.4, p.fill('berry')) + circle(x - 2.2, y + 3.8, 2, p.fill('cream', 0.8))).join('')
  },
  // a robin's round body on a bare twig
  bird(p, alone = false) {
    const bough = [[-20, 372], [110, 344], [250, 350], [372, 318], [500, 336]], at = along(bough, 60)
    const buds = [[6, -1], [13, 1], [19, -1], [44, 1], [50, -1], [55, 1]].map(([i, s]) => { const [x, y] = at[i], a = s < 0 ? -58 : 52, [ex, ey] = polar(x, y, a, 44), l = leaf(ex, ey, a - s * 6, 34, 9.5), m = leaf(...polar(x, y, a, 20), a + s * 44, 27, 8); return path(taper([[x, y], [(x + ex) / 2, (y + ey) / 2 - 3], [ex, ey]], [3, 1.4]), p.fill('stem')) + path(l.up + m.up, p.fill('leaf2')) + path(l.down + m.down, p.fill('leaf1')) }).join('')
    if (alone) return path(taper(bough, [9, 7.4, 5.6, 4, 2.4]), p.fill('stem')) + buds
    const body = 'M176 246C172 208 200 184 224 162C240 147 264 142 282 150C300 158 307 174 305 192C308 200 308 206 306 214C300 272 270 318 222 324C190 326 178 290 176 246Z'
    return path(taper(bough, [9, 7.4, 5.6, 4, 2.4]), p.fill('stem')) + buds + `<defs><clipPath id="robin"><path d="${body}"/></clipPath></defs>` + path('M190 296L122 384L150 392L222 318Z', p.fill('wing')) + path('M196 300L140 389L150 392L222 318Z', p.fill('leaf1')) + path(body, p.fill('cream')) + `<g clip-path="url(#robin)">${path('M160 130H262C262 176 232 196 214 224C196 250 192 300 214 330H150Z', p.fill('leaf1')) + path('M262 172C284 164 306 172 316 196C312 238 284 268 252 266C226 262 214 240 226 214C236 196 250 190 262 172Z', p.fill('breast'))}</g>` + path('M178 226C206 214 238 224 244 246C246 276 220 306 184 318C168 286 168 252 178 226Z', p.fill('wing')) + path(cut(188, 296, 232, 262, 2.2, 3) + cut(184, 278, 232, 246, 2.2, 3) + cut(184, 308, 220, 288, 2, 3), p.fill('leaf3')) + path('M302 172L330 184L302 192Z', p.fill('stem')) + circle(279, 176, 6, p.fill('eye')) + circle(281, 174, 1.9, p.fill('cream')) + path('M224 320L220 350M246 314L250 346M212 351h15M242 347h15', p.line('stem', 3.6))
  },
  // grasses with their seeds, all bent one way
  grass(p) {
    const next = seeded(6); const blade = (x0, x1, y1, w) => path(taper([[x0, 690], [x0 + (x1 - x0) * 0.22, 690 - (690 - y1) * 0.5], [x1, y1]], [w, w * 0.6, 0.8]), p.fill(next() > 0.5 ? 'leaf2' : 'leaf3'))
    const ear = (x0, x1, y1, n, tone) => { const pts = [[x0, 690], [x0 + (x1 - x0) * 0.18, 690 - (690 - y1) * 0.5], [x0 + (x1 - x0) * 0.6, y1 + (690 - y1) * 0.12], [x1, y1 + 10]], t = twig(pts, { n, long: [27, 15], wide: 0.24, open: 26, stem: [2.8, 1.1], start: 0.6, next, stalk: 0.2, bend: 0.06 }); return drawTwig(p, t, { stem: 'stem', up: tone, down: tone === 'berry2' ? 'berry' : 'leaf1' }) }
    return circle(330, 236, 74, p.fill('wash')) + [[40, -6, 560, 5], [96, 150, 520, 6], [150, 246, 548, 5], [206, 236, 500, 6], [268, 372, 540, 6], [322, 440, 566, 5], [380, 420, 520, 5.4], [430, 500, 556, 5], [180, 130, 590, 4.6], [250, 300, 596, 4.6], [16, 60, 600, 5], [350, 330, 600, 5]].map((b) => blade(...b)).join('') + ear(112, 236, 330, 12, 'leaf2') + ear(170, 330, 262, 14, 'berry2') + ear(232, 402, 372, 11, 'leaf2') + ear(70, 120, 430, 9, 'berry2') + ear(300, 446, 458, 9, 'leaf2')
  },
  // one feather, falling
  feather(p) {
    const spine = [[132, 402], [196, 300], [276, 214], [368, 146]], at = along(spine, 80), n = 80; let up = '', low = ''; const edge = (s, w0) => { const pts = [spine[0]]; for (let i = 12; i <= n - 2; i += 6) { const f = (i - 12) / (n - 14), w = w0 * Math.sin(Math.PI * Math.min(1, f * 0.86 + 0.1)) ** 0.7, [x, y, nx, ny] = at[Math.min(i, at.length - 1)]; pts.push([x + s * nx * w, y + s * ny * w]) } return [[at[12][0], at[12][1]], ...pts.slice(1), spine.at(-1)] }
    const side = (s, w0) => { const e = edge(s, w0); return `${smooth(e)}${smooth([...spine].reverse().slice(0, 3).concat([[at[12][0], at[12][1]]])).replace('M', 'L')}Z` }
    up = side(1, 38); low = side(-1, 50)
    const barbs = Array.from({ length: 30 }, (_, i) => { const k = 14 + i * 1.8, [x, y, nx, ny] = at[Math.floor(k)], f = (k - 12) / 66, w = Math.sin(Math.PI * Math.min(1, f * 0.86 + 0.1)) ** 0.7; return [1, -1].map((s) => { const l = w * (s > 0 ? 35 : 47); return cut(x, y, x + s * nx * l + (spine[3][0] - spine[0][0]) / 14, y + s * ny * l + (spine[3][1] - spine[0][1]) / 14, 0.8) }).join('') }).join('')
    return path(up, p.fill('leaf2')) + path(low, p.fill('leaf1')) + path(barbs, p.fill('cream', 0.75)) + path(taper([[104, 452], ...spine], [5, 4.4, 3.6, 2.6, 1]), p.fill('stem'))
  },
}
const SAYS = { branch: 'A branch with soft green leaves and a few berries', bird: 'A small round bird on a bare twig', grass: 'Tall grasses before a pale sun', feather: 'A falling feather' }
export const quiet = (scene, o) => scenic((p, W, H) => { const k = Math.max(W / 480, (H / 672) * 0.8), y = scene === 'grass' ? H - 672 * k : 0; return rect(0, 0, W, H, p.fill('page')) + `<g transform="translate(${r1((W - 480 * k) / 2)} ${r1(y)}) scale(${k.toFixed(4)})">${DRAWN[scene](p)}</g>` }, SAYS[scene], { ...o, scene, more: (c) => ({ ...hush(c), page: c.paper }) })
/** The same drawing smaller for the inside: from the upper right corner, or from the foot. */
const SMALL = { branch: (p) => `<g transform="translate(206 -8) scale(0.58)">${DRAWN.branch(p)}</g>`, bird: (p) => `<g transform="translate(0 -218)">${DRAWN.bird(p, true)}</g>`, feather: (p) => `<g transform="translate(236 -34) scale(0.52)">${DRAWN.feather(p)}</g>`, grass: (p) => `<g transform="translate(216 316) scale(0.53)">${DRAWN.grass(p)}</g>` }
export const quietInside = (scene, o) => scenic((p, W, H) => { const k = Math.max(W / 480, (H / 672) * 0.8), y = scene === 'grass' ? H - 672 * k : 0; return rect(0, 0, W, H, p.fill('page')) + `<g transform="translate(${r1((W - 480 * k) / 2)} ${r1(y)}) scale(${k.toFixed(4)})">${SMALL[scene](p)}</g>` }, SAYS[scene], { ...o, scene, more: (c) => ({ ...hush(c), page: c.paper }) })
/** Two leaves for the back, on a tint. */
export const sprigMark = (o) => scenic((p, W, H) => { const k = (W / 480) * 1.25, next = seeded(2); return rect(0, 0, W, H, p.fill('wash2')) + `<g transform="translate(${r1(W / 2 - 60 * k)} ${r1(H / 2 - 30 * k)}) scale(${k.toFixed(4)})">${drawTwig(p, twig([[8, 42], [44, 34], [78, 32], [104, 18]], { n: 5, long: [26, 17], wide: 0.24, open: 42, stem: [2, 0.9], next, start: 0.2 }), { stem: 'stem', up: 'leaf2', down: 'leaf1' }) + circle(60, 45, 3.6, p.fill('berry')) + path(cut(56, 33, 60, 43, 0.6), p.fill('stem'))}</g>` }, 'A small twig', { ...o, more: hush })
