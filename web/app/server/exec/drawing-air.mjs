// A drawing the agent laid out by itself, put right before it is shown: room between rows that a line joins, lines of a wide row that
// leave it toward the notes under it, and air beside words that start at a note's edge. Only what is new in the plan is moved, and a
// design keeps its own page (design-tidy.mjs). Notes added beside others of their kind take their look (lookOperations). Pure: scripts/drawing-air.test.mjs.
//
// The engine lets a line of a shaped note leave where its outline reaches farthest toward the other note: on a row twenty times as wide
// as it is high that is its far corner, and the line comes back from there. Until it does not, such a line is given its sides here.

/** What a line with a bend and an arrowhead needs between two rows. */
const ROOM = 56
/** What a straight line and its arrowhead need between two notes side by side, and how much wider a drawing may become for it. */
const BETWEEN = 40, WIDER = 1.3
/** Wider than this against its height, a note's corners draw its lines away. */
const WIDE = 3
// Left-aligned words start 5 from the edge and may end 9 from the other one; top ones start 5 under the edge.
const ASIDE = 4, BELOW = 5

const boxOf = ({ options: o }) => ({ id: o.id, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height, o })
const sound = (b) => [b.x, b.y, b.width, b.height].every(Number.isFinite) && b.width > 0 && b.height > 0
const foot = (b) => b.y + b.height
const right = (b) => b.x + b.width
const over = (a, b) => a.x < right(b) && b.x < right(a)
const level = (a, b) => a.y < foot(b) && b.y < foot(a)

/** Has words, and no offset of its own for them. */
const bare = (o) => Boolean(String(o.text ?? '').trim()) && !o.textOffset?.x && !o.textOffset?.y
const topped = (o) => bare(o) && o.textYAlign === 'top'

const mid = (b) => b.x + b.width / 2
/** Whether the straight line between two notes passes behind a third. */
function behind(from, to, box) {
  const [x, y] = [mid(from), from.y + from.height / 2], [dx, dy] = [mid(to) - x, to.y + to.height / 2 - y]
  let start = 0, end = 1
  for (const [at, d, low, high] of [[x, dx, box.x + 2, right(box) - 2], [y, dy, box.y + 2, foot(box) - 2]]) {
    if (!d) { if (at <= low || at >= high) return false; continue }
    const [a, b] = [(low - at) / d, (high - at) / d]
    start = Math.max(start, Math.min(a, b)); end = Math.min(end, Math.max(a, b))
  }
  return start < end
}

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

/** Changes for single notes ([id, { key: value }]) as few operations: one for all that take the same value of the same setting. */
function together(changes) {
  const groups = new Map()
  for (const [id, patch] of changes) for (const [key, value] of Object.entries(patch)) {
    const name = key + JSON.stringify(value)
    if (!groups.has(name)) groups.set(name, { ids: [], changes: { [key]: value } })
    groups.get(name).ids.push(id)
  }
  // (settings that go to the very same notes go in one)
  const byIds = new Map()
  for (const group of groups.values()) { const name = JSON.stringify(group.ids); byIds.set(name, { ids: group.ids, changes: { ...byIds.get(name)?.changes, ...group.changes } }) }
  return [...byIds.values()].map((group) => ({ kind: 'update_nodes', target: { ids: group.ids }, changes: group.changes }))
}

/** What the plan's later steps set of a note's look, whatever comes after them: the names, or true where a step says its notes in another way than by id. */
function saidLater(operations, id) {
  const names = new Set()
  for (const op of operations) {
    if (op?.kind !== 'update_nodes' || !LOOK.some((key) => named(op.changes, key))) continue
    if (!Array.isArray(op.target?.ids)) return true
    if (op.target.ids.includes(id)) for (const key of LOOK) if (named(op.changes, key)) names.add(key)
  }
  return names
}
const named = (changes, key) => changes?.[key] !== undefined || (key === 'foregroundColor' && changes?.fontColor !== undefined)

