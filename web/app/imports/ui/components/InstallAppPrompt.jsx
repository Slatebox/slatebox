// Install Slatebox on this computer (install-offer.mjs says when): it then opens from the dock or
// Start menu in its own window, and the slates opened recently open with no connection too.
import React from 'react'
import { useAtomValue } from 'jotai'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useLocation } from '../router'
import { onCanvas, isSlateEmbedded, presentersOnScreen } from '../jotai/atoms'
import { installApp, onInstallOffer, runningAsApp } from '../../api/client/offlineDevice'
import { INSTALL_DISMISSED_KEY, OFFER_AFTER_MS, presentingPage, showInstallOffer } from '../../api/common/install-offer.mjs'

const storage = () => { try { return window.localStorage } catch { return null } }
const framed = () => { try { return window.top !== window.self } catch { return true } }

export default function InstallAppPrompt() {
  const [offered, setOffered] = React.useState(false)
  // On a slate for a while (OFFER_AFTER_MS): reset when the person leaves the slate.
  const [canvasSince, setCanvasSince] = React.useState(null)
  const [due, setDue] = React.useState(false)
  const [closed, setClosed] = React.useState(false)
  const canvas = useAtomValue(onCanvas)
  const embedded = useAtomValue(isSlateEmbedded)
  // Never over a presentation: a presenter on screen, a published deck, a slate opened to present.
  const presenters = useAtomValue(presentersOnScreen)
  const { pathname, search } = useLocation()
  const presenting = presentingPage({ presenters, pathname, search })
  const wide = useMediaQuery('(min-width:1000px) and (pointer: fine)')

  React.useEffect(() => onInstallOffer(event => setOffered(Boolean(event))), [])
  React.useEffect(() => {
    setDue(false)
    setCanvasSince(canvas ? Date.now() : null)
    if (!canvas) return undefined
    const timer = setTimeout(() => setDue(true), OFFER_AFTER_MS)
    return () => clearTimeout(timer)
  }, [canvas])

  const now = Date.now()
  const shown = !closed && showInstallOffer({
    offered, installed: runningAsApp(), wide, framed: framed() || embedded, onCanvas: canvas,
    sinceCanvasMs: canvasSince === null || !due ? 0 : Math.max(OFFER_AFTER_MS, now - canvasSince),
    dismissedAt: storage()?.getItem(INSTALL_DISMISSED_KEY), now, presenting,
  })

  const notNow = () => {
    try { storage()?.setItem(INSTALL_DISMISSED_KEY, String(Date.now())) } catch { /* Asked again next time. */ }
    setClosed(true)
  }
  const install = async () => {
    setClosed(true)
    const outcome = await installApp().catch(() => null)
    if (outcome === 'dismissed') notNow()
  }

  return (
    <Snackbar open={shown} anchorOrigin={{ vertical: 'bottom', horizontal: 'left' }} sx={{ maxWidth: 440 }}>
      <Alert severity="info" icon={false} data-install-offer onClose={notNow} closeText="Not now"
        action={<Button color="inherit" size="small" onClick={install}>Install</Button>}>
        Install Slatebox on this computer. It opens in its own window, and your recent slates open even offline.
      </Alert>
    </Snackbar>
  )
}
