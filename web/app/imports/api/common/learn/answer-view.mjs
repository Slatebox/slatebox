// How a course draws a question a learner answers by choosing (Slatebox Learn). Pure: the course players and the tests
// read it.
//
// A choice (true or false, one answer, several picks, a poll, a prediction, a scale, a rating) is stored as a board whose
// chips wait in a column of their own, "Your answer". Drawn so, that column read as one more answer (owner, 2026-12-25),
// so a course draws a VIEW of the board instead: each answer holds an open mark (a circle for one answer, a square where
// several fit), and the learner's own chip is a check mark on the answer they chose. A press on an answer moves the check
// there; dragging it still works. The column the chips wait in stays on the board (its rules need it) and is not shown.
//
// Only what is drawn changes. The board's ids and words are as they were stored, an open mark is never part of an answer
// (check-taking.mjs placementsAfterMove leaves it out), and grading reads ids alone, so an answer placed before this
// view existed comes back as a check mark. A board this view does not know is drawn whole, as it always was.
import { workshopLanePlaces, workshopLayout } from 'slateboxjs/workshops/model'
import { checkQuestions, checkStageView, questionType } from './check-taking.mjs'
import { drawnAfterKeyboard } from './check-keyboard.mjs'
import { isGraded, isRound2 } from './component-taking.mjs'
import { plainColors } from '../svg-values.mjs'

const OPEN = 'open-'
/** The mark in an answer not chosen, and in the one that is. */
export const ANSWER_MARKS = Object.freeze({ one: '○', many: '☐', chosen: '✓', right: '✓ Right', wrong: '✗ Not quite' })
const PLAIN_ID = /^[A-Za-z0-9][A-Za-z0-9_-]*$/

// the instruction a one-question board was stored with ("Drag your vote into a column"), never a question of its author's
const INSTRUCTION = /^Drag (your|a|the|each) (answer|vote|guess|chip|pick)\b/i

/** Whether a question is answered by choosing: 'one' answer, 'many' (every one that fits), or null (pieces to place). */
export function answerKind(board, qid = null) {
  const questions = checkQuestions(board)
  if (!questions || isRound2(board) || board.kind) return null
  const stage = questions.find((question) => question.qid === qid) ?? questions[0]
  const type = questionType(board, stage.qid)
  if (type === 'multi') return 'many'
  if ((type === null && !isGraded(board)) || type === 'single' || type === 'truefalse') return stage.cards.length === 1 ? 'one' : null
  return null
}

// What a board's own instruction asks once its answers are chosen, by the chip it was stored with.
const ASKS = Object.freeze({ vote: 'Choose your vote', guess: 'Choose your guess' })
const asks = (staged, stage, kind) => {
  if (kind === 'many') return 'Choose every answer that fits'
  if (ASKS[stage.cards[0]]) return ASKS[stage.cards[0]]
  if (stage.cards[0] === 'me') return /how sure/i.test(staged.title) ? 'Choose how sure you are' : 'Choose your rating'
  return 'Choose your answer'
}

/**
 * One question of a board (checkStageView's), drawn as answers to choose. `perQuestion`: its grade, where its marks show;
 * `hold`: what the answer gives away is not released yet, so the board keeps its reveal closed though a check is placed
 * (a prediction is answered at Check, not by the press); `missed`: a practice question's one answer was not right, as the
 * strip says in words. → the view, or the same board when it is no choice.
 */
