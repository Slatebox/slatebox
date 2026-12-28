/* eslint-disable no-underscore-dangle */
import React, { Suspense, lazy, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useSetAtom } from 'jotai'
import { useLocation } from './router'
// import { BrowserRouter as Router, Routes, Route } from './router' // Moved to main.jsx
import Main from './Main'
// import Present from './pages/Present' // Will be routed in main.jsx
// import GetStarted from './pages/GetStarted' // Will be routed in main.jsx
// import Login from './pages/Login' // Will be routed in main.jsx
import { isMobileOrTouchDevice } from './jotai/atoms'
import InitSubscriptions from './InitSubscriptions'
import { usePayHostWanted } from './common/payHostWanted'
import { pasteCutLine } from './common/pasteCut.mjs'
import { lazyQuiet } from './common/guarded'

// The one pay sheet's host (?pay= links, the return from a payment, the sheet itself, Pro's one note): a chunk of its own,
// mounted for anyone with a session, or as soon as a surface that opens the sheet has loaded its module
// (common/payHostWanted.js). A visitor reading the library or a course never downloads the payment code.
// An address that names the sheet or an agent's offer (?pay=, a payment's return, ?offer=agent-limit.sign-up on /signup)
// mounts it too, signed out included: the host takes those out of the address and keeps an offer for after sign-up
// (report-prompt.js useOfferLinkReport), so the click still counts once the account exists.
// Not guarded yet (common/guarded.jsx), nor is the window inside it: a guard that shut a broken window would let the same
// thing be paid twice, until the server allows one open payment per purchase (fix/one-payment-1221).
const PaySheetHost = lazy(() => import('./components/billing/pay/PaySheetHost'))
const PAY_LINK = /[?&](pay|pro|topup|card|business|offer)=/
function PaySheetMount() {
  const someone = useTracker(() => Boolean(Meteor.userId()), [])
  const wanted = usePayHostWanted()
  const linked = useRef(false)
  if (PAY_LINK.test(useLocation().search)) linked.current = true
  if (!someone && !wanted && !linked.current) return null
  return <Suspense fallback={null}><PaySheetHost /></Suspense>
}
// No field shortens a paste in silence: whichever one could not hold it all, the page says so (common/pasteCut.mjs).
const PasteCutNote = lazyQuiet(() => import('./components/PasteCutNote'))
function PasteCut() {
  const [cut, setCut] = useState(null)
  useEffect(() => {
    // (the last to hear it: a message box that takes a long paste as a file has done so by then)
    const heard = (event) => { const line = event.defaultPrevented ? '' : pasteCutLine(event.target, event.clipboardData?.getData('text/plain')); if (line) setCut({ line, at: Date.now() }) }
    window.addEventListener('paste', heard)
    return () => window.removeEventListener('paste', heard)
  }, [])
  return cut && <Suspense fallback={null}><PasteCutNote key={cut.at} line={cut.line} onClose={() => setCut(null)} /></Suspense>
}
// import { ThemeProvider } from '@mui/material/styles' // Moved to main.jsx
// import CssBaseline from '@mui/material/CssBaseline' // Moved to main.jsx

export default function App() {
  const setIsMobile = useSetAtom(isMobileOrTouchDevice)

  useEffect(() => {
    const mobile =
      /(android|bb\d+|meego).+mobile|avantgo|bada\/|blackberry|blazer|compal|elaine|fennec|hiptop|iemobile|ipad|iphone|ipod|iris|kindle|lge |maemo|midp|mmp|mobile.+firefox|netfront|opera m(ob|in)i|palm( os)?|phone|p(ixi|re)\/|plucker|pocket|psp|series40|symbian|treo|up\.browser|up\.link|vodafone|wap|windows (ce|phone)|xda|xiino/i.test(
        navigator.userAgent
      )
    const touch = 'ontouchend' in document
    setIsMobile(mobile || touch)
  }, [setIsMobile])

  // Router, ThemeProvider, CssBaseline, and specific routes (Present, GetStarted, Login) are now handled in main.jsx
  return (
      <InitSubscriptions>
        <Main />
        {/* the one pay sheet: renders nothing until a surface opens it (usePaySheet) */}
        <PaySheetMount />
        <PasteCut />
      </InitSubscriptions>
  )
}
