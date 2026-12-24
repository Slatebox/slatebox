// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Team settings › Data › Team learning report › Compliance evidence: make a signed training report for one of the
// team's courses over a period, sign off an exercise's after-action report (findings, action items with owners), and,
// for each report, download its PDF or evidence ZIP and send it with Send to compliance tool (the same picker as a
// signed-off version: SendToCompliance, with the report's id). learn.evidence.* (the same actions the API, exec and the
// MCP tools call): the team's owner and admins. Evidence, never an attestation.
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import SendToCompliance from './SendToCompliance'
import { actionItem } from './action-items.mjs'

const W = {
  title: 'Compliance evidence',
  intro: 'Signed training reports and exercise after-action reports for your compliance tool (Drata, Sprinto, Vanta and others). Suggested controls: SOC 2 CC1.4 and CC2.2 for training, CC7.4 and CC7.5 for exercises. Slatebox gives evidence; your auditor decides.',
  make: 'Make training evidence',
  from: 'From', to: 'To', course: 'Course',
  aar: 'Sign off an after-action report',
  step: 'Exercise',
  findings: 'Findings and gaps (one per line)',
  actions: 'Action items (one per line: the action - its owner - its due date, YYYY-MM-DD)',
  summary: 'Summary (optional)',
  sign: 'Sign off',
  none: 'No reports yet.',
  pdf: 'PDF', zip: 'ZIP',
}
const MADE_BY = { agent: ' (made by their agent)', schedule: ' (a recurring send)' }
const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10)
const when = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' }) : '')

