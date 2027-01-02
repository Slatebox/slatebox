/* eslint-disable no-nested-ternary */
import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useMemo,
  forwardRef,
  useImperativeHandle,
  useRef,
} from 'react'
import { Meteor } from 'meteor/meteor'
import Box from '@mui/material/Box'
import Typography from '@mui/material/Typography'
import Tooltip from '@mui/material/Tooltip'
import Button from '@mui/material/Button'
import IconButton from '@mui/material/IconButton'
import useMediaQuery from '@mui/material/useMediaQuery'
import PlayArrowIcon from '@mui/icons-material/PlayArrow'
import PauseIcon from '@mui/icons-material/Pause'
import CircularProgress from '@mui/material/CircularProgress'
import ReplayIcon from '@mui/icons-material/Replay'
import NavigateBeforeIcon from '@mui/icons-material/NavigateBefore'
import NavigateNextIcon from '@mui/icons-material/NavigateNext'
import { useAtom, useAtomValue } from 'jotai'

import calculateViewpointMetrics from './calculateViewpointMetrics'
import detectDevicePerf from './detectDevicePerf'
import handleAnimations from './handleAnimations'
import {
  findPresentationDimmableElements,
  findPresentationNoteElements,
  findPresentationViewpointElements,
  resolvePresentationFrameNodeIds,
} from './presentationRuntime.mjs'
import { coversOver, rectOn, footOver } from './stageCovers.mjs'
import { keepApart } from './barAndMark.mjs'
import { cameraTransform, cutByScreen, fitFrame, inSvgPixels, layoutNotes, overviewBox, STYLE_ART, STYLE_WORN, unionFrame, wholeBoards, wholeSlateFrame, WORN_OVERVIEW } from './presentationFraming.mjs'
import { clearFrame, isPhoneScreen, repeatsStep } from './presentationCamera.mjs'
import { SWIPE_HELD, isOverviewAt, startView, stepOf, swipeMove, viewAfter } from './presentationSteps.mjs'
import { currentPresentation, isMobileOrTouchDevice } from '../../jotai/atoms'
import LiveStage from './LiveStage'
import { liftTime } from './livePresenter.mjs'
import { liftedStep, sameLift } from '../../../api/common/presentation-lift.mjs'
import { stepSlateLoader } from './stepSlate'
import { playableDeck, saysItself } from './presentationBake.mjs'
import { STYLES } from './presentationStyles.mjs'
import { frameLinkProps, inFrame } from '../../../api/common/made-with.mjs'
import { boardDress } from './presentationPlan.mjs'
import { DRAWING_LEFT_OUT, slateDrawingOf } from './slateDrawing.mjs'
import { contrast } from '../../common/canvasTheme.mjs'
import { CAPTION_BY_CLOSE, LOGO, NAME_GIVES_WAY, NARROW_BAR, ONE_ROW, PHONE_QUERY, barGlass, besidePanelSx, captionPlaceSx, phoneBarSx } from './presenterBar.mjs'
import { layoutBoxes, litWithGround, slateNoteBoxes } from './presentationDim.mjs'
import { plainColor } from '../../../api/common/svg-values.mjs'
import { solidsHere } from '../../../api/common/solids/flag.mjs'
import { wholeSteps } from './smallTalk.mjs'

/** How long the camera takes from step to step over the slate's drawing, in ms. */
const SLIDE_MS = 750
/** The air between the step's words and what is under them, in pixels. */
const WORDS_OFF = 12

// Whether two SVG viewpoints show the same: the same notes, framed the same, with the same narrative.
const sameViewpoint = (a, b) => Boolean(a && b) && JSON.stringify([...(a.nodeIds || [])].map(String).sort()) === JSON.stringify([...(b.nodeIds || [])].map(String).sort())
  && ['x', 'y', 'scale', 'rotation'].every((k) => a[k] === b[k]) && (a.narrative || '') === (b.narrative || '')

/**
 * Whether the keys brought the focus to a button or link here. One that was pressed with the mouse or a finger keeps the
 * focus too, but then the keys are the talk's, whatever is typed next (:focus-visible turns true at the first key).
 */
const followFocus = () => {
  let pressed = false // the focus last moved by a press, not by Tab
  let reached = null // the control the keys came to
  const controlOf = (target) => target?.closest?.('button, a[href], [role="button"]') ?? null
  const press = () => { pressed = true; reached = null }
  const key = (e) => { if (e.key === 'Tab') pressed = false }
  const focus = (e) => { reached = pressed ? null : controlOf(e.target) }
  const all = [['pointerdown', press], ['mousedown', press], ['touchstart', press], ['keydown', key], ['focusin', focus]]
  for (const [name, on] of all) window.addEventListener(name, on, { capture: true, passive: true })
  return {
    onKeys: (target) => { const control = controlOf(target); return Boolean(control) && control === reached },
    stop: () => { for (const [name, on] of all) window.removeEventListener(name, on, { capture: true }) },
  }
}

