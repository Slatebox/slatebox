// The course's poster while its slate loads (2026-12-11: 79% of course starts left by step 1). Until the first stop is
// drawn the player shows the Slatebox mark on the course's own ground (PlayLoading, the owner's 2026-12-07 ask); the
// poster stands over that ground with the course's title above the mark and its length under it ("47 stops · about 50
// min", or "Picking up at stop 12 of 47"), so the wait reads as the course arriving, never as an empty screen. It is
// drawn from what the page already has: the library item's title and summary before the learner is enrolled
// (CoursePlayer), the course itself after (CourseSlatePlayer, course-opening.mjs posterFacts). It never takes a press:
// the first thing to do is the warm-up board on the slate itself (course-opening.mjs openingFirst).
import React from 'react'
import Box from '@mui/material/Box'
import { OPENING_WORDS } from '../../../api/common/learn/course-opening.mjs'

const CLAMP = (lines) => ({ display: '-webkit-box', WebkitLineClamp: lines, WebkitBoxOrient: 'vertical', overflow: 'hidden' })

export default function CoursePoster({ title = '', kicker = OPENING_WORDS.kicker, facts = '', summary = '', bg = '#15110e', ink = '#f6efe3', accent = '#f59e42', muted = null, fixed = true, mono = 'ui-monospace, SFMono-Regular, Menlo, monospace' }) {
  if (!title) return null
  return (
    <Box data-course-poster="" sx={{
      position: fixed ? 'fixed' : 'absolute', inset: 0, zIndex: fixed ? 1301 : 2, pointerEvents: 'none', color: ink, bgcolor: 'transparent',
      display: 'grid', gridTemplateRows: 'minmax(0, 1fr) 140px minmax(0, 1fr)', justifyItems: 'center', px: { xs: 3, md: 6 },
    }}>
      <Box sx={{ alignSelf: 'end', maxWidth: 900, textAlign: 'center', display: 'grid', gap: 1.5, pb: 1 }}>
        <Box component="p" data-course-poster-kicker="" sx={{ m: 0, fontFamily: mono, fontSize: { xs: 12, md: 14 }, letterSpacing: '0.16em', textTransform: 'uppercase', color: accent }}>
          {kicker}
        </Box>
        <Box component="p" data-course-poster-title="" sx={{ m: 0, fontSize: { xs: 30, md: 52 }, lineHeight: 1.08, fontWeight: 650, letterSpacing: '-0.01em', ...CLAMP(3) }}>
          {title}
        </Box>
      </Box>
      <Box aria-hidden="true" />
      <Box sx={{ alignSelf: 'start', maxWidth: 640, textAlign: 'center', display: 'grid', gap: 1, pt: 1 }}>
        {facts && (
          <Box component="p" data-course-poster-facts="" sx={{ m: 0, fontFamily: mono, fontSize: { xs: 13, md: 15 }, letterSpacing: '0.06em', color: ink }}>
            {facts}
          </Box>
        )}
        {!facts && summary && (
          <Box component="p" data-course-poster-summary="" sx={{ m: 0, fontSize: { xs: 15, md: 17 }, lineHeight: 1.45, color: muted || ink, opacity: muted ? 1 : 0.8, ...CLAMP(2) }}>
            {summary}
          </Box>
        )}
      </Box>
    </Box>
  )
}
