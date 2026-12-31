// delete_board on slates.applyOperations: a whole board taken off a slate by an agent. It is a suggestion like the notes an agent
// takes away: a person on the slate keeps or discards it, unless they let this agent edit directly (slate-operations.mjs
// canvasEditRoute). Either way the board is kept for Undo (server/boards-away), and in a class only whoever runs it deletes one.
import { problem } from './errors.mjs'
import { boardSummary, slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { BOARD_AWAY_WORDS } from '../../imports/api/common/board-away.mjs'
import { isRefusal } from '../boards-away/core.mjs'

export const isDeleteBoardPlan = (plan) => Array.isArray(plan?.operations) && plan.operations.some((op) => op?.kind === 'delete_board')

function readPlan(plan, slate) {
  const [op] = plan.operations
  if (plan.operations.length !== 1 || Object.keys(op).some((key) => key !== 'kind' && key !== 'boardId'))
    throw problem(400, 'invalid_operation_plan', 'A delete_board plan holds one operation, { kind: "delete_board", boardId }, and a message.')
  const board = slateBoards(slate).find(({ id }) => id === op.boardId)
  if (!board) throw problem(404, 'board_not_found', 'That board is not on this slate. Use a boardId from slates.get (boards).', { details: { boards: slateBoards(slate).map(boardSummary) } })
  return board
}

/** route: how this caller's edits land here (canvasEditRoute). */
export async function applyDeleteBoard(principal, input, { deps, mode, resource: slate }, { kind, who }) {
  if (!deps.boardsAway) throw problem(400, 'invalid_operation_plan', 'This server deletes no boards.')
  // What Slatebox's own agent writes for a conversation or a task is shown by its notes, which say nothing of a board, and its
  // Keep has no Undo for one. In the conversation "delete this board" does it, asks first and can be undone.
  if (principal.modelPlans || principal.builtin === 'slatebox') throw problem(403, 'not_here', BOARD_AWAY_WORDS.byPerson)
  const board = readPlan(input.plan, slate)
  const no = await deps.boardsAway.mayNot(slate, board, principal.userId)
  if (no) throw problem(403, 'forbidden', no)
  const { title } = boardSummary(board), cards = board.model.workshop.cards?.length ?? 0
  const answer = (status, revision, message, more = {}) => ({ status, body: {
    ok: true, shareId: slate.shareId, revision, message, operations: [{ kind: 'delete_board', boardId: board.id }], report: { boardId: board.id, title, cards }, ...more,
  } })
  const message = input.plan.message || input.userMessage || ''
  if (mode === 'preview') return answer(200, slate.revision ?? 0, message)
  if (kind === 'suggest') {
    const { summary, suggestion } = await deps.suggestions.suggestBoard(principal, slate, { board: { boardId: board.id, title, cards }, message, identity: who })
    return answer(202, slate.revision ?? 0, `Suggested on the slate: ${summary}, for a person there to keep or discard. Nothing is deleted until then.`, { outcome: 'suggested', suggestion })
  }
  try {
    const { id, revision } = await deps.boardsAway.take({ slate, boardId: board.id, actor: principal, sure: true, source: 'operations', expectedRevision: input.expectedRevision })
    if (kind === 'direct') await deps.suggestions.boardApplied(principal, slate, { board: { boardId: board.id, title, cards }, away: id, revision, message, identity: who })
    return answer(201, revision, message, { outcome: 'saved' })
  } catch (error) {
    if (isRefusal(error)) throw problem(409, 'slate_changed', error.reason)
    throw error
  }
}
