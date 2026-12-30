import React from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import Close from '@mui/icons-material/Close'
import Search from '@mui/icons-material/Search'
import CONSTANTS from '../../../api/common/constants'
import { shownName } from '../../../api/common/person-name.mjs'
import TurnedOffAccount from './TurnedOffAccount'
import { MetricSwitch } from './AdminCharts'
import { count, day } from './overview-format.mjs'

const labels = { all: 'All', verified: 'Verified', unverified: 'Unverified', test: 'Test or disposable' }
const row = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 1 }
const stamp = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', dateStyle: 'medium', timeStyle: 'short' })

// Keep the existing self-host and address actions available, separated from reading the list.
function Account({ id, user, refresh }) {
  const [removing, setRemoving] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState('')
  const name = shownName(user) || user.username
  const primary = user.emails.find(mail => mail.verified) || user.emails[0]
  const remove = async () => {
    setBusy(true)
    setError('')
    try {
      await Meteor.callAsync(CONSTANTS.methods.users.removeUnconfirmedAddress, { userId: id, address: removing })
      refresh()
    } catch (e) {
      setError(e?.reason || 'Could not remove this address. Try again.')
      setBusy(false)
    }
  }
  return (
    <Box component="li" sx={{ py: 1.5, overflowWrap: 'anywhere', '& + &': { borderTop: 1, borderColor: 'divider' } }}>
      <Box sx={{ ...row, justifyContent: 'space-between', gap: 0.75 }}>
        <Box sx={{ minWidth: 0, flex: '1 1 215px' }}>
          <Typography variant="body1" sx={{ fontWeight: 650 }}>{name || primary?.address || 'Unnamed account'}</Typography>
          {(name || !primary) && <Typography variant="body2" color="text.secondary">{primary?.address || 'No email address'}</Typography>}
        </Box>
        <Box sx={row}>
          {user.roster && <Chip size="small" label="Roster" />}
          {user.invited && <Chip size="small" label="Invitation pending" />}
          <Chip size="small" label={labels[user.kind]} variant="outlined" sx={theme => user.kind === 'verified' ? { color: '#246447', borderColor: '#5d866e', ...theme.applyStyles('dark', { color: '#d2efda', borderColor: '#b3d6bb' }) } : {}} />
        </Box>
      </Box>
      <Box component="details" sx={{ mt: 0.5 }}>
        <Typography component="summary" variant="body2" color="text.secondary" sx={{ cursor: 'pointer', py: 0.5, display: 'list-item' }}>
          {user.createdAt ? `Created ${stamp.format(user.createdAt)} UTC` : 'Creation date unknown'}
        </Typography>
        <Typography variant="body2">Account ID {id}</Typography>
        {user.username && user.username !== name && <Typography variant="body2">Username {user.username}</Typography>}
        {user.emails.map(({ address, verified }) => (
          <Box key={address} sx={{ ...row, mt: 0.5 }}>
            <Typography variant="body2">{address} · {verified ? 'Confirmed' : 'Unconfirmed'}</Typography>
            {!verified && user.emails.some(mail => mail.verified) && (
              removing === address ? <>
                <Button size="small" disabled={busy} onClick={() => setRemoving('')}>Cancel</Button>
                <Button size="small" disabled={busy} color="error" onClick={remove}>Confirm removal</Button>
              </> : <Button size="small" disabled={busy} onClick={() => setRemoving(address)}>Remove address</Button>
            )}
          </Box>
        ))}
        {error && <Typography role="alert" color="error">{error}</Typography>}
      </Box>
      {user.turnedOff && <TurnedOffAccount userId={id} turnedOff={user.turnedOff} onDone={refresh}
        name={name || primary?.address || 'this person'} />}
    </Box>
  )
}

