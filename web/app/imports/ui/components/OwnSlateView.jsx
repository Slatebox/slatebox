// "Make your own slate" as drawn (own-slate-step.mjs; the canvas's logic is OwnSlateCard.jsx): a small card in the corner
// dock with one link to the start page and Not now. Escape puts it away too.
import React from 'react'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { OWN_SLATE_HREF, OWN_SLATE_WORDS } from '../../api/common/own-slate-step.mjs'

const big = { textTransform: 'none', fontWeight: 600, minHeight: 44, justifyContent: 'center' }

export default function OwnSlateView({ armed = false, phone = false, onGo = null, onDismiss = null, cardRef = null }) {
  return (
    <Paper ref={cardRef} elevation={6} role="region" aria-label={OWN_SLATE_WORDS.label} data-own-slate-card=""
      data-own-slate-armed={armed ? '' : undefined}
      onKeyDown={(event) => { if (event.key === 'Escape') onDismiss?.(event) }}
      sx={{
        position: 'relative', width: phone ? 'calc(100vw - 32px)' : 320, maxWidth: 'min(100%, calc(100vw - 16px))',
        p: 2, pr: 5, borderRadius: 2, borderLeft: 4, borderColor: 'primary.main', boxSizing: 'border-box',
        // no press lands until it is armed: a click aimed at the board as it slid in
        pointerEvents: armed ? 'auto' : 'none',
        animation: 'sbOwnSlateIn .22s ease-out',
        '@keyframes sbOwnSlateIn': { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } },
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        '@media print': { display: 'none' },
      }}>
      <IconButton size="small" aria-label={OWN_SLATE_WORDS.dismiss} data-own-slate-dismiss="" onClick={onDismiss}
        sx={{ position: 'absolute', top: 4, right: 4, width: 36, height: 36 }}>
        <CloseIcon fontSize="small" />
      </IconButton>
      <Typography variant="subtitle1" component="h2" sx={{ fontWeight: 700, lineHeight: 1.3 }}>{OWN_SLATE_WORDS.title}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: .5 }}>{OWN_SLATE_WORDS.body}</Typography>
      <Button variant="contained" fullWidth component="a" href={OWN_SLATE_HREF} data-own-slate-go="" onClick={onGo} sx={{ ...big, mt: 1.5 }}>
        {OWN_SLATE_WORDS.go}
      </Button>
    </Paper>
  )
}
