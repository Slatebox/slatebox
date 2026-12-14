import React from 'react'
import { Link as RouterLink } from '../../../router'
import Card from '@mui/material/Card'
import CardActionArea from '@mui/material/CardActionArea'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Tooltip from '@mui/material/Tooltip'
import CourseHeroArt from '../coursePage/CourseHeroArt'
import { paletteGradient, safePalette } from '../coursePage/courseTheme.mjs'
import { authorLine, cardAriaLabel, cardLine } from './catalogCopy.mjs'

/** The badge a course gives, as a small seal in its color (its name in the tooltip and for screen readers). */
export function BadgeSeal({ badge, size = 30 }) {
  if (!badge) return null
  return (
    <Tooltip title={`Badge: ${badge.name}`}>
      <Box role="img" aria-label={`Badge: ${badge.name}`} data-course-badge="" sx={{ width: size, height: size, borderRadius: '50%', bgcolor: badge.color, border: '2px solid rgba(255,255,255,0.85)', boxShadow: '0 1px 4px rgba(0,0,0,0.35)', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
        <Box component="svg" viewBox="0 0 24 24" aria-hidden="true" sx={{ width: size * 0.55, height: size * 0.55 }}>
          <path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
        </Box>
      </Box>
    </Tooltip>
  )
}

/**
 * One public course in the catalog: its palette and kit scene on top (the topic and a staff pick marked on it), then the
 * title, the summary, what it holds (minutes, steps, questions), who made it and its badge. The whole card opens the
 * course's page. width: a fixed width on a shelf's row; none in a grid.
 */
export default function CourseCard({ course, width = null, headingLevel = 'h3', free = false }) {
  const p = safePalette(course.palette)
  return (
    <Card variant="outlined" component="article" data-course-card={course.slug} sx={{ width: width || '100%', flexShrink: 0, height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden', borderRadius: 2 }}>
      <CardActionArea component={RouterLink} to={`/library/${course.slug}`} aria-label={cardAriaLabel(course)} sx={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch' }}>
        <Box sx={{ position: 'relative', aspectRatio: '16 / 9', background: paletteGradient(p), overflow: 'hidden' }} data-course-card-art="">
          <CourseHeroArt words={course.title} sceneId={course.scene} palette={course.palette} sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          <Box sx={{ position: 'absolute', inset: 0, background: `linear-gradient(180deg, ${p.bg}00 45%, ${p.bg}cc 100%)` }} />
          {course.topicTitle && (
            <Typography variant="overline" sx={{ position: 'absolute', left: 12, top: 8, color: p.ink, bgcolor: `${p.bg}b3`, px: 1, borderRadius: 1, lineHeight: 2, fontSize: '0.68rem' }} data-course-card-topic="">{course.topicTitle}</Typography>
          )}
          {course.staffPick && (
            <Typography variant="caption" sx={{ position: 'absolute', right: 10, top: 10, color: p.bg, bgcolor: p.accent, px: 1, borderRadius: 10, fontWeight: 700 }} data-course-card-pick="">Staff pick</Typography>
          )}
          <Typography sx={{ position: 'absolute', left: 12, bottom: 8, color: p.ink, fontWeight: 700, fontSize: '0.85rem' }} data-course-card-minutes="">{course.minutes ? `${course.minutes} min` : ''}</Typography>
          <Box sx={{ position: 'absolute', right: 10, bottom: 8 }}><BadgeSeal badge={course.badge} size={28} /></Box>
        </Box>
        <Box sx={{ p: 2, display: 'flex', flexDirection: 'column', gap: 0.75, flex: 1 }}>
          <Typography variant="h6" component={headingLevel} sx={{ fontSize: '1.05rem', lineHeight: 1.3 }}>{course.title}</Typography>
          {course.summary && (
            <Typography
              variant="body2"
              sx={{
                color: "text.secondary",
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden'
              }}>{course.summary}</Typography>
          )}
          <Typography
            variant="caption"
            data-course-card-line=""
            sx={{
              color: "text.secondary",
              mt: 'auto',
              pt: 0.5
            }}>
            {cardLine(course)}{free && <Box component="span" data-course-card-free="" sx={{ fontWeight: 700, color: 'success.main' }}> · Free to take</Box>}<br />{authorLine(course)}{course.rating ? ` · ${course.rating.average} of 5 (${course.rating.count})` : ''}
          </Typography>
        </Box>
      </CardActionArea>
    </Card>
  );
}
