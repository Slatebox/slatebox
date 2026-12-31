import React from 'react'
import Dialog from '@mui/material/Dialog'
import DialogTitle from '@mui/material/DialogTitle'
import DialogContent from '@mui/material/DialogContent'
import DialogContentText from '@mui/material/DialogContentText'
import DialogActions from '@mui/material/DialogActions'
import Button from '@mui/material/Button'

/** What somebody said may be published as it stands, until something of it changes: asked once for the same state. */
export const publishedAnyway = new Set()

/** Before a design is published that still holds a stand-in or an empty photo place: nothing is held back. asks: { say, seen }, or null for nothing to ask. */
export default function Unfinished({ asks, onGo, onPublish, onClose }) {
  const said = React.useRef(asks)
  if (asks) said.current = asks // (still read while the dialog closes)
  return <Dialog open={Boolean(asks)} onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="unfinished-title" aria-describedby="unfinished-text" data-unfinished="publish">
    <DialogTitle id="unfinished-title" sx={{ overflowWrap: 'anywhere' }}>{said.current?.say}</DialogTitle>
    <DialogContent><DialogContentText id="unfinished-text">{said.current?.seen}</DialogContentText></DialogContent>
    <DialogActions sx={{ px: 3, pb: 2 }}>
      <Button onClick={onGo} data-unfinished-go="">Go to it</Button>
      <Button variant="contained" disableElevation onClick={onPublish} data-unfinished-anyway="">Publish anyway</Button>
    </DialogActions>
  </Dialog>
}
