// The one button of a course's question (Slatebox Learn). Pure: the course players hand it to the presenter (setWay), the
// tests read it.
//
// A question had two places that looked like the way on: Submit in the strip on top, and "Answer to continue" at the
// lower right (owner, 2026-12-25). Now the button at the lower right is the only one, in one spot: quiet words while
// something is missing ("Choose an answer"), Submit (Check in practice) once the answer is whole, then Next, or Start
// attempt 2. The strip on top only says things.
import { answerKind } from './answer-view.mjs'
import { assessmentVerdict, nextAttemptWord } from './assessment.mjs'
import { questionType } from './check-taking.mjs'
import { answerShape, axisChips, flowSlots, isGraded, isRound2, rankNeeds, responseComplete, writeRule } from './component-taking.mjs'

const placedChips = (board, placements) => new Set((placements ?? []).filter((item) => item.laneId !== board.quiz?.tray).map((item) => item.cardId))

/** How much of the question shown is answered: { whole, left (pieces still to place), some }. */
export function answerProgress(board, attempt, qid) {
  if (isRound2(board)) {
    const response = attempt?.response ?? null
    const shape = answerShape(board)
    let all = 1, done = 0
    if (shape === 'values' || shape === 'ranges') { all = axisChips(board).length; done = Object.keys(response?.at ?? {}).length }
    else if (shape === 'order') { all = rankNeeds(board); done = response?.order?.length ?? 0 }
    else if (shape === 'parents') { const list = Object.values(response?.parent ?? {}); all = board.quiz.questions[0]?.cards.length ?? 1; done = list.filter((parent) => parent !== null).length }
    else { all = flowSlots(board).length; done = new Set((response?.placements ?? []).map((item) => item.laneId)).size }
    const whole = responseComplete(board, response)
    return { whole, left: whole ? 0 : Math.max(1, all - done), some: done > 0 }
  }
  const stage = board?.quiz?.questions?.find((question) => question.qid === qid)
  if (!stage) return { whole: false, left: 1, some: false }
  const out = placedChips(board, attempt?.placements)
  const done = stage.cards.filter((id) => out.has(id)).length
  const chooses = answerKind(board, qid) || ['single', 'truefalse', 'multi', null].includes(questionType(board, qid))
  const left = chooses ? (done ? 0 : 1) : stage.cards.length - done
  return { whole: left === 0, left, some: done > 0 }
}

/** What is still missing from an answer, in the few words the quiet button has. */
export function missingWords(board, attempt = null, qid = null) {
  if (writeRule(board)) return 'Write your answer'
  const { left, some } = answerProgress(board, attempt, qid ?? board?.quiz?.questions?.[0]?.qid)
  const shape = answerShape(board)
  if (shape === 'values' || shape === 'ranges' || shape === 'order') return some && left > 0 ? `Place ${left} more` : 'Set your answer'
  const kind = answerKind(board, qid)
  if (kind) return kind === 'many' ? 'Choose your answers' : 'Choose an answer'
  return some && left > 0 ? `Place ${left} more` : 'Place the pieces'
}

const lower = (words) => words.charAt(0).toLowerCase() + words.slice(1)
const quiet = (words, more = {}) => ({ state: 'held', words, name: `Next, not ready: ${lower(words)}`, why: `${words}.`, press: null, ...more })
const NEXT = Object.freeze({ state: 'next', words: 'Next', name: 'Next', press: null })

/** The clock time the next attempt opens ("3:40 PM"; with its day when that is not today). */
export function opensAt(retryAt, now = Date.now(), locale = undefined) {
  const at = Date.parse(retryAt)
  if (!Number.isFinite(at)) return ''
  const day = new Date(at).toDateString() !== new Date(now).toDateString()
  return new Intl.DateTimeFormat(locale, { ...(day && { month: 'short', day: 'numeric' }), hour: 'numeric', minute: '2-digit' }).format(new Date(at))
}

/**
 * The first question of a check group with no answer yet, other than the one on screen: { number, index (its stop) }, or
 * null. A group opened at its last question (a link, a kept place) leads back to it, never to a button that does nothing.
 */
export function unansweredStop(steps, boards, components, spec) {
  if (!spec?.checkStepId) return null
  const open = [...boards].filter((b) => b.checkStepId === spec.checkStepId && b.id !== spec.id && !components?.[b.id]).sort((a, b) => (a.group?.index ?? 0) - (b.group?.index ?? 0))[0]
  const index = open ? steps.findIndex((step) => step.gate?.component === open.id || step.boards?.includes(open.id)) : -1
  return index < 0 ? null : { number: (open.group?.index ?? 0) + 1, index }
}

/**
 * What the button at the lower right is while the learner is at a question. `check` is useComponentTaking's answer;
 * `met` whether the stop lets them on (the server's word: the player's isMet); `soft` a stop that only asks.
 * → { state, words, name, why, press }: state 'held' (quiet: something is missing), 'submit', 'busy', 'start' (the next
 * attempt), 'turn' (another question of the same check) or 'next'; press what a press does ('submit', 'start', 'turn', or
 * 'open', the stop of `open`, unansweredStop) or null (the presenter's own next). Null: nothing to say here (no question at
 * this stop).
 */
export function wayOf(check, { met = false, soft = false, open = null, now = Date.now() } = {}) {
  if (!check?.taking || !check.board) return null
  const { board, attempt, qid, assessment = null, practice = false, busy = false, failed = false } = check
  const verb = practice ? 'Check' : 'Submit'
  if (!isGraded(board)) {
    if (met || soft) return NEXT
    // a poll, a scale, a reflection: its answer goes as it is given, and Next opens once the server has it
    const given = busy || (!writeRule(board) && attempt && answerProgress(board, attempt, qid).whole)
    return given && !check.said ? { state: 'busy', words: 'Saving…', name: 'Saving…', press: null } : quiet(missingWords(board, attempt, qid))
  }
  if (busy) { const words = practice ? 'Checking…' : 'Submitting…'; return { state: 'busy', words, name: words, press: null } }
  const verdict = assessment ? assessmentVerdict(attempt) : null
  if (assessment?.locked && !assessment.passed) return met ? NEXT : quiet(`Try again at ${opensAt(assessment.retryAt, now)}`)
  if (verdict ? !verdict.passed : assessment && attempt?.state === 'submitted' && attempt.correct === false) { const words = nextAttemptWord(assessment); return { state: 'start', words, name: words, why: `Choose ${words}.`, press: 'start' } }
  if (!attempt) return met ? NEXT : quiet(missingWords(board, null, qid))
  if (attempt.state === 'submitted') {
    if (met) return NEXT
    if (check.retry && !assessment) return quiet(answerKind(board, qid) ? 'Choose another answer' : 'Move a piece')
    if (open) { const words = `Answer question ${open.number}`; return { state: 'turn', words, name: words, why: `Choose ${words}.`, press: 'open' } }
    return quiet('Answer every question')
  }
  // a board of several questions: the button leads to the next one with no answer, and submits them together
  const { whole } = answerProgress(board, attempt, qid)
  if (whole && check.count > 1 && check.left?.length) return { state: 'turn', words: 'Next question', name: `Go to question ${check.left[0]}`, why: 'Choose Next question.', press: 'turn' }
  if (!whole) return met && !answerProgress(board, attempt, qid).some ? NEXT : quiet(missingWords(board, attempt, qid))
  const words = failed ? `${verb} again` : verb
  return { state: 'submit', words, name: failed ? words : `${verb} your answer`, why: `Choose ${words} to send your answer.`, press: 'submit' }
}
