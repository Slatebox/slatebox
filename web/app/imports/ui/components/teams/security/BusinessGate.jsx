/* eslint-disable no-underscore-dangle */
// The notice single sign-on, SCIM and the activity log show when the server has them off for the
// team, with its one action (business-gate-model.mjs). useBusinessAccess reads what the notice needs
// about the person and the team: the edition, whether Business is sold here, whether the team's
// Business has ended or is on, and whether this person may buy it. Get Slatebox Business opens the
// pay sheet over this page (surface 'security'), the price line says what Stripe charges, and a Cloud
// notice links to self-hosting, where the same three are free (growth tick 58).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Alert from '@mui/material/Alert'
import Link from '@mui/material/Link'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../../api/common/constants'
import AuthManager from '../../../../api/common/AuthManager'
import { Organizations } from '../../../../api/common/models'
import { isCloudEdition } from '../../../../api/common/edition.mjs'
import { businessActive } from '../../../../api/business/membership.mjs'
import { paymentsHere } from '../../billing/pay/pay-env'
import { usePaySheet, prefetchPaySheet } from '../../billing/pay/PaySheetHost'
import { reportPrompt, usePromptShown } from '../../billing/report-prompt'
import { BUSINESS_GATE_SURFACE, businessPriceLine, gatePrompt } from './business-gate-model.mjs'

// business.offer once per page view for every notice on it (Sign-in & security shows two): its prices are Stripe's.
let offerAsked = null
function useBusinessOffer(wanted) {
  const [shown, setShown] = React.useState(null)
  React.useEffect(() => {
    let live = true
    if (!wanted) return () => { live = false }
    if (!offerAsked) offerAsked = Meteor.callAsync(CONSTANTS.methods.business.offer).catch(() => { offerAsked = null; return null })
    offerAsked.then((offer) => { if (live) setShown(offer?.onSale ? offer : null) })
    return () => { live = false }
  }, [wanted])
  return shown
}

export function useBusinessAccess() {
  const user = useTracker(() => Meteor.user(), [])
  const business = useTracker(() => Organizations.findOne()?.business ?? null, [])
  const [admin, setAdmin] = React.useState(false)
  const userId = user?._id
  const orgId = user?.orgId
  React.useEffect(() => {
    let live = true
    if (userId && orgId) {
      AuthManager.userHasClaim(userId, [CONSTANTS.claims.admin._id])
        .then((yes) => live && setAdmin(Boolean(yes)))
        .catch(() => live && setAdmin(false))
    }
    return () => { live = false }
  }, [userId, orgId])
  return {
    cloud: isCloudEdition(Meteor.settings),
    billingHere: paymentsHere(),
    lapsed: Boolean(business) && !businessActive({ business }),
    // the surfaces read their setting again once Business turns on (paid from the notice, or elsewhere)
    active: Boolean(business) && businessActive({ business }),
    manager: Boolean(orgId && (user?.isOrgOwner === true || admin)),
  }
}

export default function BusinessGateNotice({ gate = null }) {
  // The paid funnel (growth-funnel business-sso, business-scim, business-log): shown once, and the click on its one action.
  const prompt = gatePrompt(gate)
  usePromptShown(prompt?.moment, Boolean(prompt))
  const { open } = usePaySheet()
  const offer = useBusinessOffer(gate?.action?.kind === 'sheet')
  if (!gate) return null
  const { action } = gate
  const chose = () => { if (prompt) reportPrompt(prompt.moment, 'clicked', prompt.offer) }
  const price = action?.kind === 'sheet' ? businessPriceLine(offer?.prices) : null
  let button = null
  if (action?.kind === 'sheet') {
    const getBusiness = () => { chose(); open({ action: 'business', teamId: offer?.teamId, from: 'team', surface: BUSINESS_GATE_SURFACE, choice: { interval: 'month' } }) }
    button = <Button onClick={getBusiness} onPointerEnter={prefetchPaySheet} variant="contained" size="small" disableElevation data-business-gate-action="sheet">{action.label}</Button>
  } else if (action?.kind === 'href') {
    button = <Button href={action.href} target="_blank" rel="noopener noreferrer" onClick={chose} variant="outlined" size="small" data-business-gate-action="href">{action.label}</Button>
  }
  return (
    <Alert severity="info" data-business-gate={gate.feature} sx={{ '& .MuiAlert-message': { minWidth: 0, width: '100%' } }}>
      <Box sx={{ display: 'grid', gap: 1 }}>
        <Typography variant="body2">{gate.text}</Typography>
        {price && <Typography variant="body2" data-business-gate-price="">{price}</Typography>}
        {button && <Box>{button}</Box>}
        {action?.kind === 'ask' && <Typography variant="body2" sx={{ fontWeight: 600 }} data-business-gate-action="ask">{action.label}</Typography>}
        {gate.selfHost && (
          <Typography variant="body2" sx={{ color: 'text.secondary' }} data-business-gate-selfhost="">
            {gate.selfHost.text}{' '}
            <Link href={gate.selfHost.href} target="_blank" rel="noopener noreferrer">{gate.selfHost.label}</Link>
          </Typography>
        )}
      </Box>
    </Alert>
  )
}
