// A copy of a slate that 3D stands on (a published talk, a library item's), without the notes its boards still hide.
import { quotingArt, waitingNotes } from './waiting-notes.mjs'

/** The ids of the slate's notes that wait for an answer, and of what a style wrote on it out of their words. */
export const waitingIn = (slate) => { const hidden = waitingNotes(slate); return new Set([...hidden, ...quotingArt(slate?.nodes, hidden)]) }

/** slate without the notes in `out` (a Set of ids) and without the lines that end on them. A note that keeps all its lines is the same object. */
export function withoutTheseNotes(slate, out) {
  if (!out.size) return slate
  const ends = (line) => out.has(line?.childId) || out.has(line?.parentId)
  return { ...slate, nodes: (slate.nodes || []).filter((node) => !out.has(node?.options?.id)).map((node) => {
    const lines = node?.relationships?.associations
    return lines?.some(ends) ? { ...node, relationships: { ...node.relationships, associations: lines.filter((line) => !ends(line)) } } : node
  }) }
}

/** A deck (its row), with what the slate's boards hide by now taken out of the copy it plays over. slate: whose boards say it. */
export function deckAsHiddenNow(row, slate) {
  const hidden = waitingNotes(slate)
  if (!hidden.size || typeof row?.slateJSON !== 'string') return row
  const copy = JSON.parse(row.slateJSON)
  return { ...row, slateJSON: JSON.stringify(withoutTheseNotes(copy, new Set([...hidden, ...quotingArt(copy.nodes, hidden)]))) }
}

/** A library item's content ({ slate, deck }) as its talk may show it: the deck's copy and the slate, which plays when the deck has none. */
export function libraryContentAsShown(content) {
  const slate = typeof content?.slate === 'string' ? JSON.parse(content.slate) : content?.slate, hidden = waitingNotes(slate)
  if (!hidden.size) return content
  return { ...content, slate: withoutTheseNotes(slate, new Set([...hidden, ...quotingArt(slate.nodes, hidden)])), deck: deckAsHiddenNow(content.deck, slate) }
}
