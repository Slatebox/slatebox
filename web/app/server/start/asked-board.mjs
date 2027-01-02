// The board somebody gets whose free amount of the day is used up: only the one they plainly asked for, with the columns they named (or, for
// a task board, the three it always has, in their language) and not one card. Nobody drafts it, so nothing on it is made up: every word is
// theirs. For anything else null, and nothing goes on the slate (interview-core.mjs, talk-build.mjs).
import { askedBoard, boardAsWritten, leavesColumns } from '../../imports/api/common/named-board.mjs'
import { listHeading, slateNameOf } from '../../imports/api/common/first-slate.mjs'
import { namedKinds } from '../../imports/api/common/start-kind.mjs'
import { requestLanguage } from '../../imports/api/common/used-up-words.mjs'
import { CREDIT_REFUSALS } from '../../imports/api/common/credit-refusals.mjs'
import { MAIN_BOARD, slateBoards } from '../../imports/api/common/slate-boards.mjs'

const COLUMNS = {
  en: ['To do', 'Doing', 'Done'], de: ['Zu erledigen', 'In Arbeit', 'Erledigt'], es: ['Por hacer', 'En curso', 'Hecho'],
  fr: ['À faire', 'En cours', 'Terminé'], pt: ['A fazer', 'Em andamento', 'Concluído'],
}
/** What options.startTalk.fallback says of a slate that was given one. */
export const EMPTY_BOARD = 'empty'

/** Whether this refusal is about the day's amount, or about what a guest may ask at all. */
export const usedUp = (refusal) => refusal?.code === 'guest' || refusal?.error === 'guest' || CREDIT_REFUSALS.includes(refusal?.code) || CREDIT_REFUSALS.includes(refusal?.error)

/** said: their messages, the oldest first. The latest that names a thing to make decides. */
export function emptyBoard(said) {
  for (const words of [...said].reverse()) {
    const asked = askedBoard(words)
    if (asked?.columns) return boardAsWritten(asked.columns, words)
    // ("with a column for each room": which ones is not said)
    if (asked) return leavesColumns(words) ? null : { ...boardAsWritten(COLUMNS[requestLanguage(words)], words), title: listHeading(words) || slateNameOf(words) }
    if (namedKinds(words).length) return null
  }
  return null
}

/** Whether the slate's first board is still that empty one, untouched: what is built afterwards takes its place. */
export const stillEmpty = (slate) => slate?.options?.startTalk?.fallback === EMPTY_BOARD && slateBoards(slate)[0]?.id === MAIN_BOARD
  && slate.creative?.revision === 0 && slate.creative.model?.workshop?.cards?.length === 0
