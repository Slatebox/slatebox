// The Free for teachers card (chat-intents/education.mjs): "I'm a teacher" in Ask Slatebox. One button to Profile ›
// Education, where the school email gets its link. Nothing is sent from the chat: the person types their school
// address there and confirms they teach or work at the school.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import { TEACH_ENTRY } from '../../../api/education/methods.mjs'

const STEPS = 'Enter your school email, open the link we send, and confirm you teach or work at the school. A school we don\'t recognize yet is checked by a person, usually within two working days.'

export default function TeachCard() {
  return (
    <Box data-chat-card="teach" sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5, bgcolor: 'background.paper', display: 'grid', gap: 0.75 }}>
      <Typography variant="body2">{STEPS}</Typography>
      <Button variant="contained" disableElevation href={TEACH_ENTRY.path} data-teach-card-open="" sx={{ justifySelf: 'start', textTransform: 'none' }}>
        Verify my school email
      </Button>
    </Box>
  )
}
