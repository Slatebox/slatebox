// Students joining a class, and school sign-in finishing (Slatebox Classes, server/roster). Outside
// the app's frame (client/main.jsx), like /sso/done: nothing here makes a guest.
//   /c/<code>#k=<secret>        a class link or QR (13 and over): pick your name
//   /c                          type a class code
//   /c/card/<id>#s=<secret>     a printed sign-in card: signs that student in
//   /classes/signed-in#ticket=  the end of a Clever or ClassLink sign-in (#link=1: link the school to an account)
//   /schools/sign-in?problem=   a school sign-in that could not finish, in plain words
// Shared classroom devices: a card, a name or a school sign-in replaces whoever was signed in.
import React, { useEffect, useRef, useState } from 'react'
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
import { cardConnectState } from '../classes/card-connect.mjs'

const frame = { maxWidth: 480, mx: 'auto', p: 3, mt: 6 }
const reasonOf = (error, fallback) => error?.reason || error?.message || fallback
const RESCAN = 'Scan your card again.'
// A sign-in card's secret lives only in the address and in this page's memory; nothing stores it, so a sign-in is
// only ever sent while the scan is fresh. The page waits at most this long from the scan for the connection to come
// back, then drops the secret and asks for a fresh scan.
const CARD_WINDOW_MS = 2 * 60 * 1000

