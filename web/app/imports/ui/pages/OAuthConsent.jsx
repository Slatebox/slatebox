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
import { isStudentAccount, STUDENT_APP_ASKS } from '../../api/common/classroom.mjs'
import { tokenPermissions } from '../../api/common/token-permissions.mjs'
import { privacySignal } from '../../api/common/growth.mjs'
import { connectSignInCopy, connectTitle } from '../../api/common/oauth-connect-copy.mjs'
import SocialSignIn, { useSocialProviders } from '../social/SocialSignIn'
import { AccountActions, AccountNote, AccountPage, AccountPanel, AccountSection, FinePrint, SignedInAs, SPACE } from '../common/AccountLayout'

// /oauth/consent?request=<id>: an MCP app (Claude, ChatGPT, an editor) asked to act as this
// person on the hosted MCP endpoint. The server checked the app and where it returns; the person
// sees its name (which the app chose itself), that address, and each permission, and allows or
// denies. Allowing sends the browser back to the app with a one-time code (server/oauth).
// Slatebox's own app (a first-party client, request.client.verified: the iPhone and Android app)
// is named as verified, never with the unchecked-app warning. Reading is what it is for; each other
// permission it asked for (adding photos) is a box the person may untick.
// request.update: an app already connected asks for more (Profile → Developer, "Update access"); the page
// lists what it has and asks only for the new permissions, and answering goes back to Profile → Developer.
// request.forTeam: such an app was connected while the person was in no team, and is asked about for their team now;
// request.team.why: the team's own rule against it, said in place of an Allow.
// The team it will act for is the one the server names with the request (request.team), shown and sent back with the
// answer: this page is outside <App/>, where nothing else says which team the person is in.
// Signed out (or a guest), the page is the sign-in step itself: it says what is being connected ("Connect
// Slatebox to Claude") and offers Continue with Google / GitHub / Microsoft right here, coming back to this
// page; email sign-in and Create an account return here too (?oauth=). oauth-connect-copy.mjs has the words.
export default function OAuthConsent() {
  const [query] = useSearchParams()
  const requestId = query.get('request') || ''
  const { user, userId, loggingIn } = useTracker(() => ({ user: Meteor.user(), userId: Meteor.userId() || null, loggingIn: Meteor.loggingIn() }), [])
  // What the server said of the request, and to whom: someone who signs in on this page asks again, for their own team.
  const [told, setTold] = React.useState(null)
  const asked = `${requestId} ${userId || ''}`
  const request = told?.asked === asked ? told.found : undefined
  const waits = loggingIn && !userId
  const [chosen, setChosen] = React.useState([])
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  // A consent page inside someone else's frame could be clicked through without being seen.
  const framed = typeof window !== 'undefined' && window.top !== window.self
  // Google / GitHub / Microsoft, as set up on this server (none: only the email buttons show).
  const providers = useSocialProviders()

  React.useEffect(() => {
    if (waits) return undefined
    let live = true
    setError('')
    Meteor.callAsync(CONSTANTS.methods.oauth.describe, { requestId })
      .then((found) => {
        if (!live) return
        setTold({ asked, found })
        setChosen(found ? found.scopes : [])
      })
      .catch((requestError) => live && setError(requestError.reason || requestError.message))
    return () => {
      live = false
    }
  }, [asked, waits])

  const answer = async (allow) => {
    setBusy(true)
    setError('')
    try {
      const decided = await Meteor.callAsync(CONSTANTS.methods.oauth.decide, { requestId, allow, scopes: chosen, teamId: request.team && request.team.id, quiet: privacySignal() })
      window.location.assign(decided.redirectTo)
    } catch (requestError) {
      setError(requestError.reason || requestError.message)
      setBusy(false)
    }
  }

  const signIn = `/login?oauth=${encodeURIComponent(requestId)}`
  const signUp = `/signup?oauth=${encodeURIComponent(requestId)}`
  // Where a provider's sign-in comes back to: this page (SocialSignInReturn goes on to it after a redirect).
  const here = `/oauth/consent?request=${encodeURIComponent(requestId)}`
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
    const words = connectSignInCopy(request.client.name, { guest: Boolean(user?.isAnonymous), oneTap: providers.length > 0 })
    body = (
      <AccountSection title={words.heading}>
        <Typography data-connect-signin-lede="" sx={{ mb: SPACE.block }}>{words.lede}</Typography>
        <SocialSignIn next={here} divider="or with email" sx={{ maxWidth: 420 }} />
        <AccountActions>
          <Button variant="contained" component={RouterLink} to={signUp}>Create an account</Button>
          <Button variant="outlined" component={RouterLink} to={signIn}>Sign in</Button>
        </AccountActions>
      </AccountSection>
    )
  } else if (isStudentAccount(user)) {
    body = (
      <AccountSection>
        <Typography data-connect-student="">{STUDENT_APP_ASKS}</Typography>
        {error && <Alert severity="error">{error}</Alert>}
        <AccountActions>
          {/* a no, so the app that asked hears it (access_denied) and does not wait */}
          <Button variant="contained" onClick={() => answer(false)} disabled={busy}>{request.update ? 'Go back' : `Go back to ${request.client.name}`}</Button>
        </AccountActions>
        <FinePrint sx={{ mt: SPACE.text }}>Signed in as {user.emails?.[0]?.address || user.profile?.firstName || 'you'}.</FinePrint>
      </AccountSection>
    )
  } else if (request.forTeam) {
    const team = request.team.name || 'your team'
    const held = tokenPermissions.filter(({ scope }) => request.held.includes(scope))
    body = (
      <AccountSection title={`Let ${request.client.name} act for ${team}?`}>
        <Typography>You connected it before you joined {team}.</Typography>
        {request.team.why ? <Typography data-team-rule="">{request.team.why}</Typography> : (
          <>
            <Typography>
              If you allow it, it can also do what is for the whole team: share things with everyone in {team}, and change the
              team’s settings where you may. It keeps the permissions it has, and never does more than you may do yourself.
            </Typography>
            {held.length > 0 && (
              <AccountNote>
                <Typography variant="subtitle2">Its permissions</Typography>
                <FinePrint>{held.map(({ label }) => label).join(' · ')}</FinePrint>
              </AccountNote>
            )}
            <Typography>
              From then on it works only while {team} is the team you are in, and stops if you leave it. You can disconnect it at
              any time in Profile → Developer.
            </Typography>
          </>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        <AccountActions>
          {!request.team.why && <Button variant="contained" onClick={() => answer(true)} disabled={busy}>Allow</Button>}
          <Button variant="outlined" onClick={() => answer(false)} disabled={busy}>{request.team.why ? 'Go back' : 'Not now'}</Button>
        </AccountActions>
        <SignedInAs user={user} team={request.team} sx={{ mt: SPACE.text }} />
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
          <SignedInAs user={user} team={request.team} sx={{ mt: SPACE.text }} />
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
          <SignedInAs user={user} team={request.team} sx={{ mt: SPACE.text }} />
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
          <SignedInAs user={user} team={request.team} sx={{ mt: SPACE.text }} />
        </AccountSection>
      </>
    )
  }

  return (
    <Box sx={{ minHeight: '100svh', bgcolor: 'background.default' }}>
      <BrandBar />
      <Box sx={{ maxWidth: 760, mx: 'auto', px: 3, pt: { xs: 2, sm: 3 } }}>
        {/* An outside app connecting: "Connect Slatebox to Claude". Slatebox's own phone app and Update access keep "Connect an app". */}
        <AccountPage title={connectTitle(request && !request.update && !request.client?.verified ? request.client?.name : null)}>
          <AccountPanel>
            {error && (request === undefined || request === null || !user) && <Alert severity="error">{error}</Alert>}
            {body}
          </AccountPanel>
        </AccountPage>
      </Box>
    </Box>
  )
}
