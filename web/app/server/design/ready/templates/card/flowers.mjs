// "Flowers": a garden growing up from the foot of the card, drawn flower by flower, and a few words in the sky over it.
// Inside a low row of the same flowers; on the back one stem.
import { Fill, Frame, Stack, after } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { brushes, draw, rect, withColors } from '../../art/bold.mjs'
import { blade, bloom, branch, fern, garden, stem } from '../../art/blooms.mjs'

const text = { label: face('DM Sans', 500, [18, 19.5, 22], 1.3, { least: 11 }), small: face('DM Sans', 400, [19, 21, 25], 1.4, { least: 11.6, balance: true }) }
const PAIRS = {
  fraunces: { ...text, head: face('Fraunces', 700, [38, 66, 112], 0.98, { balance: true, lines: 4, spacing: -0.03 }), name: face('Fraunces', 600, [24, 34, 46], 1.1, { italic: true, balance: true, lines: 2 }), body: face('Fraunces', 400, [22, 33, 50], 1.36, { least: 13, balance: true }) },
  instrument: { ...text, head: face('Instrument Serif', 400, [46, 98, 170], 0.94, { balance: true, lines: 4, spacing: -0.02 }), name: face('Instrument Serif', 400, [28, 38, 52], 1.1, { italic: true, balance: true, lines: 2 }), body: face('Instrument Serif', 400, [26, 38, 56], 1.26, { least: 14, balance: true }) },
}
const SAYS = 'Poppies, daisies and leaves growing up from below'
/** The garden, drawn for a page 480 x 672, its ground at the foot; k scales it to the page's width. */
function plants(p) {
  const F = 690, s = (x0, x1, y1, w = 3.4, bend = 0) => stem(p, [[x0, F], [(x0 + x1) / 2 + bend, (F + y1) / 2], [x1, y1]], w)
  return fern(p, [[60, F], [44, 520], [16, 372]], { n: 16, size: 34, w: 1.5 }) + fern(p, [[300, F], [318, 470], [352, 312]], { n: 18, size: 36, w: 1.5 }) + fern(p, [[440, F], [452, 540], [466, 420]], { n: 12, size: 30, w: 1.5 })
    + branch(p, [[150, F], [160, 500], [196, 322]], { kind: 'olive', n: 10, size: 58, tones: ['leaf1', 'leaf2'], from: 0.3, w: 4 }) + branch(p, [[420, F], [430, 520], [404, 376]], { kind: 'round', n: 9, size: 50, tones: ['leaf3', 'leaf1'], from: 0.25, w: 3.4 }) + branch(p, [[24, F], [34, 590], [84, 470]], { kind: 'round', n: 7, size: 46, tones: ['leaf3', 'leaf1'], from: 0.2, w: 3.2 })
    + s(110, 104, 440, 4, -14) + s(250, 262, 408, 4.4, 10) + s(352, 372, 500, 4, -8) + s(196, 172, 530, 3.4) + s(300, 306, 560, 3.4) + s(436, 446, 590, 3.4) + s(60, 46, 580, 3.2) + s(230, 224, 334, 2.6, -10) + s(330, 318, 372, 2.6, 8) + s(400, 432, 474, 2.6)
    + blade(p, 130, F, 210, -70, 22, 'leaf2', 'leaf3') + blade(p, 270, F, 240, 66, 24, 'leaf1', 'leaf2') + blade(p, 380, F, 170, -40, 20, 'leaf2', 'leaf3') + blade(p, 210, F, 150, -30, 20, 'leaf1', 'leaf2')
    + bloom(p, 'button', 224, 332, 15) + bloom(p, 'button', 318, 370, 13) + bloom(p, 'button', 434, 472, 14)
    + bloom(p, 'ranunculus', 104, 438, 56, ['petal3', 'petal4', 'petal1'], 10) + bloom(p, 'poppy', 266, 440, 72, undefined, -8) + bloom(p, 'cosmos', 380, 512, 52, ['petal4', 'petal3'], 14)
    + bloom(p, 'daisy', 172, 546, 46, undefined, 6) + bloom(p, 'daisy', 40, 584, 38, undefined, 20) + bloom(p, 'button', 118, 586, 13) + bloom(p, 'poppy', 446, 616, 48, ['petal3', 'petal4', 'petal1'], 24) + bloom(p, 'ranunculus', 298, 594, 50, ['petal1', 'petal2', 'petal4'], 0) + bloom(p, 'daisy', 366, 650, 34, undefined, 0) + bloom(p, 'poppy', 104, 664, 44, undefined, 40) + bloom(p, 'cosmos', 222, 662, 34, ['petal4', 'petal3'])
}
const lowRow = (p) => { const F = 100; return branch(p, [[60, F + 20], [70, 60], [96, 14]], { n: 6, size: 28, tones: ['leaf1', 'leaf2'], w: 2 }) + branch(p, [[420, F + 20], [410, 62], [382, 18]], { kind: 'round', n: 6, size: 28, tones: ['leaf3', 'leaf1'], w: 2 }) + fern(p, [[250, F + 10], [252, 60], [268, 6]], { n: 10, size: 20 }) + [[36, 60], [140, 40], [196, 58], [300, 46], [350, 60], [446, 52]].map(([x, y]) => stem(p, [[x + 4, F + 10], [x + 2, (F + y) / 2 + 10], [x, y]], 2.2)).join('') + bloom(p, 'daisy', 36, 58, 24) + bloom(p, 'poppy', 140, 40, 28) + bloom(p, 'button', 196, 58, 8) + bloom(p, 'ranunculus', 232, 74, 24) + bloom(p, 'cosmos', 306, 46, 26) + bloom(p, 'button', 350, 58, 8) + bloom(p, 'poppy', 396, 78, 22, ['petal3', 'petal4', 'petal1']) + bloom(p, 'daisy', 446, 52, 24) }
const one = (p) => stem(p, [[2, 96], [-4, 40], [0, 0]], 2.6) + place2(p) + bloom(p, 'poppy', 0, -8, 30)
const place2 = (p) => branch(p, [[4, 90], [16, 60], [36, 40]], { n: 4, size: 20, tones: ['leaf1', 'leaf2'], w: 1.8 })

