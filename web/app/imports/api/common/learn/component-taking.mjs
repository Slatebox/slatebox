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
/** Whether the board is graded on the server (it has an answer rule): a quiz's columns, or a round 2 board's own question. */
export const isGraded = (board) => Boolean(ruleOf(board, 'answer') && (board?.quiz || answerShape(board) !== 'placements'))

// Round 2 (timeline, estimate, spectrum, ranking, tree, flow): each board answers in its own shape, the engine's
// QuizResponse, read off the board as the learner has drawn it (never off a column of chips):
//   values   a timeline's, an estimate's or a spectrum's chips by their place on the line ({ t: 'values', at })
//   ranges   an estimate in range mode: each chip's two ends ({ t: 'ranges', at: { id: [low, high] } })
//   order    a ranking: the ranked column, first to last ({ t: 'order', order })
//   parents  a tree: each card to place under the card it sits under, null while in the tray ({ t: 'parents', parent })
//   slots    a flow: the piece in each slot, as placements ({ t: 'placements', placements })
// The board as the learner drew it is kept beside their answer (the attempt's `drawn`), so the canvas draws it back
// exactly (a ranking's order, a tree's nesting, a marker's value), never re-made from columns.

/** What a board answers with: 'values' | 'ranges' | 'order' | 'parents' | 'slots', or 'placements' (a board of columns). */
export function answerShape(board) {
  if (!board || typeof board !== 'object') return 'placements'
  if (board.kind === 'axis' && board.axis) return board.axis.range ? 'ranges' : 'values'
  if (board.rank && typeof board.rank === 'object' && board.rank.lane) return 'order'
  if (board.kind === 'nest' && board.nest?.layout === 'tree' && board.quiz) return 'parents'
  if (board.quiz && (board.lanes || []).some((lane) => lane?.station && lane.id !== board.quiz.tray)) return 'slots'
  return 'placements'
}

/** Whether a board answers in its own round 2 shape (not chips in columns). */
export const isRound2 = (board) => answerShape(board) !== 'placements'

const lockedCards = (board) => new Set(rules(board).filter((r) => r.kind === 'locked' && r.on !== false).flatMap((r) => (Array.isArray(r.cards) ? r.cards : [])))
/** An axis board's answer chips: every card but a locked anchor (the engine's axisAnswerCards). */
export const axisChips = (board) => { const locked = lockedCards(board); return (board?.cards || []).map((c) => c.id).filter((id) => !locked.has(id)) }
/** A flow's slots: its stations, less the tray of pieces. */
export const flowSlots = (board) => {
  const tray = board?.quiz?.tray
  const slots = (board?.lanes || []).filter((lane) => lane?.station && lane.id !== tray).map((lane) => lane.id)
  const asked = board?.quiz?.questions?.[0]?.lanes
  return Array.isArray(asked) && asked.length ? asked.filter((id) => slots.includes(id)) : slots
}
/** A ranking's ranked cards, first to last: by their order keys, else as the board lists them (the engine's rankOrder). */
export function rankedCards(board) {
  const lane = board?.rank?.lane
  if (!lane) return []
  const here = (board.cards || []).map((card, i) => ({ card, i })).filter(({ card }) => card.laneId === lane)
  const keyed = here.every(({ card }) => typeof card.order === 'string')
  if (keyed) here.sort((a, b) => (a.card.order < b.card.order ? -1 : a.card.order > b.card.order ? 1 : a.i - b.i))
  return here.map(({ card }) => card.id)
}
/** The cards a tree asks to place (its question's), each card's place in the tree read off the board. */
const treeCards = (board) => [...new Set((board?.quiz?.questions || []).flatMap((q) => q.cards || []))]

/** How many places a ranking needs before it is an answer: its top n, else every item it asks to rank. */
export function rankNeeds(board) {
  if (!board?.rank) return 0
  if (Number.isInteger(board.rank.top) && board.rank.top > 0) return board.rank.top
  const asked = treeCards(board)
  return asked.length || (board.cards || []).filter((c) => c.laneId === board.rank.lane || c.laneId === board.quiz?.tray).length
}

/**
 * The learner's answer as the board they drew says it (QuizResponse), or null for a board of columns. `placements` are
 * the learner's placements (a flow answers with its slots' placements).
 */
