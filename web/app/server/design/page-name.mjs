import { headlineName, untitledSlateName } from '../../imports/api/common/first-note-words.mjs'

/** A design that landed by itself can name its owner's empty slate. Use exactly
 * the saved operations, even when another preview has come along in the meantime.
 * Match the original title and that save in one write so a later edit wins. */
export default async function nameFirstPage(slates, { board, userId, id, writes }) {
  const { _id: boardId } = board
  const was = board.options?.name
  if (!boardId || !userId || board.userId !== userId || !id || board.nodes?.length ||
      (was != null && typeof was !== 'string') || !untitledSlateName(was)) return null
  const [edit] = writes ?? []
  if (writes?.length !== 1 || edit?.method !== 'slates.applyOperations') return null
  const parts = edit.input?.plan?.operations
  if (!Array.isArray(parts)) return null
  const name = headlineName(parts.filter(part => part.kind === 'add_nodes').map(part => ({
    options: { text: part.text, fontSize: part.style?.fontSize, xPos: part.x, yPos: part.y },
  })))
  if (!name || name === was) return null
  const changed = await slates.updateOne({
    _id: boardId, userId, 'options.name': was ?? null,
    'lastNativeCanvasProposal.id': id, 'lastNativeCanvasProposal.uid': userId,
    nativeConversationRevision: (board.nativeConversationRevision ?? 0) + 1,
  }, { $set: { 'options.name': name } })
  return changed.matchedCount === 1 ? name : null
}
