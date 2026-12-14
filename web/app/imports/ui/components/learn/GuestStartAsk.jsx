// The ask a guest sees just before their first badge check (course-start.mjs checkAsk): their progress is kept only in
// this browser; a free account saves it, carries it to other devices and earns the certificate. Sign in, Create account
// (both back to this stop), or Continue as guest, which is remembered.
//
// A card over none of the course: not its controls (wave-3 walk 2026-12-11: drawn as a full-screen modal it covered
// Next and the check itself until dismissed) and not its board (r7 walk 2026-12-13: at the right of a wide screen it
// covered the board's right edge until dismissed). It stands in a band under the course bar and check strip (`top`),
// centered, and tells the player where its bottom edge is (onBottom), so the camera frames the stop below it
// (CourseSlatePlayer's topFor, course-start.mjs askRoom); it stays above Back and Next (learnChromeClear.mjs), scrolling
// inside itself if the window is short. Not modal: the stop and its controls stay live under it, focus starts on Sign
// in, Tab goes on to the course, and Escape continues as a guest.
import React, { useEffect, useLayoutEffect, useRef } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import WorkspacePremiumOutlinedIcon from '@mui/icons-material/WorkspacePremiumOutlined'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import { GUEST_ASK_WORDS } from '../../../api/common/learn/course-start.mjs'
import { useClearOfLearnChrome } from './learnChromeClear.mjs'

/** The card's room above the window's foot when no course chrome is on screen (px). */
export const GUEST_ASK_ROOM = 16

/** The gap between the card and the course bar or check strip above it (px). */
export const GUEST_ASK_GAP = 8

export default function GuestStartAsk({ title = '', signInTo, createTo, onGuest, onBottom = null, top = 0, bg = '#15110e', ink = '#f5efe6', accent = '#e0a458' }) {
  const first = useRef(null)
  const card = useRef(null)
  useEffect(() => { first.current?.focus?.() }, [])
  // where the card ends, from the window's top, as it shows, wraps or the window turns (0 once it goes): the camera
  // frames the stop below it, so the card never stands over the board
  useLayoutEffect(() => {
    const el = card.current
    if (!el || typeof onBottom !== 'function') return undefined
    const measure = () => onBottom(Math.ceil(el.getBoundingClientRect().bottom))
    measure()
    const watch = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    watch?.observe(el)
    window.addEventListener('resize', measure)
    return () => { watch?.disconnect(); window.removeEventListener('resize', measure); onBottom(0) }
  }, [onBottom, top])
  // the player's Back and Next (and the gate's words over them) stay clear below the card
  const clear = useClearOfLearnChrome(true)
  const bottom = clear ?? GUEST_ASK_ROOM
  // the presenter never takes a key pressed inside a dialog (learnMode.mjs OWN_KEYS): Escape here is the ask's own
  const onKey = (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); onGuest?.() }
  }
  const button = { textTransform: 'none', fontWeight: 700, fontSize: { xs: 15, sm: 16 }, px: 2.5 }
  return (
    <Box role="dialog" aria-labelledby="course-guest-ask-title" aria-describedby="course-guest-ask-body" data-course-guest-ask="" ref={card} onKeyDown={onKey}
      sx={{
        // a band under the bar, centered: the stop is framed below it, so it covers no board at any width
        position: 'fixed', zIndex: 7, top: Math.max(0, top) + GUEST_ASK_GAP, bottom: 'auto', left: 12, right: 12, mx: 'auto', maxWidth: { sm: 640, md: 880 },
        maxHeight: `calc(100% - ${Math.max(0, top) + GUEST_ASK_GAP}px - ${bottom}px)`, overflow: 'auto', boxSizing: 'border-box',
        // a wide screen: the words at the left, the three choices stacked at the right, so the band stays short
        display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, alignItems: 'center', columnGap: 3, rowGap: { xs: 1, sm: 1.25 },
        p: { xs: 1.5, sm: 2.5 }, borderRadius: 3, border: `1.5px solid ${accent}`, bgcolor: bg, color: ink,
        boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
      }}>
      <Box sx={{ display: 'grid', gap: { xs: 0.75, sm: 1 }, minWidth: 0 }}>
        {/* the course's name on a wide screen (a phone has it in the course bar, and needs the room for the board) */}
        {title && <Typography variant="overline" sx={{ display: { xs: 'none', sm: 'block' }, color: accent, letterSpacing: 1.2, lineHeight: 1.4 }}>{title}</Typography>}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <WorkspacePremiumOutlinedIcon aria-hidden="true" sx={{ fontSize: { xs: 24, sm: 30 }, color: accent, flexShrink: 0 }} />
          <Typography id="course-guest-ask-title" component="h2" sx={{ fontSize: { xs: 18, sm: 22 }, fontWeight: 700, lineHeight: 1.2 }}>{GUEST_ASK_WORDS.title}</Typography>
        </Box>
        <Typography id="course-guest-ask-body" sx={{ fontSize: { xs: 14, sm: 16 }, lineHeight: 1.4 }}>{GUEST_ASK_WORDS.body}</Typography>
        {/* what the guest path means, on a wide screen (on a phone its button says it, and the board keeps the room) */}
        <Typography sx={{ display: { xs: 'none', sm: 'block' }, fontSize: 15, lineHeight: 1.45, opacity: 0.85 }}>{GUEST_ASK_WORDS.guest}</Typography>
      </Box>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', flexDirection: { xs: 'row', sm: 'column' }, alignItems: { xs: 'center', sm: 'stretch' }, gap: 1.25 }}>
        <Button ref={first} href={signInTo} variant="contained" disableElevation data-course-guest-signin="" sx={{ ...button, minHeight: 48, bgcolor: accent, color: bg, '&:hover': { bgcolor: accent }, '&:focus-visible': { outline: `3px solid ${ink}`, outlineOffset: 2 } }}>{GUEST_ASK_WORDS.signIn}</Button>
        <Button href={createTo} variant="outlined" data-course-guest-create="" sx={{ ...button, minHeight: 48, color: ink, borderColor: accent, '&:hover': { borderColor: accent } }}>{GUEST_ASK_WORDS.create}</Button>
        {/* the guest path is a real choice, a full-size button (corpus audit 2026-12-08: as a small underlined link it read
            as a wall, and 79% of learners never got past the opening) */}
        <Button onClick={onGuest} variant="outlined" endIcon={<ArrowForwardRoundedIcon aria-hidden="true" />} data-course-guest-continue="" sx={{ ...button, minHeight: 48, color: ink, borderColor: `${ink}66`, '&:hover': { borderColor: ink, bgcolor: 'rgba(255,255,255,0.06)' } }}>{GUEST_ASK_WORDS.continue}</Button>
      </Box>
    </Box>
  )
}
