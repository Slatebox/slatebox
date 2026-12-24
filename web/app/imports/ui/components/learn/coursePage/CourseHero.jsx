import React from 'react'
import { Link as RouterLink } from '../../../router'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import Alert from '@mui/material/Alert'
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded'
import BoltRoundedIcon from '@mui/icons-material/BoltRounded'
import EditNoteOutlinedIcon from '@mui/icons-material/EditNoteOutlined'
import WorkspacePremiumOutlinedIcon from '@mui/icons-material/WorkspacePremiumOutlined'
import CourseHeroArt from './CourseHeroArt'
import { readableInk } from './courseTheme.mjs'
import { heroTitleLook } from './coursePageModel.mjs'
import { COURSE_COPY } from '../../library/gallery/galleryCopy.mjs'
import { minutesText } from '../../../../api/common/learn/course-model.mjs'
import { QUICK_WORDS } from '../../../../api/common/learn/course-quick.mjs'

const LEVEL_WORDS = { intro: 'Introductory', core: 'Core', advanced: 'Advanced' }

/**
 * The course page's hero: the course's title in its display face over the eras' gradient, its own illustration, what
 * it is made of (counted, never typed), the badge, and the two actions. Start course (or Resume at the learner's step)
 * opens the guided player on the published course; "Copy this course to edit it" makes a project of the person's own.
 * With settings.public.learn.quickFirst (actions.quickFirst) a learner who has not started sees the quick run as the
 * filled button and Full course as the outlined one beside it. A learner part way through the quick run
 * (actions.primary.run 'quick') continues it from the filled button, and the outlined one opens the full course.
 */
