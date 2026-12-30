// Where the notes of a drawing go that hang together as a tree and came without places. As one tree every note of the last row stands
// beside the next: 8 branches with 4 notes each made a row 10,000 wide (TEST, 2026-12-30). Now a wide tree has its branches left and
// right of the title, their notes stacked beside them, and steps that lead from one to the next go along in rows.
// A tree that fits stays one (an org chart of a small team). Pure.

const FITS = 1700 // as wide as a screen shows with its words readable
const SCREEN = { width: 1600, height: 1000 }
const ACROSS = 90, LEAF = 18, BRANCH = 40, STEP = 70, HANG = 30
const isIcon = (id) => String(id).includes('_noun_')
const isBranch = (id) => String(id).startsWith('category_')

/** The drawing as a tree: { root, under } (under: a note's notes, in the order they came), or null when it is none. */
function treeOf(notes, lines, mainId) {
  const ids = new Set(notes.map((note) => note.id)), under = new Map(notes.map((note) => [note.id, []])), has = new Set()
  for (const { from, to } of lines) {
    if (from === to || !ids.has(from) || !ids.has(to) || has.has(to)) continue
    has.add(to)
    under.get(from).push(to)
  }
  const tops = notes.map((note) => note.id).filter((id) => !has.has(id))
  const root = tops.includes(mainId) ? mainId : [...tops].sort((a, b) => under.get(b).length - under.get(a).length)[0]
  if (!root) return null
  // (what hangs on nothing stands with the branches)
  for (const id of tops) if (id !== root) under.get(root).push(id)
  const seen = new Set(), walk = (id) => { seen.add(id); under.get(id).forEach(walk) }
  walk(root)
  return seen.size === notes.length ? { root, under } : null // (else some lead in a circle)
}

/** The steps (three, or two on a beginning that is one itself), when each leads to the next: to the only one on it that goes on, else to its only branch, else to the only one on it. */
function stepsOf({ root, under }) {
  const steps = []
  // (a note on a last step that is a branch says something of it, and is no step)
  for (let id = root; ;) {
    const next = under.get(id), only = (list) => (list.length === 1 ? list[0] : null)
    const one = only(next.filter((kid) => under.get(kid).length)) ?? only(next.filter(isBranch)) ?? only(next)
    if (!one || (steps.length && isBranch(steps[0]) && !isBranch(one))) return steps.length > 2 || (steps.length === 2 && under.get(root).length > 1 && steps.every((step) => under.get(step).length > 1)) ? steps : []
    steps.push(one)
    id = one
  }
}

/**
 * → { places: [{ id, x, y }], ends: [{ from, to, way }] } for every note and line, or null: the tree as the engine lays it out is good.
 * notes: { id, x, y, width, height } with their icons (id `<note>_noun_…`), lines: { from, to }. way: 'left', 'right', 'down' or 'under' (down, then
 * in from the left), where the line leads; its ends are pinned to those sides, else it runs through the notes beside.
 */
