// What the course says when a learner presses Claim your badge (a guest: make a free account; a stop still open: go
// there). A status box under the course bar, centered over the stage. Its width is set, not left to shrink to fit: an
// absolutely placed box at left 50% with only a max width is half the screen wide on a phone (390 px), so its words
// wrapped a word a line and its button spilled over the badge card. On a narrow screen the button drops under the words.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'

/** The box's width: 560 px at most, else the screen less 12 px a side. */
export const CLAIM_SAID_WIDTH = 'min(560px, calc(100% - 24px))'

export default function CourseClaimSaid({ said, top = 12, palette, signupHref = '', onGo }) {
  if (!said) return null
  return (
    <Box role="status" data-course-claim-said="" sx={{
      position: 'absolute', top, left: 0, right: 0, mx: 'auto', width: CLAIM_SAID_WIDTH, boxSizing: 'border-box', zIndex: 6,
      display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', columnGap: 1.5, rowGap: 1,
      px: 2, py: 1, borderRadius: 1.5, fontSize: 15, lineHeight: 1.4, bgcolor: palette.bg2, color: palette.ink, border: `1px solid ${palette.accent}`,
    }}>
      <Box component="span" data-course-claim-words="" sx={{ flex: '1 1 240px', minWidth: 0 }}>{said.say}</Box>
      {said.to && <Button onClick={() => onGo?.(said.to)} size="small" variant="outlined" data-course-claim-go="" aria-label={said.toLabel} sx={{ textTransform: 'none', color: palette.ink, borderColor: palette.accent, flexShrink: 0 }}>Go there</Button>}
      {said.signup && <Button href={signupHref} size="small" variant="contained" disableElevation data-course-claim-signup="" sx={{ textTransform: 'none', bgcolor: palette.accent, color: palette.bg, flexShrink: 0, '&:hover': { bgcolor: palette.accent } }}>Make a free account</Button>}
    </Box>
  )
}
