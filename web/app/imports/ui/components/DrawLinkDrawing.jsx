/* eslint-disable new-cap */
// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The drawing on /draw (pages/DrawLink.jsx), loaded after the page itself: the engine, and the module that turns the
// link's text into a slate.
import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { Slatebox } from 'slateboxjs'
import '../../api/client/stickyShape'
import useCanvasTheme from '../common/useCanvasTheme'
import { CANVAS } from '../common/canvasTheme.mjs'
import { followWebLink } from '../../api/common/web-link.mjs'
import { browserPause } from '../../api/client/boot-slices.mjs'
import { loadSlateInSlices } from '../../api/client/slate-load-slices.mjs'

export { slateOfDrawInTurns } from '../../api/common/draw-link/slate.mjs'

const CONTAINER = 'draw-link-canvas'

/** The drawing itself: pan and zoom, nothing to change. onPress: a note was pressed (not dragged). */
export default function DrawLinkDrawing({ slate, onPress, label }) {
  const press = useRef(onPress)
  press.current = onPress
  const box = useRef(null)
  const [state, setState] = useState('drawing')
  // in dark mode the drawing is shown as its slate will be. The engine's own element is the one to mark: it paints the
  // canvas, so marked one further out the lines turned pale for a dark canvas and stayed on a white one
  const mode = useCanvasTheme(() => document.getElementById(CONTAINER), () => undefined)
  useEffect(() => {
    let live = true
    let drawn = null
    let watch = null
    const fit = () => { try { drawn?.controller?.scaleToFitAndCenter?.() } catch { /* gone */ } }
    ;(async () => {
      try {
        await document.fonts?.load?.('20px Manrope').catch(() => {})
        if (!live) return
        const made = await new Slatebox.slate({
          container: CONTAINER,
          containerStyle: { backgroundColor: '#ffffff' },
          viewPort: { allowDrag: true, useInertiaScrolling: false, showGrid: false, snapToObjects: false },
          name: slate.options.name,
          mediaPlayback: false,
          showbirdsEye: false, showLocks: false, showMultiSelect: false, showUndoRedo: false, showZoom: false, showAddNodes: false,
          allowCollaboration: false,
          autoResizeNodesBasedOnText: false,
          // view-only: a drag anywhere, with a mouse too, pans (the engine's view-only mouse)
        }, { onInitCollaboration: async () => null, onCanvasClicked: () => {}, isReadOnly: () => true, onFollowLink: (link) => followWebLink(link) }).init()
        if (!live) { made.destroy?.(); return }
        drawn = made
        // a few notes at a time, as the canvas loads a slate: in one task a phone could not answer a tap for 0.4 s
        const turn = browserPause(window)
        const pause = turn && (() => turn().then(() => { if (!live) throw new Error('closed') }))
        await pause?.()
        await loadSlateInSlices(drawn, slate, { pause, now: () => performance.now() })
        if (!live) return
        // a picture until it is kept: the notes are locked, the view still pans and zooms
        drawn.disable(true)
        fit()
        setState('drawn')
        let width = box.current?.clientWidth
        watch = new ResizeObserver(() => {
          if (!box.current || Math.abs(box.current.clientWidth - width) < 2) return
          width = box.current.clientWidth
          fit()
        })
        watch.observe(box.current)
      } catch (error) {
        if (!live) return
        console.error('This diagram did not draw', error)
        setState('failed')
      }
    })()
    return () => {
      live = false
      watch?.disconnect()
      try { drawn?.destroy?.() } catch { /* already gone */ }
      const el = document.getElementById(CONTAINER)
      if (el) el.innerHTML = ''
    }
  }, [slate])
  // A press that did not move, on a note: they want to change it. A drag moves the view.
  const from = useRef(null)
  const down = (event) => { from.current = event.isPrimary ? { x: event.clientX, y: event.clientY } : null }
  const up = (event) => {
    const start = from.current
    from.current = null
    if (!start || Math.hypot(event.clientX - start.x, event.clientY - start.y) > 5) return
    if (document.elementsFromPoint(event.clientX, event.clientY).some((el) => box.current.contains(el) && el.closest('[data-node-id]'))) press.current()
  }
  return (
    <Box ref={box} data-testid="draw-link-drawing" data-state={state} role="img" aria-label={label}
      onPointerDownCapture={down} onPointerUpCapture={up}
      sx={{ position: 'absolute', inset: 0, backgroundColor: CANVAS[mode].background, overflow: 'hidden' }}>
      {/* hidden until it is whole and framed */}
      <Box id={CONTAINER} sx={{ width: '100%', height: '100%', visibility: state === 'drawn' ? 'visible' : 'hidden' }} />
      {state === 'failed' && <Typography role="alert" sx={{ position: 'absolute', top: 24, left: 24, color: CANVAS[mode].ink }}>This diagram could not be drawn here. Reload the page to try again.</Typography>}
    </Box>
  )
}
