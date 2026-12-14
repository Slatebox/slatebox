// Admin › Feedback (/admin/feedback): what people asked for and reported, and what became of it. On
// Slatebox Cloud, the Slatebox team's queue (from Cloud and from self-hosted installs); on a self-hosted
// server, what people there sent to its admin, and the switch for sending feedback to Slatebox.
// For the server administrator only: the route shows it to them alone and every method checks again
// (server/feedback/meteor.js). Nothing here is posted anywhere: "Copy for GitHub Discussions" copies
// the words (never who sent them) for the owner to post by hand.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { Link as RouterLink } from '../../router'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Drawer from '@mui/material/Drawer'
import FormControlLabel from '@mui/material/FormControlLabel'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import MenuItem from '@mui/material/MenuItem'
import Skeleton from '@mui/material/Skeleton'
import Switch from '@mui/material/Switch'
import Tab from '@mui/material/Tab'
import Tabs from '@mui/material/Tabs'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import AppPage from '../../common/AppPage'
import { AccountSection, FinePrint, MONO } from '../../common/AccountLayout'
import CONSTANTS from '../../../api/common/constants'
import { ADMIN_SECTIONS, SELF_HOST_SECTIONS, selfHostedServer } from '../../../api/common/server-admin.mjs'
import { KIND_LABELS, SOURCE_LABELS, STATUSES, STATUS_LABELS } from '../../../api/common/feedback.mjs'
import { FEEDBACK_PAGE, digestLine, forDiscussions, itemLine, listQuery, sectionLabel, statusTabs } from './feedback-view.mjs'

const M = CONSTANTS.methods.feedback
const A = M.admin
const when = (d) => (d ? new Date(d).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }) : '–')
const failure = (e) => e?.reason || e?.message || 'That did not work. Try again.'

function Row({ label, children }) {
  return (
    <Box sx={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 1.5, py: 0.5 }}>
      <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>{label}</Typography>
      <Box sx={{ minWidth: 0, overflowWrap: 'anywhere' }}>{children}</Box>
    </Box>
  );
}

// A self-hosted server's switch: whether people here may send feedback to the Slatebox team.
function CentralCard() {
  const [state, setState] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { Meteor.callAsync(M.settings.get).then(setState, (e) => setError(failure(e))) }, [])
  if (!state?.selfHosted) return error ? <Alert severity="warning">{error}</Alert> : null
  const change = async (event) => {
    setBusy(true); setError('')
    try { setState(await Meteor.callAsync(M.settings.set, event.target.checked)) } catch (e) { setError(failure(e)) } finally { setBusy(false) }
  }
  return (
    <AccountSection title={FEEDBACK_PAGE.centralTitle} data-feedback-central="">
      <FormControlLabel control={<Switch checked={state.central} onChange={change} disabled={busy || state.locked} slotProps={{
        input: { 'data-feedback-central-switch': '' }
      }} />}
        label={state.central ? FEEDBACK_PAGE.centralOn : FEEDBACK_PAGE.centralOff} />
      <FinePrint>{state.locked ? FEEDBACK_PAGE.centralLocked : FEEDBACK_PAGE.centralDetail}</FinePrint>
      {error && <FinePrint role="alert">{error}</FinePrint>}
    </AccountSection>
  );
}

function DigestCard({ digest, onOpen }) {
  if (!digest) return <Skeleton variant="rounded" height={120} />
  return (
    <AccountSection title="This week" data-feedback-digest="">
      <Typography>{digestLine(digest)}</Typography>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', my: 1 }}>
        {Object.entries(digest.byKind).filter(([, n]) => n).map(([kind, n]) => <Chip key={kind} size="small" label={`${kind === 'none' ? 'No kind' : KIND_LABELS[kind]}: ${n}`} />)}
        {Object.entries(digest.bySource).filter(([, n]) => n).map(([source, n]) => <Chip key={source} size="small" variant="outlined" label={`${SOURCE_LABELS[source]}: ${n}`} />)}
      </Box>
      {digest.topTags.length > 0 && <Typography variant="body2" sx={{
        color: "text.secondary"
      }}>{`Top tags: ${digest.topTags.map((t) => `${t.tag} (${t.count})`).join(', ')}`}</Typography>}
      {digest.oldestNew.length > 0 && (
        <>
          <Typography variant="body2" sx={{ mt: 1.5, fontWeight: 700 }}>Waiting longest</Typography>
          <List dense disablePadding>
            {digest.oldestNew.map((item) => (
              <ListItemButton key={item.id} onClick={() => onOpen(item.id)} sx={{ borderRadius: 1 }}>
                <ListItemText primary={item.excerpt} secondary={when(item.createdAt)} />
              </ListItemButton>
            ))}
          </List>
        </>
      )}
    </AccountSection>
  );
}

