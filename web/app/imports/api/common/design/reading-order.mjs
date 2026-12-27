// The order a page's blocks of words are read in, from where they stand: top to bottom, and where a page has columns
// (a resume with a side column) one column to its end before the next. Rows of a list whose two halves stand side by side
// (a year and what was done in it, a dish and its price) are read across. Pure.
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

/** blocks: [{ x, y, width, height, line?, right? }] (line: how tall one of its lines is; right: read right to left) → the same, in order. */
export function inReadingOrder(blocks, { room = 8 } = {}) {
  if (blocks.length < 2) return [...blocks]
  const right = blocks.filter((box) => box.right).length * 2 > blocks.length
  const across = (columns) => (right ? [...columns].reverse() : columns)
  const read = (some) => {
    if (some.length < 2) return some
    const columns = groups(some, 'x', room)
    if (apart(columns)) return across(columns).flatMap(read)
    const rows = groups(some, 'y')
    if (rows.length < 2) return columns.length > 1 ? across(columns).flatMap(read) : [...some].sort((a, b) => a.y - b.y || (right ? b.x - a.x : a.x - b.x))
    const out = []
    for (let i = 0; i < rows.length;) {
      // the longest run of rows from here that are columns together: a heading over two columns stands alone, the columns stay whole
      let to = rows.length
      while (to > i + 1 && !(to - i < rows.length && apart(groups(rows.slice(i, to).flat(), 'x', room)))) to -= 1
      out.push(...read(rows.slice(i, to).flat()))
      i = to
    }
    return out
  }
  return read(blocks)
}
