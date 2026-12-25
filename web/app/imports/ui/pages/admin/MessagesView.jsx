// Admin › Messages, prop-driven (no Meteor: Messages.jsx feeds it; scripts/priority-messages-admin-render.test.mjs
// renders it). A server administrator writes a priority message (title, words, an optional page of this app), sees it
// exactly as members will (the same card as PriorityMessageDialog.jsx), picks who gets it (everyone, a team, or one
// person), confirms with the number of people it goes to, and sends. Below, the sent list with how many have read each.
// call(name, args) → Promise: the server's methods (messages.priority.send, messages.priority.sent).
import { Track } from './AdminCharts'
import React, { useCallback, useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import FormControlLabel from '@mui/material/FormControlLabel'
import Paper from '@mui/material/Paper'
import Radio from '@mui/material/Radio'
import RadioGroup from '@mui/material/RadioGroup'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { AccountSection, FinePrint } from '../../common/AccountLayout'
import { CARD_SX, PriorityMessageCard } from '../../components/PriorityMessageDialog.jsx'
import { TEXT_MAX, TITLE_MAX, priorityMessageOf } from '../../../api/common/priority-messages.mjs'
import { audienceOf, peopleCount } from '../../../api/common/priority-messages-admin.mjs'

export const METHODS = Object.freeze({ send: 'messages.priority.send', sent: 'messages.priority.sent' })

const failure = (e) => e?.reason || e?.message || 'Something went wrong.'

/** What is wrong with the form, or null: the same checks the server makes. */
export function formProblem({ title, text, url, kind, id }) {
  try {
    priorityMessageOf({ title, text, url }, null, 0)
    audienceOf({ kind, id })
    return null
  } catch (error) {
    return error.message
  }
}

const when = (ms) => (ms ? new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')

function SentList({ rows }) {
  if (!rows) return <Typography color="text.secondary">Loading…</Typography>
  if (!rows.length) return <Typography color="text.secondary" data-priority-sent-empty="">Nothing sent yet.</Typography>
  return (
    <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1.5 }} data-priority-sent="">
      {rows.map((row) => (
        <Box component="li" key={row.id} data-priority-sent-row={row.id} sx={{ display: 'flex', gap: 2, alignItems: 'baseline', flexWrap: 'wrap' }}>
          <Typography sx={{ fontWeight: 650, flex: '1 1 240px', minWidth: 0, overflowWrap: 'anywhere' }}>{row.title}</Typography>
          <Typography variant="body2" color="text.secondary">{row.audience} · {when(row.sentAt)}{row.stopped ? ' · stopped partway' : ''}</Typography>
          <Box sx={{minWidth:145}} data-admin-chart="read-rate">
          <Typography variant="body2" data-priority-read={`${row.read}/${row.recipients}`}>
            {row.read.toLocaleString('en-US')} of {peopleCount(row.recipients)} read
          </Typography>
          {row.recipients > 0 && <Track percent={100*row.read/row.recipients} />}
          </Box>
        </Box>
      ))}
    </Box>
  )
}

