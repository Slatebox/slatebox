// What somebody copies of a slate they may read and not edit: what a reader of it is given (slate-for-reader.mjs), so a
// copy never holds what the slate itself keeps from them. Whoever may edit the slate copies all of it, and never comes here.
// Asked by slates.copy, which every copy of a slate goes through, and by the library where a student account copies.
import { LEFT_OUT_OF_COPY } from '../../imports/api/common/copy-left-out.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { asStarted, asUnanswered } from '../learn/check-copy.mjs'
import { deckForReader } from '../methods/hidden-decks.mjs'
import { holdsExplanations, quietBoard } from './quiet-boards.mjs'
import { slateForReader } from './slate-for-reader.mjs'

/** Said to the person whose copy it is. */
export const COPY_LEFT_OUT = LEFT_OUT_OF_COPY.notes

// A board without what is not on the slate any more: its reveal rule names no note that was left out, and is gone when it
// has nothing else to show. Its undo steps and trades are of the slate they were made on.
function boardForCopy(record, hidden) {
  const workshop = record?.model?.workshop, rules = workshop?.behaviour?.rules
  if (!Array.isArray(rules) || !rules.some((rule) => rule?.kind === 'reveal' && rule.notes?.some((id) => hidden.has(id)))) return record
  const left = rules.flatMap((rule) => {
    if (rule?.kind !== 'reveal' || !rule.notes) return [rule]
    const { notes, ...rest } = rule, kept = notes.filter((id) => !hidden.has(id))
    if (kept.length) return [{ ...rest, notes: kept }]
    return rule.truth ? [rest] : []
  })
  const { undo: _undo, trades: _trades, ...own } = record
  return { ...own, model: { ...record.model, workshop: { ...workshop, behaviour: { ...workshop.behaviour, rules: left } } } }
}

/** The slate as a reader copies it, or the same object when its boards hide nothing. slate: a course's check as every learner starts it. */
export function slateForCopy(slate) {
  const hidden = waitingNotes(slate)
  if (!hidden.size) return slate
  const shown = slateForReader(slate)
  return {
    ...shown,
    ...(slate.creative && { creative: boardForCopy(slate.creative, hidden) }),
    ...(slate.boards && { boards: Object.fromEntries(Object.entries(slate.boards).map(([id, record]) => [id, boardForCopy(record, hidden)])) }),
  }
}

/**
 * A library version's content ({ slate, deck }, or a smart component's { workshop }) as a reader copies it, or the same object
 * when nothing in it is kept from them: no hidden note, no explanation, and the chips of a quiz back where they start, in its
 * presentation too.
 */
export function contentForCopy(content) {
  if (content?.workshop) {
    const workshop = quietBoard(content.workshop)
    return workshop === content.workshop ? content : { ...content, workshop }
  }
  if (!content?.slate) return content
  const started = asUnanswered(content.slate), left = slateForCopy(started), slate = asStarted(left, quietBoard)
  const deck = content.deck && deckForReader(content.deck, started)
  return slate === content.slate && deck === content.deck ? content : { ...content, slate, ...(content.deck && { deck }) }
}

/** What contentForCopy leaves out that its person is told of: 'notes', 'explanations' (copy-left-out.mjs has the words). */
export function keptFromCopy(content) {
  const boards = content?.workshop ? [content.workshop] : content?.slate ? slateBoards(content.slate).map((board) => board.model.workshop) : []
  return [...(content?.slate && waitingNotes(asUnanswered(content.slate)).size ? ['notes'] : []), ...(boards.some(holdsExplanations) ? ['explanations'] : [])]
}
