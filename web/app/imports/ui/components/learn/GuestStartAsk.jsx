// The ask a guest sees just before their first badge check (course-start.mjs checkAsk): their progress is kept only in
// this browser; a free account saves it, carries it to other devices and earns the certificate. Sign in, Create account
// (both back to this stop), or Continue as guest. Drawn over the course on its own dark ground (the stop dimmed behind
// it), modal: focus starts on Sign in and Escape continues as a guest, which is remembered.
import React, { useEffect, useRef } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import WorkspacePremiumOutlinedIcon from '@mui/icons-material/WorkspacePremiumOutlined'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import { GUEST_ASK_WORDS } from '../../../api/common/learn/course-start.mjs'

export default function GuestStartAsk({ title = '', signInTo, createTo, onGuest, bg = '#15110e', ink = '#f5efe6', accent = '#e0a458' }) {
  const first = useRef(null)
  const self = useRef(null)
  useEffect(() => { first.current?.focus?.() }, [])
  // focus stays in the ask (the presenter never takes a key pressed inside a dialog: learnMode.mjs OWN_KEYS): Tab wraps
  // round its three buttons, and a press on the dimmed course behind it keeps focus where it was
  const onKey = (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); onGuest?.(); return }
    if (event.key !== 'Tab') return
    const all = [...(self.current?.querySelectorAll('a[href],button:not([disabled])') || [])]
    if (!all.length) return
    const at = all.indexOf(document.activeElement)
    if (event.shiftKey ? at <= 0 : at === all.length - 1) {
      event.preventDefault()
      all[event.shiftKey ? all.length - 1 : 0].focus()
    }
  }
  return (
    <Box data-course-guest-ask="" ref={self} onKeyDown={onKey} onMouseDown={(event) => { if (event.target === event.currentTarget) event.preventDefault() }}
      sx={{ position: 'fixed', inset: 0, zIndex: 'modal', bgcolor: `color-mix(in srgb, ${bg} 82%, transparent)`, backdropFilter: 'blur(3px)', color: ink, display: 'grid', placeItems: 'center', p: { xs: 2, sm: 3 }, overflow: 'auto' }}>
      <Box role="dialog" aria-modal="true" aria-labelledby="course-guest-ask-title" aria-describedby="course-guest-ask-body" sx={{ maxWidth: 520, width: '100%', display: 'grid', gap: 2, p: { xs: 3, sm: 4 }, borderRadius: 3, border: `1.5px solid ${accent}`, bgcolor: bg }}>
        <WorkspacePremiumOutlinedIcon aria-hidden="true" sx={{ fontSize: 44, color: accent }} />
        {title && <Typography variant="overline" sx={{ color: accent, letterSpacing: 1.2, lineHeight: 1.4 }}>{title}</Typography>}
        <Typography id="course-guest-ask-title" component="h1" sx={{ fontSize: { xs: 26, sm: 30 }, fontWeight: 700, lineHeight: 1.2 }}>{GUEST_ASK_WORDS.title}</Typography>
        <Typography id="course-guest-ask-body" sx={{ fontSize: 17, lineHeight: 1.5 }}>{GUEST_ASK_WORDS.body}</Typography>
        <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1.5, mt: 0.5 }}>
          <Button ref={first} href={signInTo} variant="contained" disableElevation data-course-guest-signin="" sx={{ textTransform: 'none', fontWeight: 700, fontSize: 16, px: 2.5, minHeight: 48, bgcolor: accent, color: bg, '&:hover': { bgcolor: accent }, '&:focus-visible': { outline: `3px solid ${ink}`, outlineOffset: 2 } }}>{GUEST_ASK_WORDS.signIn}</Button>
          <Button href={createTo} variant="outlined" data-course-guest-create="" sx={{ textTransform: 'none', fontWeight: 700, fontSize: 16, px: 2.5, minHeight: 48, color: ink, borderColor: accent, '&:hover': { borderColor: accent } }}>{GUEST_ASK_WORDS.create}</Button>
        </Box>
        {/* the guest path is a real choice, a full-size button (corpus audit 2026-12-08: as a small underlined link it read
            as a wall, and 79% of learners never got past the opening) */}
        <Box sx={{ borderTop: `1px solid ${accent}55`, pt: 2, display: 'grid', gap: 1.25 }}>
          <Typography sx={{ fontSize: 15, lineHeight: 1.5, opacity: 0.85 }}>{GUEST_ASK_WORDS.guest}</Typography>
          <Button onClick={onGuest} variant="outlined" endIcon={<ArrowForwardRoundedIcon aria-hidden="true" />} data-course-guest-continue="" sx={{ justifySelf: 'start', textTransform: 'none', fontSize: 16, fontWeight: 700, minHeight: 48, px: 2.5, color: ink, borderColor: `${ink}66`, '&:hover': { borderColor: ink, bgcolor: 'rgba(255,255,255,0.06)' } }}>{GUEST_ASK_WORDS.continue}</Button>
        </Box>
      </Box>
    </Box>
  )
}
