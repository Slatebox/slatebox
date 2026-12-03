// A group exercise in learn mode (Slatebox Learn U5b): a second small strip under the course bar, on an exercise step.
// The facilitator (an editor of the course) runs it: Start, Next inject (an incident tabletop), Reveal (the round's
// ideas become notes, then a dot vote), Timer (the slate's own shared timer) and End (with a debrief note). Everyone
// else joins, adds private ideas while a round is open and puts dots on the revealed ideas. The injects stay on the
// server until the facilitator reveals each. Every control is a learn.exercise.* action (api/client/learn.js), the one
// tokens and MCP call too; controls that do not apply right now are not shown.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import InputBase from '@mui/material/InputBase'
import learnApi from '../../../api/client/learn'
import { builderErrorWords, exerciseControls, exerciseStatus } from '../projects/courseBuilderModel.mjs'

const POLL_MS = 4000

export default function ExerciseBar({ projectId, stepId, shareId, linkKey = null, canRun = false, top = 52, onCredited }) {
  const [session, setSession] = React.useState(undefined)
  const [idea, setIdea] = React.useState('')
  const [debrief, setDebrief] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const [said, setSaid] = React.useState('')
  const at = { projectId, stepId, ...(linkKey && { linkKey }) }
  const read = React.useCallback(() => learnApi.exercise.get(at).then((a) => setSession(a.session), () => setSession(null)), [projectId, stepId, linkKey])
  React.useEffect(() => {
    read()
    const timer = setInterval(read, POLL_MS)
    return () => clearInterval(timer)
  }, [read])
  React.useEffect(() => { if (session?.credited) onCredited?.() }, [session?.credited])
  if (session === undefined) return null

  const show = exerciseControls(session, { canRun })
  const run = async (fn) => {
    setBusy(true)
    setSaid('')
    try {
      const out = await fn()
      if (out?.session !== undefined) setSession(out.session)
      else await read()
    } catch (e) { setSaid(builderErrorWords(e)) } finally { setBusy(false) }
  }
  const control = { size: 'small', disabled: busy, sx: { minWidth: 0, px: 1, height: 28, textTransform: 'none' } }
  return (
    <Box role="group" aria-label="Group exercise" data-exercise-bar={stepId}
      sx={{ position: 'absolute', top, left: 12, zIndex: 6, minHeight: 32, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.5, px: 1, py: 0.25,
        bgcolor: 'rgba(255,255,255,0.96)', border: '1px solid rgba(45,108,223,0.35)', borderRadius: 1.5, boxShadow: '0 1px 3px rgba(0,0,0,0.08)', maxWidth: 'calc(100% - 24px)' }}>
      <Box component="span" aria-live="polite" sx={{ fontSize: 13, mr: 0.5 }} data-exercise-status="">{said || exerciseStatus(session)}</Box>
      {show.start && <Button {...control} variant="contained" disableElevation data-exercise-start="" onClick={() => run(() => learnApi.exercise.start({ projectId, stepId }))}>Start</Button>}
      {show.next && <Button {...control} data-exercise-next="" onClick={() => run(() => learnApi.exercise.next({ projectId, stepId }))}>Next inject</Button>}
      {show.reveal && <Button {...control} data-exercise-reveal="" onClick={() => run(() => learnApi.exercise.reveal({ projectId, stepId }))}>Reveal</Button>}
      {show.timer && <Button {...control} data-exercise-timer="" onClick={() => run(() => learnApi.timer({ shareId, action: 'start', seconds: 300 }))}>Timer 5 min</Button>}
      {show.end && (
        <>
          <FormControlLabel sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: 13 } }} control={<Checkbox size="small" checked={debrief} onChange={(e) => setDebrief(e.target.checked)} />} label="Debrief note" />
          <Button {...control} color="error" data-exercise-end="" onClick={() => run(() => learnApi.exercise.close({ projectId, stepId, debrief }))}>End</Button>
        </>
      )}
      {show.join && <Button {...control} variant="contained" disableElevation data-exercise-join="" onClick={() => run(() => learnApi.exercise.join(at))}>Join</Button>}
      {show.idea && (
        <Box component="form" sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
          onSubmit={(e) => { e.preventDefault(); if (idea.trim()) run(() => learnApi.exercise.idea({ ...at, text: idea.trim() })).then(() => setIdea('')) }}>
          <InputBase value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Your idea (only you see it until the reveal)" inputProps={{ maxLength: 280, 'aria-label': 'Your idea' }}
            sx={{ fontSize: 13, border: 1, borderColor: 'divider', borderRadius: 1, px: 1, height: 28, width: 280 }} />
          <Button {...control} type="submit" disabled={busy || !idea.trim()}>Add</Button>
        </Box>
      )}
      {show.vote && session.choices.map((choice) => (
        <Button key={choice.noteId} {...control} variant="outlined" title={choice.text} data-exercise-vote={choice.noteId}
          onClick={() => run(() => learnApi.exercise.vote({ ...at, noteId: choice.noteId }))}>
          • {choice.text.length > 32 ? choice.text.slice(0, 31) + '…' : choice.text}
        </Button>
      ))}
    </Box>
  )
}
