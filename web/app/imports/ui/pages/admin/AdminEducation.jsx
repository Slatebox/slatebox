// Admin › Education (/admin/education), Slatebox Cloud only: free Slatebox Pro for teachers and
// staff. The review queue (approve: the school is added and the link goes out; deny: optionally
// block the school), the verified people (grant a year by hand, revoke with a reason), and the
// allow and deny lists of school domains. Server administrators only; every method checks again
// (server/education/meteor.js) and the activity log keeps each change (education.*).
import { Breakdown } from './AdminCharts'
import { groupCounts } from './admin-charts.mjs'
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import FormControlLabel from '@mui/material/FormControlLabel'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import AppPage from '../../common/AppPage'
import AdminNavigation from './AdminNavigation'
import { AccountActions, AccountPanel, AccountSection, FinePrint } from '../../common/AccountLayout'
import { EDUCATION_METHODS as M, EDUCATION_WORDS as W } from '../../../api/education/methods.mjs'

const REASONS = { 'student-like': 'The address looks like a student\'s', 'domain-cap': 'Many people from this school today', 'school-request': 'A school Slatebox does not know' }
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '')
const rowSx = { border: '1px solid', borderColor: 'divider', borderRadius: 2, p: 1.5, display: 'grid', gap: 1 }

function Queue({ onMessage }) {
  const [rows, setRows] = React.useState(null)
  const [block, setBlock] = React.useState({})
  const load = React.useCallback(() => Meteor.callAsync(M.adminQueue).then(setRows, (e) => onMessage(e.reason || e.message)), [onMessage])
  React.useEffect(() => { load() }, [load])
  const decide = async (row, approve) => {
    try {
      await Meteor.callAsync(M.adminDecide, { id: row.id, approve, blockDomain: Boolean(block[row.id]), track: row.track || null })
      await load()
    } catch (e) {
      onMessage(e.reason || e.message)
    }
  }
  return (
    <AccountSection title="Waiting for review" data-education-queue="">
      {rows?.length === 0 && <Typography color="text.secondary">Nothing waiting.</Typography>}
      <Box sx={{ display: 'grid', gap: 1.5 }}>
        {(rows || []).map((row) => (
          <Box key={row.id} sx={rowSx}>
            <Typography sx={{ fontWeight: 650 }}>{row.schoolName || row.domain}{row.website ? ` · ${row.website}` : ''}</Typography>
            <Typography variant="body2">{row.address} · {REASONS[row.reason] || row.reason}{row.track ? ` · ${W.tracks[row.track]}` : ''}{row.role ? ` · ${W.roles[row.role] || row.role}` : ''}{row.country ? ` · ${row.country}` : ''} · {day(row.createdAt)}</Typography>
            <AccountActions>
              <Button variant="contained" color="secondary" size="small" onClick={() => decide(row, true)}>Approve and send the link</Button>
              <Button variant="outlined" size="small" onClick={() => decide(row, false)}>Deny</Button>
              <FormControlLabel control={<Checkbox size="small" checked={Boolean(block[row.id])} onChange={(e) => setBlock({ ...block, [row.id]: e.target.checked })} />} label={`Block ${row.domain}`} />
            </AccountActions>
          </Box>
        ))}
      </Box>
    </AccountSection>
  )
}

