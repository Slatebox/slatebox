// Said once when the server moved a learner's enrollment to a newer version of the course (learn.enroll updatedFrom):
// a note for 8 s at the foot of the screen, above the player's Back and Next, never over them (useClearOfLearnChrome;
// TEST v2.10.11 after-checks: at 390 it covered both).
import React from 'react'
import Snackbar from '@mui/material/Snackbar'
import { clearStyle, useClearOfLearnChrome } from './learnChromeClear.mjs'

export const COURSE_UPDATED_WORDS = 'This course was updated since you started. Your place came along.'

export default function CourseUpdatedNote({ open, onClose }) {
  const bottom = useClearOfLearnChrome(Boolean(open))
  return (
    <Snackbar open={Boolean(open)} autoHideDuration={8000} onClose={() => onClose?.()} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}
      style={clearStyle(bottom)} data-course-updated-note="" message={COURSE_UPDATED_WORDS} />
  )
}
