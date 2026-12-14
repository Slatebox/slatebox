// A library item's slate, live (infographics-as-native-slates spec §2.2, B1): the item's own notes, groups, lines and
// pictures drawn by the engine on a real canvas, read-only, that anyone can drag to move around and scroll or pinch to
// zoom. It replaces the still picture for every item whose content is a slate (a slate, a presentation, an infographic
// slate), on the item page and in its full view (/library/<slug>/slate).
//
// Mounted the way the presenter and the stills mount a slate (livePresenter.mjs mountLiveDeck: the slate's own faces
// loaded first, the notes centered as the canvas centers them; slateboxjs/boards/still: the engine's Slate, read-only,
// its boards drawn by the one renderer), with what neither wants: pan and zoom stay on. The engine is read-only
// (events.isReadOnly: no note moves, opens or takes words, and a drag anywhere pans, PanZoom's view-only mouse). Nothing in it takes keyboard focus: the page's own controls keep the keys.
// Nothing is saved and no slate document is made: the id is made up (librarySlateModel.mjs viewerSlate).
import React, { useEffect, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { LIVE_SLATE_WORDS, liveSlateTakesTouches, viewerSlate } from './librarySlateModel.mjs'
import { loadSlateFaces } from '../presentations/slateFaces.mjs'
import { PlayLoading } from '../SlateLoading'
import { composeCamera } from '../../common/gpuCamera.mjs'
import { frameRegion } from './previewFrame.mjs'

/** Every focusable thing the engine drew, out of the tab order (a focused note would scroll the page under the canvas). */
function unfocusable(root) {
  root.querySelectorAll('[tabindex], a[href], foreignObject [contenteditable]').forEach((el) => {
    el.setAttribute('tabindex', '-1')
    if (el.getAttribute('contenteditable') === 'true') el.setAttribute('contenteditable', 'false')
  })
}

/**
 * itemId   the library item (the canvas's made-up id, and data-library-live-slate)
 * content  the version's content ({ kind, slate, deck? })
 * title    the item's title (the canvas's name, for a screen reader)
 * height   the box's height (a number, a CSS length, or MUI breakpoints); `fill` takes the parent's whole box instead
 * loadingLabel  what a screen reader hears while it draws (playLoading.mjs loadingLabel: "Loading infographic")
 * frame    note ids to open on (previewFrame.mjs firstStepNotes: a presentation's first step) instead of the whole slate
 */
export default function LibraryLiveSlate({ itemId, content, title = '', height = 480, fill = false, label = '', loadingLabel = 'Loading slate', frame = null }) {
  const hostRef = useRef(null)
  const [state, setState] = useState('drawing')
  // On a phone the box on the item page lets the page scroll past it (liveSlateTakesTouches); its full view pans.
  const [takesTouches] = useState(() => liveSlateTakesTouches({ fill, coarse: Boolean(typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) }))

  useEffect(() => {
    const host = hostRef.current
    const json = viewerSlate(content, { key: itemId, title })
    if (!host) return undefined
    if (!json) { setState('empty'); return undefined }
    let alive = true
    let slate = null
    let watch = null
    let gpu = null
    const doc = host.ownerDocument
    const canvas = doc.createElement('div')
    canvas.id = `sb-library-live-${Math.random().toString(36).slice(2, 10)}`
    Object.assign(canvas.style, { position: 'absolute', inset: '0' })
    host.appendChild(canvas)
    setState('drawing')
    ;(async () => {
      const [{ Slate }, { drawSlateBoards }] = await Promise.all([import('slateboxjs'), import('../workshop/boardRender')])
      if (!alive) return
      await loadSlateFaces(json, { doc })
      if (!alive) return
      slate = new Slate(canvas, {
        name: json.options.name || title || 'Slate',
        // the keyboard and every editing tool off; the camera on
        enabled: false, showMultiSelect: false, showUndoRedo: false, showbirdsEye: false, showZoom: Boolean(fill),
        viewPort: { showCoordinates: false, allowDrag: true }, panZoom: { enabled: true },
        // read-only: no note moves, opens, resizes or takes words; a drag anywhere pans (the engine's view-only mouse)
        events: { isReadOnly: () => true },
      })
      // View-only: the engine's own live region says editor words ("Node added: …" for every note as the slate loads),
      // which a reader of a library page should never hear (corpus audit 2026-12-08, #11; the presenter silences it
      // the same way in learn mode, livePresenter.mjs). The region's label says what the slate is.
      for (const engine of [slate, slate?.v2]) if (engine && typeof engine.announce === 'function') engine.announce = () => {}
      // the camera moves as one composited layer (gpuCamera.mjs): a pan or a zoom moves the picture on the GPU and the
      // slate is drawn again once it settles. Before the slate loads (it moves the <svg> into its layer).
      gpu = await composeCamera(slate, { storage: () => doc.defaultView?.localStorage })
      if (!alive) { gpu?.destroy(); gpu = null; return }
      const { creative: _creative, boards: _boards, ...notesOnly } = json
      await slate.loadJSON(notesOnly, false, true)
      // the slate's smart components as their boards, drawn by the one renderer (boardRender.js), view-only
      try { await drawSlateBoards(slate, json, {}) } catch (error) { console.warn('A board on this slate could not be drawn.', error) } // eslint-disable-line no-console
      try { slate.enablePanZoom?.() } catch { /* on already */ }
      try { await slate.loadAllFonts?.() } catch { /* fonts are a nicety */ }
      if (!alive) return
      slate.nodes?.allNodes?.forEach((node) => { try { node.centerText?.() } catch { /* a note without words */ } })
      // the frame asked for (a presentation's first step), as large as the box allows; else the whole slate
      const show = () => {
        const notes = (slate?.nodes?.allNodes || []).map((node) => {
          const o = node.options || {}
          return { id: o.id, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height }
        })
        const region = frame ? frameRegion(notes, frame, { width: host.clientWidth, height: host.clientHeight }) : null
        if (region && slate?.fitToWidth) slate.fitToWidth(region, 0, 8)
        else slate?.fitToContent?.()
      }
      show()
      unfocusable(canvas)
      // the engine behind the view, for checks that read the notes as drawn (never enumerable)
      Object.defineProperty(host, 'sbLiveSlate', { value: slate, configurable: true })
      // a new box size (the window, the page's columns) frames it again
      if (typeof ResizeObserver !== 'undefined') {
        let raf = 0
        let first = true
        watch = new ResizeObserver(() => {
          if (first) { first = false; return }
          cancelAnimationFrame(raf)
          raf = requestAnimationFrame(() => { try { slate?.resize?.(); show() } catch { /* gone */ } })
        })
        watch.observe(host)
      }
      setState('ready')
    })().catch((error) => {
      console.error('The library slate could not be drawn:', error) // eslint-disable-line no-console
      if (alive) setState('failed')
    })
    return () => {
      alive = false
      watch?.disconnect()
      try { gpu?.destroy() } catch { /* gone */ }
      try { slate?.destroy?.() } catch { /* gone */ }
      canvas.remove()
      delete host.sbLiveSlate
    }
  }, [itemId, content])

  return (
    <Box
      role="region"
      aria-label={`${label || `${LIVE_SLATE_WORDS.label}: ${title}`}. ${takesTouches ? LIVE_SLATE_WORDS.readOnly : LIVE_SLATE_WORDS.touch}`}
      data-library-live-slate={itemId}
      data-state={state}
      sx={{
        position: 'relative', overflow: 'hidden', touchAction: takesTouches ? 'none' : 'pan-y pinch-zoom', cursor: state === 'ready' && takesTouches ? 'grab' : 'default',
        ...(fill ? { position: 'absolute', inset: 0 } : { height, borderRadius: 1.5, border: 1, borderColor: 'divider' }),
        bgcolor: 'background.default',
      }}
    >
      <Box ref={hostRef} data-takes-touches={takesTouches ? 'true' : 'false'} sx={{ position: 'absolute', inset: 0, ...(!takesTouches && { pointerEvents: 'none' }) }} />
      {/* while it draws: the Slatebox mark in the middle of the box, its words for a screen reader */}
      {state === 'drawing' && <PlayLoading label={loadingLabel} fixed={false} size={fill ? 96 : 72} />}
      {(state === 'failed' || state === 'empty') && (
        <Typography
          variant="caption"
          role="status"
          sx={{
            color: "text.secondary",
            position: 'absolute',
            inset: 0,
            display: 'grid',
            placeItems: 'center',
            px: 2,
            textAlign: 'center',
            pointerEvents: 'none'
          }}>
          {state === 'failed' ? LIVE_SLATE_WORDS.failed : LIVE_SLATE_WORDS.empty}
        </Typography>
      )}
    </Box>
  );
}
