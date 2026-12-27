// What a slate's knowledge check asks, for whoever is not taking it there (check-taking.mjs questionsToShow): someone
// who edits the slate. Their board is the whole check, its columns and chips, and no question was on the page. A strip where the check strip would be (CheckBar), one question at a time.
// On a slate of several boards it asks what the quiz in view asks, and says which quiz that is.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { useTracker } from 'meteor/react-meteor-data'
import { CreativeStates } from '../../../api/client/creativeSlateStates'
import { questionsToShow, quizAt } from '../../../api/common/learn/check-taking.mjs'
import useCanvasReserve from '../../common/useCanvasReserve'
import { FOCUS_RING } from './CheckBar'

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
function useQuizAt(canvas, boards) {
  const [at, setAt] = React.useState(null)
  const known = React.useRef(boards)
  known.current = boards
  // (a slate of boards without a quiz has nothing to follow)
  const several = boards.length > 1 && boards.some(({ board }) => questionsToShow([board]).length > 0), held = boards.map(({ boardId }) => boardId).join()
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

export default function QuestionStrip({ shareId, canvas = null, top = 12 }) {
  // Tells the board where the strip is: its fit starts below it (useWorkshopOnCanvas.js stripClear).
  const reserve = useCanvasReserve()
  const boards = useTracker(() => CreativeStates.find({ shareId }, { fields: { model: 1, boardId: 1 } }).fetch().filter(({ model }) => model?.kind === 'workshop')
    .map(({ model, boardId }) => ({ boardId: boardId ?? 'main', board: model.workshop })), [shareId])
  // the question turned to, by quiz: coming back to a quiz, its question is the one left there
  const [turned, setTurned] = React.useState({})
  const at = useQuizAt(canvas, boards)
  const quiz = boards.find(({ boardId }) => boardId === at)?.board
  const questions = questionsToShow([quiz])
  if (!questions.length) return null
  const index = Math.min(turned[at] ?? 0, questions.length - 1)
  const turnTo = (next) => setTurned((all) => ({ ...all, [at]: next }))
  const { prompt, columns } = questions[index]
  const several = questions.length > 1
  const name = boards.length > 1 && String(quiz.title ?? '').trim()
  // the strip is white in either theme, so its buttons have its own colors, not the theme's
  const turn = { size: 'small', variant: 'outlined', sx: { minWidth: 0, flexShrink: 0, px: 1.25, height: 28, fontSize: 13, fontWeight: 600, textTransform: 'none', whiteSpace: 'nowrap',
    color: '#1d4ed8', borderColor: 'rgba(45,108,223,0.5)', bgcolor: '#ffffff', '&:hover': { bgcolor: '#eff6ff', borderColor: '#1d4ed8' },
    '&.Mui-disabled': { color: '#6b7280', borderColor: '#d1d5db' }, ...FOCUS_RING } }
  return (
    <Box ref={reserve} role="group" aria-label="Knowledge check question" data-question-strip=""
      sx={{ position: 'absolute', zIndex: 6, top, left: 12, maxWidth: 'min(560px, calc(100% - 24px))', display: 'flex', flexDirection: 'column', gap: 0.5, px: 1.25, py: 0.75,
        bgcolor: '#ffffff', color: '#1f2a37', border: '1px solid rgba(45,108,223,0.35)', borderRadius: 1.5, boxShadow: '0 1px 3px rgba(0,0,0,0.08)', fontSize: 13, lineHeight: 1.4 }}>
      <div aria-live="polite">
        {name && <Box component="span" sx={{ color: '#4b5563' }}>{`${name} · `}</Box>}
        <Box component="span" sx={{ color: '#4b5563' }}>{several ? `Question ${index + 1} of ${questions.length}: ` : 'Question: '}</Box>
        <Box component="span" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{prompt}</Box>
        {columns.length > 0 && <Box sx={{ color: '#4b5563', overflowWrap: 'anywhere' }}>{columns.join(' · ')}</Box>}
      </div>
      {several && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          <Button {...turn} disabled={index === 0} onClick={() => turnTo(index - 1)}>‹ Previous question</Button>
          <Button {...turn} disabled={index === questions.length - 1} onClick={() => turnTo(index + 1)}>Next question ›</Button>
        </Box>
      )}
    </Box>
  )
}
