// "Sign in with SSO" in the browser. The server's own connection (a self-hosted server's bundled
// Keycloak) comes from the public settings (Meteor.settings.public.sso: { enabled, only, label })
// and has its own button. A team's connection is found by address: the person types their email,
// /sso/discover answers which connection signs it in. The server does the OpenID Connect and SAML
// work; the browser only follows redirects and trades the one-time ticket from /sso/done for a
// Meteor session.
// The sign-in page's parts (Sign in with SSO, by address, Continue with your company) are in sso-sign-in.jsx: they load
// with the sign-in page, so the first load of every page carries no text field (perf/eager-headroom-1218).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { useTracker } from 'meteor/react-meteor-data'
import { getOpenPage } from '../../api/client/offlineDevice'
import { leavesTogether } from '../../api/client/signOut'
import { afterReloadWaiting, sayAfterReload } from '../common/after-reload-message.mjs'
import { keepPlace, takePlace, wholePlace } from '../../api/common/signin-place.mjs'
import { Navigate, useLocation, useNavigate } from '../router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'

export function useSso() {
  const sso = Meteor.settings.public?.sso
  return {
    enabled: sso?.enabled === true,
    only: sso?.enabled === true && sso?.only === true,
    label: sso?.label || 'Sign in with SSO',
  }
}

// When the server ends a session (single sign-on access was removed, or a team's session length
// ran out), it closes the connection and refuses the tab's resume on reconnect. Meteor's client can
// then keep showing the old account with its method queue stalled, so watch for that refusal and
// sign the tab out with a reload.
if (Meteor.isClient) {
  Meteor.connection._stream.on('message', (raw) => {
    if (typeof raw !== 'string' || !raw.includes('"error"') || !Meteor.userId()) return
    let message
    try { message = JSON.parse(raw) } catch { return }
    // a session a deleted team's sign-on made says so (details.ended, server/sso/index.js endedSessionWords): said again
    // once the page has loaded, as the reload would lose it
    const ended = message?.msg === 'result' && message.error?.error === 403 && message.error?.details?.ended === true
    const refused = ended || (message?.msg === 'result' && message.error?.error === 403 &&
      /logged out by the server|no longer has access|single sign-on session ended|your company signs in with single sign-on|account is turned off/i.test(message.error.reason || ''))
    if (!refused) return
    // the tab that deleted the team keeps its own answer (it says the same ways, and what was removed): another tab of
    // this browser shares its session, so this tab can be refused as well
    if (ended && !afterReloadWaiting(window.sessionStorage)) sayAfterReload(window.sessionStorage, message.error.reason)
    // the open slate keeps what its person was writing for them first (offlineCanvas.js), for at most a second
    const kept = Promise.race([getOpenPage()?.sessionEnded?.(), new Promise((resolve) => { setTimeout(resolve, 1000) })]).catch(() => {})
    kept.then(() => Accounts.makeClientLoggedOut()).finally(() => { if (!leavesTogether()) window.location.reload() })
  })
}

const samePath = (next) => (typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : '/')

// The sign-in is bound to this tab: a random value kept in sessionStorage goes to /sso/start and
// is needed again to redeem the ticket, so a /sso/done link from someone else's sign-in cannot
// sign this browser in to their account.
const VERIFIER_KEY = 'slatebox.sso.verifier'
function newVerifier() {
  const bytes = new Uint8Array(32)
  window.crypto.getRandomValues(bytes)
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
function takeVerifier() {
  try {
    const verifier = window.sessionStorage.getItem(VERIFIER_KEY)
    window.sessionStorage.removeItem(VERIFIER_KEY)
    return verifier
  } catch {
    return null
  }
}

const tab = () => { try { return window.sessionStorage } catch { return null } }

/**
 * Start a sign-in with a connection (none: the server's own), bound to this tab. A project link's key in `next` stays in the
 * tab (signin-place.mjs). kept: `next` is what the gate left in the address, whose whole place this tab holds already.
 */
export function startSso({ connectionId, next, email, kept = false } = {}) {
  const verifier = newVerifier()
  try { window.sessionStorage.setItem(VERIFIER_KEY, verifier) } catch { /* the sign-in then fails at /sso/done */ }
  const params = new URLSearchParams({ next: keepPlace(kept ? wholePlace(samePath(next), tab()) : samePath(next), tab()), verifier })
  if (connectionId) params.set('c', connectionId)
  if (email) params.set('email', email)
  window.location.assign('/sso/start?' + params)
}

/** Which of a team's connections signs in this address: { connectionId, label, requireSso } or null. */
export async function discoverSso(email) {
  const address = String(email || '').trim()
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) return null
  try {
    const response = await fetch('/sso/discover', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: address }), credentials: 'same-origin',
    })
    if (!response.ok) return null
    const found = await response.json()
    return found?.connectionId ? found : null
  } catch {
    return null
  }
}

/** /sso/done#ticket=…&next=… : finish the sign-in the server started. */
export function SsoDone() {
  const navigate = useNavigate()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const fragment = new URLSearchParams(window.location.hash.slice(1))
    const ticket = fragment.get('ticket')
    const next = takePlace(samePath(fragment.get('next')), tab())
    // The ticket works once; keep it out of the history and of anything that reads the address.
    window.history.replaceState(null, '', '/sso/done')
    const verifier = takeVerifier()
    if (!ticket || !verifier) { setFailed(true); return }
    Accounts.callLoginMethod({
      methodArguments: [{ ssoTicket: ticket, ssoVerifier: verifier }],
      userCallback: (error) => (error ? setFailed(true) : navigate(next, { replace: true })),
    })
  }, [navigate])
  if (failed) return <Navigate replace to="/login?sso=no-sign-in" />
  return <Box component="main" sx={{ p: 3 }}><Typography role="status">Signing you in…</Typography></Box>
}

// /draw too: it shows only what its own link carries, nothing of this server's, and a sign-in on the way would lose the
// link's fragment. Edit and Share there open a slate, which asks for the sign-in.
const OPEN_PATHS = [/^\/login(\/|$)/, /^\/sso\//, /^\/draw\/?$/]

/** Under "SSO only", everything but the sign-in page needs a signed-in, non-guest account. */
export function SsoGate() {
  const { only } = useSso()
  const location = useLocation()
  const { user, pending } = useTracker(() => ({ user: Meteor.user(), pending: Meteor.loggingIn() || (Meteor.userId() && !Meteor.user()) }), [])
  if (!only || pending) return null
  if (user && !user.isAnonymous) return null
  if (OPEN_PATHS.some(path => path.test(location.pathname))) return null
  // (the sign-in page's address names the place without a project link's key: signin-place.mjs)
  const next = keepPlace(location.pathname + location.search, tab())
  return <Navigate replace to={'/login?next=' + encodeURIComponent(next)} />
}
