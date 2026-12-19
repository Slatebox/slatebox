// The sign-in page's passkey parts: the "Sign in with a passkey" button, and the browser's autofill
// (conditional UI), which offers this site's passkeys in the email field (autocomplete="username
// webauthn" on Login.jsx's field). Both end in the 'passkey' login handler (server/passkeys).
import React, { useEffect, useRef, useState } from 'react'
import Button from '@mui/material/Button'
import KeyIcon from '@mui/icons-material/Key'
import { PASSKEY_WORDS, browserErrorText } from './passkey-copy.mjs'
import { isGesture } from './passkey-request.mjs'
import { readSignInHint } from '../../api/common/sign-in-hint.mjs'
import { onEarlyPasskey } from '../../api/common/auth-hand-off.mjs'
import { autofillAvailable, browserHasPasskeys, cancelPasskeyPrompt, passkeysAvailable, signInWithPasskey } from './passkeys'

export default function PasskeySignIn({ onSignedIn, onError }) {
  const [available, setAvailable] = useState(() => readSignInHint(globalThis.document).passkeys && browserHasPasskeys()) // from the page itself, then the server's answer
  const [waiting, setWaiting] = useState(false)
  const mounted = useRef(true)
  const asked = useRef(false) // the prompt was asked for: the autofill request would end it

  useEffect(() => {
    mounted.current = true
    let autofill = false
    ;(async () => {
      const offered = await passkeysAvailable()
      if (!mounted.current) return
      setAvailable(offered)
      if (!offered) return
      // Autofill waits in the background until a passkey is picked in the email field. It is
      // conditional only: it never opens the passkey sheet by itself.
      if (!await autofillAvailable() || !mounted.current || asked.current) return
      autofill = true
      // Nobody asked for anything yet: a device that cannot, or a busy server, is told only to someone who presses the
      // button or picked a passkey here.
      let picked = false
      try {
        if (await signInWithPasskey({ autofill: true, onPicked: () => { picked = true } }) && mounted.current) onSignedIn()
      } catch (error) {
        const text = picked ? browserErrorText(error) : null
        if (text && mounted.current) onError(text)
      }
    })()
    return () => {
      mounted.current = false
      if (autofill) cancelPasskeyPrompt()
    }
  }, [])

  const start = async (event) => {
    // Only the person's own click opens the passkey prompt (never a script or a page load).
    if (!isGesture(event)) return
    await ask()
  }
  async function ask() {
    asked.current = true
    setWaiting(true)
    try {
      // This replaces the autofill request; the browser shows its passkey prompt.
      if (await signInWithPasskey({ gesture: true }) && mounted.current) onSignedIn()
    } catch (error) {
      const text = browserErrorText(error)
      if (text && mounted.current) onError(text)
    } finally {
      if (mounted.current) setWaiting(false)
    }
  }
  // Their own click too, made on the page the server painted before this one was here (auth-hand-off.mjs).
  const asking = useRef(ask)
  asking.current = ask
  useEffect(() => (available ? onEarlyPasskey(() => asking.current()) : undefined), [available])

  if (!available) return null
  return (
    <Button id="passkeySignIn" type="button" fullWidth variant="outlined" color="primary" size="large" disableElevation
      startIcon={<KeyIcon />} onClick={start} disabled={waiting} sx={{ mt: 1, mb: 1, borderRadius: 6 }}>
      {waiting ? PASSKEY_WORDS.signingIn : PASSKEY_WORDS.signIn}
    </Button>
  )
}
