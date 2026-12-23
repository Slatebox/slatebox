import React from 'react'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'

// Shown before any camera turns on in a voice call: one camera makes the whole call video.
// already: somebody else's camera has done that while the question stood open.
// Only a metered server speaks of included calls (Pro credits, or the free amount where Pro is not needed).
export default function CameraWarning({ open, already = false, starterName, metered, onConfirm, onCancel }) {
  return (
    <Dialog open={open} onClose={onCancel} maxWidth="xs">
      <DialogTitle>Turn on your camera?</DialogTitle>
      <DialogContent>
        <Typography>
          {already ? 'This is a video call now. Everyone in it will see you.' : metered ? `A camera makes this a video call for everyone, which uses more of ${starterName}'s included calls.` : 'A camera makes this a video call for everyone.'}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onCancel}>{already ? 'Not now' : 'Keep voice'}</Button>
        <Button variant="contained" onClick={onConfirm}>Turn on camera</Button>
      </DialogActions>
    </Dialog>
  )
}