export default function CourseHero({ item, course, award, look, counts, actions, playerTo: coursePlay, quickTo: quickPlay = null, onCopy, busy, failure, sceneId, place }) {
  // part way through the quick run: the filled button continues it, the outlined one opens the full course
  const swap = Boolean(actions.primary.run === 'quick' && actions.quick?.full && quickPlay)
  const playerTo = swap ? quickPlay : coursePlay
  const quickTo = swap ? coursePlay : quickPlay
  const { hero, fonts } = look
  const art = look.eras[look.eras.length - 1]?.palette || look.neutral.palette
  const onAccent = readableInk([hero.accent], ['#111111', '#FFFFFF'])
  const kicker = ['Slatebox Learn', 'Course', LEVEL_WORDS[course.level], minutesText(course.minutes)].filter(Boolean).join(' · ')
  const lead = Boolean(actions.quickFirst && actions.quick && quickTo)
  // the filled button and the outlined one: Full course is filled unless the quick run leads (quickFirst)
  const filledSx = { bgcolor: hero.accent, color: onAccent, fontWeight: 700, fontSize: 17, px: 3.5, py: 1.4, borderRadius: 999, textTransform: 'none', '&:hover': { bgcolor: hero.accent, filter: 'brightness(1.08)' } }
  const outlinedSx = { color: hero.ink, borderColor: hero.accent, borderWidth: 2, fontWeight: 700, fontSize: 17, px: 3, py: 1.25, borderRadius: 999, textTransform: 'none', '&:hover': { borderColor: hero.accent, borderWidth: 2, bgcolor: 'rgba(255,255,255,0.06)' } }
  const fullButton = (
    <Button
      key="full"
      component={RouterLink}
      to={playerTo}
      size="large"
      variant={lead ? 'outlined' : 'contained'}
      disableElevation
      startIcon={actions.primary.run === 'quick' ? <BoltRoundedIcon /> : <PlayArrowRoundedIcon />}
      data-library-use=""
      data-course-start=""
      data-course-resume-run={actions.primary.run || undefined}
      sx={lead ? outlinedSx : filledSx}
    >
      {actions.primary.label}
    </Button>
  )
  const quickButton = actions.quick && quickTo ? (
    <Button
      key="quick"
      component={RouterLink}
      to={quickTo}
      size="large"
      variant={lead ? 'contained' : 'outlined'}
      disableElevation
      startIcon={actions.quick.full ? <PlayArrowRoundedIcon /> : <BoltRoundedIcon />}
      data-course-quick=""
      data-course-full={actions.quick.full ? '' : undefined}
      data-course-quick-first={lead ? '' : undefined}
      sx={lead ? filledSx : outlinedSx}
    >
      {actions.quick.label}
    </Button>
  ) : null
  return (
    <Box
      component="header"
      data-course-hero=""
      sx={{
        position: 'relative', overflow: 'hidden', isolation: 'isolate', borderRadius: { xs: 3, md: 4 },
        background: hero.gradient, color: hero.ink,
        px: { xs: 3, sm: 5, md: 7 }, pt: { xs: 4, md: 6 }, pb: { xs: 3, md: 4 }, minHeight: { md: 440 },
        display: 'flex', flexDirection: 'column',
      }}
    >
      <CourseHeroArt
        words={course.title || item.title}
        sceneId={sceneId}
        palette={art}
        sx={{
          position: 'absolute', zIndex: -1, right: 0, top: 0, height: '100%', width: { xs: '100%', md: '54%' }, objectFit: 'cover',
          opacity: { xs: 0.28, md: 0.55 },
          maskImage: { xs: 'linear-gradient(to bottom, rgba(0,0,0,.9), transparent 85%)', md: 'linear-gradient(to left, #000 45%, transparent 95%)' },
          WebkitMaskImage: { xs: 'linear-gradient(to bottom, rgba(0,0,0,.9), transparent 85%)', md: 'linear-gradient(to left, #000 45%, transparent 95%)' },
        }}
      />
      <Box sx={{ maxWidth: { md: '60%' } }}>
      <Typography variant="overline" component="p" sx={{ color: hero.accent, fontFamily: fonts.mono, fontSize: { xs: 12, md: 13 }, m: 0 }}>{kicker}</Typography>
      <Typography
        component="h1"
        id="item-title"
        sx={{ fontFamily: fonts.display, fontWeight: 800, ...heroTitleLook(item.title), lineHeight: 0.98, letterSpacing: '-0.025em', mt: 1.5, textWrap: 'balance' }}
      >
        {item.title}
      </Typography>
      <Typography sx={{ fontFamily: fonts.text, fontSize: { xs: 18, md: 21 }, lineHeight: 1.55, color: hero.muted, mt: { xs: 2, md: 3 } }}>
        {course.summary || item.summary}
      </Typography>

      {counts.line && (
        <Typography component="p" data-course-counts="" sx={{ fontFamily: fonts.mono, fontSize: { xs: 14, md: 16 }, color: hero.ink, mt: { xs: 2.5, md: 3.5 }, letterSpacing: '0.02em' }}>
          {counts.line}
        </Typography>
      )}
      {award?.name && (
        <Stack direction="row" spacing={1} sx={{ mt: 1.5, alignItems: 'flex-start', color: hero.muted }} data-course-badge="">
          <WorkspacePremiumOutlinedIcon fontSize="small" sx={{ color: hero.accent, mt: '2px' }} />
          <Box>
            <Typography sx={{ fontFamily: fonts.text, fontSize: 15 }}>
              {award.kind} · <Box component="strong" sx={{ color: hero.ink }}>{award.name}</Box>
            </Typography>
            <Typography data-course-requirements="" sx={{ fontFamily: fonts.text, fontSize: 15 }}>{award.requirements}</Typography>
          </Box>
        </Stack>
      )}

      {failure && <Alert severity="warning" sx={{ mt: 2, maxWidth: 560 }}>{failure}</Alert>}
      {/* coming back mid-way: how close the finish is, from the server's count (course-finish.mjs resumeWords) */}
      {actions.primary.resume && (
        <Typography component="p" data-course-finish="" sx={{ fontFamily: fonts.text, fontWeight: 700, fontSize: { xs: 17, md: 19 }, color: hero.accent, mt: { xs: 2.5, md: 3 }, mb: { xs: -1.5, md: -2 } }}>
          {actions.primary.resume}
        </Typography>
      )}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ mt: { xs: 3, md: 4 }, alignItems: { sm: 'center' } }}>
        {/* settings.public.learn.quickFirst (actions.quickFirst): the quick run leads, filled; the full course follows */}
        {lead ? [quickButton, fullButton] : [fullButton, quickButton]}
        {actions.copy && (
          <Button
            size="large"
            variant="outlined"
            startIcon={<EditNoteOutlinedIcon />}
            onClick={onCopy}
            disabled={busy}
            data-course-copy=""
            sx={{ color: hero.ink, borderColor: hero.muted, fontWeight: 600, px: 3, py: 1.3, borderRadius: 999, textTransform: 'none', '&:hover': { borderColor: hero.ink, bgcolor: 'rgba(255,255,255,0.06)' } }}
          >
            {busy ? 'Copying…' : COURSE_COPY.label}
          </Button>
        )}
      </Stack>
      <Typography component="p" sx={{ fontFamily: fonts.text, fontSize: 14, color: hero.muted, mt: 1.5, maxWidth: '46em' }} data-course-caption="">
        {lead ? `${QUICK_WORDS.caption} ${COURSE_COPY.startCaption.replace(/^Start course/, QUICK_WORDS.full)}` : <>{place?.afterQuick ? `${place.text}.` : place ? `You are at ${place.text}. ${COURSE_COPY.continueCaption}` : actions.quick ? COURSE_COPY.startCaption.replace(/^Start course/, QUICK_WORDS.full) : COURSE_COPY.startCaption}{actions.quick ? ` ${QUICK_WORDS.caption}` : ''}</>}{actions.copy ? ` ${COURSE_COPY.caption}` : ''}
      </Typography>
      </Box>

      {look.eras.length > 1 && (
        <Box
          component="ol"
          aria-label="Eras"
          data-course-eras=""
          sx={{ listStyle: 'none', p: 0, m: 0, mt: { xs: 3.5, md: 'auto' }, pt: { md: 5 }, display: 'grid', gap: 1, gridTemplateColumns: { xs: '1fr', sm: `repeat(${look.eras.length}, minmax(0, 1fr))` } }}
        >
          {look.eras.map((era) => (
            <Box component="li" key={era.id} sx={{ background: era.gradient, color: era.palette.ink, borderRadius: 2, px: 2, py: 1.5, borderTop: `3px solid ${era.palette.accent}` }}>
              <Typography sx={{ fontFamily: fonts.mono, fontSize: 12.5, color: era.palette.accent, letterSpacing: '0.06em' }}>{era.span}</Typography>
              <Typography sx={{ fontFamily: fonts.display, fontWeight: 700, fontSize: { xs: 17, md: 19 }, lineHeight: 1.2 }}>{era.title}</Typography>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  )
}
