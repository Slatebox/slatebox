import { studioPreviewDocument } from './studio-preview.mjs'
import React, { useEffect, useRef, useState } from 'react'
import { Breakdown, ChartPanel } from './AdminCharts'
import { groupCounts } from './admin-charts.mjs'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import MenuItem from '@mui/material/MenuItem'
import Tab from '@mui/material/Tab'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { goals, roles } from '../../../api/common/onboarding-interests.mjs'
import EmailLibrary from './EmailLibrary'
import AdminNavigation from './AdminNavigation'
import AdminTabs from './AdminTabs'
import AppPage from '../../common/AppPage'

const date = at => new Date(at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const row = { display: 'flex', flexWrap: 'wrap', gap: 1.25, alignItems: 'center' }
const surface = { bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 3, p: { xs: 1.5, sm: 2.5 }, mb: 2, minWidth: 0 }
const states = { accepted: 'Accepted', delivered: 'Delivered', bounced: 'Bounced', failed: 'Send failed', skipped: 'Suppressed',
  pending: 'Pending', deferred: 'Deferred', unconfirmed: 'Unconfirmed', complained: 'Complaint' }
const describe = err => err?.reason || 'Could not load the email record. Try again.'
const empty = { kind: '', status: '', email: '', userId: '' }

function Status({ status }) {
  const color = status === 'delivered' ? 'success' : ['bounced','failed','complained'].includes(status) ? 'error' :
    status === 'accepted' ? 'info' : 'default'
  return <Chip size="small" variant="outlined" label={states[status] || status} color={color} />
}

function Engagement({ message }) {
  if (message.kind === 'welcome') return <Typography variant="body2">Personal welcome · No open or click tracking</Typography>
  if (message.kind !== 'tip') return null
  const e = message.engagement
  if (!e) return <Typography variant="body2">Engagement unavailable</Typography>
  const events = [
    e.openAt ? 'Estimated open ' + date(e.openAt) : 'No open recorded',
    e.clickAt ? 'First click ' + date(e.clickAt) + (e.target ? ' · ' + e.target : '') : 'No click recorded',
    e.returnAt && 'Returned ' + date(e.returnAt),
    e.goalAt && (e.goal || 'Goal reached') + ' ' + date(e.goalAt),
  ]
  return <Typography variant="body2" sx={{ mt: 0.5 }}>{events.filter(Boolean).join(' · ')}</Typography>
}

function frameSource(message) {
  const studio = studioPreviewDocument(message.previewKey, message)
  if (studio) return studio
  // No network access except to the two Slatebox static image directories. No same-origin,
  // forms, scripts, popups or navigation permissions, even for a future template.
  const policy = "default-src 'none'; style-src 'unsafe-inline'; img-src https://app.slatebox.com/tips/ https://app.slatebox.com/brand/; base-uri 'none'; form-action 'none'"
  const source = '<!doctype html><meta http-equiv="Content-Security-Policy" content="' + policy + '">' + (message.html || '')
  return source
}

function Message({ message, close, filter }) {
  const [plain, setPlain] = useState(false)
  const [phone, setPhone] = useState(false)
  // Default dialog margins and padding leave only 208px for a 320px phone.
  // Give the email the available width without modifying the archived document.
  const compact = useMediaQuery('(max-width:599.95px)', { noSsr: true })
  const source = frameSource(message)
  return <Dialog open onClose={close} fullWidth fullScreen={compact} maxWidth="md" aria-labelledby="outbound-subject">
    <DialogTitle id="outbound-subject" sx={{ px: { xs: 1.5, sm: 3 }, overflowWrap: 'anywhere' }}>{message.subject || 'No subject'}</DialogTitle>
    <DialogContent sx={{ px: { xs: 1.5, sm: 3 } }}>
      {message.id ? <Box sx={{ mb: 1.5, overflowWrap: 'anywhere' }}>
        <Box sx={row}><Status status={message.status} /><Typography variant="body2">{date(message.at)}</Typography>
          {message.updated && <Typography color="text.secondary" variant="caption">Updated {date(message.updated)}</Typography>}</Box>
        <Typography variant="body2" sx={{ mt: 1 }}>From {message.from}</Typography>
        <Typography variant="body2">To {message.recipient}</Typography>
        {message.userId && <Typography variant="body2">Account {message.userId}</Typography>}
        <Engagement message={message} />
        {message.message && <Typography variant="caption" color="text.secondary">Message ID {message.message}</Typography>}
      </Box> : <Typography variant="body2">Preview only. No email was sent.</Typography>}
      {!message.id && message.profile && <Box sx={{ mt:1 }}>
        <Typography variant="body2" color="text.secondary">{message.profile}</Typography>
        {message.demos && <Typography variant="body2" fontWeight={600} sx={{mt:0.5}}>
          {message.demos.join(' → ')} · Goal · {message.goal}
        </Typography>}
      </Box>}
      <Box sx={{ ...row, my: 1 }}>
        {message.html && <Button size="small" aria-pressed={!plain} variant={plain ? 'outlined' : 'contained'} onClick={() => setPlain(false)}>Rendered</Button>}
        <Button size="small" aria-pressed={plain || !message.html} variant={plain || !message.html ? 'contained' : 'outlined'} onClick={() => setPlain(true)}>Plain text</Button>
        {message.html && !plain && !compact && <Button size="small" onClick={() => setPhone(!phone)}>{phone ? 'Desktop width' : 'Phone width'}</Button>}
        <Typography variant="caption" color="text.secondary">Links are disabled for safety.</Typography>
      </Box>
      {plain || !message.html ?
        <Box component="pre" sx={{ m: 0, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: 14, lineHeight: 1.6 }}>{message.text}</Box> :
        <iframe title="Archived email" sandbox="" referrerPolicy="no-referrer" srcDoc={source}
          style={{ display: 'block', width: '100%', maxWidth: phone && !compact ? 375 : '100%', height: '57vh', border: 0, margin: 'auto', background: 'white' }} />}
    </DialogContent>
    <DialogActions sx={{ flexWrap: 'wrap' }}>
      {message.id && <Button onClick={() => filter(message)}>All mail for this {message.userId ? 'account' : 'address'}</Button>}
      <Button variant="contained" onClick={close}>Close</Button>
    </DialogActions>
  </Dialog>
}

function AudiencePreview({ activities, preview }) {
  const [role, setRole] = useState('')
  const [goal, setGoal] = useState('')
  const [activity, setActivity] = useState('new')
  const [busy, setBusy] = useState(false)
  const field = { minWidth:0, flex:'1 1 210px' }
  const tryMix = async () => {
    setBusy(true)
    try { await preview({type:'sample',role,goal,activity}) }
    finally { setBusy(false) }
  }
  return <Box component="section" aria-label="Preview by audience" sx={surface}>
    <Typography variant="h6" component="h2">Which tips would they get?</Typography>
    <Typography variant="body2" color="text.secondary" sx={{ my:1.5 }}>
      Try a sample member four days after signup, before their first tip. This uses current priorities and available features. Experiments can change the last demo.
    </Typography>
    <Box sx={row}>
      <TextField select size="small" label="Role" value={role || 'none'} sx={field}
        onChange={e=>setRole(e.target.value === 'none' ? '' : e.target.value)}>
        <MenuItem value="none">No role selected</MenuItem>
        {Object.entries(roles).map(([id,label])=><MenuItem key={id} value={id}>{label}</MenuItem>)}
      </TextField>
      <TextField select size="small" label="First goal" value={goal || 'none'} sx={field}
        onChange={e=>setGoal(e.target.value === 'none' ? '' : e.target.value)}>
        <MenuItem value="none">No goal selected</MenuItem>
        {Object.entries(goals).filter(([id])=>!['depth','studio'].includes(id) || activities.some(a=>a.id===id))
          .map(([id,label])=><MenuItem key={id} value={id}>{label}</MenuItem>)}
      </TextField>
      <TextField select size="small" label="Recent activity" value={activity} sx={field} onChange={e=>setActivity(e.target.value)}>
        {activities.map(({id,label})=><MenuItem key={id} value={id}>{label}</MenuItem>)}
      </TextField>
      <Button variant="contained" disabled={busy} onClick={tryMix}>Preview mix</Button>
    </Box>
  </Box>
}

function Campaign({ preview }) {
  const [course, setCourse] = useState('builtin-course-security-awareness')
  const [example, setExample] = useState('welcome:')
  const [data, setData] = useState(null)
  const [address, setAddress] = useState('')
  const [confirm, setConfirm] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const apply = value => { setData(value); setAddress(value.address) }
  useEffect(() => {
    Meteor.callAsync('admin.mail.settings').then(apply, e => setError(describe(e)))
  }, [])
  async function save(enabled) {
    setBusy(true)
    setError('')
    try {
      apply(await Meteor.callAsync('admin.mail.configure', { address, enabled, confirm: enabled ? 'activate' : '' }))
    } catch (e) { setError(describe(e)) }
    finally { setBusy(false); setConfirm(false) }
  }
  if (!data) return error ? <Alert severity="error">{error}</Alert> : <p>Loading campaign…</p>
  return <>
    <Box sx={surface}>
      <Typography variant="h6" component="h2">Welcome to Slatebox 👋</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ my: 1.5 }}>Tim’s note goes once to eligible new members after verification, even when tips are paused. The question uses their first goal, then their role, or a general greeting. No open or click tracking. Subscribers receive their first tip at least 24 hours later.</Typography>
      <Box sx={row}>
        <TextField select size="small" label="Preview as Alex" value={example} onChange={e => setExample(e.target.value)} sx={{ minWidth: 220, maxWidth: '100%' }}>
          <MenuItem value="welcome:">No answers</MenuItem>
          {Object.entries(goals).map(([id,label]) => <MenuItem key={id} value={'welcome:goal:'+id}>Goal · {label}</MenuItem>)}
          {Object.entries(roles).map(([id,label]) => <MenuItem key={id} value={'welcome:role:'+id}>Role · {label}</MenuItem>)}
        </TextField>
        <Button variant="outlined" onClick={() => preview(example)}>Preview welcome</Button>
      </Box>
    </Box>
    <Box sx={surface}>
      <Box sx={row}><Typography variant="h6" component="h2">Personalized tips</Typography>
        <Chip size="small" color={data.live ? 'success' : 'default'} label={data.live ? 'Active' : 'Paused'} />
        <Button href="/admin/growth" sx={{ ml: 'auto' }}>View results</Button>
      </Box>
      <Typography variant="body2" sx={{ mt: 1 }}>From {data.sender}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ my: 1.5 }}>Delivery requires confirmation from the member. Default enrollments can confirm from any location. Enrollment continues while sending is paused. Only verified addresses receive mail. Up to three emails over 14 days, at least 48 hours apart. A random 20% receive no tips for comparison.</Typography>
      {error && <Alert severity="error">{error}</Alert>}
      {!data.ready && <Alert severity="warning">Sending is unavailable. Check the mail transport and the archive key.</Alert>}
      <Box sx={{ ...row, mt: 2 }}>
        <TextField size="small" label="Public mailing address in every tip" disabled={busy || data.live} sx={{ flex: '1 1 300px' }}
          value={address} onChange={e => setAddress(e.target.value)} slotProps={{ htmlInput: { maxLength: 250 } }} />
        {data.live ? <Button variant="outlined" disabled={busy} onClick={() => save(false)}>Pause campaign</Button> :
          <><Button onClick={() => save(false)} disabled={busy || address === data.address}>Save footer</Button>
            <Button variant="contained" disabled={busy || !data.ready || address.trim().length < 8 || address !== data.address} onClick={() => setConfirm(true)}>Start campaign</Button></>}
      </Box>
      {data.changedAt && <Typography variant="caption">Last changed {date(data.changedAt)}</Typography>}
    </Box>
    {data.sampleActivities && <AudiencePreview activities={data.sampleActivities} preview={preview} />}
    <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,300px),1fr))' }}>
      <Typography variant="body2" color="text.secondary" sx={{gridColumn:'1 / -1'}}>
        These are sample emails. A course reminder or an unopened slate from an agent comes first. Then the member’s goals, saved work and previous tips determine which three demos they see. Higher priority wins between equally relevant choices.
      </Typography>
      {data.cards.map(c => <Box key={c.key} sx={{ ...surface, mb: 0 }}>
        <Box sx={row}><Typography fontWeight={700}>{c.label}</Typography>{c.held && <Chip size="small" label={c.holdReason || "On hold"} />}</Box>
        <Typography variant="body2" sx={{ my: 1 }}>{c.trigger}</Typography>
        {c.key === 'resumeCourse' && <TextField select fullWidth size="small" label="Preview course" helperText="Preview uses sample progress. The email uses the member’s saved progress." value={course} onChange={e => setCourse(e.target.value)} sx={{ mb:1 }}>
          {data.reminderCourses.map(item => <MenuItem key={item.id} value={item.id}>{item.title}</MenuItem>)}
        </TextField>}
        <Box sx={{ ...row, justifyContent: 'space-between' }}><Typography variant="caption">Goal · {c.goal}</Typography>
          {(!c.held || c.key === 'studio') && <Button size="small" onClick={() => preview(c.key === 'resumeCourse' ? c.key+':'+course : c.key)}>Preview email</Button>}</Box>
      </Box>)}
    </Box>
    <Dialog open={confirm} onClose={() => setConfirm(false)}><DialogTitle>Start sending personalized tips?</DialogTitle>
      <DialogContent>Only verified members who explicitly requested tips can receive this series. Open estimates, clicks and in-app outcomes are tracked. Scheduled tips can resume. The public footer will show {address}.</DialogContent>
      <DialogActions><Button onClick={() => setConfirm(false)}>Cancel</Button><Button disabled={busy} variant="contained" onClick={() => save(true)}>Start sending</Button></DialogActions>
    </Dialog>
  </>
}

