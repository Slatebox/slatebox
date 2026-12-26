// Every door that drafts a board for a person (For you, a start page tile, a start conversation, an outside agent's
// smartComponents.draft, the board builder) asks here first, so one rule holds for all of them (tool-boards.mjs): a board
// about a connected tool never gets made-up cards. No Meteor.
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { lanesBoard, toolOfBoard, toolSource } from '../../imports/api/common/tool-boards.mjs'
import { withoutCards } from './board.mjs'

/**
 * → { board, source }: the board as it is kept, and where its cards come from.
 *   tools, uses, words, asked   as toolOfBoard reads them
 *   title                       the board's name
 *   draft()                     the agent's draft, already held to the quality gate, on a general subject or for a tool
 *                               that cannot be read for a board; never called for one that can (nothing is asked of a
 *                               model, so nothing is charged)
 */
export async function boardFor({ tools, uses, words, asked = false, title, draft }) {
  const tool = toolOfBoard({ tools, uses, words, asked })
  if (tool?.subject) return { board: validateWorkshop(lanesBoard(tool, title)), source: toolSource(tool) }
  const drafted = await draft()
  if (tool) return { board: withoutCards(drafted), source: toolSource(tool) }
  return { board: drafted, source: { from: 'examples' } }
}
