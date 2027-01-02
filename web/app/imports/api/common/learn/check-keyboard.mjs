// Answering a knowledge check by keyboard (Slatebox Learn): the same answer a drag makes, without the pointer. Pure:
// the check strip's keyboard row (CheckKeys.jsx) and the tests read it.
//
// The row lists the shown question's answer chips. Arrow keys (or Home and End) move between them; Enter or Space picks
// one up. Then the arrow keys move between the question's columns (the tray first, as "Not answered"), and Enter or
// Space puts the chip at the end of that column; Escape puts it down where it was. Each step is said aloud through a
// polite live region. The placement goes through the same path as a drag (useComponentTaking onMove → learn.answer), so
// the canvas redraws the chip where the keyboard put it.
import { checkQuestions, checkStageView } from './check-taking.mjs'

/** The shown question as the keyboard row reads it: its prompt, its chips (with their column) and its columns. */
export function keyboardStage(board, { placements = [], qid } = {}) {
  const questions = checkQuestions(board)
  if (!questions) return null
  const stage = questions.find((question) => question.qid === qid) ?? questions[0]
  const view = checkStageView(board, { placements, qid: stage.qid })
  const tray = board.quiz.tray
  const lanes = (view.lanes ?? []).map((lane) => ({ id: lane.id, label: lane.id === tray ? 'Not answered' : String(lane.label ?? ''), tray: lane.id === tray }))
  // the tray first: where a chip goes to be taken back
  lanes.sort((a, b) => Number(b.tray) - Number(a.tray))
  const laneLabel = new Map(lanes.map((lane) => [lane.id, lane.label]))
  const chips = (view.cards ?? []).map((card) => ({ id: card.id, label: String(card.label ?? ''), laneId: card.laneId, laneLabel: laneLabel.get(card.laneId) ?? '', placed: card.laneId !== tray }))
  return { qid: stage.qid, prompt: String(stage.prompt ?? ''), chips, lanes }
}

/**
 * The drawn board after the keyboard puts a chip in a column (at its end): what the canvas would hold after a drag, for
 * useComponentTaking's onMove (placementsAfterMove reads it). Null when the chip or the column is not on this question.
 */
export function drawnAfterKeyboard(board, { placements = [], qid, cardId, laneId } = {}) {
  const questions = checkQuestions(board)
  if (!questions) return null
  const view = checkStageView(board, { placements, qid })
  const card = (view.cards ?? []).find((item) => item.id === cardId)
  if (!card || !(view.lanes ?? []).some((lane) => lane.id === laneId)) return null
  const rest = view.cards.filter((item) => item.id !== cardId)
  return { ...view, cards: [...rest, { ...card, laneId }] }
}

/** The next index in a row of n for a key: arrows wrap, Home and End jump. Null for any other key. */
export function rovingIndex(index, key, n) {
  if (n <= 0) return null
  if (key === 'ArrowRight' || key === 'ArrowDown') return (index + 1) % n
  if (key === 'ArrowLeft' || key === 'ArrowUp') return (index - 1 + n) % n
  if (key === 'Home') return 0
  if (key === 'End') return n - 1
  return null
}

/** What the live region says at each step. */
export const KEYBOARD_WORDS = Object.freeze({
  hint: 'Answer with the keyboard: arrow keys choose an answer chip, Enter picks it up, arrow keys choose a column, Enter puts it there. Escape cancels.',
  chip: (chip) => `${chip.label}, ${chip.placed ? `in ${chip.laneLabel}` : 'not answered'}.`,
  picked: (chip) => `Picked up ${chip.label}. Choose a column with the arrow keys, then press Enter.`,
  lane: (lane) => `${lane.label}.`,
  placed: (chip, lane) => (lane.tray ? `${chip.label} taken back: not answered.` : `${chip.label} placed in ${lane.label}.`),
  cancelled: (chip) => `${chip.label} put down where it was.`,
  // again: the button's own word (assessment.mjs againWord)
  submitted: (again) => `This attempt is submitted. Choose ${again} to answer again.`,
  busy: 'Your answer is being checked. Press Enter again in a moment.',
})
