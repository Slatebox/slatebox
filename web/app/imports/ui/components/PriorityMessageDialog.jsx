// A priority message's dialog (MessageListener.jsx; which messages: priority-messages.mjs). Its own chunk: loaded the
// first time a priority message arrives, never in a page's first load.
// Balanced (owner 2026-12-17, "ensure all cards are well balanced"): the same padding on every side; the close X
// inline on the title's line, its glyph as far in from the right as the words are from the left; title, words and
// actions on one left edge, the actions in one row, the main one first. Marks for a balance check: data-sb-card,
// data-sb-card-close, data-sb-card-actions.
import React from 'react'
import Dialog from '@mui/material/Dialog'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { priorityDialog } from '../../api/common/priority-messages.mjs'

const PAD = 24 // every side
const LINE = 28 // the title's line
const CLOSE = 40 // the close button: a real target around a 20 px glyph
const HANG = (CLOSE - 20) / 2 // how far the button's own room hangs into the padding

// The card's own padding and shape: the dialog's Paper and Admin › Messages' preview use the same one.
export const CARD_SX = Object.freeze({ p: `${PAD}px`, width: 'calc(100% - 32px)', maxWidth: 480, borderRadius: '12px', boxSizing: 'border-box' })

/**
 * What the card holds (title line with the X, words, actions), for the dialog and for a preview (preview: the buttons
 * do nothing and take no focus, so the admin page around it stays usable).
 */
export function PriorityMessageCard({ message, onClose, preview = false }) {
  const { title, text, url } = priorityDialog(message)
  const titleId = `priority-message-title-${message._id}`
  const textId = `priority-message-text-${message._id}`
  const press = (to) => () => { if (!preview) onClose(to) }
  const focus = !preview
  return (
    <>
      <Box data-sb-card-head="" sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
        <Typography id={titleId} component="h2" variant="h6" sx={{ flex: '1 1 auto', minWidth: 0, lineHeight: `${LINE}px`, fontWeight: 650, overflowWrap: 'anywhere' }}>
          {title}
        </Typography>
        <IconButton
          aria-label="Close"
          data-sb-card-close=""
          onClick={press(null)}
          tabIndex={preview ? -1 : undefined}
          sx={{ flexShrink: 0, width: CLOSE, height: CLOSE, p: `${HANG}px`, mt: `${-(CLOSE - LINE) / 2}px`, mb: `${-(CLOSE - LINE) / 2}px`, mr: `${-HANG}px` }}
        >
          <CloseIcon sx={{ fontSize: 20 }} />
        </IconButton>
      </Box>
      <Typography id={textId} variant="body1" sx={{ mt: 1, color: 'text.secondary', whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>
        {text}
      </Typography>
      <Box data-sb-card-actions="" sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1, mt: 3 }}>
        {url ? (
          <>
            <Button variant="contained" disableElevation autoFocus={focus} tabIndex={preview ? -1 : undefined} onClick={press(url)}>Open</Button>
            <Button tabIndex={preview ? -1 : undefined} onClick={press(null)}>Not now</Button>
          </>
        ) : (
          <Button variant="contained" disableElevation autoFocus={focus} tabIndex={preview ? -1 : undefined} onClick={press(null)}>OK</Button>
        )}
      </Box>
    </>
  )
}

export default function PriorityMessageDialog({ message, onClose }) {
  return (
    <Dialog
      open
      onClose={() => onClose(null)}
      aria-labelledby={`priority-message-title-${message._id}`}
      aria-describedby={`priority-message-text-${message._id}`}
      data-testid="priority-message"
      PaperProps={{ 'data-sb-card': 'priority-message', sx: { ...CARD_SX, m: 2 } }}
    >
      <PriorityMessageCard message={message} onClose={onClose} />
    </Dialog>
  )
}
