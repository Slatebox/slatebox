import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink, useSearchParams } from '../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import Typography from '@mui/material/Typography'
import VerifiedIcon from '@mui/icons-material/Verified'
import CONSTANTS from '../../api/common/constants'
import BrandBar from '../common/BrandBar'
import { tokenPermissions } from '../../api/common/token-permissions.mjs'
import { privacySignal } from '../../api/common/growth.mjs'
import { AccountActions, AccountNote, AccountPage, AccountPanel, AccountSection, FinePrint, SPACE } from '../common/AccountLayout'

// /oauth/consent?request=<id>: an MCP app (Claude, ChatGPT, an editor) asked to act as this
// person on the hosted MCP endpoint. The server checked the app and where it returns; the person
// sees its name (which the app chose itself), that address, and each permission, and allows or
// denies. Allowing sends the browser back to the app with a one-time code (server/oauth).
// Slatebox's own app (a first-party client, request.client.verified: the iPhone and Android app)
// is named as verified, never with the unchecked-app warning. Reading is what it is for; each other
// permission it asked for (adding photos) is a box the person may untick.
// request.update: an app already connected asks for more (Profile → Developer, "Update access"); the page
// lists what it has and asks only for the new permissions, and answering goes back to Profile → Developer.
export default function OAuthConsent() {
  const [query] = useSearchParams()
  const requestId = query.get('request') || ''
  const { user, loggingIn } = useTracker(() => ({ user: Meteor.user(), loggingIn: Meteor.loggingIn() }), [])
  const [request, setRequest] = React.useState(undefined)
  const [chosen, setChosen] = React.useState([])
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  // A consent page inside someone else's frame could be clicked through without being seen.
  const framed = typeof window !== 'undefined' && window.top !== window.self

  React.useEffect(() => {
    let live = true
    Meteor.callAsync(CONSTANTS.methods.oauth.describe, { requestId })
      .then((found) => {
        if (!live) return
        setRequest(found)
        setChosen(found ? found.scopes : [])
      })
      .catch((requestError) => live && setError(requestError.reason || requestError.message))
    return () => {
      live = false
    }
  }, [requestId])

  const answer = async (allow) => {
    setBusy(true)
    setError('')
    try {
      const decided = await Meteor.callAsync(CONSTANTS.methods.oauth.decide, { requestId, allow, scopes: chosen, quiet: privacySignal() })
      window.location.assign(decided.redirectTo)
    } catch (requestError) {
      setError(requestError.reason || requestError.message)
      setBusy(false)
    }
  }

  const signIn = `/login?oauth=${encodeURIComponent(requestId)}`
  const signUp = `/signup?oauth=${encodeURIComponent(requestId)}`
  let body
  if (framed) {
    body = <Alert severity="error">Open this page in its own browser tab to connect an app.</Alert>
  } else if (request === undefined || loggingIn) {
    body = <FinePrint>Loading…</FinePrint>
  } else if (request === null) {
    body = (
      <AccountSection title="This request has ended">
        <Typography>
          It was already answered or waited more than ten minutes. Start connecting again from the app.
        </Typography>
      </AccountSection>
    )
  } else if (!user || user.isAnonymous) {
    body = (
      <AccountSection title={`Sign in to connect ${request.client.name}`}>
        <Typography>
          {request.client.name} wants to use Slatebox for you. Sign in, or create a free account, first;
          {user?.isAnonymous ? ' a guest account cannot connect apps. Your slates come with you.' : ' you come back here after.'}
        </Typography>
        <AccountActions>
          <Button variant="contained" component={RouterLink} to={signIn}>Sign in</Button>
          <Button variant="outlined" component={RouterLink} to={signUp}>Create an account</Button>
        </AccountActions>
      </AccountSection>
    )
  } else if (request.update) {
    // An app the person connected before asks for more (Profile → Developer, "Update access"). Only the new
    // permissions are boxes; what it has already is listed. Answering goes back to Profile → Developer.
    const offered = tokenPermissions.filter(({ scope }) => request.scopes.includes(scope))
    const held = tokenPermissions.filter(({ scope }) => request.held.includes(scope))
    body = (
      <>
        <AccountSection title={`Let ${request.client.name} do more?`}>
          <Typography>
            You connected it before. Choose what else it may do, as you. You can disconnect it at any time in Profile → Developer.
          </Typography>
          {held.length > 0 && (
            <AccountNote>
              <Typography variant="subtitle2">It can already</Typography>
              <FinePrint>{held.map(({ label }) => label).join(' · ')}</FinePrint>
            </AccountNote>
          )}
        </AccountSection>
        <AccountSection title="Also allow">
          <Box component="fieldset" disabled={busy} sx={{ border: 0, m: 0, p: 0, display: 'grid', gap: SPACE.hair }}>
            {offered.map(({ scope, label, explain }) => (
              <FormControlLabel
                key={scope}
                sx={{ alignItems: 'flex-start' }}
                label={(
                  <Box sx={{ pt: '9px' }}>
                    <Typography variant="body2">{label}</Typography>
                    <Typography variant="caption" color="text.secondary">{explain}</Typography>
                  </Box>
                )}
                control={(
                  <Checkbox
                    size="small"
                    checked={chosen.includes(scope)}
                    onChange={(event) => {
                      const { checked } = event.target
                      setChosen((current) => (checked ? [...current, scope] : current.filter((item) => item !== scope)))
                    }}
                  />
                )}
              />
            ))}
          </Box>
          {error && <Alert severity="error">{error}</Alert>}
          <AccountActions>
            <Button variant="contained" onClick={() => answer(true)} disabled={busy || !chosen.length}>
              Allow
            </Button>
            <Button variant="outlined" onClick={() => answer(false)} disabled={busy}>
              Not now
            </Button>
          </AccountActions>
          <FinePrint sx={{ mt: SPACE.text }}>Signed in as {user.emails?.[0]?.address || 'you'}.</FinePrint>
        </AccountSection>
      </>
    )
  } else if (request.client.verified) {
    const offered = tokenPermissions.filter(({ scope }) => request.scopes.includes(scope))
    const photos = request.scopes.includes('slates:add-photo')
    body = (
      <>
        <AccountSection title={`Allow ${request.client.name} to open your slates?`}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: SPACE.hair, color: 'success.main', mb: SPACE.tight }}>
            <VerifiedIcon fontSize="small" aria-hidden />
            <Typography variant="subtitle2" component="p">Verified: this is Slatebox’s own app</Typography>
          </Box>
          <Typography>
            {photos
              ? 'It shows you the slates you can open, as you. It reads, and if you allow it, adds the photos you take to slates you can edit. It cannot change, share or delete anything else.'
              : 'It shows you the slates you can open, as you. It only reads: it cannot change, share or delete anything.'}
            {' '}You can disconnect it at any time in Profile → Developer.
          </Typography>
          <AccountNote>
            <Typography variant="subtitle2">After you answer, you go back to the app</Typography>
          </AccountNote>
        </AccountSection>
        <AccountSection title="It can">
          <Box component="fieldset" disabled={busy} sx={{ border: 0, m: 0, p: 0, display: 'grid', gap: SPACE.tight }}>
            {offered.map(({ scope, label, explain }) => (scope === 'slates:read' ? (
              <Box key={scope} sx={{ pl: 4 }}>
                <Typography variant="body2">{label} (read only)</Typography>
                <Typography variant="caption" color="text.secondary">{explain}</Typography>
              </Box>
            ) : (
              <FormControlLabel
                key={scope}
                sx={{ alignItems: 'flex-start' }}
                label={(
                  <Box sx={{ pt: '9px' }}>
                    <Typography variant="body2">{label}</Typography>
                    <Typography variant="caption" color="text.secondary">{explain}</Typography>
                  </Box>
                )}
                control={(
                  <Checkbox
                    size="small"
                    checked={chosen.includes(scope)}
                    onChange={(event) => {
                      const { checked } = event.target
                      setChosen((current) => (checked ? [...current, scope] : current.filter((item) => item !== scope)))
                    }}
                  />
                )}
              />
            )))}
          </Box>
          {error && <Alert severity="error">{error}</Alert>}
          <AccountActions>
            <Button variant="contained" onClick={() => answer(true)} disabled={busy || !chosen.length}>
              Allow
            </Button>
            <Button variant="outlined" onClick={() => answer(false)} disabled={busy}>
              Deny
            </Button>
          </AccountActions>
          <FinePrint sx={{ mt: SPACE.text }}>Signed in as {user.emails?.[0]?.address || 'you'}.</FinePrint>
        </AccountSection>
      </>
    )
  } else {
    const offered = tokenPermissions.filter(({ scope }) => request.scopes.includes(scope))
    body = (
      <>
        <AccountSection title={`Allow ${request.client.name} to use your Slatebox?`}>
          <Typography>
            It acts as you, with the permissions you tick below, on the slates you can open. You can
            disconnect it at any time in Profile → Developer.
          </Typography>
          <AccountNote>
            <Typography variant="subtitle2">After you answer, you go back to {request.client.redirectHost}</Typography>
            <FinePrint>
              Slatebox has not checked this app. The name above is the one the app gave. Allow it only if you
              started connecting it just now.
            </FinePrint>
          </AccountNote>
        </AccountSection>
        <AccountSection title="Permissions">
          <Box component="fieldset" disabled={busy} sx={{ border: 0, m: 0, p: 0, display: 'grid', gap: SPACE.hair }}>
            <Typography component="legend" variant="subtitle2" sx={{ mb: SPACE.tight }}>
              {request.client.name} asked for
            </Typography>
            {offered.map(({ scope, label, explain }) => (
              <FormControlLabel
                key={scope}
                sx={{ alignItems: 'flex-start' }}
                label={(
                  <Box sx={{ pt: '9px' }}>
                    <Typography variant="body2">{label}</Typography>
                    <Typography variant="caption" color="text.secondary">{explain}</Typography>
                  </Box>
                )}
                control={(
                  <Checkbox
                    size="small"
                    checked={chosen.includes(scope)}
                    onChange={(event) => {
                      const { checked } = event.target
                      setChosen((current) => (checked ? [...current, scope] : current.filter((item) => item !== scope)))
                    }}
                  />
                )}
              />
            ))}
          </Box>
          {error && <Alert severity="error">{error}</Alert>}
          <AccountActions>
            <Button variant="contained" onClick={() => answer(true)} disabled={busy || !chosen.length}>
              Allow
            </Button>
            <Button variant="outlined" onClick={() => answer(false)} disabled={busy}>
              Deny
            </Button>
          </AccountActions>
          <FinePrint sx={{ mt: SPACE.text }}>Signed in as {user.emails?.[0]?.address || 'you'}.</FinePrint>
        </AccountSection>
      </>
    )
  }

  return (
    <Box sx={{ minHeight: '100svh', bgcolor: 'background.default' }}>
      <BrandBar />
      <Box sx={{ maxWidth: 760, mx: 'auto', px: 3, pt: { xs: 2, sm: 3 } }}>
        <AccountPage title="Connect an app">
          <AccountPanel>
            {error && (request === undefined || request === null || !user) && <Alert severity="error">{error}</Alert>}
            {body}
          </AccountPanel>
        </AccountPage>
      </Box>
    </Box>
  )
}