export function asAnswers(staged, { perQuestion = null, hold = false, missed = false } = {}) {
  const stage = checkQuestions(staged)?.[0]
  const kind = stage ? answerKind(staged, stage.qid) : null
  const tray = staged?.quiz?.tray
  const own = new Set(stage?.cards ?? [])
  const known = new Set((staged?.cards ?? []).map((card) => card.id))
  const answers = (staged?.lanes ?? []).filter((lane) => lane.id !== tray)
  if (!kind || !answers.length || answers.some((lane) => !PLAIN_ID.test(lane.id) || known.has(OPEN + lane.id)) || staged.cards.some((card) => !own.has(card.id) || !PLAIN_ID.test(card.id))) return staged
  const marks = perQuestion?.find?.((question) => question.qid === stage.qid)?.marks ?? null
  // an answer shows one mark: a second pick let go on it waits out of sight
  const taken = new Set()
  const cards = staged.cards.map((card) => {
    const placed = card.laneId !== tray && !taken.has(card.laneId)
    if (placed) taken.add(card.laneId)
    const graded = !placed ? undefined : marks?.[card.id] ?? (missed && kind === 'one' ? false : undefined)
    const label = graded === undefined ? ANSWER_MARKS.chosen : graded ? ANSWER_MARKS.right : ANSWER_MARKS.wrong
    return { ...card, label, laneId: placed ? card.laneId : tray, look: { ...(graded !== undefined && card.look), fontSize: graded === undefined ? 44 : 24 } }
  })
  const open = answers.filter((lane) => !taken.has(lane.id)).map((lane) => ({ id: OPEN + lane.id, label: ANSWER_MARKS[kind], laneId: lane.id, look: { fontSize: 40, borderWidth: 0 } }))
  const shut = (rule) => (hold && rule.kind === 'reveal' && rule.after !== 'host' ? { ...rule, after: 'host' } : rule)
  // a tally counts the cards a column holds until the class's counts come in: the open marks are not votes
  const counts = staged.behaviour?.rules?.some((rule) => rule.kind === 'tally') ? Object.fromEntries(answers.map((lane) => [lane.id, taken.has(lane.id) ? 1 : 0])) : null
  return {
    ...staged,
    // (a check of several questions has the question itself for its title: that stays)
    title: INSTRUCTION.test(staged.title) ? asks(staged, stage, kind) : staged.title,
    lanes: [...answers, ...staged.lanes.filter((lane) => lane.id === tray)],
    cards: [...cards, ...open],
    ...(counts && { tally: { counts } }),
    ...(staged.behaviour && { behaviour: { ...staged.behaviour, rules: staged.behaviour.rules.map(shut) } }),
  }
}

/** Whether a board is drawn as answers to choose (asAnswers). */
export const drawnAsAnswers = (view) => Boolean(view?.quiz && view.lanes?.at(-1)?.id === view.quiz.tray
  && view.cards?.some((card) => String(card.id).startsWith(OPEN) || Object.values(ANSWER_MARKS).includes(card.label)))

/** The learner's own view of a stored board where they are not answering it now: checkStageView, drawn as asAnswers. */
export function answerStage(board, { placements = [], perQuestion = null, qid, submitted = false, hold = false } = {}) {
  const staged = checkStageView(board, { placements, perQuestion, qid, submitted })
  return staged?.quiz ? asAnswers(staged, { perQuestion, hold: hold && isGraded(board) }) : staged
}

/**
 * A press on an answer: the board as a drag there would leave it, for useComponentTaking's onMove. One answer: the check
 * moves there, and a press on the answer already chosen changes nothing. Several: a second press takes the pick back.
 * → { drawn, cardId, laneId, taken } or null when nothing changes.
 */
export function pressedAnswer(board, { placements = [], qid, laneId } = {}) {
  const stage = checkQuestions(board)?.find((question) => question.qid === qid)
  const kind = stage ? answerKind(board, qid) : null
  if (!kind || !stage.lanes.includes(laneId)) return null
  const { tray } = board.quiz
  const at = new Map((placements ?? []).filter((item) => stage.cards.includes(item.cardId) && item.laneId !== tray).map((item) => [item.cardId, item.laneId]))
  const here = stage.cards.filter((id) => at.get(id) === laneId)
  if (here.length && kind === 'one') return null
  const moves = here.length ? here.map((id) => [id, tray]) : [[kind === 'one' ? stage.cards[0] : stage.cards.find((id) => !at.has(id)), laneId]]
  if (!moves[0][0]) return null
  let drawn = null
  for (const [cardId, to] of moves) {
    drawn = drawnAfterKeyboard(board, { placements: drawn ? drawn.cards.map((card) => ({ cardId: card.id, laneId: card.laneId, index: 0 })) : placements, qid, cardId, laneId: to })
    if (!drawn) return null
  }
  return { drawn, cardId: moves[0][0], laneId: moves[0][1], taken: here.length > 0 }
}

// ---- where it is drawn ---------------------------------------------------------------------------------------------------

const LONG_WORD = 11
/** The columns a board was stored with (`kept`, once a player has drawn it with a view's). */
const storedLayout = (spec) => (spec && 'kept' in spec ? spec.kept : spec?.layout) ?? null
/**
 * The columns of a view: the answers across the room the stored board had, the waiting column on a row of its own under
 * them. A phone (`layout` wraps already) puts two or three to a row, two where a word would not fit a third of it.
 */
export function answerLayout(spec, view) {
  const before = storedLayout(spec)
  if (!drawnAsAnswers(view)) return before
  const lanes = spec.model.lanes.length
  const n = view.lanes.length - 1
  const row = Math.min(before?.lanesPerRow ?? lanes, lanes)
  const width = row * (before?.laneWidth ?? workshopLayout.pitch)
  let across = n
  if (row < lanes || width / n < 160) {
    const long = view.lanes.some((lane) => String(lane.label).split(/\s+/).some((word) => word.length > LONG_WORD))
    across = n <= 2 ? n : n === 4 || long ? 2 : 3
  }
  return { ...before, lanesPerRow: across, laneWidth: Math.max(160, Math.min(800, Math.floor(width / across))) }
}