const BasePresent = forwardRef(
  (
    {
      renderCustomControls,
      // what the bar shows on the last step of a published deck, in place of Create your own (PresentPublishedSlate.jsx)
      ending = null,
      containerRef,
      showFooter = false,
      showControls = true,
      // a published design: how many pages it has. It counts them, and its name is not over it (designPlay.mjs)
      pages: pageCount = 0,
      // the same, played for whoever makes it: its pages as steps in place of the presentation's own, which stay as they are (designPlay.mjs ownPageDeck)
      played = null,
      viewIndex,
      isEditable = false,
      onViewChange,
      startAt,
      holdAtStart = false,
      // The slate the stage draws, from a page that has the slate itself: cleaned of what a board hides now (stageCopy.mjs cleanCopy).
      // A published page leaves it out: its copy comes clean from the server.
      stageJSON,
      // a live stage whose deck writes none of its steps' words (FollowPresentation): each step's narrative stands over it, as over the slate's drawing
      captions = null, // whether the steps' words stand over the stage; null: where the slate does not say them itself
      // for as long as this is set, the slate's drawing stands in the live stage's place
      onDrawing = false,
      // told once the stage has drawn (the SVG loaded; a live deck: its stage ready), so a page can drop its wait
      onReady,
      // told if a live deck's stage could not start (its own alert says so), so a page can drop its wait too
      onFailed,
      // told when a step rises into 3D, comes back, or cannot ({ index, up, failed?, late? }: livePresenter.mjs)
      onLift,
      // the slate's sound, joined to a live deck's camera (useTalkSound.js hooks)
      sound = null,
      // a control of the viewer's own in the published player's bar, which stays the roomy one (the sound button)
      renderViewerControls = null,
      // told as Play is pressed, by a click or with Space: the one press a published talk takes for its sound
      onPlay,
      // while scenes are edited (SceneEditor.jsx): where the stage and the controls are (sceneStops.mjs sceneLayout)
      room: asked = null,
    },
    ref
  ) => {
    const [transform, setTransform] = useState('')
    const [initialTransform, setInitialTransform] = useState('')
    const [isLowPerformance, setIsLowPerformance] = useState(undefined)
    // how long the way to a step over the slate's drawing takes: the music may bend it a little, so that it lands on a beat
    const [slideMs, setSlideMs] = useState(SLIDE_MS)
    const [svgHasLoaded, setSVGHasLoaded] = useState(false)
    const [baseUrl, setBaseUrl] = useState(Meteor.settings.public.baseUrl)
    const [kept, setCurPresentation] = useAtom(currentPresentation)
    const curPresentation = useMemo(() => (played ? { ...kept, viewpoints: played.steps, deckLook: { ...kept.deckLook, deck: played }, showNarrative: false } : kept), [kept, played])
    // (a room's join card before the pages is none of them)
    const before = played?.before ?? 0, pages = played ? played.steps.length - before : pageCount
    const slateJSON = stageJSON === undefined ? curPresentation.slateJSON : stageJSON
    const isMobile = useAtomValue(isMobileOrTouchDevice)
    // A phone-wide screen (below MUI's sm, presenterBar.mjs PHONE_BAR): its asks fold into one chip (PresentPublishedSlate).
    const phone = useMediaQuery(PHONE_QUERY)
    // A deck with a look plays on a live canvas (LiveStage): the camera over the slate as saved.
    // A worn style is on the slate itself (deck version 5); an older look plays the slate as it is
    // drawn, since the player draws nothing of its own. Without a look, the slate's SVG snapshot.
    const liveRef = useRef(null)
    const look = curPresentation.deckLook
    // (a talk of a note or two has no deck of its own there: its steps are its viewpoints, smallTalk.mjs)
    const plainSteps = look?.stage && !look.deck ? curPresentation.viewpoints : null
    const liveDeck = useMemo(() => {
      if (!(look?.deck || look?.direction?.steps || plainSteps?.length) || !slateJSON || onDrawing) return null
      try {
        return playableDeck({ deck: look.deck, viewpoints: plainSteps ? wholeSteps(plainSteps) : curPresentation.viewpoints, slateJSON: slateJSON })
      } catch (error) {
        console.error('The deck could not be read:', error)
        return null
      }
    }, [look, slateJSON, plainSteps, onDrawing])
    const isLive = Boolean(liveDeck)
    const { svg: drawing, left: drawingLeftOut } = useMemo(() => (isLive ? { svg: '', left: false } : slateDrawingOf(curPresentation.slateSVG)), [isLive, curPresentation.slateSVG])
    const captioned = isLive && (captions ?? !saysItself(liveDeck))
    // How high each step's narrative comes over the live stage, from the controls up, measured for this screen: the camera keeps above it.
    const measureRef = useRef(null)
    // The part of the screen the stage has beside the scene editor: the words belong over it, not over the panel.
    const stageRef = useRef(null)
    const besides = asked?.stage ? `${asked.stage.width} ${asked.stage.height}` : ''
    // The controls' height: the live stage keeps its captions and framing above them.
    const [controlsHeight, setControlsHeight] = useState(0)
    // what the controls take of the stage's foot
    const barHigh = asked?.stage ? 0 : asked?.inset ?? (showControls ? controlsHeight : 0)
    const [covering, setCovering] = useState(null)
    // and where the words begin over it: over the badge too, where that stands in their way
    const seenIn = isLive && !asked?.stage && covering?.length ? containerRef.current?.getBoundingClientRect() : null
    const wordsFrom = seenIn?.width ? footOver(covering, { w: seenIn.width, h: seenIn.height }, barHigh) : barHigh
    const [wordsHigh, setWordsHigh] = useState(null)
    // and where they are, as rectangles on the stage
    const [wordsAt, setWordsAt] = useState(null)
    const said = curPresentation.showNarrative ? curPresentation.viewpoints : null
    useLayoutEffect(() => {
      const box = measureRef.current
      if (!captioned || !box) return undefined
      const measure = () => {
        const words = box.firstChild, on = (stageRef.current ?? containerRef.current)?.getBoundingClientRect(), at = []
        const high = (said || []).map(({ narrative }, k) => {
          at[k] = null
          if (!narrative) return 0
          words.textContent = narrative
          const seen = box.getBoundingClientRect()
          at[k] = rectOn(on, seen)
          return Math.ceil(seen.height) + wordsFrom - barHigh + WORDS_OFF + 8
        })
        setWordsAt((was) => (JSON.stringify(was) === JSON.stringify(at) ? was : at))
        words.textContent = ''
        setWordsHigh((was) => (String(was) === String(high) ? was : high))
      }
      measure()
      if (!containerRef.current || typeof ResizeObserver === 'undefined') return undefined
      const observer = new ResizeObserver(measure)
      observer.observe(containerRef.current)
      return () => observer.disconnect()
    }, [captioned, said, containerRef, besides, barHigh, wordsFrom])
    // (what stands over the bar for a moment, the offer of 3D for the whole presentation, stands over the words)
    const wordsNow = Number((captioned && wordsHigh?.[curPresentation.currentView]) || 0)
    useEffect(() => { containerRef.current?.parentElement?.style.setProperty('--sb-words-high', `${wordsNow}px`) }, [wordsNow])
    // Each note's box on the live deck's slate: a phone's frame for a step (repeatsStep), as the stage frames it.
    const liveBoxes = useMemo(() => {
      if (!liveDeck) return null
      try {
        const slate = typeof slateJSON === 'string' ? JSON.parse(slateJSON) : slateJSON
        return slateNoteBoxes(slate?.nodes || []).boxes
      } catch {
        return null
      }
    }, [liveDeck, slateJSON])
    // The bar and the Made with Slatebox mark first stand clear of each other (barAndMark.mjs).
    // What of the page's lies over the live stage (stageCovers.mjs): no words of the slate stay half under it.
    const lookOver = useRef(() => {})
    lookOver.current = () => { keepApart(containerRef.current, controlsRef.current); if (isLive && !asked?.stage) { const now = coversOver(containerRef.current); setCovering((was) => (JSON.stringify(was) === JSON.stringify(now) ? was : now)) } }
    useLayoutEffect(() => { lookOver.current() })
    useEffect(() => {
      const page = containerRef.current?.parentElement
      const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => lookOver.current())
      // (the badge stands beside the stage, and comes and goes by itself; so does what a page puts in the bar)
      const watch = () => { for (const el of [containerRef.current, controlsRef.current, ...(page?.querySelectorAll(':scope > [data-made-with-chip]') ?? [])]) if (el) observer?.observe(el) }
      const beside = typeof MutationObserver === 'undefined' ? null : new MutationObserver(() => { watch(); lookOver.current() })
      watch()
      if (page) beside?.observe(page, { childList: true })
      if (controlsRef.current) beside?.observe(controlsRef.current, { childList: true, subtree: true })
      return () => { observer?.disconnect(); beside?.disconnect() }
    }, [isLive, showControls])
    const covers = useMemo(() => ({ all: asked?.stage ? [] : covering ?? [], steps: (captioned && wordsAt) || [] }), [covering, wordsAt, captioned, Boolean(asked?.stage)])
    useEffect(() => {
      const bar = controlsRef.current
      if (!isLive || !bar || typeof ResizeObserver === 'undefined') return undefined
      const observer = new ResizeObserver(() => setControlsHeight(bar.getBoundingClientRect().height))
      observer.observe(bar)
      return () => observer.disconnect()
    }, [isLive, showControls])
    // The controls take the worn style's colors (player chrome, not the slate's look). A board's deck over the slate's
    // drawing is dressed in its deck's style: the stage's ground, the caption and the controls (boardDress).
    const dress = isLive ? null : boardDress(curPresentation.boardStyle)
    const chrome = isLive ? STYLES[liveDeck.style?.id]?.chrome ?? null : dress?.chrome ?? null
    // The bar's glass is as dark as the slate's ground needs for its white words (presenterBar.mjs).
    const barShade = chrome ? barGlass(isLive ? liveDeck.style.overrides?.bg || STYLES[liveDeck.style.id].bg : dress.ground) : null
    const resizeObserver = useRef(null)
    const controlsRef = useRef(null)
    const narrativeRef = useRef(null)
    // What the camera frames now ({ frame, hasNarrative }), or null for the whole slate.
    const framed = useRef(null)
    // the same for the cover: the whole slate
    const covered = useRef(null)
    // The slate's drawing: the SVG in the camera. The presenter's icons are SVGs too, and one may
    // come first in the presenter (measuring notes in an icon's units frames them from 0, 0).
    const slateSvg = () => containerRef.current?.querySelector('.sb-presentation-camera svg')

    // The presenter's size and the room the narrative (over the top) and the controls (along the
    // bottom) take, measured: a framed note is never behind either.
    function room(hasNarrative) {
      const container = containerRef.current.getBoundingClientRect()
      const controls = showControls ? controlsRef.current?.getBoundingClientRect() : null
      const bottom = controls?.height ? Math.max(0, container.bottom - controls.top) : 0
      let top = 0
      if (hasNarrative) {
        const narrativeBox = narrativeRef.current?.getBoundingClientRect()
        top = narrativeBox?.height ? Math.max(0, narrativeBox.bottom - container.top) : 72
      }
      return { width: container.width, height: container.height, top, bottom }
    }
    // about: the notes a step is about. What else has words comes into the frame where the narrative or the bar would cover it (clearFrame).
    const transformFor = (asked, hasNarrative, worn = false, about = null) => {
      const here = room(hasNarrative), how = worn ? WORN_OVERVIEW : undefined
      const covers = about ? [...coversOver(containerRef.current), rectOn(containerRef.current.getBoundingClientRect(), hasNarrative ? narrativeRef.current?.getBoundingClientRect() : null)].filter(Boolean) : []
      const said = covers.length ? new Set([...layoutNotes(curPresentation.presentationData)].filter(([, note]) => String(note.description ?? '').trim()).map(([id]) => id)) : null
      const frame = said ? clearFrame(asked, here, { boxes: layoutBoxes(curPresentation.presentationData), said, about, covers, how }) : asked
      return cameraTransform(frame, fitFrame(frame, here, how))
    }

    /** A step over the slate's drawing, told to the slate's sound as it sets out; with less motion there is no way to hear. */
    function slideHeard(was, next) {
      if (!sound || !next || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
      const all = curPresentation.orientData, from = was?.frame ?? { centerX: (all?.width || 1) / 2, centerY: (all?.height || 1) / 2, width: all?.width || 1, height: all?.height || 1 }
      const [a, b] = [[from, was], [next.frame, next]].map(([frame, how]) => fitFrame(frame, room(Boolean(how?.hasNarrative)), how?.worn ? WORN_OVERVIEW : undefined).scale), least = Math.min(a, b), { width, height } = room(false)
      const [x, y] = [(next.frame.centerX - from.centerX) * least, (next.frame.centerY - from.centerY) * least], size = Math.min(1, Math.hypot(Math.hypot(x, y) / Math.max(1, Math.min(width, height)) / 1.5, Math.log2(b / a) / 2))
      const ms = sound.timeFor('slide', SLIDE_MS)
      setSlideMs(ms)
      sound.onMove({ kind: 'slide', ms, at: performance.now(), size, side: Math.max(-1, Math.min(1, x / Math.max(1, width))), full: true })
    }

    // What the boards of these scopes (null: all) write beside their columns, a name above them, a plan's dates, as boxes in the drawing's
    // own pixels, however the camera is turned now (getCTM ends at the drawing): no note holds them, and a step that shows a board whole
    // shows them too.
    function boardWords(scopes = null) {
      const boxes = []
      slateSvg()?.querySelectorAll('[data-board-scope]').forEach((board) => {
        if (scopes && !scopes.includes(board.getAttribute('data-board-scope'))) return
        board.querySelectorAll('text').forEach((words) => {
          const box = words.textContent.trim() && words.getBBox?.(), to = box?.width && words.getCTM()
          if (to) boxes.push({ x: to.a * box.x + to.e, y: to.d * box.y + to.f, width: box.width * to.a, height: box.height * to.d })
        })
      })
      return boxes
    }

    // What is drawn, in the slate's units: every note and every part drawn with one (a lane's
    // column, caption and picture are drawn, not notes of the layout), measured in the SVG. The
    // whole slate is framed by this, so nothing drawn is cut off; a worn style's decoration stays
    // behind the notes and is not framed. → { box, worn } (overviewBox)
    function drawnBox() {
      // Measured on screen and brought into the SVG's own pixels (the layout's and the camera's
      // units), not its user units: its viewBox may start far from 0. The camera is level here
      // (an overview), so a screen box is the drawn box.
      const svg = slateSvg()
      const svgBox = svg?.getBoundingClientRect?.()
      if (!svgBox?.width) return { box: null, worn: false }
      const svgWidth = svg.width?.baseVal?.value || svg.clientWidth
      const parts = []
      svg.querySelectorAll('[data-node-id]').forEach((element) => {
        const onScreen = element.getBoundingClientRect?.()
        if (!onScreen || (!onScreen.width && !onScreen.height)) return
        const next = inSvgPixels(onScreen, svgBox, svgWidth)
        parts.push({ box: next, art: element.hasAttribute(STYLE_ART) })
      })
      parts.push(...boardWords().map((box) => ({ box, art: false })))
      return overviewBox(parts, { dressed: svg.hasAttribute(STYLE_WORN) })
    }

    function setInitTransform() {
      // The whole slate: every note, in the room the controls leave.
      if (isLive) return
      if (containerRef.current && curPresentation.orientData) {
        const { width, height } = curPresentation.orientData
        const drawn = drawnBox()
        const frame = unionFrame(wholeSlateFrame(curPresentation.presentationData), drawn.box) ||
          { centerX: width / 2, centerY: height / 2, width: Math.max(width, 1), height: Math.max(height, 1), rotation: 0 }
        const initTransform = transformFor(frame, false, drawn.worn)
        covered.current = { frame, hasNarrative: false, worn: drawn.worn }
        setInitialTransform(initTransform)
        if (framed.current) setTransform(transformFor(framed.current.frame, framed.current.hasNarrative, framed.current.worn, framed.current.about))
        else setTransform(initTransform)
      }
    }
    const initRef = useRef(setInitTransform)
    initRef.current = setInitTransform

    // A presentation leaves its stage for the slate's drawing while the boundaries of its steps are shown (PresentSlate.jsx),
    // and comes back to it after: on the step it is on.
    const wasLive = useRef(isLive), drew = useRef(false)
    if (onDrawing) drew.current = true
    // (where the presenter has sent it since it was last drawn: a design comes back to its pages, which count otherwise than its steps)
    const goneTo = useRef(null)
    goneTo.current = null
    useEffect(() => {
      if (wasLive.current === isLive) return
      wasLive.current = isLive
      if (!plainSteps && !drew.current) return
      const view = goneTo.current ?? curPresentation.currentView
      if (isLive) { liveRef.current?.goTo(Math.max(0, view)); return }
      setInitTransform()
      if (svgHasLoaded && view >= 0) goToView(view)
    }, [isLive])

    // Reduced motion: a note is shown, not animated in.
    const plain = isLowPerformance || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const cleanupAnimations = (prevNodeIds) => {
      if (prevNodeIds?.length) {
        handleAnimations(prevNodeIds, false, plain)
      }
    }

    // The cover: the whole slate before the first viewpoint (a live deck: its title card). Restart and Previous on the
    // first step both come back to it.
    const showCover = () => {
      goneTo.current = -1
      if (!isLive && framed.current) slideHeard(framed.current, covered.current)
      framed.current = null
      setCurPresentation((prev) => ({
        ...prev,
        currentView: -1,
        isPlaying: false,
      }))
      // The live deck's start is its title card.
      if (isLive) {
        liveRef.current?.goTo(0)
        return
      }
      setTransform(initialTransform)

      // Reset all node styles including glow effects
      const svgContainer = slateSvg()
      if (svgContainer) {
        const allElements = svgContainer.querySelectorAll('path, text, g')
        allElements.forEach((element) => {
          if (element.style.opacity !== '0') {
            element.style.opacity = 1
            element.style.animation = ''
            element.style.transition = ''
          }
        })
      }
    }

    const handleRestart = showCover

    // A plan starts on its overview of the whole slate (viewpoint 0, with its narrative); a deck
    // without one starts on the whole slate before its first viewpoint (-1). See presentationSteps.
    const start = startView(curPresentation.viewpoints)
    const restoreAll = () => {
      const svgContainer = slateSvg()
      svgContainer?.querySelectorAll('path, text, g').forEach((element) => {
        if (element.style.opacity !== '0') {
          element.style.opacity = 1
          element.style.animation = ''
          element.style.transition = ''
        }
      })
    }

    // Whether two steps show the same on this screen: a step that repeats the one on screen is skipped (viewAfter).
    const sameStep = (a, b) => {
      if (!isLive) return sameViewpoint(a, b)
      if (plainSteps) return sameViewpoint(a, b) && sameLift(a, b)
      const box = containerRef.current?.getBoundingClientRect?.()
      return repeatsStep(a, b, { w: box?.width || 0, h: box?.height || 0 }, liveBoxes)
    }

    const handleNavigate = (direction) => {
      // Held at the start (a live presentation whose deck is still being planned: nobody follows
      // yet, and the planned deck starts there).
      if (holdAtStart) return
      // Next on the last step stays there (no wrap-around to the start): Restart is its own button. Previous on the
      // first step goes back to the cover; a live deck's cover is its first step.
      const targetView = viewAfter(curPresentation.currentView, direction, curPresentation.viewpoints, { live: isLive, same: sameStep })
      if (targetView === null) return
      if (targetView < 0) {
        showCover()
        return
      }
      goToView(targetView)
    }

    // Whether it plays by itself: as the state says, and at once where Play moves on in the same breath.
    const playing = useRef(false)
    playing.current = Boolean(curPresentation.isPlaying)
    /** How long a step stays when it plays by itself (one that goes into 3D is up that much later: added here, never stored). */
    const stepTime = (view) => {
      const rises = isLive && liveRef.current?.canLift?.() ? liftedStep(curPresentation.viewpoints[view]) : null
      return curPresentation.viewpoints[view].duration + liftTime(rises, { reduced: Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) })
    }

    // (answers whether it moved: a step none of whose notes is left has nothing to frame)
    const goToView = (targetView) => {
      const point = curPresentation.viewpoints[targetView]
      if (!point) return false
      goneTo.current = targetView
      if (isLive) {
        // The camera flies on the live canvas; the stage lights and reveals the step's notes.
        liveRef.current?.goTo(targetView, playing.current ? { time: stepTime(targetView) } : undefined)
        setCurPresentation((prev) => ({ ...prev, currentView: targetView }))
        return true
      }

      // A transition keeps the line that connects it to the previous viewpoint in frame.
      const previousPoint =
        curPresentation.viewpoints[curPresentation.currentView]
      const frameNodeIds = resolvePresentationFrameNodeIds(curPresentation.presentationData, point.nodeIds, previousPoint?.nodeIds)

      // The box the viewpoint's notes cover (rotation included), with its connected transition
      // context, fitted in the room the narrative (above) and the controls (below) leave. The
      // narrative's own height is measured once it shows (see the layout effect below).
      const notesFrame = calculateViewpointMetrics(
        frameNodeIds,
        curPresentation.presentationData
      )
      // An overview (the opening, the close) is the whole slate: everything drawn, columns included.
      const overview = isOverviewAt(targetView, curPresentation.viewpoints)
      const drawn = overview && notesFrame ? drawnBox() : null
      const columns = [...layoutNotes(curPresentation.presentationData).keys()].filter((id) => /(?:^|:)column-/.test(id))
      const names = drawn || !notesFrame || !columns.length ? [] : boardWords(wholeBoards(columns, frameNodeIds))
      const frame = drawn ? unionFrame(notesFrame, drawn.box) : names.length ? unionFrame(notesFrame, ...names) : notesFrame
      if (!frame) return false
      const hasNarrative = Boolean(curPresentation.showNarrative && point.narrative)
      const was = framed.current
      framed.current = { frame, hasNarrative, worn: Boolean(drawn?.worn), about: overview ? null : frameNodeIds }
      if (targetView !== curPresentation.currentView) slideHeard(was, framed.current)
      const nextTransform = transformFor(frame, hasNarrative, drawn?.worn, framed.current.about)
      const svgContainer = slateSvg()
      // An overview shows the whole slate as the start does: nothing is dimmed.
      if (overview) restoreAll()
      else if (svgContainer) {
        // Dim semantic node/relationship owners without fading shared SVG
        // containers or multiplying opacity across their descendants.
        const allElements = findPresentationDimmableElements(svgContainer)
        allElements.forEach((element) => {
          const relAttribute = element.getAttribute('rel')
          if (
            (!relAttribute || !relAttribute.startsWith('nodrag')) &&
            element.style.opacity !== '0'
          ) {
            element.style.transition = 'opacity 0.75s ease-in-out'
            element.style.opacity = '0.1'
            element.style.animation = ''
          }
        })

        // Highlight the current viewpoint's elements, with the notes they are drawn on and the
        // labels in their rows (presentationDim.mjs): a dimmed dark backdrop would turn the lit
        // words on it unreadable.
        const engineNodes = (window.slate?.v2 || window.slate)?.nodes?.allNodes
        const labels = slateNoteBoxes(engineNodes || []).labels
        // On a phone a note the camera does not show whole is dimmed like a neighbor, never lit at the screen's edge
        // (the live stage's litOnScreen): a board's columns past the right edge stay dim, and a cut label is not lit
        // with its row (`off`).
        const boxes = layoutBoxes(curPresentation.presentationData)
        const here = room(hasNarrative)
        const cut = isPhoneScreen({ w: here.width, h: here.height }) ? cutByScreen(boxes, frame, fitFrame(frame, here), here) : null
        const litIds = cut ? point.nodeIds.filter((nodeId) => !cut.has(String(nodeId))) : point.nodeIds
        const shown = litWithGround(litIds, boxes, { labels, off: cut })
        litIds.forEach((nodeId) => {
          const elements = findPresentationViewpointElements(
            svgContainer,
            nodeId
          )
          elements.forEach((element) => {
            if (element.style.opacity !== '0') {
              element.style.opacity = 1
              element.style.animation = ''
            }
          })
        })
        const own = new Set(litIds.map(String))
        shown.forEach((nodeId) => {
          if (own.has(nodeId)) return
          findPresentationNoteElements(svgContainer, nodeId).forEach((element) => {
            if (element.style.opacity !== '0') {
              element.style.opacity = 1
              element.style.animation = ''
            }
          })
        })
      }

      setTransform(nextTransform)
      setCurPresentation((prev) => ({ ...prev, currentView: targetView }))

      // Clean up previous animations
      cleanupAnimations(
        curPresentation.viewpoints[curPresentation.currentView]?.nodeIds
      )

      // Add new animations after a brief delay to ensure transform is complete
      setTimeout(() => {
        handleAnimations(
          curPresentation.viewpoints[targetView]?.nodeIds,
          true,
          plain
        )
      }, 200) // Match the transform transition duration
      return true
    }

    // Once the viewpoint's narrative is on screen, fit the frame to the room it really leaves.
    useLayoutEffect(() => {
      if (!framed.current || !containerRef.current) return
      const next = transformFor(framed.current.frame, framed.current.hasNarrative, framed.current.worn, framed.current.about)
      setTransform((current) => (current === next ? current : next))
    }, [curPresentation.currentView, curPresentation.viewpoints?.[curPresentation.currentView]?.narrative, curPresentation.showNarrative])

    const startPresentation = () => {
      setCurPresentation((prev) => ({ ...prev, currentView: -1 }))
      if (isLive && curPresentation.viewpoints.length > 0) {
        setCurPresentation((prev) => ({ ...prev, isPlaying: true }))
        setTimeout(() => goToView(0), 50)
        return
      }
      if (curPresentation.viewpoints.length > 0) {
        const point = curPresentation.viewpoints[0]
        setTransform(
          `translate(50%, 50%) scale(${point.scale}) translate(-${point.x}px, -${point.y}px) rotate(${point.rotation}deg)`
        )
        setCurPresentation((prev) => ({ ...prev, isPlaying: true }))

        // Reset all node styles including glow effects
        if (curPresentation.autoplayOnPublish) {
          const svgContainer = slateSvg()
          if (svgContainer) {
            const allElements = svgContainer.querySelectorAll('text')
            allElements.forEach((element) => {
              element.style.opacity = 0
            })
          }
        }
        // Immediately move to the first viewpoint
        setTimeout(() => {
          handleNavigate('next')
        }, 100)
      }
    }

    useImperativeHandle(
      ref,
      () => ({
        setInitTransform,
        handleNavigate: (direction, { plays = false } = {}) => { if (plays) playing.current = true; handleNavigate(direction) },
        startPresentation,
        handleRestart,
        goTo: goToView,
        // the stage of a live deck, for the editor of scenes: { scene(), goTo } (LiveStage.jsx)
        stage: () => liveRef.current,
        // (the way back to the start stops what plays by itself: a jump goes on playing, unless what it shows is to stay: stop)
        goToStep: (view, { stop = false } = {}) => (view > 0 || (curPresentation.isPlaying && !stop) ? goToView(Math.max(0, view)) : showCover()),
      }),
      [curPresentation, initialTransform, containerRef.current]
    )

    // Call the performance detection function when the component mounts
    useEffect(() => {
      // Only run in the browser and when in published mode (to avoid affecting viewers)
      if (!isEditable && isLowPerformance === undefined) {
        setIsLowPerformance(detectDevicePerf(isMobile))
      }
    }, [curPresentation])

    // stop loading once the SVG has loaded (a live deck: once its stage is ready)
    useEffect(() => {
      if (curPresentation.slateSVG && !isLive) {
        setSVGHasLoaded(true)
      }
    }, [curPresentation.slateSVG, isLive])
    const readyRef = useRef(onReady)
    readyRef.current = onReady
    useEffect(() => { if (svgHasLoaded) readyRef.current?.() }, [svgHasLoaded])

    // this will init the transform and restart the presentation
    // useEffect(() => {
    //   if (containerRef.current && curPresentation.orientData) {
    //     // Always calculate and store initial transform to center the slate
    //     setInitTransform()
    //   }
    // }, [containerRef.current, curPresentation.orientData])

    // autoplay if set
    useEffect(() => {
      if (
        curPresentation.autoplayOnPublish &&
        !curPresentation.isPlaying &&
        curPresentation.currentView === -1 &&
        !isEditable
      ) {
        startPresentation(true)
      }
    }, [curPresentation])

    // A follower's view is set from outside (the presenter's step; -1 is the whole slate). It
    // uses the same camera and highlight as the controls.
    const controlledView = useRef(null)
    controlledView.current = viewIndex === undefined ? null
      : () => (viewIndex < 0 ? handleRestart() : goToView(viewIndex))
    useEffect(() => {
      if (svgHasLoaded) controlledView.current?.()
    }, [svgHasLoaded, viewIndex])

    // A presenter back in a session it leads opens where everyone is (`startAt`), and reports
    // nothing until it is there: it has started once that step is the current one, not when it is asked for (the
    // effects below, in the same pass, still see the start: they moved it there, and everyone following with it). A step
    // that can't be shown any more: the nearest one before it.
    const started = useRef(!(startAt >= 0))
    const goingTo = useRef(null)
    useEffect(() => {
      if (started.current || !svgHasLoaded || !curPresentation.viewpoints?.[startAt]) return
      if (goingTo.current === null) {
        let at = startAt
        while (at >= 0 && !goToView(at)) at -= 1
        goingTo.current = at
      }
      if (curPresentation.currentView === goingTo.current) started.current = true
    }, [svgHasLoaded, curPresentation.viewpoints, curPresentation.currentView])

    const wasPlayed = useRef(Boolean(played))
    // The deck got shorter under one of its last steps (Revert to original takes a style's own steps along): the last
    // step it has now, never "7 / 4". A follower is moved by the presenter.
    useEffect(() => {
      const last = (curPresentation.viewpoints?.length || 0) - 1
      const turned = wasPlayed.current !== Boolean(played)
      wasPlayed.current = Boolean(played)
      if (!turned && viewIndex === undefined && svgHasLoaded && started.current && last >= 0 && curPresentation.currentView > last) goToView(last)
    }, [svgHasLoaded, curPresentation.viewpoints])

    // A plan opens on its overview: at the start (and after a restart) the presenter moves to it,
    // narrative and all. A follower is moved by the presenter; a published deck that plays itself
    // starts from the whole slate.
    useEffect(() => {
      if (viewIndex !== undefined || !started.current || !svgHasLoaded) return
      if (curPresentation.currentView !== -1 || start !== 0 || curPresentation.isPlaying) return
      if (curPresentation.autoplayOnPublish && !isEditable) return
      goToView(0)
    }, [svgHasLoaded, curPresentation.currentView, curPresentation.viewpoints, curPresentation.isPlaying])

    // The presenter's own moves, for whoever follows them.
    const reportView = useRef(onViewChange)
    reportView.current = onViewChange
    useEffect(() => {
      if (svgHasLoaded && started.current) reportView.current?.(curPresentation.currentView)
    }, [svgHasLoaded, curPresentation.currentView])

    // A swipe across the stage moves to the next or previous step (presentationSteps.mjs swipeMove): never one that
    // starts on a smart component's board, whose chips are dragged.
    const touch = useRef(null)
    const onTouchStart = (event) => {
      const point = event.touches?.[0]
      touch.current = point ? { x: point.clientX, y: point.clientY, board: Boolean(event.target?.closest?.(SWIPE_HELD)) } : null
    }
    const onTouchEnd = (event) => {
      const start = touch.current
      const point = event.changedTouches?.[0]
      touch.current = null
      if (!showControls || !start || !point) return
      const move = swipeMove(start, { x: point.clientX, y: point.clientY }, { startedOnBoard: start.board })
      if (move) handleNavigate(move)
    }

    // Add resize observer to handle container size changes
    useEffect(() => {
      if (
        containerRef.current &&
        curPresentation.orientData &&
        !resizeObserver.current
      ) {
        // Initialize transform when component mounts
        setInitTransform()

        // Watch the presenter and its controls (they wrap on a phone and change with the plan's
        // status): the camera keeps what it frames in the room left.
        resizeObserver.current = new ResizeObserver(() => {
          initRef.current()
          controlledView.current?.()
        })

        resizeObserver.current.observe(containerRef.current)
        if (controlsRef.current) resizeObserver.current.observe(controlsRef.current)

        // Cleanup observer on unmount
        return () => {
          resizeObserver.current.disconnect()
          resizeObserver.current = null
        }
      }
    }, [containerRef, curPresentation.orientData])

    useEffect(() => {
      if (!curPresentation.isPlaying) {
        // If we're not playing, don't set up the timer
        liveRef.current?.byHand?.()
        return
      }

      if (played && curPresentation.currentView >= curPresentation.viewpoints.length) return // (moved to its page in the same breath)
      if (!curPresentation.viewpoints[curPresentation.currentView]?.duration) {
        // If there's no duration for the current viewpoint, move to the first one
        setCurPresentation((prev) => ({ ...prev, currentView: 0 }))
        return
      }

      // Set up the timer for auto-progression
      const duration = stepTime(curPresentation.currentView)

      const progressTimer = setTimeout(() => {
        if (
          curPresentation.currentView <
          curPresentation.viewpoints.length - 1
        ) {
          // Move to the next viewpoint
          handleNavigate('next')
        } else if (curPresentation.playOnHover || !showControls) {
          handleRestart()
        } else {
          setCurPresentation((prev) => ({ ...prev, isPlaying: false }))
        }
      }, duration)

      // Clean up the timer when the component unmounts or dependencies change
      return () => {
        clearTimeout(progressTimer)
      }
    }, [curPresentation, initialTransform])

    const handlePlayPause = () => {
      if (!curPresentation.isPlaying) onPlay?.()
      if (curPresentation.isPlaying) {
        // Just stop the auto-progression
        setCurPresentation((prev) => ({ ...prev, isPlaying: false }))
      } else if (
        curPresentation.currentView ===
        curPresentation.viewpoints.length - 1
      ) {
        // If we're at the end, restart, otherwise continue from current position
        startPresentation()
      } else {
        setCurPresentation((prev) => ({ ...prev, isPlaying: true }))
        // setShowNarrative(true)
        // Immediately progress to next viewpoint when resuming
        playing.current = true
        handleNavigate('next')
      }
    }

    // Clean up animations when component unmounts
    useEffect(
      () => () => {
        const currentNodeIds =
          curPresentation.viewpoints[curPresentation.currentView]?.nodeIds
        if (currentNodeIds?.length) {
          cleanupAnimations(currentNodeIds)
        }
      },
      [
        cleanupAnimations,
        curPresentation.currentView,
        curPresentation.viewpoints,
      ]
    )

    // How the focus came to a button here (for Space, below), for as long as the talk is open
    const focusFrom = useRef(null)
    useEffect(() => {
      focusFrom.current = followFocus()
      return () => focusFrom.current.stop()
    }, [])

    // Add keyboard navigation controls
    useEffect(() => {
      // Only add keyboard listeners if showControls is true
      if (!showControls) return

      const handleKeyDown = (e) => {
        // Skip if focus is on an input element, or on the editor of scenes, whose dials the arrows turn. (A key somebody else
        // took is theirs with 3D on alone: off, the slate still walks its notes with the arrows, and the talk goes on all the same.)
        if (
          (solidsHere() && e.defaultPrevented) || e.target.closest?.('[data-scene-editor]') ||
          e.target.tagName === 'INPUT' ||
          e.target.tagName === 'TEXTAREA' ||
          e.target.isContentEditable
        ) {
          return
        }

        // Space on a button reached with the keyboard presses that button, as everywhere: it doesn't play the talk too.
        if (e.code === 'Space' && focusFrom.current?.onKeys(e.target)) return

        switch (e.code) {
          case 'ArrowLeft':
          case 'PageUp':
            handleNavigate('prev')
            e.preventDefault()
            break
          case 'ArrowRight':
          case 'PageDown':
            handleNavigate('next')
            e.preventDefault()
            break
          case 'Space':
            handlePlayPause()
            e.preventDefault()
            break
          default:
            break
        }
      }

      // Add the event listener
      window.addEventListener('keydown', handleKeyDown)

      // Clean up the event listener when component unmounts
      return () => {
        window.removeEventListener('keydown', handleKeyDown)
      }
    }, [showControls, curPresentation, initialTransform])

    // (its last rule is for Firefox alone: with preserve-3d on the live stage's svg, which paints past its box, Firefox
    // draws none of the notes, only the lines: 2026-12-23, scripts/present-words.spec.mjs)
    const styles = `
    .sb-presentation-controls :is(button, a):focus-visible { outline: 2px solid var(--sb-bar-ink); outline-offset: 1px; }
    .sb-presentation-camera {
      transition: transform ${Math.round(slideMs)}ms cubic-bezier(0.4, 0, 0.2, 1);
    }
    @media (prefers-reduced-motion: reduce) {
      .sb-presentation-camera { transition: none; }
      .sb-presentation-camera *, .footer-slide { animation: none !important; transition: none !important; }
    }
    @keyframes glowPulse {
      0% {
        filter: drop-shadow(0 0 3px rgba(255, 215, 0, 0.3));
      }
      50% {
        filter: drop-shadow(0 0 6px rgba(255, 215, 0, 0.8));
      }
      100% {
        filter: drop-shadow(0 0 3px rgba(255, 215, 0, 0.3));
      }
    }

    @keyframes iconGlowPulse {
      0% {
        background-color: rgba(255, 215, 0, 0.3);
      }
      50% {
        background-color: rgba(255, 215, 0, 0.7);
      }
      100% {
        background-color: rgba(255, 215, 0, 0.3);
      }
    }

    .viewpoint-border {
      stroke-dasharray: 5,5;
      stroke-width: 1;
      fill: none;
      pointer-events: none;
    }

    .viewpoint-settings {
      cursor: pointer;
      opacity: 0.7;
      transition: opacity 0.2s;
    }

    .viewpoint-settings:hover {
      opacity: 1;
    }

    .footer-slide {
      transition: transform 0.3s ease-in-out;
      transform: translateY(${showFooter ? '0' : '100%'});
    }
    
    /* Add global SVG optimization styles */
     /* Add hardware acceleration and smoothing for all transformations */
    svg {
      shape-rendering: geometricPrecision !important;
      text-rendering: optimizeLegibility !important;
      image-rendering: optimizeQuality !important;
      transform-origin: 0 0;
      backface-visibility: hidden;
      -webkit-font-smoothing: antialiased;
      -moz-osx-font-smoothing: grayscale;
       -webkit-transform-style: preserve-3d;
      -webkit-backface-visibility: hidden;
      -webkit-perspective: 1000;
      -webkit-transform: translateZ(0);
      transform-style: preserve-3d;
      backface-visibility: hidden;
      perspective: 1000px;
    }
    
    svg path, svg rect, svg circle, svg ellipse, svg line, svg polyline, svg polygon {
      shape-rendering: geometricPrecision !important;
      paint-order: stroke fill markers;
    }
    
    svg text {
      text-rendering: optimizeLegibility !important;
      paint-order: stroke fill;
    }
    
    svg image {
      image-rendering: optimizeQuality !important;
    }

    @supports (-moz-appearance: none) { svg { transform-style: flat; } }
  `

    const narrative = curPresentation.viewpoints?.[curPresentation.currentView]?.narrative || ''
    // A published deck's logo, top left; the caption keeps clear of it (presenterBar.mjs captionPlaceSx).
    const logoShown = !isEditable && !curPresentation.isEmbedded
    // How the viewpoint's narrative stands over the stage, on every screen size: at the foot, over the controls, where the
    // film has it; over the slate's drawing, at the top.
    const captionBox = {
      position: 'absolute',
      ...(isLive ? { bottom: `${Number(wordsFrom + WORDS_OFF)}px`, ...captionPlaceSx(false) } : { top: { xs: 8, sm: 12 }, ...captionPlaceSx(logoShown), ...(isEditable && CAPTION_BY_CLOSE) }),
      boxSizing: 'border-box',
      pointerEvents: 'none',
      bgcolor: dress ? dress.caption.panel : 'background.paper',
      opacity: dress ? 1 : 0.92,
      p: curPresentation.isEmbedded && !isEditable ? '5px' : { xs: 1, sm: 1.5 },
      zIndex: 9,
      borderRadius: 2,
      boxShadow: 3,
      ...(dress && { borderBottom: `4px solid ${dress.caption.accent}` }),
    }
    const captionWords = {
      fontWeight: 500,
      color: dress ? dress.caption.ink : 'text.primary',
      fontSize: 'clamp(16px, 2vw, 32px)',
      ...(dress && { fontFamily: dress.caption.font, fontWeight: 700, ...(dress.caption.upper && { textTransform: 'uppercase' }), ...(dress.caption.italic && { fontStyle: 'italic' }) }),
    }
    const { step, total } = stepOf(curPresentation.currentView, curPresentation.viewpoints, { live: isLive })
    const atEnd = total === 0 || step >= total
    // The published player's own bar (no presenter tools in it): roomy on a phone, every control 48px.
    const roomy = !renderCustomControls
    // The bar says its own colors: a published page has none of the app's, and over a pale talk a bar without one left
    // white words on pale ground. Its ink is the chosen one, or what can be read on the color it has. With 3D turned on
    // only: off, the bar is as it was.
    const barColor = plainColor(curPresentation?.presentationMenuBgColorKey)
    const own = solidsHere(), glass = own && roomy && !chrome
    const barFill = barColor || (chrome ? barShade.bg : glass ? 'rgba(17, 21, 26, 0.86)' : 'shell.main')
    const chosenInk = plainColor(curPresentation?.presentationControlsColorKey)
    const barInk = chosenInk || (own && /^#[0-9a-f]{6}$/i.test(barColor || '') && contrast('#111111', barColor) > contrast('#ffffff', barColor) ? '#111111' : '#fff')
    // what is read on a fill of that ink (the side that is chosen of 2D | 3D)
    const onInk = /^#[0-9a-f]{6}$/i.test(barInk) && contrast('#ffffff', barInk) > contrast('#111111', barInk) ? '#ffffff' : '#111111'
    const playFill = chosenInk || (glass ? barInk : 'primary.main')

    return (
      <>
        <style>{styles}</style>
        {logoShown && (
          <Box
            className="sb-presentation-logo"
            sx={{
              position: 'absolute',
              top: LOGO.top,
              left: LOGO.left,
              width: `${LOGO.width}px`,
              backgroundColor: 'background.paper',
              borderRadius: '4px',
              opacity: 0.9,
              zIndex: 10,
            }}
          >
            <Tooltip
              title={
                curPresentation.logoUrl ? '' : 'Made with Slatebox, the free, open-source team canvas'
              }
            >
              <a
                href="https://slatebox.com"
                target="_blank"
                aria-label="Slatebox"
                rel="noreferrer"
              >
                <img
                  src={curPresentation.logoUrl || '/images/sb_yellow_boxes.svg'}
                  alt="Slatebox"
                  referrerPolicy="no-referrer"
                  style={{ width: '100%' }}
                />
              </a>
            </Tooltip>
          </Box>
        )}
        {/* Controls and Progress */}
        {showControls && (
          <Box
            ref={controlsRef}
            className="sb-presentation-controls"
            sx={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              margin: '0 auto',
              width: 'fit-content',
              // (no wider than the Made with Slatebox mark leaves it: barAndMark.mjs)
              maxWidth: 'min(100%, var(--sb-bar-most, 100%))',
              boxSizing: 'border-box',
              zIndex: 10,
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'center',
              alignItems: 'center',
              gap: (theme) => theme.spacing(1),
              bgcolor: barFill,
              color: chosenInk || (chrome ? (barShade.deep ? '#fff' : chrome.ink) : own ? barInk : ''),
              '--sb-bar-ink': barInk,
              '--sb-bar-on-ink': onInk,
              ...(glass && { backdropFilter: 'blur(10px)' }),
              ...(chrome && { backdropFilter: 'blur(10px)', '& .MuiIconButton-root': { color: barInk } }),
              px: 1,
              pr: 1.5,
              pt: 1,
              pb: 0.5,
              borderTopLeftRadius: '12px',
              borderTopRightRadius: '12px',
              boxShadow: (theme) => theme.shadows[2],
              // A styled deck is full bleed: its controls are one small floating pill.
              ...(chrome && {
                bottom: { xs: 10, sm: 16 }, py: 0.5, pl: 0.75, pr: 0.75, gap: 0.5, flexWrap: 'nowrap', borderRadius: '999px',
                maxWidth: 'min(calc(100% - 20px), var(--sb-bar-most, 100%))', boxShadow: 'none', '& .MuiIconButton-root': { color: barInk, p: 1 },
              }),
              ...(roomy && NAME_GIVES_WAY),
              // The presenter's tools stand in one row wherever there is room for them: a long name ends in dots.
              ...(renderCustomControls && !chrome && ONE_ROW),
              // (under the stage, never over it, while scenes are edited)
              ...(asked?.bar && { left: asked.bar.left, right: 'auto', transform: `translateX(calc(${asked.bar.width / 2}px - 50%))`, margin: 0, bottom: asked.bar.bottom, borderRadius: '999px', bgcolor: 'shell.main', color: '#fff', zIndex: 12, flexWrap: 'nowrap', ...(!chrome && { px: 0.75, py: 0.75 }), ...besidePanelSx(asked.bar.width) }),
              // A phone (360 to 414 wide): icons and a compact counter, all inside the screen (presenterBar.mjs).
              ...phoneBarSx(chrome, { roomy }),
            }}
          >
            {!svgHasLoaded || curPresentation.isAnalyzing ? (
              <>
                <CircularProgress size={48} />
                <Typography
                  variant="overline"
                  sx={{
                    color: barInk,
                  }}
                >
                  Updating...
                </Typography>
              </>
            ) : (
              <>
                {/* (while scenes are edited the controls have the room of the slate beside the panel, and no name) */}
                {!isMobile && !chrome && !pages && !asked?.bar && (
                  <Box className="sb-presentation-name" title={curPresentation.presentationName} sx={{ display: { xs: 'none', md: 'flex' }, alignItems: 'center', minWidth: 0 }}>
                    <Typography
                      variant="h6"
                      noWrap
                      sx={{
                        color: barInk,
                        ...(renderCustomControls && { [NARROW_BAR]: { fontSize: 18 } }),
                      }}
                    >
                      {curPresentation.presentationName}
                    </Typography>
                  </Box>
                )}

                {/* Play/Pause Button (one page alone has nothing to play) */}
                {pages !== 1 && <Tooltip
                  title={
                    !curPresentation.isPlaying
                      ? 'Play presentation'
                      : 'Pause presentation'
                  }
                >
                  <Button
                    className="sb-presentation-play"
                    aria-label={!curPresentation.isPlaying ? 'Play presentation' : 'Pause presentation'}
                    onClick={handlePlayPause}
                    variant="contained"
                    sx={{
                      minWidth: 'auto',
                      width: chrome ? 40 : 48,
                      height: chrome ? 40 : 48,
                      borderRadius: '50%',
                      p: 0,
                      bgcolor: playFill,
                      color: barColor || (glass ? '#11151a' : ''),
                      '&:hover': {
                        bgcolor: playFill,
                        opacity: 0.8,
                      },
                    }}
                  >
                    {!curPresentation.isPlaying ? (
                      <PlayArrowIcon />
                    ) : (
                      <PauseIcon />
                    )}
                  </Button>
                </Tooltip>}

                {/* Navigation Controls - Only show when not playing */}
                {!curPresentation.isPlaying && (
                  <Box className="sb-presentation-nav" sx={{ display: 'flex', gap: 1 }}>
                    {/* Previous on every step past the cover (the first step goes back to it); none on the cover. */}
                    {step > 0 && (
                      <Tooltip title="Previous">
                        <IconButton
                          aria-label="Previous"
                          onClick={() => handleNavigate('prev')}
                          sx={{
                            color: barInk,
                          }}
                        >
                          <NavigateBeforeIcon />
                        </IconButton>
                      </Tooltip>
                    )}

                    {/* Restart only on the last step; Next on every other. */}
                    {atEnd ? step > 0 && (
                      <Tooltip title="Restart">
                        <IconButton
                          aria-label="Restart"
                          onClick={handleRestart}
                          sx={{
                            color: barInk,
                          }}
                        >
                          <ReplayIcon />
                        </IconButton>
                      </Tooltip>
                    ) : (
                      <Tooltip title="Next">
                        <IconButton
                          aria-label="Next"
                          onClick={() => handleNavigate('next')}
                          sx={{
                            color: barInk,
                          }}
                        >
                          <NavigateNextIcon />
                        </IconButton>
                      </Tooltip>
                    )}
                  </Box>
                )}

                {renderCustomControls?.()}
                {renderViewerControls?.()}

                {/* Progress indicator: only when there are steps to take ("0 / 0" reads as broken). */}
                {(before ? pages > 1 && step >= before : total > 0) && (
                <Tooltip title={pages ? 'Pages' : 'Presentation steps'}>
                  <Box
                    className="sb-presentation-steps"
                    sx={{
                      width: chrome ? 'auto' : 56,
                      minWidth: chrome ? 52 : undefined,
                      px: chrome ? 1.25 : 0,
                      height: chrome ? 32 : 56,
                      fontSize: chrome ? 13 : undefined,
                      fontWeight: chrome ? 700 : undefined,
                      borderRadius: chrome ? '999px' : '50%',
                      bgcolor: barInk,
                      color:
                        plainColor(curPresentation?.presentationMenuBgColorKey) || '#000',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {pages ? `${step + 1 - before} / ${total + 1 - before}` : `${step} / ${total}`}
                  </Box>
                </Tooltip>
                )}

                {ending}
                {!isEditable && !isMobile && !phone && (ending ? null : (
                  // One line always: in a narrow frame (the site's 349px showcase) the link wrapped to two lines. The
                  // pill is nowrap, so on a narrow screen the link drops to 14px (the step count is 13px) rather than
                  // squeezing the Play button.
                  <Box sx={{ display: 'flex', alignItems: 'center', whiteSpace: 'nowrap', flexShrink: 0, ...(chrome && { fontSize: { xs: 14, sm: 'inherit' } }) }}>
                    <a
                      href={baseUrl}
                      {...frameLinkProps(inFrame())}
                      style={{
                        color: barInk,
                      }}
                    >
                      {Meteor.user() ? (
                        <>Your dashboard &rarr;</>
                      ) : (
                        <>Create your own &rarr;</>
                      )}
                    </a>
                  </Box>
                ))}
              </>
            )}
          </Box>
        )}

        {/* The live canvas (a styled deck) or the SVG container */}
        <div
          ref={containerRef}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          style={{
            width: '100%',
            height: '100%',
            overflow: 'hidden',
            // A swipe steps the presentation; two fingers still zoom the page.
            touchAction: showControls ? 'pinch-zoom' : undefined,
            position: 'relative',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            // a styled deck's bar floats this far above the foot: the pictures' credit stands clear of it (livePresenter.mjs)
            ...(chrome && showControls && { '--sbp-bar-gap': '16px' }),
            // (a color, under any background picture the slate's drawing has)
            ...(dress && { backgroundColor: dress.ground }),
            ...(asked?.stage && { background: asked.ground }),
          }}
          data-presentation-style={dress?.id}
          // (what the drawing stands on, in both of the app's modes: canvasTheme.mjs shownStyle)
          data-board-ground={dress?.ground}
        >
          {isLive ? (
            <div style={asked?.stage ? { position: 'absolute', ...asked.stage, borderRadius: 12, overflow: 'clip', boxShadow: '0 1px 6px rgba(0,0,0,.18)' } : { display: 'contents' }}>
            <LiveStage
              ref={liveRef}
              deck={liveDeck}
              slateJSON={slateJSON}
              loadSlate={stepSlateLoader(liveDeck)}
              name={curPresentation.presentationName}
              onReady={() => setSVGHasLoaded(true)}
              onFailed={() => onFailed?.()}
              bottomInset={barHigh}
              words={captioned ? wordsHigh : null}
              covers={covers}
              onTap={() => { if (showControls) handleNavigate('next') }}
              onLift={onLift}
              sound={sound}
              shaped={asked?.shaped ?? null}
              told={asked?.shaped && captioned && curPresentation.showNarrative && curPresentation.viewpoints?.length === liveDeck?.steps?.length ? curPresentation.viewpoints.map((one) => one.narrative) : null}
            />
            </div>
          ) : drawingLeftOut ? (
            <Box role="status" sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3, textAlign: 'center' }}>
              <Typography sx={{ maxWidth: 420, color: 'inherit' }}>{DRAWING_LEFT_OUT}</Typography>
            </Box>
          ) : (
          <div
            className="sb-presentation-camera"
            dangerouslySetInnerHTML={{ __html: drawing }}
            style={{
              position: 'absolute',
              width: '100%',
              height: '100%',
              transformOrigin: '0 0',
              transform: `${transform}`,
            }}
          />
          )}
        </div>
        {/* What changed, for a screen reader: the step and its narrative (a live deck says its own,
            with the notes it lights). */}
        {/* 1px, in px: MUI reads width: 1 as 100%, which parked a whole screen of hidden box below the stage. */}
        <Box aria-live={isLive ? 'off' : 'polite'} aria-hidden={isLive || undefined} sx={{ position: 'absolute', top: 0, left: 0, width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap' }}>
          {curPresentation.currentView >= 0 && curPresentation.viewpoints?.length
            ? (total > 0 ? `${step} of ${total}${narrative ? ': ' + narrative : ''}` : narrative) : ''}
        </Box>
        {/* The viewpoint's narrative, on every screen size. */}
        <div ref={asked?.stage ? stageRef : null} style={asked?.stage ? { position: 'absolute', ...asked.stage, pointerEvents: 'none', zIndex: 9 } : { display: 'contents' }}>
          {(!isLive || captioned) && !asked?.shaped && curPresentation.showNarrative && narrative && (
            <Box ref={narrativeRef} sx={captionBox}>
              <Typography variant="h4" align="center" className="sb-presentation-narrative" sx={captionWords}>
                {narrative}
              </Typography>
            </Box>
          )}
          {/* As large as any step's words make it, unseen: where the live stage's camera keeps above them (wordsHigh). */}
          {captioned && (
            <Box ref={measureRef} aria-hidden sx={{ ...captionBox, visibility: 'hidden' }}>
              <Typography variant="h4" component="div" align="center" sx={captionWords} />
            </Box>
          )}
        </div>
      </>
    )
  }
)

export default BasePresent
