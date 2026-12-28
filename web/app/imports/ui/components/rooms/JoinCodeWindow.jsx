// The room's code, large, on the presenter's own screen, right after "Let people join" or "Show join card here". The join card
// itself is drawn on the slate beside its notes, often off the screen; nobody's view moves for it. It stays until they close it,
// press anywhere else or go on (RoomChrome.jsx). Loads with the room's chrome, never with the page.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import Paper from '@mui/material/Paper'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { qrSvg } from '../../../api/common/qr-svg.mjs'
import { shortLinkText } from '../../../api/common/rooms/layout.mjs'
import { EDGE, GAP, HEADING, LETTERS, codeWindowAt } from './join-code-place.mjs'

const visuallyHidden = { position: 'absolute', width: 1, height: 1, margin: -1, padding: 0, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }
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

/**
 * code, link: as rooms.open answers them. foot: what the presenter's bar takes of the window's foot. onUnlock: the room is locked,
 * and this unlocks it: no code then, nobody could join with it. under: the room panel lies over it, and the next Escape is the panel's.
 */
export default function JoinCodeWindow({ slate = null, code, link, presenting = false, foot = 0, zIndex, busy = false, under = false, onUnlock = null, onClose }) {
  // (four modules of white all round, as the standard asks: the window around it is dark in dark mode)
  const qr = useMemo(() => qrSvg(link, { border: 4 }), [link])
  const address = shortLinkText(String(link).split('#')[0])
  const [at, setAt] = useState(() => placeNow({ slate, presenting, foot }))
  const paper = useRef(null)
  const now = useRef(null)
  // (whoever types elsewhere meanwhile keeps the keyboard there)
  const closeByKey = () => onClose({ keyboard: Boolean(paper.current?.contains(document.activeElement)) })
  now.current = { onClose, closeByKey, under }
  // Said once the window is there: a presentation takes no focus away for it, so a screen reader hears of it this way.
  const [said, setSaid] = useState('')
  useEffect(() => {
    const timer = setTimeout(() => setSaid(presenting ? (onUnlock ? 'This room is locked' : 'Join code shown') : ''), 100)
    return () => clearTimeout(timer)
  }, [presenting, Boolean(onUnlock)])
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
      if (event.key !== 'Escape' || now.current.under) return
      // This Escape closes the code only, not the presentation under it.
      event.preventDefault()
      event.stopImmediatePropagation()
      now.current.closeByKey()
    }
    const onPress = (event) => { if (!paper.current?.contains(event.target)) now.current.onClose() }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener('pointerdown', onPress, true)
    return () => { window.removeEventListener('keydown', onKey, true); window.removeEventListener('pointerdown', onPress, true) }
  }, [])
  return createPortal(<Paper ref={paper} role="dialog" aria-label="Join by phone" tabIndex={-1} data-join-code-window="" elevation={12}
    style={{ left: at.left, top: at.top, width: at.width, height: onUnlock ? 'auto' : at.height }}
    sx={{ position: 'fixed', zIndex, boxSizing: 'border-box', px: `${EDGE}px`, py: '16px', borderRadius: 3, display: 'flex', flexDirection: 'column', alignItems: 'center', overflow: 'hidden', outline: 'none' }}>
    <Box sx={{ display: 'flex', alignItems: 'center', width: '100%', height: HEADING, mb: `${GAP}px`, flex: 'none' }}>
      <Typography component="h2" noWrap sx={{ flex: 1, fontWeight: 800, fontSize: 20 }}>Join by phone</Typography>
      <IconButton edge="end" aria-label="Close the code" onClick={closeByKey}><CloseIcon /></IconButton>
    </Box>
    <span role="status" style={visuallyHidden}>{said}</span>
    {/* (the button goes once the room is open: the keyboard stays in the window) */}
    {onUnlock && <Box data-join-code-locked="" sx={{ width: '100%', pb: 1 }}>
      <Typography sx={{ mb: 2 }}>This room is locked. Nobody new can join.</Typography>
      <Button variant="contained" disabled={busy} onClick={() => { paper.current?.focus({ preventScroll: true }); onUnlock() }}>Unlock the room</Button>
    </Box>}
    {!onUnlock && <Box component="svg" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={`QR code to join by phone. Or type the code ${code}.`}
      sx={{ width: at.qr, height: at.qr, flex: 'none', background: '#fff', borderRadius: 1, shapeRendering: 'crispEdges' }}>
      <path d={qr.path} fill="#000" />
    </Box>}
    {!onUnlock && <Box sx={{ flex: 'none', height: LETTERS, mt: `${GAP}px`, width: '100%', textAlign: 'center' }}>
      <Typography noWrap sx={{ fontSize: 40, lineHeight: '48px', fontWeight: 800, letterSpacing: 2 }}>{code}</Typography>
      {/* (a server's own long address is written smaller, so that it stays on its line) */}
      <Typography variant="body2" color="text.secondary" sx={{ lineHeight: '20px', overflowWrap: 'anywhere' }}>Scan the code, or go to<br />
        <span style={{ fontSize: Math.max(10, Math.min(14, (1.85 * at.qr) / address.length)) }}>{address}</span></Typography>
    </Box>}
  </Paper>, document.body)
}
