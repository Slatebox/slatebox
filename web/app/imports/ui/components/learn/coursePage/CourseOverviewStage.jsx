import React, { useState } from 'react'
import { Link as RouterLink } from '../../../router'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import ButtonBase from '@mui/material/ButtonBase'
import ArrowBackRoundedIcon from '@mui/icons-material/ArrowBackRounded'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import PlayArrowRoundedIcon from '@mui/icons-material/PlayArrowRounded'
import WorkspacePremiumRoundedIcon from '@mui/icons-material/WorkspacePremiumRounded'
import { bandPalette, paletteGradient, readableInk } from './courseTheme.mjs'
import { coursePlayerPath } from './coursePageModel.mjs'
import { plural } from './courseCounts.mjs'

const CHAPTER_IN = {
  '@keyframes courseChapterIn': { from: { opacity: 0, transform: 'translateY(14px)' }, to: { opacity: 1, transform: 'none' } },
  animation: 'courseChapterIn 520ms cubic-bezier(.2,.7,.2,1) both',
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
}

/**
 * The Overview tab: the course told in chapters on a large stage, each in its era's palette and the course's display
 * type: the opening, each era (its span, its title, and its moments on a timeline), and the closing. Back and Next
 * (or the Left and Right arrows on the stage) move between chapters; a moment opens the course player at that moment,
 * and "Play the overview" opens the player at the chapter. Nothing here is editable: it is the published course.
 */
