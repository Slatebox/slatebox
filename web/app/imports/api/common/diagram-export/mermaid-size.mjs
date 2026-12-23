// How large a slate the server writes as Mermaid. Writing a slate compares its notes with one another and walks each
// line through the frames it sits in (../mermaid/export.mjs, shared with the /draw page and left as it is), so the
// work grows with the notes, the lines, and the two together. Past these limits, or for a slate nested too deep to
// walk (a stack overflow), every server caller and recipe gives the same plain answer instead. The browser's own
// export is not limited here. Pure: recipes import it (scripts/recipe-imports.test.mjs).
export const MERMAID_LIMITS = Object.freeze({
  notes: 2000,
  lines: 10_000,
  // notes times lines: the lines between many nested frames
  both: 3_000_000,
})
export const TOO_MANY_FOR_MERMAID =
  `This slate is too large to write as Mermaid: more than ${MERMAID_LIMITS.notes.toLocaleString('en-US')} notes or ${MERMAID_LIMITS.lines.toLocaleString('en-US')} lines, too many of both at once, or nested too deeply.`

const tooMany = () => Object.assign(new Error(TOO_MANY_FOR_MERMAID), { status: 422, code: 'too_many_notes' })
const overflowed = (error) => error instanceof RangeError && /call stack/i.test(error.message)

/** A slate's notes and its lines (each line once, however many of its notes keep it). */
export function mermaidSize(slate) {
  const nodes = Array.isArray(slate?.nodes) ? slate.nodes : []
  const lines = new Set()
  for (const node of nodes) {
    const kept = node?.relationships?.associations
    if (!Array.isArray(kept)) continue
    for (const a of kept) if (a) lines.add(a.id ?? `${a.parentId}>${a.childId}`)
  }
  return { notes: nodes.length, lines: lines.size }
}

/** write() (slateToMermaid, or slateToDiagram as Mermaid) for the slate, or 422 too_many_notes. */
export function guardedMermaid(slate, write) {
  const { notes, lines } = mermaidSize(slate)
  if (notes > MERMAID_LIMITS.notes || lines > MERMAID_LIMITS.lines || notes * lines > MERMAID_LIMITS.both) throw tooMany()
  try {
    return write()
  } catch (error) {
    throw overflowed(error) ? tooMany() : error
  }
}
