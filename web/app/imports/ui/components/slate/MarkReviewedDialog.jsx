// Mark as reviewed (the slate menu): the reviewer writes what they checked, adds the links the
// version comes from, and signs off the slate as it is saved now (slates.attest). The record names
// them, the date, the note, the sources and the hash, and has a public page that checks a file.
// Free for everyone, on Slatebox Cloud and self-hosted.
import React, { useEffect, useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Link, Stack, TextField, Typography } from '@mui/material'
import Close from '@mui/icons-material/Close'
import Add from '@mui/icons-material/Add'

export default function MarkReviewedDialog({ open, shareId, onClose, onDone }) {
  const [current, setCurrent] = useState(null)
  const [note, setNote] = useState('')
  const [sources, setSources] = useState([''])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(null)

  useEffect(() => {
    if (!open || !shareId) return
    setNote('')
    setSources([''])
    setError('')
    setDone(null)
    setCurrent(null)
    // A moment for the canvas's last save to land: the version signed off is the one saved.
    const timer = setTimeout(() => {
      Meteor.callAsync('attestations.list', { shareId, limit: 1 })
        .then((result) => setCurrent(result.current))
        .catch((e) => setError(e.reason || e.message))
    }, 700)
    return () => clearTimeout(timer)
  }, [open, shareId])

  async function submit() {
    setBusy(true)
    setError('')
    try {
      const links = sources.map((s) => s.trim()).filter(Boolean).map((url) => ({ url }))
      const { attestation } = await Meteor.callAsync('slates.attest', { shareId, note, ...(links.length && { sources: links }), ...(current?.contentHash && { expectedHash: current.contentHash }) })
      setDone(attestation)
      onDone?.(attestation)
    } catch (e) {
      setError(e.reason || e.message)
    } finally {
      setBusy(false)
    }
  }

  const user = Meteor.user()
  const unnamed = user && !`${user.profile?.firstName ?? ''}${user.profile?.lastName ?? ''}`.trim()

  return (
    <Dialog open={open} onClose={() => onClose()} maxWidth="sm" fullWidth aria-labelledby="mark-reviewed-title">
      <DialogTitle id="mark-reviewed-title" sx={{ pr: 6 }}>
        {done ? 'Version signed off' : 'Mark as reviewed'}
        <IconButton aria-label="Close" onClick={() => onClose()} sx={{ position: 'absolute', right: 8, top: 8 }}><Close /></IconButton>
      </DialogTitle>
      <DialogContent>
        {done ? (
          <Stack spacing={1.5}>
            <Typography>Signed off by {done.reviewer.name}. The record is kept for at least 24 months.</Typography>
            {done.selfReview && <Alert severity="warning">You also changed this slate since its last sign-off. The record says so. An auditor may ask for a second reviewer.</Alert>}
            <Typography variant="body2" sx={{ fontFamily: 'ui-monospace, monospace', overflowWrap: 'anywhere' }}>SHA-256 {done.contentHash}</Typography>
            <Typography variant="body2">Anyone can check a copy of the file on its <Link href={done.verifyUrl} target="_blank" rel="noopener">check page</Link>.</Typography>
            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              <Button variant="contained" href={done.downloads['evidence.zip']}>Download evidence bundle</Button>
              <Button href={done.downloads['report.pdf']}>PDF</Button>
            </Stack>
          </Stack>
        ) : (
          <Stack spacing={2} sx={{ pt: 0.5 }}>
            <Typography variant="body2" color="text.secondary">
              You sign off the slate as it is saved now. It is frozen as a version, with your name, the date, your note and a hash anyone can check.
              {current ? ` Revision ${current.revision}.` : ''}
            </Typography>
            {current?.reviewed && <Alert severity="info">This version is already signed off. Signing it off again adds a second review.</Alert>}
            {unnamed && <Alert severity="info">Your profile has no name, so the record says "A Slatebox user". Add your name in your profile first.</Alert>}
            <TextField
              label="Review note"
              required
              multiline
              minRows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              helperText="What you checked, and why this version is right."
              inputProps={{ maxLength: 4000 }}
            />
            <Box>
              <Typography variant="body2" sx={{ mb: 1 }}>Sources (optional): a commit, a pull request, a ticket. Commit links on the slate's notes are added for you.</Typography>
              <Stack spacing={1}>
                {sources.map((value, k) => (
                  <TextField
                    // eslint-disable-next-line react/no-array-index-key
                    key={k}
                    size="small"
                    placeholder="https://"
                    value={value}
                    onChange={(e) => setSources(sources.map((s, i) => (i === k ? e.target.value : s)))}
                    inputProps={{ 'aria-label': `Source ${k + 1}` }}
                  />
                ))}
              </Stack>
              {sources.length < 20 && <Button size="small" startIcon={<Add />} onClick={() => setSources([...sources, ''])} sx={{ mt: 0.5 }}>Add a link</Button>}
            </Box>
            {error && <Alert severity="error">{error}</Alert>}
          </Stack>
        )}
      </DialogContent>
      <DialogActions>
        {done ? <Button onClick={() => onClose(done)}>Done</Button> : (
          <>
            <Button onClick={() => onClose()}>Cancel</Button>
            <Button variant="contained" disabled={busy || !current || note.trim().length < 3} onClick={submit}>Sign off this version</Button>
          </>
        )}
      </DialogActions>
    </Dialog>
  )
}

MarkReviewedDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  shareId: PropTypes.string,
  onClose: PropTypes.func.isRequired,
  onDone: PropTypes.func,
}
