// Import a diagram (the slate menu): a draw.io, Visio or Lucid file becomes a new private slate
// (attestations.importDiagram), its shapes where they were drawn. With "Mark as reviewed", the new
// slate is signed off at once (slates.attest), and the record names the file and its hash.
import React, { useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { useNavigate } from 'react-router-dom'
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, IconButton, Stack, TextField, Typography } from '@mui/material'
import Close from '@mui/icons-material/Close'
import UploadFile from '@mui/icons-material/UploadFile'

const MAX_BYTES = 5 * 1024 * 1024

function base64(buffer) {
  const bytes = new Uint8Array(buffer)
  let text = ''
  for (let i = 0; i < bytes.length; i += 0x8000) text += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(text)
}

export default function ImportDiagramDialog({ open, onClose }) {
  const navigate = useNavigate()
  const [file, setFile] = useState(null)
  const [review, setReview] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const close = () => {
    setFile(null)
    setReview(false)
    setNote('')
    setError('')
    onClose()
  }

  async function submit() {
    if (!file) return
    if (file.size > MAX_BYTES) {
      setError('The file is larger than 5 MB.')
      return
    }
    setBusy(true)
    setError('')
    try {
      const data = base64(await file.arrayBuffer())
      const made = await Meteor.callAsync('attestations.importDiagram', { fileName: file.name, data })
      if (review) await Meteor.callAsync('slates.attest', { shareId: made.shareId, note })
      close()
      navigate(`/canvas/${made.shareId}`)
    } catch (e) {
      setError(e.reason || e.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth aria-labelledby="import-diagram-title">
      <DialogTitle id="import-diagram-title" sx={{ pr: 6 }}>
        Import a diagram
        <IconButton aria-label="Close" onClick={close} sx={{ position: 'absolute', right: 8, top: 8 }}><Close /></IconButton>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          <Typography variant="body2" color="text.secondary">
            A draw.io (.drawio, .xml), Visio (.vsdx) or Lucid file becomes a new private slate you can edit and sign off. From Lucid, export as Visio (.vsdx) to keep where shapes were, or as CSV.
          </Typography>
          <Button component="label" variant="outlined" startIcon={<UploadFile />}>
            {file ? file.name : 'Choose a file'}
            <input hidden type="file" accept=".drawio,.xml,.vsdx,.csv" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          </Button>
          <FormControlLabel control={<Checkbox checked={review} onChange={(e) => setReview(e.target.checked)} />} label="Mark as reviewed after the import" />
          {review && (
            <TextField label="Review note" required multiline minRows={3} value={note} onChange={(e) => setNote(e.target.value)} helperText="What you checked, and why this diagram is right." inputProps={{ maxLength: 4000 }} />
          )}
          {error && <Alert severity="error">{error}</Alert>}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close}>Cancel</Button>
        <Button variant="contained" disabled={busy || !file || (review && note.trim().length < 3)} onClick={submit}>{review ? 'Import and sign off' : 'Import'}</Button>
      </DialogActions>
    </Dialog>
  )
}

ImportDiagramDialog.propTypes = { open: PropTypes.bool.isRequired, onClose: PropTypes.func.isRequired }
