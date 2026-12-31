// A line's label is read between the two notes it joins, so it needs the room there: four parts 30 apart, their lines labeled with a
// whole sentence each, showed three letters of every label and hid the rest behind the parts (start page walk, 2026-12-30). A label the
// agent wrote is kept to its name, and the notes of a new drawing stand far enough apart for it. Pure.

const NAME = 32
const MOST = 280
const AROUND = 28
const STACKED = 48
const LETTER = 0.56
const EDGE = 10
// where along its line a label stands when two lines join the same two notes
const NEAR = 0.3

const SCALE = /\bto scale\b|\bsame scale\b|\bscale (?:drawing|1)|\bfloor ?plans?\b|\b\d+(?:[.,]\d+)?\s?(?:mm|cm|m|ft|feet|in|inch(?:es)?)\b|maßst[aä]b|grundriss|\ba escala\b|à l.échelle/iu
/** Whether the distances in what was asked for are measures: then none of them is changed. */
export const drawnToScale = (asked) => SCALE.test(String(asked ?? ''))

// ("if amount > 500: ask the finance lead" says nothing without its second half)
const CONDITION = /^(?:if|when|unless|wenn|falls|si|cuando|quand|se|quando)\s|^[^:—–]*(?:[<≤≥]|(?<![-=])>)/iu
/** A label as it is drawn on a line: "4 · payment — web server sends payment request to …" is "4 · payment". One without a break stays whole. */
export function lineLabel(label) {
  const words = typeof label === 'string' ? label.replace(/\s+/g, ' ').trim() : ''
  if (words.length <= NAME || CONDITION.test(words)) return label
  const name = words.split(/\s+[—–-]\s+|:\s+|;\s+|\s+\(/)[0].trim()
  return name.length <= NAME && /\p{L}{2}/u.test(name) ? name : label
}

const pairOf = (from, to) => JSON.stringify([from, to].sort())
/** Two labeled lines the plan draws between the same two notes ("send back", "sends it again"): each has its words near its own start, not both in the middle. */
function apartOnPair(operations) {
  const pairs = new Map()
  operations.forEach((op, i) => {
    const [from, to] = [op?.from?.ids, op?.to?.ids]
    if (op?.kind !== 'connect_nodes' || !op.style?.label || from?.length !== 1 || to?.length !== 1 || from[0] === to[0]) return
    const key = pairOf(from[0], to[0])
    pairs.set(key, [...pairs.get(key) ?? [], i])
  })
  const places = new Map()
  for (const two of pairs.values()) {
    if (two.length !== 2 || two.some((i) => operations[i].style.labelPosition !== undefined)) continue
    const [first, second] = two
    places.set(first, NEAR).set(second, operations[first].from.ids[0] === operations[second].from.ids[0] ? 1 - NEAR : NEAR)
  }
  return places.size ? operations.map((op, i) => (places.has(i) ? { ...op, style: { ...op.style, labelPosition: places.get(i) } } : op)) : operations
}

const plainly = (words) => String(words ?? '').replace(/\s+/g, ' ').trim().toLowerCase()
/** The plan with every label it writes on a line kept to its name, and two between the same notes apart. asked: the person's words; what they gave for a line stays whole. */
export function shortLabelsPlan(plan, asked = '') {
  const theirs = plainly(asked)
  if (!Array.isArray(plan?.operations)) return plan
  let changed = false
  const operations = plan.operations.map((op) => {
    const field = op?.kind === 'connect_nodes' ? 'style' : op?.kind === 'update_connections' ? 'changes' : null, label = field && op[field]?.label
    const name = label && !theirs.includes(plainly(label)) ? lineLabel(label) : label
    if (!label || name === label) return op
    changed = true
    return { ...op, [field]: { ...op[field], label: name } }
  })
  const apart = apartOnPair(operations)
  return changed || apart !== operations ? { ...plan, operations: apart } : plan
}

/** The labeled lines between a slate's notes: [{ from, to, width }], width as the label is drawn. */
export function labeledLines(nodes = []) {
  const lines = new Map()
  for (const node of nodes) for (const line of node?.relationships?.associations ?? []) {
    const label = String(line?.label ?? '').trim()
    if (label && line.parentId && line.childId) lines.set(line.id ?? `${line.parentId}>${line.childId}`, { from: line.parentId, to: line.childId, width: label.length * (Number(line.labelFontSize) || 13) * LETTER })
  }
  return [...lines.values()]
}

const shared = (a, b, at, size) => Math.min(a[at] + a[size], b[at] + b[size]) - Math.max(a[at], b[at])
/** Whether two boxes stand beside each other along one side, with nothing between them. */
function neighbors(a, b, boxes, { at, size, across, breadth }) {
  if (shared(a, b, across, breadth) < Math.min(a[breadth], b[breadth]) / 3) return false
  const low = a[at] + a[size], high = b[at]
  if (high < low) return false
  return !boxes.some((c) => c !== a && c !== b && c[at] < high && c[at] + c[size] > low && shared(c, a, across, breadth) > 0 && shared(c, b, across, breadth) > 0)
}

const ACROSS = { at: 'x', size: 'width', across: 'y', breadth: 'height' }, DOWN = { at: 'y', size: 'height', across: 'x', breadth: 'width' }

/**
 * Where the notes ({ id, box }) of one drawing stand so that the labels between neighbors can be read: id → its box, only for those that
 * change. What stands past a gap moves on with it, so rows, columns and order stay; a heading over the whole row grows with the row.
 * A note that stands in a frame that was there before (`frame`, its box) stays in it: the gaps in there grow as far as the
 * frame has room, and move only what stands in it, as a gap outside moves nothing in it.
 */
export function roomForLabels(notes, lines) {
  const boxes = new Map(notes.map(({ id, box }) => [id, { ...box }])), all = [...boxes.values()], onPair = new Map()
  const frames = new Map(notes.map(({ id, frame }) => [boxes.get(id), frame]))
  for (const { from, to, width } of lines) onPair.set(pairOf(from, to), [...onPair.get(pairOf(from, to)) ?? [], Math.min(width, MOST)])
  for (const { from, to, width } of lines) {
    const one = boxes.get(from), two = boxes.get(to)
    if (!one || !two || one === two) continue
    // two labels share the line's length: the part between their places holds half of each
    const both = onPair.get(pairOf(from, to)), wide = both.length < 2 ? Math.min(width, MOST) : (both[0] + both[1]) / 2 / (1 - 2 * NEAR), high = both.length < 2 ? STACKED : STACKED * 1.5
    for (const side of [ACROSS, DOWN]) {
      const [a, b] = one[side.at] <= two[side.at] ? [one, two] : [two, one]
      if (!neighbors(a, b, all, side)) continue
      const start = b[side.at], end = b.x + b.width, frame = frames.get(b), moves = (box) => box[side.at] >= start && frames.get(box) === frame, grows = (box) => side === ACROSS && box.x < start && frames.get(box) === frame && box !== a && box.x <= a.x && box.x + box.width >= end
      const room = !frame ? Infinity : Math.min(...all.filter((box) => moves(box) || grows(box)).map((box) => frame[side.at] + frame[side.size] - EDGE - box[side.at] - box[side.size]))
      const more = Math.min(room, Math.ceil((side === ACROSS ? wide + AROUND : high) - (start - a[side.at] - a[side.size])))
      if (more > 0) for (const box of all) {
        if (moves(box)) box[side.at] += more
        else if (grows(box)) box.width += more
      }
      break
    }
  }
  return new Map(notes.filter(({ id, box }) => ['x', 'y', 'width'].some((key) => boxes.get(id)[key] !== box[key])).map(({ id }) => [id, boxes.get(id)]))
}
