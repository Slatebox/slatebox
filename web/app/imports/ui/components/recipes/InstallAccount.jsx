// The recipe install wizard's Account step (/recipes/install/:key, signed out or a guest): make an
// account or sign in right here, and the wizard goes on at the same address. Create an account starts a
// guest and opens the account form over the wizard (as /signup does); signing in takes an email and a
// password, an email link or single sign-on, each coming back to this address (the login
// return keeps /recipes/install/... for thirty minutes, login-return.mjs).
import React, { useState } from 'react'
import PropTypes from 'prop-types'
import { Meteor } from 'meteor/meteor'
import { useSetAtom } from 'jotai'
import { Link as RouterLink } from 'react-router-dom'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import createAnonymousUser from '../../../api/client/createAnonymousUser'
import { rememberLoginReturn } from '../../../api/common/login-return.mjs'
import { rememberSignedIn } from '../../common/accountCopy.mjs'
import { registrationDetails } from '../../jotai/atoms'
import { SsoSignIn } from '../../sso/sso'

export default function InstallAccount({ returnTo }) {
  const setRegistration = useSetAtom(registrationDetails)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState('')
  const [note, setNote] = useState({ text: '', error: false })
  async function createAccount() {
    setBusy('signup'); setNote({ text: '', error: false })
    try {
      if (!Meteor.userId()) await createAnonymousUser()
      // once the account is made the dialog closes and the wizard goes on behind it; an email that has an
      // account already signs in (or resets its password) and comes back here
      setRegistration({
        type: 'registration', registrationOpen: true, intent: 'signup', returnAfterSave: true, loginReturn: returnTo,
        registrationMessage: 'Make your account, then this recipe setup goes on where you are.', savedNote: 'Your account is ready, and the recipe setup goes on.',
      })
    } catch {
      setNote({ text: 'Your account could not be started. Check your connection and try again.', error: true })
    } finally { setBusy('') }
  }
  function signIn(e) {
    e.preventDefault()
    setBusy('signin'); setNote({ text: '', error: false })
    Meteor.loginWithPassword(email.trim(), password, (err) => {
      setBusy('')
      if (err) setNote({ text: 'That email and password don’t match. Try again, or reset your password.', error: true })
      else rememberSignedIn(globalThis.localStorage)
    })
  }
  async function emailLink() {
    if (!email.trim()) { setNote({ text: 'Enter your email address and we’ll send you a sign-in link.', error: true }); return }
    rememberLoginReturn(localStorage, returnTo, Date.now())
    const sent = await Meteor.callAsync(CONSTANTS.methods.users.generateSpecialUseLoginToken, { email: email.trim(), asEmail: true }).catch(() => false)
    setNote(sent ? { text: 'Check your inbox: the link in our email signs you in and brings you back here.', error: false } : { text: 'We couldn’t send a sign-in link to that address. Check the email and try again.', error: true })
  }
  return (
    <Box sx={{ display: 'grid', gap: 2, maxWidth: 420 }} data-install-account="">
      <Typography>It runs for you, with your own connections, so it needs your Slatebox account. You come back to this step either way.</Typography>
      <Button variant="contained" disableElevation size="large" onClick={createAccount} disabled={Boolean(busy)} data-install-signup="">Create an account</Button>
      <Divider>or sign in</Divider>
      <SsoSignIn next={returnTo} />
      <Box component="form" onSubmit={signIn} noValidate sx={{ display: 'grid', gap: 1.5 }}>
        <TextField size="small" label="Email address" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />
        <TextField size="small" label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', justifyContent: 'space-between' }}>
          <Button size="small" onClick={emailLink} disabled={Boolean(busy)}>Email me a sign-in link</Button>
          <Button size="small" component={RouterLink} to="/recover" onClick={() => rememberLoginReturn(localStorage, returnTo, Date.now())}>Forgot password?</Button>
        </Box>
        <Button type="submit" variant="outlined" disabled={Boolean(busy) || !email.trim() || !password} data-install-signin="">Sign in</Button>
      </Box>
      {note.text && <Typography role={note.error ? 'alert' : 'status'} color={note.error ? 'error' : 'text.primary'} variant="body2">{note.text}</Typography>}
    </Box>
  )
}
InstallAccount.propTypes = { returnTo: PropTypes.string.isRequired }
