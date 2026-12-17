// Create an account, from the sign-in page. An account starts as a guest (the server makes one and
// signs it in), and the account form turns it into an account with an email and a password, the
// same way "Save your work" does. The form opens over My slates; once the account is made it goes on to what the query
// asked for, else to /new: the slate they made as a guest, or the start page (signup-return.mjs NEW_ACCOUNT_PLACE).
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Navigate, useSearchParams } from '../router'
import { useSetAtom } from 'jotai'
import { Box, Button, CircularProgress, Typography } from '@mui/material'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import GuestStartGate from '../components/GuestStartGate'
import { registrationDetails } from '../jotai/atoms'
import { NEW_ACCOUNT_PLACE, signupNote, signupReturn } from './signup-return.mjs'
import { markStartSave } from '../../api/common/first-slate-route.mjs'

// Where the account goes once made: signup-return.mjs.

// After a member signs out here, Back to this page goes to the sign-in page instead of making a guest.
export default function SignUp() {
  return <GuestStartGate><StartSignUp /></GuestStartGate>
}

function StartSignUp() {
  const setRegistration = useSetAtom(registrationDetails)
  const [query] = useSearchParams()
  const [back] = useState(() => signupReturn(query))
  // Save your work from the start page (?to=start): /new then takes them back to their tiles, their last slate or the
  // start page, never a new blank slate (first-slate-route.mjs markStartSave, creationRoute 'saved')
  useEffect(() => { if (query.get('to') === 'start') { try { markStartSave(window.sessionStorage) } catch { /* storage blocked */ } } }, [])
  const { user, loggingIn } = useTracker(() => ({ user: Meteor.user(), loggingIn: Meteor.loggingIn() }), [])
  const started = useRef(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const hasAccount = Boolean(user && user.isAnonymous === false)

  // Signing the new guest in changes loggingIn, so the start is guarded by `started`, and only
  // leaving the page (not a re-run of the effect) stops it from opening the form.
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  useEffect(() => {
    if (loggingIn || hasAccount || started.current) return
    started.current = true
    ;(async () => {
      if (!Meteor.userId()) await createAnonymousUser()
      if (!mounted.current) return
      // nowhere asked for: once made, /new takes the account to its slate or the start page, never an empty My slates
      if (!back) { try { markStartSave(window.sessionStorage) } catch { /* storage blocked: My slates, as before */ } }
      // loginQuery: the sign-in page's own query, for an email that already has an account (Register signs in with
      // it, so the pay sheet or a room is not lost on the way); Login.jsx reads only the allow-listed shapes from it.
      setRegistration({ type: 'registration', registrationOpen: true, intent: 'signup', registrationMessage: signupNote(back),
        ...(back && { returnAfterSave: true, loginReturn: back, loginQuery: query.toString(), savedNote: 'Your account is ready.' }),
        ...(!back && { returnAfterSave: true, loginReturn: NEW_ACCOUNT_PLACE, savedNote: 'Your account is ready.' }) })
      setReady(true)
    })().catch(() => { if (mounted.current) { started.current = false; setFailed(true) } })
  }, [loggingIn, hasAccount, attempt, setRegistration, back])

  // A member already: straight on. A new account's form opens over My slates (the consent page and the device page
  // are pages of their own, without the form); once saved, Register goes on to `back`.
  if (hasAccount) return <Navigate replace to={back || '/'} />
  if (ready) return <Navigate replace to="/" />
  return (
    <Box sx={{ minHeight: 'calc(100svh - 160px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      {failed ? (
        <>
          <Typography role="alert" sx={{ color: 'text.primary' }}>Your account could not be started. Check your connection and try again.</Typography>
          <Button variant="outlined" onClick={() => { setFailed(false); setAttempt((n) => n + 1) }}>Try again</Button>
        </>
      ) : (
        <>
          <CircularProgress size={28} />
          <Typography role="status" sx={{ color: 'text.secondary' }}>Getting your account ready…</Typography>
        </>
      )}
    </Box>
  )
}
