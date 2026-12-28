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
