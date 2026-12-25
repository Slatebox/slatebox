// Students joining a class, and school sign-in finishing (Slatebox Classes, server/roster). Outside
// the app's frame (client/main.jsx), like /sso/done: nothing here makes a guest.
//   /c/<code>#k=<secret>        a class link or QR (13 and over): pick your name
//   /c                          type a class code
//   /c/card/<id>#s=<secret>     a printed sign-in card: signs that student in
//   /classes/signed-in#ticket=  the end of a Clever or ClassLink sign-in (#link=1: link the school to an account)
//   /schools/sign-in?problem=   a school sign-in that could not finish, in plain words
// Shared classroom devices: a card, a name or a school sign-in replaces whoever was signed in.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { Tracker } from 'meteor/tracker'
import { signOutHere } from '../../api/client/signOut'
import { forgetWordsHere } from '../../api/common/clear-browser-storage.mjs'
import { useNavigate } from '../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { LINK_KEY, PROVIDER_NAMES, VERIFIER_KEY, itNote, readClassLink, readFragment, signInProblem } from '../classes/school-signin.mjs'
import { isStudentAccount } from '../../api/common/classroom.mjs'
import { signedInName } from '../classes/signed-in-name.mjs'

const frame = { maxWidth: 480, mx: 'auto', p: 3, mt: 6 }
const reasonOf = (error, fallback) => error?.reason || error?.message || fallback

// Whoever was signed in on this device first goes (their unsaved changes are saved, or they are asked about them, first); then the
// student signs in.
const STILL_HERE = { reason: 'Someone is still signed in here, with changes that are not saved yet. Save them first, then start again.' }
function signInAs(slateboxClass, done) {
  const go = () => Accounts.callLoginMethod({ methodArguments: [{ slateboxClass }], userCallback: done })
  if (Meteor.userId()) signOutHere({ forget: true }).then(out => (out ? go() : done(STILL_HERE)))
  else {
    // nobody signed in (the last session ended by itself): the words this device keeps with no name in them go before the student
    // is in; the last person's own stay theirs (browser-storage.mjs)
    const store = (name) => { try { return window[name] } catch { return null } }
    forgetWordsHere({ local: store('localStorage'), session: store('sessionStorage'), everyone: true })
    go()
  }
}

