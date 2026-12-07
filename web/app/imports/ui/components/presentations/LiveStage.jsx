import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Slatebox } from 'slateboxjs'
import { mountPresentation } from './liveDeckStack.mjs'
import { PRESENTATION_STYLES_MARKER } from './presentationStyles.mjs'

/**
 * A deck played on a live SlateboxJS canvas of its own (see livePresenter): the slate as saved
 * (a worn style is on it as real notes) and the engine's camera flying between steps. Nothing is
 * drawn here that the slate does not hold. `goTo(index)` moves it; it remounts when the deck or the
 * slate changes, landing on the step it was on. A phone fits the same frames.
 * A deck on several slates (drill stops: presentationDrill.mjs) plays as a stack of them (liveDeckStack.mjs), each
 * slate past the first read with `loadSlate(key)` (fetched ahead of its step); `slateKey` names `slateJSON`'s slate.
 */
const LiveStage = forwardRef(({ deck, slateJSON, name = '', onReady, onFailed, onTap, bottomInset = 0, slateKey = null, loadSlate = null }, ref) => {
  const hostRef = useRef(null)
  const controller = useRef(null)
  const wanted = useRef(0)
  const down = useRef(null)
  const insetRef = useRef(bottomInset)
  insetRef.current = bottomInset
  const loadRef = useRef(loadSlate)
  loadRef.current = loadSlate
  useEffect(() => { controller.current?.setInset(bottomInset) }, [bottomInset])
  const [failed, setFailed] = useState(false)

  useImperativeHandle(ref, () => ({
    goTo: (index, options) => {
      wanted.current = Math.max(0, index)
      return controller.current?.goTo(wanted.current, options)
    },
    index: () => controller.current?.index() ?? -1,
  }), [])

  useEffect(() => {
    const host = hostRef.current
    if (!host || !deck || !slateJSON) return undefined
    let alive = true
    let live = null
    setFailed(false)
    // a resume inside a drill step's slate mounts that slate first (start), never the root on the way
    mountPresentation({ host, Slatebox, slateJSON, deck, name, slateKey, loadSlate: (key) => loadRef.current?.(key), start: wanted.current })
      .then(async (mounted) => {
        if (!alive) { mounted.destroy(); return }
        live = mounted
        controller.current = mounted
        mounted.setInset(insetRef.current)
        await mounted.goTo(Math.min(wanted.current, deck.steps.length - 1), { instant: true })
        if (alive) onReady?.()
      })
      .catch((error) => {
        console.error('The live presenter could not start:', error)
        // (a page waiting on onReady drops its wait: the alert below says what happened)
        if (alive) { setFailed(true); onFailed?.() }
      })
    return () => {
      alive = false
      if (controller.current === live) controller.current = null
      live?.destroy()
    }
  }, [deck, slateJSON, slateKey])

  // Refit on resize (a turn of the phone fits the same frames to the new screen).
  useEffect(() => {
    const host = hostRef.current
    if (!host || typeof ResizeObserver === 'undefined') return undefined
    const observer = new ResizeObserver(() => controller.current?.resize())
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  return (
    <div
      ref={hostRef}
      className="sb-live-stage"
      data-presentation-style={deck?.style?.id}
      data-presentation-marker={PRESENTATION_STYLES_MARKER}
      onPointerDown={(event) => { down.current = { x: event.clientX, y: event.clientY } }}
      onPointerUp={(event) => {
        // A tap (not a swipe) on a phone moves on.
        const start = down.current
        down.current = null
        if (event.pointerType === 'touch' && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 12) onTap?.(event)
      }}
      style={{ position: 'absolute', inset: 0, overflow: 'clip' }}
    >
      {failed && (
        <div role="alert" style={{ position: 'absolute', top: 72, left: '50%', transform: 'translateX(-50%)', background: '#fff', color: '#111', padding: '8px 16px', borderRadius: 6, zIndex: 5 }}>
          This slate could not be drawn for the presentation. Close the presenter and try again.
        </div>
      )}
    </div>
  )
})

export default LiveStage
