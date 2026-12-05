// The Business offer before an account or a team exists (business-wall.mjs, growth tick 64): on the team page a
// "Get Slatebox Business" link opens (/team?pay=business) and on the sign-in page it opens for someone signed out
// (/login?pay=business). The price is Stripe's, read with business.prices (anyone may ask it).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import { paymentsHere } from '../billing/pay/pay-env'
import useLiveStatus from '../billing/pay/useLiveStatus'
import { liveIncluded } from '../billing/pay/pay-copy.mjs'
import { CheckList } from '../billing/pay/SheetParts'
import { businessWall } from './business-wall.mjs'

// business.prices once a page view: undefined while asked, then its prices or null
let pricesAsked = null
export function usePublicBusinessPrices(wanted) {
  const [prices, setPrices] = React.useState(undefined)
  React.useEffect(() => {
    let live = true
    if (!wanted) return () => { live = false }
    if (!pricesAsked) pricesAsked = Meteor.callAsync(CONSTANTS.methods.business.prices).catch(() => { pricesAsked = null; return null })
    pricesAsked.then((answer) => { if (live) setPrices(answer?.prices ?? null) })
    return () => { live = false }
  }, [wanted])
  return prices
}

/** The wall's words for this page, or null (no ?pay=business, or nothing sold here). */
export function useBusinessWall({ pay, plan, account }) {
  const wanted = pay === 'business' && paymentsHere()
  const prices = usePublicBusinessPrices(wanted)
  const liveOn = liveIncluded(useLiveStatus(wanted))
  return wanted ? businessWall({ pay, plan, here: true, account, prices, live: liveOn }) : null
}

/**
 * onAction: what the action button does (the registration or verification dialog). compact: the sign-in page's card
 * (the plan and price only, with the next step). titled: false where the page's own heading is the wall's title, and
 * its next step the page's subtitle.
 */
export default function BusinessWall({ wall, onAction = null, compact = false, titled = true }) {
  if (!wall) return null
  return (
    <Box data-business-wall="" sx={(theme) => ({ bgcolor: 'shell.surface', border: '1px solid', borderColor: 'shell.border', borderRadius: '14px',
      p: compact ? 1.75 : 2.25, textAlign: 'left', ...theme.applyStyles('dark', { bgcolor: 'background.paper' }) })}>
      {!compact && titled && <Typography component="h2" sx={{ fontWeight: 700, fontSize: 18, mb: 0.75 }}>{wall.title}</Typography>}
      {wall.picked && <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }} data-business-wall-picked="">{wall.picked}</Typography>}
      {wall.price && <Typography variant="body2" sx={{ mb: 1.25 }} data-business-wall-price="">{wall.price}</Typography>}
      {wall.noPrice && (
        <Typography variant="body2" sx={{ mb: 1.25 }} data-business-wall-price="">
          <Link href={wall.noPrice.href} target="_blank" rel="noopener noreferrer">{wall.noPrice.text}</Link>
        </Typography>
      )}
      {!compact && <CheckList rows={wall.brings.map((text) => ({ text }))} />}
      {(titled || compact) && <Typography variant="body2" sx={{ mb: wall.action ? 1.5 : 1 }} data-business-wall-next="">{wall.next}</Typography>}
      {wall.action && onAction && (
        <Box sx={{ display: 'grid', gap: 0.75, justifyItems: 'start', mb: 1.5 }}>
          <Button variant="contained" disableElevation onClick={onAction} data-business-wall-action={wall.action.kind}>{wall.action.label}</Button>
          {wall.keep && <Typography variant="caption" sx={{ color: 'text.secondary' }}>{wall.keep}</Typography>}
        </Box>
      )}
      <Typography variant="body2" sx={{ color: 'text.secondary' }} data-business-wall-selfhost="">
        {wall.selfHost.text}{' '}
        <Link href={wall.selfHost.href} target="_blank" rel="noopener noreferrer">{wall.selfHost.label}</Link>
      </Typography>
    </Box>
  )
}
