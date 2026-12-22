import React from 'react'
import { Link as RouterLink } from '../../../router'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import ButtonBase from '@mui/material/ButtonBase'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import LockOutlinedIcon from '@mui/icons-material/LockOutlined'
import WorkspacePremiumRoundedIcon from '@mui/icons-material/WorkspacePremiumRounded'
import { bandPalette, readableInk } from './courseTheme.mjs'
import { coursePlayerPath } from './coursePageModel.mjs'
import { plainColor } from '../../../../api/common/svg-values.mjs'

const STATE_WORDS = { done: 'done', next: 'up next', todo: 'not started' }
const PULSE = {
  '@keyframes coursePulse': { '0%': { boxShadow: '0 0 0 0 var(--pulse)' }, '70%': { boxShadow: '0 0 0 10px transparent' }, '100%': { boxShadow: '0 0 0 0 transparent' } },
  animation: 'coursePulse 2.2s ease-out infinite',
  '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
}

function Marker({ state, p }) {
  const size = 30
  const base = { width: size, height: size, borderRadius: '50%', display: 'grid', placeItems: 'center', flex: '0 0 auto', position: 'relative', zIndex: 1 }
  if (state === 'done') return <Box aria-hidden="true" sx={{ ...base, bgcolor: p.accent, color: readableInk([p.accent], [p.bg, '#111111', '#FFFFFF']) }}><CheckRoundedIcon sx={{ fontSize: 20 }} /></Box>
  if (state === 'next') return <Box aria-hidden="true" sx={{ ...base, bgcolor: p.bg, border: `3px solid ${p.accent}`, '--pulse': `${p.accent}99`, ...PULSE }}><Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: p.accent }} /></Box>
  return <Box aria-hidden="true" sx={{ ...base, bgcolor: p.bg, border: `2px solid ${p.muted}` }} />
}

/**
 * The Path tab: the course as a vertical track, one band per era in that era's palette (an opening and a closing
 * band in the neutral look), a node per step. A node shows the learner's state (done, up next, not started), a
 * check's best score, and optional steps; each node opens the course player at that step. The badge closes the
 * track: locked until the course is complete.
 */