function ItemDrawer({ id, onClose, onChanged, onNext = null }) {
  const [item, setItem] = useState(null)
  const [shot, setShot] = useState(null)
  const [tags, setTags] = useState('')
  const [reply, setReply] = useState('')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  useEffect(() => {
    if (!id) return undefined
    let live = true
    setItem(null); setShot(null); setReply(''); setNote(null)
    Meteor.callAsync(A.get, id).then((answer) => {
      if (!live) return
      setItem(answer)
      setTags((answer.tags || []).join(', '))
      if (answer.hasShot) Meteor.callAsync(A.shot, id).then((picture) => { if (live && picture) setShot(`data:${picture.type};base64,${picture.data}`) }, () => {})
    }, (e) => { if (live) setNote({ severity: 'error', text: failure(e) }) })
    return () => { live = false }
  }, [id])
  const act = async (fn, done) => {
    setBusy(true); setNote(null)
    try {
      const answer = await fn()
      if (answer && answer.id) setItem(answer)
      if (done) setNote({ severity: 'success', text: done })
      onChanged()
      return answer
    } catch (e) {
      setNote({ severity: 'error', text: failure(e) })
      return null
    } finally {
      setBusy(false)
    }
  }
  const copy = async () => {
    const { text, url } = forDiscussions(item)
    try { await navigator.clipboard.writeText(text) } catch { /* the page opens either way; the words are on screen */ }
    window.open(url, '_blank', 'noopener,noreferrer')
    setNote({ severity: 'info', text: 'Copied without who sent it or how to reach them. Paste it into the new discussion.' })
  }
  const remove = async () => {
    if (!window.confirm('Delete this feedback and its picture? This cannot be undone.')) return
    const answer = await act(() => Meteor.callAsync(A.remove, id))
    if (answer?.removed) onClose()
  }
  return (
    <Drawer anchor="right" open={Boolean(id)} onClose={onClose} data-feedback-drawer="" slotProps={{
      paper: { sx: { width: { xs: '100%', sm: 520 }, p: 3 } }
    }}>
      {!item && !note && <Skeleton variant="rounded" height={240} />}
      {note && <Alert severity={note.severity} sx={{ mb: 2 }}>{note.text}</Alert>}
      {item && (
        <Box sx={{ display: 'grid', gap: 2 }}>
          <Typography sx={{ whiteSpace: 'pre-wrap' }} data-feedback-item-text="">{item.text}</Typography>
          <Box>
            <Row label="Kind"><Typography variant="body2">{item.kind ? KIND_LABELS[item.kind] : 'Not given'}</Typography></Row>
            <Row label="From"><Typography variant="body2">{`${SOURCE_LABELS[item.source]}${item.guest ? ', a guest' : item.signedIn ? ', signed in' : ''}${item.via === 'agent' ? ', sent by an agent' : item.via === 'chat' ? ', from Ask Slatebox' : ''}`}</Typography></Row>
            <Row label="Sent"><Typography variant="body2">{when(item.createdAt)}</Typography></Row>
            <Row label="Version"><Typography variant="body2" sx={{ fontFamily: MONO }}>{item.app ? `${item.app.version} (${item.app.build})` : '–'}</Typography></Row>
            <Row label="Browser"><Typography variant="body2">{item.browser || '–'}</Typography></Row>
            <Row label="Page"><Typography variant="body2">{item.page}</Typography></Row>
            {item.install && <Row label="Install"><Typography variant="body2" sx={{ fontFamily: MONO }}>{`${item.install.id} (${item.install.verified ? 'verified' : 'not verified'})`}</Typography></Row>}
            <Row label="Contact"><Typography variant="body2" data-feedback-contact-email="">{item.contact ? `${item.contact.email}${item.contact.verified ? '' : ` (${FEEDBACK_PAGE.unverified})`}` : 'Not asked'}</Typography></Row>
            <Row label="Kept until"><Typography variant="body2">{when(item.deleteAfter)}</Typography></Row>
          </Box>
          {shot && <Box component="img" src={shot} alt="The picture of the slate that came with this feedback" sx={{ maxWidth: '100%', border: 1, borderColor: 'divider', borderRadius: 1 }} />}
          <TextField select size="small" label="Status" value={item.status} disabled={busy} onChange={(e) => act(() => Meteor.callAsync(A.setStatus, id, e.target.value))} slotProps={{
            htmlInput: { 'data-feedback-status': '' }
          }}>
            {STATUSES.map((status) => <MenuItem key={status} value={status}>{STATUS_LABELS[status]}</MenuItem>)}
          </TextField>
          <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
            <TextField size="small" fullWidth label="Tags" helperText="Separate them with commas. At most 8." value={tags} onChange={(e) => setTags(e.target.value)} disabled={busy} />
            <Button disabled={busy} onClick={() => act(() => Meteor.callAsync(A.setTags, id, tags.split(',').map((t) => t.trim()).filter(Boolean)), 'Tags saved.')}>Save</Button>
          </Box>
          {item.contact ? (
            <Box sx={{ display: 'grid', gap: 1 }}>
              <TextField multiline minRows={3} label={`Reply to ${item.contact.email}`} value={reply} onChange={(e) => setReply(e.target.value)} disabled={busy} slotProps={{
                htmlInput: { maxLength: 4000, 'data-feedback-reply': '' }
              }} />
              <Box><Button variant="contained" disableElevation disabled={busy || !reply.trim()} onClick={async () => { if (await act(() => Meteor.callAsync(A.reply, id, reply), 'Reply sent by email.')) setReply('') }}>Send reply</Button></Box>
              {!item.contact.verified && <FinePrint>{FEEDBACK_PAGE.unverifiedReply}</FinePrint>}
              {item.replies.length > 0 && <FinePrint>{item.replies.map((r) => `Replied ${when(r.at)}`).join(' · ')}</FinePrint>}
            </Box>
          ) : <FinePrint>{FEEDBACK_PAGE.replyOff}</FinePrint>}
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            <Button variant="outlined" onClick={copy} data-feedback-discussions="">Copy for GitHub Discussions</Button>
            <Button variant="outlined" color="error" onClick={remove} disabled={busy} data-feedback-delete="">Delete</Button>
            {onNext && <Button onClick={onNext} disabled={busy} data-feedback-next="">Next</Button>}
            <Button onClick={onClose}>Close</Button>
          </Box>
        </Box>
      )}
    </Drawer>
  );
}

