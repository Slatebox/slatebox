// Taking a knowledge check on the canvas (Slatebox Learn). Pure: the canvas page, the check strip and the tests read it.
//
// A knowledge check is a board of columns whose cards are answer chips (the engine's quiz.ts). On the canvas a learner
// sees one question at a time, drawn by the engine as an ordinary board: the question is the board's title, its
// columns say what they mean for that question (A to D, True and False, 1st to 4th) and its chips sit where the
// learner put them (applyPlacements). They drag the chips like any card. Where the chips are is theirs alone: it goes
// to the server as their attempt (learn.answer), and the board everyone else sees never moves. Once they submit
// (learn.submit), each placed chip shows a green or red ring (markQuizResults) and the strip says the score.
import { applyPlacements, axisAnswerCards, markQuizResults, quizAnswerRule, quizStageBoard } from 'slateboxjs/workshops/model'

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

/** Whether one of a stored slate's boards (slateBoards) is a quiz that somebody who opens it takes. */
export const asksQuestions = (boards) => boards.some(({ model }) => takesCheck({ board: model?.workshop }))

/** What a visitor with nobody signed in is offered on a quiz: to answer as a guest, or (a class's slate, a server without guests) to sign in. */
export const VISITOR_WORDS = Object.freeze({ guest: 'Answer this quiz', signIn: 'Sign in', why: 'Sign in to answer.', first: 'Choose Answer this quiz first.', refused: 'That did not go through. Try again, or sign in.' })

/**
 * The board once an attempt at it is submitted. A reveal rule that waits for every chip then waits for an answer to every
 * question only: chips that are part of no answer (the wrong ones where several are right) rightly stay in the tray, and its
 * notes would never come. Right or wrong makes no difference, as for every other question. The stored board keeps its rule.
 */
export function submittedBoard(board) {
  const waits = (rule) => rule?.kind === 'reveal' && rule.after === 'all-placed'
  if (!checkQuestions(board) || !board.behaviour?.rules?.some(waits)) return board
  return { ...board, behaviour: { ...board.behaviour, rules: board.behaviour.rules.map((rule) => (waits(rule) ? { ...rule, after: 'answer' } : rule)) } }
}

/**
 * A check's board as every learner starts it: the chips of its questions in the tray, wherever its author, trying the check,
 * left them. A card that belongs to no question stays where it is. The same board when nothing has to move, and for a board
 * that is no graded check (it has no answer of one's own: where its cards are is everybody's).
 */
export const startingBoard = (board) => (isGraded(board) ? unansweredBoard(board) : board)

// what makes a timeline a question: it is graded, its answers are counted, or something is shown once it is answered
const ASKS = new Set(['answer', 'tally', 'reveal'])
/**
 * Any board with questions, graded or not, with no answer on it yet: the chips of its questions in the tray, and on a line (a
 * timeline, an estimate) none placed. A timeline that asks nothing is content: its events stay where they are. The same board
 * when nothing has to move. Nothing on a chip says where it was: no place on the line, no card it stood under. A card somebody
 * put under a chip goes to the tray with it, loose as every card there is: left where it was, it would say where the chip belonged.
 *
 * The tray's order is the one it had: moving a card never changes the order a board keeps its cards in, except on a ranking, whose
 * cards are kept as they are ranked (the engine's rankArranged) and stay so once they are dragged back. Its question still lists
 * them as they were. On every other board it is the other way round: a question may have been written since (set_quiz), its chips
 * from first to last, so there the board's own order stands and the question follows it.
 */
