import React from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { TileArt } from './EmptyState'

/** A blank slate's picture on its card: the mark's outlines, waiting, on a quiet dotted ground. */
export default function BlankPicture() {
  return (
    <Box data-blank-slate="" sx={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 1.5, bgcolor: 'action.hover',
      backgroundImage: (theme) => `radial-gradient(${theme.palette.divider} 1px, transparent 1px)`, backgroundSize: '16px 16px' }}>
      <TileArt variant="empty" size={84} />
      <Typography variant="body2" sx={{ color: 'text.secondary' }}>Nothing on it yet</Typography>
    </Box>
  )
}
