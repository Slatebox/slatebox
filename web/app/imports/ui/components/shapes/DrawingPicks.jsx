// Under a drawing's preview in Ask Slatebox: "Another take" and "Change it" beside it, each one more request counted like
// the first (canvasConversation.redraw), and, once there are several, the row to pick from (pickDrawing: no agent is
// asked again). Keep and Discard stay where every preview has them; onDrawing(true) says a new one is being made, so the
// conversation holds Keep until onDrawing(false): keeping meanwhile would lose the drawing already asked for.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import DrawingImage, { drawingTileSx } from './DrawingImage'
import DrawingWait from './DrawingWait'
import { withPreview } from '../useWaitingPreview'

export default function DrawingPicks({ shareId, draft, disabled = false, onPicked, onDrawing }) {
  const [busy, setBusy] = React.useState(null) // 'pick' | 'draw'
  const [problem, setProblem] = React.useState('')
  const [change, setChange] = React.useState('')
  const { candidates, picked } = draft.drawing
  const off = disabled || Boolean(busy)
  async function run(kind, method, ...args) {
    if (off) return
    setBusy(kind)
    if (kind === 'draw') onDrawing?.(true)
    setProblem('')
    try {
      onPicked(await withPreview(shareId, draft, () => Meteor.callAsync(method, shareId, draft.id, ...args)))
      if (kind === 'draw') setChange('')
    } catch (error) {
      setProblem(error.reason || error.message || 'That drawing could not be shown.')
    } finally {
      setBusy(null)
      if (kind === 'draw') onDrawing?.(false)
    }
  }
  return (
    <Box sx={{ mt: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {candidates.length > 1 && (
        <Box role="group" aria-label="Drawings to choose from" sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 1 }}>
          {candidates.map((drawing, i) => (
            <ButtonBase key={drawing.candidateId} aria-pressed={drawing.candidateId === picked} aria-label={`Drawing ${i + 1} of ${candidates.length}: ${drawing.title}`}
              disabled={off} onClick={() => drawing.candidateId !== picked && run('pick', 'canvasConversation.pickDrawing', drawing.candidateId)} sx={drawingTileSx(drawing.candidateId === picked)}>
              <DrawingImage drawing={drawing} plain sx={{ width: '100%', aspectRatio: '1' }} />
            </ButtonBase>
          ))}
        </Box>
      )}
      <Box component="form" onSubmit={(e) => { e.preventDefault(); if (change.trim()) run('draw', 'canvasConversation.redraw', change.trim()) }} sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
        <TextField fullWidth size="small" label="Change it" placeholder="Make the sky purple" value={change} onChange={(e) => setChange(e.target.value)} disabled={off}
          inputProps={{ maxLength: 600, style: { fontSize: 16 } }} />
        <Button type="submit" variant="outlined" disabled={off || !change.trim()} sx={{ minHeight: 40, flexShrink: 0, textTransform: 'none' }}>Change</Button>
      </Box>
      <Button variant="outlined" disabled={off} onClick={() => run('draw', 'canvasConversation.redraw', null)} sx={{ alignSelf: 'flex-start', minHeight: 40, textTransform: 'none' }}>Another take</Button>
      <Box aria-live="polite">{busy === 'draw' && <Typography variant="body2" color="text.secondary">Drawing it. This can take up to a minute.</Typography>}</Box>
      {busy === 'draw' && <DrawingWait />}
      {problem && <Typography variant="body2" color="error" role="alert">{problem}</Typography>}
    </Box>
  )
}
