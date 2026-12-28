// The room's code, large, on the presenter's own screen, right after "Let people join" or "Show join card here". The join card
// itself is drawn on the slate beside its notes, often off the screen; nobody's view moves for it. It stays until they close it,
// press anywhere else or go on (RoomChrome.jsx). Loads with the room's chrome, never with the page.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { qrSvg } from '../../../api/common/qr-svg.mjs'
import { shortLinkText } from '../../../api/common/rooms/layout.mjs'
import { EDGE, WORDS, codeWindowAt } from './join-code-place.mjs'

const PRESENTER_HEAD = 48 // PresenterFrame's own bar

/** Where the notes are on this screen now. */
function notesOnScreen(v2) {
  try {
    const from = v2.worldToClient({ x: 0, y: 0 }), zoom = (v2.worldToClient({ x: 100, y: 0 }).x - from.x) / 100
    return v2.getAllNodes().map(({ options: { x, y, width, height } }) => ({
      left: from.x + x * zoom, top: from.y + y * zoom, right: from.x + (x + width) * zoom, bottom: from.y + (y + height) * zoom,
    }))
  } catch { return [] }
}

function placeNow({ slate, presenting, foot }) {
  const screen = { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight }
  if (presenting) return codeWindowAt({ screen, canvas: { ...screen, top: PRESENTER_HEAD, bottom: screen.bottom - foot }, presenting })
  const canvas = document.getElementById('slateCanvas')?.getBoundingClientRect()
  return codeWindowAt({ screen, canvas, notes: slate?.v2 ? notesOnScreen(slate.v2) : [] })
}

/** code, link: as rooms.open answers them. foot: what the presenter's bar takes of the window's foot. */
export default function JoinCodeWindow({ slate = null, code, link, presenting = false, foot = 0, zIndex, onClose }) {
  const qr = useMemo(() => qrSvg(link), [link])
  const [at, setAt] = useState(() => placeNow({ slate, presenting, foot }))
  const paper = useRef(null)
  const close = useRef(onClose)
  close.current = onClose
  // The browser window, or the canvas in it, gets another size (the chat opens beside it): placed again.
  useLayoutEffect(() => {
    const place = () => setAt(placeNow({ slate, presenting, foot }))
    place()
    window.addEventListener('resize', place)
    const canvas = document.getElementById('slateCanvas')
    const watch = canvas && typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null
    watch?.observe(canvas)
    return () => { window.removeEventListener('resize', place); watch?.disconnect() }
  }, [slate, presenting, foot])
  useEffect(() => {
    // (whoever is typing meanwhile goes on typing)
    if (!presenting && !document.activeElement?.closest?.('input, textarea, [contenteditable="true"]')) paper.current?.focus({ preventScroll: true })
    const onKey = (event) => {
      if (event.key !== 'Escape') return
      // This Escape closes the code only, not the presentation under it.
      event.preventDefault()
      event.stopImmediatePropagation()
      close.current()
    }
    const onPress = (event) => { if (!paper.current?.contains(event.target)) close.current() }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPress, true)
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onPress, true) }
  }, [])
  return createPortal(<Paper ref={paper} role="dialog" aria-label="Join by phone" tabIndex={-1} data-join-code-window="" elevation={12}
    style={{ left: at.left, top: at.top, width: at.width, height: at.height }}
    sx={{ position: 'fixed', zIndex, boxSizing: 'border-box', px: `${EDGE}px`, py: '16px', borderRadius: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', overflow: 'hidden', outline: 'none' }}>
    <Box sx={{ display: 'flex', alignItems: 'center', width: '100%', height: 40, mb: 1, flex: 'none' }}>
      <Typography component="h2" noWrap sx={{ flex: 1, fontWeight: 800, fontSize: 20 }}>Join by phone</Typography>
      <IconButton edge="end" aria-label="Close the code" onClick={onClose}><CloseIcon /></IconButton>
    </Box>
    <Box component="svg" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={`QR code to join by phone. Or type the code ${code}.`}
      sx={{ width: at.qr, height: at.qr, flex: 'none', background: '#fff', borderRadius: 1, shapeRendering: 'crispEdges' }}>
      <path d={qr.path} fill="#000" />
    </Box>
    <Box sx={{ flex: 'none', height: WORDS - 16 - 40 - 8 - 16, width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end' }}>
      <Typography noWrap sx={{ fontSize: 40, lineHeight: '48px', fontWeight: 800, letterSpacing: 2 }}>{code}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ lineHeight: '20px', maxHeight: 40, textAlign: 'center', overflowWrap: 'anywhere' }}>Scan the code, or go to {shortLinkText(String(link).split('#')[0])}</Typography>
    </Box>
  </Paper>, document.body)
}