export default function CoursePathTrack({ item, track, look }) {
  const { fonts } = look
  return (
    <Box data-course-path="" sx={{ display: 'grid', gap: { xs: 1.5, md: 2 } }}>
      {track.bands.map((band) => {
        const p = bandPalette(look, band.id)
        const headingId = `course-band-${band.id}`
        return (
          <Box
            component="section"
            key={band.id}
            aria-labelledby={headingId}
            data-course-band={band.kind}
            sx={{
              color: p.ink, borderRadius: { xs: 3, md: 4 }, overflow: 'hidden',
              background: `radial-gradient(90% 120% at 100% 0%, ${p.accent2}26 0%, transparent 60%), linear-gradient(160deg, ${p.bg} 0%, ${p.bg2} 100%)`,
              display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(220px, 1fr) minmax(0, 2.4fr)' }, gap: { xs: 1, md: 4 },
              px: { xs: 2.5, md: 5 }, py: { xs: 3, md: 4.5 },
            }}
          >
            <Box sx={{ position: { md: 'sticky' }, top: { md: 16 }, alignSelf: 'start' }}>
              {band.span && <Typography sx={{ fontFamily: fonts.mono, color: p.accent, fontSize: { xs: 13, md: 15 }, letterSpacing: '0.1em' }}>{band.span}</Typography>}
              <Typography component="h2" id={headingId} sx={{ fontFamily: fonts.display, fontWeight: 800, fontSize: { xs: 26, md: 34 }, lineHeight: 1.08, letterSpacing: '-0.015em', mt: 0.5 }}>{band.title}</Typography>
              <Typography sx={{ fontFamily: fonts.text, color: p.muted, fontSize: 15, mt: 1 }}>
                {band.nodes.filter((n) => n.state === 'done').length > 0 ? `${band.nodes.filter((n) => n.state === 'done').length} of ${band.nodes.length} done` : `${band.nodes.length} ${band.nodes.length === 1 ? 'step' : 'steps'}`}
              </Typography>
            </Box>
            <Box component="ol" sx={{ listStyle: 'none', p: 0, m: 0, position: 'relative', '&::before': { content: '""', position: 'absolute', left: 14, top: 18, bottom: 18, width: 2, bgcolor: `${p.muted}55` } }}>
              {band.nodes.map((node) => (
                <Box component="li" key={node.stepId} data-course-node={node.state}>
                  <ButtonBase
                    component={RouterLink}
                    to={coursePlayerPath(item, node.stepId)}
                    aria-current={node.state === 'next' ? 'step' : undefined}
                    aria-label={`${node.title}. ${node.words}${node.optional ? ', optional' : ''}. Step ${node.n} of ${track.total}, ${STATE_WORDS[node.state]}${node.best !== null ? `, best score ${node.best}%` : ''}.`}
                    sx={{
                      width: '100%', display: 'flex', gap: 2, alignItems: 'center', textAlign: 'left', color: 'inherit', borderRadius: 2,
                      py: 1.1, pr: 1.5, '&:hover, &.Mui-focusVisible': { bgcolor: 'rgba(255,255,255,0.07)' }, '&.Mui-focusVisible': { outline: `2px solid ${p.accent}` },
                    }}
                  >
                    <Marker state={node.state} p={p} />
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography component="span" sx={{ display: 'block', fontFamily: fonts.mono, color: p.muted, fontSize: 12.5, letterSpacing: '0.06em' }}>
                        {String(node.n).padStart(2, '0')}{node.when ? ` · ${node.when}` : ''} · {node.words}{node.optional ? ' · optional' : ''}
                      </Typography>
                      <Typography component="span" sx={{ display: 'block', fontFamily: fonts.display, fontWeight: node.kind === 'check' ? 700 : 600, fontSize: { xs: 17, md: 19 }, lineHeight: 1.3 }}>{node.title}</Typography>
                    </Box>
                    {node.best !== null && <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 13, px: 1, py: 0.25, borderRadius: 1, border: `1px solid ${p.accent}`, color: p.ink, whiteSpace: 'nowrap' }}>Best {node.best}%</Box>}
                    {node.state === 'next' && <Box component="span" sx={{ fontFamily: fonts.mono, fontSize: 12, px: 1, py: 0.25, borderRadius: 1, bgcolor: p.accent, color: readableInk([p.accent], [p.bg, '#111111', '#FFFFFF']), whiteSpace: 'nowrap', fontWeight: 600 }}>Up next</Box>}
                  </ButtonBase>
                </Box>
              ))}
            </Box>
          </Box>
        )
      })}
      {track.badge.name && (
        <Box
          data-course-badge-node={track.badge.state}
          sx={{ display: 'flex', gap: 2, alignItems: 'center', borderRadius: { xs: 3, md: 4 }, border: 1, borderColor: 'divider', px: { xs: 2.5, md: 5 }, py: 2.5 }}
        >
          <Box aria-hidden="true" sx={{ width: 48, height: 48, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: track.badge.state === 'earned' ? plainColor(track.badge.color, 'primary.main') : 'action.selected', color: track.badge.state === 'earned' ? '#fff' : 'text.secondary' }}>
            {track.badge.state === 'earned' ? <WorkspacePremiumRoundedIcon /> : <LockOutlinedIcon />}
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography component="h2" sx={{ fontFamily: fonts.display, fontWeight: 700, fontSize: 20 }}>Badge: {track.badge.name}</Typography>
            <Typography variant="body2" color="text.secondary">{track.badge.state === 'earned' ? 'Earned. ' : 'Locked until you finish. '}{track.badge.criteria}</Typography>
          </Box>
        </Box>
      )}
    </Box>
  )
}
