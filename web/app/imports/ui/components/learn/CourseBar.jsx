// The course bar: the top line over a course slate (a course IS a slate, played by the presenter in learn mode). App
// chrome fixed over the canvas, never a canvas note, drawn as the old player drew its top: the mono-caps breadcrumb
// (the course, then the era and the stop in the era's accent), one segment per stop colored by its era (done, current,
// upcoming), "N% of the badge" and Close. A segment the learner has reached moves the presentation there; the rest
// are not buttons (nothing on the bar looks clickable and does nothing). The picture comes from course-bar.mjs; the
// moves and saving from useCourseBar.
import React, { useEffect, useRef } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { barFaces } from '../../../api/common/learn/course-bar.mjs'
import { paletteVars } from '../../../api/common/learn/course-script.mjs'

const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

// contained: the bar sits in a box of the page instead (the course builder's preview plays beside the builder).
export default function CourseBar({ bar, type, onGo, onClose, onHeight = null, closeLabel = 'Leave the course (your place is kept)', contained = false }) {
  const f = barFaces(type)
  const vars = paletteVars(bar.palette)
  const reduced = reducedMotion()
  const self = useRef(null)
  // the host keeps the camera's stops clear of the bar: it is told the bar's height as it wraps and unwraps
  useEffect(() => {
    if (!onHeight || !self.current) return undefined
    const report = () => onHeight(Math.ceil(self.current.getBoundingClientRect().height))
    report()
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(report)
    watch.observe(self.current)
    return () => watch.disconnect()
  }, [onHeight])

  const { crumb, segments } = bar
  const reached = segments.filter((s) => s.reachable || s.state === 'current').length
  return (
    <Box ref={self} component="header" data-course-bar="" data-era={bar.era} role="banner" aria-label={`${crumb.course}: course`}
      sx={{
        ...vars, position: 'fixed', top: 0, left: 0, right: 0, zIndex: 'appBar', ...(contained && { position: 'absolute', zIndex: 4 }), color: 'var(--sb-ink)',
        px: { xs: 2, md: 4 }, pt: { xs: 1.5, md: 2 }, pb: { xs: 2.5, md: 3.5 }, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 1,
        // zIndex appBar: over the canvas, under dialogs and menus (sign-in, share), which must cover the bar
        // the era's ground behind the words and the segments, fading into the canvas only below them: the line reads over
        // any art, and a stop framed under the bar (a graded stop under its strip) never shows its neighbor's words
        // through the segments
        background: 'linear-gradient(180deg, color-mix(in srgb, var(--sb-bg) 97%, transparent) 0%, color-mix(in srgb, var(--sb-bg) 95%, transparent) 76%, transparent 100%)',
        transition: reduced ? 'none' : 'background 600ms ease',
        pointerEvents: 'none', '& > *': { pointerEvents: 'auto' },
      }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, minWidth: 0 }}>
        <Typography component="p" data-bar-crumb="" sx={{ m: 0, fontFamily: f.mono, fontSize: 12, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--sb-muted)', flex: 1, minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {crumb.course}
          {crumb.era && <Box component="span" data-bar-era="" sx={{ color: 'var(--sb-accent)' }}>{` · ${crumb.era}`}</Box>}
          {crumb.stop && <Box component="span" data-bar-stop="" sx={{ color: 'var(--sb-accent)' }}>{` · ${crumb.stop}`}</Box>}
        </Typography>
        {bar.percent !== null && (
          <Typography component="p" data-bar-progress="" sx={{ m: 0, display: { xs: 'none', sm: 'block' }, fontFamily: f.mono, fontSize: 12, color: 'var(--sb-muted)', whiteSpace: 'nowrap' }}>
            {`${bar.percent}% of the badge`}
          </Typography>
        )}
        <IconButton onClick={onClose} aria-label={closeLabel} data-bar-close=""
          sx={{ color: 'var(--sb-ink)', '&:focus-visible': { outline: '3px solid var(--sb-accent)' } }}>
          <CloseIcon />
        </IconButton>
      </Box>
      <Box component="nav" aria-label={`Course steps: ${bar.place}, ${reached} of ${segments.length} reached`} data-bar-track=""
        sx={{ display: 'flex', gap: { xs: '2px', md: '3px' }, alignItems: 'center', minHeight: 8 }}>
        {segments.map((s) => {
          const on = s.state === 'current'
          const look = {
            flex: 1, height: on ? 8 : 5, minWidth: 0, p: 0, border: 0, borderRadius: 99, bgcolor: s.color,
            opacity: on ? 1 : s.state === 'done' ? 0.75 : 0.22, transition: reduced ? 'none' : 'opacity 200ms, height 200ms',
          }
          const data = { 'data-bar-segment': s.id, 'data-state': s.state, 'data-era': s.era }
          if (!s.reachable) return <Box key={s.id} component="span" aria-hidden={on ? undefined : 'true'} aria-current={on ? 'step' : undefined} aria-label={on ? s.label : undefined} role={on ? 'img' : undefined} {...data} sx={look} />
          return (
            <Box key={s.id} component="button" type="button" onClick={() => onGo(s.index)} aria-label={s.label} data-reachable="" {...data}
              sx={{ ...look, position: 'relative', cursor: 'pointer', '&::before': { content: '""', position: 'absolute', inset: '-9px -1px' }, '&:hover': { opacity: 1 }, '&:focus-visible': { outline: '2px solid var(--sb-ink)', outlineOffset: 2 } }} />
          )
        })}
      </Box>
    </Box>
  )
}
