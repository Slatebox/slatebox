// "Continue with Google / GitHub / Microsoft": one button per provider this server has set up (Admin >
// Sign-in providers), on the sign-in page, the guest's Save your work dialog and the account menu's
// Sign in dialog. No provider set up, or a server under "SSO only": nothing at all (no dead controls).
// The flow: imports/api/client/social-signin.js. SocialSignInReturn (mounted once, client/main.jsx)
// shows how a sign-in ended and, after a redirect, goes on to where the person was headed.
import React, { useEffect, useState } from 'react'
import { useTracker } from 'meteor/react-meteor-data'
import { useSetAtom } from 'jotai'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import Link from '@mui/material/Link'
import { Link as RouterLink, useNavigate } from '../router'
import { configuredProviders, expectedProviders, onSocialSignIn, providersKnown, startSocialSignIn } from '../../api/client/social-signin'
import { globalMessage, registrationDetails } from '../jotai/atoms'
import { useSso } from '../sso/sso'
import usePhoneView from '../common/usePhoneView'
import { looksLikeSchoolEmail } from './school-hint.mjs'

/** The providers to offer here (reactive): none under SSO only. */
export function useSocialProviders() {
  const sso = useSso()
  const providers = useTracker(() => configuredProviders(), [])
  return sso.only ? [] : providers
}

/**
 * The buttons. next: where to go once signed in. divider: the words of the line under them ("or"),
 * or null for none. email: the address typed in the form beside them, if any (the school line shows
 * only for a school's address: school-hint.mjs). Renders nothing when no provider is set up.
 */
export default function SocialSignIn({ next = '/', divider = 'or', email = '', sx = undefined }) {
  const sso = useSso()
  const known = useSocialProviders()
  // Until this server's providers arrive, the ones the page was served with hold their place: shown, not pressable yet.
  const [expected] = useState(expectedProviders)
  const waiting = useTracker(() => !providersKnown(), [])
  const providers = waiting && !sso.only ? expected : known
  const phone = usePhoneView()
  if (!providers.length) return null
  return (
    <Box data-social-signin="" sx={{ display: 'grid', gap: 1.25, width: '100%', ...sx }}>
      {providers.map((provider) => (
        <Button key={provider.service} type="button" fullWidth variant="outlined" color="inherit" size="large" disabled={waiting}
          data-social-provider={provider.service}
          // (a press carried over from the page the server painted may be too old for the browser to allow a window: there and back)
          onClick={(event) => startSocialSignIn(provider, { next, phone: phone || (!event.isTrusted && !globalThis.navigator?.userActivation?.isActive) })}
          sx={{ borderRadius: 6, textTransform: 'none', fontWeight: 600, borderColor: 'divider' }}>
          {provider.label}
        </Button>
      ))}
      {looksLikeSchoolEmail(email) && providers.some((p) => p.service === 'google' || p.service === 'microsoft') && (
        <Link component={RouterLink} to="/schools" variant="body2" underline="hover" data-social-schools="" sx={{ justifySelf: 'center', color: 'text.secondary' }}>
          School account blocked? See what to send your IT team
        </Link>
      )}
      {divider ? <Divider sx={{ mt: 1, color: 'text.secondary', fontSize: 14 }}>{divider}</Divider> : null}
    </Box>
  )
}

/** Mounted once inside the router: says how a provider's sign-in ended, and goes on after a redirect. */
export function SocialSignInReturn() {
  const setGlobalMessage = useSetAtom(globalMessage)
  const setRegistration = useSetAtom(registrationDetails)
  const navigate = useNavigate()
  useEffect(() => onSocialSignIn((result) => {
    if (result.ok) {
      // the guest's Save your work dialog has nothing left to do
      setRegistration((current) => (current?.registrationOpen ? { ...current, registrationOpen: false, registrationMessage: '' } : current))
      if (result.next && result.next !== `${window.location.pathname}${window.location.search}`) navigate(result.next)
      setGlobalMessage(result.text ? { visible: true, text: result.text, severity: 'success', autoHide: 8000 } : { visible: false })
    } else if (result.text) {
      setGlobalMessage({ visible: true, text: result.text, severity: 'error', autoHide: 12000 })
    }
  }), [setGlobalMessage, setRegistration, navigate])
  return null
}
