// "Post as an assignment" beside Share to Classroom: only where Google Classroom is set up on this
// server and for a teacher (a student, a guest or a server without it sees nothing). The click asks
// Google for what posting needs the first time (inside the click, so the popup is allowed), then opens
// the post dialog. kind "slate" with shareId, or "course" with projectId (a course page mounts it the same way).
import React from 'react'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import { CLASSROOM_WORDS as W } from '../../api/common/google-classroom.mjs'
import { useClassroom } from './classroom-client'
import PostToClassroomDialog from './PostToClassroomDialog'

export default function ClassroomPostButton({ active = true, kind = 'slate', shareId = null, projectId = null, title = '' }) {
  const { status, ensure } = useClassroom({ enabled: active })
  const [open, setOpen] = React.useState(false)
  const [problem, setProblem] = React.useState('')
  if (!status) return null
  const start = async () => {
    setProblem('')
    try {
      await ensure('coursework')
      setOpen(true)
    } catch (error) {
      setProblem(error?.message || 'Google didn\'t finish. Try again.')
    }
  }
  return (
    <>
      <Button variant="outlined" onClick={start} data-classroom-post-open="">{W.post}</Button>
      {problem && <Alert severity="warning">{problem}</Alert>}
      <PostToClassroomDialog open={open} onClose={() => setOpen(false)} kind={kind} shareId={shareId} projectId={projectId} defaultTitle={title} />
    </>
  )
}
