import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { Slatebox } from 'slateboxjs'
import '../../../api/client/stickyShape'
import { mountPresentation } from './liveDeckStack.mjs'
import { PRESENTATION_STYLES_MARKER } from './presentationStyles.mjs'
import { solidsHere } from '../../../api/common/solids/flag.mjs'
import { loadLift } from './liftLoader.mjs'
import { LIFT_WAIT_MS } from './livePresenter.mjs'

// A deck without its steps' lifts, as text: two decks that differ only in what is shown in 3D are the same stage.
const flatOf = (deck) => JSON.stringify(deck, (key, value) => (key === 'lift' ? undefined : value))

const LINE = { position: 'absolute', top: 72, left: '50%', transform: 'translateX(-50%)', width: 'max-content', maxWidth: 'calc(100% - 32px)', boxSizing: 'border-box', textAlign: 'center', background: '#fff', color: '#111', padding: '8px 16px', borderRadius: 6, zIndex: 5 }

/**
 * A deck played on a live SlateboxJS canvas of its own (see livePresenter): the slate as saved
 * (a worn style is on it as real notes) and the engine's camera flying between steps. Nothing is
 * drawn here that the slate does not hold. `goTo(index)` moves it; it remounts when the deck or the
 * slate changes, landing on the step it was on. A phone fits the same frames.
 * A deck on several slates (drill stops: presentationDrill.mjs) plays as a stack of them (liveDeckStack.mjs), each
 * slate past the first read with `loadSlate(key)` (fetched ahead of its step); `slateKey` names `slateJSON`'s slate.
 * `words`: how high the page's own words for each step come over it, above its controls, in pixels: the camera keeps above them.
 * `covers`: what of the page's lies over the stage ({ all: [rect], steps: [rect] }: stageCovers.mjs).
 * `sound` ({ timeFor, onMove }: useTalkSound.js) hears of each move of the camera; one object for as long as the stage stands.
 */
const LiveStage = forwardRef(({ deck: asked, slateJSON, name = '', onReady, onFailed, onTap, bottomInset = 0, words = null, covers = null, slateKey = null, loadSlate = null, onLift = null, sound = null }, ref) => {
  // Turning a step to 3D or flat changes the talk where it is: the stage stays mounted (only where 3D is on).
  const kept = useRef(null)
  if (kept.current?.asked !== asked) {
    const text = asked && solidsHere() ? flatOf(asked) : {}
    kept.current = { asked, text, deck: kept.current && kept.current.text === text ? kept.current.deck : asked }
  }
  const { deck } = kept.current
  const liftRef = useRef(onLift)
  liftRef.current = onLift
  const soundRef = useRef(sound)
  soundRef.current = sound
  const hostRef = useRef(null)
  const controller = useRef(null)
  const wanted = useRef(0)
  const down = useRef(null)
  const insetRef = useRef(bottomInset)
  insetRef.current = bottomInset
  const loadRef = useRef(loadSlate)
  loadRef.current = loadSlate
  useEffect(() => { controller.current?.setInset(bottomInset) }, [bottomInset])
  const wordsRef = useRef(words)
  wordsRef.current = words
  useEffect(() => { if (words) controller.current?.setWords(words, { foot: true }) }, [words])
  const coversRef = useRef(covers)
  coversRef.current = covers
  useEffect(() => { if (covers) controller.current?.setCovers?.(covers) }, [covers])
  const [failed, setFailed] = useState(false)
  const [shut, setShut] = useState(false) // the step asked for is on a slate that did not open: the stage stays on the one before

  useImperativeHandle(ref, () => ({
    goTo: (index, options) => {
      const at = Math.max(0, index)
      wanted.current = at
      setShut(false)
      const going = controller.current?.goTo(at, options)
      going?.catch?.((error) => { if (error?.name !== 'AbortError' && wanted.current === at) setShut(true) })
      return going
    },
    index: () => controller.current?.index() ?? -1,
    canLift: () => controller.current?.canLift?.() ?? false,
    scene: () => controller.current?.scene ?? null,
  }), [])

  // A stage in 3D whose slate somebody changed stays on screen until the new one stands there in 3D too.
  const leaving = useRef(null)
  const letGo = () => { leaving.current?.destroy(); leaving.current = null }

  useEffect(() => {
    const host = hostRef.current
    if (!host || !deck || !slateJSON) { letGo(); return undefined }
    let alive = true
    let live = null
    const old = leaving.current
    setFailed(false)
    // a resume inside a drill step's slate mounts that slate first (start), never the root on the way
    mountPresentation({ host, Slatebox, slateJSON, deck, name, slateKey, loadSlate: (key) => loadRef.current?.(key), start: wanted.current, lift: solidsHere() ? { load: loadLift, onLift: (event) => liftRef.current?.(event) } : null, sound: soundRef.current })
      .then(async (mounted) => {
        if (!alive) { mounted.destroy(); return }
        live = mounted
        controller.current = mounted
        mounted.setInset(insetRef.current)
        if (wordsRef.current) mounted.setWords(wordsRef.current, { foot: true })
        if (coversRef.current) mounted.setCovers?.(coversRef.current)
        mounted.setLifts?.((kept.current.asked?.steps || []).map((step) => step.lift))
        await mounted.goTo(Math.min(wanted.current, deck.steps.length - 1), { instant: true })
        // no longer than a step waits for its 3D
        if (old) await Promise.race([mounted.raise?.(), new Promise((done) => { setTimeout(done, LIFT_WAIT_MS) })]).catch(() => {})
        if (leaving.current === old) letGo()
        if (alive) onReady?.()
      })
      .catch((error) => {
        if (leaving.current === old) letGo()
        console.error('The live presenter could not start:', error)
        // (a page waiting on onReady drops its wait: the alert below says what happened)
        if (alive) { setFailed(true); onFailed?.() }
      })
    return () => {
      alive = false
      if (controller.current === live) controller.current = null
      if (live?.lifted?.()) {
        letGo()
        leaving.current = live
        for (const el of host.children) el.style.zIndex = '1' // over the stage that comes in its place
      } else live?.destroy()
    }
  }, [deck, slateJSON, slateKey])
  // (runs after the one above: a stage that closes keeps nothing)
  useEffect(() => letGo, [])

  // A stage already up hears of a change here; one still being set up, once it is ready (above).
  useEffect(() => { controller.current?.setLifts?.((asked?.steps || []).map((step) => step.lift)) }, [asked])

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
      {shut && !failed && (
        <div role="status" data-step-shut="" style={LINE}>This step is on another slate, which can&apos;t be opened here.</div>
      )}
      {failed && (
        <div role="alert" style={LINE}>
          This slate could not be drawn for the presentation. Close the presenter and try again.
        </div>
      )}
    </div>
  )
})

export default LiveStage