export default function UserDirectory({ initialDay = '', initialKind = 'all', onClose }) {
  const compact = useMediaQuery('(max-width: 600px)')
  const [text, setText] = React.useState('')
  const [request, setRequest] = React.useState({ search: '', day: initialDay, kind: initialKind, page: 0 })
  const [answer, setAnswer] = React.useState(null)
  const results = React.useRef(null)
  const { day: date, kind, page } = request
  const current = answer?.request === request ? answer : null
  const { data, error } = current || {}
  const total = data?.counts[kind] || 0
  const range = data && data.rows.length ? `${count(page * data.pageSize + 1)}–${count(page * data.pageSize + data.rows.length)} of ` : ''
  const change = (patch) => setRequest(old => ({ ...old, page: 0, search: text.trim(), ...patch }))
  const refresh = () => setRequest(old => ({ ...old }))

  React.useEffect(() => {
    let live = true
    const owner = Meteor.userId()
    const accept = value => {
      if (live && owner && Meteor.userId() === owner) setAnswer({ request, ...value })
    }
    if (results.current) results.current.scrollTop = 0
    Meteor.callAsync(CONSTANTS.methods.users.search, { ...request, directory: true })
      .then(result => {
        if (!result?.counts || !Array.isArray(result.rows)) accept({ error: 'User search is unavailable. Reload and check your admin access.' })
        else accept({ data: result })
      }, e => accept({ error: e?.reason || 'Could not load users. Try again.' }))
    return () => { live = false }
  }, [request])

  return (
    <Dialog open onClose={onClose} fullWidth fullScreen={compact} maxWidth="sm" aria-labelledby="admin-users-heading"
      PaperProps={{ sx: { height: compact ? '100%' : 'min(740px, 86dvh)', borderRadius: compact ? 0 : '16px' } }}>
      <DialogTitle id="admin-users-heading" sx={{ ...row, justifyContent: 'space-between', pb: 1 }}>
        Users
        <IconButton aria-label="Close users" onClick={onClose}><Close /></IconButton>
      </DialogTitle>
      <Box sx={{ px: { xs: 2, sm: 3 }, pb: 1.5 }}>
        <Box component="form" onSubmit={e => { e.preventDefault(); change({}) }} sx={{ ...row, flexWrap: 'nowrap', py: 0.75 }}>
          <TextField label={compact ? 'Name, email or ID' : 'Name, email, username or account ID'} id="txtSearch" name="txtSearch" type="search"
            autoComplete="off" inputProps={{ maxLength: 254 }} size="small" fullWidth
            value={text} onChange={e => setText(e.target.value)} />
          <Button type="submit" aria-label="Search users" variant="contained" disableElevation sx={{ minWidth: 44, height: 40 }}>
            {compact ? <Search /> : 'Search'}
          </Button>
        </Box>
        <Box sx={{ ...row, minHeight: 38, mb: 0.75 }}>
          {date ? <Chip size="small" label={`${day(date)} UTC`} /> :
            <Typography variant="body2" color="text.secondary">All dates</Typography>}
          {request.search && <Chip size="small" sx={{ maxWidth: '100%' }} label={request.search}
            onDelete={() => { setText(''); change({ search: '' }) }} />}
          {date && <Button size="small" onClick={() => change({ day: '' })}>Show all dates</Button>}
        </Box>
        <MetricSwitch label="Filter users" value={kind} onChange={value => change({ kind: value })}
          options={Object.entries(labels).map(([id, label]) => [id, data ? `${label} (${count(data.counts[id])})` : label])} />
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Verified accounts have a confirmed email outside known test and disposable domains. Guests are excluded.
        </Typography>
      </Box>
      <DialogContent dividers ref={results} sx={{ px: { xs: 2, sm: 3 }, py: 0.5 }} aria-busy={!current}>
        {!current && <LinearProgress aria-label="Finding users" />}
        {error && <Alert severity="error" action={<Button onClick={refresh}>Retry</Button>}>{error}</Alert>}
        {data && !data.rows.length && <Box sx={{ py: 3 }} role="status">
          <Typography>{data.counts.all && kind !== 'all' ? 'No users in this group. Check the other groups above.' : 'No users match these filters.'}</Typography>
          <Button onClick={() => { setText(''); change({ search: '', kind: 'all', day: '' }) }}>Clear filters</Button>
        </Box>}
        {data?.rows.length > 0 && <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
          {data.rows.map(({ _id, ...user }) => <Account key={_id} id={_id} user={user} refresh={refresh} />)}
        </Box>}
      </DialogContent>
      <DialogActions sx={{ ...row, justifyContent: 'space-between', px: { xs: 2, sm: 3 } }}>
        <Typography variant="body2" role="status">
          {data && `${range}${count(total)}`}
        </Typography>
        <Box sx={row}>
          <Button disabled={!data || page === 0} onClick={() => change({ page: page - 1, search: request.search })}>Previous</Button>
          <Button disabled={!data || (page + 1) * data.pageSize >= total} onClick={() => change({ page: page + 1, search: request.search })}>Next</Button>
        </Box>
      </DialogActions>
    </Dialog>
  )
}