export default function AdminEmail() {
  const [tab, setTab] = useState(0)
  const [data, setData] = useState(null)
  const [message, setMessage] = useState(null)
  const [filter, setFilter] = useState(empty)
  const [email, setEmail] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const request = useRef(0)
  async function load(criteria, older = false) {
    const serial = ++request.current
    const last = older && data?.items.at(-1)
    setError('')
    setBusy(true)
    if (!older) setData(null)
    try {
      const before = last ? { id: last.id, at: +new Date(last.at) } : null
      const next = await Meteor.callAsync('admin.mail.list', { ...criteria, before })
      if (serial === request.current) setData({ ...next, items: older ? [...data.items, ...next.items] : next.items })
    } catch (e) { if (serial === request.current) setError(describe(e)) }
    finally { if (serial === request.current) setBusy(false) }
  }
  useEffect(() => { if (!tab) load(filter) }, [filter, tab])
  async function view(id, preview = false) {
    setError('')
    try {
      const found = await Meteor.callAsync(preview ? 'admin.mail.preview' : 'admin.mail.detail', id)
      if (!found) setError('This message is no longer available.')
      // The selected preview, never an archive record, supplies the preview key.
      setMessage(found && { ...found, previewKey: preview ? id : null })
    } catch (e) { setError(describe(e)) }
  }
  function account(m) {
    setMessage(null)
    setEmail(m.userId ? '' : m.recipient)
    setFilter({ ...empty, ...(m.userId ? { userId: m.userId } : { email: m.recipient }) })
  }
  return <AppPage navigation={<AdminNavigation />} title="Email" subtitle="Outgoing mail from the Slatebox app"
    actions={!tab && <Button variant="outlined" disabled={busy} onClick={() => load(filter)}>Refresh</Button>}>
    <AdminTabs value={tab} onChange={(_, value) => { setTab(value); setError('') }} aria-label="Email tools">
      <Tab label="Send history" /><Tab label="Campaign" /><Tab label="Feature library" />
    </AdminTabs>
    {!!error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
    {tab === 2 ? <EmailLibrary /> : tab ? <Campaign preview={key => view(key, true)} /> : <>
      <Box sx={surface}>
        <Box component="form" sx={row} onSubmit={e => { e.preventDefault(); setFilter({ ...filter, email: email.trim(), userId: '' }) }}>
          <TextField label="Exact recipient email" size="small" type="email" value={email} onChange={e => setEmail(e.target.value)} sx={{ flex: '1 1 235px' }} />
          <Button variant="contained" type="submit">Search</Button>
          <TextField select label="Category" size="small" sx={{ minWidth: 158 }} value={filter.kind} onChange={e => setFilter({ ...filter, kind: e.target.value })}>
            <MenuItem value="">All mail</MenuItem><MenuItem value="welcome">Welcome</MenuItem><MenuItem value="tip">Campaign</MenuItem><MenuItem value="service">Transactional</MenuItem>
          </TextField>
          <TextField select label="Status" size="small" sx={{ minWidth: 158 }} value={filter.status} onChange={e => setFilter({ ...filter, status: e.target.value })}>
            <MenuItem value="">All statuses</MenuItem>{Object.entries(states).map(([value, label]) => <MenuItem key={value} value={value}>{label}</MenuItem>)}
          </TextField>
          <Button onClick={() => { setEmail(''); setFilter({ ...empty }) }}>Clear</Button>
        </Box>
        {filter.userId && <Chip sx={{ mt: 1 }} label={'Account ' + filter.userId} onDelete={() => setFilter({ ...filter, userId: '' })} />}
        {data && <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          Last {data.retention} days · Accepted means the mail server took the message.
          {data.events ? ' Delivery events are enabled.' : ' Delivery events are not connected.'} Message views are logged. Campaign activity covers the first seven days. Image blocking and automatic scans can hide opens or register activity without a reader.
        </Typography>}
      </Box>
      {data?.items?.length > 0 && <ChartPanel>
        <Breakdown title="Delivery status" note={`Based on the ${data.items.length.toLocaleString()} messages loaded below. Filters and older messages change these counts.`}
          rows={groupCounts(data.items,m=>states[m.status] || m.status)} />
      </ChartPanel>}
      <Box sx={surface} aria-live="polite">
        {data?.items.map(m => <Box key={m.id} sx={{ ...row, borderBottom: '1px solid', borderColor: 'divider', py: 1.5 }}>
          <Box sx={{ flex: '1 1 280px', minWidth: 0, overflowWrap: 'anywhere' }}>
            <Typography fontWeight={650}>{m.subject}</Typography>
            <Typography variant="body2" color="text.secondary">{m.recipient}</Typography>
            <Typography variant="caption" color="text.secondary">{date(m.at)} · {m.kind === 'tip' ? 'Campaign' : m.kind === 'welcome' ? 'Welcome' : 'Transactional'}</Typography>
            <Engagement message={m} />
          </Box>
          <Status status={m.status} /><Button size="small" variant="outlined" onClick={() => view(m.id)}>View email</Button>
        </Box>)}
        {busy && <Typography>Loading messages…</Typography>}
        {data && !data.items.length && !busy && <Typography>No messages match this view. History starts when the archive is enabled.</Typography>}
        {data?.more && <Button disabled={busy} onClick={() => load(filter, true)}>Load older messages</Button>}
      </Box>
    </>}
    {message && <Message message={message} close={() => setMessage(null)} filter={account} />}
  </AppPage>
}
