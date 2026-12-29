// Which answers a knowledge check needs: the keyRefs its answer rule names, read by the engine from the board as it
// is saved. null when the board is not a knowledge check (or there is no such board). For courses (courses.mjs).
import { validateWorkshop, quizAnswerRule } from 'slateboxjs/workshops/model'
import 'slateboxjs/workshops/behaviour'
import { firstBoard, slateAsBoard } from '../../imports/api/common/slate-boards.mjs'

/** boardId: the slate's first board where none is named. */
export function checkKeyRefs(slate, boardId = null) {
  try {
    const record = slateAsBoard(slate, boardId ?? firstBoard(slate)?.id)
    const stored = record?.creative?.model?.kind === 'workshop' ? record.creative.model.workshop : null
    if (!stored) return null
    const board = validateWorkshop(structuredClone(stored))
    const rule = quizAnswerRule(board)
    if (!board.quiz || !rule) return null
    return rule.questions.map((question) => question.keyRef)
  } catch {
    return null
  }
}
