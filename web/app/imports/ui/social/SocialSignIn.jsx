// "Continue with Google / GitHub / Microsoft": one button per provider this server has set up (Admin >
// Sign-in providers), on the sign-in page, the guest's Save your work dialog and the account menu's
// Sign in dialog. No provider set up, or a server under "SSO only": nothing at all (no dead controls).
// The flow: imports/api/client/social-signin.js. How a sign-in ended is SocialSignInReturn.jsx's, in every page's first
// load; these buttons come with the pages and dialogs that show them (scripts/client-lazy-modules.test.mjs).
import React from 'react'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Divider from '@mui/material/Divider'
import Link from '@mui/material/Link'
import { Link as RouterLink } from '../router'
import { configuredProviders, signInButtons, startSocialSignIn } from '../../api/client/social-signin'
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
  // Until a provider the page was served with arrives, its button holds its place: shown, not pressable yet.
  const buttons = useTracker(() => signInButtons(), [])
  const providers = sso.only ? [] : buttons
  const phone = usePhoneView()
  if (!providers.length) return null
  return (
    <Box data-social-signin="" sx={{ display: 'grid', gap: 1.25, width: '100%', ...sx }}>
      {providers.map((provider) => (
        <Button key={provider.service} type="button" fullWidth variant="outlined" color="inherit" size="large" disabled={Boolean(provider.waiting)}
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
