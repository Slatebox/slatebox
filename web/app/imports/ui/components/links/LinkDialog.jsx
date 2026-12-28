// The slate's link for anyone, in a window of its own: Copy link in the Export window opens it (wants: 'png' or 'svg').
import React from 'react'
import Dialog from '@mui/material/Dialog'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { LINK_CARD_WORDS } from '../../../api/common/shared-links/link-view.mjs'
import LinkForAnyone from './LinkForAnyone'

export default function LinkDialog({ wants, onClose, ...link }) {
  return (
    <Dialog open={Boolean(wants)} onClose={onClose} fullWidth maxWidth="sm" aria-labelledby="sb-link-title">
      <DialogTitle id="sb-link-title" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
        {LINK_CARD_WORDS.title}
        <IconButton aria-label="Close" onClick={onClose} sx={{ mr: -1 }}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent>{wants && <LinkForAnyone {...link} wants={wants} />}</DialogContent>
    </Dialog>
  )
}
