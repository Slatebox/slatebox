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
import MovieOutlined from '@mui/icons-material/MovieOutlined'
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
import useMediaQuery from '@mui/material/useMediaQuery'
import PublishStatus from './library/PublishStatus'
import HistoryIcon from '@mui/icons-material/History'
import DeleteIcon from '@mui/icons-material/Delete'
import ContentCopyIcon from '@mui/icons-material/ContentCopy'
import FormGroup from '@mui/material/FormGroup'
import FormControlLabel from '@mui/material/FormControlLabel'
import Switch from '@mui/material/Switch'
import CodeIcon from '@mui/icons-material/Code'
import { stepAgain } from '../../api/common/speaker-notes.mjs'
import { haveIds, stepId, withIds } from '../../api/common/step-ids.mjs'
import CloseIcon from '@mui/icons-material/Close' // Add this import at the top with other imports
import { Slatebox } from 'slateboxjs'
import '../../api/client/stickyShape'
import { numberPlaces } from './presentations/numberPlaces.mjs'
import BasePresent from './presentations/BasePresent'
import { currentPresentation, isPresentOpen, openRoom, presenterWindowOpen, slateBackgroundColorAtom } from '../jotai/atoms'
import CONSTANTS from '../../api/common/constants'
import calculateViewpointMetrics from './presentations/calculateViewpointMetrics'
import { presentationEmbed } from './presentations/presentationEmbed.mjs'
import { presentationShareUrl, presentationShareLinks } from './presentations/presentationShare.mjs'
import { PHONE_QUERY, ROOM_PUBLISH, ROOM_VERSIONS, refineButtonSx, toolColor } from './presentations/presenterBar.mjs'
import { nearestStep, ownPageDeck } from './presentations/designPlay.mjs'
import buildFallbackPresentation, { reconcileViewpoints } from './presentations/buildFallbackPresentation.mjs'
import { lanesToDraw, workshopScenes, workshopScenesKey } from './presentations/workshopScenes.mjs'
import prepareSlateSurface, { retakeStage, stageFollowsHidden } from './presentations/prepareSlateSurface'
import { hiddenNotes } from '../common/hiddenNotes.mjs'
import LeftOutLines from './presentations/LeftOutLines'
import Unfinished, { publishedAnyway } from './presentations/Unfinished'
import { pagesSeen } from '../../api/common/design/piece.mjs'
import { readPages } from '../../api/common/design/pages.mjs'
import { calmMotion, focusNote } from '../common/note-focus.mjs'
import { photosDrawn, photosNotShown } from './presentations/photosNotShown.mjs'
import { leftOutAfter } from './presentations/leftOutWords.mjs'
import { cssUrl } from './presentations/presentationBackground.mjs'
import {
  extractPresentationLayout,
  findPresentationViewpointElements,
  withPresentationTimeout,
} from './presentations/presentationRuntime.mjs'
import { layoutNotes } from './presentations/presentationFraming.mjs'
import { changedHere, completeDeck, isTrivialLayout, planFailureReason, presentedDeck, publishOffer, refineGlow, workshopDeck } from './presentations/presentationPlan.mjs'
import { openingOf, planArrival, sayLost, stepOf } from './presentations/presentationSteps.mjs'
import { carryImages, composeDeck, directionToWear, pictureSlots, remixDirection } from './presentations/presentationCompose.mjs'
import { leftOut, sayLeftOut } from './presentations/styleRoom.mjs'
import { pushInDeckRecord } from './presentations/presentationPushIns.mjs'
import { replaceInOwnStep } from '../../api/client/replaceSlate.mjs'
import { REVERT_TAKES_MORE, cameraDeck, hasStyleOriginal, isBakedDeck, ownLayout, playableDeck, playsLook, playsWornStyle, revertTakesMore, revertToOriginal, revertedPresentation, saysItself, wearStyle } from './presentations/presentationBake.mjs'
import { layoutIds, layoutToWear, lookToFollow, styledDeck } from './presentations/pageLook.mjs'
import { carried, isHiddenLine, remarked, withoutMarks } from '../../api/common/hidden-lines.mjs'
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
import StepEditButton from './presentations/StepEditButton'
import PayNotice from './PayNotice'
import { plainBackground, plainColor } from '../../api/common/svg-values.mjs'
import { solidsHere } from '../../api/common/solids/flag.mjs'
import { viewKey } from '../../api/common/solids/keys.mjs'
import { ANGLE_AND_LIGHT, AngleButton, BOARD_2D, LiftOptions, NO_STEP, ONE_STEP, REFINE_3D, StepSwitch, WholeTalkOffer, boardSteps, liftState, simple2D } from './presentations/LiftButton'
import { NOT_SAVED, NOT_SAVED_YET } from './presentations/SceneSaved'
import { PRESENTER_ESCAPE } from './presentations/presenterEscape.mjs'
import { ONE_IS_MADE, SAVE_VIDEO, closeVideoDialog, saveAsVideo } from './presentations/saveAsVideo.mjs'
import { drawsSolids, flatWords } from './presentations/liftLoader.mjs'
import useSceneEdits from './presentations/useSceneEdits'
import { asKeptThere, namedAsKept, saveCarried } from './presentations/otherDeck.mjs'
import { PHONE_BAR } from './presentations/presenterBar.mjs'
import { lazyInside } from '../common/guarded'
import { liftAsk, liftUnsure } from '../../api/common/lift-ask.mjs'
import { placed, sayWhich } from '../../api/common/step-words.mjs'
import { originalNamed } from '../../api/common/original-names.mjs'
import { againIn3D, asKept, heldDeck, heldLook, keepIn3D, liftedStep, liftedSteps, lostScenes, stepFields, stepGivenOut } from '../../api/common/presentation-lift.mjs'
import { SoundButton, SoundOptions } from './presentations/SoundButton'
import useTalkSound from './presentations/useTalkSound'
import { useParams } from '../router'
import { pageProjectKey } from '../../api/client/pageProjectKey'

const SceneEditor = lazyInside(() => import('./presentations/SceneEditor'))
SceneEditor.what = ANGLE_AND_LIGHT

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
/** Said where a change of the sound could not be saved. */
const SOUND_STAYS = 'The sound could not be changed. It is as it was.'
const noPlan = (why) => `Slatebox's plan is unavailable: ${why}${/[.!?]$/.test(why) ? '' : '.'} Showing an automatic grouping of the slate.`
// A plan the model was too slow for (or could not be reached for) is worth asking for again: the provider is often
// quicker on a second try. A missing key or a refusal by the meter is not (PayNotice has its own way on).
const planRetryable = (notice) => typeof notice === 'string' && notice.startsWith("Slatebox's plan is unavailable:") && /took too long|could not be reached|couldn't answer just now/i.test(notice)
// What the presenter says when the planner answered without a plan: an empty slate is just said.
const noticeFor = (result) => (result.trivial ? null : result.empty ? result.reason : noPlan(planFailureReason(result)))
// A saved deck played over the slate as it is now: notes that are gone are left out, notes added
// since it was made are shown (see completeDeck). Its steps play in its own order: a board's lanes
// open only the automatic sequence, never a deck someone kept (their cards are brought up to date).
const playDeck = (viewpoints, layout, scenes) => completeDeck(reconcileViewpoints(viewpoints, layout, scenes, { inOrder: true }), layout)
const CHANGED = 'This presentation was changed in the meantime.'
const SCENE_STAYS = 'The step is gone. Somebody has worked on the scene added after it, so that one stays.'
const REVERTED_WITHOUT = 'The original is back, but some of its lines are missing. Look through your steps.'
const changedMeanwhile = (error) => error?.error === 'presentation-changed'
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
 * `leaving`: a ref that is told whether closing now would lose changes that are not saved.
 */