function save({ fileName, mimeType, base64 }) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** courses: the team report's courses ([{ projectId, title }]). The exercise steps come with learn.evidence.list. */
export default function TrainingEvidence({ orgId, courses = [] }) {
  const [reports, setReports] = useState([])
  const [exercises, setExercises] = useState([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [projectId, setProjectId] = useState(courses[0]?.projectId || '')
  const [from, setFrom] = useState(isoDay(Date.now() - 365 * 86_400_000))
  const [to, setTo] = useState(isoDay(Date.now()))
  const [exercise, setExercise] = useState('')
  const [findings, setFindings] = useState('')
  const [actions, setActions] = useState('')
  const [summary, setSummary] = useState('')

  const load = () => Meteor.callAsync('learn.evidence.list', { orgId }).then((out) => {
    setReports(out.reports || [])
    setExercises(out.exercises || [])
    setExercise((had) => had || (out.exercises?.[0] ? `${out.exercises[0].projectId}/${out.exercises[0].stepId}` : ''))
  }, () => setReports([]))
  useEffect(() => { load() }, [orgId])

  const run = async (fn) => {
    setBusy(true)
    setMessage('')
    try {
      await fn()
      await load()
    } catch (error) {
      setMessage(error?.reason || error?.message || 'That did not work.')
    } finally {
      setBusy(false)
    }
  }
  const makeTraining = () => run(() => Meteor.callAsync('learn.evidence.training', { orgId, projectId, from: `${from}T00:00:00.000Z`, to: `${to}T23:59:59.999Z` }))
  const signOff = () => run(async () => {
    const [p, stepId] = exercise.split('/')
    const lines = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean)
    await Meteor.callAsync('learn.evidence.exercise', {
      projectId: p, stepId, findings: lines(findings),
      actions: lines(actions).map(actionItem),
      ...(summary.trim() && { summary: summary.trim() }),
    })
    setFindings('')
    setActions('')
    setSummary('')
  })
  const file = (reportId, format) => run(async () => save(await Meteor.callAsync('learn.evidence.file', { reportId, format })))

  return (
    <Box component="section" aria-labelledby="training-evidence" data-training-evidence="" sx={{ display: 'grid', gap: 1.25, mt: 1 }}>
      <Typography id="training-evidence" component="h4" fontWeight={650}>{W.title}</Typography>
      <Typography variant="body2" color="text.secondary">{W.intro}</Typography>
      {message && <Alert severity="warning">{message}</Alert>}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
        <TextField select size="small" label={W.course} value={projectId} onChange={(e) => setProjectId(e.target.value)} sx={{ minWidth: 220 }}>
          {courses.map((c) => <MenuItem key={c.projectId} value={c.projectId}>{c.title}</MenuItem>)}
        </TextField>
        <TextField size="small" type="date" label={W.from} value={from} onChange={(e) => setFrom(e.target.value)} InputLabelProps={{ shrink: true }} />
        <TextField size="small" type="date" label={W.to} value={to} onChange={(e) => setTo(e.target.value)} InputLabelProps={{ shrink: true }} />
        <Button variant="outlined" size="small" disabled={busy || !projectId} onClick={makeTraining} data-training-evidence-make="">{W.make}</Button>
      </Box>
      {exercises.length > 0 && (
        <Box sx={{ display: 'grid', gap: 1 }} data-training-evidence-aar="">
          <Typography variant="body2" fontWeight={600}>{W.aar}</Typography>
          <TextField select size="small" label={W.step} value={exercise} onChange={(e) => setExercise(e.target.value)} sx={{ maxWidth: 420 }}>
            {exercises.map((x) => <MenuItem key={`${x.projectId}/${x.stepId}`} value={`${x.projectId}/${x.stepId}`}>{x.title}</MenuItem>)}
          </TextField>
          <TextField size="small" multiline minRows={2} label={W.findings} value={findings} onChange={(e) => setFindings(e.target.value)} />
          <TextField size="small" multiline minRows={2} label={W.actions} value={actions} onChange={(e) => setActions(e.target.value)} />
          <TextField size="small" multiline minRows={2} label={W.summary} value={summary} onChange={(e) => setSummary(e.target.value)} inputProps={{ maxLength: 2000 }} />
          <Box><Button variant="outlined" size="small" disabled={busy || !exercise} onClick={signOff} data-training-evidence-sign="">{W.sign}</Button></Box>
        </Box>
      )}
      {reports.length === 0 ? <Typography variant="body2" color="text.secondary">{W.none}</Typography> : reports.map((r) => (
        <Box key={r.reportId} data-training-evidence-report={r.reportId} sx={(theme) => ({ display: 'grid', gap: 0.5, p: 1.25, border: `1px solid ${theme.palette.divider}`, borderRadius: 1.5 })}>
          <Typography variant="body2" fontWeight={600}>{r.kind === 'exercise' ? 'After-action report' : 'Training evidence'}: {r.title}</Typography>
          {r.summary.rehearsal && <Typography variant="body2" color={r.summary.rehearsal.completed ? 'text.secondary' : 'warning.main'}>
            {r.summary.rehearsal.completed ? 'Participation requirements met' : 'Incomplete rehearsal'} · {r.summary.rehearsal.voted} of {r.summary.rehearsal.planned} updates voted on · {r.summary.rehearsal.recorded} decisions recorded
          </Typography>}
          <Typography variant="caption" color="text.secondary">
            {r.kind === 'exercise'
              ? `${r.summary.participants} took part, ${r.summary.credited} credited, ${r.summary.findings} findings, ${r.summary.actionItems} action items`
              : `${when(r.summary.from)} to ${when(r.summary.to)}: ${r.summary.completed} completed, ${r.summary.notCompleted} not yet`}
            {r.summary.truncated ? ' (not everyone is listed)' : ''}
            {` · signed by ${r.signedBy}${MADE_BY[r.madeBy] || ''} on ${when(r.signedAt)} · SHA-256 ${r.contentHash.slice(0, 12)}…`}
          </Typography>
          <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
            <Button size="small" disabled={busy} onClick={() => file(r.reportId, 'pdf')}>{W.pdf}</Button>
            <Button size="small" disabled={busy} onClick={() => file(r.reportId, 'zip')}>{W.zip}</Button>
            <SendToCompliance attestationId={r.reportId} />
          </Box>
        </Box>
      ))}
    </Box>
  )
}
