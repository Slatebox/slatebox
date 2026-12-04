// Answering a smart component as one learner (Slatebox Learn: a course IS a slate). Pure: the useComponentTaking hook,
// the course presenter and the tests read it.
//
// Every feedback piece on a course slate is a real smart component board (a poll, a confidence scale, a prediction, a
// check, an era check, a reflection). A learner answers it as they answer any board in answering mode: they drag their
// chip, or write in their own card. Where their chip sits is theirs alone, drawn for them and sent to the server as
// their answer (learn.respond with the componentId), never saved on the slate: the board everyone else sees never
// moves. The server grades it against keys the browser never holds, and only then sends what the learner is given (a
// prediction's reveal, a check's explanation). A poll's or scale's columns show the class's counts (learn.tally) once
// the tally rule allows. A knowledge check on an ordinary slate is the same hook over its attempt (learn.answer and
// learn.submit), so there is one way to answer a component.
import { checkQuestions } from './check-taking.mjs'

const rules = (board) => board?.behaviour?.rules || []
const ruleOf = (board, kind) => rules(board).find((r) => r.kind === kind && r.on !== false) || null

/** The board's tally rule's show (always, after-answer, host), or null. */
export const tallyShow = (board) => ruleOf(board, 'tally')?.show || null
/** The board's write rule (a reflection's own card), or null. */
export const writeRule = (board) => ruleOf(board, 'write')
/** Whether the board is graded on the server (it has an answer rule). */
export const isGraded = (board) => Boolean(board?.quiz && ruleOf(board, 'answer'))

/**
 * Whether a drop answers at once: a component of one question (a poll, a scale, a prediction, a single check) is
 * answered the moment a chip lands in a column. A component of several questions (an era check) is answered at Submit.
 */
export function answersOnDrop(board) {
  const questions = checkQuestions(board)
  return Boolean(questions && questions.length === 1)
}

/** Whether the learner's placements answer every question of the board (each has a chip out of the tray). */
export function everyQuestionAnswered(board, placements) {
  const questions = checkQuestions(board) || []
  const tray = board?.quiz?.tray
  const out = new Set((placements || []).filter((p) => p.laneId !== tray).map((p) => p.cardId))
  return questions.length > 0 && questions.every((q) => q.cards.some((c) => out.has(c)))
}

const scoreText = (r) => (r && r.max !== undefined ? `${r.score ?? 0} of ${r.max}` : undefined)

/**
 * The learner's attempt at a course component, in the shape the check view and the answer sync read: their saved
 * answer (learn.course components[id]) when they have one, else an open, empty one. A graded answer is shown
 * submitted (ringed right or not) until they choose Try again; an ungraded one (a poll, a scale) stays open, so they
 * may move their chip and answer again.
 */
export function courseAttempt(componentId, board, saved = null) {
  const graded = isGraded(board)
  const placements = Array.isArray(saved?.placements) ? saved.placements : []
  if (saved && graded) {
    return { attemptId: componentId, rev: 1, state: 'submitted', placements, perQuestion: saved.perQuestion || [], score: saved.score, max: saved.max, scoreText: scoreText(saved), correct: saved.correct ?? null }
  }
  return { attemptId: componentId, rev: saved ? 1 : 0, state: 'open', placements, perQuestion: null }
}

/** The attempt once learn.respond answered: graded and ringed, or (ungraded) still open on the learner's chip. */
export function attemptAfterRespond(componentId, board, placements, result) {
  if (isGraded(board)) {
    return { attemptId: componentId, rev: 1, state: 'submitted', placements, perQuestion: result?.perQuestion || [], score: result?.score, max: result?.max, scoreText: scoreText(result), correct: result?.correct ?? null }
  }
  return { attemptId: componentId, rev: 1, state: 'open', placements, perQuestion: null }
}

/**
 * The course transport the answer sync drives (check-taking.mjs createAnswerSync): a move on a component answered on
 * drop goes to learn.respond at once (the server grades it); a move on an era check stays the learner's until Submit.
 * `respond(input)` is learn.respond, given { componentId, stepId, answer }; `onAnswered(result)` hears every answer.
 */
export function courseTransport({ componentId, stopId, board, respond, onAnswered = () => {} }) {
  // `board` may be a getter: the hook keeps one transport per component and reads the board as it is at each answer
  // (a board that arrives after the component is first shown still answers on drop)
  const boardNow = () => (typeof board === 'function' ? board() : board)
  const answer = async (placements) => {
    const result = await respond({ componentId, ...(stopId && { stepId: stopId }), answer: { placements } })
    // the placements go with it: the player keeps them with the score, so a stop shown again draws this answer's chips
    onAnswered(result, placements)
    return attemptAfterRespond(componentId, boardNow(), placements, result)
  }
  return {
    async send({ placements }) {
      const now = boardNow()
      if (answersOnDrop(now) && everyQuestionAnswered(now, placements)) return answer(placements)
      // nothing to grade yet (a chip back in the tray, or an era check before Submit): theirs, drawn, not sent
      return { attemptId: componentId, rev: 1, state: 'open', placements, perQuestion: null }
    },
    submit: (placements) => answer(placements),
  }
}

/**
 * The board as this learner sees it: their chips (check-taking.mjs checkStageView draws one question with its rings),
 * and on a tallied board the class's counts as the engine's Workshop.tally (aggregates only, never who).
 */
export function withTally(view, tally) {
  if (!view || !tally?.counts) return view
  const lanes = new Set((view.lanes || []).map((l) => l.id))
  const counts = Object.fromEntries(Object.entries(tally.counts).filter(([id]) => lanes.has(id)))
  return { ...view, tally: { counts, ...(tally.viewer === 'host' && { viewer: 'host' }) } }
}

/** Whether to ask for the class's counts now: the tally rule's show and whether this learner has answered. */
export function wantsTally(board, { answered = false, host = false } = {}) {
  const show = tallyShow(board)
  if (!show) return false
  if (show === 'always') return true
  if (show === 'host') return host
  return answered || host
}

/**
 * What a released reveal changes on the slate, for this learner alone: each reveal note gets the reveal's words and is
 * shown (the engine's reveal rule unhides it once they answered). Nothing is released before an answer, so nothing
 * here is ever drawn before one.
 */
export function revealChanges(release) {
  const reveal = release?.reveal
  if (!reveal?.text || !Array.isArray(reveal.notes)) return []
  return reveal.notes.map((id) => ({ id, text: reveal.text, opacity: 1 }))
}

/** A course refusal in words the strip can show (learn.respond, learn.tally). */
export function componentErrorWords(error) {
  const code = error?.error
  if (code === 'not_enrolled') return 'Start the course to answer.'
  if (code === 'answer_first') return 'Answer first to see how everyone answered.'
  if (code === 'no_key') return 'This question can’t be graded just now. Try again later.'
  if (code === 'rate_limited') return 'Too many changes at once. Wait a moment and try again.'
  return error?.reason || 'That did not go through. Try again.'
}
