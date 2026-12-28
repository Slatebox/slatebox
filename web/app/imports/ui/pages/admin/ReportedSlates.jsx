// Admin › Library review › Reported slates (server/slate-reports): what people reported, what is closed until somebody
// decides, and the decision. A reporter is a guest or an account of some age here, never a name. Look draws the slate and
// lists every word on it, also what the drawing does not show.
import React, { useCallback, useEffect, useState } from 'react'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import FormControlLabel from '@mui/material/FormControlLabel'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Skeleton from '@mui/material/Skeleton'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { SPACE } from '../../common/AccountLayout'
import slateReportsApi from '../../../api/client/slateReports'
import { OWNER_REASONS, REPORT_NOTE_MAX, SLATE_REPORT_REASONS, reasonLabel } from '../../../api/common/slate-reports/model.mjs'

const VIEWS = [{ id: 'waiting', label: 'Waiting' }, { id: 'decided', label: 'Decided' }]
const WHY = { child: 'Closed: somebody says a child is at risk', reports: 'Closed: several people reported it', confirmed: 'Closed: its words match what is not allowed' }
const DECIDED = { restore: 'Nothing wrong', remove: 'Removed', suspend: 'Removed, account turned off', gone: 'Deleted by its owner', trash: 'Deleted by the teacher' }
const when = (iso) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')
const failed = (error) => error?.reason || error?.message || 'That did not work. Try again in a moment.'

const many = (n, one, more) => (n === 1 ? one : `${n} ${more}`)
/** The photos and files on it, which the picture leaves out: each opens when it is chosen, never by itself. */
function Attached({ files = [], more = 0, closed = 0, inside = 0 }) {
  const elsewhere = files.some((file) => file.from)
  const said = [
    files.length > 0 && 'The picture above leaves them out. Each opens in a new tab.',
    elsewhere && 'One from another site is fetched from there, so that site sees that somebody opened it.',
    more > 0 && `${more} more aren’t listed.`,
    closed > 0 && `${many(closed, '1 is', 'are')} closed with the slate, and ${closed === 1 ? 'opens' : 'open'} again when you restore it.`,
    inside > 0 && `${many(inside, '1 picture is', 'pictures are')} part of the slate itself and can’t be opened from here.`,
  ].filter(Boolean)
  if (!said.length) return null
  return (
    <Box data-reported-files="">
      <Typography variant="subtitle2" component="h3" sx={{ mb: 0.5 }}>Photos and files on it</Typography>
      <Typography variant="body2" color="text.secondary">{said.join(' ')}</Typography>
      {files.length > 0 && <Box component="ul" sx={{ m: 0, mt: 0.75, p: 0, listStyle: 'none', display: 'flex', flexWrap: 'wrap', columnGap: 2, rowGap: 0.5 }}>
        {files.map((file, i) => <li key={file.href}><Link href={file.href} target="_blank" rel="noopener noreferrer">{`File ${i + 1}${file.from ? `, from ${file.from}` : ''}`}</Link></li>)}
      </Box>}
    </Box>
  )
}

