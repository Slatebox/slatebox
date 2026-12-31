// "Garland": leaves and flowers hang over the words, somebody small sits in the grass below. The name is the first thing to see.
// Drawn page (Frame). Content: families.mjs, `invite`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, runsInto, thing, w } from '../../lib/theme.mjs'
import { nursery } from '../../art/nursery.mjs'
import { after } from '../../art/blocks.mjs'

const sans = (weight, size, more) => face('DM Sans', weight, size, 1.42, { balance: true, least: 11, ...more })
const plain = { lead: sans(400, [18, 22, 30], { tall: 1.36, lines: 3 }), day: sans(600, [21, 27, 38], { tall: 1.3, lines: 3 }), small: sans(400, [17.6, 21, 29], { lines: 5 }), place: sans(600, [21, 26, 36], { tall: 1.3, lines: 3 }), placeX: sans(600, [18.8, 22, 30], { tall: 1.3, lines: 3 }), smallX: sans(400, [14.8, 16.4, 20], { lines: 5 }), leadX: sans(400, [15, 18, 23], { tall: 1.36, lines: 3 }) }
const PAIRS = {
  playfair: { head: face('Playfair Display', 500, [44, 74, 112], 1.02, { italic: true, balance: true, lines: 4, spacing: -0.01 }), title: face('Playfair Display', 500, [27, 38, 58], 1.14, { italic: true, balance: true, lines: 3 }), ...plain },
  dancing: { head: face('Dancing Script', 600, [50, 86, 130], 0.98, { balance: true, lines: 4 }), title: face('Dancing Script', 600, [32, 43, 58], 1.08, { balance: true, lines: 3 }), ...plain },
}
/** What they asked to see by its name ("ducks but tasteful") stands in the grass where nobody of ours sits then. */
const own = (d, foot) => Fill((x, y, W, H, k) => { const h = H * foot * 0.8; return thing('own', d.asked, [x + W / 2 - h * 0.7, y + H * 0.985 - h, h * 1.4, h], k, { pad: 0, stand: 'floor', part: 'Drawing' }) })
function page(d0, c) {
  const d = d0.asked ? { ...d0, scene: 'flowers' } : d0
  const tall = c.page.height / c.page.width > 1.6, square = c.page.height / c.page.width < 1.2, X = c.page.unit === 'px' ? 'X' : '', q = 'soft'
  // the name large; when nobody gave one, what it is
  const named = d.who && !d.who.sample, big = named ? ['who', d.who, 'Who it is for'] : ['title', d.title, 'Title'], other = named ? ['title', d.title, 'Title'] : ['who', d.who, 'Who it is for']
  const line = (id, v, role, part, gap, color = 'ink') => after(w(id, v, role, { align: 'center', color, quiet: q, part }), gap)
  const words = Stack([
    ...(named && other[1] && runsInto(d.lead) === 'title' ? [line(big[0], big[1], 'head', big[2], [23, 32, 48], 'accentWord'), line('lead', d.lead, `lead${X}`, 'First line', [12, 16, 24], 'soft')] : [line('lead', d.lead, `lead${X}`, 'First line', [18, 25, 38], 'soft'), line(big[0], big[1], 'head', big[2], [23, 32, 48], 'accentWord')]), line(other[0], other[1], 'title', other[2], [17, 24, 36], 'main'), line('line', d.line, `lead${X}`, 'Line', [17, 24, 36], 'soft'),
    line('day', d.day, 'day', d.labels.day, [10, 12, 17]), line('time', d.time, 'day', d.labels.time, [14, 18, 27]), line('place', d.place, `place${X}`, d.labels.place, d.address ? [7, 8, 11] : [14, 18, 27]), line('address', d.address, `small${X}`, 'Address', [14, 18, 27], 'soft'),
    ...(d.notes ?? []).slice(0, 3).map((n, i) => line(`note${i + 1}`, n.text ?? n, `small${X}`, `Note ${i + 1}`, [8, 10, 15], 'soft')), line('rsvp', d.rsvp, `small${X}`, 'How to answer', 0, 'accentWord'),
  ])
  return (tall ? [[25, 72, 0.17, 0.2]] : square ? [[21, 76, 0.2, 0.2], [18, 85, 0.155, 0.12]] : d.scene === 'flowers' && !d.asked ? [[19.5, 86, 0.17, 0.2]] : [[19.5, 74, 0.17, 0.235], [18.5, 79, 0.155, 0.185]]).map(([a, b, top, foot], i) => ({ name: `page ${i}`, tree: Frame([{ at: [0, 0, 100, 100], kid: Fill(nursery(d.scene, { top, foot })) }, d.asked && { at: [0, 0, 100, 100], kid: own(d, foot) }, { at: [11, a, 78, b - a], v: 'middle', kid: words }]) }))
}
export default {
  id: 'invite/garland', family: 'invite', name: 'Garland',
  is: 'Leaves and small flowers hang over the words; a rabbit, a bird or a shell sits below. Soft and light.', good: 'a baby shower, a birth, a baptism, a child’s first birthday, a garden party', not: 'a loud party, a company event, a sad message',
  kinds: ['baby-shower-invitation', 'birth-announcement', 'birthday-invitation', 'party-invitation', 'wedding-invitation', 'save-the-date'], tags: ['soft', 'baby', 'spring', 'family', 'floral'],
  takes: { who: 60, title: 44, notes: [0, 3], photo: false }, needs: ['title', 'day'], sizes: ['5x7', 'post', 'story', 'square'], ways: ['ltr'], pairs: PAIRS, pxUnit: (p) => p.width / 620,
  themes: { sage: { main: '#4c6b55', accent: '#b0574f', sun: '#f0b95a', paper: '#fdf9f1' }, sky: { main: '#41687f', accent: '#b65b52', sun: '#f2c062', paper: '#f7fafb' }, blush: { main: '#5f6b4c', accent: '#b64f68', sun: '#efb865', paper: '#fdf4f1' }, butter: { main: '#5a6a3c', accent: '#b8622d', sun: '#efb23e', paper: '#fffaea' } },
  scenes: { flowers: { theme: 'blush', on: [] }, rabbit: { theme: 'sage', on: ['baby', 'shower', 'first birthday', 'easter'] }, bird: { theme: 'butter', on: ['birth', 'spring', 'garden'] }, shell: { theme: 'sky', shows: ['shell'], on: ['baptism', 'christening', 'sea', 'beach', 'bautizo'] } },
  one: page,
}
