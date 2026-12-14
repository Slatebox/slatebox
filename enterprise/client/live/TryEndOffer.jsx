// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The ended Listening bar's way on once a free account's one listening try ran out during a call (growth tick 45,
// gate-model.mjs tryEndOffer). Before, the bar said the try was used and offered only Close: the next step was three
// clicks away and never said what Pro costs. Now, right under that sentence: Pro's price in plain words, and one click.
// Get Slatebox Pro opens the pay sheet here, over the slate the agent just built (surface 'live'), not on another page;
// a team owner or admin gets Get Slatebox Business (Team settings), a member told to ask an admin gets those words and
// Pro for themselves. Close stays, and nothing is charged until the person pays in the sheet with their own click.
// Counted as the paid funnel's live-try-end moment: shown while it is on screen, and the offer chosen.
import React from 'react'
import { Link } from '/imports/ui/router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { prefetchPaySheet, usePaySheet } from '/imports/ui/components/billing/pay/PaySheetHost'
import { paymentsHere } from '/imports/ui/components/billing/pay/pay-env.js'
import { reportPrompt, usePromptShown } from '/imports/ui/components/billing/report-prompt.js'
import { PRO_SHEET_PATH, liveOffer } from './gate-model.mjs'

export const TRY_END_MOMENT = 'live-try-end'

function OfferAction({ action, variant, openPro }) {
  if (!action) return null
  const offer = liveOffer(action)
  const chose = () => { if (offer) reportPrompt(TRY_END_MOMENT, 'clicked', offer) }
  // the sheet in place where in-app payments are on; else the Pro link as the notice has always had it (no dead button)
  if (action.kind === 'link' && action.to === PRO_SHEET_PATH && paymentsHere()) {
    return <Button size="small" variant={variant} data-live-try-end-action="pro" onPointerEnter={prefetchPaySheet} onClick={() => { chose(); openPro() }}>{action.label}</Button>
  }
  if (action.kind === 'link') return <Button component={Link} to={action.to} size="small" variant={variant} data-live-try-end-action={offer || ''} onClick={chose}>{action.label}</Button>
  if (action.kind === 'href') return <Button component="a" href={action.href} target="_blank" rel="noopener noreferrer" size="small" variant={variant} data-live-try-end-action={offer || ''} onClick={chose}>{action.label}</Button>
  return <Typography variant="body2">{action.label}</Typography>
}

/** offer: tryEndOffer's notice (never null here). */
export default function TryEndOffer({ offer }) {
  const { open } = usePaySheet()
  usePromptShown(TRY_END_MOMENT, Boolean(offer))
  if (!offer) return null
  const openPro = () => open({ action: 'pro', from: 'live', surface: 'live' })
  return (
    <Box sx={{ display: 'grid', gap: 0.75, justifyItems: 'start' }} data-live-try-end="">
      {offer.price && <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>{offer.price}</Typography>}
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
        <OfferAction action={offer.action} variant="contained" openPro={openPro} />
        <OfferAction action={offer.more} variant="outlined" openPro={openPro} />
      </Box>
    </Box>
  );
}
