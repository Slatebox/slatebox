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
//
// It waits while the keyboard's answer row is open, and then for the rest of that stop: in a low window the row and the
// card left the board no room and the card lay over Back and Next. The same where the window is too low for the card to
// stand above them (then it never had the focus). It is there again at the next check, without taking the focus a second
// time; the course bar's guest line at the other stops and the finale's badge offer the account too.
//
// On a phone (under 600 wide, as the player plays the phone column) it is one row: the title, Sign in, Sign up, and a
// close that continues as a guest (r8 TEST walk C 2026-12-14: at 390 the full card was 260 px tall, and the stop framed
// under it drew the board about 150x190 px with words about 4 px). A wide screen keeps the card as it was, unless the
// window is short (under GUEST_ASK_SLIM_BELOW tall: a 1280 x 720 laptop, fun P2-7 2026-12-14): the 223 px card left the
// board 290 px of height there, so it is one slim strip (the title and the three choices; the course bar's guest line
// says what the ask means, and a screen reader hears it), and the board keeps its 420 px.
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import IconButton from '@mui/material/IconButton'
import CloseIcon from '@mui/icons-material/Close'
import { playsPhone } from '../../../api/common/learn/course-phone-play.mjs'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import WorkspacePremiumOutlinedIcon from '@mui/icons-material/WorkspacePremiumOutlined'
import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import { GUEST_ASK_WORDS } from '../../../api/common/learn/course-start.mjs'
import { clearOfLearnChrome, useClearOfLearnChrome } from './learnChromeClear.mjs'

/** The card's room above the window's foot when no course chrome is on screen (px). */
export const GUEST_ASK_ROOM = 16

/** The gap between the card and the course bar or check strip above it (px). */
export const GUEST_ASK_GAP = 8

/** Under this window height a wide screen's ask is one slim strip (the full card is about 223 px tall). */
export const GUEST_ASK_SLIM_BELOW = 860

/** Whether the window plays the phone column (course-phone-play.mjs playsPhone), kept as it turns or resizes. */
export function usePhoneWindow() {
  return useWindowFact(() => playsPhone(window.innerWidth))
}

/** Whether a wide window is short enough for the slim strip (GUEST_ASK_SLIM_BELOW), kept as it resizes. */
export function useShortWindow() {
  return useWindowFact(() => window.innerHeight < GUEST_ASK_SLIM_BELOW)
}

function useWindowFact(fact) {
  const read = () => (typeof window === 'undefined' ? false : fact())
  const [value, setValue] = useState(read)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const on = () => setValue(read())
    on()
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  return value
}

const GUEST_CHOICES = ['signin', 'create', 'continue']

/** stopId: the stop on screen; rowOpen: whether the keyboard's answer row is open there. */
export default function GuestStartAsk({ stopId = null, rowOpen = false, title = '', signInTo, createTo, onGuest, onBottom = null, top = 0, bg = '#15110e', ink = '#f5efe6', accent = '#e0a458' }) {
  const [waitsAt, setWaitsAt] = useState(null)
  const shown = useRef(false)
  const wait = useCallback(() => setWaitsAt({ stopId }), [stopId])
  useEffect(() => { if (rowOpen) wait() }, [rowOpen, wait])
  if (rowOpen || (waitsAt && waitsAt.stopId === stopId)) return null
  return <AskCard title={title} signInTo={signInTo} createTo={createTo} onGuest={onGuest} onBottom={onBottom} top={top} bg={bg} ink={ink} accent={accent} shown={shown} onNoRoom={wait} />
}

