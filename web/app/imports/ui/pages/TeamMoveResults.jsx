import React from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../api/common/constants'
import BrandBar from '../common/BrandBar'
import { AccountPanel, AccountSection, FinePrint } from '../common/AccountLayout'
import AppPage from '../common/AppPage'
import { ResultsList } from '../components/profile/MovedResults'

// /team-move/results#token=…: the link in a moved person's invitation to the quiz results that came with their team
// (server/team-export/moved-results.mjs). It works without an account, until they accept.
// Opening it changes nothing (mail scanners open links too): deleting takes a press and a yes.
const M = CONSTANTS.methods.movedResults

export default function TeamMoveResults() {
  const [token] = React.useState(() => /^#token=([A-Za-z0-9_-]{43})$/.exec(window.location.hash)?.[1] || null)
  const [results, setResults] = React.useState(undefined) // null: the link no longer works
  const [deleted, setDeleted] = React.useState(false)
  const [error, setError] = React.useState('')
  const load = React.useCallback(async () => setResults(token ? await Meteor.callAsync(M.byLink, { token }) : null), [token])
  // read once, then off the address bar, so it isn't left on the screen or copied with the address
  React.useEffect(() => { if (window.location.hash) window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search) }, [])
  React.useEffect(() => { load().catch((failure) => setError(failure.reason || failure.message)) }, [load])

  let body
  if (error) body = <Alert severity="error">{error}</Alert>
  else if (results === undefined) body = <FinePrint>Loading…</FinePrint>
  else if (results === null) {
    body = (
      <Alert severity="info" data-testid="results-gone">
        This link does not work any more. If you accepted your invitation, your quiz results are on your profile once you sign in. If you reloaded this page, open the link in your email again.
      </Alert>
    )
  } else if (!results.length) {
    body = <Alert severity="success" data-testid="results-none">{deleted ? 'Deleted. This link has no more quiz results of yours.' : 'This link has no quiz results of yours.'}</Alert>
  } else {
    body = (
      <AccountSection title="These came with your team">
        <Typography>
          Your team moved to this Slatebox server, and your quiz results came too. Only you, and anyone who has this link, can see them here. Accept your invitation to keep them on your profile, or delete them now. If you don't accept within 12 months of your first invitation, this server deletes them.
        </Typography>
        <ResultsList results={results} onDelete={async (id) => { await Meteor.callAsync(M.removeByLink, { token, id }); setDeleted(true); await load() }} />
        <FinePrint>Deleting a result here doesn't delete it on the old server.</FinePrint>
      </AccountSection>
    )
  }

  return (
    <Box sx={{ minHeight: '100svh', bgcolor: 'background.default' }}>
      <BrandBar />
      {/* outside the app's frame: this box pads 24px as the main area does, so AppPage's edges match every page */}
      <Box sx={{ p: 3 }}>
        <AppPage title="Your quiz results">
          <AccountPanel>{body}</AccountPanel>
        </AppPage>
      </Box>
    </Box>
  )
}
