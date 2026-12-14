// "Show my courses" and "continue my course" in Ask Slatebox (chat-intents/courses.mjs): the person's courses from
// courses.myCourses, the same read the My courses page, exec, MCP (get_my_courses) and the API make. Continue shows the
// course they were taking as its Continue card (one click back to the exact stop); the list shows what is in progress,
// how many they finished and made, and opens the page. With nothing started, a few free courses to start.
import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { Link } from '../../router'
import { ContinueCards } from '../learn/ContinueCourses'
import { continueEntries } from '../../../api/common/learn/course-continue.mjs'
import { CREATE_LABEL, CREATE_PATH, MY_COURSES_PATH, coursePath, myCoursesReply } from '../../../api/common/learn/my-courses.mjs'
import { callAction, sayError } from './connect-shared'

export default function MyCoursesCard({ intent = null }) {
  const mode = intent?.args?.mode === 'continue' ? 'continue' : 'list'
  const [view, setView] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    callAction('courses.myCourses', { findLimit: 3 })
      // the card stays: onSettled would replace the turn (and the card) with words, so it is not called on a read
      .then((out) => { if (live) setView(out) })
      .catch((e) => { if (live) setError(sayError(e)) })
    return () => { live = false }
  }, [mode])
  if (error) return <Typography variant="body2" role="alert" data-chat-card-error="">{error}</Typography>
  if (!view) return (
    <Typography variant="body2" data-chat-card-loading="" sx={{
      color: "text.secondary"
    }}>Reading your courses…</Typography>
  );
  const entries = continueEntries(view.continue, { limit: mode === 'continue' ? 1 : 2 })
  const fresh = !entries.length ? (view.find?.courses || []).slice(0, 3) : []
  return (
    <Box component="section" aria-label="Your courses" data-chat-card="my-courses" data-my-courses-mode={mode}
      sx={{ mt: 0.5, p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: '12px', bgcolor: 'background.paper', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1, maxWidth: 440, minWidth: 0, boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
      <Typography variant="body2" sx={{ fontWeight: 600 }}>{myCoursesReply(view, { mode })}</Typography>
      {entries.length > 0 && <ContinueCards entries={entries} surface="chat" compact />}
      {fresh.length > 0 && <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.5 }}>
        {fresh.map((c) => <Box component="li" key={c.id}>
          <Button size="small" component={Link} to={coursePath(c.slug)} data-my-courses-start={c.slug} sx={{ textTransform: 'none', justifyContent: 'flex-start' }}>
            {`${c.title}${c.minutes ? ` · ${c.minutes} min` : ''} · Free`}
          </Button>
        </Box>)}
      </Box>}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button size="small" variant="outlined" component={Link} to={MY_COURSES_PATH} data-my-courses-open="">Open My courses</Button>
        <Button size="small" component={Link} to={CREATE_PATH} data-my-courses-create="">{CREATE_LABEL}</Button>
      </Box>
    </Box>
  )
}
