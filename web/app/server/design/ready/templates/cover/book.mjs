// "Book": the cover of a cloth-bound book. A stamped frame, plants or stars at its sides, one thing in a round field, the title under
// it, the author at the foot. Content: families.mjs, `cover`.
import { Fill, Frame, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { binding, foils } from '../../art/binding.mjs'
import { after, Rule } from '../../art/blocks.mjs'

const small = (family, more) => ({ label: face(family, 600, [13, 14.6, 17], 1.3, { caps: true, spacing: 0.16, lines: 2, balance: true, ...more }) })
const PAIRS = {
  garamond: { head: face('EB Garamond', 600, [46, 76, 118], 0.98, { lines: 4, balance: true, spacing: -0.015 }), line: face('EB Garamond', 500, [20, 25, 32], 1.24, { italic: true, lines: 3, balance: true }), ...small('Josefin Sans') },
  bodoni: { head: face('Bodoni Moda', 700, [40, 66, 102], 1.02, { lines: 4, balance: true, spacing: -0.02 }), line: face('Bodoni Moda', 500, [18, 22, 28], 1.3, { italic: true, lines: 3, balance: true }), ...small('Josefin Sans') },
}
function page(d, c0) {
  const F = foils(c0.color), foil = F.foil, pale = F.pale, sea = d.scene === 'sea', foot = [d.who && ['who', d.who, foil, 'Who it is from'], d.host && ['host', d.host, pale, 'Company'], d.day && ['day', d.day, pale, 'Date']].filter(Boolean)
  // (a long title: its picture leaves, and the words have the whole height)
  const deep = foot.length > 2 && foot.some(([, v]) => String(v?.text ?? v).length > 30) ? 16 : 11, shapes = d.thing ? [[0.25, 42.5, d.thing], [0.225, 38.5, d.thing], [0.15, 22]] : [[0.175, 26], [0.15, 22]], end = sea ? 80 : 90
  const foiled = (kid) => ({ ...kid, h: (W, c) => kid.h(W, { ...c, color: { ...c.color, foil } }), put: (x, y, W, h, c, out) => kid.put(x, y, W, h, { ...c, color: { ...c.color, foil } }, out) })
  return shapes.map(([top, start, thing], i) => ({ name: `binding ${i + 1}`, tree: Frame([
    { at: [0, 0, 100, 100], kid: Fill(binding(d.scene, { thing, top })) },
    { at: [20.5, start, 59, end - deep - 2 - start], v: 'middle', kid: Stack([after(w('title', d.title, 'head', { align: 'center', color: foil, part: 'Title' }), [16, 22, 32]), w('line', d.line, 'line', { align: 'center', color: pale, part: 'Line' })]) },
    { at: [22, end - deep, 56, deep], v: 'bottom', kid: foot.length ? foiled(Stack([after(Rule('foot', { color: 'foil', thick: 1.4, share: 0.1 }), [11, 13, 17]), ...foot.map(([id, v, color, part], k) => after(w(id, v, 'label', { align: 'center', color, quiet: pale, part }), k < foot.length - 1 ? [8, 9, 11] : 0))])) : null },
  ].filter((b) => b.kid)) }))
}
export default {
  id: 'cover/book', family: 'cover', name: 'Bound book',
  is: 'A cloth-bound book with a stamped frame, climbing plants or stars, one small picture over the title, the author at the foot.', good: 'history, literature, a thesis, a family story, a guide, a yearly report with a story', not: 'software, sales numbers, a loud launch',
  kinds: ['presentation-cover', 'report-cover'], tags: ['classic', 'warm', 'story', 'culture'],
  takes: { title: 80, line: 100, photo: false }, needs: ['title'], sizes: ['wide'], ways: ['ltr'], pairs: PAIRS, pxUnit: (p) => p.width / 960,
  themes: { green: { main: '#1f4236', accent: '#cf6a45', sun: '#dcb25e', paper: '#f8f1df' }, wine: { main: '#5a1f2b', accent: '#d98452', sun: '#e0b768', paper: '#f9f1e4' }, blue: { main: '#1d3557', accent: '#d9785a', sun: '#e2bd6c', paper: '#f8f3e6' }, brown: { main: '#4b2f22', accent: '#c96a3f', sun: '#ddb161', paper: '#f8efdf' } },
  scenes: { leaves: { theme: 'green', on: ['history', 'garden', 'food', 'family', 'autumn'], shows: 'climbing leaves with berries' }, flowers: { theme: 'wine', on: ['love', 'women', 'art', 'spring', 'poetry'], shows: 'climbing flowers' }, stars: { theme: 'blue', on: ['night', 'dream', 'astronomy', 'stories', 'children'], shows: 'stars on threads' }, sea: { theme: 'blue', on: ['sea', 'travel', 'ship', 'islands', 'fishing'], shows: 'waves' }, fern: { theme: 'brown', on: ['nature', 'forest', 'science', 'field guide'], shows: 'ferns' } },
  one: page,
}
