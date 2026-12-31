// "Quiet": one drawing and much paper. For sympathy, for a hard week, for a thank you that needs no noise. Content: families.mjs, `card`.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { quiet, quietInside, sprigMark } from '../../art/quiet.mjs'
import { after } from '../../art/blocks.mjs'

const PAIRS = {
  lora: { head: face('Lora', 400, [30, 45, 72], 1.16, { italic: true, balance: true, lines: 4, spacing: -0.01 }), name: face('Lora', 500, [20, 26, 38], 1.26, { balance: true, lines: 2 }), body: face('Lora', 400, [21, 29, 46], 1.46, { least: 12.5 }), from: face('Lora', 400, [20, 25, 34], 1.3, { italic: true, balance: true, lines: 3 }) },
  typed: { head: face('Courier Prime', 400, [27, 37, 54], 1.22, { balance: true, lines: 4, spacing: -0.02 }), name: face('Courier Prime', 700, [19, 23, 30], 1.3, { balance: true, lines: 2 }), body: face('Courier Prime', 400, [20, 27, 40], 1.44, { least: 12.5 }), from: face('Courier Prime', 700, [19, 23, 30], 1.3, { balance: true, lines: 3 }) },
}
// where the words stand: beside or under what is drawn
const PLACE = { branch: [12, 62, 76, 28], bird: [12, 67, 76, 24], grass: [12, 8, 76, 25], feather: [12, 69, 76, 22] }
function sides(d) {
  const say = (id, v, role, part, o = {}) => w(id, v, role, { part, quiet: 'quiet', ...o }), low = d.scene !== 'grass'
  return [
    { name: 'Front', ways: [{ name: d.scene, tree: Frame([{ at: [0, 0, 100, 100], kid: Fill(quiet(d.scene)) }, { at: PLACE[d.scene], v: low ? 'middle' : 'top', kid: Stack([after(say('front', d.front, 'head', 'Words in front', { color: 'main' }), [18, 26, 44]), say('name', d.name, 'name', 'For whom', { color: 'soft' })]) }]) }] },
    { name: 'Inside', ways: (low ? [[36, 50], [30, 60]] : [[9, 50], [7, 60]]).map(([start, tall]) => ({ name: `inside ${start}`, tree: Frame([{ at: [0, 0, 100, 100], kid: Fill(quietInside(d.scene)) }, { at: [12, start, 76, tall], v: 'middle', kid: Stack([after(say('inside', d.inside, 'body', 'Words inside'), [24, 36, 58]), say('from', d.from, 'from', 'From', { color: 'main' })]) }]) })) },
    { name: 'Back', ways: [{ name: 'back', tree: Frame([{ at: [0, 0, 100, 100], kid: Fill(sprigMark()) }]) }] },
  ]
}
export default {
  id: 'card/quiet', family: 'card', name: 'Quiet paper',
  is: 'One careful drawing, a twig, a bird, grasses or a feather, on much paper with a few quiet words.', good: 'sympathy, get well, a quiet thank you, thinking of you, a farewell', not: 'a birthday with balloons, a joke, a sale',
  kinds: ['greeting-card', 'thank-you-card'], tags: ['calm', 'sympathy', 'nature', 'plain'],
  takes: { front: 48, name: 30, inside: 220, photo: false }, needs: ['front', 'inside'], sizes: ['5x7'], ways: ['ltr'], pxUnit: (p) => (p.width / 480) * 0.612, pairs: PAIRS,
  themes: { moss: { main: '#4c6152', accent: '#a9593f', sun: '#e3c58e', paper: '#faf7ef' }, slate: { main: '#4a5a6a', accent: '#a86150', sun: '#e2c9a0', paper: '#f8f7f2' }, heather: { main: '#5f526b', accent: '#a65f5f', sun: '#e6c9a4', paper: '#faf6f2' }, wheat: { main: '#6a5a3e', accent: '#a65a3a', sun: '#e8c98a', paper: '#fbf7ec' } },
  scenes: { branch: { theme: 'moss', on: ['sympathy', 'loss', 'memory', 'sorry'], shows: 'a branch with leaves and berries' }, bird: { theme: 'slate', on: ['get well', 'thinking of you', 'miss you', 'thank you'], shows: 'a small bird on a twig' }, grass: { theme: 'wheat', on: ['thank you', 'farewell', 'retirement', 'summer'], shows: 'grasses before a pale sun' }, feather: { theme: 'heather', on: ['courage', 'letting go', 'gentle'], shows: 'a falling feather' } },
  sides, one: (d) => sides(d)[0].ways,
}
