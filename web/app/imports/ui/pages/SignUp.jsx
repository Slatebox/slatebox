// Create an account, from the sign-in page. An account starts as a guest (the server makes one and
// signs it in), and the account form turns it into an account with an email and a password, the
// same way "Save your work" does. The form opens here, over this page: it used to open over My slates, which had to load
// first (2026-12-19). Once the account is made it goes on to what the query asked for, else to /new: the slate they made as
// a guest, or the start page (signup-return.mjs NEW_ACCOUNT_PLACE). Closed without one ("Not now"), My slates, as a guest.
// The server paints the form before any of this has loaded (server/first-load/auth-shell.mjs): it stays on the screen
// while the guest is made, and Register takes over what was typed in it.
import React, { useEffect, useRef, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Navigate, useNavigate, useSearchParams } from '../router'
import { useAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Typography from '@mui/material/Typography'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import GuestStartGate from '../components/GuestStartGate'
import { registrationDetails } from '../jotai/atoms'
import { NEW_ACCOUNT_PLACE, signupNote, signupReturn } from './signup-return.mjs'
import { markStartSave } from '../../api/common/first-slate-route.mjs'
import { signInWordsHere } from '../../api/common/start-top.mjs'
import { setAsideAuthShell } from '../../api/common/auth-hand-off.mjs'
import { socialStartPending } from '../../api/common/social-signin-page.mjs'

// Where the account goes once made: signup-return.mjs.

// After a member signs out here, Back to this page goes to the sign-in page instead of making a guest.
export default function SignUp() {
  return <GuestStartGate><StartSignUp /></GuestStartGate>
}

// How long the form waits for a provider's sign-in to end (one the person came Back from never does).
const RETURN_WAIT_MS = 4000
const socialReturning = () => { try { return socialStartPending(window.sessionStorage) } catch { return false } }

function StartSignUp() {
  const [registration, setRegistration] = useAtom(registrationDetails)
  const navigate = useNavigate()
  const [query] = useSearchParams()
  const [back] = useState(() => signupReturn(query))
  // (what was typed on the start page before this, in this tab, stays for /new, which opens with it; typed elsewhere, it goes)
  useState(() => signInWordsHere(window.localStorage, window.sessionStorage))
  // Save your work from the start page (?to=start): /new then takes them back to their tiles, their last slate or the
  // start page, never a new blank slate (first-slate-route.mjs markStartSave, creationRoute 'saved')
  useEffect(() => { if (query.get('to') === 'start') { try { markStartSave(window.sessionStorage) } catch { /* storage blocked */ } } }, [])
  const { user, loggingIn } = useTracker(() => ({ user: Meteor.user(), loggingIn: Meteor.loggingIn() }), [])
  const started = useRef(false)
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const hasAccount = Boolean(user && user.isAnonymous === false)
  // Back from Google, GitHub or Microsoft in this tab, the sign-in still ending: the form would only flash by.
  const [returning, setReturning] = useState(socialReturning)
  useEffect(() => {
    if (!returning) return undefined
    const started = Date.now()
    const timer = setInterval(() => { if (!socialReturning() || Date.now() - started > RETURN_WAIT_MS) setReturning(false) }, 100)
    return () => clearInterval(timer)
  }, [returning])

  // Signing the new guest in changes loggingIn, so the start is guarded by `started`, and only
  // leaving the page (not a re-run of the effect) stops it from opening the form.
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
      // Back, with the form still open: it closes with its page, or it would open again over the next one
      setRegistration((current) => (current?.registrationOpen && current.intent === 'signup' ? { ...current, registrationOpen: false } : current))
    }
  }, [setRegistration])
  useEffect(() => {
    if (loggingIn || hasAccount || returning || started.current) return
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
    })().catch((error) => { if (mounted.current) { started.current = false; setFailed((error?.error === 403 && error.reason) || true) } })
  }, [loggingIn, hasAccount, returning, attempt, setRegistration, back])

  useEffect(() => { if (failed) setAsideAuthShell() }, [failed])

  // Saved, the form closes and goes on by itself (Register, SocialSignInReturn). Closed and still here a moment later: My
  // slates as a guest, or the account's own place.
  const shown = useRef(false)
  const open = registration?.registrationOpen === true
  useEffect(() => {
    if (!ready) return undefined
    if (open) { shown.current = true; return undefined }
    if (!shown.current) return undefined
    const timer = setTimeout(() => { if (/^\/signup\/?$/.test(window.location.pathname)) navigate(hasAccount ? back || NEW_ACCOUNT_PLACE : '/', { replace: true }) }, 0)
    return () => clearTimeout(timer)
  }, [ready, open, hasAccount, back, navigate])

  // A member already: straight on. One made here goes on from the form, open over this page (above).
  if (hasAccount && !ready) return <Navigate replace to={back || '/'} />
  return (
    <Box sx={{ minHeight: 'calc(100svh - 160px)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2 }}>
      {failed ? (
        <>
          {/* refused by the server's own rule (by invitation only): it says why, and trying again changes nothing */}
          <Typography role="alert" sx={{ color: 'text.primary', textAlign: 'center' }}>{failed === true ? 'Your account could not be started. Check your connection and try again.' : failed}</Typography>
          {failed === true
            ? <Button variant="outlined" onClick={() => { setFailed(false); setAttempt((n) => n + 1) }}>Try again</Button>
            : <Button variant="outlined" onClick={() => navigate('/login')}>Go to sign in</Button>}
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