function LookDialog({ one, api, onClose }) {
  const [seen, setSeen] = useState(null)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    let live = true
    api.open(one.slateId).then((answer) => { if (live) setSeen(answer) }).catch((error) => { if (live) setProblem(failed(error)) })
    return () => { live = false }
  }, [one.slateId])
  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" aria-labelledby="reported-look">
      <DialogTitle id="reported-look" sx={{ overflowWrap: 'anywhere' }}>{one.name}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2 }}>
        {problem && <Alert severity="error">{problem}</Alert>}
        {!seen && !problem && <Skeleton variant="rounded" height={260} />}
        {seen?.gone && <Typography>This slate was deleted for good.</Typography>}
        {/* a picture, never markup of this page: nothing in the slate runs or loads here, so its photos are opened one by one */}
        {seen?.svg && <Box component="img" alt={`The slate ${one.name}`} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(seen.svg)}`}
          sx={{ width: '100%', maxHeight: 460, objectFit: 'contain', border: 1, borderColor: 'divider', borderRadius: 1, bgcolor: '#fff' }} />}
        {seen && !seen.gone && !seen.svg && <Typography color="text.secondary">There is nothing to draw on this slate.</Typography>}
        {seen?.attached && <Attached {...seen.attached} />}
        {seen?.words && <Box>
          <Typography variant="subtitle2" component="h3" sx={{ mb: 0.5 }}>Every word on it, also what the picture does not show</Typography>
          <Box component="pre" tabIndex={0} aria-label="Every word on the slate" sx={{ m: 0, p: 1.5, maxHeight: 220, overflow: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', font: 'inherit', fontSize: 14, border: 1, borderColor: 'divider', borderRadius: 1 }}>{seen.words}</Box>
        </Box>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  )
}

function DecideDialog({ one, action, api, onClose, onDone }) {
  const top = SLATE_REPORT_REASONS.find((row) => one.reports.some((report) => report.reason === row.id))?.id || 'other'
  const [reason, setReason] = useState(top)
  const [message, setMessage] = useState('')
  const [reinstate, setReinstate] = useState(true)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const restore = action === 'restore'
  async function decide() {
    setBusy(true)
    setProblem('')
    try {
      onDone(await api.decide({ slateId: one.slateId, action, ...(restore ? { reinstate: one.owner?.suspended === true && reinstate } : { reason, ...(message.trim() && { message: message.trim() }) }) }))
    } catch (error) {
      setProblem(failed(error))
      setBusy(false)
    }
  }
  const title = restore ? `Restore “${one.name}”?` : action === 'remove' ? `Remove “${one.name}”?` : `Remove “${one.name}” and turn the account off?`
  const text = restore ? (one.hidden === 'removed'
    ? 'It opens again just as it was, with its sharing, comments, versions, pictures and files. Its owner is told.'
    : 'It opens again just as it was, with its sharing, comments and versions. Its owner is told.')
    : action === 'remove' ? 'It closes for everyone, its owner included, and so do the pictures and files only it used. You can bring all of it back for 30 days. Then it is deleted for good.'
      : 'The slate and the pictures and files only it used close for everyone, and its owner is signed out everywhere and can’t sign in. You can undo this for 30 days. Then the slate is deleted for good. Their other slates stay as they are. Apps they connected are disconnected, and stay so.'
  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs" aria-labelledby="reported-decide">
      <DialogTitle id="reported-decide" sx={{ overflowWrap: 'anywhere' }}>{title}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2 }}>
        <Typography>{text}</Typography>
        {restore && one.owner?.suspended && <FormControlLabel control={<Checkbox checked={reinstate} onChange={(event) => setReinstate(event.target.checked)} />} label="Turn the owner’s account on again" />}
        {!restore && <>
          <TextField select label="What the owner is told" value={reason} onChange={(event) => setReason(event.target.value)} fullWidth sx={{ mt: 0.5 }}>
            {SLATE_REPORT_REASONS.map((row) => <MenuItem key={row.id} value={row.id}>{OWNER_REASONS[row.id]}</MenuItem>)}
          </TextField>
          <TextField label="Note to the owner (optional)" value={message} onChange={(event) => setMessage(event.target.value.slice(0, REPORT_NOTE_MAX))} multiline minRows={2} fullWidth helperText="Never say who reported it." />
        </>}
        {problem && <Alert severity="error" role="alert">{problem}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" disableElevation color={restore ? 'primary' : 'error'} onClick={decide} disabled={busy}>{restore ? 'Restore' : action === 'remove' ? 'Remove' : 'Remove and suspend'}</Button>
      </DialogActions>
    </Dialog>
  )
}

/** onDecided: the tab's own count is read again. */
export default function ReportedSlates({ api = slateReportsApi, onDecided = () => {} }) {
  const [view, setView] = useState('waiting')
  const [answer, setAnswer] = useState(null)
  const [problem, setProblem] = useState('')
  const [told, setTold] = useState('')
  const [look, setLook] = useState(null)
  const [deciding, setDeciding] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => api.list({ tab: view }).then((next) => { setAnswer(next); setProblem('') }).catch((error) => setProblem(failed(error))), [view])
  useEffect(() => { setAnswer(null); load() }, [view])
  const done = (words) => { setDeciding(null); setTold(words); load(); onDecided() }
  async function nothingWrong(one) {
    setBusy(true)
    try { await api.decide({ slateId: one.slateId, action: 'restore' }); done(`“${one.name}” stays open.`) } catch (error) { setProblem(failed(error)) } finally { setBusy(false) }
  }
  const cases = answer?.cases || []
  return (
    <Box component="section" aria-label="Reported slates" data-testid="reported-slates" sx={{ mt: SPACE.group }}>
      {answer && !answer.on && <Alert severity="info" sx={{ mb: 2 }}>Reporting is off on this server. What was reported before is still here to decide.</Alert>}
      <Box sx={{ display: 'flex', gap: 0.75 }} role="group" aria-label="Which reports">
        {VIEWS.map((entry) => <Chip key={entry.id} label={entry.label} clickable color={view === entry.id ? 'primary' : 'default'} variant={view === entry.id ? 'filled' : 'outlined'} aria-pressed={view === entry.id} onClick={() => setView(entry.id)} />)}
      </Box>
      <Typography role="status" sx={{ mt: told ? 2 : 0 }}>{told}</Typography>
      {problem && <Alert severity="error" sx={{ mt: 2 }}>{problem}</Alert>}
      {!answer && !problem && <Skeleton variant="rounded" height={160} sx={{ mt: 2 }} />}
      {answer && !cases.length && <Typography color="text.secondary" sx={{ mt: 2 }}>{view === 'waiting' ? 'Nothing is reported.' : 'Nothing was decided yet.'}</Typography>}
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, mt: 2, display: 'grid', gap: 2 }}>
        {cases.map((one) => (
          <Box component="li" key={one.slateId} data-testid="reported-slate" sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2.5, display: 'grid', gap: 1.5, minWidth: 0 }}>
            <Box sx={{ minWidth: 0 }}>
              <Typography component="h3" sx={{ fontWeight: 700, fontSize: 17, overflowWrap: 'anywhere' }}>{one.name}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                {[one.owner ? (one.owner.guest ? 'Made by a guest' : `Made by ${one.owner.name || one.owner.email || 'an account'}`) : 'Its owner’s account was deleted', one.owner?.student && 'a student', one.className && `in the class ${one.className}`].filter(Boolean).join(', ')}
              </Typography>
            </Box>
            {(one.hidden || one.urgent || one.again || one.owner?.suspended || one.decision) && <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75 }}>
              {view === 'waiting' && one.hidden === 'checking' && <Chip size="small" label={WHY[one.why] || 'Closed until you decide'} sx={{ bgcolor: 'warning.light', color: '#1f1300', height: 'auto', '& .MuiChip-label': { whiteSpace: 'normal', py: 0.4 } }} />}
              {one.urgent && view === 'waiting' && <Chip size="small" color="error" variant="outlined" label="Look at this first" />}
              {one.again && view === 'waiting' && <Chip size="small" variant="outlined" label="Reported again after somebody found nothing wrong" sx={{ height: 'auto', '& .MuiChip-label': { whiteSpace: 'normal', py: 0.4 } }} />}
              {one.decision && view === 'decided' && <Chip size="small" label={`${DECIDED[one.decision.action] || one.decision.action} · ${when(one.decision.at)}`} />}
              {one.owner?.suspended && <Chip size="small" variant="outlined" label="Account turned off" />}
            </Box>}
            {one.automatic && <Typography variant="body2">An automatic check: {one.automatic}</Typography>}
            {one.teacher && <Typography variant="body2">Their teacher {one.teacher.says === 'fine' ? 'found nothing wrong' : 'deleted it'} ({when(one.teacher.at)}).</Typography>}
            {one.reports.length > 0 && <Box component="ul" sx={{ m: 0, pl: 2.5, display: 'grid', gap: 0.75, listStyleType: 'disc' }}>
              {one.reports.map((row) => (
                <li key={row.id}>
                  <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}><strong>{reasonLabel(row.reason)}</strong>{row.child ? ', a child is at risk' : ''}{row.note ? `: “${row.note}”` : ''}</Typography>
                  <Typography variant="body2" color="text.secondary">{row.who} · {when(row.at)}</Typography>
                </li>
              ))}
            </Box>}
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
              <Button size="small" variant="outlined" onClick={() => setLook(one)}>Look at it</Button>
              {view === 'waiting' && (one.hidden
                ? <Button size="small" onClick={() => setDeciding({ one, action: 'restore' })} disabled={busy}>Restore</Button>
                : <Button size="small" onClick={() => nothingWrong(one)} disabled={busy}>Nothing wrong</Button>)}
              {view === 'waiting' && <>
                <Button size="small" color="error" onClick={() => setDeciding({ one, action: 'remove' })} disabled={busy}>Remove</Button>
                {one.owner && !one.owner.student && <Button size="small" color="error" onClick={() => setDeciding({ one, action: 'suspend' })} disabled={busy}>Remove and suspend the account</Button>}
              </>}
              {view === 'decided' && one.hidden === 'removed' && <Button size="small" onClick={() => setDeciding({ one, action: 'restore' })} disabled={busy}>Restore</Button>}
            </Box>
          </Box>
        ))}
      </Box>
      {look && <LookDialog one={look} api={api} onClose={() => setLook(null)} />}
      {deciding && <DecideDialog one={deciding.one} action={deciding.action} api={api} onClose={() => setDeciding(null)}
        onDone={(out) => done(out.action === 'restore' ? (out.gone ? 'Its owner deleted their account, so the slate is gone for good.' : out.trashed ? 'Its owner had deleted it, so it is in their trash again.' : `“${deciding.one.name}” is open again.`) : `“${deciding.one.name}” is removed.${out.suspended ? ' The account is turned off.' : ''}`)} />}
    </Box>
  )
}