export default function CourseOverviewStage({ item, chapters, look, badge = null }) {
  const [at, setAt] = useState(0)
  if (!chapters.length) return null
  const index = Math.min(at, chapters.length - 1)
  const chapter = chapters[index]
  const p = bandPalette(look, chapter.band)
  const onAccent = readableInk([p.accent], ['#111111', '#FFFFFF'])
  const go = (n) => setAt(Math.max(0, Math.min(chapters.length - 1, n)))
  const keys = (event) => {
    if (event.target !== event.currentTarget) return
    if (event.key === 'ArrowRight') { event.preventDefault(); go(index + 1) }
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(index - 1) }
  }
  const { fonts } = look
  return (
    <Box
      component="section"
      aria-roledescription="carousel"
      aria-label="Course overview"
      tabIndex={0}
      onKeyDown={keys}
      data-course-overview=""
      sx={{
        position: 'relative', overflow: 'hidden', borderRadius: { xs: 3, md: 4 }, color: p.ink,
        background: `radial-gradient(120% 90% at 85% 10%, ${p.accent2}33 0%, transparent 55%), ${paletteGradient(p, 160)}`,
        minHeight: { xs: 420, md: 560 }, display: 'flex', flexDirection: 'column',
        px: { xs: 3, sm: 5, md: 8 }, py: { xs: 3.5, md: 6 }, transition: 'background 600ms ease',
        '&:focus-visible': { outline: `3px solid ${p.accent}`, outlineOffset: 3 },
      }}
    >
      <Box key={chapter.id} sx={{ ...CHAPTER_IN, flex: 1, display: 'flex', flexDirection: 'column' }} aria-roledescription="slide" role="group" aria-label={`Chapter ${index + 1} of ${chapters.length}`}>
        <Typography sx={{ fontFamily: fonts.mono, color: p.accent, fontSize: { xs: 13, md: 15 }, letterSpacing: '0.12em', textTransform: 'uppercase' }}>
          {String(index + 1).padStart(2, '0')} / {String(chapters.length).padStart(2, '0')}{chapter.kicker ? ` · ${chapter.kicker}` : ''}
        </Typography>
        <Typography component="h2" sx={{ fontFamily: fonts.display, fontWeight: 800, fontSize: 'clamp(32px, 4.6vw, 68px)', lineHeight: 1.02, letterSpacing: '-0.02em', mt: 1.5, maxWidth: '16ch', textWrap: 'balance' }}>
          {chapter.headline}
        </Typography>
        {chapter.deck && (
          <Typography sx={{ fontFamily: fonts.text, fontSize: { xs: 17, md: 20 }, lineHeight: 1.6, color: p.muted, mt: 2.5, maxWidth: '38em' }}>{chapter.deck}</Typography>
        )}
        {chapter.moments.length > 0 && (
          <Box
            component="ol"
            aria-label="Moments in this era"
            sx={{
              listStyle: 'none', p: 0, m: 0, mt: { xs: 3, md: 'auto' }, pt: { md: 5 }, position: 'relative',
              display: 'grid', gap: { xs: 0.5, md: 1.5 },
              gridTemplateColumns: { xs: '1fr', md: `repeat(${Math.min(chapter.moments.length, 6)}, minmax(0, 1fr))` },
              '&::before': { content: '""', display: { xs: 'none', md: 'block' }, position: 'absolute', left: 0, right: 0, top: 'calc(40px + 10px + 27px + 8px + 8px)', height: 2, background: `linear-gradient(90deg, ${p.accent}, ${p.accent2})`, opacity: 0.7 },
            }}
          >
            {chapter.moments.map((moment) => (
              <Box component="li" key={moment.stepId} sx={{ position: 'relative', minWidth: 0 }}>
                <ButtonBase
                  component={RouterLink}
                  to={coursePlayerPath(item, moment.stepId)}
                  aria-label={`${moment.title}${moment.when ? `, ${moment.when}` : ''}: open in the course player`}
                  sx={{
                    width: '100%', display: 'flex', flexDirection: { xs: 'row', md: 'column' }, alignItems: { xs: 'baseline', md: 'flex-start' }, gap: { xs: 1.5, md: 1 },
                    textAlign: 'left', borderRadius: 2, p: { xs: 1, md: 1.25 }, color: 'inherit',
                    '&:hover, &.Mui-focusVisible': { bgcolor: 'rgba(255,255,255,0.08)' },
                    '&.Mui-focusVisible': { outline: `2px solid ${p.accent}` },
                  }}
                >
                  <Typography component="span" sx={{ fontFamily: fonts.mono, color: p.accent, fontSize: { xs: 14, md: 18 }, fontWeight: 500, minWidth: { xs: 44, md: 0 } }}>{moment.when || ''}</Typography>
                  <Box component="span" aria-hidden="true" sx={{ display: { xs: 'none', md: 'block' }, width: 18, height: 18, borderRadius: '50%', bgcolor: p.bg, border: `3px solid ${p.accent}`, boxShadow: `0 0 0 4px ${p.accent}33` }} />
                  <Typography component="span" sx={{ fontFamily: fonts.display, fontWeight: 600, fontSize: { xs: 17, md: 18 }, lineHeight: 1.25 }}>{moment.title}</Typography>
                </ButtonBase>
              </Box>
            ))}
          </Box>
        )}
        {chapter.id === chapters[0].id && look.eras.length > 1 && (
          <Box component="ol" aria-label="Eras" sx={{ listStyle: 'none', p: 0, m: 0, mt: { xs: 3, md: 'auto' }, pt: { md: 5 }, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', md: `repeat(${look.eras.length}, minmax(0, 1fr))` } }}>
            {look.eras.map((era, i) => (
              <Box component="li" key={era.id} sx={{ background: era.gradient, color: era.palette.ink, borderRadius: 3, p: { xs: 2, md: 3 }, borderLeft: `4px solid ${era.palette.accent}` }}>
                <Typography sx={{ fontFamily: fonts.mono, color: era.palette.accent, fontSize: 13, letterSpacing: '0.1em' }}>{`Chapter ${String(i + 2).padStart(2, '0')} · ${era.span}`}</Typography>
                <Typography sx={{ fontFamily: fonts.display, fontWeight: 700, fontSize: { xs: 20, md: 26 }, lineHeight: 1.15, mt: 0.5 }}>{era.title}</Typography>
                {chapters.find((c) => c.band === era.id)?.moments.length > 0 && <Typography sx={{ fontFamily: fonts.text, color: era.palette.muted, fontSize: 15, mt: 0.75 }}>{plural(chapters.find((c) => c.band === era.id).moments.length, 'moment')}</Typography>}
              </Box>
            ))}
          </Box>
        )}
        {index === chapters.length - 1 && index > 0 && badge?.name && (
          <Box sx={{ mt: { xs: 3, md: 'auto' }, pt: { md: 5 }, display: 'flex', gap: 2.5, alignItems: 'center' }}>
            <Box aria-hidden="true" sx={{ width: { xs: 64, md: 96 }, height: { xs: 64, md: 96 }, borderRadius: '50%', display: 'grid', placeItems: 'center', background: `conic-gradient(from 200deg, ${look.eras.map((e) => e.palette.accent).join(', ') || p.accent}, ${look.eras[0]?.palette.accent || p.accent})`, boxShadow: `0 0 0 6px ${p.bg2}, 0 0 40px ${p.accent}55` }}>
              <WorkspacePremiumRoundedIcon sx={{ fontSize: { xs: 34, md: 50 }, color: p.bg }} />
            </Box>
            <Typography sx={{ fontFamily: fonts.display, fontWeight: 700, fontSize: { xs: 20, md: 28 }, lineHeight: 1.2 }}>{badge.name}</Typography>
          </Box>
        )}
      </Box>

      <Stack direction="row" useFlexGap spacing={1} sx={{ mt: { xs: 3, md: 4 }, alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
        <IconButton onClick={() => go(index - 1)} disabled={index === 0} aria-label="Previous chapter" data-course-stage-back="" sx={{ color: p.ink, border: `1px solid ${p.muted}66`, '&.Mui-disabled': { color: `${p.muted}66` } }}>
          <ArrowBackRoundedIcon />
        </IconButton>
        <IconButton onClick={() => go(index + 1)} disabled={index >= chapters.length - 1} aria-label="Next chapter" data-course-stage-next="" sx={{ color: p.ink, border: `1px solid ${p.muted}66`, '&.Mui-disabled': { color: `${p.muted}66` } }}>
          <ArrowForwardRoundedIcon />
        </IconButton>
        <Stack direction="row" spacing={0.75} sx={{ px: 1, alignItems: 'center' }}>
          {chapters.map((c, i) => (
            <ButtonBase
              key={c.id}
              onClick={() => go(i)}
              aria-label={`Chapter ${i + 1} of ${chapters.length}: ${c.headline}`}
              aria-current={i === index ? 'true' : undefined}
              sx={{ width: i === index ? 28 : 10, height: 10, borderRadius: 5, bgcolor: i === index ? p.accent : `${p.muted}80`, transition: 'width 300ms ease', '&.Mui-focusVisible': { outline: `2px solid ${p.ink}`, outlineOffset: 2 } }}
            />
          ))}
        </Stack>
        <Box sx={{ flex: 1 }} />
        <Button
          component={RouterLink}
          to={coursePlayerPath(item, chapter.stepId)}
          variant="contained"
          disableElevation
          startIcon={<PlayArrowRoundedIcon />}
          data-course-stage-play=""
          sx={{ bgcolor: p.accent, color: onAccent, borderRadius: 999, textTransform: 'none', fontWeight: 700, px: 2.5, '&:hover': { bgcolor: p.accent, filter: 'brightness(1.08)' } }}
        >
          Play the overview
        </Button>
      </Stack>
      <Box aria-live="polite" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{`Chapter ${index + 1} of ${chapters.length}: ${chapter.headline}`}</Box>
    </Box>
  )
}
