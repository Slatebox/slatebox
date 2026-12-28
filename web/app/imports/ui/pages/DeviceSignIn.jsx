import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink, useSearchParams } from '../router'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../api/common/constants'
import BrandBar from '../common/BrandBar'
import { isStudentAccount, STUDENT_APP_ASKS } from '../../api/common/classroom.mjs'
import { deviceCodeFromQuery } from '../../api/common/login-return.mjs'
import { AccountActions, AccountNote, AccountPage, AccountPanel, AccountSection, FinePrint, SignedInAs } from '../common/AccountLayout'

// /device?code=XXXX-XXXX: the slatebox command on another computer (npx slatebox install) asked
// to sign in as this person (server/oauth/device.mjs). The person types or confirms the code their
// terminal shows, sees which computer asks, from where, and exactly what it gets, and approves or
// denies. Nothing is sent back to a browser address: the command polls for its answer. A move
// (`npx slatebox migrate --to cloud`, `import --from cloud`) asks under the title "Move your team".
// The team the sign-in acts for is the one the server names with the request (request.team), shown and sent back with the
// answer: this page is outside <App/>, where nothing else says which team the person is in.
// For a team address the page then follows what the command did with the sign-in (device.mjs
// outcome): "Claimed …", or the refusal and why (an unconfirmed email, a reserved name), never a
// bare "Approved" for a claim that was refused.
const OUTCOME_POLL_MS = 2000
const OUTCOME_POLLS = 150
export default function DeviceSignIn() {
  const [query] = useSearchParams()
  const { user, loggingIn } = useTracker(() => ({ user: Meteor.user(), loggingIn: Meteor.loggingIn() }), [])
  const [code, setCode] = React.useState(deviceCodeFromQuery(query) || '')
  const [request, setRequest] = React.useState(undefined)
  const [done, setDone] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const [outcome, setOutcome] = React.useState(null)
  const framed = typeof window !== 'undefined' && window.top !== window.self

  const look = async (event) => {
    event?.preventDefault()
    setBusy(true)
    setError('')
    try {
      const found = await Meteor.callAsync(CONSTANTS.methods.oauth.deviceDescribe, { userCode: code })
      setRequest(found)
      if (!found) setError('That code is not waiting. Check the code in your terminal, or start again there.')
    } catch (requestError) {
      setError(requestError.reason || requestError.message)
    }
    setBusy(false)
  }

  const answer = async (allow) => {
    setBusy(true)
    setError('')
    try {
      const decided = await Meteor.callAsync(CONSTANTS.methods.oauth.deviceDecide, { userCode: code, allow, teamId: request?.team && request.team.id })
      setDone(allow ? 'approved' : 'denied')
      if (allow && decided?.grant) setOutcome({ grant: decided.grant, state: 'waiting' })
    } catch (requestError) {
      setError(requestError.reason || requestError.message)
    }
    setBusy(false)
  }

  // After "Approve": ask what the command did, every two seconds, until it says (or five minutes pass).
  React.useEffect(() => {
    if (!outcome?.grant || outcome.state !== 'waiting') return undefined
    let stopped = false
    let polls = 0
    const ask = async () => {
      if (stopped) return
      polls += 1
      try {
        const found = await Meteor.callAsync(CONSTANTS.methods.oauth.deviceOutcome, { grant: outcome.grant })
        if (stopped) return
        if (found && found.state !== 'waiting') {
          setOutcome({ ...outcome, ...found })
          return
        }
      } catch {
        // keep asking: a dropped connection comes back
      }
      if (polls >= OUTCOME_POLLS) setOutcome({ ...outcome, state: 'unknown' })
      else setTimeout(ask, OUTCOME_POLL_MS)
    }
    const first = setTimeout(ask, OUTCOME_POLL_MS)
    return () => {
      stopped = true
      clearTimeout(first)
    }
  }, [outcome?.grant, outcome?.state])

  const shown = deviceCodeFromQuery(new URLSearchParams({ code })) || ''
  const signIn = `/login?device=${encodeURIComponent(shown || '1')}`
  let body
  if (framed) {
    body = <Alert severity="error">Open this page in its own browser tab to sign in a device.</Alert>
  } else if (loggingIn) {
    body = <FinePrint>Loading…</FinePrint>
  } else if (!user || user.isAnonymous) {
    body = (
      <AccountSection title="Sign in to continue">
        <Typography>
          A Slatebox command on another computer wants to sign in as you. Sign in with your Slatebox account first;
          {user?.isAnonymous ? ' a guest account cannot approve a sign-in.' : ' you come back here after.'}
        </Typography>
        <AccountActions>
          <Button variant="contained" component={RouterLink} to={signIn}>Sign in</Button>
        </AccountActions>
      </AccountSection>
    )
  } else if (isStudentAccount(user)) {
    body = (
      <AccountSection>
        <Typography data-connect-student="">{STUDENT_APP_ASKS}</Typography>
        {done && <Typography>Your terminal has been told. You can close this tab.</Typography>}
        {error && <Alert severity="error">{error}</Alert>}
        {/* a no, so the command that waits in the terminal hears it */}
        {!done && shown && (
          <AccountActions>
            <Button variant="contained" onClick={() => answer(false)} disabled={busy}>End this sign-in</Button>
          </AccountActions>
        )}
      </AccountSection>
    )
  } else if (done && outcome?.state === 'refused') {
    body = (
      <AccountSection title="Not done" data-testid="device-done" data-outcome="refused">
        <Alert severity="error" data-testid="device-refusal">{outcome.message || 'Slatebox refused the request.'}</Alert>
        <Typography>
          {outcome.code === 'unverified'
            ? 'Nothing was claimed. Confirm your email address, then run the command in your terminal again.'
            : 'Nothing was claimed. Your terminal shows the same message; run the command again there (with another name if this one is not available).'}
        </Typography>
      </AccountSection>
    )
  } else if (done && outcome?.state === 'done') {
    body = (
      <AccountSection title="Done" data-testid="device-done" data-outcome="done">
        <Typography>{outcome.message || 'Your terminal continues on its own.'} You can close this tab.</Typography>
      </AccountSection>
    )
  } else if (done && outcome?.state === 'waiting') {
    body = (
      <AccountSection title="Approved: finishing in your terminal…" data-testid="device-done" data-outcome="waiting">
        <Typography>Keep this tab open for a moment: it shows whether the team address was set up.</Typography>
      </AccountSection>
    )
  } else if (done) {
    let next = 'Nothing was granted. You can close this tab.'
    if (done === 'approved') next = outcome?.state === 'unknown' ? 'Your terminal shows how it went. You can close this tab.' : 'Your terminal continues on its own. You can close this tab.'
    body = (
      <AccountSection title={done === 'approved' ? 'Approved' : 'Denied'} data-testid="device-done" data-outcome={done}>
        <Typography>{next}</Typography>
      </AccountSection>
    )
  } else if (!request) {
    body = (
      <AccountSection title="Enter the code from your terminal">
        <Box component="form" onSubmit={look} sx={{ display: 'grid', gap: 2, maxWidth: 360 }}>
          <TextField
            label="Code"
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            inputProps={{ 'data-testid': 'device-code', autoCapitalize: 'characters', autoComplete: 'off', spellCheck: false, maxLength: 12 }}
            placeholder="WDJB-MJHT"
            autoFocus
          />
          {error && <Alert severity="error">{error}</Alert>}
          <AccountActions>
            <Button type="submit" variant="contained" disabled={busy || !shown} data-testid="device-continue">Continue</Button>
          </AccountActions>
        </Box>
      </AccountSection>
    )
  } else {
    const from = [request.label && `"${request.label}"`, request.region && `(${request.region})`].filter(Boolean).join(' ')
    body = (
      <AccountSection title={`${request.client}${from ? ` on ${from}` : ''} wants to:`} data-testid="device-consent">
        {request.grants.map((grant) => (
          <Typography key={grant} variant="body1">{grant[0].toUpperCase() + grant.slice(1)}.</Typography>
        ))}
        <Typography variant="body2">{request.cannot}</Typography>
        {request.server && (
          <Box component="dl" sx={{ m: 0 }} data-testid="device-server">
            <Typography component="dt" variant="subtitle2">Your team on Slatebox Cloud</Typography>
            <Typography component="dd" variant="body2" sx={{ ml: 0, mb: 1 }}>{request.approver?.team || 'You are not in a team on Slatebox Cloud.'}{request.approver?.team && !request.approver.teamAdmin ? ' (only a team owner or admin can pair a server)' : ''}</Typography>
            <Typography component="dt" variant="subtitle2">Server address (not yet confirmed)</Typography>
            <Typography component="dd" variant="body2" sx={{ ml: 0, mb: 1 }}>{request.server.origin}</Typography>
            <Typography component="dt" variant="subtitle2">Key fingerprint</Typography>
            <Typography component="dd" variant="body2" sx={{ ml: 0, mb: 1, fontFamily: 'monospace' }}>{request.server.fingerprint}</Typography>
            <FinePrint>The address and the fingerprint must match what the server's admin page shows. Only that server, with that key, can be paired with this approval.</FinePrint>
          </Box>
        )}
        {request.shows?.dataFlows && (
          <Box component="ul" sx={{ m: 0, pl: 3 }} data-testid="device-data-flows">
            {request.shows.dataFlows.map((row) => (
              <li key={row.id}><Typography variant="body2"><b>{row.flow}.</b> Slatebox Cloud sees: {row.sees}. It keeps: {row.stores}</Typography></li>
            ))}
          </Box>
        )}
        {request.shows?.terms && (
          <Box component="ul" sx={{ m: 0, pl: 3 }} data-testid="device-terms">
            {request.shows.terms.map((term) => <li key={term}><Typography variant="body2">{term}</Typography></li>)}
          </Box>
        )}
        <AccountNote>
          <Typography variant="subtitle2">Only approve if you started this yourself, just now.</Typography>
          <FinePrint>The code on this page must match the one in your terminal: {shown}.</FinePrint>
        </AccountNote>
        {error && <Alert severity="error">{error}</Alert>}
        <AccountActions>
          <Button variant="contained" onClick={() => answer(true)} disabled={busy} data-testid="device-approve">Approve</Button>
          <Button variant="outlined" onClick={() => answer(false)} disabled={busy} data-testid="device-deny">Deny</Button>
        </AccountActions>
        <SignedInAs user={user} team={request.team} />
      </AccountSection>
    )
  }

  return (
    <Box sx={{ minHeight: '100svh', bgcolor: 'background.default' }}>
      <BrandBar />
      <Box sx={{ maxWidth: 760, mx: 'auto', px: 3, pt: { xs: 2, sm: 3 } }}>
        <AccountPage title={request?.title || 'Sign in a device'}>
          <AccountPanel>{body}</AccountPanel>
        </AccountPage>
      </Box>
    </Box>
  )
}
