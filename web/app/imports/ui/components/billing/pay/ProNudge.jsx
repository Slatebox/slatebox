// The note after a closed Get Pro pane (server/pro-nudge.mjs says when): in a later session, once, a member who closed
// Get Pro without paying sees what Pro adds, that their card wasn't charged, Get Pro and Not now. In the app only, never
// an email; never for a guest, for someone with Pro, on a server that does not sell it, on a call, over a presentation or
// over the pay sheet. Mounted once with the pay sheet (PaySheetHost.jsx).
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useAtomValue } from 'jotai'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { useLocation } from '../../../router'
import CONSTANTS from '../../../../api/common/constants'
import { huddleEnabled, isSlateEmbedded, presentersOnScreen } from '../../../jotai/atoms'
import { presentingPage } from '../../../../api/common/install-offer.mjs'
import { paymentsHere } from './pay-env'
import { CLOSED_THIS_SESSION_KEY, NUDGE_DELAY_MS, PRO_NUDGE, nudgeQuiet } from './pay-funnel.mjs'

const tabStore = () => { try { return window.sessionStorage } catch { return null } }
const onPage = selector => { try { return Boolean(document.querySelector(selector)) } catch { return false } }

/** The Get Pro pane was closed without paying (PaySheetHost.jsx): the note may follow in a later session, not this one. */
export function proSheetClosed() {
  try { tabStore()?.setItem(CLOSED_THIS_SESSION_KEY, '1') } catch { /* the server still waits for a later ask */ }
  Meteor.callAsync(CONSTANTS.methods.pro.sheetClosed).catch(() => {})
}

/** account: 'member' | 'guest' | null (PaySheetHost); sheetOpen: the pay sheet is on screen; onGetPro opens Get Pro. */
export default function ProNudge({ account, sheetOpen = false, onGetPro }) {
  const [show, setShow] = useState(false)
  const asked = useRef(false)
  const huddle = useAtomValue(huddleEnabled)
  const presenters = useAtomValue(presentersOnScreen)
  const embedded = useAtomValue(isSlateEmbedded)
  const { pathname, search } = useLocation()
  const presenting = presentingPage({ presenters, pathname, search })
  const quiet = nudgeQuiet({ huddle, presenting, embedded, sheetOpen })
  // a call's live state outside these atoms (Slatebox Live's listening bar) and the install offer, read when it matters
  const quietNow = () => quiet && nudgeQuiet({ liveBar: onPage('[data-live-bar]'), installOffer: onPage('[data-install-offer]') })

  // asked once per page load, a little after it settles, and only while nothing else is going on
  useEffect(() => {
    if (asked.current || account !== 'member' || !paymentsHere() || !quiet) return undefined
    if (tabStore()?.getItem(CLOSED_THIS_SESSION_KEY)) return undefined
    const timer = setTimeout(async () => {
      if (asked.current || !quietNow()) return
      asked.current = true
      const answer = await Meteor.callAsync(CONSTANTS.methods.pro.nudge).catch(() => null)
      if (answer?.show) setShow(true)
    }, NUDGE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [account, quiet])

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
  return (
    <Snackbar open={show && quiet} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} sx={{ maxWidth: 440 }}>
      <Alert
        severity="info"
        icon={false}
        data-pro-nudge=""
        action={<IconButton size="small" color="inherit" aria-label="Close" onClick={close} data-pro-nudge-close=""><CloseIcon fontSize="small" /></IconButton>}
      >
        <Box component="span" sx={{ display: 'block' }}>{PRO_NUDGE.lead}</Box>
        <Box component="span" sx={{ display: 'block', mt: 0.5, fontWeight: 600 }}>{PRO_NUDGE.charged}</Box>
        <Box sx={{ display: 'flex', gap: 1, mt: 1.25 }}>
          <Button variant="contained" size="small" disableElevation onClick={getPro} data-pro-nudge-get="">{PRO_NUDGE.action}</Button>
          <Button color="inherit" size="small" onClick={notNow} data-pro-nudge-later="">{PRO_NUDGE.later}</Button>
        </Box>
      </Alert>
    </Snackbar>
  )
}
