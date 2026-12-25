// "Log in with Clever" and "Log in with ClassLink" on the sign-in page (Slatebox Classes). Shown only
// for the vendors this server has set up (Admin › AI control › Integration apps), so there is never a
// button that cannot work. The tab keeps a random verifier; only its hash goes into the sign-in.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { readSignInHint } from '../../api/common/sign-in-hint.mjs'
import { PROVIDER_NAMES, VERIFIER_KEY, newVerifier, startUrl } from './school-signin.mjs'

export default function SchoolSignInButtons({ next = '/classes' }) {
  const [providers, setProviders] = useState(() => readSignInHint(globalThis.document).school) // from the page itself, then the server's answer
  useEffect(() => {
    let live = true
    Meteor.callAsync('classes.signInOptions').then((r) => live && setProviders(r?.providers || []), () => {})
    return () => { live = false }
  }, [])
  if (!providers.length) return null
  const go = (provider) => {
    const verifier = newVerifier()
    try { window.sessionStorage.setItem(VERIFIER_KEY, verifier) } catch { /* storage full: the sign-in then says it did not finish */ }
    window.location.assign(startUrl(provider, verifier, next))
  }
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1, mt: 1, mb: 1.25 }} data-school-signin="">
      {providers.map((p) => <Button key={p} data-school-provider={p} variant="outlined" fullWidth onClick={() => go(p)}>Log in with {PROVIDER_NAMES[p]}</Button>)}
    </Box>
  )
}
