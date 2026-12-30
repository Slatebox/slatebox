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
import React, { useEffect, useReducer, useRef, useState } from 'react'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import { LIVE_SLATE_SLICE, LIVE_SLATE_WORDS, liveSlateHint, liveSlateTakesTouches, viewerSlate } from './librarySlateModel.mjs'
import { loadSlateFaces } from '../presentations/slateFaces.mjs'
import { PlayLoading } from '../SlateLoading'
import { composeCamera } from '../../common/gpuCamera.mjs'
import { frameRegion, slateInSight } from './previewFrame.mjs'
import { openingStep, stepOutline } from './pictureStep.mjs'
import { openOnRegion } from '../../../api/common/open-on.mjs'
import { isPhoneView } from '../../../api/common/workshop-phone-view.mjs'
import { loadSlateInSlices } from '../../../api/client/slate-load-slices.mjs'
import { followWebLink } from '../../../api/common/web-link.mjs'
import { browserPause, runInSlices } from '../../../api/client/boot-slices.mjs'
import { over } from '../../../api/client/canvas-reserve.mjs'

const UNSEEN = { position: 'absolute', width: '1px', height: '1px', p: 0, m: '-1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 }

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
export default function LibraryLiveSlate({ itemId, content, title = '', height = 480, fill = false, label = '', loadingLabel = 'Loading slate', frame: openOn = null }) {
  const hostRef = useRef(null)
  const [state, setState] = useState('drawing')
  const [round, redraw] = useReducer((n) => n + 1, 0)
  // On a phone the box on the item page lets the page scroll past it (liveSlateTakesTouches); its full view pans.
  const [takesTouches] = useState(() => liveSlateTakesTouches({ fill, coarse: Boolean(typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches) }))

  useEffect(() => {
    const host = hostRef.current
    // on the item page a presentation whose steps lie on each other shows one of them; its full view keeps the whole slate
    const step = fill ? null : openingStep(content)
    const frame = step?.ids ?? openOn
    const json = viewerSlate(step ? { ...content, slate: step.slate } : content, { key: itemId, title })
    if (!host) return undefined
    if (!json) { setState('empty'); return undefined }
    const placesOf = (nodes) => nodes.map(({ options: o = {} }) => ({ id: o.id, x: o.x ?? o.xPos, y: o.y ?? o.yPos, width: o.width, height: o.height }))
    // the frame asked for (a presentation's first step) or the page a phone opens on (open-on.mjs: a slate that names one
    // shows it in a box as narrow as a phone), as large as the box allows; null: the whole slate
    const regionOf = (nodes) => {
      const notes = placesOf(nodes)
      const page = isPhoneView(host.clientWidth) && openOnRegion(json) ? [json.options.openOn] : null
      return frame ? frameRegion(notes, frame, { width: host.clientWidth, height: host.clientHeight })
        : page && frameRegion(notes, page, { width: host.clientWidth, height: host.clientHeight })
    }
    // where nobody can move around in it (a phone's item page), only what is in sight is drawn: the rest of the slate's
    // notes, every other step's, would be made for nobody. Full view and a mouse have the whole slate.
    const inSight = () => (takesTouches ? json : slateInSight(json, regionOf(json.nodes)))
    const sight = inSight()
    // a phone turned, while it draws or later: something comes into sight that is not drawn
    const cameIntoSight = () => {
      const here = new Set(sight.nodes.map((node) => node.options.id))
      return sight !== json && inSight().nodes.some((node) => !here.has(node.options.id))
    }
    let alive = true
    let slate = null
    let watch = null
    let gpu = null
    const doc = host.ownerDocument
    const canvas = doc.createElement('div')
    canvas.id = `sb-library-live-${Math.random().toString(36).slice(2, 10)}`
    // hidden while it draws in slices (laid out, so the engine measures its notes): the page shows the slate once, framed,
    // as the one-task load showed it, never a half-drawn slate at 100% between slices (a larger paint than the framed one)
    Object.assign(canvas.style, { position: 'absolute', inset: '0', visibility: 'hidden' })
    host.appendChild(canvas)
    setState('drawing')
    ;(async () => {
      const [{ Slate }, { drawSlateBoards }] = await Promise.all([import('slateboxjs'), import('../workshop/boardRender'), import('../../../api/client/stickyShape')])
      if (!alive) return
      await loadSlateFaces(sight, { doc })
      if (!alive) return
      const how = {
        name: sight.options.name || title || 'Slate',
        // the keyboard and every editing tool off; the camera on
        enabled: false, showMultiSelect: false, showUndoRedo: false, showbirdsEye: false, showZoom: Boolean(fill),
        viewPort: { showCoordinates: false, allowDrag: true }, panZoom: { enabled: true },
        // read-only: no note moves, opens, resizes or takes words; a drag anywhere pans (the engine's view-only mouse)
        events: { isReadOnly: () => true },
      }
      how.events.onFollowLink = (link) => followWebLink(link)
      slate = new Slate(canvas, how)
      // View-only: the engine's own live region says editor words ("Node added: …" for every note as the slate loads),
      // which a reader of a library page should never hear (corpus audit 2026-12-08, #11; the presenter silences it
      // the same way in learn mode, livePresenter.mjs). The region's label says what the slate is.
      for (const engine of [slate, slate?.v2]) if (engine && typeof engine.announce === 'function') engine.announce = () => {}
      // the camera moves as one composited layer (gpuCamera.mjs): a pan or a zoom moves the picture on the GPU and the
      // slate is drawn again once it settles. Before the slate loads (it moves the <svg> into its layer).
      gpu = await composeCamera(slate, { storage: () => doc.defaultView?.localStorage })
      if (!alive) { gpu?.destroy(); gpu = null; return }
      const { creative: _creative, boards: _boards, ...notesOnly } = sight
      // a few notes at a time, the page getting the thread back between slices (slate-load-slices.mjs, as the canvas
      // loads a slate): one loadJSON was a 0.73 s task on a phone (4x) for a 30-note deck, the longest of the item
      // page's start (boot TBT, 2026-12-14). The camera is left alone: show() frames the slate once it is in.
      // a box closed between slices stops its load there: no piece lands on a destroyed slate (each one a failed draw)
      const turn = browserPause(doc.defaultView)
      const pause = turn && (() => turn().then(() => { if (!alive) throw new Error('closed') }))
      const now = () => doc.defaultView?.performance?.now?.() ?? Date.now()
      await loadSlateInSlices(slate, notesOnly, { pause, now, budget: LIVE_SLATE_SLICE.ms, fit: false })
      if (!alive) return
      // the slate's smart components as their boards, drawn by the one renderer (boardRender.js), view-only
      try { await drawSlateBoards(slate, sight, {}) } catch (error) { console.warn('A board on this slate could not be drawn.', error) } // eslint-disable-line no-console
      try { slate.enablePanZoom?.() } catch { /* on already */ }
      try { await slate.loadAllFonts?.() } catch { /* fonts are a nicety */ }
      if (!alive) return
      // each note's words placed again in their loaded faces, a few notes a slice (60 ms in one task for a 30-note deck)
      const recenter = (slate.nodes?.allNodes || []).map((node) => () => { try { node.centerText?.() } catch { /* a note without words */ } })
      await runInSlices(recenter, () => {}, { pause, now, budget: LIVE_SLATE_SLICE.ms, hidden: () => Boolean(doc.hidden) })
      if (!alive) return
      if (cameIntoSight()) { redraw(); return }
      const fitWhole = slate.fitToContent?.bind(slate)
      // in the full view the zoom control stands on the canvas: the whole slate ends above it (on a phone it is a slim
      // column at the right edge), here and when somebody presses its Fit
      const wholeAbove = (nodes) => {
        const control = canvas.querySelector(`${over('zoom')}:not([data-compact])`)?.getBoundingClientRect()
        const foot = control?.height ? host.getBoundingClientRect().bottom - control.top + 8 : 0
        if (foot <= 0) return null
        const notes = placesOf(nodes)
        return frameRegion(notes, notes.map(({ id }) => id), { width: host.clientWidth, height: host.clientHeight }, { pad: 0.02, foot })
      }
      const show = () => {
        const nodes = slate?.nodes?.allNodes || []
        const region = regionOf(nodes) || (fill && wholeAbove(nodes))
        if (region && slate?.fitToWidth) slate.fitToWidth(region, 0, 8)
        else fitWhole?.()
      }
      show()
      if (fill) for (const engine of [slate, slate.v2]) if (engine?.fitToContent) engine.fitToContent = show
      canvas.style.visibility = ''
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
          raf = requestAnimationFrame(() => {
            if (cameIntoSight()) { redraw(); return }
            try { slate?.resize?.(); show() } catch { /* gone */ }
          })
        })
        watch.observe(host)
      }
      setState('ready')
    })().catch((error) => {
      if (!alive) return // closed while it drew: nothing failed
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
  }, [itemId, content, round])

  // a phone's item page shows one step of a presentation and draws no other (inSight above)
  const opening = !fill && openingStep(content)
  const oneStep = !takesTouches && Boolean(openOn || opening)
  const hint = liveSlateHint({ takesTouches, opening, frame: openOn })
  return (
    <Box
      role="region"
      aria-label={`${label || `${LIVE_SLATE_WORDS.label}: ${title}`}. ${hint}`}
      data-library-live-slate={itemId}
      data-state={state}
      sx={{
        position: 'relative', overflow: 'hidden', touchAction: takesTouches ? 'none' : 'pan-y pinch-zoom', cursor: state === 'ready' && takesTouches ? 'grab' : 'default',
        ...(fill ? { position: 'absolute', inset: 0 } : { height, borderRadius: 1.5, border: 1, borderColor: 'divider' }),
        bgcolor: 'background.default',
      }}
    >
      <Box ref={hostRef} data-takes-touches={takesTouches ? 'true' : 'false'} sx={{ position: 'absolute', inset: 0, ...(!takesTouches && { pointerEvents: 'none' }) }} />
      {/* what the other steps are about, for a screen reader: words, not drawn notes */}
      {oneStep && (
        <Box component="ol" aria-label={LIVE_SLATE_WORDS.steps} sx={UNSEEN} data-library-steps="">
          {stepOutline(content).map(({ key, heading }) => <li key={key}>{heading}</li>)}
        </Box>
      )}
      {/* while it draws: the Slatebox mark in the middle of the box, its words for a screen reader */}
      {state === 'drawing' && <PlayLoading label={loadingLabel} fixed={false} size={fill ? 96 : 72} />}
      {(state === 'failed' || state === 'empty') && (
        <Typography variant="caption" color="text.secondary" role="status"
          sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', px: 2, textAlign: 'center', pointerEvents: 'none' }}>
          {state === 'failed' ? LIVE_SLATE_WORDS.failed : LIVE_SLATE_WORDS.empty}
        </Typography>
      )}
    </Box>
  )
}
