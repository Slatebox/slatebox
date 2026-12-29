// In the place of a page whose code could not be fetched (guarded.jsx lazyPage): the header and the menu around it stay,
// and it opens by itself as soon as it can. Before, one address opened while the connection was gone took the whole app
// off the screen, menu and all.
import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import EmptyState from '../components/EmptyState'
import { authShellLost } from '../../api/common/auth-shell-here.mjs'

/** When the code is asked for again by itself, in ms after each failure; then as often as the last. */
export const AGAIN_MS = Object.freeze([2000, 5000, 15000, 30000])

const connection = (change) => {
  window.addEventListener('online', change)
  window.addEventListener('offline', change)
  return () => { window.removeEventListener('online', change); window.removeEventListener('offline', change) }
}

/** `load()` fetches the page's code (rejects while it can't); `onHere()` draws the page. `onSlate`: a slate's address, which has no menu.
 * `newer`: the server runs a newer release, so the page starts over. */
export default function PageStopped({ load, onHere, onSlate = false, newer = false, waits = AGAIN_MS, startOver = () => window.location.reload() }) {
  const offline = useSyncExternalStore(connection, () => navigator.onLine === false, () => false)
  const [trying, setTrying] = useState(false)
  const here = useRef(onHere)
  here.current = onHere
  // the sign-up form the server painted lies over this page and says so itself, with its own Try again
  useEffect(() => { authShellLost() }, [])
  useEffect(() => {
    if (offline) return undefined
    let gone = false
    let timer = null
    let tries = 0
    const ask = () => load().then(() => { if (!gone) here.current() }, () => { if (!gone) later() }) // eslint-disable-line no-use-before-define
    const later = () => { timer = setTimeout(ask, waits[Math.min(tries, waits.length - 1)]); tries += 1 }
    later()
    return () => { gone = true; clearTimeout(timer) }
  }, [offline, load, waits])
  const tryNow = async () => {
    if (trying) return
    if (newer && !offline) { startOver(); return }
    setTrying(true)
    try { await load() } catch {
      setTrying(false)
      // with a connection, the page starts over: that also brings the code of a newer release
      if (navigator.onLine !== false) startOver()
      return
    }
    here.current()
  }
  return (
    <Box role="alert" data-page-stopped="" sx={{ flex: 1 }}>
      <EmptyState variant="lost" fill headingLevel="h1" title="This page didn’t load"
        body={offline ? 'You are offline. It opens by itself when your connection is back.' : newer ? 'Slatebox was updated since you opened it. Try again opens the new version.' : 'The connection may have dropped. It opens by itself as soon as it can.'}
        secondary={onSlate ? { label: 'Open My slates', to: '/' } : undefined}>
        <Button variant="contained" disableElevation size="large" aria-disabled={trying || undefined} onClick={tryNow} sx={{ borderRadius: 6, px: 3 }}>
          {trying ? 'Trying…' : 'Try again'}
        </Button>
      </EmptyState>
    </Box>
  )
}
