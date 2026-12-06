// "Show my classes" in Ask Slatebox (chat-intents/classes.mjs): the person's classes from classes.list, the same read
// the Classes page, exec, MCP (list_classes) and the API make, and one button to the Classes page (pages/Classes.jsx),
// where a teacher adds a class, its students and its sign-in cards. Nothing is changed from the chat.
import React, { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { Link } from '../../router'
import { CLASSES_PATH, classesReply } from '../../../api/common/chat-intents/classes.mjs'
import { callAction, sayError } from './connect-shared'

const SHOWN = 5

export default function ClassesCard() {
  const [view, setView] = useState(null)
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    callAction('classes.list', {})
      // the card stays: onSettled would replace the turn (and the card) with words, so it is not called on a read
      .then((out) => { if (live) setView(out || { classes: [] }) })
      .catch((e) => { if (live) setError(sayError(e)) })
    return () => { live = false }
  }, [])
  const classes = (Array.isArray(view?.classes) ? view.classes : []).filter((c) => c && !c.archived)
  return (
    <Box component="section" aria-label="Your classes" data-chat-card="classes"
      sx={{ mt: 0.5, p: 1.25, border: '1px solid', borderColor: 'divider', borderRadius: '12px', bgcolor: 'background.paper', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1, maxWidth: 440, minWidth: 0, boxSizing: 'border-box', overflowWrap: 'anywhere' }}>
      {error && <Typography variant="body2" role="alert" data-chat-card-error="">{error}</Typography>}
      {!error && !view && <Typography variant="body2" color="text.secondary" data-chat-card-loading="">Reading your classes…</Typography>}
      {!error && view && <Typography variant="body2" sx={{ fontWeight: 600 }}>{classesReply(view)}</Typography>}
      {classes.length > 0 && <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 0.25 }}>
        {classes.slice(0, SHOWN).map((c) => <Box component="li" key={c.classId} data-classes-card-class={c.classId}>
          <Typography variant="body2">
            {`${c.name}${c.period ? ` · ${c.period}` : ''}${c.teacher !== false && Number.isInteger(c.studentCount) ? ` · ${c.studentCount} ${c.studentCount === 1 ? 'student' : 'students'}` : ''}${c.lastTerm ? ' · Last term' : ''}`}
          </Typography>
        </Box>)}
        {classes.length > SHOWN && <Typography component="li" variant="body2" color="text.secondary">{`and ${classes.length - SHOWN} more`}</Typography>}
      </Box>}
      <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
        <Button size="small" variant="outlined" component={Link} to={CLASSES_PATH} data-classes-card-open="">Open Classes</Button>
      </Box>
    </Box>
  )
}
