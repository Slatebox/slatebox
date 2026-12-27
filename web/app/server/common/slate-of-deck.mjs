// The slate a presentation's pages are drawn from: where its steps are a quiz's questions, with each on its own board
// (asked-boards.mjs). Pure.
import { askedSlate } from '../../imports/api/common/learn/asked-boards.mjs'
import { isQuestionNote } from '../../imports/api/common/learn/question-note.mjs'
import { slatePreview } from '../../imports/api/common/slate-preview.mjs'
import { withoutWaitingNotes } from '../../imports/api/common/waiting-notes.mjs'

export function slateOfDeck(slate, row) {
  const asks = (row.viewpoints || []).some((step) => [step?.nodeIds ?? []].flat().some(isQuestionNote))
  const drawn = asks ? slatePreview(slate) : null, nodes = drawn && askedSlate(slate, drawn.nodes)
  return nodes ? { ...withoutWaitingNotes({ ...drawn, nodes }, slate), creative: undefined, boards: undefined } : slate
}
