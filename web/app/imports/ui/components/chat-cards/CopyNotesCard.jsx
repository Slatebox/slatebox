// "Copy these three to my Launch slate" in Ask Slatebox (chat-intents/copy-notes.mjs): the notes selected on the canvas and
// the slates the name may mean (slates.notesTo). A press on one copies them there (slates.takeNotes); nothing is copied before.
import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { CARD } from '../../../api/common/card-tokens.mjs'
import { notesToCopy } from '../clipboard/clipboardBus'
import { callAction, sayError } from './connect-shared'

const many = (count) => (count === 1 ? '1 note' : `${count} notes`)

export default function CopyNotesCard({ intent, shareId }) {
  const name = intent?.args?.name || ''
  const [slates, setSlates] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)
  // the notes as they are selected when the card comes; whoever selects others asks for them with "Look again"
  const [notes, setNotes] = useState(notesToCopy)
  useEffect(() => {
    let live = true
    callAction('slates.notesTo', { shareId, ...(name && { name }) })
      .then((found) => { if (live) setSlates(found?.slates ?? []) })
      .catch((e) => { if (live) { setSlates([]); setError(sayError(e)) } })
    return () => { live = false }
  }, [shareId, name])
  const copy = async (to) => {
    setBusy(true)
    setError('')
    try { setDone(await callAction('slates.takeNotes', { shareId, noteIds: notes.ids, to })) } catch (e) { setError(sayError(e)) } finally { setBusy(false) }
  }
  const count = notes.ids.length
  return (
    <Box component="section" aria-label="Copy to another slate" data-chat-card="copy-notes"
      sx={{ mt: 0.5, p: `${CARD.padDense}px`, border: '1px solid', borderColor: 'divider', borderRadius: `${CARD.radius}px`, bgcolor: 'background.paper', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: `${CARD.gap}px` }}>
      {done ? (
        <>
          <Typography variant="body2" role="status" data-copied-notes={done.count}>{`${many(done.count)} copied to ${done.name || 'the other slate'}.${done.said ? ` ${done.said}` : ''}`}</Typography>
          <Button variant="outlined" sx={{ minHeight: 44, justifySelf: 'start' }} href={`/canvas/${done.shareId}`}>Open it</Button>
        </>
      ) : notes.refused ? <Typography variant="body2">{notes.refused}</Typography> : !count ? (
        <>
          <Typography variant="body2">Select the notes to copy on the slate first.</Typography>
          <Button variant="outlined" sx={{ minHeight: 44, justifySelf: 'start' }} onClick={() => setNotes(notesToCopy())}>Look again</Button>
        </>
      ) : (
        <>
          {slates === null && <Typography variant="body2" color="text.secondary">Looking for the slate…</Typography>}
          {slates?.length > 0 && <Typography variant="body2">{`Copy ${many(count)} to:`}</Typography>}
          {slates?.length === 0 && !error && <Typography variant="body2">{name ? `You have no other slate called "${name}" that you can edit.` : 'You have no other slate yet.'}</Typography>}
          {slates?.map((one) => (
            <Button key={one.shareId} variant="outlined" disabled={busy} onClick={() => copy(one.shareId)} data-copy-notes-to={one.shareId}
              sx={{ minHeight: 44, justifyContent: 'flex-start', textAlign: 'left', overflowWrap: 'anywhere' }}>{one.name || 'Untitled slate'}</Button>
          ))}
        </>
      )}
      {error && <Typography variant="body2" role="alert">{error}</Typography>}
    </Box>
  )
}
