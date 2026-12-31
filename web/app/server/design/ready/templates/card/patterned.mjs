// "Patterned": a whole pattern of the seventies over the front, a scalloped field in its middle with a few fat words. Inside a
// band of the same pattern over the message; one flower on the back.
import { Fill, Frame, Stack, after } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { draw, mix, withColors } from '../../art/bold.mjs'
import { GROOVY, brushes, daisy, rect, scallop } from '../../art/groovy.mjs'

const text = { small: face('Josefin Sans', 400, [20, 23, 28], 1.4, { least: 11.6, balance: true }), label: face('Josefin Sans', 600, [18, 20, 23], 1.3, { least: 11 }) }
const PAIRS = {
  shrikhand: { ...text, head: face('Shrikhand', 400, [30, 74, 140], 0.98, { balance: true, lines: 4 }), name: face('Shrikhand', 400, [24, 34, 48], 1.1, { balance: true, lines: 2 }), body: face('Josefin Sans', 400, [24, 34, 50], 1.34, { least: 13, balance: true }) },
  lemon: { ...text, head: face('Lemon', 400, [26, 62, 116], 1.04, { balance: true, lines: 4 }), name: face('Lemon', 400, [21, 29, 40], 1.14, { balance: true, lines: 2 }), body: face('Josefin Sans', 400, [24, 34, 50], 1.34, { least: 13, balance: true }) },
}
function sides(d, c0) {
  const c = withColors(c0, (color) => ({ peach: mix(color.accent, color.sun, 0.55) })), p = brushes(c.color), k = c.page.width / 480, set = GROOVY[d.scene] ?? GROOVY.daisy
  const center = (id, v, role, part, o = {}) => v && w(id, v, role, { align: 'center', part, quiet: 'quiet', ...o }), full = (says, marks) => ({ at: [0, 0, 100, 100], kid: Fill((x, y, W, H) => draw('picture', says, [x, y, W, H], marks(W, H), c)) })
  return [
    { name: 'Front', ways: [{ name: 'field', tree: Frame([full(set.says, (W, H) => set.draw(p, W, H, k) + scallop(p, W / 2, H / 2, W * 0.385, H * 0.262, 22, 'paper', 'main')),
      { at: [20, 33.5, 60, 33], v: 'middle', kid: Stack([after(center('front', d.front, 'head', 'Words in front', { color: 'main' }), [20, 28, 40]), d.name && center('name', d.name, 'name', 'For whom', { color: 'accentWord' })]) }]) }] },
    { name: 'Inside', ways: [{ name: 'inside', tree: Frame([full(set.says, (W, H) => `<g>${set.draw(p, W, H * 0.2, k * 0.72)}</g>` + rect(-1, H * 0.2, W + 2, H * 0.81, p.fill('paper')) + rect(-1, H * 0.2, W + 2, 7 * k, p.fill('main'))),
      { at: [13, 28, 74, 62], v: 'middle', kid: Stack([after(center('inside', d.inside, 'body', 'Words inside'), [24, 40, 66]), center('from', d.from, 'name', 'From', { color: 'accentWord' })]) }]) }] },
    { name: 'Back', ways: [{ name: 'back', tree: Frame([full('One daisy', (W, H) => rect(-1, -1, W + 2, H + 2, p.fill('sun')) + daisy(p, W / 2, H * 0.48, 72 * k, 'paper', 'accent', 11))]) }] },
  ]
}
export default {
  id: 'card/patterned', family: 'card', name: 'Patterned',
  is: 'A bold seventies pattern over the whole front and a few fat round words on a field in its middle.', good: 'a birthday, a congratulation, a friend, a thank-you with a wink', not: 'sympathy, a formal thank-you',
  kinds: ['birthday-card', 'thank-you-card', 'greeting-card', 'holiday-card'], tags: ['retro', 'loud', 'sunny'],
  takes: { front: 40, name: 24, inside: 220, photo: false }, needs: ['front', 'inside'], sizes: ['5x7'], ways: ['ltr'], pxUnit: (page) => (page.width / 480) * 0.612,
  pairs: PAIRS, themes: { sunday: { main: '#5b2a1c', accent: '#e4572e', sun: '#f7b32b', paper: '#fff3dc' }, lagoon: { main: '#17475a', accent: '#ef6f53', sun: '#f9c74f', paper: '#fdf4e3' }, plum: { main: '#4f1f4a', accent: '#d9427a', sun: '#ffb140', paper: '#fff1ea' }, olive: { main: '#3f4a1f', accent: '#c8512b', sun: '#e9b949', paper: '#faf3dd' } },
  scenes: { daisy: { theme: 'sunday', on: ['mother', 'friend', 'spring', 'flower'] }, rainbow: { theme: 'lagoon', on: ['birthday', 'child', 'son', 'daughter', 'congratulations'] }, sway: { theme: 'plum', on: ['music', 'dance', 'party', 'dad', 'father'] } },
  sides, one: (d, c) => sides(d, c)[0].ways,
}