export function responseOfBoard(board, placements = []) {
  const shape = answerShape(board)
  if (shape === 'values' || shape === 'ranges') {
    const chips = new Set(axisChips(board))
    const placed = (board.cards || []).filter((c) => chips.has(c.id) && Number.isFinite(c.at))
    if (shape === 'ranges') return { t: 'ranges', at: Object.fromEntries(placed.map((c) => [c.id, Array.isArray(c.range) && c.range.length === 2 ? [c.range[0], c.range[1]] : [c.at, c.at]])) }
    return { t: 'values', at: Object.fromEntries(placed.map((c) => [c.id, c.at])) }
  }
  if (shape === 'order') return { t: 'order', order: rankedCards(board) }
  if (shape === 'parents') {
    const tray = board.quiz.tray
    const parent = {}
    for (const id of treeCards(board)) {
      const card = (board.cards || []).find((c) => c.id === id)
      parent[id] = card && card.laneId !== tray ? card.parentId ?? null : null
    }
    return { t: 'parents', parent }
  }
  if (shape === 'slots') {
    const tray = board.quiz.tray
    const slots = new Set(flowSlots(board))
    const own = Array.isArray(placements) && placements.length ? placements : (board.cards || []).map((c) => ({ cardId: c.id, laneId: c.laneId, index: 0 }))
    return { t: 'placements', placements: own.filter((p) => p.laneId !== tray && slots.has(p.laneId)).map((p) => ({ cardId: p.cardId, laneId: p.laneId, index: Number.isInteger(p.index) ? p.index : 0 })) }
  }
  return null
}

/**
 * Whether a round 2 answer is whole, so it goes to the server on the drop that finished it: every chip on the line (a
 * timeline's every moment, an estimate's or a spectrum's one marker), the ranking's places filled, every tree card
 * under a card, every slot of a flow filled. Anything less stays the learner's, drawn, until it is (or until Submit).
 */
export function responseComplete(board, response) {
  if (!response) return false
  if (response.t === 'values' || response.t === 'ranges') {
    const chips = axisChips(board)
    return chips.length > 0 && chips.every((id) => response.at?.[id] !== undefined)
  }
  if (response.t === 'order') return response.order.length > 0 && response.order.length >= rankNeeds(board)
  if (response.t === 'parents') { const all = Object.values(response.parent || {}); return all.length > 0 && all.every((p) => p !== null) }
  if (response.t === 'placements' && answerShape(board) === 'slots') {
    const filled = new Set(response.placements.map((p) => p.laneId))
    const slots = flowSlots(board)
    return slots.length > 0 && slots.every((id) => filled.has(id))
  }
  return false
}

/**
 * Whether a round 2 board answers on the drop that makes its answer whole, or waits for Submit. Ungraded boards (a
 * spectrum, a ranking) answer as soon as they are whole and stay open (every later move answers again). A graded board
 * waits for Submit (Check in practice), so the learner can change any part before it is graded, and a slip never uses a
 * try.
 */
export const answersWhenWhole = (board) => isRound2(board) && !isGraded(board)

/** How much of a round 2 answer is placed, for the strip ("1 of 1 answered"): 1 once whole, else 0. */
export const responseAnswered = (board, response) => (responseComplete(board, response) ? 1 : 0)

/** The question id a round 2 board's results come back under (its answer rule's first question), or its own id. */
export function round2Qid(board) {
  const asked = ruleOf(board, 'answer')?.questions?.[0]?.qid
  return asked || board?.quiz?.questions?.[0]?.qid || 'answer'
}

/**
 * A round 2 answer drawn back onto the board (a learner coming back): each marker at its value (a range at its two
 * ends), the ranking in its order, each tree card under its parent, each piece in its slot. Ids the board does not
 * hold are skipped; the board's own ids and rules never change.
 */
