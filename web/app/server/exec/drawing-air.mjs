// A drawing the agent laid out by itself, put right before it is shown: room between rows that a line joins, lines of a wide row that
// leave it toward the notes under it, and air beside words that start at a note's edge. Only what is new in the plan is moved, and a
// design keeps its own page (design-tidy.mjs). Notes added beside others of their kind take their look (lookOperations). Pure: scripts/drawing-air.test.mjs.
//
// The engine lets a line of a shaped note leave where its outline reaches farthest toward the other note: on a row twenty times as wide
// as it is high that is its far corner, and the line comes back from there. Until it does not, such a line is given its sides here.

/** What a line with a bend and an arrowhead needs between two rows. */
const ROOM = 56
/** Wider than this against its height, a note's corners draw its lines away. */
const WIDE = 3
// Left-aligned words start 5 from the edge and may end 9 from the other one; top ones start 5 under the edge.
const ASIDE = 4, BELOW = 5

const boxOf = ({ options: o }) => ({ id: o.id, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height, o })
const sound = (b) => [b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width > 0 && b.height > 0
const foot = (b) => b.y + b.height
const right = (b) => b.x + b.width
const over = (a, b) => a.x < right(b) && b.x < right(a)

/** The notes as rows from the top: those that share any height are one row. */
function rowsOf(boxes) {
  const rows = []
  for (const box of [...boxes].sort((a, b) => a.y - b.y)) {
    const row = rows.at(-1)
    if (row && box.y < row.foot) { row.boxes.push(box); row.foot = Math.max(row.foot, foot(box)) } else rows.push({ top: box.y, foot: foot(box), boxes: [box] })
  }
  return rows
}

// What a note's look is made of, as a plan names it (the fill is left to the agent: it may stand for something).
const LOOK = ['fontFamily', 'fontSize', 'foregroundColor', 'borderColor', 'borderWidth', 'borderStyle', 'textXAlign', 'textYAlign', 'textOffset']
const PLAIN = new Set(['rectangle', 'roundedrectangle'])
const lookIn = (o) => Object.fromEntries(LOOK.map((key) => [key, key === 'foregroundColor' ? o.fontColor ?? o.foregroundColor : o[key]]).filter(([, value]) => value !== undefined && value !== null))
const alike = (a, b) => a < 2 * b && b < 2 * a
const plain = ({ options: o }) => Boolean(o && String(o.text ?? '').trim() && !o.isComment && !o.image && !o.solid && PLAIN.has(String(o.shape ?? 'rectangle').toLowerCase()))

/**
 * Notes added beside notes of the same kind (boxes with words, about as large) take their font, size, edge and alignment: only what the
 * plan left out, which the engine had filled with its own (a second three notes beside the first three, TEST 2026-12-29). What the plan
 * says itself stands, and so does a drawing of its own, whose notes a line joins. operations: the plan's own. → operations to go after them
 */
export function lookOperations(nodes, before, operations) {
  const old = nodes.filter((node) => before.has(node.options?.id) && plain(node)), fresh = nodes.filter((node) => node.options && !before.has(node.options.id) && plain(node))
  const added = new Set(fresh.map((node) => node.options.id))
  if (!old.length || !fresh.length || nodes.some((node) => node.relationships?.associations?.some((line) => added.has(line.parentId) && added.has(line.childId)))) return []
  const said = new Map(operations.filter((op) => op?.kind === 'add_nodes').flatMap((op) => (op.ids ?? []).map((id) => [id, op.style ?? {}])))
  return fresh.flatMap((node) => {
    const box = boxOf(node), peers = old.filter(({ options: o }) => alike(o.width, box.width) && alike(o.height, box.height))
    const looks = new Map()
    for (const peer of peers) { const look = lookIn(peer.options), key = JSON.stringify(look); looks.set(key, { look, count: (looks.get(key)?.count ?? 0) + 1 }) }
    // (one note alone is no manner yet: two that look the same are)
    const best = [...looks.values()].sort((a, b) => b.count - a.count)[0], own = said.get(node.options.id)
    if (!own || !best || best.count < 2) return []
    const now = lookIn(node.options), changes = Object.fromEntries(Object.entries(best.look).filter(([key, value]) => own[key] === undefined && JSON.stringify(now[key]) !== JSON.stringify(value)))
    return Object.keys(changes).length ? [{ kind: 'update_nodes', target: { ids: [node.options.id] }, changes }] : []
  })
}

/** nodes: the slate as the plan leaves it; before: the ids that were on it. → operations to go after the plan's own, or [] */
export function airOperations(nodes, before) {
  const all = nodes.filter((node) => node?.options && !node.options.isComment).map(boxOf).filter(sound)
  const fresh = all.filter((box) => !before.has(box.id)), byId = new Map(fresh.map((box) => [box.id, box]))
  if (!fresh.length || fresh.some(({ o }) => Number(o.rotate?.rotationAngle ?? o.rotationAngle))) return []
  const lines = nodes.flatMap((node) => node?.relationships?.associations ?? [])
    .map((line) => ({ line, from: byId.get(line.parentId), to: byId.get(line.childId) })).filter(({ from, to }) => from && to && from !== to)
  const changes = new Map(), set = (id, patch) => changes.set(id, { ...changes.get(id), ...patch })

  // Air for words at an edge. (A person's own words about where they stand are not known here: a note that has an offset keeps it.)
  for (const { id, o } of fresh) {
    if (!String(o.text ?? '').trim() || o.textOffset?.x || o.textOffset?.y) continue
    const x = o.textXAlign === 'left' ? ASIDE : o.textXAlign === 'right' ? -ASIDE : 0, y = o.textYAlign === 'top' ? BELOW : 0
    if (!x && !y) continue
    set(id, { textOffset: { x, y }, ...(y && { height: o.height + BELOW }) })
    byId.get(id).height += y ? BELOW : 0
  }

  // Room between two rows that a line joins: everything under it goes down together.
  const rows = rowsOf(fresh), rowOf = new Map(rows.flatMap((row, i) => row.boxes.map((box) => [box.id, i])))
  const joined = new Set(lines.map(({ from, to }) => [rowOf.get(from.id), rowOf.get(to.id)].sort((a, b) => a - b)).filter(([a, b]) => b === a + 1).map(([a]) => a))
  const down = []
  let sum = 0
  rows.forEach((row, i) => { if (joined.has(i - 1)) sum += Math.max(0, ROOM - (row.top - rows[i - 1].foot)); down.push(sum) })
  const moved = fresh.map((box) => ({ ...box, y: box.y + down[rowOf.get(box.id)] })), old = all.filter((box) => before.has(box.id))
  // (never onto what stands there already)
  const lands = moved.some((box, i) => down[rowOf.get(box.id)] && old.some((other) => over(box, other) && box.y < foot(other) && other.y < foot(box) && !(fresh[i].y < foot(other) && other.y < foot(fresh[i]))))
  if (sum && !lands) for (const box of moved) if (down[rowOf.get(box.id)]) { byId.get(box.id).y = box.y; set(box.id, { y: box.y }) }

  const operations = [...changes].map(([id, patch]) => ({ kind: 'update_nodes', target: { ids: [id] }, changes: patch }))
  // The lines of a wide row, out of its foot and into the heads of the notes under it (or the other way up), with square bends.
  for (const { line, from, to } of lines) {
    if (line.sourceAnchor || line.targetAnchor || Math.abs(rowOf.get(from.id) - rowOf.get(to.id)) !== 1) continue
    if (![from, to].some((box) => box.width > WIDE * box.height) || Math.abs(from.x + from.width / 2 - to.x - to.width / 2) < 2) continue
    const falls = foot(from) <= to.y
    if (Math.abs(falls ? to.y - foot(from) : from.y - foot(to)) < ROOM / 2) continue
    operations.push({ kind: 'update_connections', from: { ids: [from.id] }, to: { ids: [to.id] }, changes: { lineType: 'orthogonal', fromEnd: falls ? 'bottom' : 'top', toEnd: falls ? 'top' : 'bottom' } })
  }
  return operations
}
