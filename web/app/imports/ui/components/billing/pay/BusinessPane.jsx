import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Link from '@mui/material/Link'
import CONSTANTS from '../../../../api/common/constants'
import { PRICING_URL } from '../../../../api/common/contact.mjs'
import ChoiceGroup from './ChoiceGroup'
import PayArea from './PayArea'
import { CheckList, SheetBody } from './SheetParts'
import TeamStep from './TeamStep'
import VerifyEmailPanel from '../../teams/VerifyEmailPanel'
import { wallAccount } from '../../teams/business-wall.mjs'
import { VERIFY_WORDS, teamAllows } from '../../teams/team-verify.mjs'
import { businessBrings, businessChoice, businessFine, liveIncluded, moneyIn, proMoveCopy } from './pay-copy.mjs'
import useLiveStatus from './useLiveStatus'

// Get Slatebox Business for the team: month or year at the amounts the server read from Stripe
// (business.offer), times the team's members, then pay. No amount is written in the app.
// One path from Slatebox Pro: a person without a team names one first (TeamStep), and a buyer whose
// own Pro is live chooses to end it with this purchase (on by default): its unused time comes off the
// team's next payment (server/business-billing.mjs moveBuyerPro), so nobody pays twice.
export default function BusinessPane({ state, summary = null, onChoose, onTeam, onClose, pay }) {
  const [offer, setOffer] = useState(null)
  // read again once the person has a team (the team step just made it)
  const teamId = useTracker(() => Meteor.user()?.orgId || null, [])
  // An email not confirmed yet makes its team at once; paying for Business waits for the confirmation, unless Pro is
  // already paid with a card (team-verify.mjs). The panel's Resend and I've verified are the way on.
  const proPaid = Boolean(summary?.proState?.active)
  const canPay = useTracker(() => teamAllows(wallAccount(Meteor.user()), { proActive: proPaid, cloud: Meteor.settings.public?.payments?.cloud === true }).payBusiness, [proPaid])
  useEffect(() => {
    let live = true
    Meteor.callAsync(CONSTANTS.methods.business.offer).then(o => { if (live) setOffer(o) }).catch(err => {
      if (!live) return
      setOffer(err?.error === 'business-no-team' ? { noTeam: true, onSale: false, prices: [], members: 1 } : { onSale: false, prices: [], members: 1 })
    })
    return () => { live = false }
  }, [teamId])
  // Slatebox Live for the team is named where listening to calls is on here (live.status)
  const liveOn = liveIncluded(useLiveStatus())
  const interval = state.choice?.interval === 'year' ? 'year' : 'month'
  const endPro = state.choice?.endPro !== false
  // alone: counting the buyer changes nothing (nobody else is a seat), so the one-member minimum is paid either way
  const alone = Boolean(offer?.pro?.active) && offer?.members === offer?.membersWithYou
  const move = proMoveCopy(offer?.pro, { members: (endPro ? offer?.membersWithYou : offer?.members) || 1, alone })
  const members = (move && endPro ? offer?.membersWithYou : offer?.members) || 1
  const price = offer?.prices?.find(p => p.interval === interval) || null
  const choice = businessChoice(price, members)
  const busy = state.stage === 'confirming'
  const pricing = <Link href={offer?.pricingUrl || PRICING_URL} target="_blank" rel="noopener noreferrer">See pricing</Link>

  const before = (
    <>
      {offer?.onSale && (
        <ChoiceGroup
          label="How often"
          value={interval}
          disabled={busy}
          columns={2}
          onChange={v => onChoose({ ...state.choice, interval: v })}
          options={offer.prices.map(p => {
            const c = businessChoice(p, members)
            return {
              value: p.interval,
              render: (
                <>
                  <Box component="b" sx={{ display: 'block', fontSize: 15 }}>{p.interval === 'year' ? 'Yearly' : 'Monthly'}</Box>
                  <Box component="span" sx={{ display: 'block', fontSize: 13 }}>{c.label}</Box>
                  <Box component="span" sx={{ fontSize: 13, color: 'text.secondary' }}>{c.sub}</Box>
                </>
              ),
            }
          })}
        />
      )}
      {move && (
        <Box sx={{ mb: 2 }} data-business-end-pro={endPro ? 'on' : 'off'}>
          <FormControlLabel
            control={<Checkbox checked={endPro} disabled={busy} onChange={e => onChoose({ ...state.choice, interval, endPro: e.target.checked })} slotProps={{
              input: { 'data-business-end-pro-box': '' }
            }} />}
            label={<Box component="b" sx={{ fontSize: 14 }}>{move.label}</Box>}
          />
          <Box sx={{ fontSize: 13, color: 'text.secondary', ml: 4 }} data-business-pro-credit={offer?.pro?.creditCents ?? ''}>
            {endPro ? move.on : move.off} {move.today}
          </Box>
        </Box>
      )}
      <CheckList rows={businessBrings({ live: liveOn })} />
      <Box sx={{ fontSize: 13, color: 'text.secondary', mb: 2 }}>
        Everyone in your team is included. {pricing}
      </Box>
    </>
  )

  // no team yet: name one here, then the choice (the session is asked for again)
  if (offer?.noTeam) return <TeamStep onMade={onTeam} onClose={onClose} />

  if (!canPay) {
    return (
      <SheetBody>
        <Box data-business-verify="">
          <VerifyEmailPanel lead={VERIFY_WORDS.business} />
        </Box>
      </SheetBody>
    )
  }

  // the server read no usable price (not on sale here): nothing to pay; the team page says Talk to us
  if (offer && !offer.onSale) {
    return (
      <SheetBody>
        <Box sx={{ fontSize: 14, mb: 2 }}>
          Slatebox Business is not sold in the app here.{' '}
          <Link href={offer.contactUrl} target="_blank" rel="noopener noreferrer">Talk to us about Business</Link>
        </Box>
      </SheetBody>
    )
  }

  const lines = checkout => {
    if (!checkout) return { rows: [{ label: choice?.line || 'Slatebox Business', value: choice ? moneyIn(choice.totalCents, price.currency) : null }, { label: 'Tax', value: null, muted: true }], today: null }
    const taxReady = checkout.tax?.status === 'ready'
    return {
      rows: [
        { label: choice?.line || 'Slatebox Business', value: checkout.total.subtotal.amount },
        { label: 'Tax', value: taxReady ? checkout.total.taxExclusive.amount : <Box component="span" className="taxnote" sx={{ fontSize: 12.5 }}>Added once you enter your country and ZIP</Box>, muted: true },
      ],
      today: taxReady ? checkout.total.total.amount : `${checkout.total.subtotal.amount} + tax`,
    }
  }
  const payLabel = checkout => {
    if (!checkout) return choice ? `Pay ${moneyIn(choice.totalCents, price.currency)} + tax` : 'Pay'
    return checkout.tax?.status === 'ready' ? `Pay ${checkout.total.total.amount}` : `Pay ${checkout.total.subtotal.amount} + tax`
  }
  const hostedLabel = choice ? `Pay ${moneyIn(choice.totalCents, price.currency)} + tax` : 'Pay'
  const hostedRows = choice ? [{ label: choice.line, value: moneyIn(choice.totalCents, price.currency) }, { label: 'Tax', value: 'Where applicable', muted: true }] : null
  return <PayArea state={state} pay={pay} before={before} lines={lines} payLabel={payLabel} hostedLabel={hostedLabel} hostedRows={hostedRows} fine={businessFine(interval)} />
}
