// "Wide land": a wide place in the last light, the title in its sky, who and when on the dark ground. The scene says the subject: mountains for
// a plan or a journey, the sea, a farm, a city, the desert.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { mix, scene, under, until, withColors } from '../../art/bits.mjs'
import { LANDS, evening, footing } from '../../art/lands.mjs'
import { brushes } from '../../../../../imports/api/common/design/lines.mjs'

const sans = (weight, sizes, o) => face('Work Sans', weight, sizes, 1.3, { balance: true, ...o })
const words = { line: sans(500, [15, 19, 24]), small: sans(600, [12.5, 14, 16]), label: sans(700, [12.4, 13.6, 15], { caps: true, spacing: 0.12 }) }
const PAIRS = {
  young: { head: face('Young Serif', 400, [32, 56, 76], 1.02, { balance: true, lines: 4, spacing: -0.02, give: 0.7 }), ...words },
  gloock: { head: face('Gloock', 400, [33, 58, 80], 1.01, { balance: true, lines: 4, spacing: -0.015, give: 0.7 }), ...words },
}
const SCENES = Object.fromEntries(Object.entries({ ridge: 'dusk', sea: 'coral', fields: 'harvest', city: 'violet', desert: 'clay' }).map(([k, theme]) => [k, { ...LANDS[k], theme }]))
function page(d, c) {
  const W = c.page.width, H = c.page.height, wide = W / H > 1.4, one = SCENES[d.scene] ?? SCENES.ridge, tones = evening(c), s = wide ? W / 1920 : W / (W / H > 0.9 ? 1330 : 1180), vw = W / s, x0 = wide ? 0 : Math.min(1920 - vw, 700 - (W / H > 0.9 ? 60 : 0))
  const on = { white: '#fffaf0', sunny: until(mix(c.color.sun, '#ffffff', 0.1), '#ffffff', tones.dusk, 5.2), dim: mix('#fffaf0', tones.near, 0.1), quietly: mix('#fffaf0', tones.night, 0.3) }
  const T = (id, v, role, o) => w(id, v, role, { quiet: 'quietly', ...o }), m = wide ? 6 : 9
  const title = Stack([under(T('host', d.host, 'label', { color: 'sunny', part: 'Who it is from' }), [13, 18, 25]), under(T('title', d.title, 'head', { color: 'white', part: 'Title' }), [14, 20, 28]), T('line', d.line, 'line', { color: 'white', part: 'Line' })].filter(Boolean)), who = T('who', d.who, 'small', { color: 'dim', quiet: 'dim', part: 'Who speaks' }), day = T('day', d.day, 'small', { color: 'dim', quiet: 'dim', part: 'Day' })
  const foot = who && day ? Row([who, T('day', d.day, 'small', { color: 'dim', quiet: 'dim', align: 'right', part: 'Day' })], { cols: [1.6, 1], gap: 20 }) : who ?? day, tree = Frame([
    { at: [0, 0, 100, 100], kid: Fill((x, y, w2, h2, k) => { const kk = withColors(k, tones), p = brushes(kk.color); return scene('picture', [x, y, w2, h2], [x0, 1080 - H / s, vw, H / s], one.draw(p) + (wide ? '' : footing(p)), one.says, kk) }) },
    { at: [m, wide ? 8.5 : 8, wide ? 74 : 82, wide ? 37.5 : 38], v: 'top', kid: title, most: 1 },
    ...(foot ? [{ at: [m, wide ? 84.5 : 86, 100 - 2 * m, wide ? 10 : 11], v: 'bottom', kid: foot, most: 0.7 }] : []),
  ])
  return [{ name: wide ? 'wide' : 'tall', tree: { ...tree, h: (a, k) => tree.h(a, withColors(k, on)), put: (x, y, a, b, k, out) => tree.put(x, y, a, b, withColors(k, on), out) } }]
}
export default {
  id: 'cover/wide-land', family: 'cover', name: 'Wide land',
  is: 'A wide landscape in the last light, layer behind layer, the title in its sky.', good: 'a plan, a yearly meeting, a journey, nature, a farm, a city, a season', not: 'a page of numbers, a funeral notice, something playful for small children',
  kinds: ['presentation-cover', 'report-cover'], tags: ['landscape', 'calm', 'wide', 'evening'], scenes: SCENES,
  takes: { title: 70, line: 110, photo: false }, needs: ['title'], sizes: ['wide', 'square', 'letter'], ways: ['ltr'], pxUnit: (p) => (p.width / p.height > 1.4 ? p.width / 1000 : p.width / 560),
  pairs: PAIRS, themes: { dusk: { main: '#1f3f66', accent: '#e0705a', sun: '#ffc46b', paper: '#fff6e6' }, coral: { main: '#17506b', accent: '#ee7b5c', sun: '#ffd27a', paper: '#fff7ea' }, harvest: { main: '#3a4a2c', accent: '#dc7a34', sun: '#ffcf63', paper: '#fff8e4' }, violet: { main: '#38306b', accent: '#e0638a', sun: '#ffbe76', paper: '#fff5ee' }, clay: { main: '#5b2a4e', accent: '#e2623c', sun: '#ffc75e', paper: '#fff4e2' } },
  one: page,
}
