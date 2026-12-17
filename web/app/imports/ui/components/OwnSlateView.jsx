// "Make your own slate" as drawn (own-slate-step.mjs; the canvas's logic is OwnSlateCard.jsx): a small card in the corner
// dock with one link to the start page and Not now. Escape puts it away too.
import React from 'react'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import BalancedCard from './cards/BalancedCard'
import { OWN_SLATE_HREF, OWN_SLATE_WORDS } from '../../api/common/own-slate-step.mjs'

const big = { textTransform: 'none', fontWeight: 600, minHeight: 44, justifyContent: 'center' }

export default function OwnSlateView({ armed = false, phone = false, onGo = null, onDismiss = null, cardRef = null }) {
  // a BalancedCard (card-tokens.mjs): the X inline on the title's first line, the same padding on every side
  return (
    <BalancedCard ref={cardRef} kind="own-slate" role="region" aria-label={OWN_SLATE_WORDS.label} data-own-slate-card=""
      data-own-slate-armed={armed ? '' : undefined}
      onKeyDown={(event) => { if (event.key === 'Escape') onDismiss?.(event) }}
      title={<Typography component="h2" sx={{ font: 'inherit' }}>{OWN_SLATE_WORDS.title}</Typography>}
      onClose={onDismiss} closeLabel={OWN_SLATE_WORDS.dismiss} closeProps={{ 'data-own-slate-dismiss': '' }}
      actions={<Button variant="contained" fullWidth component="a" href={OWN_SLATE_HREF} data-own-slate-go="" onClick={onGo} sx={big}>
        {OWN_SLATE_WORDS.go}
      </Button>}
      sx={{
        width: phone ? 'calc(100vw - 32px)' : 320, maxWidth: 'min(100%, calc(100vw - 16px))',
        // no press lands until it is armed: a click aimed at the board as it slid in
        pointerEvents: armed ? 'auto' : 'none',
        animation: 'sbOwnSlateIn .22s ease-out',
        '@keyframes sbOwnSlateIn': { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } },
        '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
        '@media print': { display: 'none' },
      }}>
      {OWN_SLATE_WORDS.body}
    </BalancedCard>
  )
}
