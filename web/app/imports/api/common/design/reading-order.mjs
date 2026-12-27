// The order a page's blocks of words are read in, from where they stand: top to bottom, and where a page has columns
// (a resume with a side column) one column to its end before the next. Rows of a list whose two halves stand side by side
// (a year and what was done in it, a dish and its price) are read across. Pure.
import { finish } from '../steps.mjs'

const NEAR = 0.35 // blocks overlapping by less than this share of the smaller are one under the other

const end = (box, side) => (side === 'y' ? box.y + box.height : box.x + box.width)
const long = (box, side) => (side === 'y' ? box.height : box.width)

/** Blocks in groups with nothing standing in between, along one side of the page. room: the least space between columns. */
function groups(blocks, side, room = 0) {
  const out = []
  let reach = -Infinity, last = null
  for (const box of [...blocks].sort((a, b) => a[side] - b[side] || end(a, side) - end(b, side))) {
    const over = reach - box[side], slack = side === 'y' ? NEAR * Math.min(long(box, side), long(last ?? box, side)) : -room
    if (!last || over <= slack) out.push([box])
    else out.at(-1).push(box)
    if (end(box, side) > reach) { reach = end(box, side); last = box }
  }
  return out
}

/** Whether these columns are read one after the other: each holds several rows, and few of them stand on the line of a row beside. */
function apart(columns) {
  if (columns.length < 2) return false
  const rows = columns.map((column) => groups(column, 'y').map((row) => row.reduce((a, b) => (b.y < a.y ? b : a))))
  if (rows.some((one) => one.length < 2)) return false
  const least = rows.reduce((a, b) => (b.length < a.length ? b : a)), others = rows.filter((one) => one !== least).flat()
  const line = (box) => box.line ?? box.height, near = (a, b, at) => Math.abs(a.y + line(a) * at - b.y - line(b) * at) < 0.2 * Math.min(line(a), line(b))
  // (words of two sizes on one line have their feet on it, not their heads)
  const beside = least.filter((row) => others.some((other) => near(row, other, 0) || near(row, other, 0.8))).length
  return beside / least.length < 0.45
}

// The search for columns looks at the blocks of ever shorter runs of rows that have a space between them from top to bottom; a plain
// list has none. Past this many looks the rows still left are read across, one after the other. (A slate of 1,500 notes in columns
// comes to it.)
const MOST_LOOKS = 1_000_000

/** For rows i, i + 1, …: how many groups the rows from i on stand in, side by side, as `groups` counts them: [of 1 row, of 2, …]. */
function* standing(rows, i, room) {
  const taken = [], counts = [] // what the blocks so far take of the page's width, from the left: [from, to]
  for (let at = i; at < rows.length; at += 1) {
    for (const box of rows[at]) {
      let [from, to] = [box.x, box.x + box.width], first = 0
      while (first < taken.length && from - taken[first][1] >= room) first += 1
      let past = first
      while (past < taken.length && taken[past][0] - to < room) { from = Math.min(from, taken[past][0]); to = Math.max(to, taken[past][1]); past += 1 }
      taken.splice(first, past - first, [from, to])
    }
    counts.push(taken.length)
    if (at % 500 === 499) yield
  }
  return counts
}

/**
 * blocks: [{ x, y, width, height, line?, right? }] (line: how tall one of its lines is; right: read right to left) → the same, in order.
 * Written as steps (steps.mjs): a server gives way to others between them.
 */
export function* readingSteps(blocks, { room = 8 } = {}) {
  if (blocks.length < 2) return [...blocks]
  const right = blocks.filter((box) => box.right).length * 2 > blocks.length
  const across = (columns) => (right ? [...columns].reverse() : columns)
  let looks = 0
  function* each(parts) { const out = []; for (const part of parts) for (const box of yield* read(part)) out.push(box); return out }
  function* read(some) {
    if (some.length < 2) return some
    const columns = groups(some, 'x', room)
    if (apart(columns)) return yield* each(across(columns))
    const rows = groups(some, 'y')
    if (rows.length < 2) return columns.length > 1 ? yield* each(across(columns)) : [...some].sort((a, b) => a.y - b.y || (right ? b.x - a.x : a.x - b.x))
    yield
    const out = []
    for (let i = 0; i < rows.length;) {
      // the longest run of rows from here that are columns together: a heading over two columns stands alone, the columns stay whole
      let to = rows.length
      const sideBySide = looks > MOST_LOOKS ? [] : yield* standing(rows, i, room)
      if (sideBySide.length) yield
      for (; to > i + 1; to -= 1) {
        if (to - i === rows.length || sideBySide[to - i - 1] < 2) continue
        if (looks > MOST_LOOKS) { to = i + 1; break }
        const run = rows.slice(i, to).flat()
        looks += run.length
        if (apart(groups(run, 'x', room))) break
        yield
      }
      for (const box of yield* read(rows.slice(i, to).flat())) out.push(box)
      i = to
    }
    return out
  }
  return yield* read(blocks)
}

export const inReadingOrder = (blocks, options) => finish(readingSteps(blocks, options))
