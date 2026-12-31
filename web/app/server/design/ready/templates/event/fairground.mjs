// "Fairground": an old fair bill. A printed border, flags, lines of type in different widths, the fair itself across the middle
// (or market stalls, or a sale table) and room for a long list of what there is.
import { Fill, Frame, Pic, Row, Stack, after } from '../../lib/flow.mjs'
import { face, said, w } from '../../lib/theme.mjs'
import { draw, full, mix, withColors } from '../../art/bold.mjs'
import { FAIRS, border, brushes, bunting, divider } from '../../art/fair.mjs'

const text = { label: face('Bitter', 700, [11.4, 13.4, 17], 1.2, { caps: true, spacing: 0.1, least: 10.8, balance: true, lines: 2 }), small: face('Bitter', 600, [12.4, 15.6, 21], 1.24, { least: 11.4, balance: true, keep: true }), fact: face('Bitter', 700, [18, 26, 40], 1.16, { least: 13, balance: true, lines: 3 }), line: face('Bitter', 500, [14, 18.5, 25], 1.24, { italic: true, balance: true, lines: 3 }) }
const PAIRS = {
  rye: { ...text, head: face('Rye', 400, [34, 72, 128], 1.02, { balance: true, lines: 3 }), big: face('Rye', 400, [22, 33, 52], 1.12, { balance: true, lines: 2 }) },
  slab: { ...text, head: face('Alfa Slab One', 400, [34, 70, 122], 1.02, { balance: true, lines: 3, spacing: -0.01 }), big: face('Alfa Slab One', 400, [21, 31, 48], 1.14, { balance: true, lines: 2 }) },
}
function page(d, c0) {
  const c = withColors(c0, (color) => ({ glow: mix(color.sun, color.paper, 0.62) })), p = brushes(c.color), W = c.page.width, H = c.page.height, u = c.u, tall = H / W > 1.6, list = (d.what ?? []).slice(0, 10), m = 17 * u, set = FAIRS[d.scene] ?? FAIRS.fair
  // (the head stands clear of the flags)
  const center = (id, v, role, part, o = {}) => v && w(id, v, role, { align: 'center', part, quiet: 'quiet', ...o }), sagTop = tall ? H * 0.06 : 0
  const back = Fill((x, y, w0, h0) => draw('border', 'A printed border with flags', [x, y, w0, h0], border(p, w0, h0, m, u) + bunting(p, [m + 24 * u, m + 25 * u], [w0 / 2, m + 25 * u + sagTop], 34 * u, 8, 25 * u) + bunting(p, [w0 / 2, m + 25 * u + sagTop], [w0 - m - 24 * u, m + 25 * u], 34 * u, 8, 25 * u, ['sun', 'main', 'accent']), c, 'Border'))
  const drawn = (h) => Pic(h, (x, y, w0, h0) => draw('picture', set.says, [x, y, w0, h0], set.draw(p, w0, h0, c, d.things), c))
  // (never taller than the fair is wide enough to fill)
  const scene = (h) => { const one = drawn(h); return { ...one, h: (w0, k) => Math.min(one.h(w0, k), w0 * 0.47) } }, stars = (id, gap) => after(Pic([12, 15, 20], (x, y, w0, h0) => draw(id, 'A line with stars', [x, y, w0, h0], divider(p, w0, h0), c, 'Line')), gap)
  const when = [d.day, d.time].filter(Boolean), g = [9, 18, 28]
  const drop = tall ? H * 0.085 : 0, top = ((m + drop + 25 * u + 30 * u + (d.host ? 34 : 38) * u) / H) * 100, high = 100 - top - ((m + 38 * u) / H) * 100 - (tall ? 9 : 0), side = ((m + 40 * u) / W) * 100, wide = 100 - 2 * side
  const cols = [0, 1].map((k) => list.filter((_, i) => i % 2 === k))
  return [[130, 210, 380], [90, 140, 240], [34, 80, 150], ...(!tall && c.page.unit === 'px' ? [[24, 60, 110]] : [])].map((h, n) => ({ name: `bill ${n}`, tree: Frame([
    { at: [0, 0, 100, 100], kid: back },
    { at: [side, top, wide, high], kid: full(Stack([
      d.host && after(center('host', d.host, 'label', 'Who it is from', { color: 'accentWord' }), [11, 15, 22]), after(center('title', d.title, 'head', 'Title'), [11, 18, 27]), d.line && after(center('line', d.line, 'line', 'Line', { color: 'soft' }), [13, 18, 27]),
      after(scene(h), [15, 21, 32]),
      d.day && after(center('day', d.day, 'big', 'When', { color: 'accentWord' }), [8, 11, 16]), d.time && after(center('time', d.time, d.day ? 'fact' : 'big', 'Time'), [8, 11, 16]),
      d.place && after(center('place', d.place, 'fact', 'Where'), [7, 9, 13]), d.address && after(center('address', d.address, 'small', 'Address', { color: 'soft' }), [7, 9, 13]),
      ...(list.length ? [{ h: (_, k) => 6 * k.u, put() {} }, stars('stars1', g), after(list.length < 4 ? Stack(list.map((one, i) => after(center(`what${i + 1}`, one.text, 'small', `What ${i + 1}`), [7, 10, 15]))) : Row(cols.map((some, k) => Stack(some.map((one, i) => after(w(`what${i * 2 + k + 1}`, one.text, 'small', { align: 'center', part: `What ${i * 2 + k + 1}` }), [7, 10, 15])))), { gap: 24 }), g)] : [{ h: (_, k) => 6 * k.u, put() {} }]),
      (d.price || d.act || d.reach) && stars('stars2', g),
      (d.price || d.act) && after(center('act', d.price && d.act ? { text: `${said(d.price).text}. ${said(d.act).text}`, sample: said(d.act).sample } : d.act ?? d.price, 'small', 'What to do', { color: 'accentWord' }), [8, 11, 16]), center('reach', d.reach, 'small', 'How to reach us', { color: 'soft' }),
    ].filter(Boolean), { fills: true, middle: true }), high) },
  ]) }))
}
export default {
  id: 'event/fairground', family: 'event', name: 'Fairground',
  is: 'An old printed fair bill: border, flags, a drawn fair, market or sale table, and a long list of what there is.', good: 'a fair, a market, a yard sale, a raffle, a school or church fundraiser', not: 'a club night, a company event, a sad message',
  kinds: ['event-flyer', 'fundraiser-flyer', 'garage-sale-sign', 'poster', 'sale-flyer'], tags: ['festive', 'old print', 'community', 'list'],
  takes: { title: 48, line: 90, what: [0, 10], photo: false }, needs: ['title'], sizes: ['letter', 'a4', 'poster', 'post', 'story'], ways: ['ltr'],
  pairs: PAIRS, themes: { bill: { main: '#1f3349', accent: '#c5341f', sun: '#eda62f', paper: '#fbf0d9' }, barn: { main: '#4a1a14', accent: '#b8391d', sun: '#e8a735', paper: '#faf0dc' }, green: { main: '#1f3f33', accent: '#c9462a', sun: '#efb23c', paper: '#f9f2dd' } },
  // (each says what there is to see: a tent and a wheel are for a fair, a table with a lamp for a yard sale)
  scenes: { fair: { theme: 'bill', shows: ['a fair'], on: ['fair', 'carnival', 'circus', 'raffle', 'fundraiser', 'fete', 'festival', 'feria', 'kermes', 'quermesse', 'kermesse', 'jahrmarkt'] }, market: { theme: 'green', shows: ['a market'], on: ['market', 'farmers', 'plant sale', 'craft sale', 'mercado', 'venta de', 'harvest', 'marche', 'flohmarkt'] }, bake: { theme: 'bill', shows: ['a bake sale'], on: ['bake sale', 'bakery', 'cake', 'pie', 'pastries'] }, sale: { theme: 'barn', shows: ['a yard sale'], on: ['tag sale', 'venta de garage', 'venta de garaje', 'vide grenier', 'yard sale', 'garage sale', 'rummage', 'flea market', 'swap', 'estate sale'] } },
  one: page,
}
