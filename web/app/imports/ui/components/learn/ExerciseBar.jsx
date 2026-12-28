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
import TextField from '@mui/material/TextField'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import InputBase from '@mui/material/InputBase'
import learnApi from '../../../api/client/learn'
import { useReleaseHold } from '../../../api/client/release-hold.mjs'
import { builderErrorWords, exerciseControls, exerciseStatus } from '../projects/courseBuilderModel.mjs'

const POLL_MS = 4000

export default function ExerciseBar({ projectId, stepId, shareId, linkKey = null, canRun = false, top = 52, onCredited }) {
  const [session, setSession] = React.useState(undefined)
  const [said, setSaid] = React.useState('')
  const [idea, setIdea] = React.useState('')
  const [decision, setDecision] = React.useState('')
  const [ending, setEnding] = React.useState(false)
  const change = React.useRef(0)
  const drill = session?.rehearsal
  const ballot = drill?.ballot
  const round = drill?.ideaRoundId ? { ideaRoundId: drill.ideaRoundId } : {}
  const current = session?.injects?.filter(i => i.revealedAt).at(-1)
  React.useEffect(() => {
    setDecision('')
    setIdea('')
    setEnding(false)
    setSaid('')
  }, [session?.sessionId, current?.id, session?.phase])
  const [debrief, setDebrief] = React.useState(true)
  const [busy, setBusy] = React.useState(false)
  const at = { projectId, stepId, ...(linkKey && { linkKey }) }
  // An older poll must not erase the next update or a decision being drafted.
  const read = React.useCallback(async () => {
    const revision = ++change.current
    try {
      const answer = await learnApi.exercise.get(at)
      if (revision === change.current) setSession(answer.session)
    } catch {
      if (revision === change.current) setSession(s => s === undefined ? null : s)
    }
  }, [projectId, stepId, linkKey])
  React.useEffect(() => {
    setSession(undefined)
    read()
    const timer = setInterval(read, POLL_MS)
    return () => { ++change.current; clearInterval(timer) }
  }, [read])
  React.useEffect(() => { if (session?.credited) onCredited?.() }, [session?.credited])
  // whoever runs it or takes part is not taken out of it by an update
  useReleaseHold(session && session.state !== 'closed' && (session.facilitator || session.joined))
  if (session === undefined) return null

  const show = exerciseControls(session, { canRun })
  const resolution = drill && current && session.phase === 'vote' && decision.trim()
    ? { resolution: { sessionId: session.sessionId, injectId: current.id, text: decision.trim() } } : {}
  const run = async (fn, success) => {
    ++change.current
    setBusy(true)
    setSaid('')
    try {
      const out = await fn()
      ++change.current
      if (out?.session !== undefined) setSession(out.session)
      else await read()
      success?.()
    } catch (e) { setSaid(builderErrorWords(e)) } finally { setBusy(false) }
  }
  const end = () => {
    setEnding(false)
    run(() => learnApi.exercise.close({ projectId, stepId, debrief, ...resolution }))
  }
  const control = { size: 'small', disabled: busy, sx: { minWidth: 0, px: 1, height: 28, textTransform: 'none' } }
  return (
    <Box role="group" aria-label="Group exercise" data-exercise-bar={stepId}
      sx={{ position: 'absolute', top, left: 12, zIndex: 6, minHeight: 32, display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 0.5, px: 1, py: 0.25,
        bgcolor: 'rgba(255,255,255,0.96)', border: '1px solid rgba(45,108,223,0.35)', borderRadius: 1.5, boxShadow: '0 1px 3px rgba(0,0,0,0.08)', maxWidth: 'calc(100% - 24px)',
        ...(drill && { width: 680, boxSizing: 'border-box', maxHeight: 'min(48vh, 400px)', overflowY: 'auto',
          bgcolor: 'background.paper', color: 'text.primary', borderColor: 'divider', px: 1.5, py: 1, gap: 1 }) }}>
      {drill && <Box sx={{ width: '100%', fontSize: 13, display: 'flex', flexWrap: 'wrap', gap: 1 }}>
        <strong>{session.myRole || (session.joined ? 'Reviewer' : 'Team rehearsal')}</strong>
        <span>{session.participants} joined · {drill.contributors} contributed · {drill.voted} of {session.injects.length} updates voted on</span>
      </Box>}
      <Box component="span" aria-live="polite" sx={{ fontSize: 13, mr: 0.5 }} data-exercise-status="">{exerciseStatus(session)}</Box>
      {said && <Box role="status" sx={{ fontSize: 13, fontWeight: 600 }}>{said}</Box>}
      {drill && session.state === 'closed' && session.facilitator && (
        <Button size="small" href="/team/settings?section=data">Team admin · Review compliance evidence</Button>
      )}
      {ballot && <Box aria-live="polite" sx={{ width: '100%', display: 'flex', alignItems: 'center', gap: 1, fontSize: 13 }}>
        <strong>{ballot.voters} of {session.participants} voted this round</strong>
        {show.end && ballot.open && <Button {...control} data-exercise-results="" variant="contained" disableElevation
          disabled={busy || !ballot.voters} onClick={() => run(() => learnApi.revealVotes({ shareId: session.shareId || shareId, roundId: ballot.roundId }))}>
          Close vote and show results
        </Button>}
      </Box>}
      {ballot && !ballot.open && <Box component="ul" data-exercise-totals="" sx={{ width: '100%', m: 0, p: 0, listStyle: 'none' }}>
        {session.choices.map(choice => <Box component="li" key={choice.noteId} sx={{ display: 'flex', alignItems: 'baseline', gap: 1, py: 0.5, fontSize: 14 }}>
          <Box component="strong" sx={{ whiteSpace: 'nowrap' }}>{choice.dots} {choice.dots === 1 ? 'vote' : 'votes'}</Box>
          <Box component="span" sx={{ overflowWrap: 'anywhere' }}>{choice.text}</Box>
        </Box>)}
      </Box>}
      {ballot && !ballot.open && show.end && <TextField fullWidth size="small" multiline maxRows={3}
        label="Team decision and reason (optional)" InputLabelProps={{ shrink: true }} value={decision} onChange={e => setDecision(e.target.value)}
        inputProps={{ maxLength: 500 }} disabled={busy} helperText="Saved in the after-action report when you advance or end this update." />}
      {show.start && <Button {...control} variant="contained" disableElevation data-exercise-start="" onClick={() => run(() => learnApi.exercise.start({ projectId, stepId }))}>Start</Button>}
      {show.next && <Button {...control} data-exercise-next="" onClick={() => run(() => learnApi.exercise.next({ projectId, stepId, ...resolution }))}>{drill ? (current ? 'Next update' : 'First update') : 'Next inject'}</Button>}
      {show.reveal && <Button {...control} data-exercise-reveal="" onClick={() => run(() => learnApi.exercise.reveal({ projectId, stepId, ...round }))}>Reveal</Button>}
      {show.timer && <Button {...control} data-exercise-timer="" onClick={() => run(() => learnApi.timer({ shareId: session.shareId || shareId, action: 'start', seconds: 300 }))}>Timer 5 min</Button>}
      {show.end && (
        <>
          <FormControlLabel sx={{ m: 0, '& .MuiFormControlLabel-label': { fontSize: 13 } }} control={<Checkbox size="small" checked={debrief} onChange={(e) => setDebrief(e.target.checked)} />} label="Debrief note" />
          <Button {...control} color="error" data-exercise-end="" onClick={() => drill ? setEnding(true) : end()}>End</Button>
          {drill && <Dialog open={ending} onClose={() => setEnding(false)} aria-labelledby="end-rehearsal">
            <DialogTitle id="end-rehearsal">{drill.ready ? 'End this rehearsal?' : 'End without participation credit?'}</DialogTitle>
            <DialogContent>
              {drill.ready
                ? 'Each person who joined and contributed an idea or vote earns credit. Your team admin can review the run in Compliance evidence.'
                : 'This run will be recorded as incomplete. Two people must contribute ideas or votes, and the team must vote on every update.'}
              {session.phase === 'round' && <Box sx={{ mt: 1 }}>Unrevealed responses stay in the private round. Finish or clear that round on the slate before restarting.</Box>}
              {resolution.resolution && <Box sx={{ mt: 1, overflowWrap: 'anywhere' }}>Final decision · {resolution.resolution.text}</Box>}
            </DialogContent>
            <DialogActions>
              <Button onClick={() => setEnding(false)}>Keep going</Button>
              <Button color="error" disabled={busy} onClick={end}>{drill.ready ? 'End rehearsal' : 'End incomplete'}</Button>
            </DialogActions>
          </Dialog>}
        </>
      )}
      {show.join && <Button {...control} variant="contained" disableElevation data-exercise-join="" onClick={() => run(() => learnApi.exercise.join(at))}>Join</Button>}
      {show.idea && (
        <Box component="form" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0, maxWidth: '100%' }}
          onSubmit={(e) => { e.preventDefault(); if (idea.trim()) run(() => learnApi.exercise.idea({ ...at, ...round, text: idea.trim() }), () => { setIdea(''); setSaid('Idea added.') }) }}>
          <InputBase disabled={busy} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Your idea (only you see it until the reveal)" inputProps={{ maxLength: 280, 'aria-label': 'Your idea' }}
            sx={{ fontSize: 13, border: 1, borderColor: 'divider', borderRadius: 1, px: 1, height: 28, width: 280, minWidth: 0 }} />
          <Button {...control} type="submit" disabled={busy || !idea.trim()}>Add</Button>
        </Box>
      )}
      {show.vote && session.choices.map((choice) => (
        <Button key={choice.noteId} {...control} sx={drill ? { ...control.sx, height: 'auto', minHeight: 40, py: 0.75, width: '100%', overflowWrap: 'anywhere', justifyContent: 'flex-start', textAlign: 'left' } : control.sx}
          aria-pressed={choice.mine} disabled={busy || Boolean(ballot && !choice.mine && !ballot.left)}
          variant={choice.mine ? 'contained' : 'outlined'} disableElevation title={choice.text} data-exercise-vote={choice.noteId}
          onClick={() => run(() => learnApi.exercise.vote({ ...at, noteId: choice.noteId, ...(choice.mine && { remove: true }) }))}>
          {choice.mine ? '✓ Your vote · ' : '• '}{!drill && choice.text.length > 32 ? choice.text.slice(0, 31) + '…' : choice.text}
        </Button>
      ))}
    </Box>
  )
}