// Whoever was signed in on this device first goes (their unsaved changes are saved, or they are asked about them, first); then the
// student signs in.
const STILL_HERE = { reason: 'Someone is still signed in here, with changes that are not saved yet. Save them first, then start again.' }
// validate runs on the server's answer before the client is logged in (and on the answer Meteor replays on a late
// reconnect); throwing there logs nobody in. guard runs again just before the login is sent, after any sign-out of
// whoever was here first, so a drop or an expiry during that sign-out cannot leave the login queued.
function signInAs(slateboxClass, done, validate, guard) {
  const go = () => {
    // never sent (the gate stopped it): nothing was started on the connection, so this is NOT a late answer
    if (guard && !guard()) { done({ error: 'card-not-ready', reason: RESCAN }); return }
    Accounts.callLoginMethod({ methodArguments: [{ slateboxClass }], validateResult: validate, userCallback: done })
  }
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
  // the "try again" message to show: a card page with no usable secret (a reload dropped it, or the wait ran out)
  // asks for a fresh scan; a name tap that could not be sent or finished asks the child to pick again. '' = none.
  // Never call the server with no secret, never say a card is bad when nothing was refused.
  const [rescan, setRescan] = useState('')
  // With no connection a scanned card waits for one (runCardFlow, for two minutes): say so instead of "Signing you in…".
  // A slow FIRST connect stays "Signing you in…"; only a real lack of connection is called out. The derived WORD is kept,
  // not Meteor.status(): that hands back the same object changed in place, so keeping it would never render again. `lost`
  // remembers a drop, so a retry does not flash "Signing you in…" (card-connect.mjs).
  const [connState, setConnState] = useState('working')
  useEffect(() => {
    let lost = false
    const comp = Tracker.autorun(() => {
      const s = Meteor.status()
      const online = typeof navigator !== 'undefined' ? navigator.onLine : true
      if (s.status === 'connected') lost = false
      else if (online === false || s.status === 'waiting' || s.status === 'offline' || s.status === 'failed') lost = true
      setConnState(cardConnectState(s.status, online, lost))
    })
    return () => comp.stop()
  }, [])

  // a class code being looked up. With no connection the page says so, and looks it up by itself when it is back.
  const [looking, setLooking] = useState(false)
  const lookRef = useRef(null) // the current lookup; a newer one, or leaving the page, puts it aside

  const linkRef = useRef(link)     // the current scan's link; a fresh scan in this tab replaces it
  const scanRef = useRef(null)     // the current scan: { at, givenUp, comp }. One object per scan, never reset in place,
                                   // so a scan a newer one replaced still reads its OWN state when its late answer lands.
  const deadlineRef = useRef(null) // the single two-minute timer, for the scan in hand

  const atCurrent = (scan) => scanRef.current === scan
  // This scan may still be sent: there is something to send (ready), the scan has not been given up, the connection is
  // up, and it is within the window — measured on the clock, not a timer, so a tablet that slept through is still caught.
  const canSend = (scan, ready) => Boolean(ready) && Boolean(scan) && !scan.givenUp &&
    Meteor.status().connected && Date.now() - scan.at < CARD_WINDOW_MS
  const canSendNow = (scan) => canSend(scan, linkRef.current.secret) // a card sends its secret
  const expiredFor = (scan) => !scan || scan.givenUp || Date.now() - scan.at >= CARD_WINDOW_MS
  const clearDeadline = () => { if (deadlineRef.current) { clearTimeout(deadlineRef.current); deadlineRef.current = null } }
  // the scan is good for CARD_WINDOW_MS from the scan; arm the timer only while something is actually waiting (the
  // connection to come back, or a login already sent), and clear it once a question or a problem is on the page so it
  // cannot wipe them. At the deadline giveUp shows `msg` and marks the scan given up, so a late answer is refused.
  const armDeadline = (scan, msg) => {
    clearDeadline()
    deadlineRef.current = setTimeout(() => { if (scan.comp) scan.comp.stop(); giveUp(scan, msg) }, Math.max(0, CARD_WINDOW_MS - (Date.now() - scan.at)))
  }
  // only the scan in hand may change the page; a scan a newer one replaced still marks itself given up
  const giveUp = (scan, msg) => { if (scan) scan.givenUp = true; if (!scan || atCurrent(scan)) { clearDeadline(); setChecking(false); setBusy(false); setConfirm(null); setRescan(msg) } }

  // A late answer to a scan we gave up: the server may have signed THIS connection in and armed a reconnect login
  // with its token. End it WITHOUT clearing the shared sign-in token — signOutHere would sign out a
  // child signed in in another tab. Stop the reconnect login, then drop the session so the server ends it at once (it
  // keeps a dropped session ~15 s with its account, so a plain reconnect could bring it back), then reconnect clean.
  // _reconnectStopper is private to accounts-base; the test guards this path.
  const endLateLogin = () => {
    try { if (Accounts._reconnectStopper) Accounts._reconnectStopper.stop() } catch (e) { /* private: best effort */ }
    Meteor.disconnect()
    Meteor.reconnect()
  }

  // The one sign-in under the common rule — used by the card AND the name pick. Don't send while offline or past the
  // window (nothing is queued); end a login whose answer lands too late; let only the scan in hand change the page.
  // `ready` is what there is to send; msgOffline shows when nothing was sent (the gate stopped it), msgExpired when a
  // sent login times out or is refused late, fallback when the server itself refuses.
  function guardedSignIn(scan, ready, params, msgOffline, msgExpired, fallback, onSuccess) {
    if (!canSend(scan, ready)) { giveUp(scan, msgOffline); return }
    if (atCurrent(scan)) { setConfirm(null); setBusy(true) }
    armDeadline(scan, msgExpired) // a button/tap comes after the question cleared the timer; cover the login in flight
    signInAs(
      params,
      (error) => {
        const cur = atCurrent(scan) // an older scan's answer must not touch the page OR the timer the newer scan is on
        if (cur) { clearDeadline(); setBusy(false) }
        if (!error) {
          // Meteor can replay the login by itself after the answer but before its data — no validateResult runs on
          // that replay, and it reports success here. If the scan is by now given up or old, undo it. signOutHere (this
          // page stays, with its sentence) clears the shared sign-in, which the replay used; if that was another tab's
          // child they are signed out and sign in again — the safe way to fail.
          if (expiredFor(scan)) { signOutHere(); if (cur) setRescan(msgExpired); return }
          if (cur) onSuccess()
          return
        }
        if (error.error === 'card-expired') { endLateLogin(); if (cur) setRescan(msgExpired); return } // sent, refused late
        // never sent: offline → try again when online; connected but past the window → ask for a fresh card
        if (error.error === 'card-not-ready') { if (cur) setRescan(Meteor.status().connected ? msgExpired : msgOffline); return }
        // given up while connected: the deadline already set the right sentence; a late server error must not overwrite it
        if (scan.givenUp) return
        if (cur) setProblem(reasonOf(error, fallback))
      },
      () => { // refuse a late/given-up answer before the client is logged in
        if (!expiredFor(scan)) return
        // stop the reconnect login here, before the throw: Meteor runs its failure hooks between the throw and the
        // callback, and a drop in that gap would otherwise run the reconnect step with this token
        try { if (Accounts._reconnectStopper) Accounts._reconnectStopper.stop() } catch (e) { /* private: best effort */ }
        throw new Meteor.Error('card-expired', msgExpired)
      },
      () => canSend(scan, ready),
    )
  }

  // Both roads — the automatic sign-in and the "Sign in as … instead?" button — go through the common gate, so a
  // press while offline is not queued and a press after the window does nothing. A card shows RESCAN either way.
  function cardSignIn(scan) {
    const { cardId, secret } = linkRef.current
    guardedSignIn(scan, secret, { kind: 'card', cardId, secret }, RESCAN, RESCAN,
      'That sign-in card does not work. Ask your teacher for a new one.', () => navigate('/classes', { replace: true }))
  }

  // Start (or, on a fresh scan, restart) the card flow: decide and sign in only once the connection is up and a
  // silently resuming login has settled, within CARD_WINDOW_MS of the scan; past that drop the secret and ask for a
  // fresh scan. Nothing is sent while offline. Returns a cleanup for this attempt.
  function runCardFlow() {
    if (scanRef.current) scanRef.current.givenUp = true // a fresh scan gives up the one before it
    const scan = { at: Date.now(), givenUp: false, comp: null }
    scanRef.current = scan
    setProblem(''); setConfirm(null); setRescan('')
    if (!linkRef.current.secret) { setChecking(false); setRescan(RESCAN); return () => { scan.givenUp = true } }
    setChecking(true)
    armDeadline(scan, RESCAN)
    scan.comp = Tracker.autorun((c) => {
      if (Meteor.loggingIn() || !Meteor.status().connected) return
      c.stop()
      if (expiredFor(scan)) { giveUp(scan, RESCAN); return }
      // decide by the same thing signInAs signs out on — an id. An id whose account has not loaded yet must NOT be taken
      // for "nobody is signed in" and signed out unasked; the account is read only for the name shown.
      if (!Meteor.userId()) { if (atCurrent(scan)) setChecking(false); cardSignIn(scan); return } // nobody signed in
      Meteor.callAsync('classes.lookupCard', { cardId: linkRef.current.cardId, secret: linkRef.current.secret })
        .then((out) => {
          const cur = atCurrent(scan)
          if (cur) setChecking(false)
          if (expiredFor(scan)) { if (cur) setRescan(RESCAN); return } // the window ran out while the card was looked up
          if (out?.mine) { if (cur) navigate('/classes', { replace: true }); return } // the same student scanning their own card
          if (!cur) return
          clearDeadline() // a question is up now, with its own buttons; the timer must not wipe it
          const current = Meteor.user()
          // decided by the account's own mark, never its name: a school-made student account (how class cards sign in)
          // almost always means the next child's turn, so switching leads; any other account keeps the safe default
          setConfirm({ you: signedInName(current), student: out?.name || 'a different student', youStudent: isStudentAccount(current) })
        })
        .catch((error) => {
          if (!atCurrent(scan)) return
          setChecking(false)
          clearDeadline() // a problem is on the page; the timer must not add the rescan sentence on top of it
          // the card could not be checked: say so and leave the person signed in, with no offer to switch
          setProblem(error?.error === 'too-many'
            ? 'Too many tries. Wait a minute and scan the card again.'
            : reasonOf(error, 'That sign-in card does not work. Ask your teacher for a new one.'))
        })
    })
    return () => { clearDeadline(); if (scan.comp) scan.comp.stop() }
  }

  useEffect(() => {
    // a secret stays out of the history and of anything that reads the address
    if (window.location.hash) window.history.replaceState(null, '', window.location.pathname)
    // code or a typed-code page (/c): look up a code link, and either way give the scan up on leave
    if (link.kind !== 'card') { if (link.kind === 'code') look(link.code); return () => { if (scanRef.current) scanRef.current.givenUp = true; lookRef.current?.stop(); lookRef.current = null } }
    let cleanup = runCardFlow()
    // A fresh scan in the SAME tab: the camera reopens /c/card/<id>#s=… over this page, and because only the hash
    // differs the browser does not load the page again — it just fires 'hashchange'. Pick up the new secret, take it
    // out of the address, and start a new scan with its own two minutes (what "Scan your card again." asks for). The
    // same lets a child scan again while the page is still waiting or already showing a problem.
    const onHash = () => {
      const next = readClassLink(window.location.pathname, window.location.hash)
      if (next.kind !== 'card' || !next.secret) return
      window.history.replaceState(null, '', window.location.pathname)
      linkRef.current = next
      cleanup()
      cleanup = runCardFlow()
    }
    window.addEventListener('hashchange', onHash)
    // leaving the page gives the current scan up, so a login still in flight is refused when its answer lands
    return () => { window.removeEventListener('hashchange', onHash); if (scanRef.current) scanRef.current.givenUp = true; cleanup() }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Asked only once the connection is there: pressing Next again and again while offline asks once, with the last code.
  async function look(value) {
    lookRef.current?.stop()
    const mine = { stop: () => {} }
    lookRef.current = mine
    const current = () => lookRef.current === mine
    setProblem(''); setLooking(true)
    try {
      await new Promise((resolve) => {
        const waiting = Tracker.autorun((c) => { if (Meteor.status().connected) { c.stop(); resolve() } })
        mine.stop = () => waiting.stop()
      })
      const out = await Meteor.callAsync('classes.lookupCode', value)
      if (current()) setFound(out)
    } catch (error) {
      if (current()) setProblem(reasonOf(error, 'That class code does not work. Check it with your teacher.'))
    }
    if (current()) setLooking(false)
  }
  // a code being changed is no longer the one asked for: Next asks again
  const putLookAside = () => { lookRef.current?.stop(); lookRef.current = null; setLooking(false) }
  // A name tap is a scan, like a card: it goes through the same gate and window. Tapped offline it sends nothing and
  // asks the child to pick again when they are back; sent but not finished in time, it cannot promise the name is
  // still free (the server gives a name out once), so it points them at the sign-in card, which works for a taken name.
  function pick(studentId) {
    if (scanRef.current) scanRef.current.givenUp = true // a fresh tap gives up the one before it
    const scan = { at: Date.now(), givenUp: false, comp: null }
    scanRef.current = scan
    clearDeadline(); setProblem(''); setRescan('')
    const secret = link.kind === 'code' ? (link.secret || null) : null
    guardedSignIn(scan, true, { kind: 'name', code, secret, studentId },
      "You're offline. Pick your name again when you're back online.",
      "We couldn't finish signing you in. Ask your teacher for a sign-in card.",
      'That did not work. Ask your teacher.', () => navigate('/classes', { replace: true }))
  }

  return (
    <Box component="main" sx={frame} data-class-join="">
      <Typography variant="h5" sx={{ mb: 2 }}>{found ? `Join ${found.className}` : 'Join your class'}</Typography>
      {link.kind === 'card' && (busy || checking) && !confirm && !problem && !rescan && (
        connState === 'working'
          ? <Typography role="status">Signing you in…</Typography>
          : connState === 'failed'
            ? <Typography role="status" data-class-join-failed="">We couldn&rsquo;t reach Slatebox. Close this page and scan your card again.</Typography>
            : <Typography role="status" data-class-join-offline="">You&rsquo;re offline. We&rsquo;ll sign you in as soon as you&rsquo;re back online.</Typography>
      )}
      {rescan && <Alert severity="info" sx={{ mt: 2 }} data-class-rescan="">{rescan}</Alert>}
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
              const switchBtn = <Button key="switch" fullWidth sx={{ minHeight: 44 }} variant={confirm.youStudent ? 'contained' : 'outlined'} autoFocus={confirm.youStudent} onClick={() => cardSignIn(scanRef.current)} disabled={busy} data-class-card-switch="">Sign in as {confirm.student}</Button>
              return confirm.youStudent ? [switchBtn, stayBtn] : [stayBtn, switchBtn]
            })()}
          </Box>
        </Box>
      )}
      {!found && link.kind !== 'card' && (
        <Box sx={{ display: 'flex', gap: 1 }}>
          <TextField label="Class code" value={code} onChange={(e) => { setCode(e.target.value); putLookAside() }} size="small" inputProps={{ autoCapitalize: 'characters' }} />
          <Button variant="contained" onClick={() => look(code)} disabled={!code.trim()}>Next</Button>
        </Box>
      )}
      {looking && !found && !problem && connState !== 'working' && (
        connState === 'failed'
          ? <Typography role="status" sx={{ mt: 2 }} data-class-join-failed="">We couldn&rsquo;t reach Slatebox. Load this page again.</Typography>
          : <Typography role="status" sx={{ mt: 2 }} data-class-join-offline="">You&rsquo;re offline. We&rsquo;ll find your class as soon as you&rsquo;re back online.</Typography>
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
