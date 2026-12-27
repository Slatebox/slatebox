// Which of a slate's quizzes the person is at, for the strips over the canvas (QuestionStrip for whoever edits the slate,
// CheckStrip for whoever takes its quizzes): the one that fills most of the screen (check-taking.mjs quizAt).
import React from 'react'
import { useTracker } from 'meteor/react-meteor-data'
import { CreativeStates } from '../../../api/client/creativeSlateStates'
import { isCheck, quizAt } from '../../../api/common/learn/check-taking.mjs'

/** The boards of a slate as they stand now: [{ boardId, board }]. */
export const useBoardsHere = (shareId) => useTracker(() => CreativeStates.find({ shareId }, { fields: { model: 1, boardId: 1 } }).fetch().filter(({ model }) => model?.kind === 'workshop')
  .map(({ model, boardId }) => ({ boardId: boardId ?? 'main', board: model.workshop })), [shareId])

const overlap = (from, to, start, end) => Math.max(0, Math.min(to, end) - Math.max(from, start))
/** What of a board's columns is on the canvas's screen, and all of them (px²). The first board's notes have no scope in their ids. */
function boardArea(canvas, boardId) {
  const area = canvas.getBoundingClientRect(), own = { seen: 0, all: 0 }
  for (const column of canvas.querySelectorAll(`[data-node-id^="${boardId === 'main' ? '' : boardId + ':'}column-"]`)) {
    const box = column.getBoundingClientRect()
    own.all += box.width * box.height
    own.seen += overlap(box.left, box.right, area.left, area.right) * overlap(box.top, box.bottom, area.top, area.bottom)
  }
  return own
}
/** The quiz this person is at, followed as they move over the slate; the only board of a slate is always the one. */
export function useQuizAt(canvas, boards) {
  const [at, setAt] = React.useState(null)
  const known = React.useRef(boards)
  known.current = boards
  // (a slate of boards without a quiz has nothing to follow)
  const several = boards.length > 1 && boards.some(({ board }) => isCheck(board)), held = boards.map(({ boardId }) => boardId).join()
  React.useEffect(() => {
    if (!several || !canvas) return undefined
    let timer = null
    const read = () => { timer = null; setAt(quizAt(known.current.map((one) => ({ ...one, ...boardArea(canvas, one.boardId) })), canvas.clientWidth * canvas.clientHeight)) }
    const soon = () => { timer ??= setTimeout(read, 120) }
    // the view moves (the canvas's viewBox), a board is drawn, the canvas changes size
    const moved = new MutationObserver(soon), sized = new ResizeObserver(soon)
    moved.observe(canvas, { subtree: true, childList: true, attributes: true, attributeFilter: ['viewBox'] })
    sized.observe(canvas)
    read()
    return () => { clearTimeout(timer); moved.disconnect(); sized.disconnect() }
  }, [several, canvas, held])
  return several ? at : boards[0]?.boardId ?? null
}
