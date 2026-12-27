import { workshopPresentationScenes } from 'slateboxjs/workshops/model'
import { askedBoards, boardNotes } from '../../../api/common/learn/asked-boards.mjs'

const MAIN = 'main'
const isWorkshop = (record) => record?.model?.kind === 'workshop' && record.model.workshop

/**
 * A slate's boards as the presenter takes them, from its live board records (the first board's,
 * then the further ones', each `{ boardId, model }`): one workshop when the slate holds one board
 * (as it always was), else `[{ id, workshop, origin }]` in the order the boards were added. → null for none. `places`: where
 * each board stands (the live slate state's boards, `[{ id, origin }]`); a board without one has no origin.
 */
export function presentedBoards(main, further = [], places = []) {
  const at = new Map((places || []).map(({ id, origin }) => [id, origin])), placed = (id, workshop) => ({ id, workshop, ...(at.get(id) && { origin: at.get(id) }) })
  const rest = (further || []).filter((record) => typeof record?.boardId === 'string' && record.boardId !== MAIN && isWorkshop(record))
    .sort((a, b) => Number(a.boardId.slice(1)) - Number(b.boardId.slice(1)))
  if (!rest.length) return isWorkshop(main) ? main.model.workshop : null
  return [...(isWorkshop(main) ? [placed(MAIN, main.model.workshop)] : []), ...rest.map((record) => placed(record.boardId, record.model.workshop))]
}

/** A board list from either shape: one workshop, or `[{ id, workshop }]`. */
export const boardsOf = (workshop) => (Array.isArray(workshop) ? workshop.filter((board) => board?.workshop) : workshop ? [{ id: MAIN, workshop }] : [])

/** What changes a board's scenes (its order, lanes and cards), for every board. */
export function workshopScenesKey(workshop) {
  const boards = boardsOf(workshop)
  return boards.length ? JSON.stringify(boards.map(({ id, workshop: w }) => [id, w.presentationOrder ?? null, (w.lanes || []).map((lane) => lane.id), (w.cards || []).map((card) => [card.id, card.laneId])])) : ''
}

/**
 * A slate's workshop as the viewpoints that open its presentation: each lane, in the authored
 * presentation order, framed with its picture and its cards. The narrative is the lane's name,
 * and its outcome when the outcome says more than the name. `label` is the lane's name: a lane's
 * viewpoint in any plan starts with it, so viewers know where they are. On a slate of many boards
 * (`[{ id, workshop }]`) every board's lanes play, board by board, each named in its own scope.
 * A quiz plays question by question instead, each on its own board (asked-boards.mjs): `was` are the notes of the quiz on the
 * slate, which these steps stand for.
 */
export function workshopScenes(workshop) {
  return boardsOf(workshop).flatMap(({ id, workshop: board }) => {
    const asked = askedBoards(board, id)
    if (asked.length) {
      const was = boardNotes(board, id)
      return asked.map(({ nodeIds, label }) => ({ nodeIds, label, narrative: label, was }))
    }
    let scenes
    try { scenes = workshopPresentationScenes(board, id === MAIN ? {} : { scope: id }) } catch { return [] }
    return scenes.map(({ lane, nodeIds }) => {
      const outcome = String(lane.station?.outcome ?? '').trim()
      return { nodeIds, label: lane.label, narrative: outcome && outcome !== lane.label ? `${lane.label} — ${outcome}` : lane.label }
    })
  })
}

/** How long Present's link waits for a board's lanes before it starts with what is drawn (CanvasToolbar.jsx). */
export const PRESENT_LINK_WAIT_MS = 8000

/** The notes on the canvas these boards' scenes are drawn from: each lane's; a quiz's first (its questions' own boards are never there). */
export const lanesToDraw = (workshop) => [...new Set(workshopScenes(workshop).map(({ nodeIds, was }) => (was ?? nodeIds)?.[0]).filter((id) => id != null).map(String))]

/** Whether every lane of these boards (either shape) is on the canvas: Present frames the lanes the engine has drawn. */
export const lanesOnCanvas = (engine, workshop) => lanesToDraw(workshop).every((id) => Boolean(engine?.nodes?.one?.(id)))
