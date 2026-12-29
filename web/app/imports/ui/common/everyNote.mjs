// Every note on the canvas, those its boards draw (their lanes and cards) included. What is saved leaves those out: a board
// draws them from its own model (the engine's isDerivedNode). MIT, no Meteor, no React.
import { withoutHidden } from './hiddenNotes.mjs'

/** The slate as it is drawn now, as JSON text; null when it cannot be read. */
export function everyNote(slate) {
  const engine = slate?.v2 ?? slate
  try {
    if (typeof engine?.exportJSON === 'function' && typeof engine.isDerivedNode === 'function' && Array.isArray(engine.nodes?.allNodes)) {
      // The engine's own export, asked to keep every note: the board's notes as they are drawn now.
      const whole = Object.create(engine, { isDerivedNode: { value: () => false } })
      return engine.exportJSON.call(whole, engine.nodes.allNodes)
    }
    return slate?.exportJSON?.() ?? null
  } catch {
    try { return slate?.exportJSON?.() ?? null } catch { return null }
  }
}

/**
 * The slate as a file that holds its notes one by one (draw.io, Excalidraw) is made from: a board's lanes and cards are notes
 * there too. Not a note a board still hides, nor one that is only shown and is in no picture either (a preview that waits for Keep).
 */
export function notesForFile(slate) {
  const engine = slate?.v2 ?? slate, text = everyNote(slate)
  const json = withoutHidden(typeof text === 'string' ? JSON.parse(text) : text, engine)
  if (!Array.isArray(json?.nodes) || typeof engine.governanceOf !== 'function') return json
  const out = new Set((engine.nodes?.allNodes ?? []).filter((note) => engine.governanceOf(note)?.capabilities?.exportable === false).map((note) => note.options?.id))
  if (!out.size) return json
  return { ...json, nodes: json.nodes.filter(({ options }) => !out.has(options?.id)).map((node) => {
    const lines = node.relationships?.associations
    return Array.isArray(lines) ? { ...node, relationships: { ...node.relationships, associations: lines.filter(({ parentId, childId }) => !out.has(parentId) && !out.has(childId)) } } : node
  }) }
}