export function applyResponse(board, response) {
  if (!board || !response || typeof response !== 'object') return board
  const cards = board.cards || []
  if ((response.t === 'values' || response.t === 'ranges') && board.axis) {
    const line = board.lanes?.[0]?.id
    return {
      ...board,
      cards: cards.map((c) => {
        const v = response.at?.[c.id]
        if (v === undefined) return c
        if (Array.isArray(v)) return { ...c, laneId: line, at: v[0], range: [v[0], v[1]] }
        return Number.isFinite(v) ? { ...c, laneId: line, at: v } : c
      }),
    }
  }
  if (response.t === 'order' && board.rank?.lane) {
    const lane = board.rank.lane
    const order = (response.order || []).filter((id) => cards.some((c) => c.id === id))
    // order keys as the engine makes them (order.ts: base 62, never ending in 0), first to last
    const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
    const keyOf = (i) => 'V' + DIGITS[Math.floor(i / 61)] + DIGITS[1 + (i % 61)]
    const ranked = order.map((id, i) => ({ ...cards.find((c) => c.id === id), laneId: lane, order: keyOf(i) }))
    return { ...board, cards: [...cards.filter((c) => !order.includes(c.id)), ...ranked] }
  }
  if (response.t === 'parents' && board.quiz) {
    const ids = new Set(cards.map((c) => c.id))
    const home = board.quiz.questions?.[0]?.lanes?.[0] || board.lanes?.[0]?.id
    return {
      ...board,
      cards: cards.map((c) => {
        if (!(c.id in (response.parent || {}))) return c
        const parent = response.parent[c.id]
        if (parent === null || !ids.has(parent)) return { ...c, laneId: board.quiz.tray, parentId: undefined }
        return { ...c, laneId: home, parentId: parent }
      }),
    }
  }
  if (response.t === 'placements') {
    const at = new Map((response.placements || []).map((p) => [p.cardId, p.laneId]))
    return { ...board, cards: cards.map((c) => (at.has(c.id) ? { ...c, laneId: at.get(c.id) } : c)) }
  }
  return board
}

/**
 * The truth the server released once graded, as the board draws it: an axis board takes it through setRelease (the
 * presenter's board), every other round 2 board (a ranking, a tree, a flow) holds it as Workshop.truth for this
 * learner's view alone. → the view with the truth, or the view as it was.
 */
export function withTruth(view, release) {
  const truth = release?.truth
  if (!view || !truth || typeof truth !== 'object' || Array.isArray(truth) || view.kind === 'axis') return view
  return { ...view, truth }
}

/**
 * A round 2 board as a returning learner left it (their saved answer, learn.course components[id]): their answer drawn
 * on it (markers, order, tree, slots), with the truth released to them once graded (a ranking's, a tree's or a flow's:
 * an axis board's is handed in as its release), else null.
 */
export function round2Shown(model, saved) {
  if (!isRound2(model) || !saved?.response) return null
  try { return withTruth(applyResponse(model, saved.response), saved.release) } catch { return null }
}

/**
 * A learner's saved answer, when it answers the question this board asks now, else null. A badge check's later attempt asks
 * another question on the same board (`form`, learn.checkCard): an answer and a truth name the cards of their own question,
 * and a board refuses the truth of another one.
 */
export const answerOfBoard = (board, saved) => (board && saved && (saved.form || null) === (board.form || null) ? saved : null)

/** This learner's own earlier answer to a paired spectrum (learn.respond's or learn.course's `paired`), by chip id. */
export function earlierOf(paired) {
  const at = paired?.at
  if (!at || typeof at !== 'object') return null
  const out = Object.fromEntries(Object.entries(at).filter(([, v]) => Number.isFinite(v)))
  return Object.keys(out).length ? out : null
}

/**
 * A paired spectrum's earlier values on this board's own chips: the earlier board's chip ids where they are the same,
 * else (one marker each, as a spectrum has) its one value on this board's one marker.
 */
export function earlierOnBoard(board, paired) {
  const earlier = earlierOf(paired)
  if (!earlier || !board?.axis) return null
  const chips = axisChips(board)
  const same = Object.fromEntries(Object.entries(earlier).filter(([id]) => chips.includes(id)))
  if (Object.keys(same).length) return same
  const values = Object.values(earlier)
  return chips.length === 1 && values.length === 1 ? { [chips[0]]: values[0] } : null
}

/**
 * Whether choosing answers at once: an ungraded component of one question with one chip (a poll, a scale, a rating) is
 * answered the moment the chip lands in a column. A graded one (a check, a prediction) waits for Submit, Check in
 * practice (owner, 2026-12-25: one way to answer): a press on an answer chooses it, and a slip never uses a try. A round
 * 2 board: answersWhenWhole.
 */
