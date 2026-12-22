// In the place of a part that broke or could not be fetched (guarded.jsx): one line, Try again, and Close where it floats.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { unreached } from '../../api/common/unreached.mjs'

export const stoppedLine = (what = 'This part of Slatebox', error = null) => (unreached(error)
  ? `${what} did not load. Check your connection, then try again.`
  : `${what} stopped working. Try again, or reload the page.`)

export default function PartStopped({ what, inside, error, onTryAgain, onClose }) {
  return <Box role="alert" data-part-stopped=""
    sx={{ display: 'flex', alignItems: 'center', gap: 1.5, boxSizing: 'border-box', fontSize: 14, lineHeight: 1.45, color: 'text.primary',
      ...(inside ? { py: 1.5 } : {
        // over a dialog too: what was asked for may have been about to open over one
        position: 'fixed', zIndex: 1500, left: 16, right: 16, bottom: 'calc(var(--sb-canvas-bottom, 0px) + 72px)', mx: 'auto', width: 'fit-content', maxWidth: 480,
        py: 1, px: 2, pr: 1, borderRadius: '12px', border: 1, borderColor: 'divider', bgcolor: 'background.paper', boxShadow: 4,
      }) }}>
    <Box component="span" sx={{ flex: 1, textWrap: 'balance' }}>{stoppedLine(what, error)}</Box>
    <Button size="small" variant="outlined" onClick={onTryAgain} sx={{ flex: 'none' }}>Try again</Button>
    {!inside && <IconButton size="small" aria-label="Close" onClick={onClose} sx={{ flex: 'none', ml: -1 }}><CloseIcon fontSize="small" /></IconButton>}
  </Box>
}
