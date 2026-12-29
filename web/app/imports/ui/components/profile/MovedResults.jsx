// The quiz results a person had on a server their team left (server/team-export/moved-results.mjs): on their profile once
// they are theirs, and on the page their invitation links to before that (pages/TeamMoveResults.jsx). They read each one
// and may delete it, or all of them. Deleting asks first, in place.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import VerifyEmailPanel from '../teams/VerifyEmailPanel'
import { AccountActions, AccountSection, FinePrint } from '../../common/AccountLayout'

const M = CONSTANTS.methods.movedResults
const dayOf = (at) => (at ? new Date(at).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : '')
const lineOf = (row) => [`${row.score} of ${row.max}`, dayOf(row.submittedAt), row.attempt > 1 && `attempt ${row.attempt}`, row.byAgent && 'with an agent'].filter(Boolean).join(' · ')

/** results: the server's list. onDelete(id): one of them, or all of them with null. */
export function ResultsList({ results, onDelete }) {
  const [asking, setAsking] = React.useState(undefined) // the id asked about; null for all of them
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const go = async () => {
    setBusy(true)
    setError('')
    try {
      await onDelete(asking)
      setAsking(undefined)
    } catch (failure) {
      setError(failure.reason || failure.message)
    }
    setBusy(false)
  }
  const question = (text) => (
    <Box role="group" aria-label={text} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }}>
      <Typography variant="body2">{text}</Typography>
      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button size="small" variant="contained" color="error" onClick={go} disabled={busy} autoFocus data-testid="moved-results-yes">Delete for good</Button>
        <Button size="small" color="inherit" onClick={() => setAsking(undefined)} disabled={busy}>Keep</Button>
      </Box>
    </Box>
  )
  return (
    <>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0, width: '100%', display: 'grid', gap: 1.5 }} data-testid="moved-results">
        {results.map((row) => (
          <Box component="li" key={row.id} sx={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 650, overflowWrap: 'anywhere' }}>{row.title}</Typography>
              <Typography variant="body2" color="text.secondary">{lineOf(row)}</Typography>
            </Box>
            {asking === row.id ? question('Delete this result?') : (
              <Button size="small" color="error" onClick={() => setAsking(row.id)} disabled={busy} sx={{ ml: { xs: -1.25, sm: 0 } }} aria-label={`Delete the result of ${row.title}, ${lineOf(row)}`}>Delete</Button>
            )}
          </Box>
        ))}
      </Box>
      {error && <Alert severity="error">{error}</Alert>}
      {results.length > 1 && (
        <AccountActions>
          {asking === null ? question(`Delete all ${results.length} results?`) : (
            <Button variant="outlined" color="error" onClick={() => setAsking(null)} disabled={busy} data-testid="moved-results-all">Delete all</Button>
          )}
        </AccountActions>
      )}
    </>
  )
}

const waitingFor = (addresses) => `Your quiz results are waiting. Confirm ${addresses.join(' and ')} to see them.`

export default function MovedResults() {
  const [{ results, confirm }, setMine] = React.useState({ results: [], confirm: [] })
  const load = React.useCallback(async () => setMine(await Meteor.callAsync(M.mine)), [])
  // the address they sign in with, while nobody has confirmed it; read again once it is
  const unconfirmed = useTracker(() => { const own = Meteor.user()?.emails?.[0]; return own && own.verified !== true ? own.address.toLowerCase() : null }, [])
  React.useEffect(() => { load().catch(() => {}) }, [load, unconfirmed])
  if (!results.length && !confirm.length) return null
  const from = [...new Set(results.map((row) => row.from).filter(Boolean))]
  return (
    <AccountSection title="Quiz results from your old server" data-testid="profile-moved-results">
      {confirm.length > 0 && (
        <Box data-testid="moved-results-confirm" sx={{ width: '100%' }}>
          {confirm.includes(unconfirmed) ? <VerifyEmailPanel lead={waitingFor(confirm)} onConfirmed={load} /> : <Alert severity="info">{waitingFor(confirm)}</Alert>}
        </Box>
      )}
      {results.length > 0 && (
        <>
          <Typography variant="body2">
            These came with your team{from.length ? ` from ${from.join(', ')}` : ''}. Slatebox shows them only to you. They don't count toward courses or certificates on this server.
          </Typography>
          <ResultsList results={results} onDelete={async (id) => { await Meteor.callAsync(M.remove, { id }); await load() }} />
          <FinePrint>Deleting a result here doesn't delete it on the old server.</FinePrint>
        </>
      )}
    </AccountSection>
  )
}
