import React from 'react'
import Link from '@mui/material/Link'
import Typography from '@mui/material/Typography'
import { PRICING_URL } from '../../../../api/common/contact.mjs'
import { usePublicBusinessPrices } from '../../teams/BusinessWall'
import { businessPriceLine } from '../../teams/security/business-gate-model.mjs'

// What Business costs, said before the sheet asks for a sign-in or a team name: the same sentence as the team page
// (businessPriceLine), from Stripe's amounts (business.prices, which anyone may ask). Its two lines are kept while the
// amounts are read, so nothing below moves. With no amount to show it links the pricing page.
export default function BusinessPrice() {
  const prices = usePublicBusinessPrices(true)
  const line = businessPriceLine(prices)
  return (
    <Typography data-business-price="" sx={{ fontSize: 15, fontWeight: 600, lineHeight: 1.45, minHeight: '2.9em', mb: 1.5 }}>
      {line}
      {prices !== undefined && !line && <Link href={PRICING_URL} target="_blank" rel="noopener noreferrer">See what Business costs</Link>}
    </Typography>
  )
}
