// Taking a knowledge check on the canvas (Slatebox Learn). Pure: the canvas page, the check strip and the tests read it.
//
// A knowledge check is a board of columns whose cards are answer chips (the engine's quiz.ts). On the canvas a learner
// sees one question at a time, drawn by the engine as an ordinary board: the question is the board's title, its
// columns say what they mean for that question (A to D, True and False, 1st to 4th) and its chips sit where the
// learner put them (applyPlacements). They drag the chips like any card. Where the chips are is theirs alone: it goes
// to the server as their attempt (learn.answer), and the board everyone else sees never moves. Once they submit
// (learn.submit), each placed chip shows a green or red ring (markQuizResults) and the strip says the score.
import { applyPlacements, markQuizResults, quizAnswerRule, quizStageBoard } from 'slateboxjs/workshops/model'

/** The questions of a board that is a knowledge check, or null for any other board. */
export function checkQuestions(board) {
  const questions = board?.quiz?.questions
  return Array.isArray(questions) && questions.length ? questions : null
}

/**
 * Whether this person takes the check on this slate rather than editing its board: always on a course's check step
 * (learn mode, whoever they are), otherwise when they cannot edit the slate. Only a board the server grades is a check:
 * its questions and an answer rule (learn.mjs checkOf). A poll or a confidence scale has questions (its chip and its
 * columns) but no answer rule, so a viewer of a team slate whose first board is one is never shown a check strip that
 * the server would refuse (409 not_a_check).
 */
export function takesCheck({ board, canEdit = false, learnStepKind = null } = {}) {
  if (!checkQuestions(board) || !quizAnswerRule(board)) return false
  return learnStepKind === 'check' || !canEdit
}

/** The board as this learner sees one question of it: their chips where they put them, ringed once graded. */
export function checkStageView(board, { placements = [], perQuestion = null, qid } = {}) {
  const questions = checkQuestions(board)
  if (!questions) return board
  const stage = questions.find((question) => question.qid === qid) ?? questions[0]
  let view
  try { view = applyPlacements(board, placements) } catch { view = board }
  if (Array.isArray(perQuestion) && perQuestion.length) view = markQuizResults(view, { score: 0, max: 0, perQuestion })
  return quizStageBoard(view, stage.qid)
}

/**
 * The learner's placements once a chip of one question moved: that question's chips as the drawn board has them (their
 * column and their place in it), the other questions' chips as they were. `drawn` is the board the canvas holds after
 * the move (one question's view).
 */
export function placementsAfterMove(board, placements, drawn, qid) {
  const stage = checkQuestions(board)?.find((question) => question.qid === qid)
  if (!stage || !drawn) return placements
  const chips = new Set(stage.cards)
  const tray = board.quiz.tray
  const here = []
  for (const lane of drawn.lanes ?? []) {
    let index = 0
    for (const card of drawn.cards ?? []) {
      if (card.laneId !== lane.id) continue
      if (chips.has(card.id)) here.push({ cardId: card.id, laneId: lane.id, index })
      index += 1
    }
  }
  // A chip back in the tray is not answered: it is left out, as if never placed.
  const placed = here.filter((item) => item.laneId !== tray)
  return [...(placements ?? []).filter((item) => !chips.has(item.cardId)), ...placed]
}

/** How many questions have at least one chip out of the tray. */
export function answeredCount(board, placements) {
  const questions = checkQuestions(board) ?? []
  const tray = board?.quiz?.tray
  const out = new Set((placements ?? []).filter((item) => item.laneId !== tray).map((item) => item.cardId))
  return questions.filter((question) => question.cards.some((card) => out.has(card))).length
}

/** What the check strip says: the question it shows, and the attempt's state or score. */
export function checkStripWords({ index = 0, count = 0, attempt = null, answered = 0 } = {}) {
  const where = count > 1 ? `Question ${index + 1} of ${count}` : 'Question 1 of 1'
  if (!attempt) return where
  if (attempt.state === 'submitted') return `${where} · Score ${attempt.scoreText ?? `${attempt.score ?? 0} of ${attempt.max ?? 0}`}`
  return `${where} · ${answered} of ${count} answered`
}

