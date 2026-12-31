// "Lantern night": an evening. Lights hang over a dark page, the name under them in fine tall letters, then who plays or speaks,
// then day, time and place in a row. Drawn page (Frame). Content: families.mjs, `event`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { evening, nights } from '../../art/night.mjs'
import { after, nothing } from '../../art/blocks.mjs'

const sans = (weight, size, more) => face('Josefin Sans', weight, size, 1.24, { balance: true, ...more })
// (X: on a screen the small words are larger, because a phone shows them small)
const plain = { line: sans(400, [15, 21, 30], { lines: 3, tall: 1.28, least: 13 }), label: sans(600, [11.2, 13, 17], { caps: true, spacing: 0.16, least: 10.8 }), labelX: sans(600, [14.4, 15.4, 19], { caps: true, spacing: 0.12 }), small: sans(400, [14, 17, 23], { least: 12 }), smallX: sans(400, [17.7, 19.4, 24]) }
const PAIRS = {
  bodoni: { head: face('Bodoni Moda', 500, [44, 86, 150], 1.02, { balance: true, lines: 3, spacing: -0.015 }), name: face('Bodoni Moda', 500, [15, 22, 33], 1.24, { lines: 1, give: 0.7 }), big: face('Bodoni Moda', 500, [19, 27, 40], 1.14, { balance: true, lines: 3 }), bigX: face('Bodoni Moda', 500, [24.3, 29, 40], 1.14, { balance: true, lines: 3 }), ...plain },
  cinzel: { head: face('Cinzel', 500, [36, 70, 120], 1.1, { balance: true, lines: 3 }), name: face('Cinzel', 500, [13, 18, 27], 1.3, { lines: 1, give: 0.7 }), big: face('Cinzel', 500, [15.6, 21, 30], 1.2, { balance: true, lines: 3 }), bigX: face('Cinzel', 500, [23.6, 25, 30], 1.2, { balance: true, lines: 3 }), ...plain },
}
function page(d, c) {
  const N = nights(c.color), L = d.labels, tall = c.page.height / c.page.width > 1.6, X = c.page.unit === 'px' ? 'X' : '', names = (d.what ?? []).slice(0, 10), quiet = N.soft
  const facts = [['day', L.day, d.day], ['time', L.time, d.time], ['place', L.place, d.place]].filter(([, , v]) => v)
  const fact = ([id, name, v]) => Stack([after(w(`${id}_label`, name, `label${X}`, { align: 'center', color: N.warm, part: `${name} (label)` }), [9, 12, 17]), after(w(id, v, `big${X}`, { align: 'center', color: N.ink, quiet, part: name }), [10, 13, 18]), id === 'place' ? w('address', d.address, `small${X}`, { align: 'center', color: N.soft, part: 'Address' }) : null])
  const col = (list, from) => Stack(list.map((x, i) => after(w(`what${from + i + 1}`, x.text ?? x, 'name', { align: 'center', color: N.ink, quiet, part: `Name ${from + i + 1}` }), [9, 13, 21])))
  const half = Math.ceil(names.length / 2), list = !names.length ? null : names.length > 5 ? Row([col(names.slice(0, half), 0), col(names.slice(half), half)], { gap: 30 }) : col(names, 0)
  const last = [['price', d.price, 'Price'], ['act', d.act, 'What to do'], ['reach', d.reach, 'How to reach us']].filter(([, v]) => v)
  const words = () => Stack([
    after(w('host', d.host, `label${X}`, { align: 'center', color: N.warm, quiet, lines: 2, part: 'Who it is from' }), [15, 20, 30]), after(w('title', d.title, 'head', { align: 'center', color: N.ink, part: 'Title' }), [25, 36, 56]), after(w('line', d.line, 'line', { align: 'center', color: N.soft, part: 'Line' }), [22, 36, 62]),
    after(list, [24, 36, 58]), after(!facts.length ? null : X && facts.length === 3 ? Row([Stack([after(fact(facts[0]), [12, 16, 22]), fact(facts[1])]), fact(facts[2])], { gap: 24 }) : Row(facts.map(fact), { gap: 24, cols: facts.length === 3 ? [1.15, 0.85, 1.15] : undefined }), [18, 26, 44]),
    last.length ? Row(last.map(([id, v, part]) => w(id, v, `small${X}`, { align: 'center', color: N.soft, quiet, lines: 2, part })), { gap: 14 }) : null,
  ])
  // the lights take what the words leave: a page of few words has a taller evening
  const starts = tall ? [44, 40, 33] : names.length > 5 || (names.length && d.host && d.line) ? [35, 31, 26] : [45, 39, 31]
  return starts.map((start) => ({ name: `lights ${start}`, tree: Frame([{ at: [0, 0, 100, 100], kid: Fill(evening(d.scene, { top: start / 100, thing: d.thing ?? undefined })) }, { at: [8, start + 2, 84, (tall ? 86 : 94.5) - start - 2], v: 'middle', kid: words() }]) }))
}
export default {
  id: 'event/lantern-night', family: 'event', name: 'Lantern night',
  is: 'A dark page with lit lanterns, bulbs or one lamp above, fine tall letters, names in a list.', good: 'a concert, a dinner, a reading, a chess night, a gala, anything in the evening', not: 'a morning event, a sale, a lost pet, small children',
  kinds: ['event-flyer', 'poster', 'fundraiser-flyer'], tags: ['evening', 'elegant', 'music', 'culture', 'dark'],
  takes: { title: 48, line: 90, what: [0, 10], photo: false }, needs: ['title', 'day'], sizes: ['letter', 'a4', 'poster', 'post', 'story'], ways: ['ltr'], pxUnit: (page) => page.width / 640,
  pairs: PAIRS, themes: { indigo: { main: '#f0c674', accent: '#e07a4f', sun: '#ffd58a', paper: '#151a35' }, wine: { main: '#f2c98a', accent: '#d8654e', sun: '#ffd9a0', paper: '#2a1222' }, forest: { main: '#eac77c', accent: '#d9824a', sun: '#ffdf9a', paper: '#0f2622' }, ink: { main: '#e9cfa0', accent: '#c9774f', sun: '#ffe0a8', paper: '#17181d' } },
  scenes: { lanterns: { theme: 'indigo', on: ['lantern', 'festival', 'garden party', 'summer'] }, bulbs: { theme: 'forest', on: ['dinner', 'dance', 'party', 'supper', 'market'] }, lamp: { theme: 'wine', on: ['concert', 'recital', 'reading', 'chess', 'jazz', 'open mic', 'theater', 'talent'] } },
  one: page,
}
