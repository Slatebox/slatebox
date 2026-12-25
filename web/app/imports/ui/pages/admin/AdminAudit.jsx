// Admin › Activity log (/admin/audit): every activity log on this server, for its administrator:
// this server's own (people outside any team, and the server itself) and each team's. On Slatebox
// Cloud, opening a team's log is itself an entry in that log (audit.viewedByStaff).
import { ChartPanel, Ranking } from './AdminCharts'
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import AppPage from '../../common/AppPage'
import AdminNavigation from './AdminNavigation'
import ActivityLog from '../../components/audit/ActivityLog'
import { isCloudEdition } from '../../../api/common/edition.mjs'

export default function AdminAudit() {
  const [scopes, setScopes] = React.useState(null)
  const [team, setTeam] = React.useState('server')
  const [error, setError] = React.useState(null)
  React.useEffect(() => {
    Meteor.callAsync('audit.scopes', {}).then((answer) => {
      setScopes(answer.scopes)
      // open the busiest log, not an empty one
      if (answer.scopes[0]?.entries) setTeam(answer.scopes[0].team)
    }).catch((failure) => setError(failure?.reason || failure?.message || 'The logs could not be listed.'))
  }, [])
  const choices = scopes?.some((row) => row.team === 'server') ? scopes : [{ team: 'server', name: 'This server', entries: 0 }, ...(scopes || [])]
  return (
    <AppPage navigation={<AdminNavigation />} data-admin-audit="" title="Activity log"
      subtitle={isCloudEdition(Meteor.settings)
        ? 'Every team’s log. Opening a team’s log is noted in it, so its admins see that Slatebox staff looked.'
        : 'This server’s own log (people outside any team, and the server itself) and each team’s.'}>
      {error && <Alert severity="warning" sx={{ mb: 2 }}>{error}</Alert>}
      {scopes?.length > 0 && <ChartPanel><Ranking title="Busiest logs" note="Entries kept in each log. The six busiest are shown."
        rows={scopes.map(row=>({id:row.team, label:row.name, value:row.entries}))} empty="No entries yet." /></ChartPanel>}
      <TextField select size="small" label="Log" value={team} onChange={(event) => setTeam(event.target.value)} sx={{ width: 360, maxWidth: '100%', mb: 2 }} data-admin-audit-scope="">
        {choices.map((row) => <MenuItem key={row.team} value={row.team}>{`${row.name} (${row.entries.toLocaleString('en-US')})`}</MenuItem>)}
      </TextField>
      <ActivityLog key={team} team={team} />
    </AppPage>
  )
}
