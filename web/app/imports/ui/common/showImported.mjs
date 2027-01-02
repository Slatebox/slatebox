// An import lands beside what the slate holds, often outside the view: once its first notes are drawn (the operation runs replay
// them here) the view widens to show them, and once more when all of them are there. Not again after somebody has moved the view.

/**
 * engineNow(): the slate's engine, or nothing once the slate is gone. ids: the notes the import made. It is looked after for as long as
 * more of them keep coming, and `quiet` ms after the last.
 */
export function showImported(engineNow, ids, { step = 150, quiet = 20000 } = {}) {
  const wanted = new Set(ids), canvas = engineNow()?.element
  let here = 0, since = Date.now(), moved = false
  const hand = () => { if (here) moved = true }
  const over = () => { for (const kind of ['pointerdown', 'wheel']) canvas?.removeEventListener?.(kind, hand, true) }
  for (const kind of ['pointerdown', 'wheel']) canvas?.addEventListener?.(kind, hand, { capture: true, passive: true })
  const look = () => {
    const engine = engineNow()
    if (!engine || engine.element !== canvas || moved) { over(); return }
    const now = (engine.nodes?.allNodes ?? []).filter((note) => wanted.has(note.options?.id)).length
    if (now !== here) {
      if (!here || now === wanted.size) engine.fitToContent?.()
      here = now
      since = Date.now()
    }
    if (here === wanted.size || Date.now() - since > quiet) over()
    else setTimeout(look, step)
  }
  if (wanted.size) look()
  else over()
}
