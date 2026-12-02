// The copy of a slate the live stage plays (never saved back): every note on the canvas, the notes
// a board draws (its lanes and cards) included. The saved document leaves those out (the engine's
// isDerivedNode: a board redraws them from its own model), so a copy made for saving would show a
// kept deck's board steps as empty space. → JSON string, or null.
export function stageCopy(slate) {
  const engine = slate?.v2 ?? slate
  try {
    if (typeof engine?.exportJSON === 'function' && typeof engine.isDerivedNode === 'function' && Array.isArray(engine.nodes?.allNodes)) {
      // The engine's own export, asked to keep every note: the board's notes as they are drawn now.
      const everyNote = Object.create(engine, { isDerivedNode: { value: () => false } })
      return engine.exportJSON.call(everyNote, engine.nodes.allNodes)
    }
    return slate?.exportJSON?.() ?? null
  } catch {
    try { return slate?.exportJSON?.() ?? null } catch { return null }
  }
}

/** Whether a stage copy (JSON string) lacks any of these notes (a board's lanes drawn since). */
export function missingNotes(copy, ids) {
  try {
    const have = new Set((JSON.parse(copy).nodes || []).map((node) => String(node?.options?.id)))
    return ids.some((id) => !have.has(String(id)))
  } catch {
    return false
  }
}
