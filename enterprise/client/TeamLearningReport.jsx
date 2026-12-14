// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Team settings › Data › Team learning report (slot team.learningReport): every course of the team, with who is
// assigned, started and finished and the average score, then each person's status, progress and score in each course,
// filtered by course, with Download CSV. learn.teamReport (the same action the API, exec and the MCP tool
// team_learning_report call): the team's owner and admins. Below it, Compliance evidence (TrainingEvidence.jsx).
import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import CircularProgress from '@mui/material/CircularProgress'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { enterpriseSlots } from '/imports/api/client/enterprise-slots.mjs'
import TrainingEvidence from './TrainingEvidence'
import { REPORT_WORDS as W, courseRows, peopleRows, percentText, teamReportCsv, teamReportFileName } from '../common/learn-report.mjs'

const day = (iso) => (iso ? new Date(iso).toLocaleDateString('en-US', { dateStyle: 'medium', timeZone: 'UTC' }) : '')

function download(report) {
  const blob = new Blob([teamReportCsv(report)], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = teamReportFileName()
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function TeamLearningReport() {
  const orgId = useTracker(() => Meteor.user()?.orgId || null, [])
  const [report, setReport] = useState(null)
  const [state, setState] = useState('loading') // loading | ready | forbidden | failed
  const [message, setMessage] = useState('')
  const [course, setCourse] = useState('')

  const load = () => {
    if (!orgId) return
    setState('loading')
    Meteor.callAsync('learn.teamReport', { orgId }).then((out) => {
      setReport(out)
      setState('ready')
    }, (error) => {
      if (enterpriseSlots.lockIfRefused(error)) return
      const code = error?.error
      setState(code === 'forbidden' || code === 'not_found' ? 'forbidden' : 'failed')
      setMessage(error?.reason || '')
    })
  }
  useEffect(load, [orgId])

  // Only the team's owner and admins read it; anyone else sees nothing here.
  if (!orgId || state === 'forbidden') return null
  const courses = courseRows(report)
  const people = peopleRows(report, course)
  const hasRows = peopleRows(report).length > 0

  return (
    <Box component="section" aria-labelledby="team-learning-report" data-team-learning-report={state}
      sx={(theme) => ({ display: 'grid', gap: 1.5, mt: 2, p: 2.5, border: `1px solid ${theme.palette.divider}`, borderRadius: 2, bgcolor: 'background.paper', minWidth: 0 })}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <Box sx={{ flex: 1, minWidth: 220 }}>
          <Typography id="team-learning-report" component="h3" sx={{
            fontWeight: 650
          }}>{W.title}</Typography>
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>{W.intro}</Typography>
        </Box>
        {state === 'ready' && (
          <Button variant="outlined" size="small" disabled={!hasRows} onClick={() => download(report)} data-team-learning-csv="">{W.csv}</Button>
        )}
      </Box>

      {state === 'loading' && <CircularProgress size={24} aria-label={W.loading} />}
      {state === 'failed' && (
        <Alert severity="warning" action={<Button color="inherit" size="small" onClick={load}>{W.retry}</Button>}>{message || W.failed}</Alert>
      )}

      {state === 'ready' && courses.length === 0 && <Typography data-team-learning-empty="" sx={{
        color: "text.secondary"
      }}>{W.none}</Typography>}
      {state === 'ready' && courses.length > 0 && (
        <>
          <Box sx={{ overflowX: 'auto' }}>
            <Table size="small" aria-label="Courses">
              <TableHead>
                <TableRow>
                  <TableCell>{W.course}</TableCell>
                  {Object.values(W.columns).map((label) => <TableCell key={label} align="right">{label}</TableCell>)}
                </TableRow>
              </TableHead>
              <TableBody>
                {courses.map((row) => (
                  <TableRow key={row.projectId} hover selected={course === row.projectId} data-team-learning-course={row.projectId}>
                    <TableCell component="th" scope="row">
                      <Link component="button" type="button" underline="hover" onClick={() => setCourse(course === row.projectId ? '' : row.projectId)}
                        aria-pressed={course === row.projectId} sx={{ textAlign: 'left', font: 'inherit' }}>
                        {row.title}
                      </Link>
                    </TableCell>
                    <TableCell align="right">{row.assigned}</TableCell>
                    <TableCell align="right">{row.started}</TableCell>
                    <TableCell align="right">{row.finished}</TableCell>
                    <TableCell align="right">{row.certified}</TableCell>
                    <TableCell align="right" sx={row.overdue ? { color: 'error.main', fontWeight: 600 } : undefined}>{row.overdue}</TableCell>
                    <TableCell align="right">{percentText(row.averageScore) || '–'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>

          <TextField select size="small" label={W.course} value={course} onChange={(event) => setCourse(event.target.value)} sx={{ maxWidth: 360 }} data-team-learning-filter="">
            <MenuItem value="">{W.allCourses}</MenuItem>
            {courses.map((row) => <MenuItem key={row.projectId} value={row.projectId}>{row.title}</MenuItem>)}
          </TextField>

          {people.length === 0 ? (
            <Typography sx={{
              color: "text.secondary"
            }}>{W.nobody}</Typography>
          ) : (
            <Box sx={{ overflowX: 'auto' }}>
              <Table size="small" aria-label="People">
                <TableHead>
                  <TableRow>
                    <TableCell>{W.people.name}</TableCell>
                    {!course && <TableCell>{W.people.course}</TableCell>}
                    <TableCell>{W.people.status}</TableCell>
                    <TableCell align="right">{W.people.progress}</TableCell>
                    <TableCell align="right">{W.people.score}</TableCell>
                    <TableCell>{W.people.due}</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {people.map((row) => (
                    <TableRow key={row.key} data-team-learning-row={row.status}>
                      <TableCell component="th" scope="row">{row.name}</TableCell>
                      {!course && <TableCell>{row.course}</TableCell>}
                      <TableCell>
                        {row.certificateUrl ? <Link href={row.certificateUrl} target="_blank" rel="noopener noreferrer">{row.statusText}</Link> : row.statusText}
                        {!row.assigned && <Typography component="span" variant="body2" sx={{
                          color: "text.secondary"
                        }}> (not assigned)</Typography>}
                      </TableCell>
                      <TableCell align="right">{percentText(row.percent)}</TableCell>
                      <TableCell align="right" title={row.checks.filter((check) => check.max).map((check) => `${check.title || 'Check'}: ${check.score} of ${check.max}`).join('\n') || undefined}>
                        {percentText(row.score) || '–'}
                      </TableCell>
                      <TableCell sx={row.overdue ? { color: 'error.main', fontWeight: 600 } : undefined}>
                        {row.dueAt ? `${day(row.dueAt)}${row.overdue ? ' (overdue)' : ''}` : ''}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Box>
          )}
          <TrainingEvidence orgId={orgId} courses={courses.map((row) => ({ projectId: row.projectId, title: row.title }))} />
        </>
      )}
    </Box>
  );
}
