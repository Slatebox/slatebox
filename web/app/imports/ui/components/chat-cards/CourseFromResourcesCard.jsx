// The Make it a course card (owner 2026-12-05: "turn my post into a course", in conversation with Slatebox): what Ask
// Slatebox understood (the links in the message, this slate) and one button that opens the course builder's
// conversation with them. Nothing is read or built until the person presses it, and there they confirm the resources
// are theirs to use (chat-intents/course.mjs).
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { courseBuilderLink } from '../../../api/common/chat-intents/course.mjs'

export default function CourseFromResourcesCard({ intent, shareId = null }) {
  const args = intent?.args || {}
  const urls = String(args.urls || '').split(' ').filter((u) => /^https:\/\//i.test(u)).slice(0, 5)
  const slate = args.slate === true && Boolean(shareId)
  const go = args.go === true
  const href = courseBuilderLink({ urls, slate, go }, shareId)
  return (
    <Box data-chat-card="course" sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, bgcolor: 'background.paper', display: 'grid', gap: 0.75 }}>
      {(urls.length > 0 || slate) && (
        <Box component="ul" sx={{ m: 0, pl: 2 }}>
          {slate && <Typography component="li" variant="body2">This slate</Typography>}
          {urls.map((u) => <Typography component="li" variant="body2" key={u} sx={{ wordBreak: 'break-all' }}>{u}</Typography>)}
        </Box>
      )}
      <Button variant="contained" disableElevation href={href} data-course-card-open={go ? 'go' : 'talk'} sx={{ justifySelf: 'start', textTransform: 'none' }}>
        {go ? 'Build it now' : 'Make it a course'}
      </Button>
    </Box>
  )
}
