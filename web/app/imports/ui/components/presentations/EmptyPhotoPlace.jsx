import React from 'react'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'

/** Before a design is published with a photo place that is still empty: said once for each press, and nothing is held back. words: which place, or '' for none. */
export default function EmptyPhotoPlace({ words, onGo, onPublish, onClose }) {
  const said = React.useRef(words)
  if (words) said.current = words // (still read while the dialog closes)
  return <Dialog open={Boolean(words)} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="empty-photo-title" aria-describedby="empty-photo-text" data-empty-photo="publish">
    <DialogTitle id="empty-photo-title">{said.current}</DialogTitle>
    <DialogContent><DialogContentText id="empty-photo-text">Visitors see a plain area there.</DialogContentText></DialogContent>
    <DialogActions sx={{ px: 3, pb: 2 }}>
      <Button onClick={onGo} data-empty-photo-go="">Go to it</Button>
      <Button variant="contained" disableElevation onClick={onPublish} data-empty-photo-anyway="">Publish anyway</Button>
    </DialogActions>
  </Dialog>
}
