// The course bar: the top line over a course slate (a course IS a slate, played by the presenter in learn mode). App
// chrome fixed over the canvas, never a canvas note, drawn as the old player drew its top: the mono-caps breadcrumb
// (the course, then the era and the stop in the era's accent), one segment per stop colored by its era (done, to do, current,
// upcoming), "N% of the badge" and Close. A segment the learner has reached moves the presentation there; the rest
// are not buttons (nothing on the bar looks clickable and does nothing). The picture comes from course-bar.mjs; the
// moves and saving from useCourseBar. A guest's bar carries one small line under the segments (`guest`: course-start.mjs
// GUEST_BAR_WORDS): their progress is saved in this browser only, with Create account back to the same stop.
// Under the segments, where the learner is in words (bar.line: "Stop 1 of 47 · about 50 min", course-opening.mjs
// placeWords), and on a full course's opening the quick run offered beside it (`offer`: { label, href }).
import React, { useEffect, useRef } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { barArrow, barFaces } from '../../../api/common/learn/course-bar.mjs'
import { paletteVars } from '../../../api/common/learn/course-script.mjs'

const reducedMotion = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)

// contained: the bar sits in a box of the page instead (the course builder's preview plays beside the builder).
// guest: { line, action, to } for a guest, else null.
export default function CourseBar({ bar, type, onGo, onClose, onHeight = null, closeLabel = 'Leave the course (your place is kept)', contained = false, guest = null, offer = null }) {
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
  // one tab stop for the whole track (bar.tabStop): the arrow keys move along the reachable segments, so Tab crosses
  // the bar in one press on the way to the stop's own controls
  const track = useRef(null)
  const onTrackKey = (event) => {
    const by = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0
    if (!by) return
    const from = Number(event.target?.getAttribute?.('data-index'))
    const to = barArrow(segments, Number.isInteger(from) ? from : bar.tabStop, by)
    const el = to >= 0 ? track.current?.querySelector(`[data-index="${to}"]`) : null
    if (!el) return
    event.preventDefault()
    el.focus()
  }
  const todo = segments.some((s) => s.state === 'todo')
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
      <Box component="nav" ref={track} onKeyDown={onTrackKey} aria-label={`Course steps: ${bar.place}, ${reached} of ${segments.length} reached${todo && bar.left ? `, ${bar.left} still to do for the badge` : ''}`} data-bar-track=""
        data-bar-left={bar.left ?? undefined}
        sx={{ display: 'flex', gap: { xs: '2px', md: '3px' }, alignItems: 'center', minHeight: 8 }}>
        {segments.map((s) => {
          const on = s.state === 'current'
          // todo: passed or seen, but the badge still needs it (a lesson not read yet, a check not passed): drawn as an
          // outline in the era's color, never lit as done
          const look = {
            flex: 1, height: on ? 8 : 5, minWidth: 0, p: 0, border: 0, borderRadius: 99, bgcolor: s.state === 'todo' ? 'transparent' : s.color,
            ...(s.state === 'todo' && { boxShadow: `inset 0 0 0 1.5px ${s.color}` }),
            opacity: on ? 1 : s.state === 'done' ? 0.75 : s.state === 'todo' ? 0.7 : 0.22, transition: reduced ? 'none' : 'opacity 200ms, height 200ms',
          }
          const data = { 'data-bar-segment': s.id, 'data-state': s.state, 'data-era': s.era }
          // camera journeys: the current segment fills as its beats play (a thin inner fill, no new marks)
          if (on && typeof s.fill === 'number') {
            return (
              <Box key={s.id} component="span" aria-current="step" aria-label={s.label} role="img" {...data} data-bar-fill={Math.round(s.fill * 100)}
                sx={{ ...look, position: 'relative', overflow: 'hidden', bgcolor: `color-mix(in srgb, ${s.color} 38%, transparent)` }}>
                <Box component="span" aria-hidden="true" sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${Math.round(s.fill * 100)}%`, bgcolor: s.color, borderRadius: 99, transition: reduced ? 'none' : 'width 300ms ease' }} />
              </Box>
            )
          }
          if (!s.reachable) return <Box key={s.id} component="span" aria-hidden={on ? undefined : 'true'} aria-current={on ? 'step' : undefined} aria-label={on ? s.label : undefined} role={on ? 'img' : undefined} {...data} sx={look} />
          return (
            <Box key={s.id} component="button" type="button" onClick={() => onGo(s.index)} aria-label={`${s.label}${s.state === 'todo' ? ' (still to do)' : ''}`} data-reachable="" data-index={s.index}
              tabIndex={s.index === bar.tabStop ? 0 : -1} {...data}
              sx={{ ...look, position: 'relative', cursor: 'pointer', '&::before': { content: '""', position: 'absolute', inset: '-9px -1px' }, '&:hover': { opacity: 1 }, '&:focus-visible': { outline: '2px solid var(--sb-ink)', outlineOffset: 2 } }} />
          )
        })}
      </Box>
      {bar.line && (
        <Typography component="p" data-bar-place="" sx={{ m: 0, fontFamily: f.mono, fontSize: 12, letterSpacing: '0.06em', lineHeight: 1.5, color: 'var(--sb-ink)', justifySelf: 'start' }}>
          {bar.line}
          {offer && (
            // the separator wraps with the link (at 390 the offer drops to its own line, never leaving a dangling " · ")
            <>
              {' '}
              <Box component="span" sx={{ whiteSpace: 'nowrap' }}>
                <Box component="span" aria-hidden="true" sx={{ color: 'var(--sb-muted)' }}>{'· '}</Box>
                <Box component="a" href={offer.href} data-course-quick-offer=""
                  sx={{ fontFamily: f.ui, fontSize: 13, color: 'var(--sb-accent)', fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3, whiteSpace: 'nowrap', '&:focus-visible': { outline: '2px solid var(--sb-ink)', outlineOffset: 2, borderRadius: 2 } }}>
                  {offer.label}
                </Box>
              </Box>
            </>
          )}
        </Typography>
      )}
      {guest && (
        <Typography component="p" data-course-guest-line="" sx={{ m: 0, fontSize: 13, lineHeight: 1.4, color: 'var(--sb-muted)', justifySelf: 'start' }}>
          {`${guest.line} `}
          <Box component="a" href={guest.to} data-course-guest-line-action=""
            sx={{ color: 'var(--sb-accent)', fontWeight: 700, textDecoration: 'underline', textUnderlineOffset: 3, whiteSpace: 'nowrap', '&:focus-visible': { outline: '2px solid var(--sb-ink)', outlineOffset: 2, borderRadius: 2 } }}>
            {guest.action}
          </Box>
        </Typography>
      )}
    </Box>
  )
}