function AskCard({ shown, onNoRoom, title, signInTo, createTo, onGuest, onBottom, top, bg, ink, accent }) {
  const first = useRef(null)
  const card = useRef(null)
  const compact = usePhoneWindow()
  const slim = useShortWindow() && !compact
  // Focus starts on Sign in. When the layout changes (card, slim strip, phone row) the choice that had focus gets it
  // back in the new layout, so a keyboard user resizing the window stays where they were.
  const choice = useRef(null)
  const onFocusIn = (event) => {
    const key = GUEST_CHOICES.find((k) => event.target?.closest?.(`[data-course-guest-${k}]`))
    if (key) choice.current = key
  }
  // whether it stands above Back and Next, looked at before the focus goes anywhere: a card without the room for it goes
  // away again and leaves the focus where the learner has it (the full card keeps to its room by itself: it scrolls)
  const fits = useRef(true)
  const clear = useClearOfLearnChrome(true)
  useLayoutEffect(() => {
    const room = clearOfLearnChrome()
    fits.current = !(compact || slim) || room === null || !card.current || card.current.getBoundingClientRect().bottom <= window.innerHeight - room
    if (!fits.current) onNoRoom()
  }, [clear, top, compact, slim, onNoRoom])
  useEffect(() => {
    if (!fits.current) return
    const again = choice.current && card.current?.querySelector?.(`[data-course-guest-${choice.current}]`)
    // (back after it waited: the focus stays where the learner has it)
    if (again || !shown.current) (again || first.current)?.focus?.()
    shown.current = true
  }, [compact, slim, shown])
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
  }, [onBottom, top, compact, slim])
  // the player's Back and Next (and the gate's words over them) stay clear below the card
  const bottom = clear ?? GUEST_ASK_ROOM
  // the presenter never takes a key pressed inside a dialog (learnMode.mjs OWN_KEYS): Escape here is the ask's own
  const onKey = (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); onGuest?.() }
  }
  const button = { textTransform: 'none', fontWeight: 700, fontSize: { xs: 15, sm: 16 }, px: 2.5 }
  if (compact) {
    // a phone: one row under the bar and strip, its buttons a finger's 44 px, the board framed below it
    const small = { textTransform: 'none', fontWeight: 700, fontSize: 14, minHeight: 44, minWidth: 0, px: 1.25, flexShrink: 0, whiteSpace: 'nowrap' }
    return (
      <Box role="dialog" aria-labelledby="course-guest-ask-title" aria-describedby="course-guest-ask-body" data-course-guest-ask="" data-compact="" ref={card} onKeyDown={onKey} onFocus={onFocusIn}
        sx={{
          position: 'fixed', zIndex: 7, top: Math.max(0, top) + GUEST_ASK_GAP, bottom: 'auto', left: 12, right: 12, boxSizing: 'border-box',
          display: 'flex', alignItems: 'center', gap: 0.75, py: 0.5, pl: 1.25, pr: 0.5, borderRadius: 3, border: `1.5px solid ${accent}`, bgcolor: bg, color: ink,
          boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
        }}>
        <Typography id="course-guest-ask-title" component="h2" sx={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, lineHeight: 1.25 }}>{GUEST_ASK_WORDS.title}</Typography>
        {/* (what the ask means for a guest, for a screen reader: on screen the course bar's guest line says it) */}
        <Box id="course-guest-ask-body" component="span" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{GUEST_ASK_WORDS.body}</Box>
        <Button ref={first} href={signInTo} variant="contained" disableElevation data-course-guest-signin="" sx={{ ...small, bgcolor: accent, color: bg, '&:hover': { bgcolor: accent }, '&:focus-visible': { outline: `3px solid ${ink}`, outlineOffset: 2 } }}>{GUEST_ASK_WORDS.signIn}</Button>
        <Button href={createTo} variant="outlined" data-course-guest-create="" aria-label={GUEST_ASK_WORDS.create} sx={{ ...small, color: ink, borderColor: accent, '&:hover': { borderColor: accent } }}>{GUEST_ASK_WORDS.createShort}</Button>
        <IconButton onClick={onGuest} aria-label={GUEST_ASK_WORDS.continue} title={GUEST_ASK_WORDS.continue} data-course-guest-continue=""
          sx={{ width: 44, height: 44, flexShrink: 0, color: ink, '&:focus-visible': { outline: `3px solid ${accent}` } }}>
          <CloseIcon aria-hidden="true" />
        </IconButton>
      </Box>
    )
  }
  if (slim) {
    // a short wide window: one strip under the bar and strip, the title and the three labeled choices in a row
    const strip = { ...button, minHeight: 44, py: 0.5, whiteSpace: 'nowrap' }
    return (
      <Box role="dialog" aria-labelledby="course-guest-ask-title" aria-describedby="course-guest-ask-body" data-course-guest-ask="" data-slim="" ref={card} onKeyDown={onKey} onFocus={onFocusIn}
        sx={{
          position: 'fixed', zIndex: 7, top: Math.max(0, top) + GUEST_ASK_GAP, bottom: 'auto', left: 12, right: 12, mx: 'auto', maxWidth: 880, boxSizing: 'border-box',
          display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: 2, rowGap: 1, py: 1.25, px: 2, borderRadius: 3, border: `1.5px solid ${accent}`, bgcolor: bg, color: ink,
          boxShadow: '0 12px 32px rgba(0,0,0,0.35)',
        }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flex: '1 1 260px', minWidth: 0 }}>
          <WorkspacePremiumOutlinedIcon aria-hidden="true" sx={{ fontSize: 26, color: accent, flexShrink: 0 }} />
          <Typography id="course-guest-ask-title" component="h2" sx={{ fontSize: 18, fontWeight: 700, lineHeight: 1.25 }}>{GUEST_ASK_WORDS.title}</Typography>
        </Box>
        {/* (what the ask means, for a screen reader: on screen the course bar's guest line says it) */}
        <Box id="course-guest-ask-body" component="span" sx={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>{`${GUEST_ASK_WORDS.body} ${GUEST_ASK_WORDS.guest}`}</Box>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <Button ref={first} href={signInTo} variant="contained" disableElevation data-course-guest-signin="" sx={{ ...strip, bgcolor: accent, color: bg, '&:hover': { bgcolor: accent }, '&:focus-visible': { outline: `3px solid ${ink}`, outlineOffset: 2 } }}>{GUEST_ASK_WORDS.signIn}</Button>
          <Button href={createTo} variant="outlined" data-course-guest-create="" sx={{ ...strip, color: ink, borderColor: accent, '&:hover': { borderColor: accent } }}>{GUEST_ASK_WORDS.create}</Button>
          <Button onClick={onGuest} variant="outlined" endIcon={<ArrowForwardRoundedIcon aria-hidden="true" />} data-course-guest-continue="" sx={{ ...strip, color: ink, borderColor: `${ink}66`, '&:hover': { borderColor: ink, bgcolor: 'rgba(255,255,255,0.06)' } }}>{GUEST_ASK_WORDS.continue}</Button>
        </Box>
      </Box>
    )
  }
  return (
    <Box role="dialog" aria-labelledby="course-guest-ask-title" aria-describedby="course-guest-ask-body" data-course-guest-ask="" ref={card} onKeyDown={onKey} onFocus={onFocusIn}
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
