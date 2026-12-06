// The Make it a course card (owner 2026-12-05: "turn my post into a course", in conversation with Slatebox): what Ask
// Slatebox understood (the links in the message, this slate) and one button that opens the course builder's
// conversation with them; for a topic alone, the builder at that topic. Nothing is read or built until the person
// presses it, and there they confirm the resources are theirs to use (chat-intents/course.mjs).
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
  // a topic alone ("make a course about photosynthesis", chat-intents/course.mjs courses.fromTopic): the builder opens at it
  const topic = !urls.length && !slate && typeof args.topic === 'string' ? args.topic.trim().slice(0, 200) : ''
  const href = courseBuilderLink({ urls, slate, go, topic }, shareId)
  return (
    <Box data-chat-card="course" sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, bgcolor: 'background.paper', display: 'grid', gap: 0.75 }}>
      {(urls.length > 0 || slate) && (
        <Box component="ul" sx={{ m: 0, pl: 2 }}>
          {slate && <Typography component="li" variant="body2">This slate</Typography>}
          {urls.map((u) => <Typography component="li" variant="body2" key={u} sx={{ wordBreak: 'break-all' }}>{u}</Typography>)}
        </Box>
      )}
      {topic && <Typography variant="body2" data-course-card-topic="">{topic}</Typography>}
      <Button variant="contained" disableElevation href={href} data-course-card-open={go ? 'go' : topic ? 'topic' : 'talk'} sx={{ justifySelf: 'start', textTransform: 'none' }}>
        {go ? 'Build it now' : topic ? 'Build the course' : 'Make it a course'}
      </Button>
    </Box>
  )
}
