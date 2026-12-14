// Post a slate or a Learn course to a Google Classroom class as an assignment (classroom.post). Opened
// from the Share dialog (a slate) and the Classroom page; a course's own page can open it the same way
// (kind "course", projectId). The person already allowed posting (the button that opens this asked
// Google first, inside its click).
import React from 'react'
import { Meteor } from 'meteor/meteor'
import Alert from '@mui/material/Alert'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Dialog from '@mui/material/Dialog'
import DialogActions from '@mui/material/DialogActions'
import DialogContent from '@mui/material/DialogContent'
import DialogTitle from '@mui/material/DialogTitle'
import Link from '@mui/material/Link'
import MenuItem from '@mui/material/MenuItem'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import { CLASSROOM_WORDS as W, POST_LIMITS } from '../../api/common/google-classroom.mjs'

export default function PostToClassroomDialog({ open, onClose, kind = 'slate', shareId = null, projectId = null, defaultTitle = '' }) {
  const [courses, setCourses] = React.useState(null)
  const [courseId, setCourseId] = React.useState('')
  const [title, setTitle] = React.useState(defaultTitle)
  const [instructions, setInstructions] = React.useState('')
  const [dueDate, setDueDate] = React.useState('')
  const [points, setPoints] = React.useState(kind === 'course' ? '100' : '')
  const [busy, setBusy] = React.useState(false)
  const [problem, setProblem] = React.useState('')
  const [done, setDone] = React.useState(null)

  React.useEffect(() => {
    if (!open) return
    setDone(null)
    setProblem('')
    setTitle(defaultTitle)
    Meteor.callAsync('classroom.courses', {}).then((answer) => {
      const list = answer?.courses || []
      setCourses(list)
      if (list.length === 1) setCourseId(list[0].id)
    }, (error) => {
      setCourses([])
      setProblem(error.reason || error.message)
    })
  }, [open, defaultTitle])

  const post = async () => {
    setProblem('')
    const maxPoints = points.trim() ? Number(points) : undefined
    if (maxPoints !== undefined && (!Number.isInteger(maxPoints) || maxPoints < 1 || maxPoints > POST_LIMITS.maxPoints)) {
      setProblem(`Points are a whole number from 1 to ${POST_LIMITS.maxPoints}.`)
      return
    }
    setBusy(true)
    try {
      const answer = await Meteor.callAsync('classroom.post', {
        courseId, kind, ...(kind === 'slate' ? { shareId } : { projectId }),
        ...(title.trim() && { title: title.trim() }), ...(instructions.trim() && { instructions: instructions.trim() }),
        ...(dueDate && { dueDate }), ...(maxPoints !== undefined && { maxPoints }),
      })
      setDone(answer)
    } catch (error) {
      setProblem(error.reason || error.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="xs" data-testid="classroom-post-dialog">
      <DialogTitle>{W.post}</DialogTitle>
      <DialogContent>
        {done ? (
          <Box sx={{ display: 'grid', gap: 1 }} data-classroom-posted="">
            <Typography>Posted &ldquo;{done.title}&rdquo; to your class.</Typography>
            {done.link && <Link href={done.link} target="_blank" rel="noopener noreferrer">Open it in Google Classroom</Link>}
          </Box>
        ) : (
          <Box sx={{ display: 'grid', gap: 2, pt: 1 }}>
            <Typography variant="body2" sx={{
              color: "text.secondary"
            }}>{W.postLede}</Typography>
            {courses && !courses.length && !problem && <Alert severity="info">You don&apos;t teach any active classes in Google Classroom yet.</Alert>}
            {courses && courses.length > 0 && (
              <TextField select size="small" label="Class" value={courseId} onChange={(e) => setCourseId(e.target.value)} slotProps={{
                htmlInput: { 'data-classroom-course': '' }
              }}>
                {courses.map((course) => <MenuItem key={course.id} value={course.id}>{course.name}{course.section ? ` · ${course.section}` : ''}</MenuItem>)}
              </TextField>
            )}
            <TextField size="small" label="Title" value={title} onChange={(e) => setTitle(e.target.value)} slotProps={{
              htmlInput: { maxLength: POST_LIMITS.titleChars }
            }} />
            <TextField size="small" label="Instructions (optional)" value={instructions} onChange={(e) => setInstructions(e.target.value)} multiline minRows={2} slotProps={{
              htmlInput: { maxLength: POST_LIMITS.instructionsChars }
            }} />
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: '1fr 1fr' }}>
              <TextField size="small" type="date" label="Due (optional)" value={dueDate} onChange={(e) => setDueDate(e.target.value)} slotProps={{
                inputLabel: { shrink: true }
              }} />
              <TextField size="small" label={kind === 'course' ? 'Points' : 'Points (optional)'} value={points} onChange={(e) => setPoints(e.target.value.replace(/[^\d]/g, ''))} slotProps={{
                htmlInput: { inputMode: 'numeric' }
              }} />
            </Box>
          </Box>
        )}
        {problem && <Alert severity="warning" sx={{ mt: 2 }}>{problem}</Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>{done ? 'Done' : 'Cancel'}</Button>
        {!done && <Button variant="contained" onClick={post} disabled={busy || !courseId} data-classroom-post-submit="">Post</Button>}
      </DialogActions>
    </Dialog>
  );
}
