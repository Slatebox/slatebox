/* eslint-disable one-var */
/* eslint-disable no-nested-ternary */
/* eslint-disable react/no-array-index-key */
/* eslint-disable consistent-return */
/* eslint-disable no-underscore-dangle */
/* eslint-disable no-restricted-syntax */
import React, { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react'
import { Meteor } from 'meteor/meteor'
import TextField from '@mui/material/TextField'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import Button from '@mui/material/Button'
import MenuItem from '@mui/material/MenuItem'
import Box from '@mui/material/Box'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import SvgIcon from '@mui/material/SvgIcon'
import Grid from '@mui/material/Grid2'
import PublishIcon from '@mui/icons-material/Publish'
import SettingsIcon from '@mui/icons-material/Settings'
import AutoFixHighIcon from '@mui/icons-material/AutoFixHigh'
import PaletteIcon from '@mui/icons-material/Palette'
import SpeakerNotesIcon from '@mui/icons-material/SpeakerNotes'
import MoreHorizIcon from '@mui/icons-material/MoreHoriz'
import Chip from '@mui/material/Chip'
import Popover from '@mui/material/Popover'
import CircularProgress from '@mui/material/CircularProgress'
import List from '@mui/material/List'
import ListItemButton from '@mui/material/ListItemButton'
import ListItemText from '@mui/material/ListItemText'
import SendIcon from '@mui/icons-material/Send'
import Tooltip from '@mui/material/Tooltip'
import PublishStatus from './library/PublishStatus'
import HistoryIcon from '@mui/icons-material/History'
import DeleteIcon from '@mui/icons-material/Delete'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import FormGroup from '@mui/material/FormGroup'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import cloneDeep from 'lodash.clonedeep'
import CodeIcon from '@mui/icons-material/Code'
import { stepAgain } from '../../api/common/speaker-notes.mjs'
import CloseIcon from '@mui/icons-material/Close' // Add this import at the top with other imports
import { Slatebox } from 'slateboxjs'
import '../../api/client/stickyShape'
import BasePresent from './presentations/BasePresent'
import { currentPresentation, isPresentOpen, openRoom, presenterWindowOpen, slateBackgroundColorAtom } from '../jotai/atoms'
import CONSTANTS from '../../api/common/constants'
import calculateViewpointMetrics from './presentations/calculateViewpointMetrics'
import { presentationEmbed } from './presentations/presentationEmbed.mjs'
import { presentationShareUrl, presentationShareLinks } from './presentations/presentationShare.mjs'
import { PHONE_QUERY, refineButtonSx, toolColor } from './presentations/presenterBar.mjs'
import { nearestStep, ownPageDeck } from './presentations/designPlay.mjs'
import buildFallbackPresentation, { reconcileViewpoints } from './presentations/buildFallbackPresentation.mjs'
import { lanesToDraw, workshopScenes, workshopScenesKey } from './presentations/workshopScenes.mjs'
import prepareSlateSurface, { retakeStage, stageFollowsHidden } from './presentations/prepareSlateSurface'
import { hiddenNotes } from '../common/hiddenNotes.mjs'
import LeftOutLines from './presentations/LeftOutLines'
import EmptyPhotoPlace from './presentations/EmptyPhotoPlace'
import { emptyPlaces, emptyPlacesWords } from '../../api/common/design/empty-place.mjs'
import { pagesSeen } from '../../api/common/design/piece.mjs'
import { readPages } from '../../api/common/design/pages.mjs'
import { calmMotion, focusNote } from '../common/note-focus.mjs'
import { photosDrawn, photosNotShown } from './presentations/photosNotShown.mjs'
import { layoutNotes } from './presentations/presentationFraming.mjs'
import { leftOutAfter } from './presentations/leftOutWords.mjs'
import { cssUrl } from './presentations/presentationBackground.mjs'
import {
  extractPresentationLayout,
  findPresentationViewpointElements,
  withPresentationTimeout,
} from './presentations/presentationRuntime.mjs'
import { changedByHand, completeDeck, isTrivialLayout, planFailureReason, playedSteps, presentedDeck, publishOffer, refineGlow, workshopDeck } from './presentations/presentationPlan.mjs'
import { planArrival } from './presentations/presentationSteps.mjs'
import { carryImages, composeDeck, pictureSlots, remixDirection } from './presentations/presentationCompose.mjs'
import { pushInDeckRecord } from './presentations/presentationPushIns.mjs'
import { replaceInOwnStep } from '../../api/client/replaceSlate.mjs'
import { hasStyleOriginal, isBakedDeck, ownLayout, ownNotesOf, playableDeck, playsLook, playsWornStyle, revertToOriginal, revertedPresentation, wearStyle, withOwnSteps } from './presentations/presentationBake.mjs'
import { layoutOfNodes, wordless } from '../../api/common/slate-layout-core.mjs'
import { carried, isHiddenLine, withoutMarks } from '../../api/common/hidden-lines.mjs'
import { keptByHand } from '../../api/common/refinement-words.mjs'
import { ledAgain, lookOn, missingNotes, sameOrient, stageCopy, stageLook, whenDrawn } from './presentations/stageCopy.mjs'
import { useCleanStage } from './presentations/useCleanStage.js'
import { showReverted } from './presentations/revertedStage.mjs'
import { SMALL_LOOK, smallLayout } from './presentations/smallTalk.mjs'
import { savesAnswered, savesWaiting } from '../../api/client/connectionWatch'
import { composeInfographicDeck } from './presentations/presentationInfographic.mjs'
import { slateCarriesFacts } from './infographics/factsModel.mjs'
import StyleSheet from './presentations/StyleSheet'
import { picturesNeedHttpsHere } from '../../api/common/design/parts.mjs'
import SpeakerNotes from './presentations/SpeakerNotes'
import PayNotice from './PayNotice'
import { plainColor } from '../../api/common/svg-values.mjs'
import { solidsHere } from '../../api/common/solids/flag.mjs'
import { LiftButton, LiftOptions, liftState, simple2D } from './presentations/LiftButton'
import { drawsSolids, flatWords } from './presentations/liftLoader.mjs'
import { liftAsk } from '../../api/common/lift-ask.mjs'
import { keepIn3D, keyed, liftScenes, liftedSteps, stepFields, withLifts, withScenes } from '../../api/common/presentation-lift.mjs'
import { SoundButton, SoundOptions } from './presentations/SoundButton'
import useTalkSound from './presentations/useTalkSound'
import { useParams } from '../router'
import { pageProjectKey } from '../../api/client/pageProjectKey'

// How long Publish waits for a change of the slate that is still being saved.
const SAVE_WAIT_MS = 3000
// How long the presenter waits for the AI's plan before it keeps the automatic one.
// The server stops at 30 s (PLAN_TIME_LIMIT_MS: the model's slowest answers in a day took 24.5 s), and finds the
// deck's pictures in what is left of 32 s (DECK_TIME_LIMIT_MS). Only while a second model races the first (the
// presentation part's fallback, AI control) does the server keep planning, up to 60 s (PLAN_RACING_LIMIT_MS); this is
// that and the way back.
const PLAN_TIMEOUT_MS = 63_000
// Past the server's own 30 s (and the way back) a plan still coming can only be the second model's: then, and only
// then, the presenter says so.
const PLAN_SECOND_MODEL_AFTER_MS = 31_000
const PLANNING = 'Planning with Slatebox…'
const PLANNING_SECOND = 'Still planning, trying a second model…'
const noPlan = (why) => `Slatebox's plan is unavailable: ${why}${/[.!?]$/.test(why) ? '' : '.'} Showing an automatic grouping of the slate.`
// A plan the model was too slow for (or could not be reached for) is worth asking for again: the provider is often
// quicker on a second try. A missing key or a refusal by the meter is not (PayNotice has its own way on).
const planRetryable = (notice) => typeof notice === 'string' && notice.startsWith("Slatebox's plan is unavailable:") && /took too long|could not be reached/i.test(notice)
// What the presenter says when the planner answered without a plan: an empty slate is just said.
const noticeFor = (result) => (result.trivial ? null : result.empty ? result.reason : noPlan(planFailureReason(result)))
// A saved deck played over the slate as it is now: notes that are gone are left out, notes added
// since it was made are shown (see completeDeck). Its steps play in its own order: a board's lanes
// open only the automatic sequence, never a deck someone kept (their cards are brought up to date).
const playDeck = (viewpoints, layout, scenes) => completeDeck(reconcileViewpoints(viewpoints, layout, scenes, { inOrder: true }), layout)
const CHANGED = 'This presentation was changed in the meantime.'
const REVERTED_WITHOUT = 'The original is back, but some of its lines are missing. Look through your steps.'
const changedMeanwhile = (error) => error?.error === 'presentation-changed'
// A deck with its look (an art direction and a style) is composed from the slate as it is now:
// its steps are the viewpoints played (somebody's own, when they changed them), its look what the live canvas draws. → { viewpoints, look }
// or null for a deck without a look.
function styledDeck(saved, layout) {
  // A style the slate wears: its deck is the camera over the slate's own notes and art.
  if (isBakedDeck(saved?.deck)) return { viewpoints: saved.deck.steps, look: { deck: saved.deck, direction: saved.direction, style: saved.style || saved.deck.style } }
  if (!saved?.direction?.steps || !layout) return null
  try {
    const deck = composeDeck(layout, saved.direction, { style: saved.style || saved.direction.style })
    return { viewpoints: playedSteps(saved, deck.steps, layout), look: { direction: saved.direction, style: deck.style } }
  } catch (error) {
    console.error('The styled deck could not be composed:', error)
    return null
  }
}
// An infographic slate's deck from its section groups as they are now (one flight each), or null for any other slate.
function infographicDeck(live) {
  try {
    const json = JSON.parse(stageCopy(live) || 'null')
    return slateCarriesFacts(json) ? composeInfographicDeck(null, json) : null
  } catch (error) {
    console.error('The infographic deck could not be composed:', error)
    return null
  }
}
// A copy of the slate for the live canvas the presenter plays on (never saved back).
function slateCopy(slate) {
  try {
    return slate?.exportJSON?.() ?? null
  } catch {
    return null
  }
}

/** The presenter's bar a button stands in, or the button itself. */
const barOf = (button) => button?.closest?.('.sb-presentation-controls') ?? button

function getDominantColor(image) {
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  canvas.width = 1
  canvas.height = 1
  ctx.drawImage(image, 0, 0, 1, 1)
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data
  canvas.remove()
  return `rgb(${r}, ${g}, ${b})`
}

/**
 * The presenter's player for a slate on the canvas: the slate's presentation (its viewpoints,
 * built from the slate's analysis) played over the slate's own SVG. A local sequence plays at
 * once; for someone who may edit the slate (`canAuthor`), the saved deck or the AI's plan then
 * replaces it, with the controls to refine, edit and publish it. Anyone else plays the published
 * deck, or the local sequence. `workshop` is the slate's workshop (or, on a slate of many boards,
 * `[{ id, workshop }]`): its lanes open the sequence.
 * `live` (presenting to everyone): { onDeck(deck), onViewChange(step), onFail(message), resume },
 * where `resume` ({ deck, step }) is the session this presenter already leads.
 */
export default function PresentSlate({ slate, canAuthor = false, workshop = null, live = null }) {
  const authoring = canAuthor && !live
  const { id: address } = useParams()
  // Music and transition sounds (docs/presentation-sound.md): off until somebody who may edit turns them on for the slate
  const { hooks: soundHooks, talk: talkSound, step: soundStep } = useTalkSound({ shareId: slate?.shareId, address, projectKey: pageProjectKey(), canEdit: authoring })
  // Presenting to everyone is led by someone who may edit the slate: their presentation is
  // planned with the AI too, before the session starts (a session already led is resumed as is).
  const livePlanning = Boolean(live && !live.resume)
  // A live session this presenter already leads, as it was when the presenter opened.
  const resume = useRef(live?.resume ?? null).current
  const containerRef = useRef(null)
  const refMethods = useRef(null)
  const [curPresentation, setCurPresentation] = useAtom(currentPresentation)
  const [slateRawSVG, setRawSvg] = useState(null)
  const slateBackground = useAtomValue(slateBackgroundColorAtom)
  const [transform, setTransform] = useState('')
  const [presentationId, setPresentationId] = useState(null)
  const [currentVersion, showVersion] = useState(null)
  // (the version set last, known at once: the page is drawn a moment later)
  const versionNow = useRef(null)
  const setCurrentVersion = (version) => { versionNow.current = version; showVersion(version) }
  const [
    slateHasChangedSincePresentationWasCreated,
    setSlateHasChangedSincePresentationWasCreated,
  ] = useState(false)
  // What Present's own plan call said of the deck it opened with (refineGlow): null until it answers.
  const analyzedChange = useRef(null)
  const [viewpointSettingsAnchorEl, setViewpointSettingsAnchorEl] =
    useState(null)
  const [slatePresentations, setSlatePresentations] = useState([])
  // The deck the public link plays when someone else published it, for whoever may take it down.
  const [publishedByOther, setPublishedByOther] = useState(null)
  // false: here by the project's link alone, which publishes nothing (the server's answer)
  const [mayPublish, setMayPublish] = useState(true)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [refinementAnchorEl, setRefinementAnchorEl] = useState(null)
  // The style sheet: one-click styles and the chat that refines the deck.
  const [styleAnchorEl, setStyleAnchorEl] = useState(null)
  // Whether the slate keeps an original (Revert to original): read once when the style sheet opens
  // and after each change of style there, not on every render (it exports the whole slate).
  const [styleCanRevert, setStyleCanRevert] = useState(false)
  // Presenter view: the presenter's own speaker notes, the next step and a clock (SpeakerNotes.jsx).
  const [notesOpen, setNotesOpen] = useState(false)
  // A styled deck's "More" sheet: versions, settings, publishing and sharing.
  const [moreAnchorEl, setMoreAnchorEl] = useState(null)
  const [settingsAnchorEl, setSettingsAnchorEl] = useState(null)
  const [versionAnchorEl, setVersionAnchorEl] = useState(null)
  const [customPromptValue, setCustomPromptValue] = useState('')
  const [baseUrl, setBaseUrl] = useState(Meteor.settings.public.baseUrl)
  const [publishMessage, setPublishMessage] = useState(null)
  // Whether the deck this page has came with the marks of its hidden lines (hidden-lines.mjs). A live talk led again after a
  // reload has it as followers do, without: a blank line of that one is never taken as meant.
  const marked = useRef(true)
  // Somebody else changed this presentation: nothing was saved over it. at: 'step' (a step is being written) or 'page'; { busy, error }
  const [meanwhile, setMeanwhile] = useState(null)
  const [emptyPhoto, setEmptyPhoto] = useState(null) // { places, words } while Publish says that a photo place is empty
  const setPresentOpen = useSetAtom(isPresentOpen)
  const [leftOutLines, setLeftOutLines] = useState(null) // { lines, error, busy } while publishing asks about them
  const [showViewpointBorders, setShowViewpointBorders] = useState(false)
  const [activeViewpointSettings, setActiveViewpointSettings] = useState(null)
  const [localNarrative, setLocalNarrative] = useState('')
  const [localDuration, setLocalDuration] = useState(3)
  const [editingViewpointIndex, setEditingViewpointIndex] = useState(null)
  const [scenePosition, setScenePosition] = useState(0)
  const [manualViewpointChanges, setManualViewpointChanges] = useState({})
  const [showFooter, setShowFooter] = useState(false)
  // Add a new state variable for dimming
  // The AI planner is planning the slate; the local plan stays playable meanwhile.
  const [planning, setPlanning] = useState(false)
  // Still planning past the server's own limit: a second model is racing the first (PLAN_SECOND_MODEL_AFTER_MS).
  const [planningSecond, setPlanningSecond] = useState(false)
  useEffect(() => {
    if (!planning) { setPlanningSecond(false); return undefined }
    const timer = setTimeout(() => setPlanningSecond(true), PLAN_SECOND_MODEL_AFTER_MS)
    return () => clearTimeout(timer)
  }, [planning])
  // Why the presentation playing is the automatic one and not the AI's plan.
  const [planNotice, setPlanNotice] = useState(null)
  const [picturesHint, setPicturesHint] = useState(null)
  // A plan the meter refused (no Pro, the included amount used up): the pay sheet's action beside
  // the notice, and a count that asks for the plan again once paid.
  const [planRefusal, setPlanRefusal] = useState(null)
  const [planAgain, setPlanAgain] = useState(0)
  const refusalOfPlan = (result) => (result?.pay ? { code: result.code, reason: result.reason, pay: result.pay } : null)
  // Slatebox's plan, arrived while the person is past the start of the local one: theirs to use.
  const [readyPlan, setReadyPlan] = useState(null)
  // Where the person is now, for a plan that arrives later (see planArrival).
  const nowShowing = useRef({ view: -1, viewpoints: [], staysPaged: () => false })
  // Whether the deck playing is a kept one (saved, edited, published), not the automatic sequence.
  const keptDeck = useRef(false)
  // A design is presented as its link plays it: page by page, each piece once (designPlay.mjs). Only what is played: the presentation's
  // own steps are the ones that are kept, changed and published. They play themselves while their scenes are shown for editing, and
  // once somebody changed one or put one in 3D, as they then do for a visitor.
  const stageJSON = useCleanStage(curPresentation.slateJSON, slate)
  const [upright] = useState(() => Boolean(window.matchMedia?.(`${PHONE_QUERY} and (orientation: portrait)`)?.matches))
  const room = useAtomValue(openRoom)
  const pagesFor = (viewpoints, look) => (live || !look ? null : ownPageDeck({ viewpoints, deck: look.deck, changed: manualViewpointChanges, slateJSON: stageJSON, room }, { upright }))
  const itsPages = useMemo(() => pagesFor(curPresentation.viewpoints, curPresentation.deckLook),
    [Boolean(live), curPresentation.viewpoints, curPresentation.deckLook, manualViewpointChanges, stageJSON, room])
  // The slate's own drawing, where a step's boundaries and its narrative can be seen: not a talk with a look, on its live stage.
  const onItsDrawing = !curPresentation.deckLook || Boolean(curPresentation.deckLook.stage)
  const scenesSwitch = onItsDrawing || Boolean(itsPages), scenesShown = showViewpointBorders && scenesSwitch
  const paged = scenesShown ? null : itsPages
  const stepsPlayed = paged?.steps.length ?? curPresentation.viewpoints?.length ?? 0
  // the presentation's own step that is on the screen: 3D and the speaker notes are kept with it
  const stepHere = paged ? nearestStep(paged.steps[Math.max(0, curPresentation.currentView)], curPresentation.viewpoints) : curPresentation.currentView
  // (a room's cards are kept with a step too: RoomChrome.jsx)
  useEffect(() => {
    const stepsOfPages = paged ? paged.steps.map((step) => nearestStep(step, curPresentation.viewpoints)) : null
    setCurPresentation((prev) => (JSON.stringify(prev.stepsOfPages ?? null) === JSON.stringify(stepsOfPages) ? prev : { ...prev, stepsOfPages }))
  }, [paged])
  // (while one of the bar's windows is open, a room's badge makes room for it in a narrow window: room-chrome.mjs badgeAway)
  const barWindow = Boolean(drawerOpen || moreAnchorEl || styleAnchorEl || refinementAnchorEl || settingsAnchorEl || versionAnchorEl)
  const setWindowOpen = useSetAtom(presenterWindowOpen)
  useEffect(() => { setWindowOpen(barWindow); return () => setWindowOpen(false) }, [barWindow])
  const pagedBefore = useRef(null)
  useLayoutEffect(() => {
    const before = pagedBefore.current, { currentView, viewpoints } = curPresentation
    pagedBefore.current = paged
    // (a room's join card that comes before the pages moves them on by one)
    if ((Boolean(before) === Boolean(paged) && (before?.before ?? 0) === (paged?.before ?? 0)) || currentView < 0) return
    refMethods.current?.goToStep?.(nearestStep((before?.steps ?? viewpoints)[currentView], paged?.steps ?? viewpoints))
  }, [paged])
  nowShowing.current = { view: curPresentation.currentView, viewpoints: curPresentation.viewpoints, staysPaged: (deck) => Boolean(paged && pagesFor(deck.viewpoints, deck.look)) }
  // The slate could not be drawn for presenting: said to everyone, whatever their role.
  const [surfaceFailed, setSurfaceFailed] = useState(false)

  function processViewpoints(vps, preziData, multiplier = 1) {
    const processedViewpoints = vps.map((viewpoint) => {
      const metrics = calculateViewpointMetrics(viewpoint.nodeIds, preziData)

      if (!metrics) return viewpoint

      // Calculate scale (will be used in WITH_EFFECTS and OFF modes)
      const containerRect = containerRef.current.getBoundingClientRect()
      const scaleX = (containerRect.width * multiplier) / metrics.width
      const scaleY = (containerRect.height * multiplier) / metrics.height
      const scale = Math.min(scaleX, scaleY)
      const debugNarrative = viewpoint.narrative

      return {
        ...viewpoint,
        x: metrics.centerX,
        y: metrics.centerY,
        width: metrics.width,
        height: metrics.height,
        scale,
        narrative: debugNarrative,
      }
    })
    return processedViewpoints
  }

  useEffect(() => {
    if (!authoring) return
    async function fetchPresentations() {
      const getPrezis = await Meteor.callAsync(
        CONSTANTS.methods.presentations.forPlayer,
        {
          slateShareId: slate?.shareId,
          asPublished: false,
        }
      )
      // Another version shows since this was asked, and asked again for: a late answer here would bring the one before back, and
      // two of them would go on taking turns.
      if (versionNow.current !== currentVersion) return
      const sps = getPrezis.presentations
      setSlatePresentations(sps)
      setPublishedByOther(getPrezis.publishedByOther ?? null)
      setMayPublish(getPrezis.mayPublish !== false)

      setSlateHasChangedSincePresentationWasCreated(
        refineGlow(analyzedChange.current, getPrezis.slateHasChangedSincePresentationWasCreated)
      )
      // The version showing, else this person's latest (a refined deck, never the published one it came from).
      const workingPresentation = presentedDeck(sps, currentVersion)
      setPresentationId(workingPresentation?._id)
      setCurrentVersion(workingPresentation?.version)
      setCurPresentation((prev) => ({
        ...prev,
        showNarrative: workingPresentation?.showNarrative ?? true,
        autoplayOnPublish: workingPresentation?.autoplayOnPublish ?? false,
        isPublic: workingPresentation?.isPublic ?? false,
        isEmbedded: workingPresentation?.isEmbedded ?? false,
        playOnHover: workingPresentation?.playOnHover ?? false,
        presentationMenuBgColorKey: getPrezis?.presentationMenuBgColorKey,
        presentationControlsColorKey: getPrezis?.presentationControlsColorKey,
      }))
      setManualViewpointChanges(
        workingPresentation?.viewpointsManuallyChanged ?? {
          deleted: [],
          updated: [],
        }
      )
    }
    fetchPresentations()
  }, [curPresentation.isAnalyzing, planning, publishMessage, currentVersion])

  // this will init the transform and restart the presentation
  useEffect(() => {
    if (containerRef.current && curPresentation.orientData) {
      // Always calculate and store initial transform to center the slate
      refMethods.current.setInitTransform()
    }
  }, [containerRef.current, curPresentation.orientData])

  // The slate as a plan sees it: without a worn style's own title cards, captions and art.
  const asPlanned = (layout) => ownLayout(layout, (noteId) => (slate.v2 || slate).nodes?.one?.(noteId)?.options,
    { worn: Boolean((slate.v2 || slate).options?.style?.id) })

  // A deck replaces the one being played, from its start (the overview). stay: the same pages play on, so nobody is moved.
  const applyDeck = (deck, { stay = false } = {}) => {
    keptDeck.current = Boolean(deck.kept)
    setReadyPlan(null)
    if (!stay) refMethods.current?.handleRestart()
    // A styled deck plays on the live canvas, over a copy of the slate (a slate with boards has none
    // until a kept style arrives: its automatic sequence plays over the slate's drawing).
    setCurPresentation((prev) => ({ ...prev, presentationName: deck.name || prev.presentationName, viewpoints: deck.viewpoints, ...(deck.look ? { deckLook: deck.look, slateJSON: prev.slateJSON ?? stageCopy(slate) } : {}) }))
  }
  // Slatebox's plan has arrived. At the start of the local plan it takes its place unseen; past
  // the start the person is never moved: the plan waits for them to use it ("Use it"). A live
  // presenter has not started the session yet, so the deck is theirs at once.
  const arrive = (deck, { live: leading = false } = {}) => {
    if (!leading && nowShowing.current.staysPaged(deck)) applyDeck(deck, { stay: true })
    else if (leading || planArrival(nowShowing.current.view, nowShowing.current.viewpoints) === 'swap') applyDeck(deck)
    else setReadyPlan(deck)
  }

  useEffect(() => {
    let isMounted = true
    const scenes = workshopScenes(workshop)

    const analyzeSvg = async () => {
      let surface
      setSurfaceFailed(false)
      try {
        surface = await prepareSlateSurface(slate, { drawn: lanesToDraw(workshop), workshop })
      } catch (err) {
        console.error('Failed to draw the slate for presenting:', err)
        if (isMounted) {
          setSurfaceFailed(true)
          live?.onFail('This slate could not be drawn for the presentation. Close the presenter and try again.')
        }
        return
      }
      try {
        if (!isMounted) return
        // save the raw SVG for publishing prior to any manipulation
        setRawSvg(surface.rawSvg)
        if (surface.backgroundImage && containerRef.current) {
          containerRef.current.style.backgroundImage = cssUrl(surface.backgroundImage)
          containerRef.current.style.backgroundSize = 'cover'
          containerRef.current.style.backgroundPosition = 'top center'
          // set the background of parent element of containerRef.current to match the dominant color of the image
          const image = new Image()
          image.src = surface.backgroundImage
          image.onload = () => {
            if (containerRef.current) containerRef.current.parentElement.style.background = getDominantColor(image)
            image.remove()
          }
        }
        const preziData = surface.layout
        const ownData = asPlanned(preziData)

        // Install a complete local presentation before asking for a better one. Presentation
        // rendering must not depend on a provider key or a saved deck, and the local sequence
        // stays playable while the planner works.
        const fallback = buildFallbackPresentation(ownData, slate.options.name, { scenes })
        // A workshop's local sequence plays as a styled deck that keeps its lanes in the host's order: a title, a
        // push-in per lane, a pull-back and an ending (workshopDeck), as the server's plan of it does. It plays over
        // the board's own drawing, dressed in the deck's style (the slate's, else the workshop style: boardDress).
        let boardStyle = null
        if (scenes.length && !isTrivialLayout(preziData)) {
          const wrapped = workshopDeck(fallback.viewpoints, preziData, { name: slate.options.name, scenes, style: slate.options.style })
          fallback.viewpoints = wrapped.viewpoints
          boardStyle = wrapped.style
        }
        // The local deck, styled: the slate's kind picks its style, composed at once (no AI). A
        // workshop (its lanes are drawn by the host, not notes) and a slate of one or two notes
        // play over the slate's SVG instead; with 3D on, a slate that small has the live stage too (smallTalk.mjs).
        const styledOK = !scenes.length && !isTrivialLayout(ownData)
        // An infographic slate plays section group by section group over its own notes (presentationInfographic.mjs),
        // wherever it is: the infographics switch gates only making new ones, never how a slate plays.
        const graphic = infographicDeck(slate)
        const local = !graphic && styledOK ? pushInDeckRecord({ layout: ownData, name: slate.options.name, scenes }) : null
        const smallStage = solidsHere() && !scenes.length && !graphic && smallLayout(ownData) ? stageCopy(slate) : null
        const localLook = graphic ? { deck: graphic, direction: null, style: graphic.style } : local ? { direction: local.direction, style: local.style } : smallStage ? SMALL_LOOK : null
        // A kept deck plays in its kept style, boards or not: a style the slate wears is on the
        // slate itself, so its deck is the camera over the slate's notes, lanes and cards included.
        const styledDeckOf = (saved) => (playsLook(saved, { boards: scenes.length > 0, trivial: isTrivialLayout(preziData) }) ? styledDeck(saved, preziData) : null)
        // A kept automatic deck gives the local sequence its steps in 3D (docs/3d.md), and nothing else.
        const in3D = (played, kept) => (solidsHere() && kept?.automatic ? keepIn3D(played, kept.viewpoints) : played)
        // The local sequence plays first; a kept deck that arrives says so (applyDeck).
        keptDeck.current = false
        // A pair of notes already has its local steps, so there is no model to wait for.
        const trivial = isTrivialLayout(preziData)
        setPlanning((authoring || livePlanning) && !resume && !trivial)
        setReadyPlan(null)
        setPlanNotice(null)
        setPlanRefusal(null)
        setCurPresentation((prev) => ({
          ...prev,
          isAnalyzing: false,
          orientData: surface.orient,
          slateSVG: surface.svg,
          slateJSON: styledOK || graphic ? stageCopy(slate) : null,
          boardStyle,
          ...(smallStage && { slateJSON: smallStage }),
          presentationData: preziData,
          presentationName: fallback.name,
          deckLook: localLook,
          viewpoints: graphic ? graphic.steps : local ? local.viewpoints : processViewpoints(fallback.viewpoints, preziData),
        }))

        if (resume) {
          // Back in a live session this tab leads: the deck everyone is following, as it is.
          marked.current = false
          // Its steps are not made again from its direction: the count and the order everyone follows are the kept ones.
          const deck = ledAgain(slate, resume.deck)
          // (over the slate's drawing only where everyone follows it there: FollowPresentation.jsx)
          const staged = smallStage ? null : localLook || deck.direction?.steps || (deck.stage && solidsHere()) ? stageLook(slate, deck.viewpoints) : null
          setCurPresentation((prev) => ({
            ...prev,
            presentationName: deck.name || fallback.name,
            ...(staged && { slateJSON: staged.slateJSON }),
            deckLook: staged?.look ?? (smallStage && SMALL_LOOK),
            viewpoints: staged?.look.deck.steps ?? processViewpoints(reconcileViewpoints(deck.viewpoints, preziData, scenes, { keep: true }), preziData),
          }))
          return
        }

        const analyze = () => withPresentationTimeout(Meteor.callAsync(
          CONSTANTS.methods.presentations.analyze,
          {
            slate: {
              shareId: slate?.shareId,
              intentionId:
                slate.options.ai?.isConversation?.intentionInitialData
                  ?.intentionId,
              isTemplate: slate.options.basedOnTemplate,
              name: slate.options.name,
            },
            presentationData: JSON.stringify(ownData),
            ...(ownData !== preziData && { drawnData: JSON.stringify(preziData) }),
            useInfographicSteps: Boolean(graphic),
          }
        ), PLAN_TIMEOUT_MS, 'Slatebox took too long to plan this slate.')

        if (!authoring) {
          // The published deck, as the slate is now; otherwise, presenting to everyone, this
          // person's plan (the AI's), and for anyone else the local sequence.
          const saved = await Meteor.callAsync(CONSTANTS.methods.presentations.forPlayer, {
            slateShareId: slate.shareId, asPublished: true, forPlayback: !live,
          }).catch(() => null)
          if (!isMounted) return
          // An automatic deck is the local sequence of the slate as it was; play it as it is now.
          const savedStyled = !saved?.presentation?.automatic ? styledDeckOf(saved?.presentation) : null
          let deck = savedStyled ? savedStyled.viewpoints : saved?.presentation?.viewpoints && !saved.presentation.automatic
            ? playDeck(saved.presentation.viewpoints, preziData, scenes) : []
          // Steps kept without a look (a talk of a note or two keeps its own): with 3D on their words stand over the live canvas (liveDeckLook), so they go without one.
          const lookOf = (steps) => (localLook && !smallStage && steps.length && solidsHere() ? stageLook(slate, steps)?.look ?? null : lookOn(slate, localLook, steps))
          let look = savedStyled?.look ?? lookOf(deck)
          let name = deck.length ? saved.presentation.name || fallback.name : fallback.name
          let unplanned = null // the kept deck of a person whose slate no agent planned
          if (!deck.length && livePlanning) {
            try {
              const result = await analyze()
              if (!isMounted) return
              if (result?.automatic) {
                unplanned = result
                setPlanNotice(noticeFor(result))
                setPlanRefusal(refusalOfPlan(result))
              } else if (result) {
                const planned = styledDeckOf(result)
                deck = planned?.viewpoints ?? playDeck(result.viewpoints, preziData, scenes)
                look = planned?.look ?? lookOf(deck)
                name = result.name || name
              }
            } catch (err) {
              console.error('Failed to plan the live presentation:', err)
              if (isMounted) setPlanNotice(noPlan(planFailureReason(err)))
            }
            if (!isMounted) return
            setPlanning(false)
          }
          let viewpoints = deck.length ? deck : graphic ? graphic.steps : local ? local.viewpoints : fallback.viewpoints
          if (!deck.length) {
            const own = in3D({ viewpoints, look: localLook }, unplanned ?? saved?.presentation)
            if (own.viewpoints !== viewpoints) setCurPresentation((prev) => ({ ...prev, viewpoints: own.viewpoints, deckLook: own.look }))
            ;({ viewpoints, look } = own)
          }
          if (deck.length) {
            // The deck replaces the local sequence (see arrive).
            setCurPresentation((prev) => ({ ...prev, showNarrative: saved?.presentation?.showNarrative ?? true }))
            arrive({ name, viewpoints: look && !look.stage ? viewpoints : processViewpoints(viewpoints, preziData), look, kept: true }, { live: Boolean(live) })
          }
          const fieldsOf = stepFields(viewpoints)
          // Followers get the deck with its look, and compose it over their own drawing of the slate.
          live?.onDeck({ name, viewpoints: viewpoints.map((step) => ({ nodeIds: step.nodeIds, narrative: step.narrative, duration: step.duration, ...fieldsOf(step) })), ...(look ? { style: look.style, direction: withoutMarks(look.direction), ...(solidsHere() && { stage: true }) } : {}) })
          return
        }

        const result = await analyze()

        if (result && isMounted) {
          // A kept deck says whether the slate changed since it was planned; a deck planned now is up to date.
          analyzedChange.current = result.slateChanged === true
          setSlateHasChangedSincePresentationWasCreated(analyzedChange.current)
          if (result.automatic) {
            setPlanNotice(noticeFor(result))
            setPlanRefusal(refusalOfPlan(result))
            // Slatebox's own direction is already playing; the pictures the server found for it
            // come into it (matched by what they picture), from the start if the person is there.
            const pictured = local && result.direction ? carryImages(local.direction, [result.direction]) : null
            if (pictured && JSON.stringify(pictured) !== JSON.stringify(local.direction)) {
              const deck = composeDeck(preziData, pictured, { style: local.style })
              arrive({ name: result.name, ...in3D({ viewpoints: deck.steps, look: { direction: pictured, style: deck.style } }, result) })
            }
            // The steps this person put in 3D before are in 3D where they are: the talk is the same one.
            setCurPresentation((prev) => { const now = in3D({ viewpoints: prev.viewpoints, look: prev.deckLook }, result); return now.viewpoints === prev.viewpoints ? prev : { ...prev, viewpoints: now.viewpoints, deckLook: now.look } })
          }
          // A saved deck plays over the slate as it is now. An automatic one is the local
          // sequence, which is already built from the slate as it is now.
          const styled = result.automatic ? null : styledDeckOf(result)
          const playable = styled ? styled.viewpoints : result.automatic ? [] : playDeck(result.viewpoints, preziData, scenes)
          if (playable.length) arrive({ name: result.name, viewpoints: styled ? playable : processViewpoints(playable, preziData), look: styled?.look ?? lookOn(slate, localLook, playable), kept: true })

          if (result.version) setCurrentVersion(result.version)
          if (result.presentationId) setPresentationId(result.presentationId)
        }
      } catch (err) {
        console.error('Failed to analyze presentation:', err)
        if (isMounted && (authoring || livePlanning)) setPlanNotice(noPlan(planFailureReason(err)))
      } finally {
        if (isMounted) {
          setPlanning(false)
          setCurPresentation((prev) => ({ ...prev, isAnalyzing: false }))
        }
      }
    }

    analyzeSvg()

    return () => {
      isMounted = false
      setTransform('')
      setPresentationId(null)
      setCurPresentation((prev) => ({
        ...prev,
        isAnalyzing: false,
        isPlaying: false,
        currentView: -1,
        orientData: null,
        slateSVG: null,
        slateJSON: null,
        boardStyle: null,
        deckLook: null,
        presentationData: null,
        viewpoints: [],
        stepsOfPages: null,
      }))
    }
  }, [slate, planAgain])

  // The workshop's order and cards can change while the presenter is open (a teammate reorders
  // the lanes, moves a card): the lanes' viewpoints follow. A live presentation keeps the deck
  // everyone following it already has.
  // A kept deck (saved, edited, published) keeps its own steps in its own order: only the cards of
  // the lanes it frames follow. A deck the slate wears (its steps are camera boxes) is left as it is.
  const workshopKey = workshopScenesKey(workshop)
  useEffect(() => {
    if (live || !workshop) return
    const scenes = workshopScenes(workshop)
    setCurPresentation((prev) => {
      if (!prev.presentationData || !prev.viewpoints?.length || prev.deckLook?.deck) return prev
      const viewpoints = reconcileViewpoints(prev.viewpoints, prev.presentationData, scenes, { inOrder: keptDeck.current })
      return { ...prev, viewpoints: processViewpoints(viewpoints, prev.presentationData) }
    })
    // A slate opened straight into Present (?present=1) can be copied for the live stage before its
    // boards are drawn: once their lanes are on the canvas, a copy without them is taken again.
    let gone = false
    const engine = slate?.v2 ?? slate
    const lanes = lanesToDraw(workshop)
    const recopy = async () => {
      for (let tries = 0; tries < 40 && !gone && !lanes.every((id) => engine?.nodes?.one?.(id)); tries += 1) {
        await new Promise((resolve) => { setTimeout(resolve, 150) })
      }
      if (gone || !lanes.length || !lanes.every((id) => engine?.nodes?.one?.(id))) return
      setCurPresentation((prev) => (prev.slateJSON && missingNotes(prev.slateJSON, lanes) ? { ...prev, slateJSON: stageCopy(slate) } : prev))
    }
    recopy()
    return () => { gone = true }
  }, [workshopKey])

  // Join by phone draws on the slate while it is presented (a reveal's bars, the questions list: RoomChrome sends
  // slatebox:room-drawn). The stage plays a copy of the slate made when it started, so once the canvas has the new
  // notes it takes a new copy: the live stage draws again on the step it is on, and the snapshot is taken again when
  // the slate's bounds did not move (the steps are framed in them).
  useEffect(() => {
    let gone = false
    const onDrawn = async (event) => {
      const { shareId, noteIds, show } = event?.detail || {}
      if (shareId && slate?.shareId && shareId !== slate.shareId) return
      if (!(await whenDrawn(slate?.v2 ?? slate, noteIds, { alive: () => !gone }))) return
      // The same save's changes (the results area losing its placeholder) land with the notes.
      await new Promise((resolve) => { setTimeout(resolve, 250) })
      if (gone) return
      await retakeStage(slate, setCurPresentation, { drawn: lanesToDraw(workshop), workshop, alive: () => !gone })
      // (a room's join card asked for while a design's pages play: it stands before them)
      if (show && !gone) setTimeout(() => { if (!gone) refMethods.current?.goToStep?.(0, { stop: true }) }, 0)
    }
    window.addEventListener('slatebox:room-drawn', onDrawn)
    return () => {
      gone = true
      window.removeEventListener('slatebox:room-drawn', onDrawn)
    }
  }, [slate, workshop])

  // A board answered during the talk shows the note it kept back until then, the same way.
  const boardsNow = useRef(workshop)
  boardsNow.current = workshop
  useEffect(() => stageFollowsHidden(slate, setCurPresentation, { boards: () => boardsNow.current, onRaw: setRawSvg }), [slate])

  const handleUnpublish = async (presentation) => {
    await Meteor.callAsync(CONSTANTS.methods.presentations.unpublish, {
      presentationId: presentation._id,
    })
    setPublishMessage(
      `This presentation is unpublished. Reopening its viewer or embeds will no longer show it. Direct image links, cached views, and saved or remixed copies may remain.`
    )
    // Hide message after 5 seconds
    setTimeout(() => setPublishMessage(null), 5000)
  }

  // Publish, pressed: a photo place visitors would see empty is named first. Told once for each press; it is published all the same if they say so.
  const pressPublish = (event) => {
    const nodes = (slate?.v2 ?? slate)?.nodes?.allNodes ?? [], pages = paged ? pagesSeen(nodes) : readPages(nodes).filter(({ real }) => real), places = emptyPlaces(pages)
    if (places.length) setEmptyPhoto({ places, words: emptyPlacesWords(places, { alone: pages.length < 2 }) })
    else handlePublish(event)
  }
  const goToPhotoPlace = () => {
    const [{ id }] = emptyPhoto.places
    setEmptyPhoto(null)
    setMoreAnchorEl(null)
    setPresentOpen(false)
    // (once the presenter is gone and the canvas has the screen again)
    setTimeout(() => focusNote(slate?.v2 ?? slate, id, { reduced: calmMotion() }), 0)
  }
  // leftOut: what its owner chose for the lines a board's hidden answer keeps out of it (LeftOutLines), each { line, text }
  const handlePublish = async (event, leftOut) => {
    // Publishing disables this button (the version is published), and a disabled button drops the
    // keyboard to the page: Escape, the arrows and Space would no longer reach the presenter. The
    // presenter's own focusable frame keeps it.
    event?.currentTarget?.parentElement?.closest?.('[tabindex="-1"]')?.focus?.({ preventScroll: true })
    // What is published is the slate as it is saved: a change still on its way is waited for, a little while.
    if (savesWaiting()) {
      setPublishMessage('Saving your last change first…')
      await savesAnswered(SAVE_WAIT_MS)
      setPublishMessage(null)
    }
    // A refusal (a student account, a slate in last term's class) is shown, never swallowed.
    const published = await Meteor.callAsync(
      CONSTANTS.methods.presentations.publish,
      {
        tellShortened: true,
        slateShareId: slate.shareId,
        version: currentVersion,
        svg: curPresentation.slateSVG,
        rawSVG: slateRawSVG,
        background: slateBackground,
        presentationData: curPresentation.presentationData,
        name: slate.options.name,
        description: slate.options.description,
        orientData: curPresentation.orientData,
        viewpoints: curPresentation.viewpoints,
        // The deck's look: the server checks it and builds the slate copy the published page plays.
        direction: curPresentation.deckLook?.direction,
        style: curPresentation.deckLook?.style,
        // A board's deck over the slate's drawing: the style the presenter dresses it in, so the published page does too.
        boardStyle: curPresentation.deckLook ? null : curPresentation.boardStyle ?? null,
        // Used only when the saved slate lacks an edit not saved yet; the server keeps only what
        // the player draws.
        slateJSON: curPresentation.slateJSON,
        manualViewpointChanges,
        marks: marked.current,
        intentionId:
          slate.options.ai?.isConversation?.intentionInitialData?.intentionId,
        ...(leftOut && { leftOut }),
      }
    ).catch((error) => {
      if (error?.error === 'lines-left-out' && Array.isArray(error.details?.lines)) {
        setLeftOutLines((before) => ({ lines: leftOutAfter(leftOut && before?.lines, error.details.lines), error: leftOut ? error.reason : '' }))
        return null
      }
      // (what was written for those lines stays: the steps are read again, and it is published with a second press)
      if (changedMeanwhile(error)) { if (leftOut) setLeftOutLines((now) => ({ ...now, busy: false, changed: true, error: CHANGED })); else setMeanwhile({ at: 'page' }); return null }
      if (leftOut) setLeftOutLines(null)
      setPublishMessage(error?.reason || error?.message || 'The presentation could not be published.')
      setTimeout(() => setPublishMessage(null), 8000)
      return null
    })
    if (!published) return
    // (shortened: what visitors do not get of words too long for a published presentation; a server from before says its address alone)
    const { url: presentationUrl, shortened, asDrawn } = typeof published === 'string' ? { url: published } : published
    setLeftOutLines(null)
    // (what was written in the dialog is in the presentation now: this page has it too, or its next save would put the old line back)
    if (leftOut?.some(({ text }) => text)) await openAgain()
    const told = [shortened, asDrawn && photosDrawn(slate)].filter(Boolean).join(' '), more = told && `. ${told}`
    // Show temporary message and copy URL
    try {
      await navigator.clipboard.writeText(presentationUrl)
      setPublishMessage(`Published! URL copied to clipboard: ${presentationUrl}${more}`)
    } catch {
      setPublishMessage(`Published! Anyone with this link can view: ${presentationUrl}${more}`)
    }
    // Hide message after 5 seconds, later when there is more to read
    setTimeout(() => setPublishMessage(null), told ? 14000 : 5000)
  }

  const handleRefinementClose = async ({ addMore, addLess, customPrompt, presentationData = null, slateChanged = false }) => {
    setRefinementAnchorEl(null)
    // "make it 3D" alone changes how it is shown, not what it says: no agent is asked
    const asked = customPrompt && solidsHere() ? liftAsk(customPrompt) : null
    if (asked && customPrompt.trim().split(/\s+/).length <= 9 && !/[.;\n]\s*\S/.test(customPrompt)) { await handleLiftAsk(asked); return }
    // and "make the music warmer", "wooden transition sounds" change how it sounds
    if (customPrompt && talkSound && customPrompt.trim().split(/\s+/).length <= 40) {
      const { refineSound } = await import('../../api/common/slate-sound.mjs')
      const heard = refineSound(customPrompt, talkSound.sound)
      if (heard?.change) {
        const got = await talkSound.change(heard.change)
        sayLift(got ? [got.say, got.words].filter(Boolean).join(' ') : 'The sound could not be changed. It is as it was.')
        return
      }
      if (heard) { if (heard.field) talkSound.suggest(heard.field); sayLift(heard.say); return }
    }
    let refinementMessage = customPrompt
    if (addMore) {
      refinementMessage = `Please recreate the viewpoints for this presentation with ${
        curPresentation.viewpoints.length + 2
      } total viewpoints.`
    } else if (addLess) {
      refinementMessage = `Please recreate the viewpoints for this presentation with ${
        curPresentation.viewpoints.length - 2
      } total viewpoints.`
    }
    if (refinementMessage?.length) {
      setCurPresentation((prev) => ({ ...prev, isAnalyzing: true }))
      refinementMessage += keptByHand(manualViewpointChanges)
      let result = null
      try {
        result = await Meteor.callAsync(
          CONSTANTS.methods.presentations.analyze,
          {
            slate: {
              shareId: slate.shareId,
              intentionId:
                slate.options.ai?.isConversation?.intentionInitialData
                  ?.intentionId,
              isTemplate: slate.options.basedOnTemplate,
              name: slate.options.name,
              showNarrative: curPresentation.showNarrative,
              autoplayOnPublish: curPresentation.autoplayOnPublish,
            },
            refinementMessage,
            slateChanged,
            // The slate as it is drawn now: the refined plan is checked against it.
            presentationData: JSON.stringify(asPlanned(presentationData || curPresentation.presentationData)),
          }
        )
      } catch (err) {
        setPublishMessage(`The presentation could not be refined: ${planFailureReason(err)}`)
        setTimeout(() => setPublishMessage(null), 7000)
      }

      const refined = result && curPresentation.deckLook && styledDeck(result, presentationData || curPresentation.presentationData)
      // A refined deck is this person's kept deck, planned from the slate as it is now.
      if (result) {
        keptDeck.current = true
        // (words that spoke of pictures without asking for any: one line on how to get some)
        setPicturesHint(result.picturesHint || null)
        analyzedChange.current = false
        setSlateHasChangedSincePresentationWasCreated(false)
      }
      if (refined) {
        setPlanNotice(null)
        setCurrentVersion(result.version)
        setPresentationId(result.presentationId)
        setCurPresentation((prev) => ({ ...prev, viewpoints: refined.viewpoints, deckLook: refined.look }))
        // a talk in 3D is planned anew without it, so it is asked for again; "make it flat" in the refine box does the opposite
        setLiftNext(solidsHere() ? asked || (liftedSteps(curPresentation.viewpoints).length && !liftedSteps(refined.viewpoints).length ? { want: 'on' } : null) : null)
      } else if (result) {
        setPlanNotice(null)
        const processedViewpoints = processViewpoints(
          playDeck(result.viewpoints, presentationData || curPresentation.presentationData, workshopScenes(workshop)),
          presentationData || curPresentation.presentationData,
          0.8
        )
        // const processedViewpoints = result.viewpoints.map((viewpoint) => {
        //   const metrics = calculateViewpointMetrics(
        //     viewpoint.nodeIds,
        //     presentationData
        //   )

        //   if (!metrics) return viewpoint

        //   const containerRect = containerRef.current.getBoundingClientRect()
        //   const scaleX = (containerRect.width * 0.8) / metrics.width
        //   const scaleY = (containerRect.height * 0.8) / metrics.height
        //   const scale = Math.min(scaleX, scaleY)

        //   return {
        //     ...viewpoint,
        //     x: metrics.centerX,
        //     y: metrics.centerY,
        //     scale,
        //   }
        // })

        setCurrentVersion(result.version)
        setPresentationId(result.presentationId)
        setCurPresentation((prev) => ({
          ...prev,
          viewpoints: processedViewpoints,
        }))
        // (on a small talk's stage too, a refined talk that was in 3D is put in 3D again)
        if (curPresentation.deckLook?.stage) setLiftNext(asked || (liftedSteps(curPresentation.viewpoints).length && !liftedSteps(processedViewpoints).length ? { want: 'on' } : null))
      }
      setCurPresentation((prev) => ({ ...prev, isAnalyzing: false }))
    } else {
      setTimeout(() => setPublishMessage(null), 5000)
    }
  }

  useEffect(() => {
    setStyleCanRevert(Boolean(styleAnchorEl) && hasStyleOriginal(slateCopy(slate)))
  }, [styleAnchorEl, curPresentation.slateJSON])

  // Wear a style: the slate itself takes it (its background, its notes' look, the style's title
  // cards, captions and art as real notes), as one step of this person's undo; the deck is the
  // camera over it. Present never draws a look the slate does not have. → the worn { slate, deck }.
  // (keepHand: worn again where nobody chose a style, a picture changed: presentationBake.mjs wearStyle)
  // The steps on the page, and what somebody changed of them, as the kept row has both.
  const handmade = () => ({ viewpoints: curPresentation.viewpoints, viewpointsManuallyChanged: manualViewpointChanges })
  const wearOnSlate = async (direction, styleRef, { keepHand = false } = {}) => {
    const engine = slate?.v2 ?? slate
    const current = slateCopy(slate)
    if (!current || !engine?.ownStep) return null
    // The deck played now is kept with the slate's original the first time it wears a style.
    const look = curPresentation.deckLook
    const presentation = look ? { style: look.style ?? null, direction: look.direction ?? null, deck: look.deck ?? null } : null
    const hidden = hiddenNotes(slate)
    const worn = wearStyle(current, styleRef, { direction, name: slate.options.name, presentation, hidden, keepHand })
    // (nobody chose a style: the steps somebody changed stay theirs)
    if (keepHand) worn.deck = withOwnSteps({ ...handmade(), deck: worn.deck }).deck
    // The room and the save path take the styled slate (as an undo's replacement is sent).
    const snapshot = await replaceInOwnStep(engine, worn.slate, 'style')
    setCurPresentation((prev) => ({ ...prev, slateJSON: hidden.size ? stageCopy(slate) : snapshot, deckLook: { deck: worn.deck, direction: worn.direction, style: worn.deck.style }, viewpoints: worn.deck.steps }))
    return worn
  }
  // "Revert to original": the slate exactly as it was before it first wore a style (kept on the
  // slate, so it survives reloads and copies), as one step of this person's undo, and the deck it
  // played then (or the camera over it). Nothing made since is lost (revertToOriginal).
  const handleStyleRevert = async () => {
    const engine = slate?.v2 ?? slate
    const current = slateCopy(slate)
    if (!current || !engine?.ownStep || !hasStyleOriginal(current)) return
    try {
      const { slate: back, presentation } = revertToOriginal(current)
      const snapshot = await replaceInOwnStep(engine, back, 'style-revert')
      const look = curPresentation.deckLook
      // The deck kept with the original, else the camera over the steps played before the first
      // style, then the saved row's steps, then the styled deck's (its style art is gone now).
      const row = slatePresentations.find((item) => item._id === presentationId)
      const reverted = revertedPresentation(back, presentation, row?.viewpoints, curPresentation.viewpoints, look?.deck?.steps)
      const { deck, style } = reverted
      const direction = reverted.direction || look?.direction || null
      const saved = await showReverted({
        stage: hiddenNotes(slate).size ? stageCopy(slate) ?? curPresentation.slateJSON : null,
        snapshot,
        look: { deck, direction, style: style || deck.style },
        save: presentationId ? () => Meteor.callAsync(CONSTANTS.methods.presentations.update, { presentationId, marks: marked.current, revert: { ...reverted, direction } }) : null,
        openAgain,
        show: (what) => setCurPresentation((prev) => ({ ...prev, ...what })),
      })
      if (saved?.linesMissing) setPublishMessage(REVERTED_WITHOUT)
    } catch (err) {
      if (changedMeanwhile(err)) { setMeanwhile({ at: 'page' }); return }
      setPublishMessage(`The original could not be brought back: ${err?.reason || err?.message || 'try again'}`)
      setTimeout(() => setPublishMessage(null), 6000)
    }
  }
  // 3D (docs/3d.md): this step rises or settles where it is, or the whole talk does. Which steps go into 3D is chosen here,
  // with no agent (liftPlan.mjs, fetched on the first press); only the steps' lift is saved.
  const lifting = solidsHere()
  const lifts = liftState(curPresentation.viewpoints, stepHere)
  const [liftSays, setLiftSays] = useState({ up: false, failed: false })
  const [liftNext, setLiftNext] = useState(null)
  useEffect(() => {
    if (!liftNext) return
    setLiftNext(null)
    void handleLiftAsk(liftNext)
  })
  const liftTimer = useRef(null)
  const sayLift = (words) => {
    clearTimeout(liftTimer.current)
    setPublishMessage(words)
    liftTimer.current = setTimeout(() => setPublishMessage(null), 6000)
  }
  // Where this browser shows no 3D ('' where it does): whoever asks for it reads so, each time, and nothing is changed.
  const [liftDark, setLiftDark] = useState('')
  const liftAsked = useRef(false)
  // Where it could not be shown just now: { again() }, what a new press does. Said once a press, to whoever pressed.
  const [liftStuck, setLiftStuck] = useState(null)
  const liftPressed = useRef(false)
  useEffect(() => { setLiftDark(''); setLiftStuck(null); liftAsked.current = false; liftPressed.current = false }, [presentationId])
  const liftsNow = liftStuck ? { ...lifts, on: false, here: false } : lifts
  const sayFlat = (code) => {
    clearTimeout(liftTimer.current)
    setPublishMessage(null) // said anew, so that a screen reader reads it again
    liftTimer.current = setTimeout(() => sayLift(flatWords(code)), 60)
  }
  const handleLiftAsk = async ({ here = false, ...ask }) => {
    if (ask.want === 'on') {
      const dark = liftDark || (drawsSolids() ? '' : 'no_webgl')
      if (dark) { setLiftDark(dark); sayFlat(dark); return }
      liftAsked.current = true
      if (liftStuck) { setLiftStuck(null); setLiftSays({ up: false, failed: false }); liftStuck.again() }
    }
    liftPressed.current = ask.want === 'on'
    const look = curPresentation.deckLook
    const saved = curPresentation.slateJSON
    if (!look || !saved) { sayLift(look ? 'The presentation is still being made ready. Try again in a moment.' : simple2D(workshopScenes(workshop).length > 0, !layoutNotes(curPresentation.presentationData).size)); return }
    // (3D is seen on the stage: a small talk whose scenes are being edited goes back to it)
    if (look.stage && ask.want !== 'off') setShowViewpointBorders(false)
    try {
      const { applyLiftHere, carryLifts, liftToSay, missingWords, sameSteps } = await import('./presentations/liftApply.mjs')
      const drawn = typeof saved === 'string' ? JSON.parse(saved) : saved
      const { viewpoints } = curPresentation, currentView = stepHere
      const deck = playableDeck({ deck: look.deck, viewpoints, slateJSON: saved })
      const row = { viewpoints, deck: look.deck, direction: look.direction }
      const steps = deck.steps.map((step, k) => ({ ...step, lift: viewpoints[k]?.lift }))
      // a board's lanes stay flat, and so does a step that shows them
      const lanes = new Set(workshopScenes(workshop).flatMap((scene) => scene.nodeIds.map(String)))
      const boards = deck.steps.filter((step) => step.box && [step.nodeIds ?? []].flat().some((id) => lanes.has(String(id)))).map((step) => step.box)
      const done = applyLiftHere({ ask, here: here ? currentView : null, deck: { ...deck, steps }, slate: drawn, boards })
      // (nothing to change: the sentence says how it plays already)
      if (!done.lifts.length) { sayLift(done.say); return }
      if (liftToSay({ ask, here: here ? currentView : null, done })) sayLift(done.say)
      const next = withLifts(row, done.lifts)
      // (pressed on the first page: its step is gone to, once the steps play in place of the pages)
      setCurPresentation((prev) => ({ ...prev, ...(here && paged && prev.currentView < 0 && { currentView: 0 }), viewpoints: next.viewpoints, deckLook: { ...prev.deckLook, ...(next.deck && { deck: next.deck }), ...(next.direction && { direction: next.direction }) } }))
      // each step is named by its notes as the server has them (one that was deleted since may be missing here)
      const kept = slatePresentations.find((one) => one._id === presentationId)
      const named = kept && sameSteps(kept, steps, done.lifts, drawn.nodes) ? kept : row
      if (!presentationId) return
      let scenes = keyed(named, liftScenes(row, done.lifts))
      const flat = ask.want === 'off' && !here && !Number.isInteger(ask.step)
      // (pressed on the opening, the whole talk is meant)
      const pressed = here && done.lifts.some(({ step }) => step === currentView) ? currentView : null
      // The same for another deck of this slate, each step found there by its notes.
      const carried = ({ viewpoints: points, deck: its }, played = []) => {
        const onto = its?.steps?.length ? its.steps : points
        // (a kept step does not say that it is a title or an ending: the deck as it is played does)
        const layouts = onto.length === played.length ? played : []
        return carryLifts({ lifts: done.lifts, from: steps, onto: onto.map((step, k) => ({ ...step, layout: step.layout ?? layouts[k]?.layout })), ask, here: pressed, flat })
      }
      const sayMissing = (missing) => {
        const risen = done.lifts.filter(({ lift }) => !lift.off).map(({ step }) => step)
        const asked = here && risen.includes(currentView) ? [currentView] : risen
        const words = missingWords(missing.filter((step) => asked.includes(step)).length, asked.length)
        if (words) sayLift(words)
      }
      if (readyPlan) {
        // Slatebox's plan is kept already and waits to be used, while the sequence it replaces plays on: the steps are found
        // there by their notes, and the plan has them in 3D when it is used, now or the next time.
        const planned = { viewpoints: readyPlan.viewpoints, deck: readyPlan.look?.deck, direction: readyPlan.look?.direction }
        const inPlan = withScenes(planned, keyed(planned, carried(planned, readyPlan.viewpoints).changes))
        setReadyPlan((plan) => plan && { ...plan, viewpoints: inPlan.viewpoints, ...(plan.look && { look: { ...plan.look, ...(inPlan.deck && { deck: inPlan.deck }), ...(inPlan.direction && { direction: inPlan.direction }) } }) })
        const store = kept ?? planned, { changes, missing } = carried(store, readyPlan.viewpoints)
        scenes = keyed(store, changes)
        sayMissing(missing)
      }
      const save = (id, changes) => (changes.length ? Meteor.callAsync(CONSTANTS.methods.presentations.update, { presentationId: id, scenes: changes }) : null)
      try {
        await save(presentationId, scenes)
      } catch (err) {
        if (err?.error !== 'presentation_changed') throw err
        // Another deck has taken its place since (the agent's plan): read again, and kept there once more, on the steps with
        // the same notes. Where it has none for what was pressed, nothing is written. (It is the same row with another plan in
        // it, so the id stays. The page plays on what it had, and a later press goes this way again until it is opened anew.)
        const fresh = await readDeck()
        if (!fresh) throw err
        const { changes, missing } = carried(fresh, styledDeck(fresh, curPresentation.presentationData)?.viewpoints)
        const meant = pressed === null ? done.lifts.map(({ step }) => step) : [pressed]
        if (meant.every((step) => missing.includes(step))) throw err
        await save(fresh.presentationId, keyed(fresh, changes))
        sayMissing(missing)
      }
    } catch (err) {
      console.error('3D could not be set:', err)
      sayLift(`3D could not be saved: ${planFailureReason(err)}`)
    }
  }
  // One click: the slate wears the style ("Wear this style"), the same steps remixed for it, and
  // the deck is saved without the AI. Nothing on the slate is lost, and Revert to original undoes it.
  const handleStylePick = async (id) => {
    const look = curPresentation.deckLook
    const current = slateCopy(slate)
    if (!look?.direction || !current) return
    // The same steps in the new style's beats, read from the slate's own notes (not a worn style's art).
    const layout = wordless(layoutOfNodes(ownNotesOf(current)).layout, hiddenNotes(slate))
    const direction = remixDirection(look.direction, layout, { id }, { name: slate.options.name })
    let worn = null
    try {
      worn = await wearOnSlate(direction, { id })
    } catch (err) {
      setPublishMessage(`The style could not be worn: ${err?.message || 'try again'}`)
      setTimeout(() => setPublishMessage(null), 6000)
      return
    }
    if (!presentationId || !worn) return
    try {
      await Meteor.callAsync(CONSTANTS.methods.presentations.update, { presentationId, marks: marked.current, style: { id }, deck: worn.deck, direction: worn.direction, original: worn.original })
    } catch (err) {
      if (changedMeanwhile(err)) { setMeanwhile({ at: 'page' }); return }
      setPublishMessage(`The style could not be saved: ${planFailureReason(err)}`)
      setTimeout(() => setPublishMessage(null), 6000)
    }
  }
  // The chat: Slatebox reworks the deck (words, layouts, pictures, style) in its conversation.
  const handleStyleRefine = (ask) => {
    setStyleAnchorEl(null)
    handleRefinementClose({ customPrompt: ask })
  }
  // The deck's found pictures (not the style's drawn art), for the sheet: see them, swap them.
  const deckPictures = pictureSlots(JSON.parse(JSON.stringify(curPresentation.deckLook?.direction || {})))
    .map(({ image }, slot) => ({ slot, url: image.url, why: image.why || '', query: image.query || '', source: image.source || 'search', credit: image.credit || '' }))
    .filter((picture) => picture.url && /^https:/.test(picture.url))
  const [pictureBusy, setPictureBusy] = useState(false)
  const handlePicture = async (slot, action) => {
    if (!presentationId || pictureBusy) return
    setPictureBusy(true)
    try {
      const result = await Meteor.callAsync(CONSTANTS.methods.presentations.update, { presentationId, marks: marked.current, picture: { slot, action } })
      const look = curPresentation.deckLook
      // Only a style the slate wears takes the picture onto the slate (one undo step), and in the deck's own style: never
      // one the presentation only names (Slatebox's suggestion). Else the picture changes the presentation alone.
      // (only its id: the palette and background it wears now are the slate's own, set by hand perhaps, never the deck's older ones)
      const dressed = playsWornStyle({ deck: look?.deck }, slateCopy(slate)) ? { id: look.deck.style.id } : null
      if (result?.direction && dressed) {
        const worn = await wearOnSlate(result.direction, dressed, { keepHand: true })
        if (worn) await Meteor.callAsync(CONSTANTS.methods.presentations.update, { presentationId, marks: marked.current, style: worn.deck.style, deck: worn.deck, direction: worn.direction, original: worn.original })
      } else if (result?.direction && look) {
        const played = styledDeck({ ...handmade(), direction: result.direction, style: look.style }, curPresentation.presentationData)
        if (played) setCurPresentation((prev) => ({ ...prev, deckLook: played.look, viewpoints: played.viewpoints }))
      }
    } catch (err) {
      if (changedMeanwhile(err)) { setMeanwhile({ at: 'page' }); return }
      setPublishMessage(err?.reason || 'The picture could not be changed.')
      setTimeout(() => setPublishMessage(null), 6000)
    } finally {
      setPictureBusy(false)
    }
  }
  const handleRemix = () => {
    const id = curPresentation.deckLook?.style?.id
    handleStyleRefine(`Recompose this deck for the ${id} style: choose layouts, headlines and pictures that suit it, and keep the style ${id}.`)
  }

  const handleRefinementClick = (event) => {
    if (slateHasChangedSincePresentationWasCreated) {
      const newPreziData = extractPresentationLayout(slate, {
        orientData: curPresentation.orientData,
      })
      setCurPresentation((prev) => ({ ...prev, presentationData: newPreziData }))
      handleRefinementClose({
        addMore: false,
        addLess: false,
        presentationData: newPreziData,
        // The server adds the slate's notes as they are now (slateChanged), capped as a plan's are.
        slateChanged: true,
        customPrompt: 'My slate has changed, so please plan fresh viewpoints from its notes as they are now. Ensure that all notes are represented.',
      })
    } else {
      setRefinementAnchorEl(event.currentTarget)
    }
  }

  const handleSettingsClose = () => {
    setActiveViewpointSettings(null)
    setSettingsAnchorEl(null)

    // Reset all nodes to full opacity
    const svgContainer = containerRef.current?.querySelector('svg')
    if (svgContainer) {
      const allElements = svgContainer.querySelectorAll('path, text, g')
      allElements.forEach((element) => {
        if (element.style.opacity !== '0') {
          element.style.opacity = 1
          element.style.animation = ''
        }
      })
    }
  }

  const handleSettingsClick = (event) => {
    setSettingsAnchorEl(event.currentTarget)
  }

  const handleCustomPrompt = () => {
    if (customPromptValue?.length) {
      handleRefinementClose({ customPrompt: customPromptValue })
    } else {
      setPublishMessage(`You need to provide instructions!`)
      setTimeout(() => setPublishMessage(null), 5000)
    }
  }

  const handleVersionSelect = async (version) => {
    setShowViewpointBorders(false)
    // setCurPresentation((prev) => ({ ...prev, isAnalyzing: true }))
    try {
      const result = await Meteor.callAsync(
        CONSTANTS.methods.presentations.load,
        {
          slate: {
            shareId: slate.shareId,
            isTemplate: slate.options.basedOnTemplate,
            name: slate.options.name,
          },
          selectVersion: version,
        }
      )

      if (result) {
        // if (!result.presentationData) {
        //   result.presentationData = buildPresentationData(slate, orientData)
        // }
        const processedViewpoints = processViewpoints(
          result.viewpoints,
          curPresentation.presentationData,
          0.8
        )
        setCurrentVersion(version)
        setPresentationId(result.presentationId)
        setCurPresentation((prev) => ({
          ...prev,
          viewpoints: processedViewpoints,
        }))
      }
    } catch (err) {
      console.error('Failed to load version:', err)
    } finally {
      setCurPresentation((prev) => ({ ...prev, isAnalyzing: false }))
      setDrawerOpen(false)
      refMethods.current?.handleRestart()
    }
  }

  // The deck as it is stored now.
  const readDeck = () => Meteor.callAsync(CONSTANTS.methods.presentations.load, {
    slate: { shareId: slate.shareId, isTemplate: slate.options.basedOnTemplate, name: slate.options.name }, selectVersion: currentVersion,
  })
  // The same in the place of what this page had of it (slateJSON: with this stage). → its steps, or null
  const openAgain = async ({ slateJSON } = {}) => {
    setMeanwhile((now) => now && { ...now, busy: true, error: '' })
    try {
      const result = await readDeck()
      if (!result) throw new Error('This presentation is not there any more.')
      const scenes = workshopScenes(workshop), layout = curPresentation.presentationData
      // (back at its original, the stage plays that one's deck, also on a slate of a note or two)
      const styled = (slateJSON && isBakedDeck(result.deck)) || playsLook(result, { boards: scenes.length > 0, trivial: isTrivialLayout(layout) }) ? styledDeck(result, layout) : null
      const steps = styled?.viewpoints ?? processViewpoints(playDeck(result.viewpoints, layout, scenes), layout)
      marked.current = true
      setPresentationId(result.presentationId)
      setCurPresentation((prev) => ({ ...prev, viewpoints: steps, ...(styled && { deckLook: styled.look }), ...(slateJSON && { slateJSON }) }))
      setMeanwhile(null)
      return steps
    } catch (error) {
      setMeanwhile((now) => ({ at: 'page', ...now, busy: false, error: error?.reason || error?.message || 'It could not be opened. Try again in a moment.' }))
      return null
    }
  }
  // The same step of it, with the words that were being written still in the box.
  const openStepAgain = async () => {
    const steps = await openAgain()
    if (!steps?.length) return
    const index = stepAgain(curPresentation.viewpoints, steps, editingViewpointIndex)
    setEditingViewpointIndex(index)
    setScenePosition(index)
    setActiveViewpointSettings({ viewpoint: steps[index], index, reread: true })
  }

  const handlePresentationUpdate = async (updateData) => {
    const viewpointsManuallyChanged = await Meteor.callAsync(
      CONSTANTS.methods.presentations.update,
      {
        presentationId,
        // (a line that is hidden says so, and only one that is not marked was emptied: api/common/hidden-lines.mjs)
        marks: marked.current,
        ...updateData,
      }
    )
    if (updateData.showNarrative != null) {
      setCurPresentation((prev) => ({
        ...prev,
        showNarrative: updateData.showNarrative,
      }))
    }
    if (updateData.viewpoints) {
      setCurPresentation((prev) => ({
        ...prev,
        viewpoints: updateData.viewpoints,
        // (a worn style's deck is what plays: it takes the change too)
        ...(isBakedDeck(prev.deckLook?.deck) && { deckLook: { ...prev.deckLook, deck: withOwnSteps({ deck: prev.deckLook.deck, viewpoints: updateData.viewpoints, viewpointsManuallyChanged }).deck } }),
      }))
      setManualViewpointChanges(viewpointsManuallyChanged)
    }
    if (curPresentation.currentView >= 0) {
      refMethods.current?.handleNavigate(null)
    }
  }

  function highlightViewpoint(index, viewpoint) {
    const svgContainer = containerRef.current?.querySelector('svg')
    if (svgContainer) {
      // Update the selector to use the index-specific class
      const currentBorder = svgContainer.querySelector(
        `.border-group-${index} rect.viewpoint-border`
      )
      if (currentBorder) {
        currentBorder.style.transition = 'none'
        currentBorder.style.opacity = '1'
      }

      // Now dim everything else, excluding the border elements
      const allElements = svgContainer.querySelectorAll(
        `path, text, g:not(.border-group-${index})`
      )
      allElements.forEach((element) => {
        element.style.transition = 'opacity 0.3s ease-in-out'
        if (element.style.opacity !== '0') {
          element.style.opacity = '0.1'
          element.style.animation = ''
        }
      })

      // only keep current button at full opacity
      const hoveredButton = svgContainer.querySelector(`.button-group-${index}`)
      if (hoveredButton) {
        hoveredButton.style.opacity = '1'
      }
      // const allButtons = svgContainer.querySelectorAll(
      //   '.viewpoint-button-group'
      // )
      // allButtons.forEach((button) => {
      //   button.style.opacity = '1'
      // })

      // Highlight hovered viewpoint's nodes
      viewpoint.nodeIds.forEach((nodeId) => {
        const elements = findPresentationViewpointElements(svgContainer, nodeId)
        elements.forEach((element) => {
          if (element.style.opacity !== '0') {
            element.style.opacity = 1
            element.style.animation = ''
          }
        })
      })
    }
  }

  const renderViewpointBorders = () => {
    // First remove any existing overlays
    const svgElement = containerRef.current?.querySelector('svg')
    if (!svgElement) return

    const existingBorders = svgElement.querySelectorAll('.viewpoint-overlay')
    existingBorders.forEach((border) => border.remove())

    // If not showing borders, just return after cleanup
    if (!scenesShown) return

    // Set overflow visible on SVG
    svgElement.style.overflow = 'visible'

    // Presentation geometry is relative to the cropped artwork; SVG children use world coordinates.
    const { x: originX, y: originY } = svgElement.viewBox.baseVal

    // Track circle positions to prevent overlap
    const circlePositions = new Map()

    // first lay in the borders so they are underneath the buttons
    curPresentation.viewpoints
      .slice()
      .reverse()
      .forEach((viewpoint, reversedIndex) => {
        const index = curPresentation.viewpoints.length - 1 - reversedIndex
        // Create border group with a more specific class name including the index
        const borderGroup = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'g'
        )
        borderGroup.setAttribute(
          'class',
          `viewpoint-overlay viewpoint-border-group border-group-${index}`
        )

        // Create border rectangle
        const rect = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'rect'
        )
        rect.setAttribute('class', 'viewpoint-border')
        rect.setAttribute('x', originX + viewpoint.x - viewpoint.width / 2)
        rect.setAttribute('y', originY + viewpoint.y - viewpoint.height / 2)
        rect.setAttribute('width', viewpoint.width)
        rect.setAttribute('height', viewpoint.height)
        rect.setAttribute(
          'stroke',
          Slatebox.utils.whiteOrBlack(
            slate?.options?.containerStyle?.backgroundColor
          )
        )

        borderGroup.appendChild(rect)
        svgElement.appendChild(borderGroup)
      })

    // next lay in the buttons so they are on top of the borders
    curPresentation.viewpoints
      .slice()
      .reverse()
      .forEach((viewpoint, reversedIndex) => {
        const index = curPresentation.viewpoints.length - 1 - reversedIndex
        // Create separate group for buttons with higher z-index
        const buttonGroup = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'g'
        )
        buttonGroup.setAttribute(
          'class',
          `viewpoint-overlay viewpoint-button-group button-group-${index}`
        )
        buttonGroup.style.zIndex = 1000 - index

        // Adjust position if overlapping
        let circleX = originX + viewpoint.x - viewpoint.width / 2 - 12
        let circleY = originY + viewpoint.y - viewpoint.height / 2 - 12
        const posKey = `${Math.round(circleX)},${Math.round(circleY)}`

        if (circlePositions.has(posKey)) {
          circleX += 20
          circleY += 20
        }
        circlePositions.set(posKey, index)

        // Create number circle with extra padding for hover effect
        const foreignObject = document.createElementNS(
          'http://www.w3.org/2000/svg',
          'foreignObject'
        )
        foreignObject.setAttribute('x', circleX - 2)
        foreignObject.setAttribute('y', circleY - 2)
        foreignObject.setAttribute('width', '50')
        foreignObject.setAttribute('height', '50')
        foreignObject.style.zIndex = '2' // Higher z-index for circles

        const button = document.createElement('button')
        button.style.cursor = 'pointer'
        button.style.cssText = `
          width: 40px;
          height: 40px;
          border-radius: 50%;
          border: none;
          background: white;
          box-shadow: 0 2px 4px rgba(0,0,0,0.2);
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: Arial;
          font-size: 30px;
          color: #666;
          transition: all 0.2s ease;
          position: relative;
          margin: 2px;
        `
        button.textContent = (index + 1).toString()
        button.setAttribute('aria-label', 'Edit viewpoint ' + (index + 1))
        button.onclick = (e) => {
          e.stopPropagation()
          handleViewpointSettingsClick(viewpoint, index, e)
        }
        button.onmouseover = () => {
          button.style.transform = 'scale(1.2)'
          button.style.backgroundColor = '#f0f0f0'
          highlightViewpoint(index, viewpoint)
        }

        button.onmouseout = () => {
          button.style.transform = 'scale(1)'
          button.style.backgroundColor = 'white'

          // Reset all nodes to full opacity if no popover is open
          if (!activeViewpointSettings) {
            const svgContainer = containerRef.current?.querySelector('svg')
            if (svgContainer) {
              const allElements = svgContainer.querySelectorAll('path, text, g')
              allElements.forEach((element) => {
                if (element.style.opacity !== '0') {
                  element.style.opacity = 1
                  element.style.animation = ''
                }
              })
            }
          }
        }

        foreignObject.appendChild(button)
        buttonGroup.appendChild(foreignObject)
        svgElement.appendChild(buttonGroup)
      })
  }

  // Update useEffect to call renderViewpointBorders when needed
  useEffect(() => {
    renderViewpointBorders()
  }, [
    scenesShown,
    curPresentation.viewpoints,
    curPresentation.transform,
  ])

  const handleSettingsSave = async () => {
    if (editingViewpointIndex !== null) {
      const updatedViewpoints = [...curPresentation.viewpoints]
      updatedViewpoints[editingViewpointIndex] = {
        ...updatedViewpoints[editingViewpointIndex],
        narrative: localNarrative,
        duration: Math.round(localDuration * 1000),
      }
      // words written over a hidden line keep its mark (another page may still have it); emptied again, it is an empty line
      const before = curPresentation.viewpoints[editingViewpointIndex]
      if (!localNarrative.trim() && before.narrative?.trim()) updatedViewpoints[editingViewpointIndex] = { ...withoutMarks(updatedViewpoints[editingViewpointIndex]), ...carried(before, { kicker: 'kicker' }) }
      const [edited] = updatedViewpoints.splice(editingViewpointIndex, 1)
      updatedViewpoints.splice(scenePosition, 0, edited)
      try {
        await handlePresentationUpdate({
          viewpoints: updatedViewpoints,
          updatedViewpoint: edited,
          // (as this page had it: a line is emptied only by somebody who saw its words)
          before,
        })
        setMeanwhile(null)
      } catch (error) {
        if (changedMeanwhile(error)) { setMeanwhile({ at: 'step' }); return }
        setPublishMessage(error.reason || 'The viewpoint could not be saved.')
        return
      }
    }
    setActiveViewpointSettings(null)
  }

  const viewpointSettingsPopover = (
    <Popover
      open={Boolean(activeViewpointSettings)}
      // (the buttons are drawn anew with the steps)
      anchorEl={() => (viewpointSettingsAnchorEl?.isConnected ? viewpointSettingsAnchorEl : containerRef.current?.querySelector(`button[aria-label="Edit viewpoint ${(editingViewpointIndex ?? 0) + 1}"]`) ?? containerRef.current)}
      onClose={() => { setActiveViewpointSettings(null); setMeanwhile(null) }}
      anchorOrigin={{
        vertical: 'bottom',
        horizontal: 'left',
      }}
      transformOrigin={{
        vertical: 'top',
        horizontal: 'left',
      }}
    >
      <Box sx={{ p: 2, width: 300 }}>
        <Typography variant="h6" sx={{ mb: 1 }}>
          Viewpoint {activeViewpointSettings?.index + 1} Settings
        </Typography>

        {activeViewpointSettings?.viewpoint && (
          <Typography
            variant="body2"
            sx={{
              mb: 2,
              color: 'text.secondary',
              fontStyle: 'italic',
            }}
          >
            {activeViewpointSettings.viewpoint.nodeIds
              .map((nodeId) => {
                const node =
                  curPresentation.presentationData?.nodes?.find(
                    (n) => n.nodeId === nodeId
                  ) ||
                  curPresentation.presentationData?.nodes
                    ?.flatMap((n) => n.childrenNodes || [])
                    .find((n) => n.nodeId === nodeId)
                return node?.description || node?.text || ''
              })
              .filter(Boolean)
              .join(' • ')}
          </Typography>
        )}

        {curPresentation.showNarrative && (
          <TextField
            fullWidth
            multiline
            rows={4}
            label="Narrative"
            value={localNarrative}
            onChange={(e) => {
              setLocalNarrative(e.target.value)
            }}
            helperText={isHiddenLine(activeViewpointSettings?.viewpoint, 'narrative') && !localNarrative ? 'Hidden, not empty: it gives an answer a board still hides. It comes back once the board is answered.' : undefined}
            sx={{ mb: 2 }}
          />
        )}

        {activeViewpointSettings?.reread && (activeViewpointSettings.viewpoint?.narrative ?? '') !== localNarrative && !isHiddenLine(activeViewpointSettings.viewpoint, 'narrative') && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }} data-step-says="">
            {activeViewpointSettings.viewpoint?.narrative ? `This step now says: ${activeViewpointSettings.viewpoint.narrative}` : 'This step is empty now.'} Save to use your words.
          </Typography>
        )}
        <TextField fullWidth select label="Position in presentation" value={scenePosition}
          onChange={event => setScenePosition(Number(event.target.value))} sx={{ mb: 2 }}>
          {curPresentation.viewpoints.map((_, index) =>
            <MenuItem key={index} value={index}>{index + 1}</MenuItem>)}
        </TextField>
        <TextField
          fullWidth
          label="Duration (seconds)"
          value={localDuration}
          onChange={(e) => {
            const { value } = e.target
            if (isNaN(value)) {
              e.target.style.borderColor = 'red'
            } else {
              e.target.style.borderColor = 'green'
              setLocalDuration(value)
            }
          }}
          onBlur={() => {
            if (
              localDuration === '' ||
              localDuration === '.' ||
              isNaN(localDuration)
            ) {
              setLocalDuration(0)
            }
          }}
          sx={{ mb: 2 }}
        />
        {meanwhile?.at === 'step' && (
          <Box role="alert" data-changed-meanwhile="" sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 2, p: 1.5, borderRadius: 1, bgcolor: 'action.hover' }}>
            <Typography variant="body2">{meanwhile.error || `${CHANGED} Your words stay here.`}</Typography>
            <Button size="small" variant="contained" disableElevation disabled={meanwhile.busy} onClick={openStepAgain} sx={{ flexShrink: 0 }}>Open it again</Button>
          </Box>
        )}
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
          <Button
            onClick={() => {
              const deletedViewpoint = cloneDeep(
                curPresentation.viewpoints[editingViewpointIndex]
              )
              // Delete the viewpoint
              const updatedViewpoints = curPresentation.viewpoints.filter(
                (_, idx) => idx !== editingViewpointIndex
              )
              setCurPresentation((prev) => ({
                ...prev,
                viewpoints: updatedViewpoints,
              }))
              handlePresentationUpdate({
                viewpoints: updatedViewpoints,
                deletedViewpoint,
              }).catch((error) => {
                // (not taken: the step is still there)
                setCurPresentation((prev) => ({ ...prev, viewpoints: curPresentation.viewpoints }))
                if (changedMeanwhile(error)) setMeanwhile({ at: 'page' })
                else setPublishMessage(error?.reason || 'The viewpoint could not be deleted.')
              })
              setActiveViewpointSettings(null)
            }}
            color="error"
            size="small"
            variant="contained"
          >
            Delete
          </Button>
          <Box>
            <Button
              onClick={() => setActiveViewpointSettings(null)}
              color="inherit"
              size="small"
              variant="text"
              sx={{ mr: 1 }}
            >
              Cancel
            </Button>
            <Button
              onClick={handleSettingsSave}
              color="secondary"
              size="small"
              variant="text"
            >
              Save
            </Button>
          </Box>
        </Box>
      </Box>
    </Popover>
  )

  // Publish: this version is published; or another one is (offered: publish this version in its place); or none yet.
  const offer = publishOffer(slatePresentations, currentVersion, { isPublic: curPresentation.isPublic })
  const currentPublished = offer.published
  // (told while it can still be pressed: the bar with Publish in it is open, and this version is not up yet or is offered again)
  const photosSaid = moreAnchorEl && mayPublish && presentationId && (!currentPublished || offer.again) ? photosNotShown(slate, curPresentation.deckLook?.direction) : ''
  // The public link exists once any version is published (the viewer shows the published one).
  const shareUrl = presentationShareUrl(slatePresentations, { baseUrl, slateShareId: slate?.shareId })
  const shareLinks = presentationShareLinks(shareUrl, slate?.options?.name)
  const handleCopyShareLink = async () => {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      setPublishMessage(`Link copied to clipboard: ${shareUrl}`)
    } catch {
      setPublishMessage(`Could not copy automatically. Anyone with this link can view: ${shareUrl}`)
    }
    setTimeout(() => setPublishMessage(null), 5000)
  }

  const settingsPopoverContent = (
    <Box sx={{ p: 2, minWidth: '300px' }}>
      <Box
        sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          mb: 2,
        }}
      >
        <Typography variant="h6">Presentation Settings</Typography>
        <IconButton
          onClick={handleSettingsClose}
          size="small"
          sx={{
            '&:hover': {
              backgroundColor: 'rgba(0, 0, 0, 0.04)',
            },
          }}
        >
          <CloseIcon />
        </IconButton>
      </Box>
      {/* (a deck with a style has it in its More menu, which this opens from) */}
      {talkSound && !curPresentation.deckLook && <Box sx={{ mb: 1.5, pb: 1, borderBottom: 1, borderColor: 'divider' }}><SoundOptions talk={talkSound} color="text.primary" row onLeave={handleSettingsClose} /></Box>}
      <Typography variant="subtitle2">Audience for version {currentVersion}: {offer.audience}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Publishing lets anyone with the presentation link or an embed view this version.
        Your canvas sharing settings stay the same.
      </Typography>
      <FormGroup>
        <FormControlLabel
          sx={{
            mb: '3px',
          }}
          control={
            <Switch
              checked={curPresentation.isPublic}
              onChange={(e) => {
                setCurPresentation((prev) => ({
                  ...prev,
                  isPublic: e.target.checked,
                }))
                handlePresentationUpdate({ isPublic: e.target.checked })
              }}
            />
          }
          label={
            <Box>
              <Typography>Make presentation public</Typography>
              <Typography variant="caption" color="text.secondary">
                Mark the published version as public. Leave off for an unlisted link.
              </Typography>
            </Box>
          }
        />
        {scenesSwitch && <FormControlLabel
          sx={{ mb: '3px' }}
          control={
            <Switch
              checked={showViewpointBorders}
              onChange={(e) => {
                setShowViewpointBorders(e.target.checked)
              }}
            />
          }
          label={
            <Box>
              <Typography>Show Scene Boundaries</Typography>
              <Typography variant="caption" color="text.secondary">
                View scene boundaries for editing (never shown when published)
              </Typography>
            </Box>
          }
        />}
        {onItsDrawing && <FormControlLabel
          sx={{ mb: '3px' }}
          control={
            <Switch
              checked={curPresentation.showNarrative}
              onChange={(e) => {
                setCurPresentation((prev) => ({
                  ...prev,
                  showNarrative: e.target.checked,
                }))
                handlePresentationUpdate({ showNarrative: e.target.checked })
              }}
            />
          }
          label={
            <Box>
              <Typography>Show narratives in scenes</Typography>
              <Typography variant="caption" color="text.secondary">
                Show the flyout narratives during presentations
              </Typography>
            </Box>
          }
        />}
        <FormControlLabel
          sx={{ mb: '3px' }}
          control={
            <Switch
              checked={curPresentation.autoplayOnPublish}
              onChange={(e) => {
                setCurPresentation((prev) => ({
                  ...prev,
                  autoplayOnPublish: e.target.checked,
                }))
                handlePresentationUpdate({
                  autoplayOnPublish: e.target.checked,
                })
              }}
            />
          }
          label={
            <Box>
              <Typography>Autoplay on load</Typography>
              <Typography variant="caption" color="text.secondary">
                Immediately starts the presentation on load and hides the
                control menu
              </Typography>
            </Box>
          }
        />
        <FormControlLabel
          control={
            <Switch
              checked={curPresentation.isEmbedded}
              onChange={(e) => {
                setCurPresentation((prev) => ({
                  ...prev,
                  isEmbedded: e.target.checked,
                }))
                handlePresentationUpdate({
                  isEmbedded: e.target.checked,
                })
              }}
              disabled={!curPresentation.autoplayOnPublish}
            />
          }
          label={
            <Box>
              <Typography>Embedded mode</Typography>
              <Typography variant="caption" color="text.secondary">
                Hides the top step (1/10, etc) menu during autoplay
              </Typography>
            </Box>
          }
          sx={{
            opacity: curPresentation.autoplayOnPublish ? 1 : 0.5,
            ml: 3, // Indent to show it's related to autoplay
          }}
        />
        <FormControlLabel
          control={
            <Switch
              disabled={!curPresentation.isEmbedded}
              checked={
                curPresentation.playOnHover && curPresentation.isEmbedded
              }
              onChange={(e) => {
                setCurPresentation((prev) => ({
                  ...prev,
                  playOnHover: e.target.checked,
                }))
                handlePresentationUpdate({
                  playOnHover: e.target.checked,
                })
              }}
            />
          }
          label={
            <Box>
              <Typography>
                Play On Hover{' '}
                <i style={{ fontSize: '0.8rem' }}>(embedded only)</i>
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Play the presentation when hovering, pause when exiting
              </Typography>
            </Box>
          }
          sx={{
            ml: 6, // Indent to show it's related to autoplay
          }}
        />
      </FormGroup>
      {lifting && !curPresentation.deckLook && workshopScenes(workshop).length > 0 && (
        <Typography variant="caption" component="p" color="text.secondary" data-present-stays-flat="" sx={{ mt: 1 }}>
          This presentation plays on boards, which stay flat.
        </Typography>
      )}
      {/* The library: anyone who uses Slatebox can open a copy of this presentation once it is reviewed. */}
      {authoring && mayPublish && (
        <Box data-testid="present-library" sx={{ mt: 2, pt: 2, borderTop: 1, borderColor: 'divider', display: 'grid', gap: 1 }}>
          <Typography variant="subtitle2">Library</Typography>
          <Typography variant="body2" color="text.secondary">
            Publish this presentation as it is now, for anyone to copy and make their own after a review.
          </Typography>
          <PublishStatus kind="presentation" shareId={slate?.shareId} guest={Boolean(Meteor.user()?.isAnonymous)}
            name={slate?.options?.name} description={slate?.options?.description}
            disabled={!presentationId || planning} disabledReason={!presentationId ? 'Make the presentation first.' : ''} />
        </Box>
      )}
    </Box>
  )

  const handleViewpointSettingsClick = (viewpoint, index, event) => {
    // Initialize local state with current viewpoint values
    setScenePosition(index)
    setLocalNarrative(viewpoint?.narrative ?? '')
    setLocalDuration((viewpoint?.duration ?? 3000) / 1000)
    setEditingViewpointIndex(index)
    setActiveViewpointSettings({ viewpoint, index })
    setViewpointSettingsAnchorEl(event.target)

    // highlightViewpoint(index, viewpoint)
  }

  // Where the AI's plan is: being made, or why there is none. Shown to whoever plans the slate.
  // Asks for the plan again (the presenter plans the slate anew; the notice goes while it does).
  const planRetry = (
    <Button size="small" variant="text" className="sb-presentation-plan-retry" onClick={() => setPlanAgain((n) => n + 1)}
      sx={{ color: 'inherit', textDecoration: 'underline', minWidth: 0, p: 0, verticalAlign: 'baseline', textTransform: 'none', fontSize: 'inherit' }}>
      Try again
    </Button>
  )
  const planStatus = (
    <>
      {planning && (
        // The whole label, never cut: it does not shrink or wrap; a phone shows "Planning…", and the
        // full words name the progress indicator everywhere.
        <Box aria-live="polite" className="sb-presentation-planning" sx={{ display: 'flex', alignItems: 'center', gap: 0.5,
          flexShrink: 0, whiteSpace: 'nowrap', color: plainColor(curPresentation?.presentationControlsColorKey) || 'common.white' }}>
          <CircularProgress size={14} color="inherit" aria-label={planningSecond ? PLANNING_SECOND : PLANNING} />
          <Typography variant="caption" aria-hidden data-testid="presentation-planning-text" sx={{ display: { xs: 'none', sm: 'inline' }, whiteSpace: 'nowrap' }}>{planningSecond ? PLANNING_SECOND : PLANNING}</Typography>
          <Typography variant="caption" aria-hidden sx={{ display: { xs: 'inline', sm: 'none' }, whiteSpace: 'nowrap' }}>{planningSecond ? 'Still planning…' : 'Planning…'}</Typography>
        </Box>
      )}
      {readyPlan && (
        <Box aria-live="polite" className="sb-presentation-plan-ready" sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0, whiteSpace: 'nowrap',
          color: plainColor(curPresentation?.presentationControlsColorKey) || 'common.white' }}>
          <Typography variant="caption" sx={{ whiteSpace: 'nowrap' }}>Slatebox's plan is ready</Typography>
          <Button size="small" variant="outlined" color="inherit" sx={{ minWidth: 0, py: 0, lineHeight: 1.6 }}
            onClick={(event) => {
              // The button goes once used: the presenter keeps the keyboard (Escape, the arrows).
              event.currentTarget.parentElement?.closest('[tabindex="-1"]')?.focus()
              applyDeck(readyPlan)
            }}>
            Use it
          </Button>
        </Box>
      )}
      {planNotice && !planning && curPresentation.deckLook && (
        // A styled deck is already Slatebox's own direction: the reason the AI did not plan it is
        // a chip (its words in the tooltip and in the More sheet), not a warning across the bar.
        <Tooltip title={planNotice}>
          <Chip size="small" label="Directed by Slatebox" aria-label={planNotice} className="sb-presentation-plan-chip"
            onClick={(event) => setMoreAnchorEl(event.currentTarget)}
            sx={{ display: { xs: 'none', sm: 'inline-flex' }, color: plainColor(curPresentation?.presentationControlsColorKey) || 'common.white', bgcolor: 'rgba(255,255,255,.14)', flexShrink: 0 }} />
        </Tooltip>
      )}
      {picturesHint && !planning && (
        <Typography variant="caption" aria-live="polite" className="sb-presentation-pictures-hint"
          sx={{ maxWidth: { xs: '100%', sm: 360 }, flexBasis: { xs: '100%', sm: 'auto' }, textAlign: 'center', lineHeight: 1.3,
            color: plainColor(curPresentation?.presentationControlsColorKey) || 'common.white' }}>
          {picturesHint}
        </Typography>
      )}
      {planNotice && !planning && !curPresentation.deckLook && (
        <Typography variant="caption" aria-live="polite" className="sb-presentation-plan-notice"
          sx={{ maxWidth: { xs: '100%', sm: 360 }, flexBasis: { xs: '100%', sm: 'auto' }, textAlign: 'center', lineHeight: 1.3,
            color: plainColor(curPresentation?.presentationControlsColorKey) || 'common.white' }}>
          {planNotice}
          {planRefusal && <>{' '}<PayNotice plain refusal={planRefusal} from="plan" retry={() => setPlanAgain(n => n + 1)} /></>}
          {!planRefusal && planRetryable(planNotice) && <>{' '}{planRetry}</>}
        </Typography>
      )}
    </>
  )

  // The presenter's own tools: refine with Slatebox, the style sheet, and the deck's versions,
  // settings, publishing and sharing. A styled deck keeps its bar small (the deck is full bleed):
  // its versions, settings, publishing and sharing open in a sheet from "More".
  const liveDeck = Boolean(curPresentation.deckLook)
  const refineButton = (
    <>
            <Tooltip
              title={
                slateHasChangedSincePresentationWasCreated
                  ? 'Click to refresh - your slate has changed!'
                  : 'Refine presentation'
              }
            >
              <span>
              <IconButton
                aria-label={slateHasChangedSincePresentationWasCreated ? 'Refresh the presentation: your slate has changed' : 'Refine presentation'}
                onClick={handleRefinementClick}
                disabled={planning}
                sx={refineButtonSx(curPresentation?.presentationControlsColorKey, slateHasChangedSincePresentationWasCreated)}
              >
                <AutoFixHighIcon />
              </IconButton>
              </span>
            </Tooltip>
    </>
  )
  const styleButton = (
    <>
            {curPresentation.deckLook?.direction && (
              <Tooltip title="Wear a style" disableTouchListener disableFocusListener>
                <span>
                  <IconButton
                    aria-label="Wear a style"
                    aria-haspopup="dialog"
                    data-present-style-button
                    onClick={(event) => setStyleAnchorEl(event.currentTarget)}
                    disabled={planning}
                    sx={toolColor(curPresentation?.presentationControlsColorKey)}
                  >
                    <PaletteIcon />
                  </IconButton>
                </span>
              </Tooltip>
            )}
    </>
  )
  const notesButton = (
    <Tooltip title="Speaker notes" disableTouchListener disableFocusListener>
      <IconButton
        aria-label="Speaker notes"
        aria-pressed={notesOpen}
        data-present-notes-button
        onClick={() => setNotesOpen((open) => !open)}
        sx={{ color: plainColor(curPresentation?.presentationControlsColorKey) || 'common.white' }}
      >
        <SpeakerNotesIcon />
      </IconButton>
    </Tooltip>
  )
  const barColor = curPresentation?.presentationControlsColorKey || 'common.white'
  const liftButton = lifting && (
    <Box sx={{ display: { xs: 'none', sm: 'contents' } }}>
      <LiftButton state={liftDark ? { ...lifts, on: false, here: false } : liftsNow} busy={lifts.here && !liftDark && !liftStuck && !liftSays.up && !liftSays.failed} disabled={planning} color={barColor} onAsk={handleLiftAsk} />
    </Box>
  )
  // the slate's sound: for people who may edit, Music & sounds beside it; for everybody else only the speaker, where the slate has sound
  const soundButton = talkSound && <SoundButton talk={talkSound} color={barColor} wide={liveDeck ? 'md' : 'lg'} />
  // In More (sheet) they stand in rows of one even grid; in a bar they follow each other.
  const deckTools = (sheet = false) => (
    <>
            <Tooltip title="Presentation Settings">
              <IconButton
                aria-label="Presentation settings"
                onClick={handleSettingsClick}
                sx={{
                  color:
                    plainColor(curPresentation?.presentationControlsColorKey) ||
                    'common.white',
                }}
              >
                <SettingsIcon />
              </IconButton>
            </Tooltip>
            <Tooltip title="View previous versions">
              <Button
                onClick={(event) => {
                  setVersionAnchorEl(event.currentTarget)
                  setDrawerOpen(true)
                }}
                sx={(theme) => ({
                  color:
                    plainColor(curPresentation?.presentationControlsColorKey) ||
                    'common.white',
                  cursor: 'pointer',
                  position: 'relative',
                  border: currentPublished
                    ? `1px solid ${theme.palette.success.light}`
                    : '1px solid',
                })}
                variant="outlined"
                size="small"
                fullWidth={sheet}
                startIcon={<HistoryIcon />}
              >
                Version {currentVersion} of {slatePresentations.length}
              </Button>
            </Tooltip>

            {mayPublish && <Tooltip
              title={offer.tooltip}
            >
              <Box component="span" sx={sheet ? { gridColumn: { xs: '1 / -1', sm: 'auto' } } : undefined}>
                {!sheet && ' '}
                {/* Wrapper needed for disabled Tooltip */}
                <Button
                  aria-description={`Anyone with the presentation link or an embed can view this version after publication.${photosSaid && ` ${photosSaid}`}`}
                  aria-label="Publish presentation"
                  onClick={pressPublish}
                  disabled={planning || (currentPublished && !offer.again) || !presentationId}
                  size="small"
                  fullWidth={sheet}
                  startIcon={<PublishIcon />}
                  // published, the button only says who may open it: as readable as the rest of the bar
                  sx={{ ...toolColor(curPresentation?.presentationControlsColorKey, { readable: currentPublished }), ...(sheet && { minHeight: 36, whiteSpace: 'nowrap' }) }}
                >
                  {offer.label}
                </Button>
              </Box>
            </Tooltip>}

            {/* Sharing the published link: in More, and in a bar on wider screens, where it has room. Until a version
                is published there is no public link, so the controls are disabled. */}
            {mayPublish && <Box data-share-buttons="" sx={sheet ? { gridColumn: '1 / -1', display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 1 } : { display: { xs: 'none', sm: 'contents' } }}>
              {[
                { key: 'copy', label: 'Copy presentation link', bg: '#2196f3', icon: <ContentCopyIcon sx={{ fontSize: 15 }} /> },
                { key: 'facebook', label: 'Share on Facebook', bg: '#3b5998', path: 'M18.77 7.46H14.5v-1.9c0-.9.6-1.1 1-1.1h3V.5h-4.33C10.24.5 9.5 3.44 9.5 5.32v2.15h-3v4h3v12h5v-12h3.85l.42-4z' },
                { key: 'email', label: 'Share by email', bg: '#333', path: 'M22 4H2C.9 4 0 4.9 0 6v12c0 1.1.9 2 2 2h20c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zM7.25 14.43l-3.5 2c-.08.05-.17.07-.25.07-.17 0-.34-.1-.43-.25-.14-.24-.06-.55.18-.68l3.5-2c.24-.14.55-.06.68.18.14.24.06.55-.18.68zm4.75.07c-.1 0-.2-.03-.27-.08l-8.5-5.5c-.23-.15-.3-.46-.15-.7.15-.22.46-.3.7-.14L12 13.4l8.23-5.32c.23-.15.54-.08.7.15.14.23.07.54-.16.7l-8.5 5.5c-.08.04-.17.07-.27.07zm8.93 1.75c-.1.16-.26.25-.43.25-.08 0-.17-.02-.25-.07l-3.5-2c-.24-.13-.32-.44-.18-.68s.44-.32.68-.18l3.5 2c.24.13.32.44.18.68z' },
                { key: 'linkedin', label: 'Share on LinkedIn', bg: '#046293', path: 'M6.5 21.5h-5v-13h5v13zM4 6.5C2.5 6.5 1.5 5.3 1.5 4s1-2.4 2.5-2.4c1.6 0 2.5 1 2.6 2.5 0 1.4-1 2.5-2.6 2.5zm11.5 6c-1 0-2 1-2 2v7h-5v-13h5V10s1.6-1.5 4-1.5c3 0 5 2.2 5 6.3v6.7h-5v-7c0-1-1-2-2-2z' },
              ].map(({ key, label, bg, icon, path }, i) => {
                const href = shareLinks?.[key]
                const linkProps = !href || key === 'copy' ? {} : {
                  component: 'a',
                  href,
                  ...(key === 'email' ? {} : { target: '_blank', rel: 'noopener noreferrer' }),
                }
                return (
                  <Tooltip key={key} title={shareLinks ? label : 'Publish to share'}>
                    <Box component="span" sx={sheet ? { display: 'grid' } : undefined}>
                      <IconButton
                        aria-label={label}
                        data-share={key}
                        disabled={!shareLinks}
                        onClick={key === 'copy' ? handleCopyShareLink : undefined}
                        {...linkProps}
                        sx={{
                          ...(sheet ? { width: '100%', height: 40, borderRadius: '10px' } : { width: 25, height: 25, p: '5px', ml: i === 0 ? 1 : 0.5, borderRadius: '4px' }),
                          color: '#fff',
                          backgroundColor: bg,
                          '&:hover': { backgroundColor: bg, opacity: 0.85 },
                          '&.Mui-disabled': { color: 'rgba(255, 255, 255, 0.7)', backgroundColor: 'rgba(0, 0, 0, 0.26)' },
                        }}
                      >
                        {icon || (
                          <SvgIcon sx={{ fontSize: 15 }}>
                            <path d={path} />
                          </SvgIcon>
                        )}
                      </IconButton>
                    </Box>
                  </Tooltip>
                )
              })}
            </Box>}
    </>
  )

  return (
    <>
      {surfaceFailed && (
        <Typography role="alert" sx={{ position: 'absolute', top: '70px', left: '50%', transform: 'translateX(-50%)',
          zIndex: 1000, bgcolor: 'background.paper', color: 'text.primary', px: 2, py: 1, borderRadius: 1, boxShadow: 2 }}>
          This slate could not be drawn for the presentation. Close the presenter and try again.
        </Typography>
      )}
      {publishMessage && (
        <Box
          role="status"
          sx={{
            position: 'absolute',
            top: '70px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1000,
            color: '#000',
            bgcolor: 'background.paper',
            padding: '8px 16px',
            borderRadius: '4px',
            boxShadow: 2,
            display: 'flex',
            alignItems: 'center',
            gap: 1,
            mt: 2,
          }}
        >
          <Typography variant="body2">{publishMessage}</Typography>
        </Box>
      )}
      {meanwhile?.at === 'page' && (
        <Box role="alert" data-changed-meanwhile="" sx={{ position: 'absolute', top: '70px', left: '50%', transform: 'translateX(-50%)', zIndex: 1001, width: 'max-content', maxWidth: 'calc(100% - 32px)',
          bgcolor: 'background.paper', color: 'text.primary', borderRadius: 1, boxShadow: 2, mt: 2, py: 1, pl: 2, pr: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
          <Typography variant="body2">{meanwhile.error || CHANGED}</Typography>
          <Button size="small" variant="contained" disableElevation disabled={meanwhile.busy} onClick={openAgain} sx={{ flexShrink: 0 }}>Open it again</Button>
          <IconButton size="small" aria-label="Close" onClick={() => setMeanwhile(null)}><CloseIcon fontSize="small" /></IconButton>
        </Box>
      )}
      <EmptyPhotoPlace words={emptyPhoto?.words ?? ''} onClose={() => setEmptyPhoto(null)} onGo={goToPhotoPlace} onPublish={() => { setEmptyPhoto(null); handlePublish(null) }} />
      <LeftOutLines lines={leftOutLines?.lines} error={leftOutLines?.error} busy={Boolean(leftOutLines?.busy)} onCancel={() => setLeftOutLines(null)}
        onOpenAgain={leftOutLines?.changed ? async () => { setLeftOutLines((now) => ({ ...now, busy: true })); const steps = await openAgain(); setMeanwhile(null); setLeftOutLines((now) => now && { ...now, busy: false, ...(steps ? { changed: false, error: '' } : { error: 'It could not be opened. Try again in a moment.' }) }) } : null}
        onPublish={(leftOut) => { setLeftOutLines((now) => ({ ...now, busy: true })); handlePublish(null, leftOut) }} />
      <BasePresent
        ref={refMethods}
        // Presenting to everyone starts once its deck is planned (at most PLAN_TIMEOUT_MS): the
        // presenter waits at the start, so the plan never moves them back.
        holdAtStart={livePlanning && planning}
        containerRef={containerRef}
        stageJSON={stageJSON}
        played={paged}
        captions={Boolean(curPresentation.deckLook?.stage)}
        // (a small talk's scenes are edited over the slate's drawing, where their numbers are)
        onDrawing={scenesShown && Boolean(curPresentation.deckLook?.stage)}
        slateSVG={curPresentation.slateSVG}
        orientData={curPresentation.orientData}
        showNarrative={curPresentation.showNarrative}
        viewpoints={curPresentation.viewpoints}
        presentationName={curPresentation.presentationName}
        presentationData={curPresentation.presentationData}
        presentationMenuBgColorKey={curPresentation.presentationMenuBgColorKey}
        presentationControlsColorKey={
          curPresentation.presentationControlsColorKey
        }
        playOnHover={curPresentation.playOnHover}
        intentionId={
          slate.options.ai?.isConversation?.intentionInitialData?.intentionId
        }
        showControls
        isEmbedded={false}
        isEditable
        onViewChange={(step) => {
          live?.onViewChange?.(step)
          soundStep(step, stepsPlayed)
          // learn mode (LearnBar.jsx) counts an overview's last slide
          window.dispatchEvent(new CustomEvent('slatebox:present-view', { detail: { shareId: slate.shareId, index: step, count: stepsPlayed } }))
        }}
        startAt={resume?.step}
        onLift={({ up, failed, late, why, again }) => {
          setLiftSays({ up, failed: Boolean(failed || late) })
          if (up) { setLiftStuck(null); liftPressed.current = false }
          if (why && authoring) {
            setLiftStuck({ again })
            if (liftPressed.current) { liftPressed.current = false; sayFlat(why) }
          }
          // told to who presents, once they asked for it or had it on screen; whoever only watches sees the talk go on flat
          if (failed && authoring && (liftAsked.current || liftSays.up)) sayFlat(failed)
          if (failed) setLiftDark(failed)
        }}
        sound={soundHooks}
        showFooter={showFooter}
        baseUrl={baseUrl}
        renderCustomControls={authoring ? () => (
          liveDeck ? (
            <>
              {planStatus}
              {refineButton}
              {styleButton}
              {liftButton}
              {soundButton}
              {notesButton}
              <Tooltip title="Publish, share, versions and settings" disableTouchListener disableFocusListener>
                <IconButton
                  aria-label="More presenter options"
                  aria-haspopup="dialog"
                  data-present-more
                  onClick={(event) => setMoreAnchorEl(event.currentTarget)}
                  sx={{ color: plainColor(curPresentation?.presentationControlsColorKey) || 'common.white' }}
                >
                  <MoreHorizIcon />
                </IconButton>
              </Tooltip>
            </>
          ) : (
          <>
            {planStatus}
            {refineButton}
            {styleButton}
            {soundButton}
            {notesButton}
            {deckTools()}
          </>
          )
        ) : (livePlanning || readyPlan) ? () => <>{planStatus}{soundButton}</> : talkSound?.sound.on ? () => soundButton : undefined}
      />
      {authoring && notesOpen && (
        <SpeakerNotes
          shareId={slate?.shareId}
          presentationId={presentationId}
          viewpoints={curPresentation.viewpoints}
          currentView={stepHere}
          page={paged && { at: Math.max(0, curPresentation.currentView) - (paged.before ?? 0), total: stepsPlayed - (paged.before ?? 0) }}
          live={liveDeck}
          onClose={() => setNotesOpen(false)}
        />
      )}

      <Popover
        open={drawerOpen}
        anchorEl={versionAnchorEl}
        onClose={() => {
          setDrawerOpen(false)
          setVersionAnchorEl(null)
        }}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'center',
        }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: 'center',
        }}
        slotProps={{
          paper: {
            sx: {
              width: 320,
              maxHeight: 400,
              overflow: 'auto',
            },
          },
        }}
      >
        <Box sx={{ p: 2 }}>
          <Typography
            variant="h6"
            sx={{
              position: 'sticky',
              top: 0,
              bgcolor: 'background.paper',
              py: 1,
              zIndex: 1,
            }}
          >
            Version History
          </Typography>
          <List>
            {slatePresentations.map((presentation, index) => (
              <ListItemButton
                key={presentation._id}
                onClick={() =>
                  handleVersionSelect(slatePresentations.length - index)
                }
                selected={currentVersion === slatePresentations.length - index}
              >
                <ListItemText
                  primary={
                    <Box
                      sx={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                      }}
                    >
                      <span>{`Version ${
                        slatePresentations.length - index
                      }`}</span>
                      {presentation.isPublished && (
                        <Box
                          sx={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 0.5,
                          }}
                        >
                          <Typography
                            variant="caption"
                            sx={{
                              color: 'success.dark',
                              backgroundColor: 'success.lighter',
                              px: 1,
                              py: 0.5,
                              borderRadius: 1,
                              fontSize: '0.75rem',
                            }}
                          >
                            Published
                          </Typography>
                          <Tooltip title="Copy URL">
                            <IconButton
                              size="small"
                              onClick={(e) => {
                                e.stopPropagation() // Prevent version selection
                                navigator.clipboard.writeText(presentation.url)
                                setPublishMessage(
                                  `URL copied to clipboard: ${presentation.url}`
                                )
                                setTimeout(() => setPublishMessage(null), 5000)
                              }}
                              sx={{
                                p: 0.5,
                                '&:hover': {
                                  backgroundColor: 'rgba(0, 0, 0, 0.04)',
                                },
                              }}
                            >
                              <ContentCopyIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Copy embed code">
                            <IconButton
                              size="small"
                              aria-label="Copy embed code"
                              onClick={async (e) => {
                                e.stopPropagation()
                                try {
                                  const snippet = presentationEmbed(presentation, slate, baseUrl)
                                  await navigator.clipboard.writeText(snippet)
                                  setPublishMessage('Embed code copied to clipboard')
                                } catch {
                                  setPublishMessage('Could not copy the embed code. Check clipboard access and try again.')
                                }
                                setTimeout(() => setPublishMessage(null), 5000)
                              }}
                              sx={{
                                p: 0.5,
                                '&:hover': {
                                  backgroundColor: 'rgba(0, 0, 0, 0.04)',
                                },
                              }}
                            >
                              <CodeIcon fontSize="small" />
                            </IconButton>
                          </Tooltip>
                          <Tooltip title="Unpublish">
                            <IconButton
                              aria-label="Unpublish presentation"
                              size="small"
                              onClick={(e) => {
                                e.stopPropagation()
                                handleUnpublish(presentation)
                              }}
                              sx={{
                                p: 0.5,
                                '&:hover': {
                                  backgroundColor: 'rgba(0, 0, 0, 0.04)',
                                },
                              }}
                            >
                              <DeleteIcon fontSize="small" color="error" />
                            </IconButton>
                          </Tooltip>
                        </Box>
                      )}
                    </Box>
                  }
                  secondary={new Date(presentation.timestamp).toLocaleString()}
                />
              </ListItemButton>
            ))}
          </List>
          {publishedByOther && (
            <Box sx={{ borderTop: 1, borderColor: 'divider', pt: 1.5 }}>
              <Typography variant="body2">
                {`The public link plays ${publishedByOther.author ? `a presentation by ${publishedByOther.author}` : 'a teammate’s presentation'}.`}
              </Typography>
              <Button size="small" color="error" sx={{ mt: 0.5, ml: -0.5 }} onClick={() => handleUnpublish(publishedByOther)}>
                Take it down
              </Button>
            </Box>
          )}
        </Box>
      </Popover>

      <Popover
        open={Boolean(moreAnchorEl)}
        // (over the whole bar, never over its counter: the bar is taller than the button that opens this)
        anchorEl={barOf(moreAnchorEl)}
        onClose={() => setMoreAnchorEl(null)}
        anchorOrigin={{ vertical: -8, horizontal: 'center' }}
        transformOrigin={{ vertical: 'bottom', horizontal: 'center' }}
        slotProps={{ paper: { 'aria-label': 'More presenter options', sx: { bgcolor: 'rgba(18,18,24,.94)', color: '#fff', backdropFilter: 'blur(14px)', borderRadius: '18px', p: 1.5, width: 'min(480px, calc(100vw - 32px))', maxWidth: 'none', maxHeight: Math.max(200, (barOf(moreAnchorEl)?.getBoundingClientRect().top ?? 9999) - 24) } } }}
      >
        {talkSound && <Box sx={{ mb: 1, pb: 1, borderBottom: '1px solid rgba(255,255,255,.16)' }}><SoundOptions talk={talkSound} color="common.white" row onLeave={() => setMoreAnchorEl(null)} /></Box>}
        {planNotice && (
          <Typography variant="caption" component="p" className="sb-presentation-plan-notice" sx={{ opacity: 0.85, mb: 1, mx: 0.5, lineHeight: 1.35 }}>
            {planNotice}
            {planRefusal && <>{' '}<PayNotice plain refusal={planRefusal} from="plan" retry={() => setPlanAgain(n => n + 1)} /></>}
            {!planRefusal && planRetryable(planNotice) && <>{' '}{planRetry}</>}
          </Typography>
        )}
        <Box data-more-tools="" sx={{ display: 'grid', gridTemplateColumns: { xs: '40px minmax(0, 1fr)', sm: '40px minmax(0, 1fr) minmax(0, 1.4fr)' }, alignItems: 'center', gap: 1 }}>
          {deckTools(true)}
        </Box>
        {photosSaid && <Typography variant="caption" component="p" data-photos-not-shown="" sx={{ opacity: 0.85, mt: 1, mx: 0.5, lineHeight: 1.35 }}>{photosSaid}</Typography>}
        {lifting && <LiftOptions state={liftsNow} disabled={planning} onAsk={handleLiftAsk} />}
      </Popover>

      <StyleSheet
        anchorEl={styleAnchorEl}
        onClose={() => setStyleAnchorEl(null)}
        current={curPresentation.deckLook?.deck?.style?.id}
        onPick={handleStylePick}
        onRevert={handleStyleRevert}
        canRevert={styleCanRevert}
        onRefine={handleStyleRefine}
        onRemix={handleRemix}
        busy={planning || Boolean(curPresentation.isAnalyzing) || pictureBusy}
        ownSteps={changedByHand({ viewpointsManuallyChanged: manualViewpointChanges })}
        pictures={deckPictures}
        noPictures={picturesNeedHttpsHere() ? 'Pictures need an https address on this server.' : ''}
        onPicture={presentationId ? handlePicture : null}
      />

      <Popover
        open={Boolean(refinementAnchorEl)}
        anchorEl={refinementAnchorEl}
        onClose={handleRefinementClose}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'center',
        }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: 'center',
        }}
      >
        <Box sx={{ p: 2, pb: 0 }}>
          <Box
            sx={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              mb: 2,
            }}
          >
            <Typography variant="h6">Refine Presentation</Typography>
            <IconButton
              onClick={handleRefinementClose}
              size="small"
              sx={{
                '&:hover': {
                  backgroundColor: 'rgba(0, 0, 0, 0.04)',
                },
              }}
            >
              <CloseIcon />
            </IconButton>
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Adjust this presentation with AI prompts.
          </Typography>
        </Box>
        <List sx={{ width: 330 }}>
          <ListItemButton
            onClick={() => {
              handleRefinementClose({ addMore: true })
            }}
          >
            <ListItemText primary="Add more steps &rarr;" />
          </ListItemButton>
          <ListItemButton
            onClick={() => {
              handleRefinementClose({ addLess: true })
            }}
          >
            <ListItemText primary="Add fewer steps &rarr;" />
          </ListItemButton>
          <Box sx={{ p: 2 }}>
            <TextField
              fullWidth
              multiline
              rows={4}
              placeholder="Custom instructions &rarr;"
              size="small"
              value={customPromptValue}
              onChange={(e) => setCustomPromptValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && e.ctrlKey) {
                  handleCustomPrompt()
                }
              }}
              sx={{
                width: '300px',
              }}
              slotProps={{
                input: {
                  endAdornment: (
                    <IconButton size="small" onClick={handleCustomPrompt}>
                      <SendIcon fontSize="small" />
                    </IconButton>
                  ),
                },
              }}
            />
          </Box>
        </List>
      </Popover>

      <Popover
        open={Boolean(settingsAnchorEl)}
        anchorEl={settingsAnchorEl}
        onClose={handleSettingsClose}
        anchorOrigin={{
          vertical: 'top',
          horizontal: 'center',
        }}
        transformOrigin={{
          vertical: 'bottom',
          horizontal: 'center',
        }}
      >
        {settingsPopoverContent}
      </Popover>

      {viewpointSettingsPopover}
    </>
  )
}
