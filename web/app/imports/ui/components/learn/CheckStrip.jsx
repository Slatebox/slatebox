// The strip of a slate's knowledge checks for whoever takes them (CheckBar): on a slate of several boards it is the strip
// of the quiz in view, and says which quiz that is. Every quiz keeps its own attempt and the question it was left at.
import React from 'react'
import CheckBar from './CheckBar'
import { useBoardsHere, useQuizAt } from './useQuizAt'

/** checks: useComponentTaking's answers, each with its boardId. */
export default function CheckStrip({ shareId, checks, canvas = null, top = 12 }) {
  const boards = useBoardsHere(shareId)
  const at = useQuizAt(canvas, boards)
  const check = checks.find((one) => one.boardId === at)
  const name = boards.length > 1 ? String(check?.board?.title ?? '').trim() : ''
  // (another quiz is another strip: nothing of the last one's stays in it)
  return check ? <CheckBar key={at} check={check} name={name} top={top} /> : null
}
