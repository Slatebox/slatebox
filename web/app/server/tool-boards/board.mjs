// A made board's cards taken off, with the engine that knows what else goes with a card (its lines, its outcomes, what
// waits on it). The rules on where cards come from are tool-boards.mjs (imports/api/common). No Meteor.
import { applyWorkshopEdits, validateWorkshop } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { PLAIN_LANES } from '../../imports/api/common/tool-boards.mjs'

/** The board without some of its cards; one a rule holds on to stays. */
export function takeOff(workshop, ids) {
  let board = workshop
  for (const id of ids) board = applyWorkshopEdits(board, [{ kind: 'remove_card', card: { id } }]).workshop ?? board
  return board
}

/**
 * A drafted board without its cards, for a tool Slatebox cannot read for a board: its lanes, their limits and its rules
 * stay. A draft that does not stand without its cards keeps its lanes alone.
 */
export function withoutCards(board) {
  try {
    const bare = takeOff(board, (board.cards ?? []).map((card) => card.id))
    if (!bare.cards.length) return validateWorkshop(bare)
  } catch { /* its lanes alone */ }
  const lanes = (Array.isArray(board?.lanes) ? board.lanes : []).filter((lane) => !lane?.station)
  const plain = (from) => validateWorkshop({ version: 1, title: board?.title || 'Board', lanes: from.map(({ id, label, capacity }) => ({ id, label, ...(capacity && { capacity }) })), cards: [] })
  try { if (lanes.length >= 2) return plain(lanes) } catch { /* the plainest */ }
  return plain(PLAIN_LANES)
}

/** The board without the examples still as the agent wrote them; one the person renamed is theirs and stays. */
export function withoutExamples(workshop, source) {
  const said = source?.cards ?? {}
  return takeOff(workshop, workshop.cards.filter((card) => Object.hasOwn(said, card.id) && said[card.id] === card.label).map((card) => card.id))
}
