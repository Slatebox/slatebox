// "Sprig": branches of eucalyptus and olive hanging in from two corners, the names large in the clearing, the facts small
// and calm under a fine line. For weddings, also with long names.
import { Fill, Frame, Line, Row, Stack, after } from '../../lib/flow.mjs'
import { face, runsInto, said, w } from '../../lib/theme.mjs'
import { brushes, draw, full, withColors } from '../../art/bold.mjs'
import { bloom, branch, fern, garden } from '../../art/blooms.mjs'

const text = { label: face('Lora', 500, [19.4, 20, 22.6], 1.3, { least: 11, balance: true, lines: 3 }), small: face('Lora', 400, [19, 22, 27], 1.36, { least: 11.6, balance: true }), fact: face('Lora', 500, [23.8, 28, 34.6], 1.3, { least: 12.6, balance: true }), line: face('Lora', 400, [20, 24, 30], 1.36, { least: 12, balance: true, lines: 4 }) }
const PAIRS = {
  garamond: { ...text, head: face('Cormorant Garamond', 500, [54, 92, 150], 0.97, { italic: true, balance: true, lines: 4, spacing: -0.015 }), big: face('Cormorant Garamond', 600, [30, 38, 50], 1.08, { balance: true, lines: 3 }) },
  vibes: { ...text, head: face('Great Vibes', 400, [58, 100, 160], 0.98, { balance: true, lines: 4 }), big: face('Cormorant Garamond', 600, [30, 38, 50], 1.08, { balance: true, lines: 3 }) },
}
/** The branches at the upper right, drawn in a box 480 wide from its corner. */
function hanging(p) {
  return fern(p, [[500, -10], [380, 60], [258, 62]], { n: 15, size: 30, w: 1.3 }) + fern(p, [[500, 60], [470, 170], [476, 268]], { n: 14, size: 22, w: 1.3 })
    + branch(p, [[500, -30], [400, 20], [292, 22], [196, 52]], { kind: 'round', n: 12, size: 54, tones: ['leaf3', 'leaf1'], from: 0.08, w: 3 })
    + branch(p, [[510, -6], [456, 74], [458, 158], [434, 226]], { kind: 'olive', n: 12, size: 50, tones: ['leaf1', 'leaf2', 'leaf3'], from: 0.06, w: 3.2, berries: 'petal1' })
    + branch(p, [[496, -10], [410, 50], [352, 112]], { kind: 'long', n: 9, size: 48, tones: ['leaf2', 'leaf1'], from: 0.1, w: 2.6 })
    + bloom(p, 'cosmos', 436, 48, 46, ['white', 'white2'], 12) + bloom(p, 'cosmos', 366, 22, 30, ['white', 'white2'], 40) + bloom(p, 'cosmos', 462, 122, 28, ['petal4', 'petal3'], 0)
}
/** What stands beside the lower branches keeps clear of their leaves. */
const inward = (kid, share = 0.84) => ({ ...kid, h: (w0, c) => kid.h(w0 * share, c), ...(kid.dip && { dip: (w0, c) => kid.dip(w0 * share, c) }), ...(kid.rise && { rise: (w0, c) => kid.rise(w0 * share, c) }), put: (x, y, w0, h0, c, out) => kid.put(x + (w0 * (1 - share)) / 2, y, w0 * share, h0, c, out) })
function page(d, c0) {
  const c = withColors(c0, garden), W = c.page.width, H = c.page.height, k = W / 480, tall = H / W > 1.6, p = brushes(c.color)
  const art = Fill((x, y, w0, h0) => draw('picture', 'Branches of eucalyptus and olive', [x, y, w0, h0], `<g transform="translate(${(480 * k * 0.06).toFixed(1)} 0) scale(${(k * 0.94).toFixed(4)})">${hanging(p)}</g><g transform="translate(${w0} ${h0 - (tall ? 90 * k : 0)}) scale(${(-k * 0.92).toFixed(4)})">${hanging(p)}</g>`, c))
  const center = (id, v, role, part, o = {}) => v && w(id, v, role, { align: 'center', part, quiet: 'quiet', ...o }), few = (list) => { const all = list.filter(Boolean); return all.length ? Stack(all.map((one) => after(one, [8, 11, 15]))) : null }
  const facts = [few([center('day', d.day, 'fact', 'When'), center('time', d.time, 'fact', 'Time')]), few([center('place', d.place, 'fact', 'Where'), center('address', d.address, 'small', 'Address', { color: 'soft' })])].filter(Boolean)
  // the names are the first thing: who, if they gave it, else the title
  const names = said(d.who)?.text ? d.who : d.title, second = said(d.who)?.text ? d.title : null, short = H / W < 1.3, top0 = tall ? 25 : short ? 28 : 25, high0 = tall ? 46 : short ? 47 : 52
  // ("We invite you to share in" runs on into what it is: the names stand over it then)
  const over = second && runsInto(d.lead) === 'title', head = (gap) => after(center('who', names, 'head', second ? 'Who' : 'Title', second || said(names).text.length > 30 ? {} : { lines: 2 }), gap), lead = (gap) => d.lead && after(center('lead', d.lead, 'label', 'Opening line', { color: 'soft' }), gap)
  return [0, tall ? 2 : 4.5].map((more) => { const top = top0 - more, high = high0 + 2 * more; return { name: more ? 'clearing, much to say' : 'clearing', tree: Frame([
    { at: [0, 0, 100, 100], kid: art },
    { at: [16, top, 68, high], kid: full(Stack([
      ...(over ? [head([22, 32, 46]), lead([13, 17, 24])] : [lead([16, 22, 32]), head(second ? [22, 32, 46] : [30, 46, 60])]),
      second && after(center('title', second, 'big', 'Title', { color: 'accentWord' }), [15, 21, 30]), d.line && after(center('line', d.line, 'line', 'Line', { color: 'soft' }), [16, 24, 36]),
      facts.length && after({ h: () => 2, put: (x, y, w0, h0, cc, out) => Line('rule', 'accent', 2).put(x + w0 / 2 - 24 * k, y, 48 * k, h0, cc, out) }, [16, 22, 32]), ...facts.map((f) => after(inward(f), [14, 19, 27])),
      ...(d.notes ?? []).slice(0, 2).map((n, i) => after(inward(center(`note${i + 1}`, n.text, 'small', `Note ${i + 1}`, { color: 'soft' })), [9, 12, 17])), d.rsvp && inward(center('rsvp', d.rsvp, 'label', 'Answer by', { color: 'accentWord' })),
    ].filter(Boolean), { fills: true, middle: true }), high) },
  ]) } })
}
export default {
  id: 'invite/sprig', family: 'invite', name: 'Sprig',
  is: 'Branches and small white flowers from two corners, large flowing names in the clearing.', good: 'a wedding, an engagement, a baptism, a garden party, a shower', not: 'a loud party, a child who wants dinosaurs',
  kinds: ['wedding-invitation', 'save-the-date', 'baby-shower-invitation', 'birth-announcement', 'graduation-announcement', 'party-invitation'], tags: ['tender', 'natural', 'formal'],
  takes: { title: 44, who: 60, line: 90, notes: [0, 2], photo: false }, needs: ['title'], sizes: ['5x7', 'story', 'post'], ways: ['ltr'], pxUnit: (page) => (page.width / 480) * 0.612,
  pairs: PAIRS, themes: { sage: { main: '#2f4a3c', accent: '#b5653f', sun: '#e0b04a', paper: '#fdfaf3' }, rose: { main: '#4a3b46', accent: '#c25f6d', sun: '#e7b352', paper: '#fdf4f1' }, blue: { main: '#28435c', accent: '#8a6a3a', sun: '#e6bd63', paper: '#f5f8f9' }, night: { main: '#a9c9b4', accent: '#e9a58a', sun: '#f0c566', paper: '#1c2f2a' } },
  one: page,
}
