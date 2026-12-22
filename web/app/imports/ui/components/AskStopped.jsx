// In Ask Slatebox's place when it broke (common/Beside.jsx): the slate beside it goes on. As wide as the panel, so the
// canvas keeps its size (ConversationPanel.jsx).
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { unreached } from '../../api/common/unreached.mjs'

export default function AskStopped({ error, onTryAgain, onClose }) {
  return <Paper component="aside" square elevation={3} aria-label="Ask Slatebox" data-ask-stopped=""
    sx={{ position: 'relative', zIndex: 1200, flexShrink: 0, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', borderTop: 1, borderColor: 'divider',
      '@media (min-width:1000px)': { width: 344, borderTop: 0 } }}>
    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, px: 2.5, pt: 1.5, '@media (min-width:1000px)': { pt: 2.5 } }}>
      <Typography component="h2" variant="h6">Ask Slatebox</Typography>
      <IconButton aria-label="Close Ask Slatebox" onClick={onClose} sx={{ mr: -1 }}><CloseIcon /></IconButton>
    </Box>
    <Box sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, px: 2.5, py: 3, textAlign: 'center' }}>
      <Typography role="alert" sx={{ textWrap: 'balance' }}>{unreached(error)
        ? 'Ask Slatebox did not load. Check your connection, then try again.' : 'Ask Slatebox stopped working. Your slate is still open.'}</Typography>
      <Button variant="contained" disableElevation onClick={onTryAgain}>Try again</Button>
    </Box>
  </Paper>
}
