import React from 'react'
import Alert from '@mui/material/Alert'
import AlertTitle from '@mui/material/AlertTitle'
import { CHECKING_WORDS } from './courseModeration.mjs'

/** What a hidden public course's page says (courses.report hid it, or an administrator did, while it is checked). */
export default function CourseChecking({ sx }) {
  return (
    <Alert severity="info" data-course-checking="" sx={sx}>
      <AlertTitle>{CHECKING_WORDS}</AlertTitle>
      It is hidden while an administrator looks at it. Try again later, or pick another course.
    </Alert>
  )
}
