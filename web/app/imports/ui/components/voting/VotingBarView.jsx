// The voting bar, drawn from barModel (voting-bar-model.mjs): the shared timer, the dot vote (your dots left,
// a dot on the selected note, who has voted), the results after the reveal, and, for people who may
// edit the slate, starting, revealing, summarizing and clearing. No Meteor here: VotingBar.jsx wires it.
import React from 'react'
import PropTypes from 'prop-types'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import MenuItem from '@mui/material/MenuItem'
import Typography from '@mui/material/Typography'
import { BUDGET_CHOICES, TIMER_CHOICES, setupInput } from './voting-bar-model.mjs'

const row = { display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }

// "Are you sure?" inside the bar, for a step that removes everyone's dots.
function Confirm({ text, yes, onYes, onNo, busy, name }) {
  return (
    <Box sx={{ ...row, mt: 0.75 }} role="group" aria-label={text} data-vote-confirm={name}>
      <Typography variant="body2" fontWeight={700}>{text}</Typography>
      <Button size="small" variant="contained" color="warning" disabled={busy} onClick={onYes} data-vote-confirm-yes={name}>{yes}</Button>
      <Button size="small" color="inherit" disabled={busy} onClick={onNo} data-vote-confirm-no={name}>Keep it</Button>
    </Box>
  )
}
Confirm.propTypes = { text: PropTypes.string.isRequired, yes: PropTypes.string.isRequired, onYes: PropTypes.func.isRequired, onNo: PropTypes.func.isRequired, busy: PropTypes.bool, name: PropTypes.string }

