// The last step of setting words (layout.mjs), on a page of type alone or beside a drawing of ours or a photo's place: the lines
// below the headline use the room that is there. The way to answer grows first, until it fills its column or is nearly half the
// headline; then the others grow together, in their order, until one of them fills the column or the page is full. What is left
// lies between the groups and at the foot, and the lines of one group stand evenly. On a full page the headline and the
// ordinary lines give way to it, never to where they are hard to read. No other line gets more breaks than it had, and where the
// words stand in columns or were moved by hand all of it stays as it was. Pure.
import { balance, blockOf, riseOf, widthOf } from './layout.mjs'

/** Of the headline's size: the way to answer at the most, and every other line (below the ratio measure.mjs asks for). */
const ANSWER_MOST = 0.45, LINE_MOST = 1 / 2.75
/** In sizes of an ordinary line: between lines of one group, between groups, under the headline. What is grown keeps these. */
const INNER = 0.55, GROUP = 1.05, UNDER = 1
/** The ordinary lines grow only where more than a third of the room is empty, and to 82 hundredths of the column: a word put right
 * later ("Saturday" for "Friday") fits on its line at the size it has (act.mjs `saying` reckons without the fonts). */
const FULL = 2 / 3, COLUMN = 0.82
const PRICED = /^(?:[\p{L}]+:? ){0,2}(?:[$€£¥] ?\d|\d[\d.,]* ?[$€£¥])/u

const groupOf = ({ kind, answer }) => (answer ? 'answer' : kind === 'heading' || kind === 'item' ? 'list' : kind === 'fact' ? 'fact' : 'about')
/** The rows with the group each is in: one line of another kind in the middle of a group ("no pets", between the rooms and the street) is part of it. */
const inGroups = (rows) => rows.map((item, i) => ({ ...item, group: i && rows[i + 1] && !item.answer && groupOf(rows[i - 1]) === groupOf(rows[i + 1]) && !rows[i - 1].answer ? groupOf(rows[i - 1]) : groupOf(item) }))
/** Whether a line begins a group, or the head of a part of a list. */
const begins = (item, before) => !before || item.kind === 'heading' || item.group !== before.group

/** What a set's words can grow in, or null where they are not one column under a headline: { head, rows, room, x } */
function columnOf({ items, safe }, W) {
  const head = items.find(({ level }) => level === 'headline'), rows = items.filter((item) => item !== head && item.ink.y >= head.ink.y + head.ink.h - 1).sort((a, b) => a.ink.y - b.ink.y)
  if (!rows.length || items.some((item) => item !== head && !rows.includes(item) && item.ink.y + item.ink.h > head.ink.y + 1)) return null
  const align = rows[0].align
  if (rows.some((item, i) => item.align !== align || item.on === 'main' || (i && item.ink.y < rows[i - 1].ink.y + rows[i - 1].ink.h - 1))) return null
  const left = Math.min(...rows.map(({ ink }) => ink.x)), right = Math.max(...rows.map(({ ink }) => ink.x + ink.w)), middle = rows[0].ink.x + rows[0].ink.w / 2
  const room = align === 'center' ? 2 * Math.min(middle - safe.x, safe.r - middle) : align === 'right' ? right - safe.x : safe.r - left
  // (a line's note is wider than its letters, layout.mjs wordNote: it stays on the page too)
  return { head, rows: inGroups(rows), room: Math.min(room, W * 0.92 - 24), x: (w) => (align === 'center' ? middle - w / 2 : align === 'right' ? right - w : left) }
}

const wideOf = (face, lines) => Math.max(...lines.map((line) => widthOf(face, line)))
const sized = (item, size, lines = item.lines) => ({ ...item, size: Math.floor(size * 10) / 10, lines })
const high = (item) => item.size * blockOf(item.face, item.lines)
/** The usual line, which the spaces are measured by. */
const usual = (rows) => Math.min(...rows.map(({ size }) => size))
const between = (rows, inner, group) => rows.reduce((sum, item, i) => sum + (i ? (begins(item, rows[i - 1]) ? group : inner) : 0), 0)
const needs = (rows, { inner = INNER, group = GROUP, under = UNDER } = {}) => rows.reduce((sum, item) => sum + high(item), 0) + (between(rows, inner, group) + under) * usual(rows)