export function unansweredBoard(board) {
  if (board?.kind === 'axis') {
    if (board.axis?.mode === 'place' && !board.behaviour?.rules?.some(({ kind }) => ASKS.has(kind))) return board
    // (back beside the line as the engine puts one back, axis.ts axisPlace: a range or a row says where it lay too)
    const own = new Set(axisAnswerCards(board)), placed = (card) => own.has(card.id) && (card.at !== undefined || card.range !== undefined), side = board.lanes?.[1]?.id
    return board.cards?.some(placed) ? { ...board, cards: board.cards.map((card) => (placed(card) ? { ...lifted(card), laneId: side ?? card.laneId } : card)) } : board
  }
  const tray = board?.quiz?.tray, questions = tray ? checkQuestions(board) : null
  if (!questions) return board
  const chips = new Set(questions.flatMap((question) => question.cards ?? []))
  if (board.kind === 'nest') for (const id of chips) for (const card of board.cards) if (card.parentId === id) chips.add(card.id) // (a Set goes on to what is added while it is read)
  const back = (card) => (card.laneId === tray && !['at', 'row', 'range', 'parentId', 'order', 'override'].some((key) => card[key] !== undefined) ? card : { ...lifted(card), laneId: tray })
  if (board.rank) {
    const byId = new Map(board.cards.map((card) => [card.id, card])), others = board.cards.filter((card) => !chips.has(card.id))
    const cards = [...others, ...[...chips].filter((id) => byId.has(id)).map((id) => back(byId.get(id)))]
    return cards.every((card, i) => card === board.cards[i]) ? board : { ...board, cards }
  }
  const listed = board.cards.filter((card) => chips.has(card.id)), trayed = board.kind === 'nest' && listed.every((card, i) => card.laneId === tray && !card.parentId && (!i || (listed[i - 1].order ?? '') <= (card.order ?? '')))
  // (a tree's cards are drawn by their keys, any other board's as they are listed)
  const keys = new Map(listed.map((card, i) => [card.id, orderKey(i)]))
  const cards = trayed ? board.cards : board.cards.map((card) => (!chips.has(card.id) ? card : board.kind === 'nest' ? { ...back(card), order: keys.get(card.id) } : back(card)))
  const asked = askedInOrder(questions, board.cards)
  return asked === questions && cards.every((card, i) => card === board.cards[i]) ? board : { ...board, cards, ...(asked !== questions && { quiz: { ...board.quiz, questions: asked } }) }
}
/** A chip without what a board says of its place: where on a line, under which card, in what order, past which rule. */
const lifted = ({ at: _at, row: _row, range: _range, parentId: _parent, order: _order, override: _override, ...chip }) => chip
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
/** Keys in order, as the engine reads them (its order.ts: base 62, never ending in 0). */
const orderKey = (i) => `V${DIGITS[Math.floor(i / 61)]}${DIGITS[1 + (i % 61)]}`
/** The questions, each with its chips in the order of these cards, or the same list when they are so. */
function askedInOrder(questions, cards) {
  const at = new Map(cards.map((card, i) => [card.id, i])), place = (id) => at.get(id) ?? cards.length
  const out = questions.map((question) => { const ids = question.cards ?? []; return ids.every((id, i) => !i || place(ids[i - 1]) <= place(id)) ? question : { ...question, cards: [...ids].sort((a, b) => place(a) - place(b)) } })
  return out.every((question, i) => question === questions[i]) ? questions : out
}

/**
 * A board as it is kept once its questions were changed (set_quiz), or the same board: each lists its chips as the board does, on a
 * ranking as its question did before, since the ranking may stand solved. Whoever writes a question names them from first to last.
 */
export function withQuestionsInOrder(before, after) {
  const questions = checkQuestions(after), was = checkQuestions(before)
  if (!questions || JSON.stringify(questions) === JSON.stringify(was)) return after
  const known = after.rank ? (was ?? []).flatMap((question) => question.cards ?? []) : []
  const asked = askedInOrder(questions, [...new Set([...known, ...after.cards.map((card) => card.id)])].map((id) => ({ id })))
  return asked === questions ? after : { ...after, quiz: { ...after.quiz, questions: asked } }
}