export default function ClassJoin() {
  const navigate = useNavigate()
  const [link] = useState(() => readClassLink(window.location.pathname, window.location.hash))
  const [code, setCode] = useState(link.kind === 'code' ? link.code : '')
  const [found, setFound] = useState(null)
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)
  // Someone is already signed in on this shared device and a card would replace them: ask first. { you, student }.
  const [confirm, setConfirm] = useState(null)
  // a card link: while the login settles and the card is looked up, say "Signing you in…" as before
  const [checking, setChecking] = useState(false)

  function cardSignIn() {
    setConfirm(null)
    setBusy(true)
    signInAs({ kind: 'card', cardId: link.cardId, secret: link.secret }, (error) => {
      setBusy(false)
      if (error) setProblem(reasonOf(error, 'That sign-in card does not work. Ask your teacher for a new one.'))
      else navigate('/classes', { replace: true })
    })
  }

  useEffect(() => {
    // a secret stays out of the history and of anything that reads the address
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname)
    if (link.kind === 'code') { look(link.code); return undefined }
    if (link.kind !== 'card') return undefined
    setChecking(true)
    // Wait for a silently resuming login to settle before deciding: Meteor restores a session with no visible step, so
    // a check on mount alone could miss a signed-in person and sign them out without asking.
    const comp = Tracker.autorun((c) => {
      if (Meteor.loggingIn()) return
      c.stop()
      // decide by the same thing signInAs signs out on — an id. An id whose account has not loaded yet must NOT be taken
      // for "nobody is signed in" and signed out unasked; the account is read only for the name shown.
      if (!Meteor.userId()) { setChecking(false); cardSignIn(); return } // nobody signed in: one step, as before
      Meteor.callAsync('classes.lookupCard', { cardId: link.cardId, secret: link.secret })
        .then((out) => {
          setChecking(false)
          // the same student scanning their own card again: no sign-out, no question
          if (out?.mine) { navigate('/classes', { replace: true }); return }
          const current = Meteor.user()
          const you = signedInName(current)
          // decided by the account's own mark, never its name: a school-made student account (how class cards sign in)
          // almost always means the next child's turn, so switching leads; any other account keeps the safe default
          setConfirm({ you, student: out?.name || 'a different student', youStudent: isStudentAccount(current) })
        })
        .catch((error) => {
          setChecking(false)
          // the card could not be checked: say so and leave the person signed in, with no offer to switch
          setProblem(error?.error === 'too-many'
            ? 'Too many tries. Wait a minute and scan the card again.'
            : reasonOf(error, 'That sign-in card does not work. Ask your teacher for a new one.'))
        })
    })
    return () => comp.stop()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  async function look(value) {
    setProblem('')
    try {
      setFound(await Meteor.callAsync('classes.lookupCode', value))
    } catch (error) {
      setProblem(reasonOf(error, 'That class code does not work. Check it with your teacher.'))
    }
  }
  function pick(studentId) {
    setBusy(true)
    signInAs({ kind: 'name', code, secret: link.kind === 'code' ? link.secret || null : null, studentId }, (error) => {
      setBusy(false)
      if (error) setProblem(reasonOf(error, 'That did not work. Ask your teacher.'))
      else navigate('/classes', { replace: true })
    })
  }

  return (
    <Box component="main" sx={frame} data-class-join="">
      <Typography variant="h5" sx={{ mb: 2 }}>{found ? `Join ${found.className}` : 'Join your class'}</Typography>
      {link.kind === 'card' && (busy || checking) && !confirm && !problem && <Typography role="status">Signing you in…</Typography>}
      {confirm && (
        <Box data-class-card-confirm="" sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
          <Typography>You&rsquo;re signed in as {confirm.you}. Sign in as {confirm.student} instead?</Typography>
          {/* Full-width, 44px-high buttons stacked (reads at 390). When a student account is signed in, switching leads,
              is filled, and is focused (the next child's turn); otherwise staying leads and is filled, and NOTHING is
              focused, so a held Enter/Space from the page before cannot switch the account. */}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
            {(() => {
              const stayBtn = <Button key="stay" fullWidth sx={{ minHeight: 44 }} variant={confirm.youStudent ? 'outlined' : 'contained'} onClick={() => navigate('/classes', { replace: true })} data-class-card-stay="">Stay signed in as {confirm.you}</Button>
              // eslint-disable-next-line jsx-a11y/no-autofocus
              const switchBtn = <Button key="switch" fullWidth sx={{ minHeight: 44 }} variant={confirm.youStudent ? 'contained' : 'outlined'} autoFocus={confirm.youStudent} onClick={cardSignIn} disabled={busy} data-class-card-switch="">Sign in as {confirm.student}</Button>
              return confirm.youStudent ? [switchBtn, stayBtn] : [stayBtn, switchBtn]
            })()}
          </Box>
        </Box>
      )}
      {!found && link.kind !== 'card' && (
        <Box sx={{ display: 'flex', gap: 1 }}>
          <TextField label="Class code" value={code} onChange={(e) => setCode(e.target.value)} size="small" inputProps={{ autoCapitalize: 'characters' }} />
          <Button variant="contained" onClick={() => look(code)} disabled={!code.trim()}>Next</Button>
        </Box>
      )}
      {found?.card && <Alert severity="info">Use the sign-in card your teacher gave you: scan its QR code.</Alert>}
      {found && !found.card && (
        <>
          <Typography sx={{ mb: 1 }}>Pick your name.</Typography>
          {found.names.map((n) => <Button key={n.studentId} variant="outlined" fullWidth sx={{ mb: 1, justifyContent: 'flex-start' }} disabled={busy} onClick={() => pick(n.studentId)}>{n.name}</Button>)}
          {found.names.length === 0 && <Typography color="text.secondary">Everyone has joined. If your name is missing, ask your teacher.</Typography>}
        </>
      )}
      {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
    </Box>
  )
}

/** The end of a Clever or ClassLink sign-in: the one-time ticket, for this tab (or this launch). */
export function ClassesSignedIn() {
  const navigate = useNavigate()
  const [failed, setFailed] = useState('')
  const [linking, setLinking] = useState(false)
  useEffect(() => {
    const { ticket, verifier: launched, next, link } = readFragment(window.location.hash)
    window.history.replaceState(null, '', '/classes/signed-in')
    const verifier = launched || window.sessionStorage.getItem(VERIFIER_KEY) || ''
    window.sessionStorage.removeItem(VERIFIER_KEY)
    // not linked yet: Classes links the school once the person is signed in with their school address
    if (link) {
      try { window.localStorage.setItem(LINK_KEY, '1') } catch { /* storage full: Classes does not ask by itself */ }
      setLinking(true)
      return
    }
    if (!ticket || !verifier) { setFailed('The sign-in did not finish. Open Slatebox from your school portal again.'); return }
    signInAs({ kind: 'ticket', ticket, verifier }, (error) => (error ? setFailed(reasonOf(error, 'The sign-in did not finish.')) : navigate(next, { replace: true })))
  }, [navigate])
  return (
    <Box component="main" sx={frame}>
      {linking && (
        <>
          <Alert severity="info">Sign in with your school address once, with the link we email you. Then open Classes and link your school. After that, your school portal opens Slatebox by itself.</Alert>
          <Button variant="contained" href="/classes" sx={{ mt: 2 }}>Continue</Button>
        </>
      )}
      {!linking && (failed ? <Alert severity="error">{failed}</Alert> : <Typography role="status">Signing you in…</Typography>)}
    </Box>
  )
}

/** A school sign-in that could not finish: what happened, and a note for IT where it helps. */
export function SchoolSignInProblem() {
  const params = new URLSearchParams(window.location.search)
  const code = params.get('problem') || 'failed'
  const provider = PROVIDER_NAMES[params.get('provider')] || 'your school'
  return (
    <Box component="main" sx={frame} data-school-problem={code}>
      <Typography variant="h5" sx={{ mb: 2 }}>We could not sign you in with {provider}</Typography>
      <Alert severity="warning">{signInProblem(code)}</Alert>
      {code === 'district_not_connected' && (
        <Typography variant="body2" component="pre" sx={{ whiteSpace: 'pre-wrap', bgcolor: 'action.hover', p: 1.5, borderRadius: 1, mt: 2 }}>{itNote({ origin: window.location.origin })}</Typography>
      )}
      <Button href="/login" sx={{ mt: 2 }}>Back to sign in</Button>
    </Box>
  )
}