/** How tall a board of columns draws, without the column its chips wait in where that is not shown; null for a kit's board. */
export function drawnHeight(view, layout = null) {
  if (!view?.lanes?.length || view.kind || (view.lanes.length === 1)) return null
  try {
    const { places, height } = workshopLanePlaces(view, { layout: { ...(layout || {}), lesson: true } })
    if (!drawnAsAnswers(view)) return Math.ceil(height)
    return Math.ceil(Math.max(...places.filter((place) => place.laneId !== view.quiz.tray).map((place) => place.y + place.height)))
  } catch { return null }
}

/** What a station keeps under its board (course-compile.mjs stationCell, course-phone.mjs phoneStation): to its explanation's note, or to its plate's foot. */
const UNDER = Object.freeze({ wide: [20, 44], walked: [30, 60], phone: [18, 16] })
/**
 * Where a station's board may draw: its plate, and the room from the board's place down to what stands under it. The
 * server names no plate (presentationStepSlateRead.mjs), so it is found by the board's own name.
 */
function stationRoom(spec, nodeOf, phone) {
  const plate = String(spec.plate ?? String(spec.id).replace(/__board$/, '__plate'))
  const at = nodeOf.get(plate)
  if (plate === spec.id || !at || !Number.isFinite(spec.origin?.y)) return null
  const reveal = spec.reveal?.note ? nodeOf.get(String(spec.reveal.note)) : null
  const [note, foot] = UNDER[phone ? 'phone' : spec.callout ? 'walked' : 'wide']
  // the last card's rating: the learner's next course stands under it, and goes with its foot (course-compile.mjs finaleCell)
  const slot = String(spec.id).replace(/-rating__board$/, '__next')
  return { plate, ...(nodeOf.has(slot) && { under: slot }), room: (reveal ? reveal.yPos - note : at.yPos + at.height - foot) - spec.origin.y }
}

/** What a graded flow's words under its slots take: four lines, as the engine sets them (its LESSON_CAPTION_LINES). */
const captionRoom = (spec) => 10 + Math.ceil((spec.style?.captionFontSize ?? 20) * 1.3 * 4 + 12)

/**
 * How much of the room a station kept for its board (`room`, stationRoom) the board does not use as it is drawn now: its
 * waiting column empty, or not shown. The plate and the stop are drawn that much shorter. Below 0 on a phone, whose two rows
 * of answers with a mark in each want a little more than the station has. 0 when it cannot be told.
 */
export function unusedRoom(spec, view, layout = answerLayout(spec, view)) {
  // (once graded, a ranking's right order is drawn in that room)
  if (!Number.isFinite(spec?.room) || !view?.quiz || (view.truth && view.truth.t !== 'slots') || (view.tally && !drawnAsAnswers(view))) return 0
  const now = drawnHeight(view, layout)
  if (now === null) return 0
  const left = Math.round(spec.room - now - (view.truth ? captionRoom(spec) : 0))
  return drawnAsAnswers(view) ? left : Math.max(0, left)
}

/**
 * The course's slate with every station as tall as its board draws (unusedRoom, as each spec's `shown` is first drawn):
 * its plate, the note its answer releases, what stands under it (`under`), and the stops that frame it (`steps` are the player's own copies, changed in
 * place). `phone`: laid out for one. → the slate's JSON; each spec keeps its `plate`, its `room`, and what it gave up as
 * `fit`, for the presenter to go on from (its api.fit).
 */
export function fitStations(json, specs, steps, { phone = false } = {}) {
  const moved = new Map()
  const nodeOf = new Map((json?.nodes || []).map((node) => [String(node?.options?.id), node.options]))
  for (const spec of specs) {
    Object.assign(spec, stationRoom(spec, nodeOf, phone))
    const less = spec.shown ? unusedRoom(spec, spec.shown, spec.layout) : 0
    const plate = less ? nodeOf.get(spec.plate) : null
    if (!plate || !(plate.height > less)) continue
    const foot = plate.yPos + plate.height
    moved.set(spec.plate, { height: plate.height - less })
    const reveal = spec.reveal?.note ? nodeOf.get(String(spec.reveal.note)) : null
    if (reveal) moved.set(String(spec.reveal.note), { yPos: reveal.yPos - less })
    spec.fit = less
    const under = spec.under ? nodeOf.get(spec.under) : null
    if (under) moved.set(spec.under, { yPos: under.yPos - less })
    const ends = under ? under.yPos + under.height : foot
    for (const step of steps) if (step.gate?.component === spec.id || step.boards?.includes(spec.id)) Object.assign(step, shorterStop(step, ends, less))
  }
  if (!moved.size) return json
  return { ...json, nodes: json.nodes.map((node) => { const by = moved.get(String(node?.options?.id)); return by ? { ...node, options: { ...node.options, ...by } } : node }) }
}