/** A line as large as `most` allows in the column: on one line, or on two where that makes it clearly larger. */
function asLarge(item, most, room) {
  const text = item.text.replace(/\s+/g, ' ').trim(), own = { size: Math.min(most, room / wideOf(item.face, item.lines) / 1.01), lines: item.lines }
  const ways = item.text.includes('\n') || item.lines.length > 2 ? [] : [[text], balance(item.face, text, 2)?.lines].filter(Boolean).map((lines) => ({ size: Math.min(most, room / wideOf(item.face, lines) / 1.01), lines }))
  return [own, ...ways].reduce((best, way) => (way.size > best.size * (way.lines.length > best.lines.length ? 1.35 : way.lines.length < best.lines.length ? 0.9 : 1) ? way : best))
}

/** The rows under this headline, grown as far as they go in `height`; null when they don't fit there as they are. */
function grown(rows, head, room, height) {
  const fits = (some) => needs(some) <= height, ways = rows.filter(({ answer }) => answer)
  let now = rows
  if (ways.length) {
    const from = Math.min(...ways.map(({ size }) => size))
    for (let most = Math.max(from, head.size * ANSWER_MOST); most > from * 1.02; most *= 0.97) {
      const next = rows.map((item) => { if (!item.answer) return item; const way = asLarge(item, most, room); return way.size > item.size ? sized(item, way.size, way.lines) : item })
      if (fits(next)) { now = next; break }
    }
  }
  // the others together; a price stands out among them, after the way to answer
  const others = now.filter(({ answer }) => !answer), answer = Math.min(...now.filter((item) => item.answer).map(({ size }) => size))
  if (others.length) {
    const top = Math.max(...others.map(({ size }) => size)), price = ways.length ? others.find((item) => item.kind !== 'heading' && PRICED.test(item.text) && item.text.length < 24) : null
    const widest = Math.min(...others.map((item) => (room * COLUMN) / (wideOf(item.face, item.lines) * item.size))), most = Math.min(needs(now) < height * FULL ? widest : 1, (head.size * LINE_MOST) / top, answer / 1.25 / top)
    for (let by = Math.max(1, most), last = false; !last; by *= 0.97) {
      last = by <= 1
      const next = now.map((item) => (item.answer ? item : sized(item, item.size * Math.max(1, by)))), line = usual(next.filter((item) => !item.answer))
      const all = price ? next.map((item) => (item.n === price.n ? sized(item, Math.max(item.size, Math.min(line * 1.2, answer / 1.08, room / wideOf(item.face, item.lines) / 1.01))) : item)) : next
      if (fits(all)) { now = all; break }
    }
  }
  return needs(now, { group: 0.7, under: 0.7 }) <= height ? now : null
}

/** The rows on the page: evenly within a group, the space that is left between the groups, under the headline and at the foot. */
function stood(rows, from, height, x) {
  const line = usual(rows), breaks = rows.filter((item, i) => i && begins(item, rows[i - 1])).length
  const tight = needs(rows, { group: 0.7, under: 0.7 }), free = height - tight, share = Math.min(1.1 * line, free / (breaks + 1.5)), left = free - share * (breaks + 1)
  const group = 0.7 * line + share, under = group + Math.max(0, left) * (breaks ? 0.3 : 0.6)
  let y = from + under
  return rows.map(({ group: _group, ...item }, i) => {
    if (i) y += begins(rows[i], rows[i - 1]) ? group : INNER * line
    const w = wideOf(item.face, item.lines) * item.size, h = high(item), ink = { x: x(w), y, w, h }
    y += h
    return { ...item, ink, rise: riseOf(item.face, item.lines[0]) }
  })
}

