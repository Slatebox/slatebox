import React, { useEffect, useRef } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { SheetBody, SheetFooter } from './SheetParts'
import VerifyEmailPanel from '../../teams/VerifyEmailPanel'
import { VERIFY_WORDS } from '../../teams/team-verify.mjs'

// The server refused the payment only because the email is not confirmed yet (business.checkout or a top-up said
// 'unverified', teams/team-verify.mjs; sheet-machine.mjs awaitsVerification). Not the blocked pane's dead end: the
// verify panel's Resend and I've verified, and once the account reads confirmed (I've verified, or the link opened in
// another tab: the flag is reactive) the same payment is asked for again here, without reopening the sheet.
export default function VerifyStep({ action, onVerified, onClose }) {
  const verified = useTracker(() => Meteor.user()?.emails?.[0]?.verified === true, [])
  // I've verified (or Resend) that finds the address confirmed goes on at once, and so does a confirmation that lands
  // while this step is shown. An account that already reads confirmed here (the server's copy was behind) goes on with
  // a button, so two copies that disagree never loop.
  const confirmedAtStart = useRef(verified)
  const went = useRef(false)
  const goOn = () => {
    if (went.current) return
    went.current = true
    onVerified()
  }
  useEffect(() => { if (verified && !confirmedAtStart.current) goOn() }, [verified])
  const business = action === 'business'
  return (
    <>
      <SheetBody>
        <Box data-pay-verify="" {...(business && { 'data-business-verify': '' })}>
          {confirmedAtStart.current
            ? <Typography variant="body2">{VERIFY_WORDS.done}</Typography>
            : <VerifyEmailPanel lead={business ? VERIFY_WORDS.business : VERIFY_WORDS.pay} onConfirmed={goOn} />}
        </Box>
      </SheetBody>
      <SheetFooter>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
          <Button variant="text" onClick={onClose}>Close</Button>
          {confirmedAtStart.current && <Button variant="contained" onClick={onVerified} data-pay-verify-continue="">Go on to payment</Button>}
        </Box>
      </SheetFooter>
    </>
  )
}