/**
 * The questions of a slate's knowledge checks, for whoever is not taking one there (an editor sees each check's whole
 * board, its columns and chips but not what is asked): [{ prompt, columns }], `columns` what a
 * question calls its columns ("A: True"). A question its board says already (its title or its callout) is left
 * out, and so is a poll's (no answer rule). Never which answer is right: that is not on the board.
 */
export function questionsToShow(boards) {
  const checks = (Array.isArray(boards) ? boards : []).filter(isCheck)
  // Several checks at once: none, never one check's question over another. The strip asks for the one somebody is at (quizAt).
  if (checks.length > 1) return []
  return checks.flatMap((board) => {
    const named = new Map((board.lanes ?? []).map((lane) => [lane.id, String(lane.label ?? '')]))
    const said = [board.title, board.callout?.text].map((words) => String(words ?? '').trim())
    return checkQuestions(board)
      .filter(({ prompt }) => prompt && !said.includes(prompt.trim()) && !said.includes(prompt.slice(0, 120).trim()))
      .map(({ prompt, lanes, labels }) => ({ prompt, columns: (labels ?? []).map((label, i) => [named.get(lanes?.[i]), label]).filter(([lane, label]) => lane && label && lane !== label).map(([lane, label]) => `${lane}: ${label}`) }))
  })
}

/** Whether any of a slate's boards asks a question its editor is shown, however many quizzes there are (which one: quizAt). */
export const asksHere = (boards) => boards.some((board) => questionsToShow([board]).length > 0)

/** Whether a board is a knowledge check: it asks questions and has an answer rule (a poll has none). */
export const isCheck = (board) => Boolean(checkQuestions(board) && quizAnswerRule(board))
/** Whether somebody answers a board for themselves and is graded: a check, or a question on a line (a timeline, an estimate), which has no columns to answer in. */
export const isGraded = (board) => Boolean(board && quizAnswerRule(board) && (checkQuestions(board) || board.kind === 'axis'))
/** The least share of a quiz, or of the screen it fills, for somebody to be at it. */
const AT_QUIZ = 0.2
/**
 * Which of a slate's quizzes somebody looking at the slate is at: the one that fills most of the screen, or null when none
 * is really in view. `boards`: [{ boardId, board, seen, all }], what of the board is on the screen and all of it, and `screen`,
 * each an area in px. A quiz whose question its board says already counts too, so another's never stands over it.
 */
export function quizAt(boards, screen) {
  const inView = boards.filter(({ board, seen, all }) => isCheck(board) && seen > 0 && (seen >= AT_QUIZ * all || seen >= AT_QUIZ * screen))
  return inView.reduce((most, one) => (!most || one.seen > most.seen ? one : most), null)?.boardId ?? null
}

