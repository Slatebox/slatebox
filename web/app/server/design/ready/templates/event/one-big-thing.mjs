// "One big thing": a page of one strong color, the thing itself half a page tall on a round light, the title as large as it goes,
// and the facts in one narrow ruled column beside it. For lessons, jobs, classes, a single event.
import { Fill, Frame, Line, Row, Stack, after } from '../../lib/flow.mjs'
import { callsOut, face, w } from '../../lib/theme.mjs'
import { draw } from '../../art/bold.mjs'
import { brushes } from '../../art/church.mjs'
import { THINGS, joined, readable, scene, textOf, thingMarks } from '../../art/bits.mjs'
import { circle, path, rect } from '../../../../../imports/api/common/design/lines.mjs'


const label = face('Space Grotesk', 700, [12, 14.5, 18], 1.2, { caps: true, spacing: 0.06, least: 10.8 }), small = face('Space Grotesk', 500, [13.5, 18, 24], 1.24, { least: 11.8, balance: true }), line = face('Space Grotesk', 500, [16, 26, 36], 1.22, { balance: true }), fact = face('Space Grotesk', 700, [19, 26, 38], 1.16, { balance: true, lines: 4, least: 13 }), foot = face('Space Grotesk', 700, [15, 20, 27], 1.2, { least: 12 })
const PAIRS = {
  anton: { head: face('Anton', 400, [38, 120, 260], 1.02, { caps: true, balance: true, lines: 4, give: 0.7 }), big: face('Anton', 400, [24, 40, 62], 1.08, { caps: true, balance: true, lines: 3 }), line, label, small, fact, foot },
  shoulders: { head: face('Big Shoulders', 900, [40, 128, 280], 0.94, { caps: true, balance: true, lines: 4, give: 0.7 }), big: face('Big Shoulders', 800, [26, 44, 68], 1, { caps: true, balance: true, lines: 3 }), line, label, small, fact, foot },
}
/** A thing that is wider than tall sits low: the light comes up behind it like a sun. */
const lying = (name) => THINGS[name].w > THINGS[name].h * 1.18
/** The round light, the ground and the thing on it, in one drawing. cx, r: hundredths of the width; ground: units of height. */
const stage = (d, { cx, r, box, ground, bare = false }) => Fill((x, y, W, H, c) => {
  const p = brushes(c.color), g = H - ground, [bx, by, bw, bh] = box.map((v, i) => (v / 100) * (i % 2 ? H : W)), low = lying(d.thing ?? 'megaphone'), [marks, tokens, says] = thingMarks(d.thing ?? 'megaphone', [bx, by, bw, g - by + H * 0.004], c, { on: 'page' })
  if (bare) return draw('picture', 'A plain page of one color with a bright band at its foot', [x, y, W, H], rect(0, 0, W, H, p.fill('main')) + rect(0, g, W, H - g, p.fill('sun')), c)
  const X = (cx / 100) * W, R = (r / 100) * W, Y = g - R * (low ? 0.34 : 0.88)
  return scene('picture', [x, y, W, H], [0, 0, W, H], rect(0, 0, W, H, p.fill('main')) + `<clipPath id="g"><path d="M0 0H${W}V${g.toFixed(1)}H0Z"/></clipPath><g clip-path="url(#g)">${circle(X, Y, R, p.fill('paper'))}${circle(X, Y, R * 0.83, p.line('sun', R * 0.045))}</g>` + rect(0, g, W, H - g, p.fill('sun')) + path(`M${(bx + bw * 0.02).toFixed(1)} ${(g + 1).toFixed(1)}H${(bx + bw * 0.98).toFixed(1)}L${(bx + bw * 1.1).toFixed(1)} ${(g + ground * 0.3).toFixed(1)}H${(bx + bw * 0.1).toFixed(1)}Z`, p.fill('deep', 0.16)) + marks, says, c, tokens)
})
function column(d, c, { most = 6, act = true, as = 'rule' } = {}) {
  const L = d.labels, on = 'onBand', quiet = 'onBandQuiet', rule = (i) => ({ ...Line(`${as}_${i}`, 'onBandQuiet', 2), after: [9, 13, 20] }), rows = []
  const add = (kids) => { const some = kids.filter(Boolean); if (some.length) rows.push(after(Stack([rule(rows.length + 1), ...some]), [12, 18, 28])) }
  add([d.day && after(w('day', d.day, 'big', { color: 'sunWord', part: 'Day' }), [8, 11, 15]), w('time', d.time, 'fact', { color: on, quiet, part: 'Time' })])
  add([d.place && after(w('place', d.place, 'fact', { color: on, quiet, part: 'Place' }), [7, 9, 13]), w('address', d.address, 'small', { color: quiet, part: 'Address' })])
  for (const [i, x] of (d.what ?? []).slice(0, most).entries()) add([w(`what${i + 1}`, x.text?.text !== undefined ? x.text : x.text ?? x, 'small', { color: on, quiet, part: `What there is ${i + 1}` })])
  const last = joined([d.price, act && d.act])
  add([w('act', last, 'small', { color: on, quiet, part: L.act })])
  if (callsOut(d)) add([w('reach', d.reach, 'big', { color: 'sunWord', part: 'How to reach us' })])
  return Stack(rows)
}
/** When and where at the left, what there is at the right. */
const columns = (d, c) => Row([column({ ...d, what: [], price: null, act: null, reach: null }, c), column({ ...d, day: null, time: null, place: null, address: null }, c, { most: 8, as: 'rule_b' })], { gap: 28 })
/** With this much at the right there is no room for the thing: the page is words. */
const crowded = (d) => (d.what ?? []).length + (d.price || d.act ? 1 : 0) > 2
function page(d, c) {
  const screen = c.page.unit === 'px', ratio = c.page.height / c.page.width, story = ratio > 1.6, square = ratio < 1.1, on = readable(c, 'sun'), n = (d.what ?? []).length, H = c.page.height, W = c.page.width
  const ground = (story ? 0.15 : screen ? 0.075 : 0.07) * H, foot = 100 - (ground / H) * 100, long = textOf(d.title).length
  // (more to say on the side: the title gives some of its height)
  const head = story ? 31 : square ? 33 : n > 3 ? 27 : long < 13 ? 30 : 36, top = story ? 13 : 4.6, under = top + (screen ? 4.4 : 3.8) + head + (long < 16 && !story && !square && n <= 3 ? 3.4 : 2)
  const calls = callsOut(d), reach = (at, o = {}) => ({ at, v: 'middle', kid: w('reach', calls ? null : d.reach, 'foot', { color: on, quiet: on, lines: 1, part: 'How to reach us', ...o }) })
  const host = { at: [7, top, 86, screen ? 2.8 : 2.2], kid: Row([w('host', d.host, 'label', { color: 'onBand', quiet: 'onBandQuiet', lines: 1, part: 'Who it is from' })]) }
  // (nothing to say beside it: the thing in the middle, as large as a poster's one picture should be, and the line under the title)
  const told = Boolean(d.day || d.time || d.place || d.address || n || d.price || d.act || calls)
  if (!told) { const high = story ? 28 : 34, low = top + 4 + high; return [{ name: 'the thing alone', tree: Frame([
    { at: [0, 0, 100, 100], kid: stage(d, { cx: 50, r: square ? 30 : 39, box: [square ? 27 : 19, low + 11, square ? 46 : 62, 0], ground }) }, host,
    { at: [7, top + 4, 86, high], v: 'middle', kid: w('title', d.title, 'head', { align: 'center', color: 'onBand', part: 'Title' }) }, { at: [12, low + 2, 76, 7], kid: w('line', d.line, 'line', { align: 'center', color: 'onBand', part: 'Line' }), most: 0.9 },
    reach([7, foot + (100 - foot) * (story ? 0.12 : 0.2), 86, (100 - foot) * (story ? 0.3 : 0.44)], { align: 'center' }),
  ]) }] }
  const base = (name, col, pic, much = 0, both = false) => { const high = head - much, low = under - much; return { name, tree: Frame([
    { at: [0, 0, 100, 100], kid: stage(d, { ...pic, ground, bare: both && crowded(d) }) }, host,
    { at: [7, top + (screen ? 4.4 : 3.8), 86, high], v: 'top', kid: w('title', d.title, 'head', { color: 'onBand', part: 'Title' }) },
    // (on paper a few words have the width of the title over the thing: what the job is, whom it is for)
    { at: [7, low, much ? 86 : !screen && textOf(d.line).length <= 44 ? 62 : col[0], much ? 5 : 9], kid: w('line', d.line, 'line', { color: 'onBand', part: 'Line' }), most: 0.8 },
    { at: [7, low + (d.line ? (much ? 6 : 11) : 0), col[0], foot - low - (d.line ? (much ? 6 : 11) : 0) - 2.6], v: 'bottom', kid: both ? columns(d, c) : column(d, c, { most: 8 }), most: 0.9 },
    reach([7, foot + (100 - foot) * (story ? 0.12 : 0.2), 86, (100 - foot) * (story ? 0.3 : 0.44)]),
  ]) } }
  // (much to say: the words get the wider part, the thing stands small in the corner)
  if (story) return [base('story', [39], { cx: 75, r: 28, box: [54, 53, 42, 0] }), base('story, much to say', [60], { cx: 85, r: 17, box: [74, 62, 23, 0] }, 6), base('story, two columns', [86], { cx: 87, r: 11, box: [80, 72, 14, 0] }, 8, true)]
  if (square) return [base('square', [44], { cx: 78, r: 24, box: [60, 46, 36, 0] }), base('square, much to say', [62], { cx: 86, r: 15, box: [76, 60, 21, 0] }, 8), base('square, two columns', [86], { cx: 88, r: 9, box: [82, 76, 12, 0] }, 10, true)]
  return [base('page', [38], { cx: 75, r: 28.5, box: [53.5, 50, 43, 0] }), base('page, much to say', [58], { cx: 84, r: 18, box: [72, 60, 25, 0] }, Math.max(0, head - 28)), base('page, two columns', [86], { cx: 87, r: 11, box: [80, 72, 14, 0] }, Math.max(0, head - 28), true)]
}
export default {
  id: 'event/one-big-thing', family: 'event', name: 'One big thing',
  is: 'One large drawn object on a strong color, a giant title and a narrow column of facts.', good: 'lessons, a class, a job, one clear event; when the thing itself says it all', not: 'a sad message, a formal evening',
  kinds: ['event-flyer', 'poster', 'service-flyer', 'hiring-flyer', 'fundraiser-flyer'], tags: ['loud', 'modern', 'print'],
  takes: { title: 48, line: 90, what: [0, 8], photo: false }, needs: ['title'], sizes: ['letter', 'a4', 'poster', 'post', 'square', 'story'], ways: ['ltr'],
  pairs: PAIRS, themes: {
    ember: { main: '#c23a1e', accent: '#1f3f77', sun: '#f7b733', paper: '#fdf3e1' }, pool: { main: '#0c5c70', accent: '#e2502f', sun: '#f8c63d', paper: '#fdf6e4' }, plum: { main: '#54265a', accent: '#e2574c', sun: '#f4b942', paper: '#fdf3ea' }, ink: { main: '#1d2433', accent: '#e4572e', sun: '#f3c13a', paper: '#f8f3e6' }, pine: { main: '#1d5a41', accent: '#d8452e', sun: '#f5bf3c', paper: '#fcf6e6' } },
  one: page,
}
