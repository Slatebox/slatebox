import React, { useId, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import KeyIcon from '@mui/icons-material/Key'
import { NUDGE_COPY, ONE_CLICK_COPY, PHONE_TARGET_PX, swipeDismisses } from '../../api/common/guest-save.mjs'

// a drag starts once the finger has gone this far (px): a tap that wobbles stays a tap
const DRAG_START_PX = 8
// a touch's click can come a task or more after the finger lifts: a click this soon after a drag ends is the drag's (ms)
const SWALLOW_MS = 400
// read by screen readers, not drawn (the card's longer words)
const visuallyHidden = {
  position: 'absolute', width: 1, height: 1, p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0,
}

/**
 * The guest save card on a phone (phone-save-card, 2026-12-17; GuestSaveNudge draws it, with the same handlers and
 * funnel counts as the wide card): one short line (the slate's name), the one-step save (Continue with Google where
 * the server set it up, else Save with a passkey, else Save your work), a small More ways, and an X. The card's longer
 * words are its description for screen readers. Swipe it down or press X (or Escape) to put it away, as Not now does.
 *
 * Focus order: the save button, More ways, the passkey form when open, then the X. Every control is at least
 * PHONE_TARGET_PX each way. It slides in, and follows the finger as it is swiped, except where the person asked for
 * less motion.
 *
 * title, body: saveCardWords. google, passkey: the one-step ways here. asking: the passkey's email step is open
 * (form: its fields, from GuestSaveNudge). error: what went wrong, said as an alert. armed: takes presses
 * (SAVE_CARD_ARM_MS after it appears). data: the card's data- attributes (the same as the wide card's).
 */
export default function SaveCardPhone({
  title, body, google = false, passkey = false, asking = false, form = null, error = '', armed = false, data = {},
  onGoogle, onPasskey, onMore, onDismiss, onTouch, GoogleMark = null,
}) {
  const describedBy = useId()
  const drag = useRef(null)
  // when a drag last ended (ms): the click that follows it is not a press
  const swallow = useRef(0)
  const [offset, setOffset] = useState(0)
  const oneClick = google || passkey

  const down = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    swallow.current = 0
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moving: false }
  }
  const move = (event) => {
    const at = drag.current
    if (!at || at.id !== event.pointerId) return
    const dx = event.clientX - at.x
    const dy = event.clientY - at.y
    if (!at.moving) {
      if (Math.hypot(dx, dy) < DRAG_START_PX) return
      // only a drag downward moves the card; anything else is left alone
      if (dy <= 0 || Math.abs(dx) > dy) { drag.current = null; return }
      at.moving = true
      try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch { /* not capturable: still follows */ }
    }
    setOffset(Math.max(0, dy))
  }
  const up = (event) => {
    const at = drag.current
    drag.current = null
    if (!at?.moving || at.id !== event.pointerId) return
    swallow.current = Date.now()
    if (swipeDismisses({ dx: event.clientX - at.x, dy: event.clientY - at.y })) onDismiss?.()
    else setOffset(0)
  }
  const cancel = () => { drag.current = null; setOffset(0) }

  const target = { minHeight: PHONE_TARGET_PX, minWidth: PHONE_TARGET_PX }
  const primary = { ...target, textTransform: 'none', fontWeight: 600, flex: '1 1 auto', minWidth: 0, px: 1.5, whiteSpace: 'nowrap' }
  return <Paper elevation={6} role="region" aria-label={title} aria-describedby={describedBy} {...data} data-guest-save-phone=""
    onPointerEnter={onTouch} onFocus={onTouch}
    onKeyDown={(event) => { if (event.key === 'Escape') onDismiss?.() }}
    onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={cancel}
    onClickCapture={(event) => {
      if (!swallow.current) return
      const late = Date.now() - swallow.current
      swallow.current = 0
      if (late < SWALLOW_MS) { event.preventDefault(); event.stopPropagation() }
    }}
    style={offset ? { transform: `translateY(${offset}px)`, opacity: Math.max(0.3, 1 - offset / 160), animation: 'none' } : undefined}
    sx={{
      position: 'relative', width: 'calc(100vw - 32px)', maxWidth: 'min(100%, calc(100vw - 32px))', boxSizing: 'border-box',
      p: 1, pl: 1.5, borderRadius: 2, borderLeft: 4, borderColor: 'primary.main',
      // the card's own vertical drags are the swipe (the canvas page does not scroll under it)
      touchAction: 'none',
      pointerEvents: armed ? 'auto' : 'none',
      animation: 'sbSaveNudgeIn .22s ease-out',
      '@keyframes sbSaveNudgeIn': { from: { opacity: 0, transform: 'translateY(8px)' }, to: { opacity: 1, transform: 'none' } },
      '@media (prefers-reduced-motion: reduce)': { animation: 'none' },
    }}>
    <Typography component="h2" data-guest-save-line=""
      sx={{ fontSize: 15, fontWeight: 700, lineHeight: '24px', pr: `${PHONE_TARGET_PX}px`, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
      {title}
    </Typography>
    <Box component="span" id={describedBy} sx={visuallyHidden}>{body} {ONE_CLICK_COPY.footnote}</Box>
    <Box sx={{ display: 'flex', alignItems: 'center', gap: .5, mt: .5 }}>
      {google && <Button variant="outlined" color="inherit" data-guest-save-google="" startIcon={GoogleMark ? <GoogleMark /> : null}
        onClick={onGoogle} sx={{ ...primary, borderColor: 'divider', bgcolor: 'background.paper', '& .MuiButton-startIcon': { mr: .75 } }}>
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{ONE_CLICK_COPY.google}</Box>
      </Button>}
      {!google && passkey && !asking && <Button variant="contained" data-guest-save-passkey="" startIcon={<KeyIcon />} onClick={onPasskey} sx={primary}>
        <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{ONE_CLICK_COPY.passkey}</Box>
      </Button>}
      {!oneClick && <Button variant="contained" data-guest-save-nudge-save="" onClick={onMore} sx={primary}>{NUDGE_COPY.save}</Button>}
      {oneClick && <Button size="small" data-guest-save-nudge-save="" onClick={onMore}
        sx={{ ...target, flex: 'none', textTransform: 'none', fontSize: 13, px: 1, whiteSpace: 'nowrap' }}>{ONE_CLICK_COPY.more}</Button>}
    </Box>
    {passkey && !google && asking && <Box sx={{ mt: 1 }}>{form}</Box>}
    {error && <Typography variant="body2" color="error" role="alert" sx={{ mt: .5 }}>{error}</Typography>}
    <IconButton aria-label={ONE_CLICK_COPY.later} data-guest-save-nudge-later="" onClick={onDismiss}
      sx={{ position: 'absolute', top: 0, right: 0, width: PHONE_TARGET_PX, height: PHONE_TARGET_PX, color: 'text.secondary' }}>
      <CloseIcon fontSize="small" />
    </IconButton>
  </Paper>
}