function Setup({ onCall, onClose, busy, replacing = false }) {
  const [asking, setAsking] = React.useState(false)
  const [budget, setBudget] = React.useState(3)
  const [perNote, setPerNote] = React.useState(1)
  const [minutes, setMinutes] = React.useState(5)
  const pick = (label, value, set, choices, word) => (
    <TextField select size="small" label={label} value={value} onChange={(e) => set(Number(e.target.value))} sx={{ minWidth: 112 }}
      SelectProps={{ MenuProps: { disablePortal: true } }} inputProps={{ 'data-vote-setup': label }}>
      {choices.map((n) => <MenuItem key={n} value={n}>{word(n)}</MenuItem>)}
    </TextField>
  )
  return (
    <Box data-vote-setup-panel="" sx={{ display: 'grid', gap: 1.25, mt: 1 }}>
      <Box sx={row}>
        {pick('Dots each', budget, setBudget, BUDGET_CHOICES, (n) => `${n} dot${n === 1 ? '' : 's'}`)}
        {pick('On one note', perNote, setPerNote, BUDGET_CHOICES.filter((n) => n <= budget), (n) => `Up to ${n}`)}
        {pick('Timer', minutes, setMinutes, TIMER_CHOICES, (n) => (n ? `${n} min` : 'No timer'))}
      </Box>
      {replacing && <Typography variant="body2" color="text.secondary" data-vote-replacing="">Starting a new vote removes the one on the slate now, and everyone's dots.</Typography>}
      {asking && (
        <Confirm name="replace" text="Remove the current vote and everyone's dots?" yes="Replace vote" busy={busy}
          onYes={() => { setAsking(false); onCall('votes.start', { ...setupInput({ budget, perNote, minutes }), replace: true }) }} onNo={() => setAsking(false)} />
      )}
      <Box sx={row}>
        <Button variant="contained" size="small" disabled={busy || asking} data-vote-start=""
          onClick={() => (replacing ? setAsking(true) : onCall('votes.start', setupInput({ budget, perNote, minutes })))}>{replacing ? 'Start a new vote' : 'Start vote'}</Button>
        {minutes > 0 && <Button size="small" disabled={busy} data-timer-only=""
          onClick={() => onCall('timer.set', { action: 'start', seconds: minutes * 60 })}>Timer only</Button>}
        <Button size="small" color="inherit" onClick={onClose} data-vote-setup-close="">Close</Button>
      </Box>
    </Box>
  )
}
Setup.propTypes = { onCall: PropTypes.func.isRequired, onClose: PropTypes.func.isRequired, busy: PropTypes.bool, replacing: PropTypes.bool }

export default function VotingBarView({ model, onCall, onCloseSetup, onSetup, onShowAll, busy = false, error = '', notice = '' }) {
  const [clearing, setClearing] = React.useState(false)
  if (!model?.show) return null
  const { timer, round, note, results, canRun } = model
  const call = (method, input = {}) => () => onCall(method, input)
  return (
    <Paper elevation={4} role="region" aria-label="Dot vote and timer" data-voting-bar=""
      sx={{ px: 1.5, py: 1, borderRadius: 2.5, maxWidth: 'min(560px, calc(100% - 24px))', bgcolor: 'var(--sb-surface, #fffef8)', color: 'var(--sb-ink, #193c2f)' }}>
      <Box sx={{ ...row, justifyContent: 'space-between' }}>
        <Box sx={row}>
          {round && <Typography variant="subtitle2" component="h2" data-vote-title="">{round.title}</Typography>}
          {timer && (
            // A screen reader hears "Time is up" once, when it is; never every second.
            <Box component="span" data-timer-state={timer.state} role="timer" aria-live={timer.state === 'done' ? 'polite' : 'off'}
              sx={{ fontVariantNumeric: 'tabular-nums', fontWeight: 700, px: 1, py: 0.25, borderRadius: 1.5, bgcolor: timer.state === 'done' ? 'warning.light' : 'var(--sb-offset, #edf0e5)' }}>
              {timer.text}
            </Box>
          )}
        </Box>
        {canRun && (
          <Box sx={row}>
            {timer && timer.state === 'running' && <Button size="small" onClick={call('timer.set', { action: 'pause' })} disabled={busy} data-timer-pause="">Pause</Button>}
            {timer && timer.state === 'paused' && <Button size="small" onClick={call('timer.set', { action: 'resume' })} disabled={busy} data-timer-resume="">Resume</Button>}
            {timer && <Button size="small" color="inherit" onClick={call('timer.set', { action: 'reset' })} disabled={busy} data-timer-reset="">Reset timer</Button>}
            {!model.setup && onSetup && <Button size="small" color="inherit" onClick={onSetup} data-vote-new="">{round ? 'New vote' : 'Start a vote'}</Button>}
          </Box>
        )}
      </Box>

      {round && (
        <Box sx={{ mt: 0.5 }}>
          <Typography variant="body2" color="text.secondary" data-vote-rules="">{round.rules.join(' ')}</Typography>
          <Box sx={{ ...row, mt: 0.5 }}>
            {round.mine && <Typography variant="body2" fontWeight={700} data-vote-left="">{round.mine}</Typography>}
            <Typography variant="body2" color="text.secondary" data-vote-turnout="">{round.turnout}</Typography>
          </Box>
          {note?.hint && <Typography variant="body2" sx={{ mt: 0.5 }} data-vote-hint="">{note.hint}</Typography>}
          {note?.noteId && (
            <Box sx={{ ...row, mt: 0.5 }} data-vote-note={note.noteId} role="group" aria-label={`Vote on: ${note.label}`}>
              <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}><b data-vote-note-label="">{note.label}</b> {note.text}</Typography>
              <Button size="small" variant="contained" disabled={busy || note.add.disabled} onClick={call('votes.cast', { noteId: note.noteId })} data-vote-add=""
                aria-label={`Add a dot to ${note.label}`}>Add a dot</Button>
              {note.remove && <Button size="small" disabled={busy} onClick={call('votes.cast', { noteId: note.noteId, remove: true })} data-vote-remove=""
                aria-label={`Take a dot back from ${note.label}`}>Take one back</Button>}
              {note.add.disabled && note.add.why && <Typography variant="caption" color="text.secondary" data-vote-why="">{note.add.why}</Typography>}
            </Box>
          )}
          {round.status === 'revealed' && (
            <Box component="ol" sx={{ m: 0, mt: 0.75, pl: 2.5 }} data-vote-results="">
              {!results.length && <Typography component="li" variant="body2" sx={{ listStyle: 'none', ml: -2.5 }}>No dots on any note.</Typography>}
              {results.map((r) => (
                <Typography component="li" variant="body2" key={r.noteId} data-vote-result={r.noteId} sx={{ overflowWrap: 'anywhere' }}>
                  <b>{r.dots} {r.dots === 1 ? 'dot' : 'dots'}</b> {r.text || 'A note with no words'}
                </Typography>
              ))}
            </Box>
          )}
          {round.status === 'revealed' && model.moreResults > 0 && onShowAll && (
            <Button size="small" color="inherit" onClick={onShowAll} data-vote-show-all="">Show all ({results.length + model.moreResults})</Button>
          )}
          {canRun && round.status === 'revealed' && model.summaryTaskId && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }} data-vote-summary-asked="">Summary asked for. Follow it in Agent tasks.</Typography>
          )}
          {canRun && clearing && (
            <Confirm name="clear" text="This removes everyone's dots." yes="Clear vote" busy={busy}
              onYes={() => { setClearing(false); onCall('votes.clear') }} onNo={() => setClearing(false)} />
          )}
          {canRun && (
            <Box sx={{ ...row, mt: 0.75 }}>
              {round.status === 'open' && <Button size="small" variant="contained" onClick={call('votes.reveal')} disabled={busy} data-vote-reveal="">Reveal results</Button>}
              {round.status === 'revealed' && results.length > 0 && !model.summaryTaskId && (
                <Button size="small" variant="contained" onClick={call('votes.summarize')} disabled={busy} data-vote-summarize="">Summarize votes</Button>
              )}
              <Button size="small" color="inherit" onClick={() => setClearing(true)} disabled={busy || clearing} data-vote-clear="">Clear vote</Button>
            </Box>
          )}
        </Box>
      )}

      {model.setup && <Setup onCall={onCall} onClose={onCloseSetup} busy={busy} replacing={Boolean(round)} />}
      {notice && <Typography variant="body2" role="status" sx={{ mt: 0.5 }} data-vote-notice="">{notice}</Typography>}
      {error && <Typography variant="caption" color="error" role="alert" data-vote-error="">{error}</Typography>}
    </Paper>
  )
}

VotingBarView.propTypes = {
  // eslint-disable-next-line react/forbid-prop-types
  model: PropTypes.object,
  onCall: PropTypes.func.isRequired,
  onCloseSetup: PropTypes.func.isRequired,
  onSetup: PropTypes.func,
  onShowAll: PropTypes.func,
  busy: PropTypes.bool,
  error: PropTypes.string,
  notice: PropTypes.string,
}