export default function Feedback() {
  const selfHosted = selfHostedServer(Meteor.settings)
  const sections = selfHosted ? [...ADMIN_SECTIONS, ...SELF_HOST_SECTIONS] : ADMIN_SECTIONS
  const [tab, setTab] = useState('new')
  const [q, setQ] = useState('')
  const [tag, setTag] = useState('')
  const [source, setSource] = useState('all')
  const [page, setPage] = useState(null)
  const [digest, setDigest] = useState(null)
  const [open, setOpen] = useState(null)
  const [error, setError] = useState(null)
  const [tick, setTick] = useState(0)

  useEffect(() => {
    let live = true
    const timer = setTimeout(() => {
      Meteor.callAsync(A.list, listQuery({ tab, q, tag, source })).then((answer) => { if (live) setPage(answer) }, (e) => { if (live) setError(failure(e)) })
    }, 250)
    return () => { live = false; clearTimeout(timer) }
  }, [tab, q, tag, source, tick])
  useEffect(() => { Meteor.callAsync(A.digest).then(setDigest, () => setDigest(null)) }, [tick])
  const setStatus = async (id, status) => {
    setError(null)
    try { await Meteor.callAsync(A.setStatus, id, status); setTick((n) => n + 1) } catch (e) { setError(failure(e)) }
  }
  // The item after this one in the list, for the drawer's Next.
  const nextOf = (id) => {
    const items = page?.items || []
    const at = items.findIndex((item) => item.id === id)
    return at >= 0 && at + 1 < items.length ? items[at + 1].id : null
  }

  return (
    <AppPage title={FEEDBACK_PAGE.title} subtitle={selfHosted ? FEEDBACK_PAGE.selfHostSubtitle : FEEDBACK_PAGE.cloudSubtitle} data-admin-feedback="">
      <Box component="nav" aria-label="Admin sections" sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', mb: 3 }} data-admin-sections="">
        {sections.map((section) => (
          <Button key={section.id} component={RouterLink} to={section.to} size="small" disableElevation
            variant={section.id === 'feedback' ? 'contained' : 'outlined'} aria-current={section.id === 'feedback' ? 'page' : undefined}>
            {section.id === 'overview' ? 'Overview' : section.id === 'feedback' ? sectionLabel(section.title, page?.counts?.new) : section.title}
          </Button>
        ))}
      </Box>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={{ display: 'grid', gap: 3 }}>
        {selfHosted && <CentralCard />}
        <DigestCard digest={digest} onOpen={setOpen} />
        <Box>
          <Tabs value={tab} onChange={(_e, value) => setTab(value)} variant="scrollable" allowScrollButtonsMobile aria-label="Status">
            {statusTabs(page?.counts).map((t) => <Tab key={t.id} value={t.id} label={`${t.label} (${t.count})`} data-feedback-tab={t.id} />)}
          </Tabs>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', my: 2 }}>
            <TextField size="small" label="Search" value={q} onChange={(e) => setQ(e.target.value)} sx={{ minWidth: 220 }} />
            <TextField size="small" label="Tag" value={tag} onChange={(e) => setTag(e.target.value)} sx={{ width: 160 }} />
            {!selfHosted && (
              <TextField select size="small" label="From" value={source} onChange={(e) => setSource(e.target.value)} sx={{ width: 220 }}>
                <MenuItem value="all">Everywhere</MenuItem>
                <MenuItem value="cloud">{SOURCE_LABELS.cloud}</MenuItem>
                <MenuItem value="selfhost">{SOURCE_LABELS.selfhost}</MenuItem>
              </TextField>
            )}
          </Box>
          {!page && <Skeleton variant="rounded" height={200} />}
          {page && page.items.length === 0 && <Typography sx={{
            color: "text.secondary"
          }}>{FEEDBACK_PAGE.empty}</Typography>}
          {page && page.items.length > 0 && (
            <List disablePadding data-feedback-list="">
              {page.items.map((item) => (
                <Box key={item.id} sx={{ display: 'flex', alignItems: 'flex-start', gap: 1 }}>
                  <ListItemButton onClick={() => setOpen(item.id)} sx={{ borderRadius: 1, alignItems: 'flex-start', flex: 1, minWidth: 0 }} data-feedback-item={item.id}>
                    <ListItemText primary={item.excerpt} secondary={itemLine(item)} />
                    <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', ml: 1 }}>
                      {item.tags.map((t) => <Chip key={t} size="small" label={t} />)}
                    </Box>
                  </ListItemButton>
                  {/* Triage from the list: the status changes here, without opening the item. */}
                  <TextField select size="small" value={item.status} onChange={(e) => setStatus(item.id, e.target.value)} sx={{ width: 130, mt: 1 }}
                    slotProps={{
                      htmlInput: { 'aria-label': `Status of "${item.excerpt.slice(0, 40)}"`, 'data-feedback-row-status': item.id }
                    }}>
                    {STATUSES.map((status) => <MenuItem key={status} value={status}>{STATUS_LABELS[status]}</MenuItem>)}
                  </TextField>
                </Box>
              ))}
            </List>
          )}
        </Box>
      </Box>
      <ItemDrawer id={open} onClose={() => setOpen(null)} onChanged={() => setTick((n) => n + 1)} onNext={nextOf(open) ? () => setOpen(nextOf(open)) : null} />
    </AppPage>
  );
}
