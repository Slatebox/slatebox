// Where a presentation's live preview on its library page opens (corpus audit 2026-12-08: the whole canvas zoomed out
// to unreadable text, so no deck looked like itself on its page): on the deck's first step, the notes that step frames,
// as large as the box allows. Anyone can still drag and zoom out to the whole slate.

/** The note ids a presentation's first step frames, or null (not a presentation, or a first step that frames the whole slate). */
export function firstStepNotes(content) {
  if (content?.kind !== 'presentation') return null
  const deck = content.deck || {}
  const step = deck.deck?.steps?.[0] || deck.viewpoints?.[0]
  if (!step || step.layout === 'overview' || step.move === 'overview') return null
  const ids = (Array.isArray(step.nodeIds) ? step.nodeIds : []).map(String).filter(Boolean)
  return ids.length ? ids : null
}

/**
 * The region to show for `ids` among the drawn notes (each { id, x, y, width, height } in canvas units) in a view of
 * `view` ({ width, height } in pixels): their union box with `pad` of its size around it, widened or heightened to the
 * view's shape so the whole of it fits, centered. foot: pixels at the view's lower edge that a control stands on: the
 * notes fit above them. → { x, y, width, height } or null (none of them drawn).
 */
export function frameRegion(notes, ids, view, { pad = 0.06, foot = 0 } = {}) {
  const wanted = new Set((ids || []).map(String))
  const found = (notes || []).filter((note) => wanted.has(String(note.id)) && Number.isFinite(note.x) && Number.isFinite(note.y))
  if (!found.length || !(view?.width > 0) || !(view?.height > 0)) return null
  let x0 = Math.min(...found.map((n) => n.x))
  let y0 = Math.min(...found.map((n) => n.y))
  let x1 = Math.max(...found.map((n) => n.x + (n.width || 0)))
  let y1 = Math.max(...found.map((n) => n.y + (n.height || 0)))
  const grow = Math.max(x1 - x0, y1 - y0) * pad
  x0 -= grow; y0 -= grow; x1 += grow; y1 += grow
  let width = Math.max(1, x1 - x0)
  let height = Math.max(1, y1 - y0)
  const clear = Math.max(view.height / 2, view.height - foot)
  const aspect = view.width / clear
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  if (width / height < aspect) width = height * aspect
  else height = width / aspect
  return { x: cx - width / 2, y: cy - height / 2, width, height: height * (view.height / clear) }
}

/**
 * The slate with only what can be seen of `region`: for a box that is a picture of one part of a slate nobody can move
 * around in (the item page on a phone). A presentation's slate holds every step, and one told anew its cards as well, so
 * all of it was drawn, note by note, to show the first step (2026-12-30: 235 to 310 ms of a phone's thread). Kept: each note that meets the
 * region with `room` of its size around it (a shadow, letters past their note), and both ends of each line that may cross it.
 * → the same slate when nothing is left out, or when it has parts of its own beside its notes (a board, a smart component).
 */
export function slateInSight(slate, region, { room = 0.1 } = {}) {
  const nodes = slate?.nodes || []
  if (!region || slate.creative || (Array.isArray(slate.boards) ? slate.boards.length : slate.boards)) return slate
  const more = Math.max(region.width, region.height) * room
  const sight = { x0: region.x - more, y0: region.y - more, x1: region.x + region.width + more, y1: region.y + region.height + more }
  const meets = (b) => b.x0 < sight.x1 && b.x1 > sight.x0 && b.y0 < sight.y1 && b.y1 > sight.y0
  const boxes = new Map(nodes.map(({ options: o = {} }) => {
    // turned, a note reaches as far as its diagonal
    const x = Number(o.x ?? o.xPos) || 0
    const y = Number(o.y ?? o.yPos) || 0
    const w = Number(o.width) || 100
    const h = Number(o.height) || 60
    const far = o.rotate?.rotationAngle || o.rotationAngle || o.rotation ? (Math.hypot(w, h) - Math.min(w, h)) / 2 : 0
    return [String(o.id), { x0: x - far, y0: y - far, x1: x + w + far, y1: y + h + far }]
  }))
  const kept = new Set([...boxes].filter(([, b]) => meets(b)).map(([id]) => id))
  const ends = (node, line) => [String(line.parentId ?? node.options.id), String(line.childId)]
  nodes.forEach(node => {
    const lines = node.relationships?.associations || []
    lines.forEach(line => {
      const ids = ends(node, line)
      const a = boxes.get(ids[0])
      const b = boxes.get(ids[1])
      if (a && b && meets({
        x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0),
        x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1),
      })) ids.forEach(id => kept.add(id))
    })
  })
  if (kept.size === nodes.length) return slate
  return { ...slate, nodes: nodes.filter((node) => kept.has(String(node.options?.id))).map((node) => {
    const lines = node.relationships?.associations || []
    const both = lines.filter((line) => ends(node, line).every((id) => kept.has(id)))
    return both.length === lines.length ? node : { ...node, relationships: { ...node.relationships, associations: both } }
  }) }
}