/** The sentence a graded question says (right or not quite, and the author's explanation), or ''. */
export function questionSentence(attempt, qid) {
  if (attempt?.state !== 'submitted' || !Array.isArray(attempt.perQuestion)) return ''
  return attempt.perQuestion.find((question) => question.qid === qid)?.sentence ?? ''
}

/** A refusal from a learn.* call, in words the strip can show. */
export function checkErrorWords(error) {
  const code = error?.error
  if (code === 'not_found') return 'This check could not be opened. Reload the page and try again.'
  if (code === 'rate_limited') return 'Too many changes at once. Wait a moment and try again.'
  if (code === 'no_key') return error.reason || 'This check has no answers kept yet.'
  if (code === 'stale') return 'Your answers changed in another tab. They are shown as they are now.'
  return error?.reason || 'That did not go through. Try again.'
}

const samePlacements = (a, b) => JSON.stringify(a ?? []) === JSON.stringify(b ?? [])

/**
 * The learner's answers on their way to the server (learn.answer), drawn at once. A drop is the learner's the moment
 * they let go: `current()` is their attempt with every move made so far, sent or not, so the canvas never draws a chip
 * back in the tray while its answer is on the way (owner 2026-12-03: "the nodes flip back to the answers column every
 * time i drop them", on a slow connection). One answer is in flight at a time, on the revision the last one came back
 * with; moves made meanwhile go together in the next. A revision another tab moved on (stale) is read again and the
 * learner's latest placements are sent on it. Any other refusal puts the chips back where the server has them.
 *
 * send({ attemptId, rev, placements }) -> attempt; reread() -> attempt; onShown(attempt) after every change of what to
 * draw; onRefused(error) when a move did not go through.
 */
export function createAnswerSync({ send, reread, onShown = () => {}, onRefused = () => {} } = {}) {
  let server = null
  let local = null
  // a round 2 board's own answer beside the placements (component-taking.mjs: { response, drawn }), sent with them
  let extra = null
  let flying = null
  const sameAnswer = (a, ax, b, bx) => samePlacements(a, b) && JSON.stringify(ax?.response ?? null) === JSON.stringify(bx?.response ?? null)
  const current = () => (server && local ? { ...server, placements: local, ...(extra || {}) } : server)
  const pump = () => {
    if (flying || !local || !server || server.state !== 'open') return flying
    flying = (async () => {
      for (let tries = 0; local && server?.state === 'open'; tries++) {
        const sent = local
        const sentExtra = extra
        try {
          server = await send({ attemptId: server.attemptId, rev: server.rev, placements: sent, ...(sentExtra || {}) })
          if (sameAnswer(local, extra, sent, sentExtra)) { local = null; extra = null }
          if (local && sameAnswer(local, extra, server.placements, server)) { local = null; extra = null }
          onShown(current())
          tries = -1
        } catch (error) {
          if (error?.error === 'stale' && tries < 2) {
            try { server = await reread() } catch (again) { local = null; extra = null; onShown(current()); onRefused(again); break }
            if (server?.state !== 'open') { local = null; extra = null; onShown(current()); onRefused(error); break }
            continue
          }
          local = null
          extra = null
          onShown(current())
          onRefused(error)
          break
        }
      }
    })().finally(() => { flying = null; if (local && server?.state === 'open') pump() })
    return flying
  }
  return {
    current,
    /** The attempt as the server last answered it, with nothing on the way. */
    reset(attempt) { server = attempt ?? null; local = null; extra = null; onShown(current()) },
    /**
     * A move: the learner's placements now (and on a round 2 board, `own` { response, drawn }: its answer and the board
     * as drawn). False when there is no open attempt to answer.
     */
    move(placements, own = null) {
      if (!server || server.state !== 'open') return false
      local = placements
      extra = own
      onShown(current())
      pump()
      return true
    },
    /** Whether an answer is on the way or waiting to go. */
    get pending() { return Boolean(flying || local) },
    /** Resolves once every move made so far has been answered (before a submit grades them). */
    async idle() { while (flying || (local && server?.state === 'open')) await (flying ?? pump()) },
  }
}