export function answersOnDrop(board) {
  if (isRound2(board)) return true
  if (isGraded(board)) return false
  const questions = checkQuestions(board)
  return Boolean(questions && questions.length === 1 && (questions[0].cards || []).length === 1)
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
 * submitted (ringed right or not) until they move a piece again (retriesOnMove); an ungraded one (a poll, a scale)
 * stays open, so they may move their chip and answer again.
 */
export function courseAttempt(componentId, board, saved = null) {
  const graded = isGraded(board)
  const placements = Array.isArray(saved?.placements) ? saved.placements : []
  // a round 2 answer comes back with its board drawn as the learner left it
  const response = isRound2(board) && saved?.response && typeof saved.response.t === 'string' ? saved.response : null
  const own = response ? { response, drawn: applyResponse(board, response) } : {}
  if (saved && graded) {
    return { attemptId: componentId, rev: 1, state: 'submitted', placements, ...own, perQuestion: saved.perQuestion || [], score: saved.score, max: saved.max, scoreText: scoreText(saved), correct: saved.correct ?? null,
      // a passed check group's own score: what each of its boards says (check-taking.mjs checkStripWords)
      ...(saved.correct === true && saved.group?.passed === true && { group: saved.group }) }
  }
  return { attemptId: componentId, rev: saved ? 1 : 0, state: 'open', placements, ...own, perQuestion: null }
}

/**
 * Whether a board is an estimate (an axis board in estimate mode, a point or a range): a guess whose point is the truth
 * it reveals and the class's spread beside it.
 */
export const isEstimate = (board) => Boolean(board?.kind === 'axis' && board.axis?.mode === 'estimate')

/**
 * An estimate whose truth is on the board: answered once, by design. The reveal (the true value, how far the guess
 * drifted, the class's spread) is the point of the stop, and a second guess with the truth in sight would only copy
 * it, so there is nothing to try again: the strip says "Answered: here's the truth." and offers no button. An estimate
 * whose truth is still held back (one board of a check group before the group passes) is answered again like any
 * other board (retriesOnMove): nothing on it gives the answer away, and it never locks the group's pass.
 */
export function answeredOnce(attempt, board, { release = null } = {}) {
  return Boolean(attempt?.state === 'submitted' && isEstimate(board) && isGraded(board) && release?.truth)
}

/**
 * A graded course answer that was not all right is simply answered again by a move (owner, 2026-12-05: "it should
 * shake ... saying wrong, and then auto let the user try again"; "Never a locked card that needs a 'Try again'
 * button"). No Try again press: the next move reopens the answer where the learner left it, and it is graded as
 * learn.respond grades every new answer (the server keeps the latest, with firstCorrect and changes for the reports, as
 * it did after Try again). Every board type, per type:
 *   a board of columns (poll, prediction, check, era check)  the chips stay where they are; moved, graded again
 *   a timeline (one moment, or several)                      the truth's spots and drift lines come off on the next
 *                                                            move (useComponentTaking onMove); graded again on the
 *                                                            drop that makes it whole, or at Submit
 *   a ranking, a tree, a flow (graded)                       the truth drawn for the last answer comes off on the
 *                                                            next move; graded again at Submit
 *   an estimate (a point or a range)                         answered once when its truth is shown (answeredOnce);
 *                                                            while a check group holds its truth back, as above
 * A right answer stays as it is. `release` is what the server released for the answer (its truth, if any).
 */
export function retriesOnMove(attempt, board, { release = null } = {}) {
  if (attempt?.state !== 'submitted' || !board) return false
  if (isRound2(board) ? !isGraded(board) || answeredOnce(attempt, board, { release }) : !checkQuestions(board)) return false
  const { score, max } = attempt
  if (Number.isFinite(score) && Number.isFinite(max) && max > 0) return score < max
  return attempt.correct === false
}

/** The wrong try from which a practice question's reason is said: with its last hint (assessment.mjs practiceHint). */
export const REASON_AFTER = 3

/**
 * Why the question on screen is answered as it is: the author's words, only as the server gave them out with the answer
 * (release.explain; a badge check's, `badge`, only once it is passed), else ''. A question that can still be answered again after a
 * wrong try keeps its reason back until the last hint, for it names the answer the hints lead to.
 */
export function reasonOf({ attempt, board, release = null, qid, tries = 0, badge = false }) {
  const said = attempt?.state === 'submitted' && typeof release?.explain?.[qid] === 'string' ? release.explain[qid].trim() : ''
  if (!said || badge || tries >= REASON_AFTER || !retriesOnMove(attempt, board, { release })) return said
  return attempt.perQuestion?.find((question) => question.qid === qid)?.correct === true ? said : ''
}

/**
 * A badge check's question sent but not graded yet (its group has others to answer): a move changes the answer, no
 * button first. Never once the attempt is graded whole: the next one starts from nothing (Start attempt 2).
 */
export const changesOnMove = (attempt, assessment) => Boolean(assessment && !assessment.locked && attempt?.state === 'submitted' && attempt.correct == null && !attempt.group?.complete)

/** A round 2 board as drawn, without the truth a grade released onto it (a ranking's, a tree's, a flow's). */
export function withoutTruth(drawn) {
  if (!drawn || typeof drawn !== 'object' || !('truth' in drawn)) return drawn
  const { truth: _t, ...rest } = drawn
  return rest
}

/**
 * The answer reopened for another try: the chips stay where the learner left them (a round 2 board: its markers, its
 * order, its tree, its slots, as drawn), nothing graded on them yet, and no truth drawn with them.
 */
export function reopenedAttempt(attempt) {
  if (!attempt) return attempt
  const { perQuestion: _p, score: _s, max: _m, scoreText: _t, correct: _c, closerThanMost: _x, group: _g, ...kept } = attempt
  const drawn = withoutTruth(kept.drawn)
  return { ...kept, ...(drawn && { drawn }), state: 'open', placements: Array.isArray(attempt.placements) ? attempt.placements : [], perQuestion: null }
}

// What a round 2 board's learner moves again, by its answer shape, and on a board answered on the drop that makes it
// whole, the words for doing it again.
const ROUND2_AGAIN = Object.freeze({
  values: ['Move the moments', 'Move the marker'],
  ranges: ['Move your range', 'Drag your range again.'],
  order: ['Change your order', 'Change your order again.'],
  parents: ['Move the cards', 'Move the cards again.'],
  // a flow's slot holds one piece: a piece changes place by way of the tray (wrongWords names it as the board does)
  slots: ['Move a piece back to the tray to swap it', 'Move the pieces again.'],
})

/**
 * What the strip says the moment an answer comes back not quite right (said aloud, shaken once): short, in the
 * course's own voice, and what to do next. A question answered by choosing: another answer. A board of pieces: move
 * them, then the same button again. A round 2 board: its own pieces (the moments, the range, the
 * order, the cards; a flow's piece by way of its tray, since a slot holds one), then Check or Submit again, or (answered
 * on the drop that makes it whole) just again.
 */
export function wrongWords(board, { practice = false, several = false } = {}) {
  const button = practice ? 'Check' : 'Submit'
  if (isRound2(board)) {
    const shape = answerShape(board)
    const [move, again] = ROUND2_AGAIN[shape] || ROUND2_AGAIN.slots
    if (answersWhenWhole(board)) return `Not quite. ${again}`
    const tray = shape === 'slots' ? (board.lanes || []).find((lane) => lane.id === board.quiz?.tray)?.label : null
    const moves = shape === 'values' && axisChips(board).length === 1 ? again : move
    return `Not quite. ${tray ? moves.replace('the tray', tray) : moves}, then ${button} again.`
  }
  const questions = checkQuestions(board) || []
  if (several) return `Not quite. Change your answers, then ${button} again.`
  if (questions.length === 1 && (questions[0].cards || []).length === 1) return 'Not quite. Choose another answer.'
  return `Not quite. Move your chips, then ${button} again.`
}

/** What the strip says on an estimate answered once, with its truth on the board (answeredOnce). */
export const ONCE_WORDS = Object.freeze({
  line: 'Answered: here’s the truth.',
  moved: 'Answered: here’s the truth. An estimate is answered once.',
})

/** The attempt once learn.respond answered: graded and ringed, or (ungraded) still open on the learner's chip. */
export function attemptAfterRespond(componentId, board, placements, result, own = {}) {
  // a round 2 answer keeps what was sent and the board as drawn; an estimate hears whether it beat most of the class
  const kept = { ...(own.response && { response: own.response }), ...(own.drawn && { drawn: own.drawn }) }
  if (isGraded(board)) {
    return {
      attemptId: componentId, rev: 1, state: 'submitted', placements, ...kept, perQuestion: result?.perQuestion || [], score: result?.score, max: result?.max, scoreText: scoreText(result), correct: result?.correct ?? null,
      ...(result?.delight?.closerThanMost !== undefined && { closerThanMost: result.delight.closerThanMost === true }),
      ...(result?.group && { group: result.group }),
    }
  }
  return { attemptId: componentId, rev: 1, state: 'open', placements, ...kept, perQuestion: null }
}

/**
 * The course transport the answer sync drives (check-taking.mjs createAnswerSync): a move on a component answered on
 * drop goes to learn.respond at once (the server grades it); a move on an era check stays the learner's until Submit.
 * `respond(input)` is learn.respond, given { componentId, stepId, answer }; `onAnswered(result, sent)` hears every answer
 * and what was sent. A round 2 board sends its own answer (responseOfBoard) once it is whole (responseComplete).
 */
export function courseTransport({ componentId, stopId, board, respond, onAnswered = () => {} }) {
  // `board` may be a getter: the hook keeps one transport per component and reads the board as it is at each answer
  // (a board that arrives after the component is first shown still answers on drop)
  const boardNow = () => (typeof board === 'function' ? board() : board)
  // a round 2 board sends its own answer (QuizResponse); a board of columns its placements, as always. What was sent goes
  // with the result: the player keeps it with the score, so a stop shown again draws this answer
  const requestOf = (now, placements, own = {}) => {
    const response = isRound2(now) ? own.response || responseOfBoard(own.drawn || now, placements) : null
    const sent = response || { placements }
    return { response, sent, input: { componentId, ...(stopId && { stepId: stopId }), answer: sent } }
  }
  const answer = async (placements, own = {}) => {
    const now = boardNow()
    const { response, sent, input } = requestOf(now, placements, own)
    const result = await respond(input)
    onAnswered(result, sent)
    return attemptAfterRespond(componentId, now, placements, result, { response, drawn: own.drawn })
  }
  // whether a move answers now (send) or stays the learner's, drawn and not sent
  const answersNow = (now, placements, response) =>
    isRound2(now) ? answersWhenWhole(now) && responseComplete(now, response) : answersOnDrop(now) && everyQuestionAnswered(now, placements)
  return {
    async send({ placements, response = null, drawn = null }) {
      const now = boardNow()
      const own = { ...(response && { response }), ...(drawn && { drawn }) }
      if (answersNow(now, placements, response)) return answer(placements, own)
      // nothing to grade yet (a chip back in the tray, a timeline half placed, a graded board of several parts or an era
      // check before Submit): theirs, drawn, not sent
      return { attemptId: componentId, rev: 1, state: 'open', placements, ...own, perQuestion: null }
    },
    submit: (placements, own = {}) => answer(placements, own),
    /**
     * The learn.respond input `send` would make for a move that waits behind the answer in flight (createAnswerSync
     * waiting()), or null when that move answers nothing yet. The page sends it as it is hidden (leave-save.mjs).
     */
    waitingRequest(move) {
      if (!move) return null
      const now = boardNow()
      const response = move.response ?? null
      if (!now || !answersNow(now, move.placements, response)) return null
      return requestOf(now, move.placements, { ...(response && { response }), ...(move.drawn && { drawn: move.drawn }) }).input
    },
  }
}

/**
 * The board as this learner sees it: their chips (check-taking.mjs checkStageView draws one question with its rings),
 * and on a tallied board the class's counts as the engine's Workshop.tally (aggregates only, never who).
 */
export function withTally(view, tally) {
  // a round 2 aggregate (an axis board's spread, a ranking's class order) is the engine's Workshop.tally as it came
  if (view && tally?.as && tally.tally && typeof tally.tally === 'object' && tally.tally.as === tally.as) return { ...view, tally: { ...tally.tally } }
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
  // a badge check in its cool-off (assessment.mjs): the server's words say when the next attempt opens
  if (code === 'cool_off') return error.reason || 'You have used your attempts at this badge check. Come back later for the next one.'
  return error?.reason || 'That did not go through. Try again.'
}