export default function MessagesView({ call }) {
  const [title, setTitle] = useState('')
  const [text, setText] = useState('')
  const [url, setUrl] = useState('')
  const [kind, setKind] = useState('person')
  const [id, setId] = useState('')
  const [touched, setTouched] = useState(false)
  // the confirm step: { label, count } from the server, nothing sent yet
  const [confirming, setConfirming] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null)
  const [sent, setSent] = useState(null)

  const loadSent = useCallback(() => call(METHODS.sent).then(setSent, (e) => setError(failure(e))), [call])
  useEffect(() => { loadSent() }, [loadSent])

  const problem = formProblem({ title, text, url, kind, id })
  const input = { audience: kind === 'everyone' ? { kind } : { kind, id: id.trim() }, title, text, ...(url.trim() && { url: url.trim() }) }
  // any change to what would be sent ends the confirm step
  const change = (set) => (e) => { set(e.target.value); setConfirming(null); setDone(null) }

  const review = async () => {
    setTouched(true)
    setError(null)
    if (problem) return
    setBusy(true)
    try {
      setConfirming(await call(METHODS.send, input))
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }
  const send = async () => {
    setBusy(true)
    setError(null)
    try {
      const answer = await call(METHODS.send, { ...input, confirm: true })
      setDone(answer)
      setConfirming(null)
      setTitle('')
      setText('')
      setUrl('')
      setTouched(false)
      await loadSent()
    } catch (e) {
      setError(failure(e))
    } finally {
      setBusy(false)
    }
  }

  const preview = { _id: 'preview', title: title || 'Title', text: text || 'What you want people to know.', action: url.trim() ? { type: 'link', url: url.trim() } : undefined }

  return (
    <Box sx={{ display: 'grid', gap: 3 }} data-testid="admin-messages">
      <AccountSection title="New message">
        <Box sx={{ display: 'grid', gap: 2 }}>
          <TextField label="Title" value={title} onChange={change(setTitle)} inputProps={{ maxLength: TITLE_MAX, 'data-priority-title': '' }} fullWidth />
          <TextField label="Message" value={text} onChange={change(setText)} multiline minRows={3} inputProps={{ maxLength: TEXT_MAX, 'data-priority-text': '' }} fullWidth />
          <TextField label="Link (optional)" placeholder="/slates" value={url} onChange={change(setUrl)}
            helperText="A page of this app. People get an Open button." inputProps={{ 'data-priority-url': '' }} fullWidth />
          <Box>
            <Typography id="priority-audience" sx={{ fontWeight: 650, mb: 0.5 }}>Who gets it</Typography>
            <RadioGroup row aria-labelledby="priority-audience" value={kind} onChange={(e) => { setKind(e.target.value); setConfirming(null); setDone(null) }}>
              <FormControlLabel value="person" control={<Radio inputProps={{ 'data-priority-kind': 'person' }} />} label="One person" />
              <FormControlLabel value="team" control={<Radio inputProps={{ 'data-priority-kind': 'team' }} />} label="A team" />
              <FormControlLabel value="everyone" control={<Radio inputProps={{ 'data-priority-kind': 'everyone' }} />} label="Everyone" />
            </RadioGroup>
            {kind !== 'everyone' && (
              <TextField sx={{ mt: 1 }} label={kind === 'team' ? 'Team id' : 'Account id or email'} value={id} onChange={change(setId)}
                inputProps={{ 'data-priority-to': '' }} fullWidth />
            )}
          </Box>
        </Box>
      </AccountSection>

      <AccountSection title="Preview">
        <FinePrint sx={{ mt: 0, mb: 2 }}>This is how it opens for each person, once. Closing it marks it read; it stays in their bell.</FinePrint>
        <Box sx={{ display: 'flex', justifyContent: 'center', p: 3, borderRadius: '12px', bgcolor: 'action.hover' }}>
          <Paper elevation={8} role="figure" aria-label="Preview" data-sb-card="priority-message-preview" sx={{ ...CARD_SX, width: '100%' }}>
            <PriorityMessageCard message={preview} preview />
          </Paper>
        </Box>
      </AccountSection>

      <Box>
        {error && <Alert severity="error" sx={{ mb: 2 }} data-priority-error="">{error}</Alert>}
        {touched && problem && !error && <Alert severity="warning" sx={{ mb: 2 }} data-priority-problem="">{problem}</Alert>}
        {done && <Alert severity="success" sx={{ mb: 2 }} data-priority-done="">Sent to {peopleCount(done.sent)} ({done.label}).</Alert>}
        {confirming ? (
          <Alert severity="info" data-priority-confirm="" sx={{ alignItems: 'center' }}
            action={(
              <Box sx={{ display: 'flex', gap: 1 }}>
                <Button variant="contained" disableElevation disabled={busy || !confirming.count} onClick={send} data-priority-send="">Send</Button>
                <Button disabled={busy} onClick={() => setConfirming(null)}>Back</Button>
              </Box>
            )}>
            Send to {confirming.label}: {peopleCount(confirming.count)}?
          </Alert>
        ) : (
          <Button variant="contained" disableElevation disabled={busy} onClick={review} data-priority-review="">Review and send</Button>
        )}
      </Box>

      <AccountSection title="Sent">
        <SentList rows={sent} />
      </AccountSection>
    </Box>
  )
}
