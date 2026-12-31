// "Board": a week as one table: the days across, and down the side each group with its own color, so that whoever looks for a group reads one
// row and has the week. Where no name comes again (a class with ten subjects) the rows are the hours. On a phone each row is a block of its
// own with its days under each other. A week that has more hours than such a table can hold at a size people read has a row for each day
// instead, with all of that day beside its name. Content: families.mjs, `week`.
import { Frame, Row, Stack } from '../../lib/flow.mjs'
import { face, said, w } from '../../lib/theme.mjs'
import { Fill } from '../../lib/flow.mjs'
import { brushes, draw, mix, rect } from '../../art/bold.mjs'
import { after } from '../../art/blocks.mjs'
import { FINE, Larger, fewDays, over, inner, Under, byHour, filled, footOf, groupsOf, headOf, joined, longest, lying, parted, shared, sized, text, timed, timesOf, weekColors, weekly, whoWhere, restOf, spare, wordsFirst, ready } from '../../art/week.mjs'

const F = 'Space Grotesk', G = 'Instrument Sans', type = {
  cell: face(G, 700, [11.8, 14, 21], 1.2, { least: 11.2, balance: true }), small: face(G, 400, [11.2, 12.6, 17], 1.3, { least: 10.9, balance: true }), day: face(F, 700, [12.4, 15, 19], 1.1, { least: 11.6, lines: 1, give: 0.7 }), group: face(F, 700, [15, 20, 28], 1.08, { least: 13, balance: true }),
  hour: face(F, 700, [15, 20, 28], 1.08, { least: 13 }), free: face(G, 500, [11.6, 13.4, 18], 1.34, { least: 11.2, balance: true }), host: face(F, 700, [14, 17, 21], 1.25, { least: 13.4, balance: true }), line: face(G, 400, [14, 17, 21], 1.34, { least: 12.5, balance: true }), fact: face(G, 700, [14.5, 18, 23], 1.26, { least: 13, balance: true }),
}
const PAIRS = { grotesk: { head: face(F, 700, [36, 56, 82], 0.98, { lines: 3, balance: true, spacing: -0.035 }), ...type }, slab: { head: face('Zilla Slab', 700, [38, 60, 88], 0.96, { lines: 3, balance: true, spacing: -0.02 }), ...type } }
const key = (v) => text(v).toLowerCase(), r = (n) => Math.round(n * 10) / 10, blank = { h: () => 0, put() {} }
/** The rows of the table: each group with its hours, or each hour with what is on then. [{ name, cells: [[thing, …] per day] }] */
export function rowsOf(days) {
  // (nothing named yet: a row for each group that is still to come)
  const groups = groupsOf(days), open = days.every(({ items = [] }) => items.every(({ name }) => said(name).sample)), hours = groups.length < 2 && !open, find = new Map()
  days.forEach((day, i) => (day.items ?? []).forEach((x, k) => { const name = x.note ? null : hours ? x.time : x.name, id = key(name) || '-'; if (!find.has(id)) find.set(id, { name, cells: days.map(() => []) }); find.get(id).cells[i].push([`d${i + 1}_${k + 1}`, x]) }))
  return { hours, rows: [...find.values()] }
}
// (PAD: beside the name of a row; a field's own room goes by its width)
const GAP = 4, PAD = 13, AIR = 7
/** A thing in its field: what it is (or when), and under it the rest. */
const say = (c, W, [id, x], { hours, tone, both, split }) => {
  const color = `g${tone}word`, rest = restOf(x, split), part = text(x.name).slice(0, 30) || 'Entry', when = w(`${id}_time`, timed(x.time, c.type.cell, W), 'cell', { color, quiet: 'quiet', part }), what = w(`${id}_name`, x.name, 'cell', { color: both ? 'ink' : color, quiet: 'quiet', part })
  const all = [both && !x.time?.pen ? when : null, both || hours || x.note ? what : when, both && x.time?.pen ? when : null, rest.text && w(`${id}_where`, rest, 'small', { color: 'ink', quiet: 'quiet', part: `${part}, where` })].filter(Boolean)
  return Stack(all.map((one, i) => (i === all.length - 1 ? after(one, 0) : after(over(one, 'cell'), [4, 6, 8]))))
}
/** The table. rows: [{ name, tone, cells: [[thing, …] per column] | lines: [[thing, …] per line of its own], free }]. days: what stands over the columns, or heads: each group over its own. high: how high its place is, and as high it gets. */
function Table(rows, c0, { days = null, heads = null, first, hours = false, both = false, high }) {
  const lined = both || Boolean(heads)
  const columns = heads ? heads.length : days ? days.length : Math.max(1, ...rows.flatMap(({ lines }) => lines.map((line) => line.length))), known = new Map(), names = both ? 'group' : hours ? 'hour' : 'group'
  const each = (W, u) => (W - first * u - columns * GAP * u) / columns
  // (its types by the width of its columns, once for each width)
  const typed = (W, cc) => {
    if (!known.has(W)) {
      const inside = each(W, cc.u) - 2 * inner(each(W, cc.u), cc.u), few = fewDays(rows.length > 4 && !days ? [{}, {}, {}, {}, {}] : days ?? rows.map(({ lines }) => ({ items: lines.flat() }))), all = rows.flatMap(({ cells, lines }) => (cells ?? lines).flat(heads ? 2 : 1)).filter(Array.isArray).map(([, x]) => x), narrow = inside < 120 * cc.u, side = (first - 2 * PAD) * cc.u, whens = all.filter((x) => filled(x.time) && (both || (!hours && !x.note))).map((x) => timed(x.time, cc.type.cell, inside)), whats = all.filter((x) => both || hours || x.note).map((x) => x.name)
      const type = sized(cc, { cell: { texts: whats, W: inside, lines: narrow ? 3 : 2, top: few ? 52 : both && !(all.length < 7 && all.every((x) => !filled(x.time))) ? 22 : 34, loose: true }, [names]: { texts: rows.map(({ name }) => name).filter(Boolean), W: side, lines: hours || lined ? 1 : 2, top: 32, loose: true }, ...(heads && { day: { texts: heads.map(({ name }) => name), W: inside, lines: 2, top: 26 } }), ...(days && { day: { texts: days.map(({ day }) => day), W: inside + inner(each(W, cc.u), cc.u), lines: 1, top: 24 } }), free: { texts: [], W: inside, low: FINE, top: 20 } })
      if (whens.length) { const own = sized(cc, { cell: { texts: whens, W: inside, lines: 1, top: few ? 46 : both ? 22 : 34 } }).cell; type.cell = whats.length && type.cell.size[2] < own.size[2] ? type.cell : own }
      // (who it is for reads from as far away as when)
      if (!both && !hours) { const name = type[heads ? 'day' : names].size[2] * 1.08, size = type.cell.size; type.cell = { ...type.cell, size: size.map((v) => Math.max(size[0], Math.min(v, name))) } }
      const { split, small } = whoWhere(cc, all, inside, type.cell); type.small = small
      known.set(W, { type, split })
    }
    return { ...wordsFirst(cc), ...known.get(W) }
  }
  const measure = (W, cc) => {
    const c = typed(W, cc), { u } = c, E = each(W, u), room = inner(E, u), inside = E - 2 * room, pad = ((both ? 9 : AIR) + (high / rows.length / 2) * spare(c.g)) * u, list = (things, tone) => Stack(things.map((one, k) => after(say(c, inside, one, { hours, both, tone, split: c.split }), k === things.length - 1 ? 0 : [7, 10, 16])))
    const over = heads ? { kids: heads.map(({ name }, i) => w(`row${i + 1}`, name, 'day', { color: 'onRow', quiet: 'onRow', part: 'Group' })) } : days ? { kids: days.map(({ day }, i) => w(`day${i + 1}`, day, 'day', { color: 'mainWord', quiet: 'quiet', part: `Day ${i + 1}` })) } : null
    if (over) over.h = Math.max(0, ...over.kids.map((kid) => kid?.h(E - (heads ? 2 : 1) * room, c) ?? 0)) + (heads ? 20 + 14 * c.g + GAP : 8) * u
    const all = rows.map((row, i) => {
      const name = w(row.id ?? `row${i + 1}`, row.name, names, { color: 'onRow', quiet: 'onRow', part: lined ? 'Day' : hours ? 'Hour' : 'Group' }), nh = name?.h((first - 2 * PAD) * u, c) ?? 0, lines = (row.lines ?? [row.cells]).map((line) => { const kids = line.map((one, k) => (heads ? one.length ? list(one, heads[k].tone) : null : row.lines ? list([one], row.tone(one[1])) : one.length ? list(one, row.tone) : null)); return { kids, h: Math.max(0, ...kids.map((kid) => kid?.h(inside, c) ?? 0)) + 2 * pad / (row.lines?.length || 1) } })
      const free = lined && row.free ? w(`${row.id}_free`, row.free, 'free', { color: 'soft', quiet: 'quiet', part: `${row.part}, free` }) : null, body = lines.reduce((sum, { h }) => sum + h, 0) + Math.max(0, lines.length - 1) * GAP * u
      const h = Math.max(nh + 2 * pad, free ? free.h(W - (first + GAP) * u - 2 * inner(W - (first + GAP) * u, u), c) + 2 * pad : body), more = lines.length ? (h - body) / lines.length : 0
      return { row, name, nh, free, h, lines: lines.map((line) => ({ ...line, h: line.h + more })) }
    })
    return { c, u, E, room, inside, over, all, h: (over ? over.h : 0) + all.reduce((sum, { h }) => sum + h, 0) + (all.length - 1) * GAP * u }
  }
  return { cell: (W, cc) => typed(W, cc).type.cell.size[2] * cc.u, h: (W, cc) => measure(W, cc).h, put(x, y, W, tall, cc, out) {
    const { c, u, E, room, inside, over, all } = measure(W, cc), left = (k) => x + (first + GAP) * u + k * (E + GAP * u), box = (id, bx, by, bw, bh, color, part) => out.push({ id, part, x: r(bx), y: r(by), w: r(bw), h: r(bh), style: { backgroundColor: c.color[color] } })
    if (heads) { heads.forEach(({ color }, k) => { const kid = over.kids[k], bh = over.h - GAP * u; box(`row${k + 1}_name`, left(k), y, E, bh, `row${color}`, 'Row'); if (kid) { const h = kid.h(inside, c); kid.put(left(k) + room, y + (bh - h) / 2, inside, h, c, out) } }); y += over.h } else if (over) { over.kids.forEach((kid, k) => { if (kid) { const h = kid.h(E - room, c); kid.put(left(k) + room, y + over.h - 8 * u - h, E - room, h, c, out) } }); y += over.h }
    const top = y
    all.forEach(({ row, name, nh, free, h, lines }, i) => {
      const id = heads ? row.id : `row${i + 1}`
      box(`${id}_name`, x, y, first * u, h, `row${row.color}`, 'Row')
      if (name) name.put(x + PAD * u, y + (h - nh) / 2, (first - 2 * PAD) * u, nh, c, out)
      if (free) { const wide = W - (first + GAP) * u, edge = inner(wide, u), fh = free.h(wide - 2 * edge, c); box(`${id}_1`, left(0), y, wide, h, 'empty', 'Field'); free.put(left(0) + edge, y + (h - fh) / 2, wide - 2 * edge, fh, c, out) }
      let at = y
      lines.forEach((line, n) => { for (let k = 0; k < columns; k += 1) { const kid = line.kids[k], tone = heads ? heads[k].tone : kid && row.lines ? row.tone(row.lines[n][k][1]) : row.tone; if (free || (days && !days[k].items.length)) continue; box(`${id}_${n * columns + k + 1}`, left(k), at, E, line.h, kid ? `g${tone}pale` : 'empty', 'Field'); if (kid) { const kh = kid.h(inside, c); kid.put(left(k) + room, at + (line.h - kh) / 2, inside, kh, c, out) } } at += line.h + GAP * u })
      y += h + GAP * u
    })
    // (a day with nothing on it: one field from top to bottom that says so)
    days?.forEach((day, k) => { if (day.items.length) return; const kid = w(`day${k + 1}_free`, filled(day.more) ? day.more : day.free, 'free', { align: 'center', color: 'soft', quiet: 'quiet', part: `Day ${k + 1}, free` }), high = y - GAP * u - top, kh = kid?.h(E - 14 * u, c) ?? 0; box(`day${k + 1}_field`, left(k), top, E, high, 'empty', 'Field'); kid?.put(left(k) + 7 * u, top + (high - kh) / 2, E - 14 * u, kh, c, out) })
  } }
}
/** Two rows of blocks behind the name, in the week's own colors. */
const blocks = (n) => Fill((x, y, W, H, c0) => { const c = weekColors(c0), p = brushes(c.color), each = W / n, tones = ['g0', 'g1', 'g2', 'g3', 'g4']; return draw('picture', 'A row of blocks in the colors of the week', [x, y, W, H], Array.from({ length: n }, (_, i) => rect(i * each, H * [0.35, 0, 0.55, 0.2, 0.42, 0.1, 0.5][i % 7], each + 0.4, H, p.fill(tones[(i * 2) % 5]))).join(''), c) })
function sides(d0, c0, many = 1) {
  const d = ready(d0), c = weekColors(c0), made = rowsOf(d.days), rows = made.hours ? byHour(made.rows, ({ name }) => text(name), timesOf(d.days)) : made.rows, flat = lying(c), n = d.days.length, X = flat ? 4 : 5, W0 = 100 - 2 * X, across = (W0 * c.page.width) / 100 / c.u, groups = groupsOf(d.days)
  const shares = flat ? [29, 25, 34] : [27, 23, 32], page = (table, share, { i = 0, last = true } = {}) => { const foot = last ? footOf(d, flat ? 3.6 : 3.4, 2.4) : 0, box = [X, share, W0, 96.4 - share - foot]; return Frame([{ at: [0, 0, 100, 3.6], kid: blocks(14) }, !i && { at: [X, flat ? 5.6 : 6.4, W0, share - (flat ? 8 : 9)], v: 'middle', kid: headOf(d) }, { at: box, v: 'top', kid: table((box[3] * c.page.height) / 100 / c.u) }, foot && { at: [X, 97.6 - foot, W0, foot - 1.6], v: 'bottom', most: 0.6, kid: Under(d) }]) }
  // (the names of the groups have a column as wide as their longest word needs: "Erwachsenenschwimmen" is not made smaller for it)
  const need = (texts, role, size) => longest(texts, c.type[role], size) + 2 * PAD + 2, own = need(rows.map(({ name }) => name), 'group'), good = need(rows.map(({ name }) => name), 'group', 18), side = n > 5 ? 112 : (flat ? 130 : 120) * (fewDays(d.days) ? 1.25 : 1)
  const first = made.hours ? Math.max(86, fewDays(d.days) ? Math.min(180, across * 0.2) : Math.min(140, across * 0.15)) : Math.max(side, Math.min(across * 0.26, own), Math.min(across * (n > 5 ? 0.22 : 0.27), good))
  // (upright, with fewer groups than days: the groups across and the days down, so that every field is wide)
  const turned = !flat && !made.hours && rows.length > 1 && rows.length < n && rows.every(({ name }) => name) && need(rows.map(({ name }) => name), 'day') <= (across - side) / rows.length - GAP
  const grid = (high) => turned ? Table(d.days.map((day, k) => ({ id: `day${k + 1}`, part: `Day ${k + 1}`, name: day.day, color: 5, free: day.items.length ? null : filled(day.more) ? day.more : day.free, lines: [rows.map(({ cells }) => cells[k])] })), c, { heads: rows.map(({ name }, i) => ({ name, tone: i % 5, color: i % 5 })), first, high }) : Table(rows.map((row, i) => ({ ...row, tone: made.hours ? i % 2 : i % 5, color: made.hours ? i % 2 : i % 5 })), c, { days: d.days, first, hours: made.hours, high })
  // (the name of the week keeps its place, unless it is so long that it needs more)
  const calm = headOf(d).h((W0 * c.page.width) / 100, { ...c, t: 0.45, g: 0.45 }) <= ((shares[0] - (flat ? 8 : 9)) * c.page.height) / 100, over = calm ? shares.slice(0, 1) : shares
  // (as a table when every row of it can be read, else a row for each day; so are days whose things have no hours: a field of the table would hold nothing)
  const box = ((96.4 - shares[0] - footOf(d, flat ? 3.6 : 3.4, 2.4)) * c.page.height) / 100, timely = d.days.some(({ items }) => items.some(({ time }) => filled(time))), holds = timely && (made.hours || turned || own <= first) && grid(box / c.u).cell(across * c.u, c) > (made.hours && d.days.reduce((sum, { items }) => sum + items.length, 0) < rows.length * n * 0.4 ? 17 : 14) && grid(box / c.u).h(across * c.u, { ...c, t: 0.3, g: 0.3 }) <= box
  if (holds) return [{ name: 'The week', ways: over.map((share) => ({ name: `head ${share}`, tree: page(grid, share) })) }]
  const parts = parted(d.days, many), most = Math.max(...d.days.map(({ items }) => items.length)), fit = need(d.days.flatMap(({ items }) => items.map(({ name }) => name)), 'cell'), columns = Math.max(1, Math.min(most, flat ? 4 : 3, Math.floor((across - side) / (fit + GAP))))
  return parts.map((part, i) => { const from = parts.slice(0, i).flat().length, list = (high) => Table(part.map((day, k) => ({ id: `day${from + k + 1}`, part: `Day ${from + k + 1}`, name: day.day, color: (from + k) % 2, free: day.items.length ? null : filled(day.more) ? day.more : day.free, tone: (x) => (groups.length ? Math.max(0, groups.indexOf(key(x.name))) : (from + k) % 2), lines: Array.from({ length: Math.ceil(day.items.length / columns) }, (_, n) => day.items.slice(n * columns, (n + 1) * columns).map((x, j) => [`d${from + k + 1}_${n * columns + j + 1}`, x])) })), c, { first: (flat ? 150 : 128) * (fewDays(d.days) ? 1.25 : 1), both: true, high })
    return { name: i ? 'The week, overleaf' : 'The week', ways: (i ? [6] : over).map((share) => ({ name: `days ${share}`, tree: page(list, share, { i, last: i === parts.length - 1 }) })) } })
}
/** On a phone each group is a block, its days in it from first to last; where the rows are hours, each day is one. */
function screens(d0, c0, order) {
  const d = ready(d0)
  const c = weekColors(c0), made = rowsOf(d.days), foot = footOf(d, 3.6)
  const all = made.hours ? d.days.map((day, i) => ({ id: `day${i + 1}`, name: day.day, tone: i % 5, lines: day.items?.length ? day.items.map((x, k) => [`d${i + 1}_${k + 1}`, x.time, x.name, joined([x.who, x.where], ', ')]) : [[`day${i + 1}_free`, filled(day.more) ? day.more : day.free, null, { text: '' }]] })) : made.rows.filter(({ name }) => name).map((row, i) => ({ id: `row${i + 1}`, name: row.name, tone: i % 5, lines: row.cells.flatMap((cell, k) => cell.map(([id, x], j) => [id, j ? null : d.days[k].day, x.time, joined([x.who, x.where], ', '), k])) }))
  // (what they said of one day, closed or not)
  if (!made.hours) d.days.forEach((day, k) => { if (filled(day.more) || !day.items.length) all.push({ id: `day${k + 1}_off`, name: day.day, tone: 0, off: true, lines: [[`day${k + 1}_free`, null, filled(day.more) ? day.more : day.free, { text: '' }, k]] }) })
  // (one class alone, or two: the words and their fields are so much larger that the page is full of them)
  const pages = shared(all, order.length, (one) => 1.6 + one.lines.length, 3), few = Math.max(0, 5 - all.reduce((sum, { lines }) => sum + lines.length, 0))
  const Block = (one, air) => Stack([Stack([w(one.id, one.name, 'group', { color: 'onRow', quiet: 'onRow', part: made.hours ? 'Day' : 'Group' })], { fill: one.off ? 'soft' : `row${one.tone}`, id: `${one.id}_name`, part: 'Row', pad: [[9, 12, 17], 14] }), Stack(one.lines.map(([id, a, b, rest, k], i) => after(Row([made.hours && !one.lines.some(([, time]) => time) ? null : a ? w(made.hours ? `${id}_time` : `day${k + 1}_${one.id}`, a, 'cell', { color: `g${one.tone}word`, quiet: 'quiet', part: 'Day' }) : blank, Stack([b && after(w(one.off ? id : `${id}_${made.hours ? 'name' : 'time'}`, b, 'cell', { quiet: 'quiet', part: text(b).slice(0, 30) || 'Entry' }), rest.text ? [3, 4, 5] : 0), rest.text && w(`${id}_where`, rest, 'small', { color: 'soft', quiet: 'quiet', part: 'Where' })].filter(Boolean))], { cols: [1, 1.7], gap: 12 }), i === one.lines.length - 1 ? 0 : [9, 13, air])), { fill: one.off ? 'empty' : `g${one.tone}pale`, id: `${one.id}_field`, part: 'Field', pad: [[11, 15, 36 + few * (few > 3 ? 48 : 38)], 14] })])
  return pages.map((page, i) => { const last = i === pages.length - 1; return { name: i ? `The week, page ${i + 1}` : 'The week', ways: (i ? [9] : [32, 28, 24]).map((share) => ({ name: `phone ${share}`, tree: Frame([{ at: [0, 0, 100, 3.4], kid: blocks(9) }, !i && { at: [6.4, 8, 87.2, share - 10.5], v: 'middle', kid: headOf(d) }, { at: [6.4, share, 87.2, 95.6 - share - (last ? foot : 0)], v: 'top', kid: Larger(Stack(page.map((one, k) => after(Block(one, Math.max(20, Math.min(few ? 130 : 96, 420 / page.reduce((sum, { lines }) => sum + lines.length, 0) - 10))), k === page.length - 1 ? 0 : [11, 16, 44]))), page.reduce((sum, { lines }) => sum + lines.length, 0), ['cell', 'small', 'group']) }, last && foot && { at: [6.4, 97 - foot, 87.2, foot - 1.4], v: 'bottom', most: 0.7, kid: Under(d) }]) })) } })
}
const deep = (one, c) => ({ [`row${one}`]: c })
const more = (color) => { const own = weekly(color); return { ...own, empty: own.g0pale === color.paper ? color.line : `${color.shade}`, onRow: '#ffffff', ...Object.assign({}, ...[0, 1, 2, 3, 4].map((i) => deep(i, own[`g${i}word`])), deep(5, mix(color.ink, color.paper, 0.12))) } }
export default {
  id: 'week/board', family: 'week', name: 'Board',
  is: 'A week as one table: the days across, a row for each group in its own color, or for each hour where nothing comes again.', good: 'practice times of several teams, a class schedule, a gym’s courses, a studio’s lessons, room bookings', not: 'one day alone, a season of games',
  kinds: ['timetable'], tags: ['clear', 'modern', 'strict', 'week'], takes: { days: [2, 7], items: [0, 10], photo: false }, needs: ['title', 'days'], sizes: ['wide11', 'a4wide', 'letter', 'a4', 'story'], ways: ['ltr'], pairs: PAIRS, margin: 40,
  themes: { lanes: { main: '#0f4c81', accent: '#d4502c', sun: '#e9b13a', paper: '#fcfcfa' }, turf: { main: '#1e5b43', accent: '#c75b2a', sun: '#dfb03e', paper: '#fbfcf7' }, stage: { main: '#55306e', accent: '#c4405a', sun: '#e6a848', paper: '#fdfafb' }, steel: { main: '#2f3a45', accent: '#b9532f', sun: '#d8a848', paper: '#fafaf8' } },
  scenes: { sport: { theme: 'lanes', on: [] }, outside: { theme: 'turf', on: ['soccer', 'garden', 'camp', 'field', 'park'] }, arts: { theme: 'stage', on: ['dance', 'music', 'choir', 'theater', 'art'] } },
  more, sides, screens,
}
