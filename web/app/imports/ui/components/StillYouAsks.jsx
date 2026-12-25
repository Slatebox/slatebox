/* eslint-disable no-underscore-dangle */
// "Are you still Maya?": on a student's page whose account waits for the school to say whose it is (still-you.mjs says when).
// A page that is just opened draws nothing behind the question; an open one stays as it is under it, so nothing typed is lost.
// It comes on its own chunk, for students only (StillYou.jsx, which draws the page once this says so).
// The browser's own modal dialog: it lies over everything, and nothing under it can be clicked, reached by a key or read out.
import React, { useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { useLocation } from '../router'
import { HOLD_MS, STILL_KEY, keep, keptOf, stillYou } from '../../api/common/still-you.mjs'
import { namePart } from '../../api/common/person-name.mjs'
import { handOn } from '../../api/client/signOut'

const storage = () => { try { return window.localStorage } catch { return null } }
const FIELDS = { isAnonymous: 1, 'classroom.student': 1, 'classroom.askSince': 1, 'profile.firstName': 1 }
// how often a page nobody touches looks at the clock, and how often work in this tab is told to the others
const LOOK_MS = 15000

function Question({ name, onYes }) {
  const [busy, setBusy] = useState(false)
  const box = useRef(null)
  const title = useRef(null)
  useEffect(() => {
    if (!box.current.open) box.current.showModal()
    // (neither answer has the focus: a key held on the page before chooses nothing)
    title.current.focus()
  }, [])
  const no = () => { setBusy(true); handOn().catch(() => window.location.reload()) }
  return (
    <Box component="dialog" ref={box} aria-labelledby="sb-still-you" data-still-you="" closedby="none"
      onCancel={(event) => event.preventDefault()} onClose={() => box.current?.showModal()}
      sx={{ m: 0, p: 3, border: 0, width: '100vw', maxWidth: 'none', height: '100dvh', maxHeight: 'none', bgcolor: 'background.default', color: 'text.primary',
        '&[open]': { display: 'grid', placeContent: 'center' } }}>
      <Box sx={{ width: 'min(380px, calc(100vw - 48px))', display: 'grid', gap: 1.5 }}>
        <Typography id="sb-still-you" ref={title} tabIndex={-1} variant="h5" component="h1" sx={{ outline: 'none' }}>{name ? `Are you still ${name}?` : 'Is this your account?'}</Typography>
        <Typography>If somebody else is here now, press No. We sign this account out, and its slates stay where they are.</Typography>
        <Button variant="contained" disableElevation fullWidth sx={{ minHeight: 44 }} disabled={busy} onClick={onYes} data-still-you-yes="">{name ? `Yes, I’m ${name}` : 'Yes'}</Button>
        <Button variant="outlined" fullWidth sx={{ minHeight: 44 }} disabled={busy} onClick={no} data-still-you-no="">{busy ? 'Signing out…' : 'No, sign out'}</Button>
      </Box>
    </Box>
  )
}

/** signedIn: when somebody signed in in this page (ref, 0 for never); onDraw(true): the page may be drawn. */
export default function StillYouAsks({ signedIn, onDraw }) {
  const { pathname } = useLocation()
  const [, look] = useReducer((n) => n + 1, 0)
  const [late, setLate] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false)
  const page = useRef({ answered: signedIn.current > 0, at: signedIn.current, told: 0, asking: false })
  const { userId, user } = useTracker(() => ({ userId: Meteor.userId(), user: Meteor.user({ fields: FIELDS }) || null }), [])
  const came = typeof user?.isAnonymous === 'boolean'
  const before = keptOf(storage())
  const mine = before?.id === userId ? before : null
  // (until the account has come, and with no connection, what this browser kept of it)
  const student = came ? user.classroom?.student === true : Boolean(mine)
  const asks = came ? Boolean(student && user.classroom.askSince) : mine?.asks === true
  const name = namePart(user?.profile?.firstName) || mine?.name || ''

  const lastAt = (kept) => Math.max(page.current.at, kept?.id === userId ? kept.at : 0)
  const stateNow = (kept = keptOf(storage())) => stillYou({ userId, user, kept, path: pathname, late, now: Date.now(), answered: page.current.answered, at: lastAt(kept) })
  const saw = (force = false) => {
    const now = Date.now()
    page.current.at = now
    if (!asks || (!force && now - page.current.told < LOOK_MS)) return
    page.current.told = now
    keep(storage(), { id: userId, name, asks, at: now })
  }

  // the account came and nobody asks about it: whoever is here now goes on, also when the question comes later; who has
  // opened the page and only reads is at work too
  if (came && !asks) {
    page.current.answered = true
    page.current.at ||= Date.now()
  }
  const state = stateNow(before)
  page.current.asking = state === 'ask'

  useLayoutEffect(() => { if (state === 'open') onDraw(true) }, [state])

  // what the next page opened here goes by, before the server has answered it
  useEffect(() => {
    if (!came) return
    if (student) keep(storage(), { id: userId, name, asks, at: lastAt(keptOf(storage())) })
    else if (keptOf(storage())) try { storage().removeItem(STILL_KEY) } catch { /* storage is blocked */ }
  }, [userId, student, asks, name, came])

  useEffect(() => {
    if (late || state !== 'hold') return undefined
    const timer = setTimeout(() => setLate(true), HOLD_MS)
    return () => clearTimeout(timer)
  }, [late, state])

  // somebody signed in here just now: that is who is here
  useEffect(() => {
    const { stop } = Accounts.onLogin((login) => { if (login?.type !== 'resume') { page.current.answered = true; page.current.at = Date.now(); look() } })
    return stop
  }, [])

  useEffect(() => {
    if (!student) return undefined
    let swallow = 0
    const at = (event) => {
      // (whatever begins with the question already here is meant for it)
      if (page.current.asking) { swallow = 0; return }
      if (stateNow() === 'ask') {
        // the first key or click after a pause goes to the question, not to the page of whoever was here
        event.preventDefault()
        event.stopImmediatePropagation()
        // (a press of the mouse or a finger has its click still to come; a key has none)
        if (event.type === 'pointerdown') swallow = Date.now() + 700
        flushSync(look)
        return
      }
      saw()
    }
    const click = (event) => { if (Date.now() < swallow) { event.preventDefault(); event.stopImmediatePropagation() } }
    const back = () => { if (document.visibilityState === 'visible') look() }
    const timer = asks ? setInterval(look, LOOK_MS) : null
    window.addEventListener('pointerdown', at, true)
    window.addEventListener('keydown', at, true)
    window.addEventListener('click', click, true)
    document.addEventListener('visibilitychange', back)
    window.addEventListener('focus', back)
    return () => {
      clearInterval(timer)
      window.removeEventListener('pointerdown', at, true)
      window.removeEventListener('keydown', at, true)
      window.removeEventListener('click', click, true)
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('focus', back)
    }
  }, [student, asks, userId, name, pathname, late, came])

  const yes = () => { page.current.answered = true; saw(true); look() }
  return state === 'ask' ? <Question name={name} onYes={yes} /> : null
}
