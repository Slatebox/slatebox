// The ideas bar, drawn from ideasModel (ideas-bar-model.mjs): the round's question, your own private ideas and
// how many are in, and, for people who may edit the slate, starting, revealing, grouping and clearing.
// No Meteor here: IdeasBar.jsx wires it.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Paper from '@mui/material/Paper'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { IDEA_LIMITS } from '../../../api/common/private-ideas.mjs'
import { ideaText, startInput } from './ideas-bar-model.mjs'

const row = { display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }

function Confirm({ text, yes, onYes, onNo, busy, name }) {
  return (
    <Box sx={{ ...row, mt: 0.75 }} role="group" aria-label={text} data-ideas-confirm={name}>
      <Typography variant="body2" sx={{
        fontWeight: 700
      }}>{text}</Typography>
      <Button size="small" variant="contained" color="warning" disabled={busy} onClick={onYes} data-ideas-confirm-yes={name}>{yes}</Button>
      <Button size="small" color="inherit" disabled={busy} onClick={onNo} data-ideas-confirm-no={name}>Keep it</Button>
    </Box>
  );
}

// replacing: an open round is on the slate (its private ideas would go, so it asks first); over: a revealed one
// (nothing is lost: its notes stay on the slate).
function Setup({ onCall, onClose, busy, replacing = false, over = false }) {
  const [prompt, setPrompt] = React.useState('')
  const [anonymous, setAnonymous] = React.useState(true)
  const [asking, setAsking] = React.useState(false)
  return (
    <Box data-ideas-setup-panel="" sx={{ display: 'grid', gap: 1, mt: 1 }}>
      <TextField size="small" label="Question (optional)" placeholder="What went well?" value={prompt} onChange={(e) => setPrompt(e.target.value)}
        slotProps={{
          htmlInput: { maxLength: IDEA_LIMITS.prompt, 'data-ideas-prompt': '' }
        }} />
      <FormControlLabel control={<Checkbox size="small" checked={anonymous} onChange={(e) => setAnonymous(e.target.checked)} slotProps={{
        input: { 'data-ideas-anonymous': '' }
      }} />}
        label="Reveal without names" />
      {replacing && <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>Starting a new round removes the one on the slate now. Ideas not yet revealed are lost.</Typography>}
      {asking && (
        <Confirm name="replace" text="Remove the current round and everyone's private ideas?" yes="Replace round" busy={busy}
          onYes={() => { setAsking(false); onCall('ideas.start', { ...startInput({ prompt, anonymous }), replace: true }) }} onNo={() => setAsking(false)} />
      )}
      <Box sx={row}>
        <Button variant="contained" size="small" disabled={busy || asking} data-ideas-start=""
          onClick={() => (replacing ? setAsking(true) : onCall('ideas.start', { ...startInput({ prompt, anonymous }), ...(over && { replace: true }) }))}>{replacing || over ? 'Start a new round' : 'Start round'}</Button>
        <Button size="small" color="inherit" onClick={onClose} data-ideas-setup-close="">Close</Button>
      </Box>
    </Box>
  );
}

