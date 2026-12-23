// The course builder's live slate (/courses/new): the course being built, shown AS the slate it compiles to, live on
// the canvas and read-only. A course IS a slate: these are courses.build.preview's compiled slates, drawn by the
// engine's own applier (course-preview.mjs previewSlate) and mounted the way the presenter mounts any slate
// (livePresenter.mjs mountLiveDeck, present mode: a read-only engine, the slate unchanged, nothing focusable), with
// every smart component as its native board (the engine's attachWorkshop, read-only). No renderer of its own: the
// camera flies between framings made from the course (course-builder-slate.mjs builderDeck), lighting the part the
// conversation is on and dimming the rest. Each new draft version is mounted under the one shown and swapped in once
// drawn, so the slate updates in place as parts are kept, discarded or revised. Play the course (the page) is learn mode.
import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Slatebox } from 'slateboxjs'
import '../../../../api/client/stickyShape'
import { applyPlanToJSON } from 'slateboxjs/operations'
import Box from '@mui/material/Box'
import { previewSlate, previewSlateOf } from '../../../../api/common/learn/course-preview.mjs'
import { LIVE_WORDS, boardsIn, builderDeck, framingIndex, liveSlateKey } from '../../../../api/common/learn/course-builder-slate.mjs'
import { mountLiveDeck } from '../../presentations/livePresenter.mjs'

const DIM = 0.22

/** Light the boards a framing shows and dim the rest with the slate (a board's notes all carry its scope). */
function paintBoards(host, deck, index, boards) {
  const lit = boardsIn(deck, index, boards)
  boards.filter((b) => b.scope).forEach((b) => {
    const value = lit.has(String(b.id)) ? '1' : String(deck.steps[index]?.dim ?? DIM)
    host.querySelectorAll(`g[data-node-id^="${CSS.escape(String(b.scope))}:"]`).forEach((el) => {
      if (el.style.opacity !== value) el.style.setProperty('opacity', value)
    })
  })
}

/**
 * preview   courses.build.preview's answer: { draftId, sectionId, pending, title, course: { slates, tour } }
 * focus     the part (sectionId) to fly to and light, or null for the whole slate
 * reduced   reduced motion: the camera cuts between framings
 * onState   ({ state: 'drawing' | 'ready' | 'failed', slateKey, deck }) as the slate is drawn
 */
export default function CourseLiveSlate({ preview, focus = null, reduced = false, onState = null }) {
  const course = preview?.course || null
  const slateKey = useMemo(() => liveSlateKey(course, focus), [course, focus])
  const hostRef = useRef(null)
  const live = useRef(null) // { ctl, deck, boards, layer }
  const focusRef = useRef(focus)
  focusRef.current = focus
  const stateRef = useRef(onState)
  stateRef.current = onState
  const [state, setState] = useState('drawing')
  const [shown, setShown] = useState(null)

  // a new draft version (or the focused part on another slate): mount it under the one shown, swap once drawn
  useEffect(() => {
    const host = hostRef.current
    const slate = previewSlateOf(course, slateKey)
    if (!host || !slate) return undefined
    let alive = true
    let ctl = null
    let dropped = false
    const layer = document.createElement('div')
    layer.setAttribute('data-live-layer', '')
    Object.assign(layer.style, { position: 'absolute', inset: '0', visibility: 'hidden' })
    host.appendChild(layer)
    // a layer that never became the one shown goes (once)
    const drop = () => {
      if (dropped || live.current?.layer === layer) return
      dropped = true
      try { ctl?.destroy() } catch { /* gone */ }
      layer.remove()
    }
    setState('drawing')
    stateRef.current?.({ state: 'drawing', slateKey })
    ;(async () => {
      const model = await import('slateboxjs/workshops/model')
      await import('slateboxjs/workshops/behaviour')
      if (!alive) return drop()
      const { json, boards } = previewSlate(slate, { applyPlan: applyPlanToJSON, validate: model.validateWorkshop || ((w) => w) })
      const deck = builderDeck(course, slateKey, json.nodes)
      ctl = await mountLiveDeck({ host: layer, Slatebox, slateJSON: json, deck, reduced, name: preview.title || 'Your course' })
      if (!alive) return drop()
      // every smart component as its native board, view-only (learn mode's own board options, never answering here)
      boards.filter((spec) => spec?.id && spec.model).forEach((spec) => {
        try {
          model.attachWorkshop(ctl.slate, spec.shown || spec.model, {
            readOnly: true, controls: 'off', chrome: true, chromeMaxScale: 1.6,
            ...(spec.scope && { scope: spec.scope }), ...(spec.origin && { origin: spec.origin }), ...(spec.style && { style: spec.style }), ...(spec.layout && { layout: spec.layout }),
          })
        } catch (error) {
          console.warn(`The course's board ${spec.id} could not be drawn.`, error) // eslint-disable-line no-console
        }
      })
      const index = framingIndex(deck, focusRef.current)
      await ctl.goTo(index, { instant: true })
      if (!alive) return drop()
      paintBoards(layer, deck, index, boards)
      layer.style.visibility = ''
      const old = live.current
      live.current = { ctl, deck, boards, layer, index }
      if (old) { try { old.ctl.destroy() } catch { /* gone */ } old.layer.remove() }
      setShown({ slateKey, steps: deck.steps.length })
      setState('ready')
      stateRef.current?.({ state: 'ready', slateKey, deck })
      return null
    })().catch((error) => {
      console.error('The live course slate could not be drawn:', error) // eslint-disable-line no-console
      drop()
      // the slate shown before stays; with none, the pane says so
      if (alive && !live.current) { setState('failed'); stateRef.current?.({ state: 'failed', slateKey }) } else if (alive) setState('ready')
    })
    return () => {
      alive = false
      // a layer still being drawn goes; the one shown stays until its successor is drawn (or the slate unmounts)
      if (ctl) drop()
    }
  }, [course, slateKey])

  useEffect(() => () => {
    const old = live.current
    live.current = null
    if (old) { old.ctl.destroy(); old.layer.remove() }
  }, [])

  // the focused part: the camera flies there and lights it (the presenter's own flight and dimming)
  useEffect(() => {
    const now = live.current
    if (!now) return
    const index = framingIndex(now.deck, focus)
    if (index === now.index) return
    now.index = index
    paintBoards(now.layer, now.deck, index, now.boards)
    Promise.resolve(now.ctl.goTo(index, { instant: reduced })).catch(() => {})
  }, [focus, shown, reduced])

  useEffect(() => {
    const host = hostRef.current
    if (!host || typeof ResizeObserver === 'undefined') return undefined
    // a new pane size (the window resized, the conversation opened or closed) frames the part shown again at that size:
    // resize alone kept the camera where the old size had put it, so the whole slate was cut at the pane's edge
    let frame = 0
    const watch = new ResizeObserver(() => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const now = live.current
        if (!now?.ctl) return
        now.ctl.resize?.()
        Promise.resolve(now.ctl.goTo?.(now.index ?? 0, { instant: true })).catch(() => {})
      })
    })
    watch.observe(host)
    return () => { cancelAnimationFrame(frame); watch.disconnect() }
  }, [])

  return (
    <Box ref={hostRef} role="img" aria-label={`${LIVE_WORDS.label}: ${preview?.title || 'your course'}. ${LIVE_WORDS.readOnly}`}
      data-builder-live-slate={state} data-live-focus={focus || ''} data-live-slate-key={shown?.slateKey || ''}
      sx={{ position: 'absolute', inset: 0, overflow: 'hidden' }} />
  )
}