export default function PresentSlate({ slate, canAuthor = false, workshop = null, live = null, leaving = null }) {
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
  /** Every change to a presentation. → the server's answer (null: nobody is signed in any more, and nothing was written) */
  const saveChange = async (what) => {
    const saved = await Meteor.callAsync(CONSTANTS.methods.presentations.update, what)
    if (saved) setSlatePresentations((decks) => changedHere(decks, what.presentationId, what))
    return saved
  }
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
  // One line beside it, for a slate where it takes back more than the styles brought.
  const [revertNote, setRevertNote] = useState('')
  const [roomNote, setRoomNote] = useState(null) // { id, text }: a style that would leave steps out, not worn yet
  // Presenter view: the presenter's own speaker notes, the next step and a clock (SpeakerNotes.jsx).
  const [notesOpen, setNotesOpen] = useState(false)
  // A styled deck's "More" sheet: versions, settings, publishing and sharing.
  const [moreAnchorEl, setMoreAnchorEl] = useState(null)
  const roomPublish = useMediaQuery(ROOM_PUBLISH, { noSsr: true }), roomVersions = useMediaQuery(ROOM_VERSIONS, { noSsr: true })
  const [settingsAnchorEl, setSettingsAnchorEl] = useState(null)
  const [versionAnchorEl, setVersionAnchorEl] = useState(null)
  const [customPromptValue, setCustomPromptValue] = useState('')
  const [baseUrl, setBaseUrl] = useState(Meteor.settings.public.baseUrl)
  const [publishMessage, setPublishMessage] = useState(null)
  const noticeTimer = useRef(null)
  // the Undo beside it: { stands(): whether what it would take back is still the last thing done, take(): → what is said then }
  const [undoSaid, setUndoSaid] = useState(null)
  /** What is said over the stage for a while, one at a time, with one timer and its own Undo: a newer one ends the older, all of it. ms 0: until the next. */
  const notice = (words, ms = 6000, undo = null) => {
    clearTimeout(noticeTimer.current)
    setPublishMessage(words)
    setUndoSaid(undo)
    noticeTimer.current = words && ms ? setTimeout(() => setPublishMessage(null), ms) : null
  }
  // Whether the deck this page has came with the marks of its hidden lines (hidden-lines.mjs). A live talk led again after a
  // reload has it as followers do, without: a blank line of that one is never taken as meant.
  const marked = useRef(true)
  // Somebody else changed this presentation: nothing was saved over it. at: 'step' (a step is being written) or 'page'; { busy, error }
  const [meanwhile, setMeanwhile] = useState(null)
  const [unfinished, setUnfinished] = useState(null) // { left, say, seen } while Publish says what still stands in for something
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
  // how often the talk has gone to another step: somebody who went on and came back is on that number again
  // A design is presented as its link plays it: page by page, each piece once (designPlay.mjs). Only what is played: the presentation's
  // own steps are the ones that are kept, changed and published. They play themselves while their scenes are shown for editing, and
  // once somebody changed one or put one in 3D, as they then do for a visitor.
  // what the stage draws, and what is worked out of it: without the notes a board hides by now
  // the notes chosen on the slate as Present was opened: what "Add a step" begins with
  const [chosenThere] = useState(() => (((slate?.v2 ?? slate)?.getSelectedNodes?.()) ?? []).map((node) => String(node.id ?? node.options?.id)))
  const stageJSON = useCleanStage(curPresentation.slateJSON, slate)
  const [scenesOpen, setScenesOpen] = useState(false)
  const [upright] = useState(() => Boolean(window.matchMedia?.(`${PHONE_QUERY} and (orientation: portrait)`)?.matches))
  const room = useAtomValue(openRoom)
  const pagesFor = (viewpoints, look) => (live || showViewpointBorders || scenesOpen || !look ? null : ownPageDeck({ viewpoints, deck: look.deck, changed: manualViewpointChanges, slateJSON: stageJSON, room }, { upright }))
  const paged = useMemo(() => pagesFor(curPresentation.viewpoints, curPresentation.deckLook),
    [Boolean(live), showViewpointBorders, Boolean(scenesOpen), curPresentation.viewpoints, curPresentation.deckLook, manualViewpointChanges, stageJSON, room])
  // Its steps' narratives are seen over the slate's drawing and over its live stage, not where its pages or a worn style say the words: no switch for them there.
  const wordsSwitch = showViewpointBorders || !curPresentation.deckLook || (!paged && (Boolean(curPresentation.deckLook.stage) || !saysItself(curPresentation.deckLook.deck)))
  const stepsPlayed = paged?.steps.length ?? curPresentation.viewpoints?.length ?? 0
  // the presentation's own step that is on the screen: 3D and the speaker notes are kept with it
  // (-1 on a room's join card: it is no step, also where the opening frames its notes)
  const stepHere = paged && Math.max(0, curPresentation.currentView) < (paged.before ?? 0) ? -1 : paged ? nearestStep(paged.steps[Math.max(0, curPresentation.currentView)], curPresentation.viewpoints) : curPresentation.currentView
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
  nowShowing.current = { view: curPresentation.currentView, viewpoints: curPresentation.viewpoints, paged: Boolean(paged), staysPaged: (deck) => Boolean(paged && pagesFor(deck.viewpoints, deck.look)) }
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
    // (it may have waited beside a version of this person's own: keepOwn)
    if (deck.presentationId) { setPresentationId(deck.presentationId); setCurrentVersion(deck.version) }
    if (!stay) refMethods.current?.handleRestart()
    // A styled deck plays on the live canvas, over a copy of the slate (a slate with boards has none
    // until a kept style arrives: its automatic sequence plays over the slate's drawing).
    setCurPresentation((prev) => ({ ...prev, presentationName: deck.name || prev.presentationName, viewpoints: deck.viewpoints, ...(deck.look ? { deckLook: deck.look, slateJSON: prev.slateJSON ?? stageCopy(slate) } : {}) }))
  }
  // While the plan waits, the sequence on the screen is kept nowhere: the first change of its words, order, style or pictures, and
  // publishing it, makes it a version of its own, and the plan stays whole in its version, to be used now or later. (A step put in
  // 3D alone is the plan's too: otherDeck.mjs.) → the version to save the change in
  const planWaits = Boolean(readyPlan?.presentationId && readyPlan.presentationId === presentationId)
  const planBeside = Boolean(readyPlan?.presentationId && !planWaits)
  const besidePlan = useRef(null)
  // Changes on their way to the server, from the press to the last answer: the plan can be used after them, so that none of them
  // comes back over it.
  const [saving, setSaving] = useState(0)
  const saves = (work) => async (...given) => {
    setSaving((now) => now + 1)
    try { return await work(...given) } finally { setSaving((now) => now - 1) }
  }
  const keepOwn = async () => {
    if (!planWaits) return { presentationId, version: currentVersion, changes: manualViewpointChanges }
    if (besidePlan.current?.plan !== presentationId) {
      const { viewpoints, deckLook, boardStyle } = curPresentation
      const kept = saveChange({
        presentationId, marks: marked.current, beside: { viewpoints, direction: deckLook?.direction ?? null, style: deckLook?.style ?? boardStyle ?? null },
      })
      besidePlan.current = { plan: presentationId, kept }
      kept.catch(() => { besidePlan.current = null })
    }
    const own = await besidePlan.current.kept
    if (!own) { besidePlan.current = null; throw new Error('Signed out') }
    setPresentationId(own.presentationId)
    setCurrentVersion(own.version)
    return { ...own, changes: { deleted: [], updated: [] }, says: `Slatebox's plan stays version ${readyPlan.version}.` }
  }
  const sayKept = ({ version, says }) => {
    if (!says) return
    notice(`Your change is kept as version ${version}. ${says}`, 8000)
  }
  // "Use it", pressed after a change of their own: the plan is what they chose, so it becomes their newest version, which is what
  // opens next, and their change stays in its version.
  const usingPlan = useRef(false)
  const usePlan = async () => {
    if (usingPlan.current) return
    usingPlan.current = true
    let now = {}, marks = null
    try {
      ({ marks = null, ...now } = await saveChange({ presentationId: readyPlan.presentationId, newest: true }) ?? {})
    } catch (error) {
      notice(`Slatebox's plan plays now, but your own version opens next time: ${error?.reason || 'the choice could not be saved.'}`, 8000)
    } finally {
      usingPlan.current = false
    }
    applyDeck({ ...(marks ? remarked(readyPlan, marks) : readyPlan), ...now })
  }
  // While the plan waits, the sequence that plays on has lasting names for its steps, so that a version of its own has the same ones.
  useEffect(() => {
    if (readyPlan) setCurPresentation((prev) => {
      const { viewpoints, look } = (!haveIds(prev.viewpoints) && namedAsKept({ viewpoints: prev.viewpoints, look: prev.deckLook }, { viewpoints: withIds(prev.viewpoints, { fresh: true }) })) || {}
      return viewpoints ? { ...prev, viewpoints, ...(look && { deckLook: look }) } : prev
    })
  }, [readyPlan])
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

        const analyze = (more = {}) => withPresentationTimeout(Meteor.callAsync(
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
            ...more,
          }
        ), PLAN_TIMEOUT_MS, 'Slatebox took too long to plan this slate.')
        // the sequence that plays, kept as it is with no agent (saveCopy); the agent's plan where that is there by now
        copyOf.current = async () => {
          const result = await analyze({ asItPlays: true })
          return result?.presentationId ? { ...result, plan: result.automatic ? null : styledDeckOf(result) } : null
        }

        if (!authoring) {
          // The published deck, as the slate is now; otherwise, presenting to everyone, this
          // person's plan (the AI's), and for anyone else the local sequence.
          const saved = await Meteor.callAsync(CONSTANTS.methods.presentations.forPlayer, {
            slateShareId: slate.shareId, asPublished: true, forPlayback: !live, live: Boolean(live),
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
          live?.onDeck({ name, viewpoints: viewpoints.map((step) => stepGivenOut({ nodeIds: step.nodeIds, narrative: step.narrative, duration: step.duration, ...fieldsOf(step) })), ...lookToFollow(look, solidsHere()) })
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
            // What is kept is what plays: the server's own plan of the slate as it is now, which is this sequence, with the
            // pictures it found and with all that was changed about its steps before (3D, a style, scenes added after them).
            const kept = local && styledDeckOf(result)
            if (kept) {
              const same = kept.viewpoints.length === local.viewpoints.length && !kept.look.deck && JSON.stringify(carryImages(local.direction, [result.direction])) === JSON.stringify(local.direction)
              // (the same steps with nothing new to draw: nobody is moved by that)
              if (same) setCurPresentation((prev) => (prev.viewpoints.length === kept.viewpoints.length ? { ...prev, viewpoints: kept.viewpoints, deckLook: kept.look } : prev))
              else arrive({ name: result.name, presentationId: result.presentationId, version: result.version, ...kept })
            } else setCurPresentation((prev) => { const now = in3D({ viewpoints: prev.viewpoints, look: prev.deckLook }, result), named = namedAsKept(now, result) ?? now; return named.viewpoints === prev.viewpoints ? prev : { ...prev, viewpoints: named.viewpoints, deckLook: named.look } })
          }
          // A saved deck plays over the slate as it is now. An automatic one is the local
          // sequence, which is already built from the slate as it is now.
          const styled = result.automatic ? null : styledDeckOf(result)
          const playable = styled ? styled.viewpoints : result.automatic ? [] : playDeck(result.viewpoints, preziData, scenes)
          if (playable.length) arrive({ name: result.name, viewpoints: styled ? playable : processViewpoints(playable, preziData), look: styled?.look ?? lookOn(slate, localLook, playable), presentationId: result.presentationId, version: result.version, kept: true })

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
    notice(`This presentation is unpublished. Reopening its viewer or embeds will no longer show it. Direct image links, cached views, and saved or remixed copies may remain.`, 5000)
  }

  // Publish, pressed: a stand-in or an empty photo place visitors would see is named first, once for the same state of them; it is
  // published all the same if they say so.
  const pressPublish = async (event) => {
    const button = { currentTarget: event?.currentTarget } // (gone from the event once this has waited)
    const nodes = (slate?.v2 ?? slate)?.nodes?.allNodes ?? [], pages = paged ? pagesSeen(nodes) : readPages(nodes).filter(({ real }) => real)
    const words = pages.length ? await import('../../api/common/design/unfinished.mjs').catch(() => null) : null, left = words?.unfinishedOn(pages)
    if (left && !publishedAnyway.has(left.state)) setUnfinished({ left, say: words.unfinishedWords(left, { alone: pages.length < 2 }), seen: words.unfinishedSeen(left, 'visitors') })
    else handlePublish(button)
  }
  const goToUnfinished = () => {
    const { first } = unfinished.left
    setUnfinished(null)
    setMoreAnchorEl(null)
    setPresentOpen(false)
    // (once the presenter is gone and the canvas has the screen again)
    setTimeout(() => focusNote(slate?.v2 ?? slate, first, { reduced: calmMotion() }), 0)
  }
  // leftOut: what its owner chose for the lines a board's hidden answer keeps out of it (LeftOutLines), each { line, text }
  const handlePublish = saves(async (event, leftOut) => {
    // Publishing disables this button (the version is published), and a disabled button drops the
    // keyboard to the page: Escape, the arrows and Space would no longer reach the presenter. The
    // presenter's own focusable frame keeps it.
    event?.currentTarget?.parentElement?.closest?.('[tabindex="-1"]')?.focus?.({ preventScroll: true })
    // What is published is the slate as it is saved: a change still on its way is waited for, a little while.
    if (savesWaiting()) {
      notice('Saving your last change first…', 0)
      await savesAnswered(SAVE_WAIT_MS)
      notice(null)
    }
    // A refusal (a student account, a slate in last term's class) is shown, never swallowed.
    let own = null
    const published = await keepOwn().then((kept) => { own = kept; return Meteor.callAsync(
      CONSTANTS.methods.presentations.publish,
      {
        tellShortened: true,
        slateShareId: slate.shareId,
        version: own.version,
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
        manualViewpointChanges: own.changes,
        marks: marked.current,
        intentionId:
          slate.options.ai?.isConversation?.intentionInitialData?.intentionId,
        ...(leftOut && { leftOut }),
      }
    ) }).catch((error) => {
      if (error?.error === 'lines-left-out' && Array.isArray(error.details?.lines)) {
        setLeftOutLines((before) => ({ lines: leftOutAfter(leftOut && before?.lines, error.details.lines), error: leftOut ? error.reason : '' }))
        return null
      }
      // (what was written for those lines stays: the steps are read again, and it is published with a second press)
      if (changedMeanwhile(error)) { if (leftOut) setLeftOutLines((now) => ({ ...now, busy: false, changed: true, error: CHANGED })); else setMeanwhile({ at: 'page' }); return null }
      if (leftOut) setLeftOutLines(null)
      notice(error?.reason || error?.message || 'The presentation could not be published.', 8000)
      return null
    })
    if (!published) return
    // (shortened: what visitors do not get of words too long for a published presentation; a server from before says its address alone)
    const { url: presentationUrl, shortened, asDrawn } = typeof published === 'string' ? { url: published } : published
    setLeftOutLines(null)
    // (what was written in the dialog is in the presentation now: this page has it too, or its next save would put the old line back)
    if (leftOut?.some(({ text }) => text)) await openAgain()
    // (shown a while, longer when there is more to read)
    const told = [own.says, shortened, asDrawn && photosDrawn(slate)].filter(Boolean).join(' '), more = told && `. ${told}`
    // Show temporary message and copy URL
    try {
      await navigator.clipboard.writeText(presentationUrl)
      notice(`Published! URL copied to clipboard: ${presentationUrl}${more}`, told ? 14000 : 5000)
    } catch {
      notice(`Published! Anyone with this link can view: ${presentationUrl}${more}`, told ? 14000 : 5000)
    }
  })

  const handleRefinementClose = async ({ addMore, addLess, customPrompt, presentationData = null, slateChanged = false }) => {
    setRefinementAnchorEl(null)
    // "make it 3D" alone changes how it is shown, not what it says: no agent is asked. Of a scene, every word was read.
    // "no music or 3D" is two switches: both at once, and no agent is asked
    if (customPrompt) {
      const both = await import('../../api/common/switched-off.mjs').then(({ switchedOff }) => switchedOff(customPrompt, talkSound?.sound), () => null)
      // (sound that is off already stays as it is set)
      const done = both && talkSound?.sound.on ? await changeSound(both.change) : {}
      if (both && !solidsHere()) { sayLift(done.words ?? 'Sound is off.', undoOf(done)); return }
      if (both) { await handleLiftAsk({ ...both.lift, typed: true, ...done }); return }
    }
    // the step on the screen: "here" and "this step" mean it
    const stepSaidOn = curPresentation.deckLook && !noStep ? Math.max(0, stepHere) : stepHere
    const { more, ...told } = (customPrompt && solidsHere() && (liftAsk(customPrompt, { presenting: true }) ?? liftUnsure(customPrompt))) || {}
    const asked = told.want ? told : null, ask = asked && placed(asked, stepSaidOn)
    if (asked && !more && (asked.left || ['scene', 'copy', 'add', 'auto', 'undo'].includes(asked.want) || (customPrompt.trim().split(/\s+/).length <= 9 && !/[.;\n]\s*\S/.test(customPrompt)))) { if (ask) await handleLiftAsk({ ...ask, typed: true, ...(asked.left && { left: asked.left }) }); else sayLift(sayWhich(asked)); return }
    // and "make the music warmer", "wooden transition sounds" change how it sounds
    if (customPrompt && talkSound && customPrompt.trim().split(/\s+/).length <= 40) {
      const { refineSound } = await import('../../api/common/slate-sound.mjs')
      const heard = refineSound(customPrompt, talkSound.sound)
      if (heard?.change) {
        const done = await changeSound(heard.change)
        sayLift(done.words, undoOf(done))
        return
      }
      if (heard) { if (heard.field) talkSound.suggest(heard.field); sayLift(heard.say); return }
    }
    // "this step" in a longer sentence is the agent's to read: after its plan another step may be on the screen
    const next = asked?.here ? null : ask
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
        // (a step put in 3D a moment ago is saved first, or the new version would not know of it)
        await edits.done()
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
            // (a talk with more or fewer steps, or of a slate that has changed, is about all of them; the version: an older one may be open)
            ...(!addMore && !addLess && !slateChanged && stepSaidOn >= 0 && currentVersion && { onStep: stepSaidOn, onVersion: currentVersion }),
            slateChanged,
            // The slate as it is drawn now: the refined plan is checked against it.
            presentationData: JSON.stringify(asPlanned(presentationData || curPresentation.presentationData)),
          }
        )
      } catch (err) {
        notice(`The presentation could not be refined: ${planFailureReason(err)}`, 7000)
      }

      // Nothing came of it: no new version, what is on the screen stays, and the page says so (server: presentationReply.mjs).
      // What of the sentence the page does itself ("all of it in 3D, but leave my words") is done all the same.
      if (result?.unchanged) {
        if (next && solidsHere()) setLiftNext(next)
        else sayAgent(result.reply)
        setCurPresentation((prev) => ({ ...prev, isAnalyzing: false }))
        return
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
        // The steps somebody put in 3D or in 2D are so in the new version too (the server's keptScenes); one that has no step
        // there any more is named. A talk whose 3D was chosen as a whole is planned anew without it, so it is asked for again,
        // around those; "make it flat" in the refine box does the opposite
        const was = solidsHere() ? curPresentation.viewpoints : [], lost = lostScenes(was, refined.viewpoints)
        // (the agent's sentence on what it changed first)
        const words = [result.reply, sayLost(lost, currentVersion)].filter(Boolean).join(' ')
        const again = next || againIn3D(was, refined.viewpoints)
        setLiftNext(solidsHere() && again ? { ...again, words } : null)
        if (words && !again) sayAgent(words)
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
        const again = curPresentation.deckLook?.stage ? asked || (liftedSteps(curPresentation.viewpoints).length && !liftedSteps(processedViewpoints).length ? { want: 'on' } : null) : null
        if (curPresentation.deckLook?.stage) setLiftNext(again && { ...again, words: result.reply })
        if (!again && result.reply) sayAgent(result.reply)
      }
      setCurPresentation((prev) => ({ ...prev, isAnalyzing: false }))
    }
  }

  useEffect(() => {
    if (!styleAnchorEl) setRoomNote(null)
    setRevertNote(styleAnchorEl && revertTakesMore(slateCopy(slate)) ? REVERT_TAKES_MORE : '')
    setStyleCanRevert(Boolean(styleAnchorEl) && hasStyleOriginal(slateCopy(slate)))
  }, [styleAnchorEl, curPresentation.slateJSON])

  // Wear a style: the slate itself takes it (its background, its notes' look, the style's title
  // cards, captions and art as real notes), as one step of this person's undo; the deck is the
  // camera over it. Present never draws a look the slate does not have. → the worn { slate, deck }.
  // keepHand: worn again where nobody chose a style, a picture changed (presentationBake.mjs wearStyle).
  // `out` (left) → the talk's steps it would leave out: where there are any it is not worn. → { leftOut }
  const wearOnSlate = async (direction, styleRef, { out = null, keepHand = false } = {}) => {
    const engine = slate?.v2 ?? slate
    const current = slateCopy(slate)
    if (!current || !engine?.ownStep) return null
    // The deck played now is kept with the slate's original the first time it wears a style.
    const look = curPresentation.deckLook
    const presentation = look ? { style: look.style ?? null, direction: look.direction ?? null, deck: look.deck ?? null } : null
    const hidden = hiddenNotes(slate)
    const made = wearStyle(current, styleRef, { direction, name: slate.options.name, presentation, hidden, keepHand })
    // each step keeps the scene it plays with here, as the server keeps the saved one's
    const worn = { ...made, ...heldDeck({ viewpoints: curPresentation.viewpoints, deck: look?.deck, direction: look?.direction }, made.deck, made.direction) }
    const lost = out?.(worn.left) ?? []
    if (lost.length) return { leftOut: lost }
    // The room and the save path take the styled slate (as an undo's replacement is sent).
    const snapshot = await replaceInOwnStep(engine, worn.slate, 'style')
    setCurPresentation((prev) => ({ ...prev, slateJSON: hidden.size ? stageCopy(slate) : snapshot, deckLook: { deck: worn.deck, direction: worn.direction, style: worn.deck.style }, viewpoints: worn.deck.steps }))
    return worn
  }
  // "Revert to original": what the styles brought is taken off the slate (kept on the slate, so it survives reloads), what
  // anyone changed since stays, as one step of this person's undo, and the deck it played before the first style (or the
  // camera over it) plays again (revertToOriginal).
  const handleStyleRevert = saves(async () => {
    const engine = slate?.v2 ?? slate
    const current = slateCopy(slate)
    if (!current || !engine?.ownStep || !hasStyleOriginal(current)) return
    try {
      await edits.done() // (a scene still on its way goes to the step it was set on)
      const own = await keepOwn()
      const { slate: back, presentation } = revertToOriginal(current)
      const snapshot = await replaceInOwnStep(engine, back, 'style-revert')
      const look = curPresentation.deckLook
      // The deck kept with the original, else the camera over the steps played before the first
      // style, then the saved row's steps, then the styled deck's (its style art is gone now).
      const row = slatePresentations.find((item) => item._id === presentationId)
      const reverted = revertedPresentation(back, originalNamed(presentation, row?.originalNames), row?.viewpoints, curPresentation.viewpoints, look?.deck?.steps)
      const { style } = reverted
      // the scenes the steps have now stay on them: no style brought any (the server keeps the saved deck's in the same way)
      const { deck, direction } = heldDeck({ viewpoints: curPresentation.viewpoints, deck: look?.deck, direction: look?.direction }, reverted.deck, reverted.direction || look?.direction || null)
      const saved = await showReverted({
        stage: hiddenNotes(slate).size ? stageCopy(slate) ?? curPresentation.slateJSON : null,
        snapshot,
        look: { deck, direction, style: style || deck.style },
        save: own.presentationId ? async () => {
          await edits.done()
          return saveChange({ presentationId: own.presentationId, marks: marked.current, revert: { ...reverted, deck, direction } })
        } : null,
        openAgain,
        show: (what) => setCurPresentation((prev) => ({ ...prev, ...what })),
      })
      if (saved?.linesMissing) notice(REVERTED_WITHOUT, 0)
      else sayKept(own)
    } catch (err) {
      if (changedMeanwhile(err)) { setMeanwhile({ at: 'page' }); return }
      notice(`The original could not be brought back: ${err?.reason || err?.message || 'try again'}`, 6000)
    }
  })
  // 3D (docs/3d.md): this step rises or settles where it is, or the whole talk does. Which steps of a talk go into 3D is chosen
  // here, with no agent (liftPlan.mjs, fetched on the first press); only the steps' lift is saved.
  const lifting = solidsHere()
  const lifts = liftState(curPresentation.viewpoints, stepHere)
  // no step is on the screen (a page none stands for, a room's join card): nothing there plays in 2D or 3D
  const noStep = Boolean(paged) && stepHere < 0
  const [liftSays, setLiftSays] = useState({ up: false, failed: false })
  const [liftNext, setLiftNext] = useState(null)
  useEffect(() => {
    if (!liftNext) return
    setLiftNext(null)
    void handleLiftAsk(liftNext)
  })
  const sayLift = (words, undo = null) => notice(words, 6000, undo)
  // (a sentence of the agent's own is there as long as it takes to read)
  const sayAgent = (words) => notice(words, Math.max(6000, words.length * 80))
  // Where this browser shows no 3D ('' where it does): whoever asks for it reads so, each time, and nothing is changed.
  const [liftDark, setLiftDark] = useState('')
  const liftAsked = useRef(false)
  // Where it could not be shown just now: { again() }, what a new press does. Said once a press, to whoever pressed.
  const [liftStuck, setLiftStuck] = useState(null)
  const liftPressed = useRef(false)
  useEffect(() => { setLiftDark(''); setLiftStuck(null); liftAsked.current = false; liftPressed.current = false }, [presentationId])
  const liftsNow = liftStuck ? { ...lifts, here: false } : lifts
  const sayFlat = (code) => {
    notice(null) // said anew, so that a screen reader reads it again
    noticeTimer.current = setTimeout(() => sayLift(flatWords(code)), 60)
  }
  // What is asked about scenes, by a press, by hand (SceneEditor.jsx) or in words, is shown at once and saved field by field
  const [barRoom, setBarRoom] = useState(null)
  // (what the editor said goes with it: it is about scenes that are not on the page any more)
  const closeScenes = () => { setScenesOpen(false); setBarRoom(null); notice(null) }
  // While Slatebox's plan waits to be used it is the kept deck, not the sequence that plays on: each change is kept there, on
  // the step that shows the same notes (otherDeck.mjs)
  const carriedBacks = useRef([])
  // A talk whose plan did not come has no saved copy: what is changed waits here (useSceneEdits.jsx) until Save makes one.
  const copyOf = useRef(null) // set with the sequence that plays; → the kept deck: { presentationId, version, plan }
  const [copyState, setCopyState] = useState('') // '' | 'busy' | 'failed'
  const copied = useRef(null)
  const saveCopy = async () => {
    if (copyState === 'busy') return false
    setCopyState('busy')
    try {
      if (!Meteor.status().connected) throw new Error('Not connected')
      const made = await copyOf.current?.()
      if (!made) throw new Error('No copy was made')
      const sent = new Promise((done) => { copied.current = done })
      if (made.plan) setReadyPlan({ presentationId: made.presentationId, version: made.version, name: made.name, viewpoints: made.plan.viewpoints, look: made.plan.look, kept: true })
      setCurrentVersion(made.version)
      setPresentationId(made.presentationId)
      return await sent
    } catch (error) {
      console.error('The presentation could not be saved:', error)
      setCopyState('failed')
      return false
    }
  }
  useEffect(() => {
    const done = copied.current
    if (!presentationId || !done) return
    copied.current = null
    void edits.again().then((all) => { setCopyState(''); done(all) })
  }, [presentationId])
  const slateNotes = () => { const json = curPresentation.slateJSON; try { return (typeof json === 'string' ? JSON.parse(json) : json)?.nodes } catch { return [] } }
  const edits = useSceneEdits({
    id: presentationId,
    row: { viewpoints: curPresentation.viewpoints, deck: curPresentation.deckLook?.deck, direction: curPresentation.deckLook?.direction },
    saved: (steps) => { const kept = slatePresentations.find((item) => item._id === presentationId); return kept && asKeptThere(kept, steps, slateNotes()) },
    // (changed on the first page of a design: its step is gone to, once the steps play in place of the pages)
    keep: (next, standsAt) => {
      const { view } = nowShowing.current
      if (standsAt && view >= 0 && standsAt(view) !== view) setLandOn(standsAt(view))
      setCurPresentation((prev) => ({ ...prev, currentView: paged && prev.currentView < 0 ? 0 : Math.min(prev.currentView, next.viewpoints.length - 1), viewpoints: next.viewpoints,
        ...(prev.deckLook && { deckLook: { ...prev.deckLook, ...(next.deck && { deck: next.deck }), ...(next.direction && { direction: next.direction }) } }) }))
    },
    land: (step) => setLandOn(step),
    send: async (change, from) => {
      if (!presentationId) throw new Error('There is no saved copy of this presentation yet')
      // (which steps there are is changed in the kept deck that plays, never in a plan that waits: askSteps)
      if (change.steps) {
        try {
          const saved = await saveChange({ presentationId, steps: change.steps })
          if (!saved) throw new Error('Signed out')
          return saved
        } catch (error) {
          if (error?.error === 'presentation_changed') setMeanwhile({ at: 'page' })
          throw error
        }
      }
      const plan = planWaits && { viewpoints: readyPlan.viewpoints, deck: readyPlan.look?.deck, direction: readyPlan.look?.direction }
      try {
        return await saveCarried({
          change, from, plan, backs: carriedBacks.current, say: sayLift,
          kept: slatePresentations.find((item) => item._id === presentationId),
          save: async (what, id = presentationId) => {
            const saved = await saveChange({ presentationId: id, ...what })
            // null: nobody is signed in any more, and nothing was written
            if (!saved) throw new Error('Signed out')
            return saved
          },
          read: async () => { const fresh = await readDeck(); return fresh && { ...fresh, steps: styledDeck(fresh, curPresentation.presentationData)?.viewpoints } },
          // (the plan has it too when it is used, now or the next time)
          onPlan: ({ viewpoints, deck, direction }) => setReadyPlan((now) => now && { ...now, viewpoints, ...(now.look && { look: { ...now.look, ...(deck && { deck }), ...(direction && { direction }) } }) }),
        })
      } catch (error) {
        if (error?.error === 'presentation_changed') setMeanwhile({ at: 'page' })
        throw error
      }
    },
  })
  /** The deck as it plays, each step with its lift; what the stage draws; and where boards lie. Null before there is a deck. */
  const liftWorld = () => {
    const look = curPresentation.deckLook
    const saved = stageJSON
    if (!look || !saved) return null
    const { viewpoints } = curPresentation
    const deck = playableDeck({ deck: look.deck, viewpoints, slateJSON: saved })
    const steps = deck.steps.map((step, k) => ({ ...step, narrative: step.narrative || viewpoints[k]?.narrative, lift: viewpoints[k]?.lift }))
    // a board's lanes stay flat, and so does a step that shows them
    const lanes = new Set(workshopScenes(workshop).flatMap((scene) => scene.nodeIds.map(String)))
    const boards = deck.steps.filter((step) => step.box && [step.nodeIds ?? []].flat().some((id) => lanes.has(String(id)))).map((step) => step.box)
    return { deck: { ...deck, steps }, slate: typeof saved === 'string' ? JSON.parse(saved) : saved, boards }
  }
  useEffect(() => { if (scenesOpen) setShowViewpointBorders(false) }, [scenesOpen])
  const editing = useMemo(() => (scenesOpen && lifting && authoring ? liftWorld() : null), [scenesOpen, lifting, authoring, curPresentation.viewpoints, curPresentation.deckLook, stageJSON, workshop])
  /** The lift Slatebox would give a flat step, for a hand that tilts it. */
  const plannedLift = async (step) => {
    const { applyLift } = await import('./presentations/liftApply.mjs')
    const done = applyLift({ ask: { want: 'on', step }, ...liftWorld() })
    if (done.refused) sayLift(done.say)
    return done.lifts.find((one) => one.step === step)?.lift ?? null
  }
  // The first step of a talk put in 3D leaves the others alone: over the switch stands the offer to choose them too, until the next step.
  const [offered, setOffered] = useState(null)
  const offering = offered !== null && offered === lifts.step && lifts.here && !scenesOpen && !curPresentation.isPlaying
  useEffect(() => { if (offered !== null && offered !== lifts.step) setOffered(null) }, [offered, lifts.step])
  // whether there are others to choose, asked only where it can be read
  const [more3D, setMore3D] = useState(false)
  const asksMore = lifting && authoring && Boolean(curPresentation.deckLook) && (offering || scenesOpen || Boolean(moreAnchorEl))
  useEffect(() => {
    const world = asksMore ? editing ?? liftWorld() : null
    if (!world) { setMore3D(false); return undefined }
    let on = true
    import('./presentations/liftApply.mjs').then(({ othersFor3D }) => { if (on) setMore3D(othersFor3D(world).length > 0) }).catch(() => {})
    return () => { on = false }
  }, [asksMore, editing, curPresentation.viewpoints])
  // the steps that show a board, which stay in 2D
  const boarded = useMemo(() => {
    if (!lifting || !authoring || !workshopScenes(workshop).length) return boardSteps([], [])
    const world = liftWorld()
    return world ? boardSteps(world.deck.steps, world.boards) : boardSteps([], [])
  }, [lifting, authoring, curPresentation.viewpoints, curPresentation.deckLook, stageJSON, workshop])
  // a talk that does not play on the live canvas has no step in 3D: one sentence says why, wherever 3D is asked for
  const plainWhy = () => simple2D(workshopScenes(workshop).length > 0, !layoutNotes(curPresentation.presentationData).size)
  /** ask: liftApply.mjs applyLift. quiet: nothing is said of what can be seen; what cannot be done always is. words: said before the answer. */
  const soundNow = useRef(null)
  soundNow.current = talkSound?.sound ?? null
  /**
   * The Undo of what was just done: steps, whether the presentation's steps were changed; sound: { back: what sets it as it was, is: how it is now }.
   * It stands while neither was changed since, and takes back nothing else.
   */
  const undoOf = ({ steps = false, sound = null }) => {
    const at = edits.at(), own = steps && at > 0
    if (!own && !sound) return null
    return {
      sound: Boolean(sound),
      stands: () => edits.at() === at && (!sound || soundNow.current === sound.is),
      take: async () => {
        const stays = own && edits.at() === at ? edits.undo() : '', heard = !sound || await talkSound.change(sound.back)
        return [stays, !heard && SOUND_STAYS].filter(Boolean).join(' ') || 'It is taken back.'
      },
    }
  }
  /** A change of the sound that was asked for in words → { words: what is said, sound: for undoOf }. */
  const changeSound = async (change) => {
    // (without what can put it back it is changed all the same, with no Undo)
    const takesBack = await import('../../api/common/switched-off.mjs').then((all) => all.takesBack, () => () => null)
    const back = takesBack(talkSound.sound, change), got = await talkSound.change(change)
    return got ? { words: [got.say, got.words].filter(Boolean).join(' '), sound: back && { back, is: got } } : { words: SOUND_STAYS, sound: null }
  }
  // sound: what `words` tell was done to the sound in the same sentence, for one Undo of both (undoOf)
  const handleLiftAsk = async ({ quiet = false, typed = false, words = '', sound = null, ...ask }) => {
    if (!curPresentation.deckLook && stageJSON) { sayLift([words, plainWhy()].filter(Boolean).join(' '), undoOf({ sound })); return false }
    const sayDone = (more, steps = false) => sayLift([words, more].filter(Boolean).join(' '), undoOf({ steps, sound }))
    if (ask.want === 'on') {
      const dark = liftDark || (drawsSolids() ? '' : 'no_webgl')
      if (dark) { setLiftDark(dark); sayFlat(dark); return false }
      liftAsked.current = true
      if (liftStuck) { setLiftStuck(null); setLiftSays({ up: false, failed: false }); liftStuck.again() }
    }
    // (said right after the sound was changed, it is about the sound)
    if (ask.want === 'undo' && undoSaid?.sound && undoSaid.stands()) { sayLift(await undoSaid.take()); return true }
    if (ask.want === 'undo') { if (!edits.canUndo) { sayLift('There is nothing to take back.'); return false } const stays = edits.undo(); sayLift(stays || 'The last change is taken back.'); return !stays }
    liftPressed.current = ask.want === 'on'
    const world = liftWorld()
    if (!world) { sayDone(curPresentation.deckLook ? 'The presentation is still being made ready. Try again in a moment.' : plainWhy()); return false }
    // (3D is seen on the stage: a presentation whose boundaries were shown goes back to it)
    if (ask.want !== 'off') setShowViewpointBorders(false)
    try {
      const { applyLiftHere } = await import('./presentations/liftApply.mjs')
      const done = applyLiftHere({ ask, here: ask.want !== 'on' && ask.want !== 'off' && ask.step === undefined ? lifts.step : null, ...world })
      const tell = done.refused || typed || !quiet // (nothing to change: the sentence says how it plays already)
      if (!done.scenes.length && !done.add) { if (tell || words) sayDone(tell && done.say); return false }
      const changed = edits.change(done.add ? { addScene: done.add } : { scenes: done.scenes })
      if (changed) setOffered(ask.want === 'on' && Number.isInteger(ask.step) && !lifts.on ? ask.step : null)
      if (!changed) sayLift('Nothing was changed. Open the presentation again and try once more.')
      // (3D turned off in words is a switch: its Undo stands beside the answer)
      else if (!quiet) sayDone(done.say, typed && ask.want === 'off')
      return changed
    } catch (err) {
      console.error('3D could not be set:', err)
      sayLift(`3D could not be set: ${planFailureReason(err)}`)
      return false
    }
  }
  // Steps taken off, one more, or other notes on one (step-changes.mjs). While Slatebox's plan waits, what plays is a version of its own first.
  const [stepsAsked, setStepsAsked] = useState(null) // { change, words }
  // Once anything else was changed or taken back, words with an Undo are over: it would take back something else.
  const noticed = undoSaid && !undoSaid.stands() ? null : publishMessage
  const askSteps = async (change, words) => {
    if (planWaits) {
      try { sayKept(await keepOwn()) } catch (error) { sayLift(error?.reason || 'The presentation could not be changed.'); return false }
    }
    setStepsAsked({ change, words })
    return true
  }
  useEffect(() => {
    if (!stepsAsked || planWaits) return
    setStepsAsked(null)
    const why = edits.steps(stepsAsked.change)
    sayLift(why || stepsAsked.words, why ? null : undoOf({ steps: true }))
  }, [stepsAsked, planWaits])
  const takeSteps = (list) => askSteps({ take: { steps: list.map((step) => ({ step })) } }, list.length === 1 ? 'The step is deleted. Its notes stay on the slate.' : `${list.length} steps are deleted. Their notes stay on the slate.`)
  /** One step after another on these notes, or (`show`) that step on them: framed as the slate stands now, in 3D where the step it is about is. */
  const putNotes = async (kind, step, nodeIds) => {
    const [look] = stageJSON ? cameraDeck(stageJSON, [{ nodeIds }]).steps : [], world = kind === 'make' && liftedStep(curPresentation.viewpoints[step]) ? liftWorld() : null
    let lift = null
    if (world && look) {
      const steps = [...world.deck.steps.slice(0, step + 1), look, ...world.deck.steps.slice(step + 1)]
      try { const { applyLift } = await import('./presentations/liftApply.mjs'); lift = applyLift({ ask: { want: 'on', step: step + 1 }, ...world, deck: { ...world.deck, steps } }).lifts.find((one) => one.step === step + 1)?.lift ?? null } catch (error) { console.error('The new step stays in 2D:', error) }
    }
    return askSteps({ [kind]: { step, nodeIds, look, ...(lift && { lift }) } }, kind === 'make' ? 'The step is added.' : 'The step shows these notes now.')
  }
  // "Save as video (MP4)", for whoever may export the slate: the presentation stops and is quiet while the dialog is open, no key
  // reaches it, and it stands where it was when the dialog has gone. What is filmed is the version on screen, as Publish takes it.
  const filmed = authoring && !Meteor.user()?.isAnonymous
  const [filming, setFilming] = useState(false)
  const talkNow = useRef(null)
  talkNow.current = talkSound
  const saveVideo = async () => {
    const heard = talkSound?.heard
    setMoreAnchorEl(null)
    handleSettingsClose()
    setFilming(true)
    setCurPresentation((prev) => ({ ...prev, isPlaying: false }))
    if (heard) talkSound.hush({ remember: false })
    const over = () => {
      setFilming(false)
      if (heard && talkNow.current?.sound.on) void talkNow.current.play(talkNow.current.sound, { quiet: true })
    }
    let why = ''
    try {
      // (a talk whose plan did not come has no saved copy yet: it is made first)
      if (presentationId ? edits.failed && !await edits.again() : copyOf.current && !await saveCopy()) why = NOT_SAVED
      else {
        await edits.done()
        const own = await keepOwn()
        sayKept(own)
        why = await saveAsVideo({ engine: slate?.v2 ?? slate, shareId: slate?.shareId, title: slate?.options?.name, presentationId: own.presentationId, onClose: over })
      }
    } catch (error) { why = error?.reason || NOT_SAVED }
    if (why) over()
    if (why && why !== ONE_IS_MADE) sayLift(why) // (that one the video's own card says, which would lie over this notice)
  }
  useEffect(() => {
    if (!filming) return undefined
    const key = (event) => {
      event.stopPropagation() // (the presenter listens on the window: presentations/BasePresent.jsx, useTalkSound)
      // the line that was pressed in the settings went with them: until the dialog takes the focus it is on nothing, and the dialog hears no key
      if (event.key === 'Escape' && event.target === document.body) void closeVideoDialog()
    }
    const leaves = (event) => { event.preventDefault(); void closeVideoDialog() }
    document.addEventListener('keydown', key)
    document.addEventListener(PRESENTER_ESCAPE, leaves)
    return () => { document.removeEventListener('keydown', key); document.removeEventListener(PRESENTER_ESCAPE, leaves) }
  }, [filming])
  /** The quiet line to it: in the sheet behind More, and in the settings under what they say of publishing. */
  const videoLine = (where) => filmed && (
    <Button color="inherit" size="small" data-present-video={where} disabled={planning} onClick={() => void saveVideo()}
      startIcon={<MovieOutlined />} sx={{ mt: 1, minHeight: 44, justifyContent: 'flex-start', fontWeight: 600 }}>{SAVE_VIDEO}</Button>
  )
  // Shift+2 and Shift+3, as on the canvas
  const pressSide = useRef(null)
  pressSide.current = lifting && authoring && !planning && !meanwhile && !filming ? (to) => {
    if (noStep) { sayLift(`${NO_STEP}.`); return }
    if ((to === '3d') !== (liftsNow.here && !liftDark && Boolean(curPresentation.deckLook))) void handleLiftAsk({ want: to === '3d' ? 'on' : 'off', step: lifts.step, quiet: true })
  } : null
  useEffect(() => {
    const key = (event) => {
      const to = pressSide.current && !event.defaultPrevented && viewKey(event)
      if (!to || event.target.closest?.('input, textarea, select, [contenteditable=""], [contenteditable="true"], .MuiPopover-root')) return
      event.preventDefault()
      pressSide.current(to)
    }
    document.addEventListener('keydown', key)
    return () => document.removeEventListener('keydown', key)
  }, [])
  // without the editor, which says it itself, a change that was not saved is said here
  useEffect(() => { if (edits.words && !scenesOpen && !meanwhile) sayLift(presentationId ? edits.words : `${NOT_SAVED_YET} Press ${ANGLE_AND_LIGHT}, then Save.`) }, [edits.words])
  // Closing with changes that are not saved asks first (PresentSlateDialogue.jsx), and so does leaving the page.
  const unsaved = authoring && edits.failed > 0
  if (leaving) leaving.current = unsaved
  useEffect(() => {
    if (!unsaved) return undefined
    const stay = (event) => { event.preventDefault() }
    window.addEventListener('beforeunload', stay)
    return () => window.removeEventListener('beforeunload', stay)
  }, [unsaved])
  // One click: the slate wears the style ("Wear this style"), the same steps remixed for it, and
  // the deck is saved without the AI. Nothing on the slate is lost, and Revert to original undoes it.
  const handleStylePick = saves(async (id) => {
    const look = curPresentation.deckLook
    const current = slateCopy(slate)
    if (!look?.direction || !current) return
    // The same steps in the new style's beats, read from the slate's own notes (not a worn style's art).
    const layout = layoutToWear(current, hiddenNotes(slate))
    const { direction: whole, cut } = directionToWear(look.direction, layout)
    const direction = remixDirection(whole, layout, { id }, { name: slate.options.name })
    // A style that has no room for all of this person's steps says so first, and is worn when it is chosen again.
    const out = solidsHere() && roomNote?.id !== id ? (left) => leftOut({ viewpoints: curPresentation.viewpoints, deck: look.deck, direction: look.direction }, cut, left) : null
    let worn = null
    try {
      worn = await wearOnSlate(direction, { id }, { out })
      if (worn?.leftOut) { setRoomNote({ id, text: `${sayLeftOut(worn.leftOut)} Choose the style again to wear it anyway.` }); return }
      setRoomNote(null)
    } catch (err) {
      notice(`The style could not be worn: ${err?.message || 'try again'}`, 6000)
      return
    }
    try {
      await edits.done()
      const own = await keepOwn()
      if (!own.presentationId || !worn) return
      await saveChange({ presentationId: own.presentationId, marks: marked.current, style: { id }, deck: worn.deck, direction: worn.direction, original: worn.original })
      sayKept(own)
    } catch (err) {
      if (changedMeanwhile(err)) { setMeanwhile({ at: 'page' }); return }
      notice(`The style could not be saved: ${planFailureReason(err)}`, 6000)
    }
  })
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
  const handlePicture = saves(async (slot, action) => {
    if (!presentationId || pictureBusy) return
    setPictureBusy(true)
    try {
      await edits.done()
      const own = await keepOwn()
      const result = await saveChange({ presentationId: own.presentationId, marks: marked.current, picture: { slot, action } })
      const look = curPresentation.deckLook
      // Only a style the slate wears takes the picture onto the slate (one undo step), and in the deck's own style: never
      // one the presentation only names (Slatebox's suggestion). Else the picture changes the presentation alone.
      // (only its id: the palette and background it wears now are the slate's own, set by hand perhaps, never the deck's older ones)
      const dressed = playsWornStyle({ deck: look?.deck }, slateCopy(slate)) ? { id: look.deck.style.id } : null
      if (result?.direction && dressed) result.direction = directionToWear(result.direction, layoutToWear(slateCopy(slate), hiddenNotes(slate))).direction
      if (result?.direction && dressed) {
        const worn = await wearOnSlate(result.direction, dressed, { keepHand: true })
        if (worn) await saveChange({ presentationId: own.presentationId, marks: marked.current, style: worn.deck.style, deck: worn.deck, direction: worn.direction, original: worn.original })
      } else if (result?.direction && look) {
        const deck = composeDeck(curPresentation.presentationData, result.direction, { style: look.style })
        setCurPresentation((prev) => ({ ...prev, deckLook: { direction: result.direction, style: deck.style }, viewpoints: asKept(prev.viewpoints, deck.steps, layoutIds(prev.presentationData), manualViewpointChanges) }))
      }
      sayKept(own)
    } catch (err) {
      if (changedMeanwhile(err)) { setMeanwhile({ at: 'page' }); return }
      notice(err?.reason || 'The picture could not be changed.', 6000)
    } finally {
      setPictureBusy(false)
    }
  })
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
      notice(`You need to provide instructions!`, 5000)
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
        const { steps, look } = playedAs(result)
        setCurrentVersion(version)
        setPresentationId(result.presentationId)
        setCurPresentation((prev) => { const deckLook = look(prev.deckLook); return { ...prev, viewpoints: steps, deckLook, ...(deckLook && { slateJSON: prev.slateJSON ?? stageCopy(slate) }) } })
      }
    } catch (err) {
      console.error('Failed to load version:', err)
    } finally {
      setCurPresentation((prev) => ({ ...prev, isAnalyzing: false }))
      setDrawerOpen(false)
      refMethods.current?.handleRestart()
    }
  }

  // A kept deck as this page plays it: its steps, and what the stage draws, which goes with them. Steps kept without a look have
  // the stage's own, made from them; never the one of the steps that stood here before, for a change would go to a step of those.
  const playedAs = (result, { original = false } = {}) => {
    const scenes = workshopScenes(workshop), layout = curPresentation.presentationData
    const styled = original || playsLook(result, { boards: scenes.length > 0, trivial: isTrivialLayout(layout) }) ? styledDeck(result, layout) : null
    const steps = styled?.viewpoints ?? processViewpoints(playDeck(result.viewpoints, layout, scenes), layout)
    return { steps, look: (was) => styled?.look ?? (was?.direction ? stageLook(slate, steps)?.look ?? null : lookOn(slate, was, steps)) }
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
      // (back at its original, the stage plays that one's deck, also on a slate of a note or two)
      const { steps, look } = playedAs(result, { original: Boolean(slateJSON) && isBakedDeck(result.deck) })
      marked.current = true
      setPresentationId(result.presentationId)
      setCurPresentation((prev) => ({ ...prev, viewpoints: steps, deckLook: look(prev.deckLook), ...(slateJSON && { slateJSON }) }))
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

  const handlePresentationUpdate = saves(async (updateData) => {
    // (what was changed about a step just now is there first: a step added a moment ago is one the server knows)
    if (updateData.viewpoints) await edits.done()
    // (a setting is the plan's too, as it is what is copied)
    const own = updateData.viewpoints ? await keepOwn() : { presentationId }
    const { sceneStays, ...viewpointsManuallyChanged } = await saveChange({
      presentationId: own.presentationId,
      // (a line that is hidden says so, and only one that is not marked was emptied: api/common/hidden-lines.mjs)
      marks: marked.current,
      ...updateData,
    }) ?? {}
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
        // a style's deck, and what the next style is made from, say the same (the server keeps the saved ones so)
        ...(prev.deckLook && { deckLook: { ...prev.deckLook, ...heldLook({ viewpoints: prev.deckLook.deck?.steps ?? prev.viewpoints, deck: prev.deckLook.deck, direction: prev.deckLook.direction }, updateData.viewpoints, updateData.deletedViewpoint, updateData.updatedViewpoint) } }),
      }))
      setManualViewpointChanges(viewpointsManuallyChanged)
      // somebody made another scene of the step taken off, and worked on it: it is here again, with a word
      if (sceneStays && await openAgain()) sayLift(SCENE_STAYS)
      else sayKept(own)
    }
    if (curPresentation.currentView >= 0) {
      refMethods.current?.handleNavigate(null)
    }
  })

  // each step has the number the presenter's bar gives it
  const placeOf = (index) => stepOf(index, curPresentation.viewpoints, { live: Boolean(curPresentation.deckLook) }).step
  // The boundaries and their numbers lie on the slate's drawing, which has its own corner at the slate's first note; the live
  // stage's canvas begins at 0, 0 (BasePresent.jsx onDrawing puts the drawing in its place).
  const drawnSlate = () => containerRef.current?.querySelector('.sb-presentation-camera svg')
  function highlightViewpoint(index, viewpoint) {
    const svgContainer = drawnSlate()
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
    const svgElement = drawnSlate()
    if (!svgElement) return

    const existingBorders = svgElement.querySelectorAll('.viewpoint-overlay')
    existingBorders.forEach((border) => border.remove())

    // If not showing borders, just return after cleanup
    if (!showViewpointBorders) return

    // Set overflow visible on SVG
    svgElement.style.overflow = 'visible'

    // Presentation geometry is relative to the cropped artwork; SVG children use world coordinates.
    const { x: originX, y: originY } = svgElement.viewBox.baseVal

    // (a step of an automatic presentation has no place of its own yet; one whose notes are gone has none at all)
    const lying = curPresentation.viewpoints.map((viewpoint) => (viewpoint.width > 0 ? viewpoint : processViewpoints([viewpoint], curPresentation.presentationData)[0]))
    // (steps on the same notes, or on notes close together: no number lies on another)
    const numbers = numberPlaces(lying.map(({ x, y, width, height }) => (width > 0 ? { x: originX + x - width / 2 - 12, y: originY + y - height / 2 - 12 } : null)))
    // first lay in the borders so they are underneath the buttons
    lying
      .slice()
      .reverse()
      .forEach((viewpoint, reversedIndex) => {
        const index = lying.length - 1 - reversedIndex
        if (!(viewpoint.width > 0)) return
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
    lying
      .slice()
      .reverse()
      .forEach((viewpoint, reversedIndex) => {
        const index = lying.length - 1 - reversedIndex
        if (!(viewpoint.width > 0)) return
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

        const { x: circleX, y: circleY } = numbers[index]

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
        button.textContent = String(placeOf(index))
        button.setAttribute('aria-label', 'Edit viewpoint ' + placeOf(index))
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
            const svgContainer = drawnSlate()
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
    showViewpointBorders,
    curPresentation.viewpoints,
    curPresentation.transform,
  ])

  // A step taken out or moved: the talk stays on the step it shows, wherever that is now, or on the one in its place.
  const [landOn, setLandOn] = useState(null)
  useEffect(() => {
    if (landOn === null) return
    setLandOn(null)
    refMethods.current?.goTo?.(landOn)
  }, [landOn])
  // (asked when the server has answered: the step it shows then, in the list the person has been turning since)
  const stayOn = (steps, edited = null, viewpoints = curPresentation.viewpoints) => {
    const currentView = nowShowing.current.view
    // (from the pages of a design its step is gone to by itself)
    if (currentView < 0 || nowShowing.current.paged) return
    const at = steps.indexOf(edited && currentView === editingViewpointIndex ? edited : viewpoints[currentView])
    const next = at < 0 ? Math.min(currentView, steps.length - 1) : at
    if (next !== currentView || at < 0) setLandOn(next)
  }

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
          // (moved: behind which step, by its name, for another window may have moved others)
          updatedViewpoint: { ...edited, at: scenePosition, ...(scenePosition !== editingViewpointIndex && { after: stepId(updatedViewpoints[scenePosition - 1]) || null }) },
          // (as this page had it: a line is emptied only by somebody who saw its words)
          before,
        })
        setMeanwhile(null)
        stayOn(updatedViewpoints, edited)
      } catch (error) {
        if (changedMeanwhile(error)) { setMeanwhile({ at: 'step' }); return }
        notice(error.reason || 'The viewpoint could not be saved.', 0)
        return
      }
    }
    setActiveViewpointSettings(null)
  }

  const [takingOut, setTakingOut] = useState(false)
  const [fromBar, setFromBar] = useState(false)
  const stepTitle = placeOf(activeViewpointSettings?.index) ? `Step ${placeOf(activeViewpointSettings?.index)} settings` : 'Opening settings'
  // A worn style wrote its words on the slate, as notes: what is typed here shows once it is worn again, where the style writes a line at this step at all. Said before anybody types.
  const wordsElsewhere = useMemo(() => {
    const look = activeViewpointSettings ? curPresentation.deckLook : null
    if (!look) return undefined
    const deck = isBakedDeck(look.deck) ? look.deck : playableDeck({ viewpoints: curPresentation.viewpoints, slateJSON: stageJSON })
    if (!saysItself(deck)) return undefined
    return deck.infographic ? 'An infographic shows its own words. These are what a screen reader says at this step.' : 'The style wrote this step\u2019s words on the slate, as notes you can edit there. Yours stand in their place when you choose the style again, under Wear a style, at the steps where it has room for words.'
  }, [activeViewpointSettings, curPresentation.deckLook, curPresentation.viewpoints, stageJSON])
  // Publish: this version is published; or another one is (offered: publish this version in its place); or none yet.
  const offer = publishOffer(slatePresentations, currentVersion, { isPublic: curPresentation.isPublic })
  const currentPublished = offer.published
  const viewpointSettingsPopover = (
    <Popover
      open={Boolean(activeViewpointSettings)}
      // (the buttons are drawn anew with the steps)
      anchorEl={() => (viewpointSettingsAnchorEl?.isConnected ? viewpointSettingsAnchorEl : (fromBar ? document.querySelector('[data-step-edit]') : null) ?? containerRef.current?.querySelector(`button[aria-label="Edit viewpoint ${placeOf(editingViewpointIndex ?? 0)}"]`) ?? containerRef.current)}
      onClose={() => { setActiveViewpointSettings(null); setMeanwhile(null) }}
      // (from the bar, which is at the foot of the screen, they open upwards)
      anchorOrigin={{ vertical: fromBar ? 'top' : 'bottom', horizontal: fromBar ? 'center' : 'left' }}
      transformOrigin={{ vertical: fromBar ? 'bottom' : 'top', horizontal: fromBar ? 'center' : 'left' }}
      slotProps={{ paper: { role: 'dialog', 'aria-label': stepTitle, 'data-step-settings': '' } }}
    >
      {/* the keys that turn the pages of a talk are this form's while it is open */}
      <Box sx={{ p: 2, width: 300 }} onKeyDown={(event) => { if (['ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', ' '].includes(event.key)) event.stopPropagation() }}>
        <Typography variant="h6" sx={{ mb: 1 }}>
          {stepTitle}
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
            helperText={isHiddenLine(activeViewpointSettings?.viewpoint, 'narrative') && !localNarrative ? 'Hidden, not empty: it gives an answer a board still hides. It comes back once the board is answered.' : wordsElsewhere}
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
            <MenuItem key={index} value={index}>{placeOf(index) || 'The opening'}</MenuItem>)}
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
        {currentPublished && !takingOut && <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }} data-step-waits="">Visitors see your changes when you publish them.</Typography>}
        {takingOut ? (
        <Box role="alertdialog" aria-label="Delete this step?" data-step-delete="" sx={{ display: 'grid', gap: 1 }}>
          <Typography variant="body2">Delete this step? Its notes stay on the slate.</Typography>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', gap: 1 }}>
          <Button autoFocus size="small" color="inherit" onClick={() => setTakingOut(false)}>Keep it</Button>
          <Button
            onClick={() => {
              // (off the list at once, and back with one press: useSceneEdits.jsx)
              void takeSteps([editingViewpointIndex])
              setActiveViewpointSettings(null)
            }}
            color="error"
            size="small"
            variant="contained"
          >
            Delete step
          </Button>
          </Box>
        </Box>
        ) : (
        <Box sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
          <Button color="error" size="small" variant="contained" disabled={curPresentation.viewpoints.length < 2} onClick={() => setTakingOut(true)}>Delete</Button>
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
        )}
      </Box>
    </Popover>
  )

  // (told while it can still be pressed: the bar with Publish in it is open, and this version is not up yet or is offered again)
  const photosSaid = moreAnchorEl && mayPublish && presentationId && (!currentPublished || offer.again) ? photosNotShown(slate, curPresentation.deckLook?.direction) : ''
  // The public link exists once any version is published (the viewer shows the published one).
  const shareUrl = presentationShareUrl(slatePresentations, { baseUrl, slateShareId: slate?.shareId })
  const shareLinks = presentationShareLinks(shareUrl, slate?.options?.name)
  const handleCopyShareLink = async () => {
    if (!shareUrl) return
    try {
      await navigator.clipboard.writeText(shareUrl)
      notice(`Link copied to clipboard: ${shareUrl}`, 5000)
    } catch {
      notice(`Could not copy automatically. Anyone with this link can view: ${shareUrl}`, 5000)
    }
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
        <FormControlLabel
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
        />
        {wordsSwitch && <FormControlLabel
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
      {/* The library: anyone can open a copy of this presentation as soon as it is published. */}
      {authoring && mayPublish && (
        <Box data-testid="present-library" sx={{ mt: 2, pt: 2, borderTop: 1, borderColor: 'divider', display: 'grid', gap: 1 }}>
          <Typography variant="subtitle2">Library</Typography>
          <Typography variant="body2" color="text.secondary">
            Publish this presentation as it is now. It is public at once, for anyone to copy and make their own.
          </Typography>
          <PublishStatus kind="presentation" shareId={slate?.shareId} guest={Boolean(Meteor.user()?.isAnonymous)}
            name={slate?.options?.name} description={slate?.options?.description}
            disabled={!presentationId || planning} disabledReason={!presentationId ? 'Make the presentation first.' : ''} />
        </Box>
      )}
      {videoLine('settings')}
    </Box>
  )

  const handleViewpointSettingsClick = (viewpoint, index, event, { bar = false } = {}) => {
    setTakingOut(false)
    setFromBar(bar)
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
  // (scenes that are not saved yet are saved first, or the new plan would not know of them)
  const askAgain = async () => { if (!edits.failed || (presentationId ? await edits.again() : await saveCopy())) setPlanAgain((n) => n + 1); else sayLift(NOT_SAVED) }
  const planRetry = (
    <Button size="small" variant="text" className="sb-presentation-plan-retry" onClick={() => void askAgain()}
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
          {planBeside ? (
            <>
              <Typography variant="caption" sx={{ whiteSpace: 'nowrap' }}>{`Slatebox's plan is version ${readyPlan.version}`}</Typography>
              <Button size="small" variant="outlined" color="inherit" disabled={saving > 0} sx={{ minWidth: 0, py: 0, lineHeight: 1.6 }}
                onClick={(event) => {
                  event.currentTarget.parentElement?.closest('[tabindex="-1"]')?.focus()
                  void usePlan()
                }}>
                Use it
              </Button>
            </>
          ) : (
            <>
              <Typography variant="caption" sx={{ whiteSpace: 'nowrap' }}>Slatebox's plan is ready</Typography>
              <Button size="small" variant="outlined" color="inherit" disabled={saving > 0} sx={{ minWidth: 0, py: 0, lineHeight: 1.6 }}
                onClick={(event) => {
                  // The button goes once used: the presenter keeps the keyboard (Escape, the arrows).
                  event.currentTarget.parentElement?.closest('[tabindex="-1"]')?.focus()
                  applyDeck(readyPlan)
                }}>
                Use it
              </Button>
            </>
          )}
        </Box>
      )}
      {planNotice && !planning && curPresentation.deckLook && (
        // A styled deck is already Slatebox's own direction: the reason the AI did not plan it is
        // a chip (its words in the tooltip and in the More sheet), not a warning across the bar.
        <Tooltip title={planNotice} describeChild>
          <Chip size="small" label="Directed by Slatebox" className="sb-presentation-plan-chip"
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
          {planRefusal && <>{' '}<PayNotice plain refusal={planRefusal} from="plan" retry={() => void askAgain()} /></>}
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
  // (on a phone the bar has the room of six fingers: there a style is chosen behind More, where the live talk has it)
  const styleButton = (
    <>
            {curPresentation.deckLook?.direction && (
              <Tooltip title="Wear a style" disableTouchListener disableFocusListener>
                <Box component="span" sx={liveDeck ? { [PHONE_BAR]: { display: 'none' } } : null}>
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
                </Box>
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
  // The step on the screen, by hand: in one place with how it plays. (On the live canvas -1 is the opening too.)
  const stepOnScreen = liveDeck && !paged ? Math.max(0, stepHere) : stepHere
  const stepEditButton = (tight = false) => (
    <StepEditButton place={curPresentation.viewpoints?.[stepOnScreen] ? placeOf(stepOnScreen) : null} open={fromBar && Boolean(activeViewpointSettings)} tight={tight} disabled={planning || !presentationId}
      onOpen={(target) => {
        // (a talk that plays on would leave the step while its words are written)
        if (curPresentation.isPlaying) setCurPresentation((prev) => ({ ...prev, isPlaying: false }))
        handleViewpointSettingsClick(curPresentation.viewpoints[stepOnScreen], stepOnScreen, { target }, { bar: true })
      }} />
  )
  // One control for the step on the screen: its words, 2D or 3D, and in 3D its angle and light. (A row of its own on a phone.)
  // (an empty slate has nothing to show in either)
  const liftButton = lifting && curPresentation.presentationData?.nodes?.length > 0 && (
    <Box data-present-3d sx={{ position: 'relative', display: 'flex', justifyContent: 'center', flexShrink: 0, [PHONE_BAR]: { position: 'static', order: 99, flexBasis: '100%', pt: '4px', pb: '2px' } }}>
      <Box role="group" aria-label="This step" data-present-step sx={ONE_STEP}>
        {stepEditButton(Boolean(editing && barRoom?.bar))}
        <StepSwitch none={noStep} state={liftDark || !liveDeck ? { ...lifts, here: false } : liftsNow} busy={liveDeck && lifts.here && !liftDark && !liftStuck && !liftSays.up && !liftSays.failed} why={liveDeck ? (boarded.has(lifts.step) ? BOARD_2D : '') : plainWhy()} disabled={planning} onAsk={handleLiftAsk} />
        {liveDeck && !liftDark && (lifts.on || scenesOpen) && <AngleButton open={Boolean(scenesOpen)} tight={Boolean(editing && barRoom?.bar)} onToggle={() => (scenesOpen ? closeScenes() : setScenesOpen(true))} />}
      </Box>
      {offering && more3D && !liftDark && <WholeTalkOffer onTake={() => handleLiftAsk({ want: 'on', whole: true })} onClose={() => setOffered(null)} />}
    </Box>
  )
  // the slate's sound: for people who may edit, Music & sounds beside it; for everybody else only the speaker, where the slate has sound
  // (its name stands there where the tools of the step leave room for it)
  const soundButton = talkSound && <SoundButton talk={talkSound} color={curPresentation?.presentationControlsColorKey || 'common.white'} wide={lifting ? 'xl' : liveDeck ? 'md' : 'lg'} full={Boolean(lifting)} />
  const publishButton = (sheet = false) => mayPublish && (
            <Tooltip
              title={offer.tooltip}
            >
              <Box component="span" sx={sheet ? { gridColumn: { xs: '1 / -1', sm: 'auto' } } : undefined}>
                {!sheet && ' '}
                {/* Wrapper needed for disabled Tooltip. (No aria-label: it is called what it says, in every state) */}
                <Button
                  aria-description={`Anyone with the presentation link or an embed can view this version after publication.${photosSaid && ` ${photosSaid}`}`}
                  data-present-publish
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
            </Tooltip>
  )
  // Publish stands on the bar of a presentation that plays its drawing wherever there is room for it; the rest beside it, or behind More.
  // In More (sheet) they stand in rows of one even grid; in a bar they follow each other.
  const deckTools = ({ publish = true, sheet = false } = {}) => (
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
            <Tooltip title="View previous versions" describeChild>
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

              {publish && publishButton(sheet)}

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
      {noticed && (
        <Box
          role="status"
          sx={{
            position: 'absolute',
            top: '70px',
            left: '50%',
            transform: 'translateX(-50%)',
            width: 'max-content',
            maxWidth: 'calc(100% - 32px)',
            boxSizing: 'border-box',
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
          <Typography variant="body2">{noticed}</Typography>
          {undoSaid && <Button size="small" color="inherit" data-steps-undo="" sx={{ flexShrink: 0, fontWeight: 700 }} onClick={async () => sayLift(await undoSaid.take())}>Undo</Button>}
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
      <Unfinished asks={unfinished} onClose={() => setUnfinished(null)} onGo={goToUnfinished} onPublish={() => { publishedAnyway.add(unfinished.left.state); setUnfinished(null); handlePublish(null) }} />
      <LeftOutLines lines={leftOutLines?.lines} opening={openingOf(curPresentation.viewpoints, { live: Boolean(curPresentation.deckLook) })} error={leftOutLines?.error} busy={Boolean(leftOutLines?.busy)} onCancel={() => setLeftOutLines(null)}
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
        captions={curPresentation.deckLook?.stage || null}
        // (a small talk's scenes are edited over the slate's drawing, where their numbers are)
        onDrawing={showViewpointBorders && Boolean(curPresentation.deckLook)}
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
        room={editing ? barRoom : null}
        baseUrl={baseUrl}
        renderCustomControls={authoring ? () => (
            <>
              {planStatus}
              {refineButton}
              {styleButton}
              {liftButton || stepEditButton()}
              {soundButton}
              {notesButton}
              {!liveDeck && (roomVersions ? deckTools() : roomPublish && publishButton())}
              {(liveDeck || !roomVersions) && <Tooltip title="Publish, share, versions and settings" disableTouchListener disableFocusListener>
                <IconButton
                  aria-label="More presenter options"
                  aria-haspopup="dialog"
                  data-present-more
                  onClick={(event) => setMoreAnchorEl(event.currentTarget)}
                  sx={{ color: plainColor(curPresentation?.presentationControlsColorKey) || 'common.white' }}
                >
                  <MoreHorizIcon />
                </IconButton>
              </Tooltip>}
            </>
        ) : (livePlanning || readyPlan) ? () => <>{planStatus}{soundButton}</> : talkSound?.sound.on ? () => soundButton : undefined}
      />
      {editing && (
        <React.Suspense fallback={null}>
          <SceneEditor steps={editing.deck.steps} deck={editing.deck} current={curPresentation.currentView} boardBoxes={editing.boards} slate={editing.slate} engine={slate} ground={plainBackground(editing.slate?.options?.containerStyle?.backgroundColor, '#ffffff')}
            player={refMethods} frame={containerRef} edits={edits} uncopied={presentationId ? null : { state: copyState, save: saveCopy }} planned={plannedLift} more={more3D} busy={planning} list={scenesOpen === 'list'} published={currentPublished} onAsk={(ask) => handleLiftAsk({ quiet: true, ...ask })} onTake={takeSteps} onNotes={putNotes} chosen={chosenThere} onRoom={setBarRoom} onClose={closeScenes} />
        </React.Suspense>
      )}
      {authoring && notesOpen && (
        <SpeakerNotes
          shareId={slate?.shareId}
          presentationId={presentationId}
          viewpoints={curPresentation.viewpoints}
          currentView={stepHere}
          page={paged && { at: Math.max(0, curPresentation.currentView) - (paged.before ?? 0), total: stepsPlayed - (paged.before ?? 0) }}
          settled={!edits.waiting}
          planWaits={planWaits}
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
                                notice(`URL copied to clipboard: ${presentation.url}`, 5000)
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
                                  notice('Embed code copied to clipboard', 5000)
                                } catch {
                                  notice('Could not copy the embed code. Check clipboard access and try again.', 5000)
                                }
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
            {planRefusal && <>{' '}<PayNotice plain refusal={planRefusal} from="plan" retry={() => void askAgain()} /></>}
            {!planRefusal && planRetryable(planNotice) && <>{' '}{planRetry}</>}
          </Typography>
        )}
        <Box data-more-tools="" sx={{ display: 'grid', gridTemplateColumns: { xs: '40px minmax(0, 1fr)', sm: '40px minmax(0, 1fr) minmax(0, 1.4fr)' }, alignItems: 'center', gap: 1 }}>
          {curPresentation.deckLook?.direction && (
            <Button data-present-style-more disabled={planning} startIcon={<PaletteIcon />} onClick={() => { setStyleAnchorEl(moreAnchorEl); setMoreAnchorEl(null) }}
              sx={{ display: 'none', gridColumn: '1 / -1', justifySelf: 'start', color: '#fff', [PHONE_BAR]: { display: 'inline-flex' } }}>Wear a style</Button>
          )}
          {deckTools({ publish: Boolean(liveDeck) || !roomPublish, sheet: true })}
        </Box>
        {videoLine('more')}
        {photosSaid && <Typography variant="caption" component="p" data-photos-not-shown="" sx={{ opacity: 0.85, mt: 1, mx: 0.5, lineHeight: 1.35 }}>{photosSaid}</Typography>}
        {lifting && liveDeck && <LiftOptions state={liftsNow} more={more3D} disabled={planning} onAsk={handleLiftAsk} onSteps={authoring ? () => { setMoreAnchorEl(null); setScenesOpen('list') } : null} />}
      </Popover>

      <StyleSheet
        anchorEl={styleAnchorEl}
        onClose={() => setStyleAnchorEl(null)}
        current={curPresentation.deckLook?.deck?.style?.id}
        onPick={handleStylePick}
        onRevert={handleStyleRevert}
        canRevert={styleCanRevert}
        revertNote={revertNote}
        roomNote={roomNote?.text}
        onRefine={handleStyleRefine}
        onRemix={handleRemix}
        busy={planning || Boolean(curPresentation.isAnalyzing) || pictureBusy}
        pictures={deckPictures}
        noPictures={picturesNeedHttpsHere() ? 'Pictures need an https address on this server.' : ''}
        onPicture={presentationId ? handlePicture : null}
        hint={lifting && liveDeck ? REFINE_3D : ''}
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
            Say what to change, and the agent does it.
          </Typography>
          {lifting && liveDeck && <Typography variant="body2" color="text.secondary" data-refine-3d sx={{ mb: 2, width: 298 }}>{REFINE_3D}</Typography>}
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