/** A stop's boxes that end where its station did (`foot`), `less` shorter. */
export function shorterStop(step, foot, less) {
  const short = (box) => (box && Math.abs(box.y + box.height - foot) <= 2 ? { ...box, height: box.height - less } : box)
  return { ...step, box: short(step.box), ...(step.narrow && { narrow: short(step.narrow) }), ...(Array.isArray(step.beats) && { beats: step.beats.map((one) => (one?.rest && one.box ? { ...one, box: short(one.box) } : one)) }) }
}

// ---- what it says and wears ------------------------------------------------------------------------------------------------

/** What a screen reader hears for each note of a view (by the note's name): the engine would count the open marks as cards. */
export function answerNames(view, stored) {
  const { tray } = view.quiz
  const said = new Map((stored?.cards ?? []).map((card) => [card.id, card.label]))
  const names = new Map()
  const chosen = new Map(view.cards.filter((card) => card.laneId !== tray && !card.id.startsWith(OPEN)).map((card) => [card.laneId, card]))
  for (const lane of view.lanes) {
    if (lane.id === tray) continue
    const card = chosen.get(lane.id)
    names.set('lane-' + lane.id, card ? `${lane.label}, your answer` : lane.label)
    if (!card) { names.set('card-' + OPEN + lane.id, null); continue }
    const how = card.label === ANSWER_MARKS.right ? ': right' : card.label === ANSWER_MARKS.wrong ? ': not quite' : ''
    names.set('card-' + card.id, `${said.get(card.id) || 'My answer'}, in ${lane.label}${how}`)
  }
  return names
}

/**
 * The style of a view on the page, in the board's own palette: the waiting column out of sight, the open marks drawn as
 * words with no note around them, an accent edge on the chosen answer, a green or red one on a graded check. `''` for a
 * board that is no view.
 */
export function answerStyle(view, scope, within = '[data-course-stage]') {
  if (!drawnAsAnswers(view) || !/^[\w-]+$/.test(String(scope))) return ''
  const { tray } = view.quiz
  const colors = plainColors(view.appearance?.palette) || {}
  const ink = colors.ink || '#1d2733', paper = colors.paper || '#fffdf8', accent = colors.accent || '#0f6b62'
  // a name that is more than letters, digits and dashes would end the selector: it gets no rule
  const at = (name, part = '') => (/^[\w-]+$/.test(name) ? `${within} [data-node-id="${scope}:${name}"]${part}` : '')
  const rule = (list, how) => { const known = list.filter(Boolean); return known.length ? `${known.join(',')}{${how}}` : '' }
  const counted = Boolean(view.behaviour?.rules?.some((one) => one.kind === 'tally'))
  const answers = view.lanes.filter((lane) => lane.id !== tray).map((lane) => lane.id)
  const cards = view.cards.filter((card) => !card.id.startsWith(OPEN))
  const open = view.cards.filter((card) => card.id.startsWith(OPEN)).map((card) => 'card-' + card.id)
  const marked = (label) => cards.filter((card) => card.laneId !== tray && card.label === label).map((card) => at('card-' + card.id, ' path'))
  return [
    rule([...['column', 'lane', 'caption'].map((part) => at(`${part}-${tray}`)), ...(counted ? [] : answers.map((id) => at('caption-' + id))), ...cards.filter((card) => card.laneId === tray).map((card) => at('card-' + card.id))], 'visibility:hidden;pointer-events:none'),
    rule(open.map((name) => at(name, ' path')), 'fill:transparent;stroke:transparent;filter:none'),
    // (a mark's sign is drawn small in its letters' room: it is drawn larger, about its own middle)
    rule(open.map((name) => at(name, ' text')), 'transform:scale(1.7);transform-box:fill-box;transform-origin:center'),
    rule(open.flatMap((name) => [at(name, ' text'), at(name, ' tspan')]), `fill:color-mix(in srgb,${ink} 78%,${paper})`),
    rule(cards.filter((card) => card.laneId !== tray).map((card) => at('column-' + card.laneId, ' path')), `stroke:${accent};stroke-width:3px`),
    rule(marked(ANSWER_MARKS.right), 'stroke:#2e7d32;stroke-width:4px'),
    rule(marked(ANSWER_MARKS.wrong), 'stroke:#c62828;stroke-width:4px'),
    rule(answers.flatMap((id) => ['column-' + id, 'lane-' + id]).map((name) => at(name)), 'cursor:pointer'),
  ].filter(Boolean).join('\n')
}