/**
 * Notes added beside notes of the same kind (boxes with words, about as large) take their font, size, edge and alignment: only what the
 * plan left out, which the engine had filled with its own (a second three notes beside the first three, TEST 2026-12-29). A drawing of its
 * own, whose notes a line joins, keeps its look. The color of the words goes with the fill it was chosen for, never onto another.
 * operations: the plan's own. → operations to go right after its last add_nodes, so that what the plan says later stands
 */
export function lookOperations(nodes, before, operations) {
  const old = nodes.filter((node) => before.has(node.options?.id) && plain(node)), fresh = nodes.filter((node) => node.options && !before.has(node.options.id) && plain(node))
  const added = new Set(fresh.map((node) => node.options.id))
  if (!old.length || !fresh.length || nodes.some((node) => node.relationships?.associations?.some((line) => added.has(line.parentId) && added.has(line.childId)))) return []
  const said = new Map(operations.filter((op) => op?.kind === 'add_nodes').flatMap((op) => (op.ids ?? []).map((id) => [id, op.style ?? {}])))
  return together(fresh.flatMap((node) => {
    const box = boxOf(node), peers = old.filter(({ options: o }) => alike(o.width, box.width) && alike(o.height, box.height))
    const looks = new Map()
    for (const peer of peers) {
      const look = lookIn(peer.options), key = JSON.stringify(look), known = looks.get(key) ?? { look, count: 0, fills: new Set() }
      known.count += 1; known.fills.add(String(peer.options.backgroundColor).toLowerCase()); looks.set(key, known)
    }
    // (one note alone is no manner yet: two that look the same are)
    const best = [...looks.values()].sort((a, b) => b.count - a.count)[0], own = said.get(node.options.id)
    if (!own || !best || best.count < 2) return []
    const later = saidLater(operations, node.options.id)
    if (later === true) return []
    const sameFill = best.fills.has(String(node.options.backgroundColor).toLowerCase())
    const changes = Object.fromEntries(Object.entries(best.look).filter(([key]) => own[key] === undefined && !later.has(key) && (key !== 'foregroundColor' || sameFill)))
    return Object.keys(changes).length ? [[node.options.id, changes]] : []
  }))
}

/**
 * The plan with that look (lookOperations): a new note is made in it, so it is never drawn in another font first and costs the plan no
 * operation; notes made together that differ in it are given theirs right after the last of the added ones.
 */
export function withLook(operations, look) {
  const of = new Map(), done = new Set()
  for (const op of look) for (const id of op.target.ids) of.set(id, { ...of.get(id), ...op.changes })
  const born = operations.map((op) => {
    const changes = op?.kind === 'add_nodes' && op.ids?.length ? of.get(op.ids[0]) : null
    if (!changes || (op.count ?? op.ids.length) !== op.ids.length || !op.ids.every((id) => JSON.stringify(of.get(id)) === JSON.stringify(changes))) return op
    for (const id of op.ids) done.add(id)
    return { ...op, style: { ...op.style, ...changes } }
  })
  const rest = look.map((op) => ({ ...op, target: { ...op.target, ids: op.target.ids.filter((id) => !done.has(id)) } })).filter((op) => op.target.ids.length)
  const last = born.findLastIndex((op) => op?.kind === 'add_nodes') + 1
  return [...born.slice(0, last), ...rest, ...born.slice(last)]
}

/**
 * nodes: the slate as the plan leaves it; before: the ids that were on it. → { room, words }: operations to go after the plan's own, for
 * where its notes and lines stand, and for the air beside its words (the first to go when a plan would become too long)
 */
