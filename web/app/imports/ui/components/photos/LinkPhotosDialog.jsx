// The slate menu's "Photos by link": the same panel as in Ask Slatebox (LinkPhotos.jsx), in a window of its own.
import React from 'react'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import LinkPhotos from './LinkPhotos'

export default function LinkPhotosDialog({ shareId, onClose }) {
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby="link-photos-title">
      <DialogTitle id="link-photos-title" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, py: 1, pr: 1 }}>
        Photos by link
        <IconButton aria-label="Close" sx={{ width: 44, height: 44 }} onClick={onClose}><CloseIcon fontSize="small" /></IconButton>
      </DialogTitle>
      <DialogContent><LinkPhotos shareId={shareId} /></DialogContent>
    </Dialog>
  )
}
