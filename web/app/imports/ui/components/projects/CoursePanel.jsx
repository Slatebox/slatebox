// The project page's Course tab (Slatebox Learn): a project that is a course shows its title, length, the learner's
// progress ring, the numbered path with ticks and highest check scores, and Start or Continue, which opens the next
// step in learn mode (/canvas/<shareId>?learn=<projectId>). Editors build the path here (add a slate of the project as
// a step, order, drill-ins, pass marks), name its badge and how often it must be taken again, and managers publish a
// version, assign the course and read its Learners (CourseLearners). A learner who finished it sees View certificate.
// Editors also build it with the agent (CourseBuilder): an outline, step drafts and a review, each kept or discarded.
// Every change goes through the learn.* actions that tokens, exec and the MCP tools call too (api/client/learn.js); the
// server checks it again.
import React, { useEffect, useMemo, useState } from 'react'
import { useNavigate } from '../../router'
import Box from '@mui/material/Box'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import CircularProgress from '@mui/material/CircularProgress'
import IconButton from '@mui/material/IconButton'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import CheckCircleIcon from '@mui/icons-material/CheckCircle'
import RadioButtonUncheckedIcon from '@mui/icons-material/RadioButtonUnchecked'
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward'
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined'
import learnApi, { learnPath, rememberLearning } from '../../../api/client/learn'
import projectsApi from '../../../api/client/projects'
import { STEP_KIND_WORDS, STEP_KINDS, COURSE_LEVELS } from '../../../api/common/learn/course-model.mjs'
import { coursePathInput, courseErrorWords, moveStep, newStepId, startLabel, startStep } from './courseModel.mjs'
import CourseLearners from './CourseLearners'
import CourseBuilder from './CourseBuilder'
import CertificateToast from '../learn/CertificateToast'

const LEVEL_WORDS = { intro: 'Intro', core: 'Core', advanced: 'Advanced' }
const RECERT_WORDS = { 0: 'Never', 6: 'Every 6 months', 12: 'Every year', 24: 'Every 2 years' }

/** A progress ring with the percent in its middle. */
function Ring({ percent }) {
  return (
    <Box sx={{ position: 'relative', display: 'inline-flex' }} role="img" aria-label={`${percent}% done`}>
      <CircularProgress variant="determinate" value={100} size={64} thickness={4} sx={{ color: 'action.hover', position: 'absolute' }} />
      <CircularProgress variant="determinate" value={percent} size={64} thickness={4} />
      <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <Typography variant="body2" sx={{
          fontWeight: 700
        }}>{percent}%</Typography>
      </Box>
    </Box>
  );
}