export function treePlaces(all, lines, mainId) {
  const notes = all.filter((note) => !isIcon(note.id)), size = new Map(notes.map((note) => [note.id, note]))
  const icons = (id) => all.filter((note) => isIcon(note.id) && note.id.startsWith(`${id}_noun_`))
  // (icons stand above their note, out of the way of its lines)
  const wideIcons = (id) => icons(id).reduce((sum, icon) => sum + icon.width + LEAF, -LEAF), above = (id) => Math.max(0, ...icons(id).map((icon) => icon.height + LEAF))
  const width = (id) => Math.max(size.get(id).width, wideIcons(id)), height = (id) => size.get(id).height + above(id)
  const tree = treeOf(notes, lines, mainId)
  if (!tree) return null
  const { root, under } = tree, ends = [], places = new Map(), put = (id, x, y, { beside: aside = false } = {}) => {
    const note = size.get(id), middle = x + width(id) / 2
    places.set(id, { x: middle - note.width / 2, y: y + above(id) })
    // (beside the middle where a line comes down on it)
    let right = aside ? middle + LEAF : middle - wideIcons(id) / 2
    for (const icon of icons(id)) { places.set(icon.id, { x: right, y: y + above(id) - LEAF - icon.height }); right += icon.width + LEAF }
  }
  // how high a note is with all that hangs on it, beside it
  const tall = (id, kids = under.get(id)) => Math.max(height(id), kids.reduce((sum, kid) => sum + tall(kid), 0) + gap(kids) * Math.max(0, kids.length - 1))
  const gap = (kids) => (kids.some((id) => under.get(id).length) ? BRANCH : LEAF)
  // the notes on one side of x, each row of them in line: to the right they begin there, to the left they end there
  const beside = (from, kids, x, middle, side) => {
    if (!kids.length) return
    const widest = Math.max(...kids.map(width)), space = gap(kids)
    let y = middle - (kids.reduce((sum, kid) => sum + tall(kid), 0) + space * (kids.length - 1)) / 2
    for (const kid of kids) {
      const own = tall(kid)
      put(kid, side > 0 ? x : x - width(kid), y + (own - height(kid)) / 2)
      ends.push({ from, to: kid, way: side > 0 ? 'right' : 'left' })
      beside(kid, under.get(kid), x + side * (widest + ACROSS), y + own / 2, side)
      y += own + space
    }
  }

  const steps = stepsOf(tree)
  if (steps.length) {
    // in rows that turn at their end, so each step stands beside or below the one before; its notes hang under it
    const own = steps.map((id, i) => under.get(id).filter((one) => one !== steps[i + 1])), aside = under.get(root).filter((id) => id !== steps[0]), head = tall(root, aside)
    const reach = (id) => width(id) + (under.get(id).length ? ACROSS + Math.max(...under.get(id).map(reach)) : 0)
    const before = steps.map((id, i) => Math.max(width(id) / 2, i ? 0 : width(root) / 2)), after = steps.map((id, i) => Math.max(before[i], icons(id).length ? LEAF + wideIcons(id) : 0, ...own[i].map((one) => HANG + reach(one))))
    const columnOf = (i, inRow) => (Math.floor(i / inRow) % 2 ? inRow - 1 - (i % inRow) : i % inRow)
    const layOut = (inRow) => {
      // the middle of each column: room for the widest in it on either side
      const most = (list, column) => Math.max(0, ...list.filter((_, i) => columnOf(i, inRow) === column)), middles = []
      let right = -STEP
      for (let column = 0; column < inRow; column += 1) { middles.push(right + STEP + most(before, column)); right = middles[column] + most(after, column) }
      const rows = []
      let y = head + STEP
      for (let from = 0; from < steps.length; from += inRow) {
        const here = steps.slice(from, from + inRow), over = Math.max(...here.map(above)), high = over + Math.max(...here.map((id) => size.get(id).height))
        rows.push({ y, over, high })
        y += high + STEP + Math.max(0, ...own.slice(from, from + inRow).map((list) => (list.length ? LEAF * 2 + list.reduce((sum, one) => sum + tall(one) + LEAF, 0) : 0)))
      }
      return { inRow, middles, rows, shown: Math.min(1, SCREEN.width / right, SCREEN.height / (y - STEP)) }
    }
    // as many in a row as show the whole largest, and more when that is no smaller
    const { inRow, middles, rows } = steps.map((_, i) => layOut(i + 1)).reduce((best, one) => (one.shown >= best.shown ? one : best))
    put(root, middles[0] - width(root) / 2, (head - height(root)) / 2)
    beside(root, aside, middles[0] + width(root) / 2 + ACROSS, head / 2, 1)
    steps.forEach((id, i) => {
      const { y, over, high } = rows[Math.floor(i / inRow)], middle = middles[columnOf(i, inRow)]
      ends.push({ from: i ? steps[i - 1] : root, to: id, way: i % inRow ? (Math.floor(i / inRow) % 2 ? 'left' : 'right') : 'down' })
      put(id, middle - width(id) / 2, y + over - above(id) + (high - over - size.get(id).height) / 2, { beside: true })
      let next = y + high + LEAF * 2
      for (const one of own[i]) {
        const space = tall(one)
        ends.push({ from: id, to: one, way: 'under' })
        put(one, middle + HANG, next + (space - height(one)) / 2)
        beside(one, under.get(one), middle + HANG + width(one) + ACROSS, next + space / 2, 1)
        next += space + LEAF
      }
    })
  } else {
    const wide = (id) => Math.max(width(id), under.get(id).reduce((sum, kid) => sum + wide(kid) + LEAF, 0))
    if (wide(root) <= FITS) return null
    const branches = under.get(root), whole = tall(root, branches)
    let cut = 0
    for (let sum = 0; cut < branches.length && sum + tall(branches[cut]) / 2 <= whole / 2; cut += 1) sum += tall(branches[cut]) + BRANCH
    put(root, 0, -height(root) / 2)
    beside(root, branches.slice(0, cut), -ACROSS, 0, -1)
    beside(root, branches.slice(cut), width(root) + ACROSS, 0, 1)
  }
  // where the drawing was: its left edge and its top
  const left = Math.min(...[...places.values()].map((one) => one.x)), top = Math.min(...[...places.values()].map((one) => one.y))
  const x = Math.min(...all.map((note) => note.x)), y = Math.min(...all.map((note) => note.y))
  return { places: [...places].map(([id, one]) => ({ id, x: Math.round(one.x - left + x), y: Math.round(one.y - top + y) })), ends }
}

const PINNED = { left: { fromEnd: 'left', toEnd: 'right' }, right: { fromEnd: 'right', toEnd: 'left' }, down: { fromEnd: 'bottom', toEnd: 'top' }, under: { fromEnd: 'bottom', toEnd: 'left' } }
/** What moves them there. lines: { id, from, to }. */
export function treeOperations({ places, ends }, lines) {
  const ids = (way) => ends.filter((end) => end.way === way).flatMap(({ from, to }) => lines.filter((line) => line.from === from && line.to === to).map((line) => line.id))
  return [...places.map(({ id, x, y }) => ({ kind: 'update_nodes', target: { ids: [id] }, changes: { x, y } })),
    ...Object.keys(PINNED).map((way) => ({ kind: 'update_connections', connectionIds: ids(way), changes: PINNED[way] })).filter((one) => one.connectionIds.length)]
}