export function airOperations(nodes, before) {
  const none = { room: [], words: [] }
  const all = nodes.filter((node) => node?.options && !node.options.isComment).map(boxOf).filter(sound)
  const fresh = all.filter((box) => !before.has(box.id)), old = all.filter((box) => before.has(box.id)), byId = new Map(fresh.map((box) => [box.id, box]))
  if (!fresh.length || fresh.some(({ o }) => Number(o.rotate?.rotationAngle ?? o.rotationAngle))) return none
  const lines = nodes.flatMap((node) => node?.relationships?.associations ?? [])
    .map((line) => ({ line, from: byId.get(line.parentId), to: byId.get(line.childId) })).filter(({ from, to }) => from && to && from !== to)
  const was = new Map(fresh.map((box) => [box.id, { x: box.x, y: box.y, width: box.width, height: box.height }]))
  const meets = (box, others) => others.some((other) => over(box, other) && level(box, other))
  /** The new places, where none of them comes onto what stood there and was clear of it. */
  const move = (places) => {
    if (places.some(({ box, ...to }) => meets(to, old) && !meets(box, old))) return
    for (const { box, ...to } of places) Object.assign(box, to)
  }

  // Room between two rows that a line joins: everything under it goes down together. A frame round some of the notes is no row: it goes
  // with the first row in it, and is as much taller as the rows in it come apart.
  const holds = (frame, box) => frame !== box && frame.x <= box.x && frame.y <= box.y && right(frame) >= right(box) && foot(frame) >= foot(box)
  const inside = new Map(fresh.map((box) => [box, fresh.filter((other) => holds(box, other) && !(box.o.groupId && box.o.groupId === other.o.groupId))]))
  const frames = fresh.filter((box) => inside.get(box).length > 1 && !lines.some(({ from, to }) => from === box || to === box))
  const rows = rowsOf(fresh.filter((box) => !frames.includes(box))), rowOf = new Map(rows.flatMap((row, i) => row.boxes.map((box) => [box, i])))
  // Lines from a heading to one far down its list, or from a manager to a second row of people: straight, they pass behind the notes
  // between; with square bends the engine leads them round, where there is a way: columns 10 apart sent six of an org chart's 24 lines
  // round the whole drawing (TEST 2026-12-29), 40 apart none.
  const between = (a, b, box) => { const [up, low] = a.y < b.y ? [a, b] : [b, a]; return box.y >= foot(up) && foot(box) <= low.y }
  const hidden = lines.filter(({ line, from, to }) => !line.sourceAnchor && !line.targetAnchor && (line.lineType === 'orthogonal' || (from.x < mid(to) && mid(to) < right(from)))
    && fresh.some((box) => between(from, to, box) && box !== from && box !== to && !frames.includes(box) && !holds(from, box) && !holds(to, box) && behind(from, to, box)))
  // (a list with lines beside it stays as close as it was drawn: opened, it would be torn, or tear the list on the other side of a mind map)
  const spanned = (i) => hidden.some(({ from, to }) => Math.min(rowOf.get(from), rowOf.get(to)) <= i && Math.max(rowOf.get(from), rowOf.get(to)) > i)
  const joined = new Set(lines.map(({ from, to }) => [rowOf.get(from), rowOf.get(to)].sort((a, b) => a - b)).filter(([a, b]) => b === a + 1 && !spanned(a)).map(([a]) => a))
  const down = []
  let sum = 0
  // (words that start at a note's top make it taller below, and that comes off the room)
  const grows = (row) => (row.boxes.some(({ o }) => topped(o)) ? BELOW : 0)
  rows.forEach((row, i) => { if (joined.has(i - 1)) sum += Math.max(0, ROOM + grows(rows[i - 1]) - (row.top - rows[i - 1].foot)); down.push(sum) })
  if (sum) move(fresh.map((box) => {
    const at = frames.includes(box) ? inside.get(box).filter((one) => rowOf.has(one)).map((one) => down[rowOf.get(one)]) : [down[rowOf.get(box)]]
    const least = Math.min(...at), most = Math.max(...at)
    return { box, x: box.x, y: box.y + least, width: box.width, height: box.height + most - least }
  }))

  // Room between two neighbors that a line joins: the drawing opens there from top to foot, and what lies across the opening grows with it.
  const cuts = [], sides = lines.map(({ from, to }) => [from, to])
  if (hidden.length) for (const row of rows) for (const box of row.boxes) {
    const next = row.boxes.filter((other) => other.x >= right(box) && level(box, other)).sort((a, b) => a.x - b.x)[0]
    if (next) sides.push([box, next])
  }
  for (const [from, to] of sides) {
    const [l, r] = from.x < to.x ? [from, to] : [to, from], gap = r.x - right(l)
    if (gap <= 0 || gap >= BETWEEN || !level(l, r)) continue
    const at = right(l) + gap / 2, near = cuts.find((cut) => Math.abs(cut.at - at) < BETWEEN)
    if (near) near.more = Math.max(near.more, BETWEEN - gap); else cuts.push({ at, more: BETWEEN - gap })
  }
  const span = Math.max(...fresh.map(right)) - Math.min(...fresh.map((box) => box.x)), more = cuts.reduce((total, cut) => total + cut.more, 0)
  const across = (box, cut) => box.x < cut.at && right(box) > cut.at
  const shape = ({ o }) => PLAIN.has(String(o.shape ?? 'rectangle').toLowerCase()) && !o.image
  if (more && span + more <= WIDER * span && !fresh.some((box) => !shape(box) && cuts.some((cut) => across(box, cut)))) {
    const wide = (box, test) => cuts.filter((cut) => test(box, cut)).reduce((total, cut) => total + cut.more, 0)
    move(fresh.map((box) => ({ box, x: box.x + wide(box, (b, cut) => cut.at <= b.x), y: box.y, width: box.width + wide(box, across), height: box.height })))
  }

  // The lines of a wide row, out of its foot and into the heads of the notes under it (or the other way up), with square bends.
  const turned = []
  for (const { line, from, to } of lines) {
    if (line.sourceAnchor || line.targetAnchor || Math.abs(rowOf.get(from) - rowOf.get(to)) !== 1) continue
    if (![from, to].some((box) => box.width > WIDE * box.height) || Math.abs(from.x + from.width / 2 - to.x - to.width / 2) < 2) continue
    const falls = foot(from) <= to.y
    if (Math.abs(falls ? to.y - foot(from) : from.y - foot(to)) >= ROOM / 2) turned.push({ from: from.id, to: to.id, falls })
  }
  // (one operation for the lines out of one note, else for those into one)
  const bent = []
  while (turned.length) {
    const [first] = turned, out = turned.filter((one) => one.from === first.from && one.falls === first.falls), into = turned.filter((one) => one.to === first.to && one.falls === first.falls)
    const set = out.length >= into.length ? out : into
    for (const one of set) turned.splice(turned.indexOf(one), 1)
    bent.push({ kind: 'update_connections', from: { ids: [...new Set(set.map((one) => one.from))] }, to: { ids: [...new Set(set.map((one) => one.to))] },
      changes: { lineType: 'orthogonal', fromEnd: first.falls ? 'bottom' : 'top', toEnd: first.falls ? 'top' : 'bottom' } })
  }
  const curved = hidden.filter(({ line }) => line.lineType !== 'orthogonal')
  for (const from of new Set(curved.map((one) => one.from))) {
    bent.push({ kind: 'update_connections', from: { ids: [from.id] }, to: { ids: curved.filter((one) => one.from === from).map((one) => one.to.id) }, changes: { lineType: 'orthogonal' } })
  }
  const places = fresh.map((box) => [box.id, Object.fromEntries(['x', 'y', 'width', 'height'].filter((key) => box[key] !== was.get(box.id)[key]).map((key) => [key, box[key]]))])

  // Air for words at an edge (a note that has an offset keeps it). A note grows for it only where nothing stands right under it.
  const airy = []
  for (const box of fresh) {
    const { o } = box
    if (!bare(o)) continue
    const x = o.textXAlign === 'left' ? ASIDE : o.textXAlign === 'right' ? -ASIDE : 0
    const under = { x: box.x, y: foot(box), width: box.width, height: BELOW }, tight = all.some((other) => other !== box && !(byId.has(other.id) && holds(other, { ...box, height: box.height + BELOW })) && over(under, other) && level(under, other))
    const y = topped(o) && !tight ? BELOW : 0
    if (x || y) airy.push([box.id, { textOffset: { x, y }, ...(y && { height: box.height + BELOW }) }])
  }
  return { room: [...together(places), ...bent], words: together(airy) }
}