export default function IdeasBarView({ model, onCall, onCloseSetup, onSetup, busy = false, error = '', notice = '' }) {
  const [draft, setDraft] = React.useState('')
  const [clearing, setClearing] = React.useState(false)
  if (!model?.show) return null
  const { round, canRun } = model
  const add = async () => {
    const text = ideaText(draft)
    if (!text) return
    const answer = await onCall('ideas.add', { text })
    if (answer) setDraft('')
  }
  return (
    <Paper elevation={4} role="region" aria-label="Private ideas" data-ideas-bar=""
      sx={{ px: 1.5, py: 1, borderRadius: 2.5, maxWidth: 'min(560px, calc(100% - 24px))', bgcolor: 'var(--sb-surface, #fffef8)', color: 'var(--sb-ink, #193c2f)' }}>
      <Box sx={{ ...row, justifyContent: 'space-between' }}>
        <Typography variant="subtitle2" component="h2" data-ideas-title="">{round ? round.title : 'Private ideas'}</Typography>
        {canRun && !model.setup && onSetup && (
          <Button size="small" color="inherit" onClick={onSetup} data-ideas-new="">{round ? 'New round' : 'Start a round'}</Button>
        )}
      </Box>

      {round && (
        <Box sx={{ mt: 0.5 }}>
          {round.prompt && <Typography
            variant="body1"
            data-ideas-question=""
            sx={{
              fontWeight: 700,
              overflowWrap: 'anywhere'
            }}>{round.prompt}</Typography>}
          <Typography variant="body2" data-ideas-rules="" sx={{
            color: "text.secondary"
          }}>{round.rules.join(' ')}</Typography>
          <Typography variant="body2" data-ideas-turnout="" aria-live="polite" sx={{
            color: "text.secondary"
          }}>{round.turnout}</Typography>
          {round.status === 'open' && model.canWrite && (
            <>
              <Box component="form" sx={{ ...row, mt: 0.75 }} onSubmit={(e) => { e.preventDefault(); add() }}>
                <TextField size="small" label="Your idea" value={draft} onChange={(e) => setDraft(e.target.value)} disabled={!round.canAdd}
                  sx={{ flex: '1 1 220px' }} slotProps={{
                  htmlInput: { maxLength: IDEA_LIMITS.text, 'data-ideas-input': '' }
                }} />
                <Button type="submit" size="small" variant="contained" disabled={busy || !round.canAdd || !ideaText(draft)} data-ideas-add="">Add</Button>
              </Box>
              {round.mine.length > 0 && (
                <Box component="ul" sx={{ m: 0, mt: 0.75, pl: 2.5, maxHeight: 160, overflowY: 'auto' }} aria-label="Your ideas, only you see them" data-ideas-mine="">
                  {round.mine.map((idea) => (
                    <Typography component="li" variant="body2" key={idea.id} data-ideas-mine-item={idea.id} sx={{ overflowWrap: 'anywhere' }}>
                      {idea.text}{' '}
                      <Button size="small" color="inherit" disabled={busy} onClick={() => onCall('ideas.add', { remove: idea.id })}
                        aria-label={`Take back: ${idea.text}`} data-ideas-take-back={idea.id}>Take back</Button>
                    </Typography>
                  ))}
                </Box>
              )}
            </>
          )}
          {round.revealing && <Typography variant="body2" sx={{ mt: 0.5 }}>Revealing the ideas now.</Typography>}
          {round.clusterAsked && <Typography
            variant="body2"
            data-ideas-cluster-asked=""
            sx={{
              color: "text.secondary",
              mt: 0.5
            }}>Grouping asked for. It arrives as suggestions on the slate: keep or discard them.</Typography>}
          {canRun && clearing && (
            <Confirm name="clear" text={round.status === 'open' ? `This removes everyone's private ideas.` : 'This closes the round. The notes stay on the slate.'}
              yes="Clear round" busy={busy} onYes={() => { setClearing(false); onCall('ideas.clear') }} onNo={() => setClearing(false)} />
          )}
          {canRun && (
            <Box sx={{ ...row, mt: 0.75 }}>
              {round.canReveal && <Button size="small" variant="contained" onClick={() => onCall('ideas.reveal')} disabled={busy} data-ideas-reveal="">Reveal ideas</Button>}
              {round.canCluster && <Button size="small" variant="contained" onClick={() => onCall('ideas.cluster')} disabled={busy} data-ideas-cluster="">Group ideas</Button>}
              {!round.revealing && <Button size="small" color="inherit" onClick={() => setClearing(true)} disabled={busy || clearing} data-ideas-clear="">Clear round</Button>}
            </Box>
          )}
        </Box>
      )}

      {model.setup && <Setup onCall={onCall} onClose={onCloseSetup} busy={busy} replacing={Boolean(round && round.status !== 'revealed')} over={round?.status === 'revealed'} />}
      {notice && <Typography variant="body2" role="status" sx={{ mt: 0.5 }} data-ideas-notice="">{notice}</Typography>}
      {error && <Typography variant="caption" color="error" role="alert" data-ideas-error="">{error}</Typography>}
    </Paper>
  );
}
