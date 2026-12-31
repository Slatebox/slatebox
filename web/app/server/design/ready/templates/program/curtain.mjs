// "Curtain": an evening on one folded sheet. The back is the closed curtain, on the front it is drawn aside and the name stands in the light over
// bare boards. Inside a swag hangs over two columns. On a phone the stage stands over the running order. Content: families.mjs, `program`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, said, w } from '../../lib/theme.mjs'
import { draw, mix, withColors } from '../../art/bold.mjs'
import { after } from '../../art/blocks.mjs'
import { Group, LARGE, People, composers, filled, halves, isBare, isShort, lines, onPhone, twoPages } from '../../art/running.mjs'
import { brushes, closed, floor, stage, swags } from '../../art/stage.mjs'
import { seedOf } from '../../art/contours.mjs'

const C = 'Cormorant Garamond', body = { item: face(C, 700, [14, 18, 27], 1.16, { least: 13 }), by: face(C, 500, [13.4, 17, 24], 1.2, { least: 12.4, italic: true, lines: 1, give: 0.7 }), by2: face(C, 500, [13, 15.4, 20], 1.2, { least: 12.2, italic: true, lines: 1, give: 0.7 }), by3: face(C, 500, [13, 15.4, 20], 1.2, {least: 12.2, italic: true}), small: face(C, 500, [13, 15.4, 21], 1.26, { least: 12.2 }), names: face(C, 500, [13, 16, 21], 1.36, { least: 12.2 }), line: face(C, 500, [15, 19, 25], 1.24, { least: 13.4, balance: true, italic: true }), label: face('Montserrat', 600, [10.8, 12, 15], 1.3, { caps: true, spacing: 0.14, least: 10.4 }), fact: face(C, 700, [16, 20, 27], 1.2, { least: 14, balance: true }) }
const PAIRS = {
  abril: { head: face('Abril Fatface', 400, [32, 50, 78], 1.02, { lines: 4, balance: true }), group: face('Abril Fatface', 400, [17, 22, 33], 1.14, { lines: 2, balance: true }), ...body },
  cinzel: { head: face('Cinzel', 700, [28, 43, 66], 1.08, { lines: 4, balance: true }), group: face('Cinzel', 700, [15, 19.5, 28], 1.2, { lines: 2, balance: true }), ...body },
}
const more = (color) => ({ mainWord: color.main, cloth: color.main, shade: mix(color.main, '#000000', 0.24), light: mix(color.main, color.paper, 0.16), wall: mix(color.sun, color.paper, 0.72), glow: mix(color.sun, color.paper, 0.92), litQuiet: mix(color.quiet, color.ink, 0.22), boards: mix(color.accent, color.paper, 0.42), seam: mix(color.accent, color.paper, 0.22), pool: mix(color.sun, color.paper, 0.72) })
const on = (id, v, role, part, o = {}) => w(id, v, role, { color: 'onBand', quiet: 'onBandQuiet', part, ...o }), lit = (id, v, role, part, o = {}) => w(id, v, role, { align: 'center', color: 'ink', quiet: 'litQuiet', part, ...o })
function sides(d, c0) {
  const c = withColors(c0, more), p = brushes(c.color), seed = seedOf(said(d.title).text), people = d.people ?? [], names = people.reduce((n, one) => n + String(said(one.names ?? '').text ?? '').length, 0), short = isShort(d)
  const beside = d.sections.reduce((n, s) => n + (s.items?.length ?? 0), 0) <= 9 && (names > 110 || filled(d.words)), order = beside ? [d.sections] : halves(d.sections), back = beside ? [] : people
  const outside = Fill((x, y, W, H) => draw('picture', 'A curtain drawn aside from a lit stage', [x, y, W, H], stage(p, { x0: W / 2, x1: W, H, floor: 0.86, reach: W * 0.105, tie: 0.66, folds: 3, seed, deep: H * 0.095, swag: 3 }) + closed(p, 0, W / 2, 0, H, 11, seed), c))
  const longest = Math.max(...order.map(lines)), hang = short ? (isBare(d) ? 32 : 26) : Math.min(26, Math.max(10, 50 - longest * 3)),
    // (a short evening stands over the boards of the stage)
    ground = short || longest < 7.5 ? 20 : longest < 10 ? 15 : 0
  const top = Fill((x, y, W, H) => draw('swag', 'A swag of the curtain across both pages', [x, y, W, H], swags(p, 0, W, H * 0.93, 5, seed), c))
  const foot = Fill((x, y, W, H) => draw('boards', 'The boards of the stage, with a pool of light', [x, y, W, H], floor(p, 0, W, 0, H), c))
  const column = Stack([after(w('program', d.labels.program, 'label', { color: 'soft', part: 'Heading' }), [15, 20, 30]), ...d.sections.map((s, i) => after(Group(s, i, composers(d)), i === d.sections.length - 1 ? 0 : [20, 28, 48]))], { fills: true })
  const words = filled(d.words) && w('words', d.words, 'names', { part: 'About the evening' }), right = () => Stack([words && after(words, people.length ? [20, 28, 44] : 0), people.length && People(people)].filter(Boolean))
  const last = [filled(d.thanks) && after(Stack([after(on('thanks_label', d.labels.thanks, 'label', 'Thanks heading', { color: 'sunWord' }), [5, 7, 10]), on('thanks', d.thanks, 'names', 'Thanks')]), [18, 24, 38]), filled(d.notes) && after(on('notes', d.notes, 'names', 'Please note'), [18, 24, 38]), filled(d.reach) && on('reach', d.reach, 'names', 'How to reach us', { color: 'sunWord' })].filter(Boolean)
  return [
    { name: 'Outside', ways: [{ name: 'the curtain aside', tree: Frame([
      { at: [0, 0, 100, 100], kid: outside },
      { at: [5.6, 8, 38.5, 84], v: 'middle', most: 0.75, kid: Stack([back.length && after(People(back, { color: 'onBand', label: 'sunWord', quiet: 'onBandQuiet' }), last.length ? [20, 28, 44] : 0), ...last].filter(Boolean)) },
      { at: [61.5, 15.5, 27, 7], v: 'middle', most: 0.6, kid: filled(d.host) ? lit('host', d.host, 'label', 'Who plays', { color: 'accentWord' }) : null },
      { at: [60, 24, 30, 35], v: 'middle', kid: Stack([after(lit('title', d.title, 'head', 'Title', { color: 'mainWord' }), [9, 13, 20]), lit('line', d.line, 'line', 'Line', { color: 'soft' })]) },
      { at: [60, 61.5, 30, 22], v: 'middle', most: 0.6, kid: Stack([after(lit('day', d.day, 'fact', 'Day', { color: 'accentWord' }), [3, 4, 6]), after(lit('time', d.time, 'fact', 'Time', { color: 'accentWord' }), [8, 11, 16]), after(lit('place', d.place, 'fact', 'Place'), [3, 4, 6]), lit('address', d.address, 'small', 'Address', { color: 'soft' })]) },
    ].filter((b) => b.kid)) }] },
    // (what is on it ends high on the page: the boards come in under it)
    { name: 'Inside', ways: [[hang, ground], ...(ground ? [] : [[hang + 2, 15]])].map(([high, low], i) => ({ name: i ? 'over the boards' : 'under the swag', tree: Frame([{ at: [0, 0, 100, high], kid: top }, { at: [0, 100 - low, 100, low], kid: low ? foot : null }, { at: [5.2, high + 4, 89.6, 90.5 - high - (low ? low - 1.5 : 0)], v: low ? 'middle' : 'top', kid: beside ? Row([column, right()], { gap: 109 }) : twoPages(d, order, short ? LARGE : composers(d)) }]) })) },
  ]
}
/** On a phone, page by page. (The top is left to the clock.) */
function phone(d, c0, order) {
  const c = withColors(c0, more), p = brushes(c.color), seed = seedOf(said(d.title).text)
  return onPhone(d, order, {
    align: 'center', ink: { main: 'mainWord', fact: 'ink', day: 'accentWord', label: 'accentWord', quiet: 'soft' },
    first: (head, rows, airy) => (airy ? [58, 53, 47] : [50, 44, 39]).map((share) => ({ name: `phone ${share}`, tree: Frame([{ at: [0, 0, 100, share], kid: Fill((x, y, W, H) => draw('picture', 'A curtain drawn aside from a lit stage', [x, y, W, H], stage(p, { x0: 0, x1: W, H, floor: 0.9, reach: W * 0.17, tie: 0.68, folds: 3, seed, deep: W * 0.13, swag: 3 }), c)) }, { at: [17, 9, 66, share - 15], v: 'middle', kid: head }, { at: [7.5, share + 3, 85, 92.5 - share], v: 'top', kid: rows }]) })),
    next: (rows, on2, letters = 999) => { const share = letters < 320 ? 30 : letters < 420 ? 22 : 9; return [{ name: 'phone, on', tree: Frame([{ at: [0, 0, 100, share], kid: Fill((x, y, W, H) => draw('swag', 'A swag of the curtain', [x, y, W, H], swags(p, 0, W, H * 0.93, share > 12 ? 2 : 3, seed + on2), c)) }, { at: [7.5, share + 4, 85, 91 - share], v: share > 12 ? 'middle' : 'top', kid: rows }]) }] },
  })
}
export default {
  id: 'program/curtain', family: 'program', name: 'Curtain',
  is: 'A folded sheet: a heavy curtain, closed on the back and drawn aside on the front, where the name stands in the light over an empty stage.', good: 'a play, a musical, a dance recital, a talent show, an opera, a gala concert', not: 'a memorial, a mass, a conference',
  kinds: ['concert-program'], tags: ['theater', 'formal', 'classic', 'evening'], takes: { sections: [1, 6], items: [1, 26], photo: false }, needs: ['title', 'sections'], sizes: ['wide11', 'a4wide', 'story'], ways: ['ltr'], pairs: PAIRS, margin: 50,
  themes: { velvet: { main: '#8a1f2b', accent: '#a8552a', sun: '#e9b64a', paper: '#fdf7ea' }, emerald: { main: '#17513f', accent: '#a05a2c', sun: '#e6b852', paper: '#fbf8ec' }, midnight: { main: '#262b5e', accent: '#a2523a', sun: '#eabb57', paper: '#fbf7ee' }, plum: { main: '#5c2350', accent: '#a5502f', sun: '#eab755', paper: '#fcf6ef' } },
  scenes: { stage: { theme: 'velvet', on: [] }, winter: { theme: 'midnight', on: ['winter', 'christmas', 'holiday', 'snow', 'december', 'night', 'navidad', 'natal', 'noel', 'weihnachten'] }, spring: { theme: 'emerald', on: ['spring', 'summer', 'garden', 'may', 'june'] } },
  more, sides, screens: phone,
}
