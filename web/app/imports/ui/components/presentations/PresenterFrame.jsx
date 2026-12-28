import React, { useEffect, useRef, useState } from 'react'
import Dialog from '@mui/material/Dialog'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Typography from '@mui/material/Typography'
import CloseIcon from '@mui/icons-material/Close'
import { useSetAtom } from 'jotai'
import useCanvasTheme from '../../common/useCanvasTheme'
import { presentersOnScreen } from '../../jotai/atoms'
import { CANVAS, canvasMode } from '../../common/canvasTheme.mjs'
import { plainBackground } from '../../../api/common/svg-values.mjs'

/**
 * The presenter's frame: the whole screen. It asks the browser for full screen (the Fullscreen
 * API, on the page so the presenter's own menus stay visible) and, where that is refused (an
 * embed without permission, a browser that says no), it still fills the viewport. Escape exits,
 * and so does the Exit button. Leaving the browser's full screen (its own Escape) exits too,
 * unless `keepOutOfFullScreen`: a live presentation is not ended for everyone because this one
 * screen left full screen; it stays open in the page until it is ended or left.
 * `escapeExits` false: Escape does not exit (ending a live presentation for everyone takes its
 * button, not a second press of the key that left full screen).
 */
// The frame and its area never scroll: overflow hidden can still be scrolled by a focus, a
// scrollIntoView or the browser's scroll anchoring (a popover opening once scrolled the deck up and
// left the bottom of the window blank); clip cannot.
const UNSCROLLABLE = { overflow: 'hidden', '@supports (overflow: clip)': { overflow: 'clip' } }
// The room sees this screen: the canvas behind the frame (faint notes only its owner may read, side panels) never shows
// through, also where the slate's own background is see-through. That background lies on a solid one.
const covering = (surface) => ({
  bgcolor: surface ? '#ffffff' : 'background.default', isolation: 'isolate',
  ...(surface && { '&::before': { content: '""', position: 'absolute', inset: 0, zIndex: -1, background: surface } }),
})

/** Told when leaving the browser's full screen would end the presentation: whatever is open over the stage may take it. */
export const PRESENTER_ESCAPE = 'slatebox:presenter-escape'

