// "Photo notice": one thing to look for, seen from across the street. A huge word, their photo in a white frame, the plain facts, the
// phone number as large as the page is wide. Until they put a photo in, our drawing of the thing stands there. Content: families.mjs, `event`.
import { Fill, Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, w } from '../../lib/theme.mjs'
import { photoPlace, waiting } from '../../art/shelf.mjs'
import { after, r } from '../../art/blocks.mjs'

const sans = (weight, size, more) => face('Libre Franklin', weight, size, 1.3, { balance: true, ...more })
const plain = { line: sans(500, [17, 22, 30], { lines: 5, least: 12.5 }), label: sans(700, [11.4, 13, 16], { caps: true, spacing: 0.07, least: 10.8 }), labelX: sans(700, [14.4, 15.6, 18], { caps: true, spacing: 0.06 }), fact: sans(600, [18, 25, 36], { lines: 4, least: 13 }), factX: sans(600, [23, 28, 38], { lines: 4, least: 13 }), address: sans(500, [14.5, 18, 25], { lines: 3, least: 12 }), act: sans(600, [17, 21, 28], { lines: 2, least: 12 }), alone: sans(600, [22, 28, 38], { lines: 3, least: 14 }) }
const PAIRS = {
  extra: { head: face('Sofia Sans Extra Condensed', 900, [58, 190, 400], 0.86, { caps: true, balance: true, lines: 2, spacing: -0.005 }), phone: face('Sofia Sans Extra Condensed', 900, [40, 90, 190], 0.8, { lines: 1, give: 0.4 }), ...plain },
  bitter: { head: face('Bitter', 800, [48, 130, 260], 0.94, { balance: true, lines: 2, spacing: -0.03 }), phone: face('Bitter', 800, [30, 66, 140], 0.86, { lines: 1, give: 0.4, spacing: -0.02 }), ...plain },
}
/** Their photo in a white frame, or our drawing of the thing in it. noPhoto: nobody spoke of a photo, so no page says "Your photo here". */
const framed = (d) => (x, y, W, H, c) => { const e = 9 * c.u, box = [x + e, y + e, W - 2 * e, H - 2 * e]; return [{ id: 'frame', part: 'Frame', x: r(x), y: r(y), w: r(W), h: r(H), style: { backgroundColor: '#ffffff' } }, ((d.scene === 'photo' && !d.noPhoto) || !d.thing ? photoPlace(d) : waiting(d, 'hill3'))(...box.map(r), c)] }
function page(d, c) {
  const X = c.page.unit === 'px' ? 'X' : '', tall = c.page.height / c.page.width > 1.6, L = d.labels
  // (with nobody to call and nothing to do, the day stands large at the foot; with no day either, the picture takes the room)
  const none = !d.reach && !d.act, dayLoud = !d.reach && d.day && String(d.day.text ?? d.day).length <= 20
  const facts = [['day', L.day, dayLoud ? null : d.day], ['time', L.time, d.time], ['place', L.place, d.place], ['price', L.price, d.price]].filter(([, , v]) => v), what = (d.what ?? []).slice(0, 3)
  const fact = ([id, name, v]) => Stack([after(w(`${id}_label`, name, `label${X}`, { color: 'accentWord', part: `${name} (label)` }), [7, 9, 12]), w(id, v, `fact${X}`, { quiet: 'soft', part: name }), id === 'place' && d.address ? { h: (_, k) => 8 * k.u, put() {} } : null, id === 'place' ? w('address', d.address, 'address', { color: 'soft', part: 'Address' }) : null].filter(Boolean))
  const tell = Stack([after(w('line', d.line, 'line', { quiet: 'soft', part: 'Description' }), what.length ? [13, 17, 25] : 0), ...what.map((x, i) => after(w(`what${i + 1}`, x.text ?? x, 'line', { color: 'soft', quiet: 'soft', part: `Line ${i + 1}` }), [8, 10, 15]))])
  // (four of them, or long ones on a screen: two and two)
  const acrossOr = (all) => (all.length > 2 && (X || all.length > 3) ? Stack([after(Row(all.slice(0, 2), { gap: 26 }), [9, 16, 24]), Row([all[2], all[3] ?? Stack([])], { gap: 26 })]) : Row(all, { gap: 26 }))
  const col = facts.length ? Stack(facts.map((f) => after(fact(f), [12, 16, 24]))) : null, some = d.line || what.length
  // (with nobody to call, what to do is what stands there; with neither, only the foot of the page is colored)
  const loud = !d.reach && !dayLoud && d.act && d.act.length <= 26
  // the lower the title, the larger the picture: two ways to share the page
  const T = tall ? [13, 15] : d.host ? [6.9, 14.4] : [3.6, 17.5], bare = none && !dayLoud, P0 = tall ? [30.5, bare ? 42 : 33] : [23, bare ? 49 : 41], B0 = tall ? [bare ? 74.6 : 65.6, bare ? 16 : 13] : [bare ? 74.5 : 66.5, bare ? 16.5 : 14.5], F = bare ? [93, 7] : tall ? [80.4, 19.6] : [82.8, 17.2]
  // (much to tell: the picture gives some of its height to the words)
  return [[0], [8], [16], ...(X ? [[22], ...(facts.length > 2 ? [[14, true], [27, true]] : [])] : [])].map(([give, under]) => { // (under: what is told over the facts, not beside them)
    const P = [P0[0], P0[1] - give], B = [B0[0] - give, B0[1] + give]; return { name: give ? `notice, ${give} for the words${under ? ', under each other' : ''}` : 'notice', tree: Frame([
    { at: [0, 0, 100, P[0] + P[1] * 0.42], kid: Fill((x, y, W, H, k) => ({ id: 'band', part: 'Band', x, y, w: r(W), h: r(H), style: { backgroundColor: k.color.main } })) },
    { at: [6, tall ? T[0] - 1.9 : 3.8, 88, 1.9], v: 'middle', kid: w('host', d.host, `label${X}`, { align: 'center', color: 'sunWord', quiet: 'sunWord', lines: 1, part: 'Who it is from' }), most: 0.9 },
    { at: [6, T[0], 88, T[1]], v: 'middle', framed: true, kid: w('title', d.title, 'head', { align: 'center', color: 'onBand', part: 'Title' }) },
    { at: [6, P[0], 88, P[1]], kid: Fill(framed(d)) },
    { at: [6, B[0], 88, B[1]], v: 'middle', kid: some && col && under ? Stack([after(tell, [9, 17, 26]), acrossOr(facts.map(fact))]) : some && col ? Row([tell, col], { cols: [X ? 1 : 1.45, 1], gap: X ? 24 : 30 }) : some ? what.length ? tell : w('line', d.line, 'alone', { align: 'center', part: 'Description' }) : facts.length ? acrossOr(facts.map(fact)) : null },
    { at: [0, F[0], 100, F[1]], kid: Fill((x, y, W, H, k) => ({ id: 'foot', part: 'Band', x, y: r(y), w: r(W), h: r(H), style: { backgroundColor: k.color.main } })) },
    { at: [6, F[0] + 2, 88, 2.8], v: 'middle', most: 0.9, kid: loud ? null : w('act', d.act, 'act', { align: 'center', color: 'sunWord', quiet: 'sunWord', part: 'What to do' }) },
    { at: [6, F[0] + (loud ? 2.4 : d.act ? 5.6 : 2.6), 88, (tall ? 8.6 : 9.6) + (d.act ? 0 : 2)], v: 'middle', framed: true, kid: dayLoud ? w('day', d.day, 'phone', { align: 'center', color: 'onBand', quiet: 'onBand', part: L.day }) : loud ? w('act', d.act, 'phone', { align: 'center', color: 'onBand', quiet: 'onBand', part: 'What to do' }) : w('reach', d.reach, 'phone', { align: 'center', color: 'onBand', quiet: 'onBand', part: 'How to reach us' }) },
  ]) } })
}
export default {
  id: 'event/photo-notice', family: 'event', name: 'Photo notice',
  is: 'One huge word, a photo in a white frame over half the page, plain facts and a phone number across the whole width.', good: 'a lost pet, a house or a car for sale, a missing thing, somebody to meet, hiring', not: 'a concert, a wedding, long programs, a page without a phone or a place',
  kinds: ['lost-pet-flyer', 'service-flyer', 'hiring-flyer', 'event-flyer', 'poster', 'sale-flyer'], tags: ['urgent', 'photo', 'plain', 'street'],
  takes: { title: 26, line: 90, what: [0, 3], photo: [0, 1] }, needs: ['title', 'reach'], sizes: ['letter', 'a4', 'post', 'story', 'poster'], ways: ['ltr'], pairs: PAIRS, pxUnit: (p) => p.width / 640,
  themes: { red: { main: '#b3261e', accent: '#b3261e', sun: '#ffd84d', paper: '#fffdf8' }, navy: { main: '#17375e', accent: '#c0441f', sun: '#ffcf5a', paper: '#fdfcf8' }, green: { main: '#1d5a43', accent: '#b5481f', sun: '#ffd566', paper: '#fdfcf5' }, black: { main: '#22242a', accent: '#b3401f', sun: '#ffd24a', paper: '#fffdf7' } },
  scenes: { plain: { theme: 'navy', on: ['hiring', 'meet'] }, photo: { theme: 'red', on: ['lost', 'missing', 'stolen', 'found', 'for sale', 'house'] } },
  one: page,
}
