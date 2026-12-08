import React from 'react'
import { Link as RouterLink } from '../../../router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import ButtonBase from '@mui/material/ButtonBase'
import SchoolOutlinedIcon from '@mui/icons-material/SchoolOutlined'
import SlideshowOutlinedIcon from '@mui/icons-material/SlideshowOutlined'
import InsightsOutlinedIcon from '@mui/icons-material/InsightsOutlined'
import AutoAwesomeOutlinedIcon from '@mui/icons-material/AutoAwesomeOutlined'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import { keepGoingCards } from './coursePageModel.mjs'

const ICONS = { course: SchoolOutlinedIcon, presentation: SlideshowOutlinedIcon, infographic: InsightsOutlinedIcon, make: AutoAwesomeOutlinedIcon }

/**
 * "Keep going" under a course's tabs (corpus audit 2026-12-08: no course page ended with a next step): the course's
 * related library items (library-courses/related.mjs: courses, presentations and infographics on the same subject),
 * then "Make your own course" with the agent. Plain links, no data fetched: the page stays as fast as it was.
 */
export default function CourseKeepGoing({ item, look }) {
  const cards = keepGoingCards(item)
  if (!cards.length) return null
  const p = look.neutral.palette
  const { fonts } = look
  return (
    <Box component="section" aria-labelledby="course-keep-going" data-course-keep-going="" sx={{ mt: { xs: 3, md: 4 } }}>
      <Typography id="course-keep-going" component="h2" sx={{ fontFamily: fonts.display, fontWeight: 700, fontSize: { xs: 24, md: 30 }, mb: 1.5 }}>Keep going</Typography>
      <Box component="ul" sx={{ listStyle: 'none', p: 0, m: 0, display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: `repeat(${Math.min(cards.length, 5)}, minmax(0, 1fr))` } }}>
        {cards.map((card) => {
          const Icon = ICONS[card.kind] || SchoolOutlinedIcon
          const make = card.kind === 'make'
          return (
            <Box component="li" key={card.to} sx={{ display: 'flex' }}>
              <ButtonBase
                component={RouterLink}
                to={card.to}
                data-course-related={card.kind}
                sx={{
                  flex: 1, display: 'grid', alignContent: 'start', justifyItems: 'start', gap: 1, textAlign: 'left', p: 2, minHeight: 132, borderRadius: 3,
                  color: make ? p.bg : p.ink, background: make ? p.accent : `linear-gradient(150deg, ${p.bg2}, ${p.bg})`,
                  border: `1.5px solid ${make ? p.accent : `${p.accent}55`}`, transition: 'transform 160ms ease, border-color 160ms ease',
                  '&:hover, &:focus-visible': { transform: 'translateY(-2px)', borderColor: p.accent },
                  '&:focus-visible': { outline: `3px solid ${p.accent}`, outlineOffset: 2 },
                  '@media (prefers-reduced-motion: reduce)': { transition: 'none', '&:hover, &:focus-visible': { transform: 'none' } },
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: make ? p.bg : p.accent }}>
                  <Icon fontSize="small" aria-hidden="true" />
                  <Typography component="span" sx={{ fontFamily: fonts.mono, fontSize: 12.5, letterSpacing: '0.08em', textTransform: 'uppercase' }}>{card.label}</Typography>
                </Box>
                <Typography component="span" sx={{ fontFamily: fonts.display, fontWeight: 700, fontSize: 18, lineHeight: 1.25 }}>{card.title}</Typography>
                <ArrowForwardRoundedIcon fontSize="small" aria-hidden="true" sx={{ mt: 'auto', opacity: 0.8 }} />
              </ButtonBase>
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}
