// What a dot may go on, on a slate: its notes, and the cards of its boards (retros, pros and cons,
// must/should/could), which live in a board's model and not as notes of their own. A card is named as
// the canvas names its note (workshopNodeIds: card-<id> on the first board, <board>:card-<id> on a
// further one), so the canvas's selection, an agent's call and the results all use one id.
// Each comes back as a node ({ options: { id, text } }), the shape voteView and noteLabel read.
import { workshopNodeIds } from 'slateboxjs/workshops/model'
import { MAIN_BOARD, slateBoards } from '../../imports/api/common/slate-boards.mjs'

/** The fields votableNotes reads, for a read of the slate that leaves the rest out. */
export const VOTABLE_FIELDS = Object.freeze({
  'nodes.options.id': 1,
  'nodes.options.text': 1,
  'options.workshopOrigin': 1,
  'creative.model': 1,
  boards: 1,
})

/** Every note and board card on the slate, as nodes. */
export function votableNotes(slate) {
  const out = []
  for (const node of slate?.nodes || []) if (node?.options?.id) out.push(node)
  let boards = []
  try { boards = slateBoards(slate) } catch { boards = [] }
  for (const board of boards) {
    const names = workshopNodeIds.of(board.id === MAIN_BOARD ? undefined : board.id)
    for (const card of board.model?.workshop?.cards || []) {
      if (typeof card?.id !== 'string' || !card.id) continue
      out.push({ options: { id: names.card(card.id), text: String(card.label ?? '') } })
    }
  }
  return out
}

/** Whether this id is a note or a board card on the slate. */
export const isVotable = (slate, id) => votableNotes(slate).some((node) => node.options.id === id)
