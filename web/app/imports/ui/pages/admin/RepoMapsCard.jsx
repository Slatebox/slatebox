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
// the field with its button, the answer and the rows below are one width
const WIDE = 560

export default function RepoMapsCard() {
  const [state, setState] = React.useState(null)
  const [entry, setEntry] = React.useState('')
  const [said, setSaid] = React.useState(null)
  const [busy, setBusy] = React.useState(false)
  const load = React.useCallback(() => Meteor.callAsync(M.adminList).then(setState, () => setState(null)), [])
  React.useEffect(() => { load() }, [load])
  const set = async (what, out) => {
    setBusy(true)
    try {
      const word = await Meteor.callAsync(M.adminBlock, { entry: what, out })
      setSaid({ ok: true, text: out ? `${word} has no map from now on.` : `${word} can be mapped again.` })
      if (out) setEntry('')
      await load()
    } catch (error) {
      setSaid({ ok: false, text: error.reason || 'That did not work. Try again.' })
    } finally {
      setBusy(false)
    }
  }
  if (!state) return null
  return (
    <AccountSection title="Maps of GitHub repositories" data-testid="admin-repo-maps-card">
      <Typography>{state.on ? 'On: anyone can map a public repository at /map.' : 'Off on this server. To turn maps on, set SLATEBOX_REPO_MAP=on (or repoMap.on in the settings) and restart Slatebox. Making a map reads github.com from this server, for anyone who can open it.'}</Typography>
      <Box component="form" onSubmit={(e) => { e.preventDefault(); if (entry.trim()) set(entry.trim(), true) }}
        sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 1.5, alignItems: { xs: 'stretch', sm: 'center' }, maxWidth: WIDE, mt: 0.5 }}>
        <TextField size="small" label="owner/repository, or an owner" value={entry} onChange={(e) => setEntry(e.target.value)} sx={{ flex: { sm: 1 } }} />
        <Button type="submit" variant="contained" disabled={busy || !entry.trim()} sx={{ whiteSpace: 'nowrap' }}>Take out</Button>
      </Box>
      {said && <Alert severity={said.ok ? 'success' : 'error'} sx={{ maxWidth: WIDE }}>{said.text}</Alert>}
      {state.taken.map((row) => (
        <Box key={row.entry} sx={{ display: 'flex', gap: 1.5, alignItems: 'center', justifyContent: 'space-between', maxWidth: WIDE }}>
          <Typography sx={{ overflowWrap: 'anywhere', minWidth: 0 }}>{row.entry}</Typography>
          <Button size="small" variant="outlined" disabled={busy} sx={{ flexShrink: 0 }} onClick={() => set(row.entry, false)} aria-label={`Let ${row.entry} be mapped again`}>Let in again</Button>
        </Box>
      ))}
      {state.setting.length > 0 && <Typography variant="body2" color="text.secondary">In the settings too: {state.setting.join(', ')}</Typography>}
      <FinePrint sx={{ maxWidth: WIDE }}>For an owner who asks. The map, its picture, its badge and new copies are gone from the next request. Copies people already made are their own slates and stay.</FinePrint>
    </AccountSection>
  )
}
