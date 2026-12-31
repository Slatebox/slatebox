import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react'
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
 * `shaped`: the shape of a video it is seen in, or null (ShapedStage.jsx, for the editor of scenes): { page, lay, Over, scale, covered }; `told`: what is said of each step, for the words a video writes.
 * `sound` ({ timeFor, onMove }: useTalkSound.js) hears of each move of the camera; one object for as long as the stage stands.
 */
const LiveStage = forwardRef(({ deck: given, slateJSON, name = '', onReady, onFailed, onTap, bottomInset = 0, words = null, covers = null, slateKey = null, loadSlate = null, onLift = null, sound = null, shaped = null, told = null }, ref) => {
  // In a video's shape it plays that video's steps: one step here is the first of its own there (from).
  const lay = shaped?.lay, said = JSON.stringify(told)
  const laid = useMemo(() => (lay && given && slateJSON ? lay(given, slateJSON, told) : null), [lay, given, slateJSON, said])
  const asked = laid ? laid.deck : given
  const laidRef = useRef(laid)
  laidRef.current = laid
  const there = (index) => { const { from } = laidRef.current ?? {}; if (!from || index < 0) return index; const k = from.findIndex((step) => step >= index); return k < 0 ? from.length - 1 : k }
  const [at, setAt] = useState(0)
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
  insetRef.current = laid ? laid.inset : bottomInset
  const loadRef = useRef(loadSlate)
  loadRef.current = loadSlate
  useEffect(() => { controller.current?.setInset(insetRef.current) }, [bottomInset, laid])
  const wordsRef = useRef(words)
  wordsRef.current = laid ? laid.words : words
  useEffect(() => { if (wordsRef.current) controller.current?.setWords(wordsRef.current, { foot: !laid }) }, [words, laid])
  const coversRef = useRef(covers)
  coversRef.current = laid ? laid.covers : covers
  useEffect(() => { if (coversRef.current) controller.current?.setCovers?.(coversRef.current) }, [covers, laid])
  const [failed, setFailed] = useState(false)
  const [shut, setShut] = useState(false) // the step asked for is on a slate that did not open: the stage stays on the one before

  useImperativeHandle(ref, () => ({
    goTo: (index, options) => {
      const at = Math.max(0, index)
      wanted.current = at
      setAt(at)
      setShut(false)
      const going = controller.current?.goTo(there(at), options)
      going?.catch?.((error) => { if (error?.name !== 'AbortError' && wanted.current === at) setShut(true) })
      return going
    },
    index: () => { const k = controller.current?.index() ?? -1; return laidRef.current?.from[k] ?? k },
    canLift: () => controller.current?.canLift?.() ?? false,
    byHand: () => controller.current?.byHand?.(),
    scene: () => { const scene = controller.current?.scene ?? null; return scene && laidRef.current ? { ...scene, jump: (index) => scene.jump(there(index)) } : scene },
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
    mountPresentation({ host, Slatebox, slateJSON, deck, name, slateKey, loadSlate: (key) => loadRef.current?.(key), start: there(wanted.current), shape: laid ? { narrow: laid.narrow } : null, lift: solidsHere() ? { load: loadLift, onLift: (event) => liftRef.current?.(event) } : null, sound: soundRef.current })
      .then(async (mounted) => {
        if (!alive) { mounted.destroy(); return }
        live = mounted
        controller.current = mounted
        mounted.setInset(insetRef.current)
        if (wordsRef.current) mounted.setWords(wordsRef.current, { foot: !laidRef.current })
        if (coversRef.current) mounted.setCovers?.(coversRef.current)
        mounted.setLifts?.((kept.current.asked?.steps || []).map((step) => step.lift))
        await mounted.goTo(Math.min(there(wanted.current), deck.steps.length - 1), { instant: true })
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
  }, [deck, slateJSON, slateKey, laid?.shape])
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
    <>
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
      style={laid ? { position: 'absolute', left: 0, top: 0, width: laid.page.w, height: laid.page.h, overflow: 'clip', transform: `scale(${shaped.scale})`, transformOrigin: '0 0' } : { position: 'absolute', inset: 0, overflow: 'clip' }}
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
    {laid && <shaped.Over laid={laid} at={there(at)} scale={shaped.scale} covered={shaped.covered} />}
    </>
  )
})

export default LiveStage
