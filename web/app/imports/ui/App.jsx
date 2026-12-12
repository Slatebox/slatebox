/* eslint-disable no-underscore-dangle */
import React, { Suspense, lazy, useEffect } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { useSetAtom } from 'jotai'
// import { BrowserRouter as Router, Routes, Route } from './router' // Moved to main.jsx
import { LocaleProvider } from './common/i18n'
import Main from './Main'
// import Present from './pages/Present' // Will be routed in main.jsx
// import GetStarted from './pages/GetStarted' // Will be routed in main.jsx
// import Login from './pages/Login' // Will be routed in main.jsx
import { isMobileOrTouchDevice } from './jotai/atoms'
import InitSubscriptions from './InitSubscriptions'
import { usePayHostWanted } from './common/payHostWanted'

// The one pay sheet's host (?pay= links, the return from a payment, the sheet itself, Pro's one note): a chunk of its own,
// mounted for anyone with a session, or as soon as a surface that opens the sheet has loaded its module
// (common/payHostWanted.js). A visitor reading the library or a course never downloads the payment code.
const PaySheetHost = lazy(() => import('./components/billing/pay/PaySheetHost'))
function PaySheetMount() {
  const someone = useTracker(() => Boolean(Meteor.userId()), [])
  const wanted = usePayHostWanted()
  if (!someone && !wanted) return null
  return <Suspense fallback={null}><PaySheetHost /></Suspense>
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
      <LocaleProvider>
        <InitSubscriptions>
          <Main />
          {/* the one pay sheet: renders nothing until a surface opens it (usePaySheet) */}
          <PaySheetMount />
        </InitSubscriptions>
      </LocaleProvider>
  )
}
