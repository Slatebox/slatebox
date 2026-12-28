// A preview's Keep and Discard over the canvas while Ask Slatebox is out of sight (closed with a preview waiting, or
// covered by the slate settings). Growth tick 26 (2026-12-02): closing Ask Slatebox hid Keep changes while the dashed
// preview stayed on the board, and real guests left with the agent's example waiting. The buttons are the conversation's
// own (WorkshopConversation's hold.actions): nothing is kept without a press of Keep changes.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import { CHECK_INK } from '../ConversationPanel'
import { useAsksToKeep } from '../suggestions/otherKeep.mjs'

// Beside Keep a plain preview says "Keep it, or say what to change."; over the canvas, with
// the conversation out of sight, it says what is there instead. Any other line (saving, a teammate's change, the
// agent's example's question) is the same in both places.
export const PREVIEW_BAR = Object.freeze({
  plain: 'Proposed change on the canvas. It is not kept yet.',
  open: 'Open Ask Slatebox',
  label: 'Proposed change',
})

/** The bar's line: the conversation's own reason, unless that is the line a plain preview has beside Keep. */
export function previewBarReason(reason, writeAgain, example = null) {
  return reason === writeAgain && !example ? PREVIEW_BAR.plain : reason
}

/** At the top of the canvas, in the "not kept yet" amber. `actions`: Keep changes and Discard preview (or Move anyway and Cancel). `check`: what to check on a drawing first; `charged`: that showing it was charged. */
export default function PreviewBar({ reason, actions, example = false, check = '', charged = '', onOpen = null }) {
  useAsksToKeep()
  return <Paper elevation={3} role="group" aria-label={PREVIEW_BAR.label} data-preview-bar="" data-example={example ? '' : undefined}
    sx={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 6, boxSizing: 'border-box',
      width: 'max-content', maxWidth: 'min(640px, calc(100% - 24px))', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1,
      px: 1.5, py: .75, borderRadius: 2, border: 1, borderColor: '#c99a3c', bgcolor: '#fdf1d8', color: '#1f3d33' }}>
    {check && <Typography variant="body2" role="note" data-preview-check="" sx={{ color: CHECK_INK.light, flex: '1 1 100%', overflowWrap: 'anywhere' }}>{check}</Typography>}
    {charged && <Typography variant="body2" role="note" data-preview-charged="" sx={{ flex: '1 1 100%', overflowWrap: 'anywhere' }}>{charged}</Typography>}
    <Typography variant="body2" role="status" sx={{ fontWeight: 600, overflowWrap: 'anywhere', flex: '1 1 220px' }}>{reason}</Typography>
    <Box sx={{ display: 'flex', gap: .5, flexWrap: 'wrap' }}>
      {actions}
      {onOpen && <Button size="small" data-preview-bar-open="" sx={{ textTransform: 'none', color: '#1f3d33' }} onClick={onOpen}>{PREVIEW_BAR.open}</Button>}
    </Box>
  </Paper>
}
