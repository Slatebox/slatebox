// The note right after this person's own cancelled or refused Pro checkout (pay-funnel.mjs CHECKOUT_TRIED, server
// pro-nudge.mjs nudgeDue): in the same tab, a moment after the Get Pro pane closed, once: what Pro adds, that their card
// wasn't charged, Get Pro and Not now. Never on a page load, never in a later session, never for a pane closed before a
// card was typed (owner 2026-12-17: it showed on load on a public slate, a day after a closed pane, and "Your card wasn't
// charged" read like a payment error). In the app only, never an email; never for a guest, for someone with Pro, on a
// server that does not sell it, on a call, over a presentation or over the pay sheet. It takes the foot of the screen
// first (bottom-popups.mjs proOffer). A BalancedCard (card-tokens.mjs). Mounted once with the pay sheet (PaySheetHost.jsx).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtomValue } from 'jotai'
import Button from '@mui/material/Button'
import { useLocation } from '../../../router'
import CONSTANTS from '../../../../api/common/constants'
import { huddleEnabled, isSlateEmbedded, presentersOnScreen } from '../../../jotai/atoms'
import { presentingPage } from '../../../../api/common/presenting.mjs'
import { useBottomTurn } from '../../../../api/client/bottom-popups.mjs'
import BalancedCard from '../../cards/BalancedCard'
import { paymentsHere } from './pay-env'
import { CHECKOUT_CANCELLED_EVENT, NUDGE_DELAY_MS, PRO_NUDGE, checkoutTried, nudgeQuiet } from './pay-funnel.mjs'

const onPage = selector => { try { return Boolean(document.querySelector(selector)) } catch { return false } }

/**
 * The Get Pro pane was closed without paying (PaySheetHost.jsx), at closeStage `stage`. The server records the close;
 * only a cancelled or refused checkout (a card typed, or a payment refused) arms the note, for this tab, now.
 */
export function proSheetClosed(stage) {
  Meteor.callAsync(CONSTANTS.methods.pro.sheetClosed, { stage }).then((armed) => {
    if (armed === true && checkoutTried(stage)) window.dispatchEvent(new CustomEvent(CHECKOUT_CANCELLED_EVENT))
  }).catch(() => {})
}

/** account: 'member' | 'guest' | null (PaySheetHost); sheetOpen: the pay sheet is on screen; onGetPro opens Get Pro. */
export default function ProNudge({ account, sheetOpen = false, onGetPro }) {
  const [show, setShow] = useState(false)
  // a cancelled checkout heard in this tab, waiting for the sheet to go and a quiet moment
  const [due, setDue] = useState(false)
  const huddle = useAtomValue(huddleEnabled)
  const presenters = useAtomValue(presentersOnScreen)
  const embedded = useAtomValue(isSlateEmbedded)
  const { pathname, search } = useLocation()
  const presenting = presentingPage({ presenters, pathname, search })
  const quiet = nudgeQuiet({ huddle, presenting, embedded, sheetOpen })
  // a call's live state outside these atoms (Slatebox Live's listening bar), read when it matters
  const quietNow = () => quiet && nudgeQuiet({ liveBar: onPage('[data-live-bar]') })

  // only this tab's own cancelled checkout: nothing is asked on a page load
  useEffect(() => {
    const heard = () => setDue(true)
    window.addEventListener(CHECKOUT_CANCELLED_EVENT, heard)
    return () => window.removeEventListener(CHECKOUT_CANCELLED_EVENT, heard)
  }, [])

  useEffect(() => {
    if (!due || account !== 'member' || !paymentsHere() || !quiet) return undefined
    const timer = setTimeout(async () => {
      if (!quietNow()) return
      setDue(false)
      const answer = await Meteor.callAsync(CONSTANTS.methods.pro.nudge).catch(() => null)
      if (answer?.show) setShow(true)
    }, NUDGE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [due, account, quiet])

  const up = show && quiet
  const turn = useBottomTurn('proOffer', up)
  const close = () => setShow(false)
  const notNow = () => {
    setShow(false)
    Meteor.callAsync(CONSTANTS.methods.pro.nudgeOff).catch(() => {})
  }
  const getPro = () => {
    setShow(false)
    onGetPro?.()
  }

  // a call or a presentation that starts while it is up hides it
  if (!up || !turn) return null
  return (
    <BalancedCard kind="pro-offer" role="status" aria-live="polite" data-pro-nudge="" title={PRO_NUDGE.charged}
      onClose={close} closeProps={{ 'data-pro-nudge-close': '' }}
      sx={{ position: 'fixed', left: { xs: 8, sm: 24 }, bottom: { xs: 8, sm: 24 }, zIndex: 1400, width: 'calc(100vw - 16px)' }}
      actions={<>
        <Button variant="contained" size="small" disableElevation onClick={getPro} data-pro-nudge-get="">{PRO_NUDGE.action}</Button>
        <Button color="inherit" size="small" onClick={notNow} data-pro-nudge-later="">{PRO_NUDGE.later}</Button>
      </>}>
      {PRO_NUDGE.lead}
    </BalancedCard>
  )
}
