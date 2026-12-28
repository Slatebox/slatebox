import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import { shownPaste } from '../../api/common/pasted.mjs'
import { WORDS_MAX, fitsWords } from '../../api/common/words-limit.mjs'

/** A long paste, to read whole before it is sent. onWords: it goes into the message box as the person's own words instead, where it fits. */
export default function PastedText({ name, text, onClose, onWords = null }) {
  return <Dialog open onClose={onClose} fullWidth maxWidth="md" aria-labelledby="pasted-text-name">
    <DialogTitle id="pasted-text-name">{shownPaste(name)}</DialogTitle>
    <DialogContent dividers sx={{ p: 0 }}>
      <Box component="pre" tabIndex={0} data-pasted-text="" sx={{ m: 0, p: { xs: 2, sm: 3 }, fontFamily: 'monospace', fontSize: 13, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</Box>
    </DialogContent>
    <DialogActions sx={{ px: 2, py: 1.5, flexWrap: 'wrap', gap: 1 }}>
      {onWords && fitsWords(text.trim(), WORDS_MAX) && <Button onClick={onWords}>Use it as my message</Button>}
      <Button variant="contained" disableElevation onClick={onClose} autoFocus sx={{ ml: 'auto' }}>Close</Button>
    </DialogActions>
  </Dialog>
}