function sides(d, c0) {
  const c = withColors(c0, garden), k = c.page.width / 480, p = brushes(c.color), center = (id, v, role, part, o = {}) => v && w(id, v, role, { align: 'center', part, quiet: 'quiet', ...o })
  const full = (marks, says = SAYS) => ({ at: [0, 0, 100, 100], kid: Fill((x, y, W, H) => draw('picture', says, [x, y, W, H], marks(W, H), c)) })
  return [
    { name: 'Front', ways: [{ name: 'garden', tree: Frame([full((W, H) => `<g transform="translate(0 ${(H - 672 * k).toFixed(1)}) scale(${k.toFixed(4)})">${plants(p)}</g>`),
      { at: [8, 6, 84, d.name ? 28 : 34], v: 'middle', kid: center('front', d.front, 'head', 'Words in front') }, d.name && { at: [12, 36.5, 76, 6], v: 'middle', kid: center('name', d.name, 'name', 'For whom', { color: 'accentWord' }) }].filter(Boolean)) }] },
    { name: 'Inside', ways: [{ name: 'inside', tree: Frame([full((W, H) => `<g transform="translate(0 ${(H - 100 * k).toFixed(1)}) scale(${k.toFixed(4)})">${lowRow(p)}</g>`, 'A low row of flowers'),
      { at: [13, 11, 74, 66], v: 'middle', kid: Stack([after(center('inside', d.inside, 'body', 'Words inside'), [24, 40, 66]), center('from', d.from, 'name', 'From', { color: 'accentWord' })]) }]) }] },
    { name: 'Back', ways: [{ name: 'back', tree: Frame([full((W, H) => rect(-1, -1, W + 2, H + 2, p.fill('tint')) + `<g transform="translate(${W / 2} ${H * 0.45}) scale(${(k * 1.1).toFixed(3)})">${one(p)}</g>`, 'One poppy')]) }] },
  ]
}
export default {
  id: 'card/flowers', family: 'card', name: 'Flowers',
  is: 'A drawn garden of poppies and daisies growing up from the foot, a few large words over it.', good: 'thank you, a mother, get well, a birthday for somebody who loves flowers', not: 'a joke, a company',
  kinds: ['thank-you-card', 'greeting-card', 'birthday-card'], tags: ['warm', 'flowers', 'gentle', 'colorful'],
  takes: { front: 48, name: 30, inside: 220, photo: false }, needs: ['front', 'inside'], sizes: ['5x7'], ways: ['ltr'], pxUnit: (page) => (page.width / 480) * 0.612,
  pairs: PAIRS, themes: { morning: { main: '#1f4d3f', accent: '#e2503a', sun: '#f2b134', paper: '#fdf5e8' }, blush: { main: '#3f3a5a', accent: '#d9486b', sun: '#f3b63c', paper: '#fdeee9' }, dusk: { main: '#9fc4b2', accent: '#ff7b5a', sun: '#ffc857', paper: '#17303a' }, sky: { main: '#23496b', accent: '#e8603c', sun: '#ffc23d', paper: '#e9f2f3' } },
  sides, one: (d, c) => sides(d, c)[0].ways,
}
