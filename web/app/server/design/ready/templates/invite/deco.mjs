// "Deco": an evening in gold line on a dark page. A fan of rays carries the number they gave (50, 1927) or two glasses; the
// name large in Limelight, the facts between two fine rules, scales along the foot.
import { Fill, Frame, Line, Row, Stack, after } from '../../lib/flow.mjs'
import { face, runsInto, said, w } from '../../lib/theme.mjs'
import { brushes, coupes, fan, frame, rect, scales } from '../../art/deco.mjs'
import { circle, contrast, draw, full, mix, withColors } from '../../art/bold.mjs'

const text = { label: face('Josefin Sans', 600, [17.6, 18.6, 21], 1.3, { caps: true, spacing: 0.16, least: 10.7, balance: true, lines: 3 }), small: face('Josefin Sans', 400, [19, 23.5, 30], 1.3, { least: 11.4, balance: true }), fact: face('Josefin Sans', 600, [22, 29, 38], 1.24, { least: 12.6, balance: true }), line: face('Josefin Sans', 400, [21, 26, 33], 1.28, { least: 12, balance: true, lines: 4 }) }
const PAIRS = {
  limelight: { ...text, head: face('Limelight', 400, [38, 66, 104], 1.02, { balance: true, lines: 4 }), big: face('Limelight', 400, [22, 27, 34], 1.14, { balance: true, lines: 3 }), number: face('Limelight', 400, [60, 90, 130], 1, { lines: 1 }) },
  poiret: { ...text, head: face('Poiret One', 400, [42, 72, 112], 1.0, { balance: true, lines: 4, caps: true, spacing: 0.01 }), big: face('Josefin Sans', 600, [21, 25, 31], 1.22, { balance: true, lines: 3 }), number: face('Poiret One', 400, [64, 96, 140], 1, { lines: 1 }) },
}
// (gold that shows on the page, whatever color of theirs it comes from)
const more = (color) => { const sun = contrast(color.sun, color.main) >= 3.4 ? color.sun : color.sunWord; return { ground: color.main, sun, 'sun-pale': mix(sun, '#ffffff', 0.55) } }
/** A number the evening is about, as they said it: "50", "1927". Never worked out, only found. */
const number = (d) => { for (const v of [d.title, d.who, d.line, d.lead]) { const found = String(said(v)?.text ?? '').match(/(?<![\d.,:$€£])(\d{2}|\d{4})(?=(st|nd|rd|th)?\b)(?![\d.,:]*\d)/); if (found && !/\b(am|pm|h)\b/i.test(String(said(v).text).slice(found.index, found.index + 7))) return found[1] } return null }
function page(d, c0) {
  const c = withColors(c0, more), W = c.page.width, H = c.page.height, tall = H / W > 1.6, u = W / 480, no = number(d), wide = 1.15 * u, r = W * (tall ? 0.38 : 0.335), fanY = tall ? H * 0.315 : r + H * 0.036
  const art = Fill((x, y, w0, h0) => { const p = brushes(c.color)
    return draw('picture', no ? 'A fan of gold rays' : 'A fan of gold rays over two glasses', [x, y, w0, h0], rect(-1, -1, w0 + 2, h0 + 2, p.fill('main')) + scales(p, w0, H - (tall ? W * 0.4 : W * 0.115), H, 9, wide * 0.9) + rect(0, H - (tall ? W * 0.4 : W * 0.115) - 8 * u, w0, 3 * u, p.fill('sun'))
      + fan(p, w0 / 2, fanY, r * 0.47, r, 23, { wide: wide, from: 180, to: 360 }) + circle(w0 / 2, fanY, r * 0.43, p.line('sun', wide * 1.6)) + circle(w0 / 2, fanY, r * 0.39, p.line('sun', wide * 0.7)) + rect(0, fanY + wide, w0, r * 0.5, p.fill('main')) + (no ? '' : coupes(p, w0 / 2, fanY - (r / 395) * 47, r / 395))
      + rect(W * 0.12, fanY, W * 0.76, wide * 1.8, p.fill('sun')) + rect(W * 0.17, fanY + wide * 4.6, W * 0.66, wide * 0.8, p.fill('sun')), c) })
  const top = (fanY / H) * 100 + 3, foot = 100 - ((tall ? W * 0.4 : W * 0.115) / H) * 100 - 4.2, high = foot - top
  const center = (id, v, role, part, o = {}) => v && w(id, v, role, { align: 'center', color: 'onBand', quiet: 'onBandQuiet', part, ...o })
  const pair = (a, b) => { const both = [a, b].filter(Boolean); return both.length ? Stack(both.map((k) => after(k, [8, 10.5, 14]))) : null }
  const facts = [pair(center('day', d.day, 'fact', 'When'), center('time', d.time, 'fact', 'Time')), pair(center('place', d.place, 'fact', 'Where'), center('address', d.address, 'small', 'Address'))].filter(Boolean), title = d.title, who = d.who
  const ways = [false, true].map((under) => ({ name: under ? 'facts under' : 'facts beside', tree: Frame([
    { at: [0, 0, 100, 100], kid: art },
    no && { at: [50 - (25 * r) / W, ((fanY - r * 0.295) / H) * 100, (50 * r) / W, ((r * 0.23) / H) * 100], v: 'middle', kid: center('number', { text: no }, 'number', 'Number', { color: 'sunWord' }) },
    { at: [10, top, 80, high], kid: full(Stack([
      d.lead && after(center('lead', d.lead, 'label', 'Opening line', { color: 'sunWord' }), [15, 21, 30]),
      ...(who && runsInto(d.lead) === 'names' ? [after(center('who', who, 'head', 'Who'), [16, 24, 36]), after(center('title', title, 'big', 'Title', { color: 'sunWord' }), [15, 21, 32])] : [after(center('title', title, 'head', 'Title'), [16, 24, 36]), who && after(center('who', who, 'big', 'Who', { color: 'sunWord' }), [15, 21, 32])]), d.line && after(center('line', d.line, 'line', 'Line'), [16, 24, 36]),
      facts.length && after(Stack([after(Line('rule1', 'sunWord', 2), [14, 18, 25]), after(under || facts.length < 2 ? Stack(facts.map((f) => after(f, [10, 14, 20]))) : Row(facts, { gap: 22 }), [14, 18, 25]), Line('rule2', 'sunWord', 2)]), [14, 19, 28]),
      ...(d.notes ?? []).slice(0, 2).map((n, i) => after(center(`note${i + 1}`, n.text, 'small', `Note ${i + 1}`), [8, 11, 16])),
      center('rsvp', d.rsvp, 'label', 'Answer by', { color: 'sunWord' }),
    ], { fills: true, middle: true }), high) },
  ].filter(Boolean)) }))
  return ways
}
export default {
  id: 'invite/deco', family: 'invite', name: 'Deco evening',
  is: 'Gold fans and fine lines on a dark page, the name large, a number in the fan if there is one.', good: 'a round birthday, an anniversary, New Year, a gala, an evening wedding', not: 'small children, a picnic, a sad message',
  kinds: ['birthday-invitation', 'party-invitation', 'wedding-invitation', 'save-the-date'], tags: ['formal', 'evening', 'festive'],
  takes: { title: 44, who: 60, line: 90, notes: [0, 2], photo: false }, needs: ['title'], sizes: ['5x7', 'story', 'post'], ways: ['ltr'], pxUnit: (page) => (page.width / 480) * 0.612,
  pairs: PAIRS, themes: { midnight: { main: '#111a33', accent: '#c9553d', sun: '#e2b566', paper: '#fbf3e2' }, emerald: { main: '#0c3b30', accent: '#c9553d', sun: '#e6bd6c', paper: '#fbf5e4' }, oxblood: { main: '#4a1020', accent: '#d98a5b', sun: '#ecc27a', paper: '#fdf3e6' }, ink: { main: '#1a1716', accent: '#b5533c', sun: '#d9a566', paper: '#fbf4ea' } },
  one: page,
}