function People({ onMessage }) {
  const [q, setQ] = React.useState('')
  const [status, setStatus] = React.useState('verified')
  const [rows, setRows] = React.useState([])
  const [grant, setGrant] = React.useState({ userId: '', track: 'k12', domain: '' })
  const search = React.useCallback(() => Meteor.callAsync(M.adminSearch, { q, status }).then(setRows, (e) => onMessage(e.reason || e.message)), [q, status, onMessage])
  React.useEffect(() => { search() }, [status]) // eslint-disable-line react-hooks/exhaustive-deps
  const revoke = async (row) => {
    const reason = window.prompt(`Why turn off free access for ${row.email || row.id}? (kept in the activity log)`)
    if (!reason) return
    try {
      await Meteor.callAsync(M.adminRevoke, { userId: row.id, reason })
      await search()
    } catch (e) {
      onMessage(e.reason || e.message)
    }
  }
  const give = async () => {
    try {
      await Meteor.callAsync(M.adminGrant, { userId: grant.userId.trim(), track: grant.track, domain: grant.domain.trim() || null })
      setGrant({ userId: '', track: 'k12', domain: '' })
      await search()
    } catch (e) {
      onMessage(e.reason || e.message)
    }
  }
  return (
    <AccountSection title="Teachers and staff" data-education-people="">
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField size="small" label="Name, email or school" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') search() }} />
        <TextField size="small" select label="Status" value={status} onChange={(e) => setStatus(e.target.value)} sx={{ minWidth: 140 }}>
          {['verified', 'pending', 'review', 'lapsed', 'revoked', 'denied', 'any'].map((value) => <MenuItem key={value} value={value}>{value}</MenuItem>)}
        </TextField>
        <Button variant="outlined" onClick={search}>Search</Button>
      </Box>
      {rows.length > 0 && <Box sx={{ mt:2 }}><Breakdown title="Education tracks"
        note={`Accounts shown in this search · ${rows.length}`}
        rows={groupCounts(rows,r=>W.tracks[r.track] || 'No track recorded')} /></Box>}
      <Box sx={{ display: 'grid', gap: 1, mt: 1.5 }}>
        {rows.map((row) => (
          <Box key={row.id} sx={rowSx}>
            <Typography variant="body2"><b>{row.name || row.email || row.id}</b> · {row.email} · {row.domain || 'no school domain'} · {row.track ? W.tracks[row.track] : ''} · {row.status}{row.source ? ` (${row.source})` : ''}{row.renewsBy ? ` · renews by ${day(row.renewsBy)}` : ''}{row.revokedReason ? ` · ${row.revokedReason}` : ''}</Typography>
            {row.active && <AccountActions><Button size="small" color="error" variant="outlined" onClick={() => revoke(row)}>Revoke</Button></AccountActions>}
          </Box>
        ))}
      </Box>
      <Typography sx={{ mt: 2, fontWeight: 650 }}>Grant a year by hand</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mt: 1 }}>
        <TextField size="small" label="Account id" value={grant.userId} onChange={(e) => setGrant({ ...grant, userId: e.target.value })} />
        <TextField size="small" select label="School type" value={grant.track} onChange={(e) => setGrant({ ...grant, track: e.target.value })} sx={{ minWidth: 180 }}>
          {Object.entries(W.tracks).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
        </TextField>
        <TextField size="small" label="School domain (optional)" value={grant.domain} onChange={(e) => setGrant({ ...grant, domain: e.target.value })} />
        <Button variant="contained" color="secondary" disabled={!grant.userId.trim()} onClick={give}>Grant</Button>
      </Box>
      <FinePrint>A grant lasts a year, like a verification, and the activity log keeps who gave it.</FinePrint>
    </AccountSection>
  )
}

function Domains({ onMessage }) {
  const [rows, setRows] = React.useState([])
  const [form, setForm] = React.useState({ domain: '', kind: 'allow', track: 'k12' })
  const load = React.useCallback(() => Meteor.callAsync(M.adminDomains).then(setRows, (e) => onMessage(e.reason || e.message)), [onMessage])
  React.useEffect(() => { load() }, [load])
  const set = async (domain, kind, track = null) => {
    try {
      await Meteor.callAsync(M.adminSetDomain, { domain, kind, track })
      setForm({ domain: '', kind: 'allow', track: 'k12' })
      await load()
    } catch (e) {
      onMessage(e.reason || e.message)
    }
  }
  return (
    <AccountSection title="School domains" data-education-domains="">
      <FinePrint>Your allow and deny lists win over the built-in school lists. Public mail providers such as Gmail are never a school.</FinePrint>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center', mt: 1 }}>
        <TextField size="small" label="Domain" value={form.domain} onChange={(e) => setForm({ ...form, domain: e.target.value })} />
        <TextField size="small" select label="List" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} sx={{ minWidth: 120 }}>
          <MenuItem value="allow">Allow</MenuItem>
          <MenuItem value="deny">Deny</MenuItem>
        </TextField>
        {form.kind === 'allow' && (
          <TextField size="small" select label="School type" value={form.track} onChange={(e) => setForm({ ...form, track: e.target.value })} sx={{ minWidth: 180 }}>
            {Object.entries(W.tracks).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
        )}
        <Button variant="outlined" disabled={!form.domain.trim()} onClick={() => set(form.domain, form.kind, form.kind === 'allow' ? form.track : null)}>Add</Button>
      </Box>
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, mt: 1, display: 'grid', gap: 0.5 }}>
        {rows.map((row) => (
          <li key={row.domain}>
            <Typography variant="body2" component="span">{row.domain} · {row.kind}{row.track ? ` · ${W.tracks[row.track]}` : ''} </Typography>
            <Button size="small" onClick={() => set(row.domain, 'remove')}>Remove</Button>
          </li>
        ))}
      </Box>
    </AccountSection>
  )
}

export default function AdminEducation() {
  const [message, setMessage] = React.useState(null)
  return (
    <AppPage navigation={<AdminNavigation />} title="Education" subtitle="Free Slatebox Pro for verified teachers and staff: schools to review, who is verified, and the school lists.">
      {message && <Alert severity="error" onClose={() => setMessage(null)} sx={{ mb: 2 }}>{message}</Alert>}
      <AccountPanel>
        <Queue onMessage={setMessage} />
        <People onMessage={setMessage} />
        <Domains onMessage={setMessage} />
      </AccountPanel>
    </AppPage>
  )
}
