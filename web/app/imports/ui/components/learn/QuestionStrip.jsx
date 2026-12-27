// What a slate's knowledge check asks, for whoever is not taking it there (check-taking.mjs questionsToShow): someone
// who edits the slate. Their board is the whole check, its columns and chips, and no question was on the page. A strip where the check strip would be (CheckBar), one question at a time.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { useTracker } from 'meteor/react-meteor-data'
import { CreativeStates } from '../../../api/client/creativeSlateStates'
import { questionsToShow } from '../../../api/common/learn/check-taking.mjs'
import useCanvasReserve from '../../common/useCanvasReserve'
import { FOCUS_RING } from './CheckBar'

export default function QuestionStrip({ shareId, top = 12 }) {
  // Tells the board where the strip is: its fit starts below it (useWorkshopOnCanvas.js stripClear).
  const reserve = useCanvasReserve()
  const boards = useTracker(() => CreativeStates.find({ shareId }, { fields: { model: 1 } }).map(({ model }) => (model?.kind === 'workshop' ? model.workshop : null)), [shareId])
  const [turned, setTurned] = React.useState(0)
  const questions = questionsToShow(boards)
  if (!questions.length) return null
  const index = Math.min(turned, questions.length - 1)
  const { prompt, columns } = questions[index]
  const several = questions.length > 1
  // the strip is white in either theme, so its buttons have its own colors, not the theme's
  const turn = { size: 'small', variant: 'outlined', sx: { minWidth: 0, flexShrink: 0, px: 1.25, height: 28, fontSize: 13, fontWeight: 600, textTransform: 'none', whiteSpace: 'nowrap',
    color: '#1d4ed8', borderColor: 'rgba(45,108,223,0.5)', bgcolor: '#ffffff', '&:hover': { bgcolor: '#eff6ff', borderColor: '#1d4ed8' },
    '&.Mui-disabled': { color: '#6b7280', borderColor: '#d1d5db' }, ...FOCUS_RING } }
  return (
    <Box ref={reserve} role="group" aria-label="Knowledge check question" data-question-strip=""
      sx={{ position: 'absolute', zIndex: 6, top, left: 12, maxWidth: 'min(560px, calc(100% - 24px))', display: 'flex', flexDirection: 'column', gap: 0.5, px: 1.25, py: 0.75,
        bgcolor: '#ffffff', color: '#1f2a37', border: '1px solid rgba(45,108,223,0.35)', borderRadius: 1.5, boxShadow: '0 1px 3px rgba(0,0,0,0.08)', fontSize: 13, lineHeight: 1.4 }}>
      <div aria-live="polite">
        <Box component="span" sx={{ color: '#4b5563' }}>{several ? `Question ${index + 1} of ${questions.length}: ` : 'Question: '}</Box>
        <Box component="span" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{prompt}</Box>
        {columns.length > 0 && <Box sx={{ color: '#4b5563', overflowWrap: 'anywhere' }}>{columns.join(' · ')}</Box>}
      </div>
      {several && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
          <Button {...turn} disabled={index === 0} onClick={() => setTurned(index - 1)}>‹ Previous question</Button>
          <Button {...turn} disabled={index === questions.length - 1} onClick={() => setTurned(index + 1)}>Next question ›</Button>
        </Box>
      )}
    </Box>
  )
}
