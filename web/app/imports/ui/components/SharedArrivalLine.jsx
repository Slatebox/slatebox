// The line someone reads when they open a slate shared with them ("You can view this slate, shared by Ana."), at the top
// of the canvas: never a dialog (canvas-welcome.mjs). Read out once (role status), gone after ARRIVAL_LINE_MS or when its
// close button is pressed; only the chip takes presses, so the canvas around it stays in reach.
import React, { useEffect } from 'react'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { ARRIVAL_LINE_MS } from '../../api/common/canvas-welcome.mjs'

export default function SharedArrivalLine({ line, onDone }) {
  useEffect(() => {
    const timer = setTimeout(() => onDone?.(), ARRIVAL_LINE_MS)
    return () => clearTimeout(timer)
  }, [line])
  if (!line) return null
  return <Box role="status" aria-live="polite" data-shared-arrival=""
    sx={{
      position: 'fixed', zIndex: 1100, top: 'calc(72px + env(safe-area-inset-top))', left: '50%', transform: 'translateX(-50%)',
      display: 'flex', alignItems: 'center', gap: .5, maxWidth: 'calc(100vw - 24px)', width: 'max-content', boxSizing: 'border-box',
      bgcolor: 'background.paper', color: 'text.primary', borderRadius: 999, boxShadow: 3, pl: 2, pr: .5, py: .25, fontSize: 14,
      animation: 'sbArrivalIn .2s ease-out',
      '@keyframes sbArrivalIn': { from: { opacity: 0, transform: 'translate(-50%, -6px)' }, to: { opacity: 1, transform: 'translateX(-50%)' } },
      '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
      '@media print': { display: 'none' },
    }}>
    <span>{line}</span>
    <IconButton size="small" aria-label="Close" onClick={() => onDone?.()} sx={{ width: 36, height: 36 }}><CloseIcon fontSize="small" /></IconButton>
  </Box>
}
