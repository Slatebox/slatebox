// The sign-in page's single sign-on parts (Login.jsx, a recipe's install account step): "Sign in with SSO", the
// work-email form that finds a team's connection, and Continue with your company under the email field. They load
// with those pages, never with the first load (perf/eager-headroom-1218: the text field and its inputs, about 10 KB
// brotli); sso.jsx keeps what every page needs (the gate, /sso/done, starting a sign-in).
import React, { useEffect, useState } from 'react'
import { useSearchParams } from '../router'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { discoverSso, startSso, useSso } from './sso'

const REFUSALS = {
  denied: 'Single sign-on was canceled.',
  account: 'Your single sign-on account cannot be used here. Ask your administrator.',
  'no-sign-in': 'That sign-in took too long or was started in another browser or tab. Try again.',
  'no-connection': 'That single sign-on connection is turned off or no longer exists. Ask your administrator.',
  discovery: 'Your identity provider could not be reached. Try again, or ask your administrator.',
  saml: 'Your identity provider\'s answer could not be accepted. Ask your administrator.',
  'too-many': 'Too many sign-ins were started from here. Wait a minute and try again.',
}

/** "Sign in with SSO" by address: the person types their work email and is sent to their company's sign-in. */
function SsoByEmail({ next, kept }) {
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [busy, setBusy] = useState(false)
  const [none, setNone] = useState(false)
  const go = async (event) => {
    event.preventDefault()
    setBusy(true)
    setNone(false)
    const found = await discoverSso(email)
    if (found) { startSso({ connectionId: found.connectionId, next, kept, email: email.trim() }); return }
    setBusy(false)
    setNone(true)
  }
  if (!open) {
    return (
      <Button id="ssoByEmail" type="button" fullWidth variant="text" color="primary" onClick={() => setOpen(true)}
        sx={{ textTransform: 'none', fontWeight: 600 }}>
        Sign in with SSO
      </Button>
    )
  }
  return (
    <Box component="form" onSubmit={go} noValidate data-sso-by-email="" sx={{ display: 'grid', gap: 1 }}>
      <TextField id="ssoEmail" size="small" fullWidth autoFocus type="email" label="Work email" autoComplete="email"
        value={email} onChange={(e) => { setEmail(e.target.value); setNone(false) }}
        helperText={none ? 'No single sign-on is set up for that address. Sign in with your password, or ask your administrator.' : 'We send you to your company\'s sign-in.'}
        error={none} />
      <Button type="submit" variant="contained" color="primary" disableElevation disabled={busy || !email.includes('@')}>
        {busy ? 'Finding your company…' : 'Continue'}
      </Button>
    </Box>
  )
}

/** The sign-in buttons, and the reason the last single sign-on did not work, if it did not. */
export function SsoSignIn({ next }) {
  const { enabled, label } = useSso()
  const [query] = useSearchParams()
  const refused = query.get('sso')
  // (under "SSO only" the page they asked for is in ?next=: SsoGate, sso.jsx; home is no place asked for)
  const back = next && next !== '/' ? next : query.get('next')
  const kept = Boolean(back) && back !== next
  return (
    <Box sx={{ mb: 2, display: 'grid', gap: 1 }}>
      {refused ? (
        <Typography role="alert" color="error" variant="body2">
          {REFUSALS[refused] || 'Single sign-on did not work. Try again, or ask your administrator.'}
        </Typography>
      ) : null}
      {enabled ? (
        <Button id="ssoSignIn" type="button" fullWidth variant="contained" color="primary" onClick={() => startSso({ next: back, kept })}>
          {label} &rarr;
        </Button>
      ) : null}
      <SsoByEmail next={back} kept={kept} />
    </Box>
  )
}

/**
 * Under the email field of the sign-in page: when the address belongs to a team's single sign-on,
 * a button that continues there, and (when the team requires it) the word that the password field
 * is not for this address. onRequired(true|false) lets the page hide its password field.
 */
export function SsoForAddress({ email, next, onRequired }) {
  const [found, setFound] = useState(null)
  useEffect(() => {
    let live = true
    const timer = setTimeout(async () => {
      const result = await discoverSso(email)
      if (!live) return
      setFound(result)
      onRequired?.(Boolean(result?.requireSso))
    }, 350)
    return () => { live = false; clearTimeout(timer) }
  }, [email, onRequired])
  if (!found) return null
  return (
    <Box data-sso-for-address={found.requireSso ? 'required' : 'offered'} sx={{ display: 'grid', gap: 1, my: 1 }}>
      {found.requireSso ? (
        <Typography variant="body2" role="status">Your company signs in with single sign-on.</Typography>
      ) : null}
      <Button type="button" fullWidth variant={found.requireSso ? 'contained' : 'outlined'} color="primary" disableElevation
        onClick={() => startSso({ connectionId: found.connectionId, next, email })}>
        Continue with {found.label} &rarr;
      </Button>
    </Box>
  )
}