export default function CoursePanel({ drive, linkKey = null, onChanged }) {
  const history = useNavigate()
  const [answer, setAnswer] = useState(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [problems, setProblems] = useState([])
  const [slates, setSlates] = useState(null)
  const [draft, setDraft] = useState({ shareId: '', kind: 'read', title: '', parentStepId: '', passMark: '' })
  const [details, setDetails] = useState(null)
  const [earned, setEarned] = useState(null)

  const load = () => learnApi.progress({ projectId: drive._id, ...(linkKey && { linkKey }) })
  useEffect(() => {
    let live = true
    load().then((a) => {
      if (!live) return
      setAnswer(a)
      setError('')
      if (a?.progress?.credential?.issuedNow) setEarned(a.progress.credential)
    }, (e) => { if (live) setError(courseErrorWords(e)) })
    return () => { live = false }
  }, [drive._id, linkKey])
  // the project's slates, for an editor choosing a step's slate
  useEffect(() => {
    if (!editing || slates) return
    projectsApi.slates({ projectId: drive._id, folders: true }).then((a) => setSlates(a.slates || []), () => setSlates([]))
  }, [editing])

  const course = answer?.course
  const progress = answer?.progress
  const states = useMemo(() => new Map((progress?.steps || []).map((s) => [s.stepId, s])), [progress])
  if (error) return <Alert severity="error" sx={{ my: 2 }}>{error}</Alert>
  if (!course) return <Box sx={{ display: 'flex', justifyContent: 'center', py: 6 }}><CircularProgress aria-label="Opening the course" /></Box>

  const open = (step) => {
    if (!step?.shareId) return
    rememberLearning({ projectId: drive._id, linkKey, stepId: step.stepId })
    history(learnPath(step.shareId, drive._id) + (linkKey ? `&p=${encodeURIComponent(linkKey)}` : ''))
  }
  async function savePath(path) {
    setBusy(true)
    try {
      const saved = await learnApi.updatePath({ projectId: drive._id, path: coursePathInput(path), rev: course.rev })
      setAnswer((had) => ({ ...had, course: saved.course }))
      setProblems(saved.problems || [])
      onChanged?.()
    } catch (e) { setNotice(courseErrorWords(e)) } finally { setBusy(false) }
  }
  async function saveDetails(event) {
    event.preventDefault()
    setBusy(true)
    try {
      const badge = { ...(course.badge || {}), name: details.badgeName.trim() || details.title }
      const saved = await learnApi.setCourse({
        projectId: drive._id,
        rev: course.rev,
        course: { title: details.title, minutes: Number(details.minutes) || 0, level: details.level, summary: details.summary, recertMonths: Number(details.recertMonths) || 0, badge },
      })
      setAnswer((had) => ({ ...had, course: saved.course }))
      setProblems(saved.problems || [])
      setDetails(null)
      onChanged?.()
    } catch (e) { setNotice(courseErrorWords(e)) } finally { setBusy(false) }
  }
  async function publish() {
    setBusy(true)
    try {
      const done = await learnApi.publish({ projectId: drive._id })
      setAnswer((had) => ({ ...had, course: done.course }))
      setProblems([])
      setNotice(done.changed ? `Published version ${done.version}. Learners take this version now.` : `Nothing changed since version ${done.version}.`)
    } catch (e) {
      setNotice(courseErrorWords(e))
      if (e?.details?.problems) setProblems(e.details.problems)
    } finally { setBusy(false) }
  }
  function addStep(event) {
    event.preventDefault()
    if (!draft.shareId) return
    const slate = slates?.find((s) => s.shareId === draft.shareId)
    const step = {
      stepId: newStepId(course.path, draft.title || slate?.name || draft.kind),
      kind: draft.kind,
      shareId: draft.shareId,
      ...(draft.title.trim() && { title: draft.title.trim() }),
      ...(draft.parentStepId && { parentStepId: draft.parentStepId }),
      ...(draft.kind === 'check' && draft.passMark !== '' && { passMark: Number(draft.passMark) }),
    }
    savePath([...course.path, step]).then(() => setDraft({ shareId: '', kind: 'read', title: '', parentStepId: '', passMark: '' }))
  }

  const next = startStep(course, progress)
  const parents = course.path.filter((s) => !s.parentStepId && (s.kind === 'read' || s.kind === 'present'))
  return (
    <Box component="section" aria-labelledby="course-title" data-course-panel={drive._id} sx={{ display: 'grid', gap: 2, py: 2, maxWidth: 880 }}>
      <Box sx={{ display: 'flex', gap: 2, alignItems: 'center', flexWrap: 'wrap' }}>
        <Ring percent={progress?.percent ?? 0} />
        <Box sx={{ flex: '1 1 280px', minWidth: 0 }}>
          <Typography id="course-title" component="h2" variant="h5" sx={{
            fontWeight: 750
          }}>{course.title}</Typography>
          <Typography variant="body2" sx={{
            color: "text.secondary"
          }}>
            {[LEVEL_WORDS[course.level], course.minutesText, `${progress?.done ?? 0} of ${progress?.required ?? course.path.length} steps done`,
              course.canEdit ? (course.version ? `Version ${course.version}${course.changedSincePublished ? ', changed since' : ''}` : 'Not published yet') : null].filter(Boolean).join(' · ')}
          </Typography>
          {course.summary && <Typography sx={{ mt: 0.5 }}>{course.summary}</Typography>}
        </Box>
        {next && (
          <Button variant="contained" disableElevation size="large" sx={{ borderRadius: 6, px: 3 }} data-course-start="" onClick={() => open(next)}>
            {startLabel(progress)}
          </Button>
        )}
      </Box>
      {progress?.complete && (
        <Alert severity="success" data-course-done=""
          action={progress.credential?.verifyUrl ? <Button color="inherit" size="small" href={progress.credential.verifyUrl} target="_blank" rel="noopener">View certificate</Button> : null}>
          {progress.credential
            ? (progress.credential.expired ? 'You finished this course. Your certificate has lapsed: pass its checks again to renew it.' : 'You finished this course and earned its certificate.')
            : 'You finished this course.'}
        </Alert>
      )}
      <CertificateToast credential={earned} title={course.title} onClose={() => setEarned(null)} />
      {notice && <Alert severity="info" onClose={() => setNotice('')} data-course-notice="">{notice}</Alert>}
      {course.canEdit && problems.length > 0 && (
        <Alert severity="warning" data-course-problems="">
          {problems.map((p, i) => <div key={i}>{p.message}</div>)}
        </Alert>
      )}

      <Box component="ol" aria-label="Course path" sx={{ listStyle: 'none', m: 0, p: 0, display: 'grid', gap: 0.5 }}>
        {course.path.length === 0 && <Typography sx={{
          color: "text.secondary"
        }}>No steps yet.{course.canEdit ? ' Ask the agent for an outline, or add the project’s slates as steps.' : ''}</Typography>}
        {course.path.map((step, i) => {
          const state = states.get(step.stepId)
          return (
            <Box component="li" key={step.stepId} data-course-step={step.stepId} sx={{ display: 'flex', alignItems: 'center', gap: 1, pl: step.parentStepId ? 4 : 0 }}>
              {state?.done ? <CheckCircleIcon color="success" aria-label="Done" /> : <RadioButtonUncheckedIcon color="disabled" aria-label="Not done yet" />}
              <Box component={step.shareId ? 'button' : 'div'} type={step.shareId ? 'button' : undefined} onClick={step.shareId ? () => open(step) : undefined}
                sx={{ flex: 1, minWidth: 0, textAlign: 'left', border: 1, borderColor: 'divider', borderRadius: 1.5, bgcolor: 'background.paper', p: 1.25, font: 'inherit', color: 'text.primary',
                  cursor: step.shareId ? 'pointer' : 'default', '&:hover': step.shareId ? { borderColor: 'primary.main' } : {}, '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main' } }}>
                <Typography variant="caption" sx={{
                  color: "text.secondary"
                }}>{step.n}. {STEP_KIND_WORDS[step.kind]}{step.parentStepId ? ' · drill-in' : ''}{step.required ? '' : ' · optional'}</Typography>
                <Typography noWrap sx={{
                  fontWeight: 600
                }}>{step.title}</Typography>
                {step.kind === 'check' && (
                  <Typography variant="caption" sx={{
                    color: "text.secondary"
                  }}>
                    {state?.best ? `Best ${state.best.score} of ${state.best.max}${state.best.via === 'agent' ? ' (agent practice)' : ''} · ` : ''}Pass mark {step.passMark}%
                  </Typography>
                )}
                {!step.shareId && <Typography variant="caption" color="error">This step’s slate is no longer in the project.</Typography>}
              </Box>
              {editing && (
                <Box sx={{ display: 'flex' }}>
                  <IconButton aria-label={`Move ${step.title} up`} disabled={busy || i === 0} onClick={() => savePath(moveStep(course.path, i, -1))}><ArrowUpwardIcon fontSize="small" /></IconButton>
                  <IconButton aria-label={`Move ${step.title} down`} disabled={busy || i === course.path.length - 1} onClick={() => savePath(moveStep(course.path, i, 1))}><ArrowDownwardIcon fontSize="small" /></IconButton>
                  <IconButton aria-label={`Take ${step.title} out of the course`} disabled={busy}
                    onClick={() => savePath(course.path.filter((s) => s.stepId !== step.stepId).map((s) => (s.parentStepId === step.stepId ? { ...s, parentStepId: null } : s)))}>
                    <DeleteOutlineIcon fontSize="small" />
                  </IconButton>
                </Box>
              )}
            </Box>
          );
        })}
      </Box>

      {course.canEdit && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Button variant={editing ? 'contained' : 'outlined'} disableElevation onClick={() => setEditing((on) => !on)} data-course-edit="">{editing ? 'Done editing' : 'Edit the path'}</Button>
          <Button variant="outlined" onClick={() => setDetails(details ? null : { title: course.title, minutes: course.minutes || 0, level: course.level, summary: course.summary || '', badgeName: course.badgeTypedName || course.badge?.name || '', recertMonths: course.recertMonths || 0 })}>Title, badge and length</Button>
          {course.canPublish && <Button variant="outlined" disabled={busy || !course.path.length} onClick={publish} data-course-publish="">Publish</Button>}
        </Box>
      )}
      {details && (
        <Box component="form" onSubmit={saveDetails} sx={{ display: 'grid', gap: 1.5, maxWidth: 560 }}>
          <TextField label="Course title" value={details.title} onChange={(e) => setDetails({ ...details, title: e.target.value })} slotProps={{ htmlInput: { maxLength: 120 } }} required />
          <TextField label="What it covers" value={details.summary} onChange={(e) => setDetails({ ...details, summary: e.target.value })} multiline minRows={2} slotProps={{ htmlInput: { maxLength: 600 } }} />
          <Box sx={{ display: 'flex', gap: 1.5 }}>
            <TextField label="Minutes" type="number" value={details.minutes} onChange={(e) => setDetails({ ...details, minutes: e.target.value })} slotProps={{ htmlInput: { min: 0, max: 600 } }} sx={{ width: 140 }} />
            <TextField select label="Level" value={details.level} onChange={(e) => setDetails({ ...details, level: e.target.value })} sx={{ width: 180 }}>
              {COURSE_LEVELS.map((level) => <MenuItem key={level} value={level}>{LEVEL_WORDS[level]}</MenuItem>)}
            </TextField>
          </Box>
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
            <TextField label="Badge name" value={details.badgeName} placeholder={details.title} onChange={(e) => setDetails({ ...details, badgeName: e.target.value })} slotProps={{ htmlInput: { maxLength: 80 } }} sx={{ flex: '1 1 240px' }}
              helperText={course.badgeTypedName && details.badgeName === course.badgeTypedName ? `Certificates will say "${course.badge?.name}": a badge name is the course title or a short form of it.` : 'Learners earn this badge when they finish. Their certificate shows it.'} />
            <TextField select label="Take again" value={details.recertMonths} onChange={(e) => setDetails({ ...details, recertMonths: e.target.value })} sx={{ width: 190 }}
              helperText="When a certificate lapses">
              {Object.entries(RECERT_WORDS).map(([value, words]) => <MenuItem key={value} value={Number(value)}>{words}</MenuItem>)}
            </TextField>
          </Box>
          <Box><Button type="submit" variant="contained" disableElevation disabled={busy || !details.title.trim()}>Save</Button></Box>
        </Box>
      )}
      {editing && (
        <Box component="form" onSubmit={addStep} aria-label="Add a step" data-course-add="" sx={{ display: 'grid', gap: 1.5, p: 2, border: 1, borderColor: 'divider', borderRadius: 2 }}>
          <Typography sx={{
            fontWeight: 650
          }}>Add a step</Typography>
          {slates === null ? <CircularProgress size={20} aria-label="Finding the project’s slates" /> : (
            <TextField select label="Slate" value={draft.shareId} onChange={(e) => setDraft({ ...draft, shareId: e.target.value })} required>
              {slates.length === 0 && <MenuItem value="" disabled>This project has no slates yet</MenuItem>}
              {slates.map((s) => <MenuItem key={s.shareId} value={s.shareId}>{s.name || 'Untitled slate'}</MenuItem>)}
            </TextField>
          )}
          <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
            <TextField select label="Kind" value={draft.kind} onChange={(e) => setDraft({ ...draft, kind: e.target.value, parentStepId: '' })} sx={{ width: 200 }}>
              {STEP_KINDS.map((kind) => <MenuItem key={kind} value={kind}>{STEP_KIND_WORDS[kind]}</MenuItem>)}
            </TextField>
            {draft.kind === 'read' && parents.length > 0 && (
              <TextField select label="Drill-in under" value={draft.parentStepId} onChange={(e) => setDraft({ ...draft, parentStepId: e.target.value })} sx={{ width: 240 }}>
                <MenuItem value="">None: a step of its own</MenuItem>
                {parents.map((p) => <MenuItem key={p.stepId} value={p.stepId}>{p.title}</MenuItem>)}
              </TextField>
            )}
            {draft.kind === 'check' && (
              <TextField label="Pass mark %" type="number" value={draft.passMark} placeholder={String(course.completion?.passMark ?? 80)}
                onChange={(e) => setDraft({ ...draft, passMark: e.target.value })} slotProps={{ htmlInput: { min: 0, max: 100 } }} sx={{ width: 140 }} />
            )}
          </Box>
          <TextField label="Step title (optional)" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} slotProps={{ htmlInput: { maxLength: 120 } }} />
          <Box><Button type="submit" variant="contained" disableElevation disabled={busy || !draft.shareId}>Add the step</Button></Box>
        </Box>
      )}
      {!editing && !course.canEdit && !course.path.length && <Chip label="This course has no steps yet" />}
      {course.canEdit && !linkKey && <CourseBuilder projectId={drive._id} course={course} onKept={() => { load().then((a) => setAnswer(a), () => {}); onChanged?.() }} />}
      {course.canPublish && <CourseLearners projectId={drive._id} />}
    </Box>
  );
}
