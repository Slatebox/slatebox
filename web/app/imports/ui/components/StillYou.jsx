// Around every page: who is not a student has the page at once, and nothing more is loaded. For a student (this browser
// says so before the account has come: still-you.mjs) the part that asks "Are you still Maya?" comes on its own chunk
// (StillYouAsks.jsx), and a page that is just opened is drawn when it says so. Until then the splash stays, and past a while
// there is Try again beside it (RouteLoading.jsx); when the part can't be loaded, the page says that.
import React, { Suspense, useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { useTracker } from 'meteor/react-meteor-data'
import { lazy } from '../common/guarded'
import RouteLoading from './RouteLoading'

const Asks = lazy(() => import('./StillYouAsks'))
Asks.what = 'This page'

// (its name is STILL_KEY of still-you.mjs)
const studentHere = () => { try { return Boolean(window.localStorage.getItem('slatebox:class-account')) } catch { return false } }

export default function StillYou({ children }) {
  const [known] = useState(studentHere)
  const [open, setOpen] = useState(!known)
  const signedIn = useRef(0)
  const student = useTracker(() => Meteor.user({ fields: { 'classroom.student': 1 } })?.classroom?.student === true, [])
  const asks = useRef(known)
  if (student) asks.current = true
  // somebody signed in here just now: that is who is here
  useEffect(() => Accounts.onLogin((login) => { if (login?.type !== 'resume') signedIn.current = Date.now() }).stop, [])
  return (
    <>
      {open && children}
      {asks.current && <Suspense fallback={open ? null : <RouteLoading />}><Asks signedIn={signedIn} onDraw={setOpen} /></Suspense>}
    </>
  )
}