/** A set of words that uses the room it has (setWords). */
export function fill(set, idea, change, { floor, design }) {
  const at = (idea.move === 'type' || idea.zone) && !Object.keys(change.moves ?? {}).length && change.sizes?.small === undefined && change.sizes?.second === undefined ? columnOf(set, design.page.width) : null
  if (!at) return set
  const { head, rows, room, x } = at, { safe } = set, title = head.text.replace(/\s+/g, ' ').trim()
  // the headline on one line, where that serves the page better: the lines below it have the room its second line took
  const long = widthOf(head.face, title), size = Math.floor(Math.min(head.size, Math.min(safe.r - safe.x, design.page.width * 0.92 - 24) / long / 1.01) * 10) / 10
  const heads = [head]
  if (head.lines.length > 1 && !head.text.includes('\n') && size >= head.size * (idea.zone ? 0.7 : 0.9) && change.sizes?.headline === undefined) {
    const w = long * size, one = { ...head, size, lines: [title] }
    heads.push({ ...one, rise: riseOf(head.face, title), ink: { x: Math.min(Math.max(safe.x, head.align === 'center' ? head.ink.x + (head.ink.w - w) / 2 : head.align === 'right' ? head.ink.x + head.ink.w - w : head.ink.x), safe.r - w), y: head.ink.y, w, h: high(one) } })
  }
  // On a full page the headline gives way, in small steps, and the ordinary lines a little: where the lines have no room to stand
  // apart, and for the way to answer as long as that gains more than they lose.
  const smaller = (item, by) => { const now = Math.floor(item.size * by * 10) / 10, k = now / item.size, w = item.ink.w * k; return { ...item, size: now, ink: { ...item.ink, x: item.align === 'center' ? item.ink.x + (item.ink.w - w) / 2 : item.align === 'right' ? item.ink.x + item.ink.w - w : item.ink.x, w, h: item.ink.h * k } } }
  const answers = rows.some(({ answer }) => answer), worth = (one, some) => { const ways = some.filter(({ answer }) => answer).map(({ size }) => size); return Math.sqrt(one.size) * (ways.length ? Math.min(...ways) : 1) * usual(some) * (one.lines.length < head.lines.length ? 1.1 : 1) * (ways.length && some.some((item) => !item.answer && PRICED.test(item.text) && item.size > usual(some) * 1.1) ? 1.15 : 1) }
  const lighter = (by) => (by === 1 ? rows : rows.map((item) => (item.answer ? item : sized(item, Math.max(Math.min(floor * 1.5, item.size), item.size * by)))))
  let best = null
  for (const by of change.sizes?.headline === undefined ? [1, 0.94, 0.88, 0.82, 0.76] : [1]) {
    if (best && !answers) break
    for (const one of heads) for (const less of rows.length < 9 ? [1, 0.93, 0.86, 0.8] : [1]) {
      if (less < 1 && best && !answers) break
      const each = by === 1 ? one : smaller(one, by), from = each.ink.y + each.ink.h, made = grown(lighter(less), each, room, safe.b - from), value = made ? worth(each, made) : 0
      if (by < 1 && each.size < usual(made ?? rows) * 2.75) continue
      if (made && (!best || value > best.value * 1.04)) best = { head: each, from, rows: made, value }
    }
  }
  if (!best) return set
  // a short way to answer ("Ana 555-0188") takes at least half the column, where there is room for it beside all the rest as it is
  for (let part = 0.5; part > 0.2; part -= 0.02) {
    const wider = best.rows.map((item) => { const size = item.answer ? Math.min(best.head.size / 1.35, (room * part) / wideOf(item.face, item.lines)) : 0; return size > item.size ? sized(item, size) : item })
    if (wider.every((item, i) => item === best.rows[i])) break
    if (needs(wider, { group: 0.75, under: 0.7 }) <= safe.b - best.from) { best.rows = wider; break }
  }
  const placed = new Map([best.head, ...stood(best.rows, best.from, safe.b - best.from, x)].map((item) => [item.n, item]))
  return { ...set, items: set.items.map((item) => placed.get(item.n) ?? item) }
}