/** The board as this learner sees one question of it: their chips where they put them, ringed once graded. `submitted`: their attempt is in. */
export function checkStageView(board, { placements = [], perQuestion = null, qid, submitted = false } = {}) {
  const questions = checkQuestions(board)
  if (!questions) return board
  const stage = questions.find((question) => question.qid === qid) ?? questions[0]
  let view
  try { view = applyPlacements(board, placements) } catch { view = board }
  if (Array.isArray(perQuestion) && perQuestion.length) view = markQuizResults(view, { score: 0, max: 0, perQuestion })
  return quizStageBoard(submitted ? submittedBoard(view) : view, stage.qid)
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
  // (a course draws an open mark in each answer not chosen, answer-view.mjs: no card of the board, so never counted)
  const own = new Set((board.cards ?? []).map((card) => card.id))
  const here = []
  for (const lane of drawn.lanes ?? []) {
    let index = 0
    for (const card of drawn.cards ?? []) {
      if (card.laneId !== lane.id || !own.has(card.id)) continue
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

/** The question type the board's answer rule gives a question (single, multi, truefalse, order, match, sort), or null. */
export function questionType(board, qid) {
  const questions = checkQuestions(board)
  const rule = questions ? quizAnswerRule(board) : null
  const at = questions ? questions.findIndex((question) => question.qid === qid) : -1
  if (!rule || at < 0) return null
  return rule.questions?.find((question) => question.qid === qid)?.type ?? rule.questions?.[at]?.type ?? null
}

const placedOf = (board, placements) => {
  const tray = board?.quiz?.tray
  return new Set((placements ?? []).filter((item) => item.laneId !== tray).map((item) => item.cardId))
}

/**
 * Whether a question is done, so the strip may turn to the next one by itself (owner 2026-12-04: question 2 of an era
 * check never appeared). A one-answer question (single, true or false) is done once its chip is out of the tray; any
 * other once every one of its chips is placed. A choose-all question (multi) is done only when every choice is chosen:
 * the browser never holds the key, so it cannot know how many are right; the learner turns it with Next question.
 */
export function questionDone(board, placements, qid) {
  const stage = checkQuestions(board)?.find((question) => question.qid === qid)
  if (!stage) return false
  const out = placedOf(board, placements)
  const type = questionType(board, qid)
  if (type === 'single' || type === 'truefalse') return stage.cards.some((card) => out.has(card))
  return stage.cards.length > 0 && stage.cards.every((card) => out.has(card))
}

/** The questions with no chip out of the tray yet, as numbers from 1 (the strip names them). */
export function questionsLeft(board, placements) {
  const out = placedOf(board, placements)
  return (checkQuestions(board) ?? []).map((question, i) => (question.cards.some((card) => out.has(card)) ? 0 : i + 1)).filter(Boolean)
}

/**
 * The question to show after the one at `index`: the first after it with nothing answered (around to the start), else
 * the next in order; null on the last question with nothing left to answer.
 */
export function nextQuestionIndex(board, placements, index) {
  const count = checkQuestions(board)?.length ?? 0
  if (count < 2) return null
  const left = questionsLeft(board, placements).map((n) => n - 1)
  const after = left.find((i) => i > index) ?? left.find((i) => i !== index)
  if (after !== undefined) return after
  return index < count - 1 ? index + 1 : null
}

/** What is left to answer, in words: "Answer question 3", "Answer questions 2–4", "Answer questions 1, 3 and 4". */
export function questionsLeftWords(left = []) {
  if (!left.length) return 'Submit to grade'
  if (left.length === 1) return `Answer question ${left[0]}`
  const run = left.every((n, i) => i === 0 || n === left[i - 1] + 1)
  if (run) return `Answer questions ${left[0]}–${left.at(-1)}`
  return `Answer questions ${left.slice(0, -1).join(', ')} and ${left.at(-1)}`
}

/**
 * What the check strip says: the question it shows, then what is left to do. Open: which questions still need an
 * answer (`left`, numbers from 1), or "Submit to grade" once each has one. Graded: the score and, on a course check (the
 * attempt says whether it passed), "Passed" or "Not passed yet: try again", so a learner never wonders why Next stays
 * locked. Without `left` the open strip counts the answered questions. A board that is one question of a check group
 * says "Submit your answer" until the group's last one (submitting it grades nothing yet), and once the group is passed
 * its score is the group's: after three questions, "Score 100%", never this one board's "Score 1 of 1".
 */
export function checkStripWords({ index = 0, count = 0, attempt = null, answered = 0, left = null, group = null, practice = false, once = false } = {}) {
  const where = stripPlace({ index, count, group, practice })
  if (!attempt) return where
  if (attempt.state === 'submitted') {
    // a badge check's board says nothing of its own answer (assessment.mjs): only the group's score once it is graded
    // whole, and until then how many of its questions are left
    if (attempt.scoreText === undefined && attempt.max === undefined && !practice) {
      const g = attempt.group
      if (g?.complete && Number.isFinite(g.percent)) return `${where} · Score ${g.percent}% · ${g.passed ? 'Passed' : g.byAgent ? 'Answered by an agent' : 'Not passed'}`
      if (g && g.of > g.answered) return `${where} · Answered, ${g.of - g.answered} left`
      if (attempt.correct === true) return `${where} · Passed`
      return `${where} · Answered`
    }
    const g = !practice && inGroup({ count, group }) ? attempt.group : null
    if (g?.passed === true && attempt.correct === true && Number.isFinite(g.percent)) return `${where} · Score ${g.percent}% · Passed`
    const score = `${where} · Score ${attempt.scoreText ?? `${attempt.score ?? 0} of ${attempt.max ?? 0}`}`
    // practice counts toward nothing: there is no pass to win, so no "Passed" or "try again"; an estimate answered once
    // (its truth on the board: component-taking.mjs answeredOnce) is not tried again, so it never says "try again"
    if (practice || (once && attempt.correct !== true)) return score
    if (attempt.correct === true) return `${score} · Passed`
    if (attempt.correct === false) return `${score} · Not passed yet: try again`
    return score
  }
  if (practice && Array.isArray(left) && !left.length) return `${where} · ${PRACTICE_WORDS.ready}`
  if (Array.isArray(left) && !left.length && inGroup({ count, group }) && Number(group.index) < Number(group.of) - 1) return `${where} · Submit your answer`
  if (Array.isArray(left)) return `${where} · ${questionsLeftWords(groupNumbers(left, { count, group }))}`
  return `${where} · ${answered} of ${count} answered`
}

/**
 * A board of one question in a check group counts its question as 1; the strip names it as the group does (its card's
 * "Question 2 of 4"), so what is left reads "Answer question 2", never "Answer question 1" on question 2.
 */
function groupNumbers(left, { count = 0, group = null } = {}) {
  return inGroup({ count, group }) ? left.map((n) => n + Number(group.index)) : left
}

/** Whether a board is one question of a check group of several (`group`: its place in it, { index, of }). */
function inGroup({ count = 0, group = null } = {}) {
  const of = Number(group?.of)
  const at = Number(group?.index)
  return !(count > 1) && Number.isInteger(of) && of > 1 && Number.isInteger(at) && at >= 0 && at < of
}

/** What a practice board (graded for feedback, counted toward nothing) says, and what its button is called. */
export const PRACTICE_WORDS = Object.freeze({ place: 'Practice', ready: 'Check your answer when you are ready', button: 'Check', then: 'Then Check.' })

/**
 * Which question the strip names. A board of one question in a check group (an era check made of a board per question,
 * course-compile.mjs groupCell: `group: { index, of }`) is that question of the group, as its card says ("Question 2
 * of 4"), never "Question 1 of 1". A practice board of one question is "Practice".
 */
export function stripPlace({ index = 0, count = 0, group = null, practice = false } = {}) {
  if (count > 1) return `Question ${index + 1} of ${count}`
  const of = Number(group?.of)
  const at = Number(group?.index)
  if (Number.isInteger(of) && of > 1 && Number.isInteger(at) && at >= 0 && at < of) return `Question ${at + 1} of ${of}`
  return practice ? PRACTICE_WORDS.place : 'Question 1 of 1'
}

/**
 * The strip's own button, as the words name it: Check on a practice board (checked for feedback, counted toward
 * nothing), Submit on a graded one. Every instruction line and hint says the button the learner will see.
 */
export const submitWord = (practice = false) => (practice ? PRACTICE_WORDS.button : 'Submit')

/** How to answer the question shown, before it is done. */
export function questionHint(board, qid, { count = 1, last = false, practice = false } = {}) {
  const type = questionType(board, qid)
  const then = count > 1 && !last ? 'then choose Next question' : `then ${submitWord(practice)}`
  if (type === 'multi') return `Drag a chip into every answer that fits, ${then}.`
  if (type === 'order') return `Drag each chip into its place, first to last, ${then}.`
  if (type === 'match' || type === 'sort') return `Drag each chip into the column it belongs in, ${then}.`
  return count > 1 && !last ? 'Drag the answer chip into the column you choose. The next question follows.' : `Drag the answer chip into the column you choose, ${then}.`
}

/** The strip's line before any chip is placed (no question shown yet). */
export const firstHint = (practice = false) => `Drag each answer chip into the column you choose, then ${submitWord(practice)}.`

/**
 * The sentence a graded question says (right or not quite, and the author's explanation), or ''. The grader numbers the
 * board's own questions ("Question 1: right."); a board of one question names it as the strip does (stripPlace): in a
 * check group by its place in the group ("Question 2: right."), as practice with no number ("Right.").
 */
export function questionSentence(attempt, qid, { count = 0, group = null, practice = false } = {}) {
  if (attempt?.state !== 'submitted' || !Array.isArray(attempt.perQuestion)) return ''
  const said = attempt.perQuestion.find((question) => question.qid === qid)?.sentence ?? ''
  if (count > 1 || !/^Question 1: /.test(said)) return said
  const place = stripPlace({ count, group, practice })
  if (place === PRACTICE_WORDS.place) return said.replace(/^Question 1: (\w)/, (_, c) => c.toUpperCase())
  const at = /^Question (\d+) of /.exec(place)
  return at ? said.replace(/^Question 1: /, `Question ${at[1]}: `) : said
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

// The server's own no to an answer: it can never be saved. Everything else (a restart, a limit, a fault, no reply) may pass.
const NEVER = new Set(['not_found', 'forbidden', 'registration_required', 'session_required', 'seat_not_allowed', 'attempt_submitted', 'invalid_request', 'not_a_check', 'too_many_attempts'])
export const answerRefused = (error) => NEVER.has(error?.error)

/** What Submit says when an answer could not be sent: it stays on the board, and Submit sends it again. */
export const NOT_SUBMITTED = 'An answer could not be saved just now, so nothing was submitted. Try again.'

const samePlacements = (a, b) => JSON.stringify(a ?? []) === JSON.stringify(b ?? [])

/**
 * The learner's answers on their way to the server (learn.answer), drawn at once. A drop is the learner's the moment
 * they let go: `current()` is their attempt with every move made so far, sent or not, so the canvas never draws a chip
 * back in the tray while its answer is on the way (owner 2026-12-03: "the nodes flip back to the answers column every
 * time i drop them", on a slow connection). One answer is in flight at a time, on the revision the last one came back
 * with; moves made meanwhile go together in the next. A revision another tab moved on (stale) is read again and the
 * learner's latest placements are sent on it. Any other refusal puts the chips back where the server has them. Answers of an
 * earlier page (`earlier`), and those a Submit waits for (holds), go back only at a real no (answerRefused): after anything else
 * they stay drawn and waiting, and the next move, the next Submit or the next opening sends them again.
 *
 * send({ attemptId, rev, placements }) -> attempt; reread() -> attempt; onShown(attempt) after every change of what to
 * draw; onRefused(error) when a move did not go through; onWaiting({ attemptId, before, placements }) at every change of what
 * the server does not have yet (`before`: what it may hold, its last answer first), and onWaiting(null) once it has all of it
 * or refused it (own-placements.mjs keeps it).
 */
export function createAnswerSync({ send, reread, onShown = () => {}, onRefused = () => {}, onWaiting = () => {} } = {}) {
  let server = null
  let local = null
  // a round 2 board's own answer beside the placements (component-taking.mjs: { response, drawn }), sent with them
  let extra = null
  let flying = null
  // the move send() was handed last, while it is on the way
  let sentNow = null
  // answers of an earlier page are among `local`; `rests`: they could not be sent just now, and wait for the next occasion
  let earlier = false, rests = false
  let refusals = 0
  const sameAnswer = (a, ax, b, bx) => samePlacements(a, b) && JSON.stringify(ax?.response ?? null) === JSON.stringify(bx?.response ?? null)
  const current = () => (server && local ? { ...server, placements: local, ...(extra || {}) } : server)
  // the placements last said to wait: a reset leaves them waiting, and only their own answer settles them
  let waits = null
  const wait = () => {
    waits = local
    onWaiting({ attemptId: server.attemptId, before: [server.placements ?? [], ...(sentNow ? [sentNow.placements] : [])], placements: local })
  }
  const settle = (sent) => { if (waits && samePlacements(waits, sent)) { waits = null; onWaiting(null) } }
  const letGo = (sent) => { const last = local ?? sent; local = null; extra = null; earlier = false; refusals += 1; settle(last) }
  const pump = () => {
    if (flying || !local || !server || server.state !== 'open') return flying
    rests = false
    flying = (async () => {
      for (let tries = 0; local && server?.state === 'open'; tries++) {
        const sent = local
        const sentExtra = extra
        sentNow = { placements: sent, extra: sentExtra }
        try {
          server = await send({ attemptId: server.attemptId, rev: server.rev, placements: sent, ...(sentExtra || {}) })
          if (sameAnswer(local, extra, sent, sentExtra)) { local = null; extra = null }
          if (local && sameAnswer(local, extra, server.placements, server)) { local = null; extra = null }
          sentNow = null
          if (local) wait()
          else { earlier = false; settle(sent); settle(server?.placements) }
          onShown(current())
          tries = -1
        } catch (error) {
          if (error?.error === 'stale' && tries < 2) {
            try { server = await reread() } catch (again) { if (earlier && !answerRefused(again)) { rests = true; onRefused(again); break } letGo(sent); onShown(current()); onRefused(again); break }
            if (server?.state !== 'open') { letGo(sent); onShown(current()); onRefused(error); break }
            continue
          }
          if (earlier && !answerRefused(error)) {
            // (a move made meanwhile goes with them at once)
            if (!sameAnswer(local, extra, sent, sentExtra)) { tries = -1; continue }
            rests = true
          } else letGo(sent)
          onShown(current())
          onRefused(error)
          break
        }
      }
    })().finally(() => { flying = null; sentNow = null; if (local && !rests && server?.state === 'open') pump() })
    return flying
  }
  return {
    current,
    /** The attempt as the server last answered it, with nothing on the way. */
    reset(attempt) { server = attempt ?? null; local = null; extra = null; earlier = false; rests = false; onShown(current()) },
    /**
     * A move: the learner's placements now (and on a round 2 board, `own` { response, drawn }: its answer and the board
     * as drawn). False when there is no open attempt to answer.
     */
    move(placements, own = null, { from = null } = {}) {
      if (!server || server.state !== 'open') return false
      if (from === 'earlier') earlier = true
      local = placements
      extra = own
      wait()
      onShown(current())
      pump()
      return true
    },
    /** Whether an answer is on the way or waiting to go. */
    get pending() { return Boolean(flying || local) },
    /**
     * The move not yet handed to send(): made while another answer was in flight (or with none sent yet), or null.
     * { placements, response?, drawn? }. What send() already has is the caller's own to keep (leaveSave.js callKept).
     */
    waiting() {
      if (!local || !server || server.state !== 'open') return null
      if (flying && sentNow && sameAnswer(local, extra, sentNow.placements, sentNow.extra)) return null
      return { placements: local, ...(extra || {}) }
    },
    /** What is on its way stays drawn if it cannot be sent just now (a Submit waits for it). */
    holds() { if (local) earlier = true },
    /** Resolves once every move made so far has been answered (before a submit grades them): false when one did not get through. */
    async idle() {
      const before = refusals
      if (rests) await pump()
      while (flying || (local && !rests && server?.state === 'open')) await (flying ?? pump())
      return !rests && refusals === before
    },
  }
}
