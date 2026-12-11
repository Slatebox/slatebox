// The ask a guest sees just before their first badge check (course-start.mjs checkAsk): their progress is kept only in
// this browser; a free account saves it, carries it to other devices and earns the certificate. Sign in, Create account
// (both back to this stop), or Continue as guest, which is remembered.
//
// A card beside the course, never over its controls (wave-3 walk 2026-12-11: drawn as a full-screen modal it covered
// Next and the check itself until dismissed). It sits above the player's Back and Next (learnChromeClear.mjs, the same
// clearance the certificate toast keeps), at the right on a wide screen and across the foot on a phone, under the course
// bar and check strip (`top`), scrolling inside itself if the window is short. Not modal: the stop and its controls stay
// live beside it, focus starts on Sign in, Tab goes on to the course, and Escape continues as a guest.
import React, { useEffect, useRef } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import WorkspacePremiumOutlinedIcon from '@mui/icons-material/WorkspacePremiumOutlined'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import { GUEST_ASK_WORDS } from '../../../api/common/learn/course-start.mjs'
import { useClearOfLearnChrome } from './learnChromeClear.mjs'

/** The card's room above the window's foot when no course chrome is on screen (px). */
export const GUEST_ASK_ROOM = 16

export default function GuestStartAsk({ title = '', signInTo, createTo, onGuest, top = 0, bg = '#15110e', ink = '#f5efe6', accent = '#e0a458' }) {
  const first = useRef(null)
  useEffect(() => { first.current?.focus?.() }, [])
  // the player's Back and Next (and the gate's words over them) stay clear below the card
  const clear = useClearOfLearnChrome(true)
  const bottom = clear ?? GUEST_ASK_ROOM
  // the presenter never takes a key pressed inside a dialog (learnMode.mjs OWN_KEYS): Escape here is the ask's own
  const onKey = (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); onGuest?.() }
  }
  const button = { textTransform: 'none', fontWeight: 700, fontSize: { xs: 15, sm: 16 }, px: 2.5 }
  return (
    <Box role="dialog" aria-labelledby="course-guest-ask-title" aria-describedby="course-guest-ask-body" data-course-guest-ask="" onKeyDown={onKey}
      sx={{
        position: 'fixed', zIndex: 7, bottom, top: 'auto',
        left: { xs: 12, sm: 'auto' }, right: { xs: 12, sm: 'clamp(12px, 2vw, 28px)' }, width: { sm: 420 },
        maxHeight: `calc(100% - ${Math.max(0, top) + 12}px - ${bottom}px)`, overflow: 'auto', boxSizing: 'border-box',
        display: 'grid', gap: { xs: 1, sm: 1.5 }, p: { xs: 2, sm: 3 }, borderRadius: 3, border: `1.5px solid ${accent}`, bgcolor: bg, color: ink,
        boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
      }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25 }}>
        <WorkspacePremiumOutlinedIcon aria-hidden="true" sx={{ fontSize: { xs: 28, sm: 36 }, color: accent, flexShrink: 0 }} />
        {title && <Typography variant="overline" sx={{ color: accent, letterSpacing: 1.2, lineHeight: 1.4 }}>{title}</Typography>}
      </Box>
      <Typography id="course-guest-ask-title" component="h2" sx={{ fontSize: { xs: 20, sm: 24 }, fontWeight: 700, lineHeight: 1.2 }}>{GUEST_ASK_WORDS.title}</Typography>
      <Typography id="course-guest-ask-body" sx={{ fontSize: { xs: 15, sm: 16 }, lineHeight: 1.45 }}>{GUEST_ASK_WORDS.body}</Typography>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.25 }}>
        <Button ref={first} href={signInTo} variant="contained" disableElevation data-course-guest-signin="" sx={{ ...button, minHeight: 48, bgcolor: accent, color: bg, '&:hover': { bgcolor: accent }, '&:focus-visible': { outline: `3px solid ${ink}`, outlineOffset: 2 } }}>{GUEST_ASK_WORDS.signIn}</Button>
        <Button href={createTo} variant="outlined" data-course-guest-create="" sx={{ ...button, minHeight: 48, color: ink, borderColor: accent, '&:hover': { borderColor: accent } }}>{GUEST_ASK_WORDS.create}</Button>
      </Box>
      {/* the guest path is a real choice, a full-size button (corpus audit 2026-12-08: as a small underlined link it read
          as a wall, and 79% of learners never got past the opening) */}
      <Box sx={{ borderTop: `1px solid ${accent}55`, pt: { xs: 1, sm: 1.5 }, display: 'grid', gap: 1 }}>
        <Typography sx={{ fontSize: { xs: 14, sm: 15 }, lineHeight: 1.45, opacity: 0.85 }}>{GUEST_ASK_WORDS.guest}</Typography>
        <Button onClick={onGuest} variant="outlined" endIcon={<ArrowForwardRoundedIcon aria-hidden="true" />} data-course-guest-continue="" sx={{ ...button, minHeight: 48, justifySelf: 'start', color: ink, borderColor: `${ink}66`, '&:hover': { borderColor: ink, bgcolor: 'rgba(255,255,255,0.06)' } }}>{GUEST_ASK_WORDS.continue}</Button>
      </Box>
    </Box>
  )
}
