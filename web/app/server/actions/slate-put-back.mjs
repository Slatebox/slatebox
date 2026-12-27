// Notes, lines and stored values put back exactly as they were stored (slates.undo and slates.redo). They come from the
// caller's own receipt alone (slate-undo-record.mjs stepPlan, `exact`), by their own ids, and are written into the slate
// a save is building, so the save's own rules hold: its revision check, its event log, its live update. No limit of an
// agent's plan is asked, as nothing here is new to the slate. Pure.
const has = (object, key) => Object.hasOwn(object, key)
const idOf = (node) => node?.options?.id

/**
 * A list of ids with others put back in it, each where `wanted` (the list as it was) had it: just under the first of
 * those that followed it, else just over the last of those it followed. What came since keeps its place.
 */
export function orderWith(present, returning, wanted) {
  const order = [...present]
  const at = new Map(wanted.map((id, index) => [id, index]))
  const sorted = [...returning].sort((a, b) => (at.get(b) ?? Infinity) - (at.get(a) ?? Infinity))
  for (const id of sorted) {
    if (!at.has(id)) { order.push(id); continue }
    const over = order.findIndex((other) => at.has(other) && at.get(other) > at.get(id))
    order.splice(over >= 0 ? over : order.findLastIndex((other) => at.has(other)) + 1, 0, id)
  }
  return order
}

/** The stored values one side of a change had, put on a note's options or a line in place. */
function takeBack(item, { was, now, wasKeys, nowKeys }, side) {
  const [mine, other, keys] = side === 'before' ? [was, now, wasKeys] : [now, was, nowKeys]
  for (const key of Object.keys(other)) if (!has(mine, key)) delete item[key]
  for (const [key, value] of Object.entries(mine)) item[key] = structuredClone(value)
  if (!keys) return
  // the same keys in the same order, as they were stored
  const values = { ...item }
  for (const key of Object.keys(item)) delete item[key]
  for (const key of [...keys, ...Object.keys(values)]) if (has(values, key)) item[key] = values[key]
}

/** Writes `exact` into `slate` (the save's own copy) in place. direction: 'undo' or 'redo'. */
export function putExact(slate, exact, direction) {
  const side = direction === 'undo' ? 'before' : 'after'
  const notes = new Map(slate.nodes.map((node) => [idOf(node), node]))
  // A note that is there again is left alone, and so is a line.
  const back = exact.notes.filter(([id]) => !notes.has(id))
  if (back.length) {
    for (const [id, stored] of back) notes.set(id, structuredClone(stored))
    // (a note with no id of its own, or one that shares its id, keeps its place: only ids are asked)
    const places = new Map()
    const present = slate.nodes.map((node, index) => {
      const key = typeof idOf(node) === 'string' && !places.has(idOf(node)) ? idOf(node) : index
      places.set(key, node)
      return key
    })
    slate.nodes = orderWith(present, back.map(([id]) => id), exact.order ?? []).map((key) => places.get(key) ?? notes.get(key))
  }
  for (const [id, change] of exact.changedNotes) if (notes.has(id)) takeBack(notes.get(id).options, change, side)

  const holder = new Map()
  for (const node of slate.nodes) for (const line of node.relationships?.associations ?? []) if (line?.id != null) holder.set(String(line.id), node)
  const join = (id, line) => {
    const node = notes.get(line.parentId)
    if (!node) return
    node.relationships ??= {}
    const list = (node.relationships.associations ??= [])
    const lines = new Map(list.map((item) => [String(item.id), item])).set(id, line)
    node.relationships.associations = orderWith(list.map((item) => String(item.id)), [id], exact.lineOrder[line.parentId] ?? []).map((key) => lines.get(key))
    holder.set(id, node)
  }
  // The last first: each is put just under the one that followed it.
  for (const [id, stored] of [...exact.lines].reverse()) if (!holder.has(id)) join(id, structuredClone(stored))
  for (const [id, change] of exact.changedLines) {
    const node = holder.get(id)
    const line = node?.relationships.associations.find((item) => String(item?.id) === id)
    if (!line) continue
    takeBack(line, change, side)
    // a line whose starting end the edit moved goes back to that note's own list
    if (line.parentId === idOf(node)) continue
    node.relationships.associations = node.relationships.associations.filter((item) => item !== line)
    join(id, line)
  }
}

// Past this an open canvas is sent the plan's drawing alone (a receipt holds both, and MongoDB takes 16 MB).
const PUT_BACK_MAX = 4000000

/**
 * What an open canvas draws `exact` from (imports/api/client/drawPutBack.mjs), read from the slate as it was
 * stored: { notes, lines, changed, relined, order }. Null when there is nothing to say, or too much to send.
 */
export function putBackFor(slate, exact) {
  const notes = new Map(slate.nodes.map((node) => [idOf(node), node]))
  const lines = new Map(slate.nodes.flatMap((node) => (node.relationships?.associations ?? []).map((line) => [String(line?.id), line])))
  const pick = (from, keys) => Object.fromEntries(keys.map((key) => [key, from[key] ?? null]))
  const LOOK = { text: ['text'], shape: ['shape', 'vectorPath', 'fillRule', 'textBox', 'shapeRef'], width: ['width', 'height'], height: ['width', 'height'] }
  const said = {
    notes: exact.notes.map(([id]) => notes.get(id)?.options).filter(Boolean),
    lines: [...exact.lines.map(([id]) => id), ...exact.changedLines.filter(([, , told]) => told === null).map(([id]) => id)].map((id) => lines.get(id)).filter(Boolean),
    changed: exact.changedNotes.filter(([id, , told]) => told.length && notes.has(id)).map(([id, , told]) => ({ id, options: pick(notes.get(id).options, told.flatMap((key) => LOOK[key])) })),
    relined: exact.changedLines.filter(([id, , told]) => told?.length && lines.has(id)).map(([id, , told]) => ({ id, parentId: lines.get(id).parentId, changes: pick(lines.get(id), told) })),
    order: exact.notes.length ? slate.nodes.map(idOf).filter((id) => typeof id === 'string') : null,
  }
  if (!said.notes.length && !said.lines.length && !said.changed.length && !said.relined.length) return null
  return JSON.stringify(said).length > PUT_BACK_MAX ? null : said
}
