// A quiz as a presentation shows it: one question at a time, each on a board of its own with the question written above it.
// On the slate a quiz is one board that holds the columns and answer chips of all its questions, and what is asked is said
// by the strip that takes the quiz (check-taking.mjs), so a step over that board asked nothing and piled up every chip.
// Pure: the presenter, whoever follows it and the server's plan read the same boards from here. No board says which answer
// is right: every chip waits in the tray, wherever the quiz's author left it.
import { quizAnswerRule, quizStageBoard, rulebookLoaded, workshopNodeIds, workshopToSlate } from 'slateboxjs/workshops/model'
import { cardsPredateLook, workshopNoteStyle, workshopStyle } from '../workshop-look.mjs'
import { slateBoards } from '../slate-boards.mjs'
import { checkQuestions, unansweredBoard } from './check-taking.mjs'
import { questionNoteId } from './question-note.mjs'

const MAIN = 'main', GAP = 120
/** A quiz's questions as boards of their own: [{ scope, qid, prompt, label, board, nodeIds }], or [] for any other board. */
export function askedBoards(workshop, id = MAIN) {
  const questions = checkQuestions(workshop)
  if (!questions || !workshop.quiz.tray || !quizAnswerRule(workshop)) return []
  try {
    const board = unansweredBoard(workshop), number = id === MAIN ? 1 : Number(String(id).slice(1))
    return questions.map(({ qid, prompt }, i) => {
      const own = quizStageBoard(board, qid), scope = `b${number * 1000 + i + 1}`, names = workshopNodeIds.of(scope)
      return {
        scope, qid, prompt, board: own, label: questions.length > 1 ? `Question ${i + 1} of ${questions.length}` : 'Question',
        nodeIds: [questionNoteId(scope, qid), ...own.lanes.map((lane) => names.lane(lane.id)), ...own.cards.map((card) => names.card(card.id))],
      }
    })
  } catch { return [] } // a board of another kind, or one this build cannot read, is presented as it is
}

/** The names of the notes a board draws on its slate. */
export function boardNotes(workshop, id = MAIN) {
  const names = workshopNodeIds.of(id)
  return [...workshop.lanes.flatMap(({ id: lane }) => [names.lane(lane), names.column(lane), names.caption(lane), names.image(lane)]), ...workshop.cards.map((card) => names.card(card.id))]
}

const SIZE = 30
const questionNote = ({ scope, qid, prompt }, { x, y, width }) => {
  const lines = Math.max(1, Math.ceil((prompt.length * SIZE * 0.55) / (width - 48)) + (prompt.length > 40 ? 1 : 0))
  return { options: {
    id: questionNoteId(scope, qid), text: prompt, name: prompt, xPos: x, yPos: y, width, height: Math.round(lines * SIZE * 1.3 + 32), shapeHint: 'rectangle',
    backgroundColor: '#ffffff', foregroundColor: workshopNoteStyle.textColor, borderColor: workshopNoteStyle.borderColor, borderWidth: 1,
    fontFamily: workshopNoteStyle.fontFamily, fontSize: SIZE,
  }, relationships: { associations: [] } }
}
const boxOf = (nodes) => {
  const o = nodes.map((node) => node.options).filter(({ width, height, xPos, yPos }) => width > 0 && height > 0 && Number.isFinite(xPos) && Number.isFinite(yPos))
  if (!o.length) return null
  const x = Math.min(...o.map((n) => n.xPos)), y = Math.min(...o.map((n) => n.yPos))
  return { x, y, width: Math.max(...o.map((n) => n.xPos + n.width)) - x, height: Math.max(...o.map((n) => n.yPos + n.height)) - y }
}
const moved = (nodes, dx, dy) => nodes.map((node) => ({ ...node, options: { ...node.options, xPos: node.options.xPos + dx, yPos: node.options.yPos + dy } }))
/** One question and its board, its top left at 0, 0. */
function stand(asked, style) {
  // (drawn without its rules: nothing is graded here, and a page that has not fetched the rulebook could not draw it; the
  // studio look comes with the rulebook too, so it is worn where that is loaded: questionStage.js loads it first)
  const { behaviour: _rules, look, ...plain } = asked.board, board = look && rulebookLoaded() ? { ...plain, look } : plain
  const drawn = workshopToSlate(board, { native: true, origin: { x: 0, y: 0 }, style, scope: asked.scope }).nodes
  const box = boxOf(drawn), note = questionNote(asked, { x: 0, y: 0, width: box.width })
  const nodes = [note, ...moved(drawn, -box.x, note.options.height + 24 - box.y)]
  return { nodes, ...boxOf(nodes) }
}

/** The questions side by side in rows, about as wide as a screen is, from `at`. */
function rows(stands, at) {
  const width = Math.max(...stands.map((one) => one.width)) + GAP, height = Math.max(...stands.map((one) => one.height)) + GAP
  const wide = (columns) => (columns * width) / (Math.ceil(stands.length / columns) * height)
  const columns = stands.map((_, i) => i + 1).sort((a, b) => Math.abs(Math.log(wide(a) / 1.78)) - Math.abs(Math.log(wide(b) / 1.78)))[0]
  return stands.flatMap(({ nodes }, i) => moved(nodes, at.x + (i % columns) * width, at.y + Math.floor(i / columns) * height))
}
const meet = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

/**
 * A slate's notes with every quiz among its boards as one board per question, where the quiz stood; under everything else
 * where they would lie over another note there. `nodes`: every note, the boards' own included; `boards`: [{ id, workshop,
 * origin }], origin found from the quiz's own notes when it is not known. → the notes, or null when no board is a quiz.
 */
export function withQuestions(nodes, boards, { style } = {}) {
  let all = nodes, any = false
  for (const { id = MAIN, workshop, origin } of boards) {
    const asked = askedBoards(workshop, id)
    if (!asked.length) continue
    const own = new Set(boardNotes(workshop, id)), at = origin ?? boxOf(all.filter((node) => own.has(node.options?.id))) ?? { x: 40, y: 40 }
    all = all.filter((node) => !own.has(node.options?.id))
    let stands
    try { stands = asked.map((one) => stand(one, style)) } catch { return null }
    const placed = rows(stands, at), box = boxOf(placed), others = all.map((node) => boxOf([node])).filter(Boolean)
    const under = others.some((other) => meet(box, other)) ? Math.max(...others.map((other) => other.y + other.height)) + GAP - box.y : 0
    all = [...all, ...moved(placed, 0, under)]
    any = true
  }
  return any ? all : null
}

/** The style a slate's boards are drawn in, from its own notes (slate-preview.mjs). */
export const boardsStyle = (own, slate) => workshopStyle(own, { plainCards: cardsPredateLook(slate) })

/** A stored slate as it is presented, for a plan made without a browser: its quizzes one question at a time. `drawn`: its notes with its boards' (slatePreview). */
export function askedSlate(slate, drawn) {
  const boards = slateBoards(slate).map(({ id, model, origin }) => ({ id, workshop: model.workshop, origin }))
  if (!boards.some(({ id, workshop }) => askedBoards(workshop, id).length)) return null
  return withQuestions(drawn, boards, { style: boardsStyle(slate.nodes ?? [], slate) })
}
