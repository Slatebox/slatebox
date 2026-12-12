// The quick run's finish line (2026-12-13, course-finish.mjs quickFinish): the moment ("You finished the quick run.",
// large), what it means, Continue the full course, a guest's "Save your progress" (a free account that keeps it), and
// Share (the system sheet, else the link copied). The player places it under the course bar (CourseSlatePlayer's
// data-course-quick-done box, which the camera frames the finale under); this is what it holds.
import React from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import { FINISH_WORDS } from '../../../api/common/learn/course-finish.mjs'

/** finish: quickFinish's answer; palette: the era's colors; shareSaid: '' | 'shared' | 'copied'; onShare: the press. */
export default function QuickFinish({ finish, palette, shareSaid = '', onShare }) {
  if (!finish) return null
  return (
    <>
      {/* the moment (QUICK_WORDS.finale's first sentence, large), then what it means */}
      <Box component="span" sx={{ flexBasis: '100%', textAlign: 'center' }}>
        <Box component="strong" data-course-quick-headline="" sx={{ display: 'block', fontSize: { xs: 20, sm: 24 }, lineHeight: 1.2, color: palette.accent }}>{finish.headline}</Box>
        {' '}<Box component="span" sx={{ display: 'block', mt: 0.5 }}>{finish.line}</Box>
        {finish.save && <>{' '}<Box component="span" data-course-quick-save-line="" sx={{ display: 'block', mt: 0.5, color: palette.muted }}>{finish.save.line}</Box></>}
      </Box>
      <Button href={finish.primary.href} size="small" variant="contained" disableElevation data-course-quick-full="" sx={{ textTransform: 'none', bgcolor: palette.accent, color: palette.bg, flexShrink: 0, '&:hover': { bgcolor: palette.accent } }}>{finish.primary.label}</Button>
      {finish.save && <Button href={finish.save.href} size="small" variant="outlined" data-course-quick-save="" sx={{ textTransform: 'none', color: palette.ink, borderColor: palette.accent, flexShrink: 0 }}>{finish.save.label}</Button>}
      {finish.share && (
        <Button onClick={onShare} size="small" variant="outlined" data-course-quick-share="" aria-live="polite" sx={{ textTransform: 'none', color: palette.ink, borderColor: palette.accent, flexShrink: 0 }}>
          {shareSaid === 'copied' ? FINISH_WORDS.copied : shareSaid === 'shared' ? FINISH_WORDS.shared : finish.share.label}
        </Button>
      )}
    </>
  )
}
