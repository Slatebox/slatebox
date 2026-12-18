// Admin tools › Maps of GitHub repositories (/map): an owner asked for theirs to be taken out. It holds from the next
// request on every server: the map, its picture, its badge and new copies. server/repo-map, docs/repo-maps.md.
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CONSTANTS from '../../../api/common/constants'
import { AccountSection, FinePrint } from '../../common/AccountLayout'

const M = CONSTANTS.methods.repoMap

export default function RepoMapsCard() {
  const [state, setState] = React.useState(null)
  const [entry, setEntry] = React.useState('')
  const [said, setSaid] = React.useState(null)
  const load = React.useCallback(() => Meteor.callAsync(M.adminList).then(setState, () => setState(null)), [])
  React.useEffect(() => { load() }, [load])
  const set = async (what, out) => {
    try {
      const word = await Meteor.callAsync(M.adminBlock, { entry: what, out })
      setSaid({ ok: true, text: out ? `${word} has no map from now on.` : `${word} can be mapped again.` })
      if (out) setEntry('')
      await load()
    } catch (error) {
      setSaid({ ok: false, text: error.reason || 'That did not work. Try again.' })
    }
  }
  if (!state) return null
  return (
    <AccountSection title="Maps of GitHub repositories" data-testid="admin-repo-maps-card">
      <Typography>{state.on ? 'On: anyone can map a public repository at /map.' : 'Turned off on this server.'}</Typography>
      <Box component="form" onSubmit={(e) => { e.preventDefault(); if (entry.trim()) set(entry.trim(), true) }} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
        <TextField size="small" label="owner/repository, or an owner" value={entry} onChange={(e) => setEntry(e.target.value)} sx={{ minWidth: 280 }} />
        <Button type="submit" variant="contained" disabled={!entry.trim()}>Take out</Button>
      </Box>
      {said && <Alert severity={said.ok ? 'success' : 'error'}>{said.text}</Alert>}
      {state.taken.map((row) => (
        <Box key={row.entry} sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, alignItems: 'center' }}>
          <Typography sx={{ overflowWrap: 'anywhere' }}>{row.entry}</Typography>
          <Button size="small" variant="outlined" onClick={() => set(row.entry, false)} aria-label={`Let ${row.entry} be mapped again`}>Let in again</Button>
        </Box>
      ))}
      {state.setting.length > 0 && <Typography variant="body2" color="text.secondary">In the settings too: {state.setting.join(', ')}</Typography>}
      <FinePrint>For an owner who asks. The map, its picture, its badge and new copies are gone from the next request. Copies people already made are their own slates and stay.</FinePrint>
    </AccountSection>
  )
}
