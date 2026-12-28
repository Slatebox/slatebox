import React, { useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import Link from '@mui/material/Link'
import CONSTANTS from '../../../api/common/constants'
import { BUSINESS } from '../../../api/business/catalog.mjs'
import { BILLING_CONTACT_URL, PRICING_URL } from '../../../api/common/contact.mjs'
import { AccountActions, AccountNote, AccountSection, FinePrint, SPACE } from '../../common/AccountLayout'
import { prefetchPaySheet, usePaySheet } from './pay/PaySheetHost'
import { billingDate, proStatusText } from './billing-date.mjs'
import { proBuyRefusal, proHeld, proPane, proPaused } from '../../../api/pro/buy-rule.mjs'
import { proPriceWords, proPricesInWords } from '../../../api/pro/prices.mjs'
import { businessMoveLabel, creditsSentence } from './pay/pay-copy.mjs'

const noop = () => {}

// Profile → Credits → Slatebox Pro: one optional personal subscription on Slatebox Cloud, monthly
// or yearly, that includes the agent and calls each month (summary.credits: the meter's own numbers in
// plain words). Get it, and manage it (card, monthly or yearly, stop renewing, receipts), in the
// in-app pay sheet (billing/pay), and see when it renews or ends. For a team, Slatebox Business in
// the same sheet: one path from here, a team named in the sheet if there is none yet, and live Pro
// ended with the purchase so its unused time comes off the team's next payment (BusinessPane).
export default function ProPanel({ summary, onChange = noop }) {
  const { open } = usePaySheet()
  const pro = summary.proState

  // a subscription that looks out of date (a missed webhook) is read again from Stripe
  useEffect(() => {
    if (summary.proStale) Meteor.callAsync(CONSTANTS.methods.pro.refresh).then(changed => { if (changed) onChange?.() }).catch(() => {})
  }, [summary.proStale])

  // The return from a payment that left the page (?pro=cs_…) opens the pay sheet's Welcome
  // (billing/pay/PaySheetHost.jsx), which confirms it with the server and refreshes the summary.

  // the pay sheet: month or year chosen here is chosen there; Your Pro, or the card when its last payment failed
  const getPro = interval => open({ action: 'pro', choice: { interval } })
  // Business for a team, on the same interval as the person's Pro; their live Pro ends with it unless they untick it
  const getBusiness = () => open({ action: 'business', teamId: summary.teamId, choice: { interval: pro?.interval === 'year' ? 'year' : 'month', endPro: true } })
  const manage = () => open({ action: proPane(pro) })

  // the same date the pay sheet's Your Pro shows (billing-date.mjs)
  const status = proStatusText(pro)

  const holding = proHeld(pro)
  // held but not on, and no card of theirs to fix: the words above say why, and a person can sort it out
  const paused = proPaused(pro)
  // Pro that Business would end and pay back (business.checkout's endPro)
  const ending = Boolean(pro && !paused && (pro.active || pro.pastDue))
  // the server's own rule for its checkout: an email not confirmed yet is no reason to hide the buttons
  const mayBuy = proBuyRefusal({ held: holding, onSale: summary.proAvailable === true, educator: Boolean(summary.education) }) === null
  let manageLabel = 'Pro invoices'
  if (paused) manageLabel = 'Your Pro (card, receipts)'
  else if (pro?.pastDue) manageLabel = 'Update your card'
  else if (holding) manageLabel = 'Your Pro (card, monthly or yearly, renewal, receipts)'
  return (
    <AccountSection title="Slatebox Pro">
      {status && (
        <Typography data-pro-status="">
          {status}{paused && <>{' '}<Link href={BILLING_CONTACT_URL} target="_blank" rel="noopener noreferrer">Contact us about it</Link>.</>}
        </Typography>
      )}
      {summary.education && (
        <Typography data-education-pro="">
          Free Slatebox Pro for educators{summary.educationRenewsBy ? `, renews ${billingDate(summary.educationRenewsBy)}` : ''}.
        </Typography>
      )}
      {!holding && !summary.education && (
        <Typography>
          Slatebox is free. Pro is {proPricesInWords()} (two months free), plus tax where applicable, for you alone, and includes Slatebox’s agent, image search and calls you start. Cancel any time.{' '}
          <Link href={PRICING_URL} target="_blank" rel="noopener noreferrer">See pricing</Link>
        </Typography>
      )}
      {summary.credits?.sentence && (
        <AccountNote>
          <Typography variant="body2" data-pro-credits="">
            {holding ? 'Your Pro credits. ' : 'Pro credits. '}{creditsSentence(summary.credits)} Unused credits don’t carry over.
          </Typography>
        </AccountNote>
      )}
      {summary.proAvailable && (
        <AccountActions>
          {mayBuy && <>
            <Button variant="contained" onPointerEnter={prefetchPaySheet} onClick={() => getPro('month')}>Get Pro, {proPriceWords('month').label}</Button>
            <Button variant="outlined" onPointerEnter={prefetchPaySheet} onClick={() => getPro('year')}>Get Pro, {proPriceWords('year').label}</Button>
          </>}
          {pro && <Button variant={holding ? 'contained' : 'outlined'} onPointerEnter={prefetchPaySheet} onClick={manage}>{manageLabel}</Button>}
        </AccountActions>
      )}
      {/* Slatebox Business: one path from here into the sheet (team step, end Pro, pay); amounts on the pricing page */}
      <FinePrint sx={{ mt: SPACE.text }}>
        For a team: {BUSINESS.name}, paid per member, with a shared agent and call pool.{ending ? ' Your Pro ends with it, and its unused time comes off the team\'s next payment.' : ''}{' '}
        <Link href={PRICING_URL} target="_blank" rel="noopener noreferrer">See pricing</Link>
      </FinePrint>
      {(summary.businessAvailable ?? summary.proAvailable) && (
        <AccountActions>
          <Button variant="outlined" onPointerEnter={prefetchPaySheet} onClick={getBusiness} data-move-business="">{businessMoveLabel({ holding: ending })}</Button>
        </AccountActions>
      )}
    </AccountSection>
  )
}