export default function PresenterFrame({ open, label = 'Presentation', title, status, exitLabel = 'Exit presentation', onExit,
  keepOutOfFullScreen = false, escapeExits = true, background, error, immersive = false, ownInk = false, children }) {
  const exit = useRef(onExit)
  exit.current = onExit
  // The slate is shown as it is on its canvas: a background nobody chose is the dark canvas in dark
  // mode, and the drawing's ink is lifted to read on it (canvasTheme.mjs).
  // A styled deck (immersive) keeps its own style's backdrop and ink in both modes: no theming. Neither has a
  // talk on the live stage without a style (ownInk): its ground is the slate's own.
  const [stage, setStage] = useState(null)
  const mode = useCanvasTheme(() => (immersive ? null : stage), () => background, [stage, background, immersive])
  const surface = !immersive && canvasMode(ownInk ? 'light' : mode, background) === 'dark' ? CANVAS.dark.background : plainBackground(background)
  // While this frame is open the app's own notes (ProNudge) keep off the stage.
  const setPresenters = useSetAtom(presentersOnScreen)
  useEffect(() => {
    if (!open) return undefined
    setPresenters((count) => count + 1)
    return () => setPresenters((count) => Math.max(0, count - 1))
  }, [open])
  useEffect(() => {
    if (!open) return undefined
    let entered = false
    let done = false
    const root = document.documentElement
    if (root.requestFullscreen && !document.fullscreenElement) {
      root.requestFullscreen({ navigationUI: 'hide' }).then(() => {
        entered = true
        // Closed before the browser granted it: leave the full screen this frame asked for.
        if (done && document.fullscreenElement === root) document.exitFullscreen().catch(() => {})
      }, () => {})
    }
    // The browser's own way out of full screen (Escape, its button) ends the presentation too.
    const changed = () => {
      if (entered && !document.fullscreenElement && !done && !keepOutOfFullScreen) {
        // a panel over the stage closes first (the browser keeps that key to itself in full screen)
        if (!document.dispatchEvent(new CustomEvent(PRESENTER_ESCAPE, { cancelable: true }))) { entered = false; return }
        done = true
        exit.current?.()
      }
    }
    document.addEventListener('fullscreenchange', changed)
    return () => {
      done = true
      document.removeEventListener('fullscreenchange', changed)
      // Only the full screen this frame entered is left; one the page was already in stays.
      if (entered && document.fullscreenElement === root) document.exitFullscreen().catch(() => {})
    }
  }, [open, keepOutOfFullScreen])

  return <Dialog fullScreen open={Boolean(open)} disableEscapeKeyDown={!escapeExits} onClose={() => onExit?.()}
    slotProps={{ paper: { 'aria-label': label, sx: { ...covering(surface), display: 'flex', flexDirection: 'column', ...UNSCROLLABLE, ...(immersive && (status ? { '--sb-caption-top': '56px' } : { '--sb-caption-sides': '112px' })) } } }}>
    {/* (--sb-caption-*: where a step's words keep clear of the floating bar, presenterBar.mjs CAPTION_BY_CLOSE) */}
    {/* A styled deck is full bleed: the bar floats over its corner (the slate's name stays for a
        screen reader), so the deck's own colour fills the screen. */}
    <Box component="header" className={`sb-presenter-bar${immersive ? ' sb-presenter-bar-immersive' : ''}`} sx={immersive ? {
      position: 'absolute', top: { xs: 8, sm: 'var(--sb-stage-top, 12px)' }, right: { xs: 8, sm: 'var(--sb-stage-right, 12px)' }, zIndex: 20, display: 'flex', alignItems: 'center', gap: 1,
      pl: status ? 1.5 : 0.5, pr: 0.5, minHeight: 36, borderRadius: '999px', bgcolor: 'rgba(0,0,0,.42)', color: '#fff', backdropFilter: 'blur(10px)',
    } : { display: 'flex', alignItems: 'center', gap: 1, px: { xs: 1, sm: 2 }, minHeight: 48,
      bgcolor: 'shell.main', color: '#fff', flex: '0 0 auto', minWidth: 0 }}>
      {/* On a phone the status (which viewpoint) wins over the slate's name. */}
      <Typography component="h2" noWrap sx={immersive ? { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)' } : { fontWeight: 700, fontSize: 16, minWidth: 0, flex: '0 1 auto',
        display: status ? { xs: 'none', sm: 'block' } : 'block' }}>{title}</Typography>
      {status && <Typography role="status" noWrap variant="body2" sx={{ opacity: .85, minWidth: 0, flex: '1 1 auto' }}>{status}</Typography>}
      {!immersive && <Box sx={{ flex: status ? '0 0 auto' : '1 1 auto' }} />}
      <Button color="inherit" size="small" aria-label={exitLabel} startIcon={<CloseIcon />} onClick={() => onExit?.()}
        sx={{ flex: '0 0 auto', minWidth: 0, borderRadius: immersive ? '999px' : undefined, '& .MuiButton-startIcon': { mr: immersive ? 0 : { xs: 0, sm: 1 } }, '&:focus-visible': { outline: '2px solid currentColor', outlineOffset: '1px' } }}>
        <Box component="span" sx={{ display: immersive ? 'none' : { xs: status ? 'none' : 'inline', sm: 'inline' } }}>{exitLabel}</Box>
      </Button>
    </Box>
    {error && <Typography role="alert" variant="body2" sx={{ px: 2, py: .5, bgcolor: 'error.main', color: 'error.contrastText' }}>{error}</Typography>}
    <Box component="main" ref={ownInk ? null : setStage} sx={{ position: 'relative', flex: '1 1 auto', minHeight: 0, ...UNSCROLLABLE }}>
      {children}
    </Box>
  </Dialog>
}
