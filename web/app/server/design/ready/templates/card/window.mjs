// "Window": a lit window at night, seen from the street, with what this house has put in it. The words stand on the wall under it.
// Inside the same window small over the words; on the back one candle. Content: families.mjs, `card`.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { littleWindow, nightWindow, oneLight, panes } from '../../art/lit-window.mjs'
import { after } from '../../art/blocks.mjs'

const PAIRS = {
  serif: { head: face('Young Serif', 400, [32, 56, 96], 1.02, { balance: true, lines: 3, spacing: -0.015 }), name: face('Young Serif', 400, [20, 27, 38], 1.16, { balance: true, lines: 2 }), body: face('Lora', 400, [21, 29, 46], 1.4, { least: 12.5, balance: true }), from: face('Lora', 500, [20, 26, 36], 1.3, { italic: true, balance: true, lines: 3 }) },
  script: { head: face('Lobster', 400, [38, 66, 112], 1, { balance: true, lines: 3 }), name: face('Lobster', 400, [24, 32, 46], 1.12, { balance: true, lines: 2 }), body: face('Lora', 400, [21, 29, 46], 1.4, { least: 12.5, balance: true }), from: face('Lora', 500, [20, 26, 36], 1.3, { italic: true, balance: true, lines: 3 }) },
}
function sides(d, c) {
  const N = panes(c.color), mid = (id, v, role, part, o = {}) => w(id, v, role, { align: 'center', part, quiet: 'quiet', ...o }), night = { color: N.ink, quiet: N.ink }
  return [
    { name: 'Front', ways: [{ name: 'window', tree: Frame([{ at: [0, 0, 100, 100], kid: Fill(nightWindow(d.scene)) }, { at: [8, 66.5, 84, 28], v: 'middle', kid: Stack([after(mid('front', d.front, 'head', 'Words in front', night), [14, 18, 28]), mid('name', d.name, 'name', 'For whom', { color: N.trim, quiet: N.trim })]) }]) }] },
    { name: 'Inside', ways: [[20.5, 9, 59, 70.5], [31, 9, 38, 48], [35.5, 8, 27, 39]].map(([x, y, size, start]) => ({ name: `inside ${start}`, tree: Frame([{ at: [x, y, 100 - 2 * x, size], kid: Fill(littleWindow(d.scene)) }, { at: [12, start, 76, 94 - start], v: 'middle', kid: Stack([after(mid('inside', d.inside, 'body', 'Words inside'), [22, 34, 54]), mid('from', d.from, 'from', 'From', { color: 'accentWord' })]) }]) })) },
    { name: 'Back', ways: [{ name: 'back', tree: Frame([{ at: [0, 0, 100, 100], kid: Fill((x, y, W, H) => ({ id: 'wall', part: 'Background', x, y, w: W, h: H, style: { backgroundColor: N.wall } })) }, { at: [30, 40, 40, 16], kid: Fill(oneLight(d.scene)) }]) }] },
  ]
}
export default {
  id: 'card/window', family: 'card', name: 'Lit window',
  is: 'A lit window at night with what this house has put in it: a tree, a menorah, a kinara, oil lamps, lanterns, a star or plain candles.', good: 'holiday cards of any faith or none, New Year, thinking of you in winter', not: 'a joke, a birthday in summer, an office thank-you',
  kinds: ['holiday-card', 'greeting-card'], tags: ['winter', 'warm', 'evening', 'holiday'],
  takes: { front: 48, name: 30, inside: 220, photo: false }, needs: ['front', 'inside'], sizes: ['5x7'], ways: ['ltr'], pxUnit: (p) => (p.width / 480) * 0.612, pairs: PAIRS,
  themes: { night: { main: '#1d3a5c', accent: '#c23b31', sun: '#f4c25b', paper: '#fdf8ec' }, pine: { main: '#1f4a3d', accent: '#c43d31', sun: '#f3c35f', paper: '#fcf8ec' }, wine: { main: '#5a2237', accent: '#d0512f', sun: '#f5bd55', paper: '#fdf6ec' }, dusk: { main: '#3a2f5e', accent: '#d9583c', sun: '#f6c463', paper: '#fcf7ef' } },
  // (which holiday is theirs only they can say: without a word of it the candles stand there)
  scenes: { candles: { theme: 'night', on: ['holidays', 'holiday', 'winter', 'new year', 'season', 'peace'], shows: ['a winter window'] }, tree: { theme: 'pine', on: ['christmas', 'navidad', 'noel', 'weihnachten'], shows: 'a decorated tree' }, star: { theme: 'wine', on: ['advent', 'christmas eve', 'epiphany'], shows: 'a paper star and candles' }, menorah: { theme: 'night', on: ['hanukkah', 'chanukah', 'janucá'], shows: 'a menorah with nine candles' }, kinara: { theme: 'pine', on: ['kwanzaa'], shows: 'a kinara with seven candles' }, diya: { theme: 'dusk', on: ['diwali', 'deepavali'], shows: 'oil lamps and marigolds' }, lantern: { theme: 'dusk', on: ['ramadan', 'eid'], shows: 'a lantern and a crescent moon' }, redlanterns: { theme: 'wine', on: ['lunar new year', 'chinese new year', 'mid-autumn'], shows: 'red paper lanterns and a flowering branch' } },
  sides, one: (d, c) => sides(d, c)[0].ways,
}
