import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'

// The cookie notice: "Cookies keep you signed in." with Got it. Owner report (2026-11-23): on phones the bar could stay
// over the foot of the screen after Got it was tapped. Three things make it go for good, on every phone:
// - Got it answers on the finger's lift (touchend, which also stops the tap from landing on whatever lies under the bar
//   once it is gone: no ghost tap on a board control) as well as on a click (a mouse, a keyboard, a screen reader);
// - the answer is kept twice, in the cookie the earlier notice used (CookieConsent=true, so nobody who answered is
//   asked again) and in localStorage, so a browser that drops one (an in-app browser, a strict privacy mode) still
//   remembers it; another tab hears it and lets its notice go too;
// - gone, it is out of the page, so the room the canvas pages keep for it at their foot (main.css
//   body:has(.sb-cookie)) is given back at once.
// Hidden by someone else's style sheet (an ad blocker, a "hide cookie notices" extension) it is marked
// data-cookie-unseen: the pages keep no room for it (main.css) and it holds no turn at the foot of the screen, so what
// waits behind it shows. Hidden is not an answer: nothing is kept, and it asks again wherever it can be seen.
// It lies above the canvas and its bar, under every sheet, menu and dialog (they come from the foot of a phone too),
// so it never covers a control.

import { answerCookieNotice, cookieNoticeAnswered, COOKIE_NOTICE_KEY as KEY } from '../../api/common/cookie-notice.mjs'
import { useBottomTurn } from '../../api/client/bottom-popups.mjs'
import { cookieNoticeBox } from '../../api/client/shown-box.mjs'

const LOOK_EVERY_MS = 2000

export default function CookieNotice({ sx }) {
  const [answered, setAnswered] = useState(() => typeof document === 'undefined' || cookieNoticeAnswered())
  useEffect(() => {
    if (answered) return undefined
    // Answered in another tab: this one lets its notice go too.
    const heard = event => { if (event.key === KEY && event.newValue === 'answered') setAnswered(true) }
    window.addEventListener('storage', heard)
    return () => window.removeEventListener('storage', heard)
  }, [answered])
  const answer = useCallback(() => {
    answerCookieNotice()
    setAnswered(true)
  }, [])
  // One popup at the foot at a time (bottom-popups.mjs): the architecture bar and Made with wait until the notice is
  // answered; it waits itself for what answers something the person just did (a guest's save card, a Pro offer). Then it
  // is out of the page and the room kept for it goes back to the canvas: kept, it was an empty strip under the slate for as
  // long as the card stood there (2026-12-24, 1440 and 390). Found hidden by something else, it stays in the page, hidden
  // in its place, so that its coming back can be seen.
  const [unseen, setUnseen] = useState(false)
  const turn = useBottomTurn('cookie', !answered && !unseen)
  const box = useRef(null)
  useLayoutEffect(() => {
    const node = box.current
    if (answered || !node || typeof IntersectionObserver !== 'function') return undefined
    const look = () => {
      // out of the page by us while another popup has the foot of the screen: nothing can be told, nothing changes
      if (!node.classList.contains('sb-cookie')) return
      const seen = Boolean(cookieNoticeBox())
      // While it waits, hidden by us, only its being in the page can be told: what was found before stands.
      if (!seen || !node.hasAttribute('data-cookie-waiting')) setUnseen(!seen)
    }
    // told once at first, and again whenever it goes, comes back or leaves the window; a sheet that only makes it
    // invisible tells nobody, so it is looked at now and then too, until it is answered
    const watch = new IntersectionObserver(look)
    watch.observe(node)
    const again = setInterval(look, LOOK_EVERY_MS)
    return () => { watch.disconnect(); clearInterval(again) }
  }, [answered, turn])
  if (answered) return null
  // A press on the notice is the notice's own: the canvas under it never starts a pan or a selection from it.
  const own = event => event.stopPropagation()
  return (
    <Box ref={box} className={turn || unseen ? 'CookieConsent sb-cookie' : 'CookieConsent'} role="region" aria-label="Cookie notice" data-cookie-notice="" data-cookie-waiting={turn ? undefined : ''} data-cookie-unseen={unseen ? '' : undefined}
      sx={[...(Array.isArray(sx) ? sx : [sx]), !turn && (unseen ? { visibility: 'hidden' } : { display: 'none' })]}
      onPointerDown={own} onTouchStart={own} onMouseDown={own}>
      <p className="sb-cookie-text">Cookies keep you signed in.</p>
      <button id="rcc-confirm-button" type="button"
        onClick={event => { own(event); answer() }}
        onTouchEnd={event => { own(event); if (event.cancelable) event.preventDefault(); answer() }}>
        Got it
      </button>
    </Box>
  )
}
