import React, { useEffect, useState } from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableHead from '@mui/material/TableHead'
import TableRow from '@mui/material/TableRow'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { PUBLIC_COURSE_TIERS } from '../../../../api/common/learn/public-course-caps.mjs'
import { COURSE_CAP_FIELDS, COURSE_CAP_PARTS, COURSE_CAP_TIER_LABELS, courseCapCell, courseCapsForm, courseCapsInput } from './course-caps-view.mjs'

const usd = (micros) => `$${(micros / 1_000_000).toFixed(2)}`
const failure = (err, fallback) => err?.reason || err?.message || fallback

// Admin › AI control › Course builder: what people may build and publish a day as public courses (slatebox.com/courses),
// by tier, and what Slatebox pays for it: a spending limit a build, and what all builds and guests' builds may cost a
// day on Cloud. Calls learn.publicCourses.caps.get and learn.publicCourses.caps.set (the server checks the
// administrator; each change is audit-logged as course-caps-changed). What is saved here wins over the deploy settings
// (learn.publicCourses); Reset goes back to them. Without a meter (self-host) the cost caps are off and only the publish
// and report caps apply, so only those are shown.
export default function CourseBuilderCaps() {
  const [data, setData] = useState(null)
  const [form, setForm] = useState({})
  const [note, setNote] = useState(null)
  const [busy, setBusy] = useState(false)

  const load = async () => {
    try {
      const next = await Meteor.callAsync('learn.publicCourses.caps.get', {})
      setData(next)
      setForm(courseCapsForm(next.caps))
    } catch (err) {
      setNote({ severity: 'error', text: failure(err, 'The course builder caps could not be read.') })
    }
  }
  useEffect(() => { load() }, [])

  if (!data) return note ? <Alert severity={note.severity}>{note.text}</Alert> : null
  const metered = data.metered === true
  const shown = (field) => field && (metered || !field.cost)

  const save = async (reset = false) => {
    setBusy(true)
    setNote(null)
    try {
      const caps = reset ? Object.fromEntries(Object.keys(data.stored || {}).map((key) => [key, null])) : courseCapsInput(form, data.caps)
      if (!Object.keys(caps).length) { setNote({ severity: 'info', text: 'Nothing changed.' }); return }
      await Meteor.callAsync('learn.publicCourses.caps.set', { caps })
      setNote({ severity: 'success', text: reset ? 'Back to the deploy settings.' : 'Saved. New builds use it within 15 seconds.' })
      await load()
    } catch (err) {
      setNote({ severity: 'error', text: failure(err, 'That did not save.') })
    } finally {
      setBusy(false)
    }
  }

  const field = (f) => (
    <TextField size="small" fullWidth={!f.part} value={form[f.key] ?? ''} helperText={f.part ? undefined : f.help}
      inputProps={{ inputMode: f.dollars ? 'decimal' : 'numeric', 'aria-label': f.label, 'data-course-cap-field': f.key }}
      onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
  )
  const parts = COURSE_CAP_PARTS.filter(({ part }) => PUBLIC_COURSE_TIERS.some((tier) => shown(courseCapCell(tier, part))))
  const today = data.today

  return (
    <Box sx={{ display: 'grid', gap: 2, maxWidth: 980 }} data-admin-course-caps="">
      <Typography>
        Anyone can build a public course by talking with the agent at slatebox.com/courses. These caps keep it fair and keep the cost known.
        Course builds have their own spending limit and never use the free agent allowance. Days are UTC. 0 turns a part off.
      </Typography>
      {!metered && <Alert severity="info">This server has no meter, so spending and revisions have no limits here. Builds a day, and the publish, length and report caps still apply.</Alert>}
      {today && (
        <Box data-admin-course-today="">
          <Typography variant="subtitle1">Today ({today.day})</Typography>
          <Typography>Builds started: {today.builds} (guests {today.guestBuilds}). Courses published: {today.publishes}.</Typography>
          <Typography>
            Spent {usd(today.spentMicros)}{today.heldMicros ? ` (and ${usd(today.heldMicros)} held by calls running now)` : ''} of the {usd(data.caps.cloudMicrosPerDay)} daily cap for all of Cloud.
            Guests: {usd(today.guestSpentMicros)} of their {usd(data.caps.guestCloudMicrosPerDay)} part of it.
          </Typography>
        </Box>
      )}
      <Box sx={{ overflowX: 'auto' }}>
        <Table size="small" aria-label="Course builder caps by tier">
          <TableHead>
            <TableRow>
              <TableCell>Who</TableCell>
              {parts.map(({ part, label }) => <TableCell key={part}>{label}</TableCell>)}
            </TableRow>
          </TableHead>
          <TableBody>
            {PUBLIC_COURSE_TIERS.map((tier) => (
              <TableRow key={tier} data-course-cap-tier={tier}>
                <TableCell component="th" scope="row">{COURSE_CAP_TIER_LABELS[tier]}</TableCell>
                {parts.map(({ part }) => {
                  const cell = courseCapCell(tier, part)
                  return <TableCell key={part}>{shown(cell) ? field(cell) : <Typography variant="body2" color="text.secondary">{tier === 'ownKey' && part === 'BuildMicros' ? 'None: their key pays' : 'No limit'}</Typography>}</TableCell>
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      {/* These names are sentences: each stands whole above its box, and the two boxes of a row start level. */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' }, columnGap: 2, rowGap: 0.5 }}>
        {COURSE_CAP_FIELDS.filter((f) => !f.tier && shown(f)).map((f) => (
          <Box component="label" key={f.key} sx={{ display: 'grid', gap: 0.5, alignContent: 'start', mb: 1.5, '@supports (grid-template-rows: subgrid)': { gridRow: 'span 2', gridTemplateRows: 'subgrid' } }}>
            <Typography component="span" variant="body2" sx={{ alignSelf: 'end' }} data-course-cap-label="">{f.label}</Typography>
            {field(f)}
          </Box>
        ))}
      </Box>
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button variant="contained" disableElevation disabled={busy} onClick={() => save(false)}>Save</Button>
        {Object.keys(data.stored || {}).length > 0 && <Button disabled={busy} onClick={() => save(true)}>Reset to the deploy settings</Button>}
      </Box>
      {note && <Alert severity={note.severity}>{note.text}</Alert>}
    </Box>
  )
}
