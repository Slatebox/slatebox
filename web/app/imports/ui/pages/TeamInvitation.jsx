import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import { Link as RouterLink, useParams } from '../router'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import AppPage from '../common/AppPage'
import { AccountActions, AccountPanel, AccountSection, FinePrint } from '../common/AccountLayout'
import CONSTANTS from '../../api/common/constants'
import { invitationLogin } from '../../api/common/invitation-link.mjs'
import { joinedTeamWords, sayAfterReload } from '../common/after-reload-message.mjs'
import { multiTeamHere } from '../components/teams/TeamSwitcher'
import { invitationWords } from './team-invitation-model.mjs'

// /team/invitation/<id>: where the mail for an invitation to another team leads (server/methods/users.js
// sendTeamInvitation). The server says what this visitor may see (teams.invitation, server/teams/teams-core.mjs view):
// the account it is for joins or declines here; signed out, it asks to sign in and comes back; another account learns
// only that it is for another address, shown masked. Nothing changes until Join or Decline is pressed.
export default function TeamInvitation() {
  const { invitationId } = useParams()
  const { userId, loggingIn } = useTracker(() => ({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn() }), [])
  const [answer, setAnswer] = React.useState(null)
  const [done, setDone] = React.useState(null)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')

  React.useEffect(() => {
    if (loggingIn) return undefined
    let live = true
    setAnswer(null)
    Meteor.callAsync(CONSTANTS.methods.teams.invitation, String(invitationId || ''))
      .then((view) => { if (live) setAnswer(view) }, () => { if (live) setAnswer({ state: 'unread' }) })
    return () => { live = false }
  }, [invitationId, userId, loggingIn])

  const act = (name, then) => async () => {
    setBusy(true)
    setError('')
    try {
      const result = await Meteor.callAsync(name, invitationId)
      then(result)
    } catch (failure) {
      setError(failure.reason || failure.message || 'That did not work. Try again.')
      setBusy(false)
    }
  }
  // a full load, as the account menu does (TeamSwitcher.jsx): a first team is open at once, a further one is in the header
  const join = act(CONSTANTS.methods.teams.accept, (joined) => {
    if (!joined?.current) sayAfterReload(window.sessionStorage, joinedTeamWords(answer.teamName))
    window.location.assign('/team')
  })
  const decline = act(CONSTANTS.methods.teams.decline, () => { setDone('declined'); setBusy(false) })

  const words = invitationWords(done ? { ...answer, state: done } : answer, { several: multiTeamHere() })
  let actions = null
  if (words.state === 'yours') {
    actions = (
      <AccountActions>
        <Button variant="contained" color="secondary" onClick={join} disabled={busy} data-invitation-join="">Join</Button>
        <Button variant="outlined" onClick={decline} disabled={busy} data-invitation-decline="">Decline</Button>
      </AccountActions>
    )
  } else if (words.state === 'sign-in') {
    actions = (
      <AccountActions>
        <Button variant="contained" color="secondary" component={RouterLink} to={invitationLogin(invitationId)} data-invitation-sign-in="">Sign in</Button>
      </AccountActions>
    )
  } else if (['joined', 'declined', 'gone', 'other'].includes(words.state)) {
    actions = (
      <AccountActions>
        {/* a full load: a team just joined is picked up at once */}
        <Button variant="contained" color="secondary" component="a" href="/">Open Slatebox</Button>
      </AccountActions>
    )
  }

  return (
    <AppPage title="Team invitation">
      <AccountPanel data-invitation-state={words.state}>
        <AccountSection title={words.title}>
          {words.lines.map((line) => <Typography key={line} sx={{ mb: 1 }}>{line}</Typography>)}
          {words.fine && <FinePrint>{words.fine}</FinePrint>}
          {error && <Alert severity="error">{error}</Alert>}
          {actions}
        </AccountSection>
      </AccountPanel>
    </AppPage>
  )
}
