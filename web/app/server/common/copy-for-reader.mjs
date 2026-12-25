// What somebody copies of a slate they may read and not edit: what a reader of it is given (slate-for-reader.mjs), so a
// copy never holds what the slate itself keeps from them. Whoever may edit the slate copies all of it, and never comes here.
// Asked by slates.copy, which every copy of a slate goes through, and by the library where a student account copies.
import { waitingNotes } from '../../imports/api/common/waiting-notes.mjs'
import { asUnanswered } from '../learn/check-copy.mjs'
import { deckForReader } from '../methods/hidden-decks.mjs'
import { slateForReader } from './slate-for-reader.mjs'

/** Said to the person whose copy it is. */
export const COPY_LEFT_OUT = 'This slate keeps some notes hidden. Your copy doesn\'t have them.'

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

/** A library version's content ({ slate, deck }) as a reader copies it, or the same object when nothing is hidden. */
export function contentForCopy(content) {
  const started = content?.slate && asUnanswered(content.slate), slate = started && slateForCopy(started)
  if (slate === started) return content
  return { ...content, slate, ...(content.deck && { deck: deckForReader(content.deck, started) }) }
}
