// The Course tab's Learners section (Slatebox Learn U4), for the managers and the owner of the project: everyone the
// course was assigned to and everyone who started it, with their status, steps done, highest score of their own on each
// knowledge check, certificate and when it lapses, and Download CSV. Assign asks a person (by address) or your whole
// team to take it, with a due date; anyone who cannot open the project yet is let in as a viewer, and an address with
// no account gets an invitation. Every change is a learn.* action (api/client/learn.js), checked again on the server.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Checkbox from '@mui/material/Checkbox'
import Chip from '@mui/material/Chip'
import CircularProgress from '@mui/material/CircularProgress'
import FormControlLabel from '@mui/material/FormControlLabel'
import IconButton from '@mui/material/IconButton'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import learnApi from '../../../api/client/learn'
import { reportCsv, reportFileName, STATUS_WORDS } from '../../../api/common/learn/report.mjs'
import { courseErrorWords } from './courseModel.mjs'

const RECERT_WORDS = { '': 'As the course says', 0: 'Never', 6: 'Every 6 months', 12: 'Every year', 24: 'Every 2 years' }
const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' }) : '')

function download(report) {
  const blob = new Blob([reportCsv(report)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = reportFileName(report.title)
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function CourseLearners({ projectId }) {
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState({ email: '', team: false, dueAt: '', recertMonths: '' })
  const orgId = useTracker(() => Meteor.user()?.orgId || null, [])

  const load = () => learnApi.report({ projectId }).then((r) => { setReport(r); setError('') }, (e) => setError(courseErrorWords(e)))
  useEffect(() => { load() }, [projectId])

  async function assign(event) {
    event.preventDefault()
    setBusy(true)
    try {
      const input = {
        projectId,
        ...(form.team ? { teamId: orgId } : { email: form.email.trim() }),
        ...(form.dueAt && { dueAt: form.dueAt }),
        ...(form.recertMonths !== '' && { recertMonths: Number(form.recertMonths) }),
      }
      const done = await learnApi.assign(input)
      const who = form.team ? 'Your team' : form.email.trim()
      setNotice([
        `${who} ${done.updated ? 'was assigned already: the due date changed.' : 'is assigned the course.'}`,
        done.granted ? (done.invited ? 'They can open the project once they sign up with that address.' : 'They can open the project now, as viewers.') : '',
        done.emailed ? 'We emailed them a link to the course.' : '',
        done.granted && done.invited && !done.emailed ? 'Send them the project’s address.' : '',
      ].filter(Boolean).join(' '))
      setForm({ email: '', team: false, dueAt: '', recertMonths: '' })
      await load()
    } catch (e) { setNotice(courseErrorWords(e)) } finally { setBusy(false) }
  }
  async function revoke(row) {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`Revoke ${row.name}’s certificate? Its page and every Open Badges verifier will say it was revoked, and it is not issued again on its own.`)) return
    setBusy(true)
    try {
      await learnApi.revokeCertificate({ certificateId: row.certificateId })
      setNotice(`${row.name}’s certificate is revoked.`)
      await load()
    } catch (e) { setNotice(courseErrorWords(e)) } finally { setBusy(false) }
  }
  async function unassign(assignmentId) {
    setBusy(true)
    try {
      await learnApi.unassign({ projectId, assignmentId })
      await load()
    } catch (e) { setNotice(courseErrorWords(e)) } finally { setBusy(false) }
  }

  if (error) return <Alert severity="error">{error}</Alert>
  if (!report) return <CircularProgress size={24} aria-label="Reading the course’s learners" />
  const t = report.totals
  return (
    <Box component="section" aria-labelledby="course-learners" data-course-learners={projectId} sx={{ display: 'grid', gap: 1.5, mt: 2 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Typography id="course-learners" component="h3" variant="h6" sx={{ flex: 1 }}>Learners</Typography>
        <Typography variant="body2" color="text.secondary">
          {[`${t.learners} ${t.learners === 1 ? 'learner' : 'learners'}`, `${t.certified} certified`, t.overdue ? `${t.overdue} overdue` : '', t.invited ? `${t.invited} invited` : '', report.guests ? `${report.guests} ${report.guests === 1 ? 'guest' : 'guests'}` : ''].filter(Boolean).join(' · ')}
        </Typography>
        <Button variant="outlined" size="small" disabled={!t.learners && !t.invited} onClick={() => download(report)} data-course-csv="">Download CSV</Button>
      </Box>
      {notice && <Alert severity="info" onClose={() => setNotice('')}>{notice}</Alert>}

      <Box component="form" onSubmit={assign} aria-label="Assign the course" data-course-assign="" sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
        {!form.team && (
          <TextField size="small" type="email" label="Email address" value={form.email} required onChange={(e) => setForm({ ...form, email: e.target.value })} sx={{ minWidth: 240 }} />
        )}
        {orgId && <FormControlLabel control={<Checkbox checked={form.team} onChange={(e) => setForm({ ...form, team: e.target.checked })} />} label="Everyone in my team" />}
        <TextField size="small" type="date" label="Due" value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField size="small" select label="Take again" value={form.recertMonths} onChange={(e) => setForm({ ...form, recertMonths: e.target.value })} sx={{ width: 190 }}>
          {Object.entries(RECERT_WORDS).map(([value, words]) => <MenuItem key={value} value={value}>{words}</MenuItem>)}
        </TextField>
        <Button type="submit" variant="contained" disableElevation disabled={busy || (!form.team && !form.email.trim())}>Assign</Button>
      </Box>

      {report.learners.length === 0 && report.invited.length === 0 ? (
        <Typography color="text.secondary">Nobody has started this course yet. Assign it above, or share the project.</Typography>
      ) : (
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small" aria-label="Learners">
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Steps</TableCell>
                {report.checks.map((c) => <TableCell key={c.stepId}>{c.title || 'Knowledge check'}</TableCell>)}
                <TableCell>Due</TableCell>
                <TableCell>Certificate</TableCell>
                <TableCell aria-label="Take back an assignment" />
              </TableRow>
            </TableHead>
            <TableBody>
              {report.learners.map((row) => (
                <TableRow key={row.userId} data-learner={row.userId}>
                  <TableCell>{row.name}{row.viaTeam ? <Typography component="span" variant="caption" color="text.secondary"> (team)</Typography> : null}</TableCell>
                  <TableCell><Chip size="small" label={STATUS_WORDS[row.status]} color={row.status === 'certified' ? 'success' : row.status === 'lapsed' ? 'warning' : 'default'} /></TableCell>
                  <TableCell>{row.done} of {row.required}</TableCell>
                  {report.checks.map((c) => {
                    const best = row.checks.find((x) => x.stepId === c.stepId)
                    return <TableCell key={c.stepId}>{best?.max ? `${best.score} of ${best.max}` : '–'}</TableCell>
                  })}
                  <TableCell sx={{ color: row.overdue ? 'error.main' : undefined }}>{row.dueAt ? `${day(row.dueAt)}${row.overdue ? ' (overdue)' : ''}` : ''}</TableCell>
                  <TableCell>
                    {/* moved to the student's own account: that it did, never where (learn/certificate-move.mjs) */}
                    {row.moved && <span data-certificate-moved="">{row.revoked ? 'Revoked' : 'Moved to the student\u2019s own account'}</span>}
                    {!row.moved && row.certificateUrl ? <Link href={row.certificateUrl} target="_blank" rel="noopener">{row.revoked ? 'Revoked' : row.expiresAt ? `Until ${day(row.expiresAt)}` : 'View'}</Link> : ''}
                    {row.certificateId && !row.revoked && <Button size="small" color="error" disabled={busy} onClick={() => revoke(row)} data-revoke-certificate={row.certificateId} sx={{ ml: 1, minWidth: 0 }}>Revoke</Button>}
                  </TableCell>
                  <TableCell>
                    {row.assignmentId && <IconButton size="small" aria-label={`Take back ${row.name}’s assignment`} disabled={busy} onClick={() => unassign(row.assignmentId)}><CloseIcon fontSize="small" /></IconButton>}
                  </TableCell>
                </TableRow>
              ))}
              {report.invited.map((row) => (
                <TableRow key={row.assignmentId} data-invited="">
                  <TableCell>{row.email}</TableCell>
                  <TableCell><Chip size="small" label={STATUS_WORDS.invited} /></TableCell>
                  <TableCell colSpan={1 + report.checks.length} />
                  <TableCell>{day(row.dueAt)}</TableCell>
                  <TableCell />
                  <TableCell><IconButton size="small" aria-label={`Take back ${row.email}’s assignment`} disabled={busy} onClick={() => unassign(row.assignmentId)}><CloseIcon fontSize="small" /></IconButton></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
    </Box>
  )
}
