/* eslint-disable no-nested-ternary */
/* eslint-disable no-await-in-loop */
/* eslint-disable no-restricted-syntax */
/* eslint-disable react/jsx-props-no-spreading */
/* eslint-disable no-underscore-dangle */
import { untitledSlateName } from '../../api/common/first-note-words.mjs'
import { Meteor } from 'meteor/meteor'
import { Random } from 'meteor/random'
import { Tracker } from 'meteor/tracker'
import { flushSync } from 'react-dom'
import { useAtom, useSetAtom, useAtomValue } from 'jotai'
import { useTracker } from 'meteor/react-meteor-data'
import { useTheme } from '@mui/material/styles'
import useMediaQuery from '@mui/material/useMediaQuery'
import Snackbar from '@mui/material/Snackbar'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import React, { useEffect } from 'react'
import Grid from '@mui/material/Grid2'
import cloneDeep from 'lodash.clonedeep'
import { joinOnNotePress } from '../components/workshop/joinOnPress.mjs'

import omit from 'lodash.omit'
import { useLocation, useNavigate, useParams, useSearchParams } from '../router'
import { dailyCall, leavePageCall } from '../components/huddle/daily-call.mjs'
import createSlate from '../../api/client/createSlate'
import { mirrorLoadedOptions } from '../../api/client/slate-load-slices.mjs'
import addMediaNote from '../../api/client/addMediaNote'
import { nameSlate } from '../../api/client/nameSlate.mjs'
import saveSlateLite, { DRAWING_LEFT, WORDS_APART, drewChange, followSlate, leaveKeyOf, leaveSaveOf, rememberSaveBase } from '../../api/client/saveSlateLite'
import { followNotes, hearing } from '../../api/common/came-back.mjs'
import { closeTextBox } from '../../api/common/leave-save.mjs'
import { flushLeave, watchLeave } from '../../api/client/leaveSave'
import { SLATE_CLOSED, takenDown } from '../../api/common/slate-closed.mjs'
import solidWanted from '../common/solidWanted.mjs'
import { hiddenNotes } from '../common/hiddenNotes.mjs'
import { placed } from '../common/clearOfNotes.mjs'
import { readsPlaces } from '../common/quietPlaces.mjs'
import { getOpenPage } from '../../api/client/offlineDevice'
import useKeptElsewhere from '../common/useKeptElsewhere'
import { createSettledWriter, fontsSettled, maySettle } from '../../api/common/settled-sizes.mjs'
import { createFontNotice } from '../../api/common/font-notice.mjs'
import { canvasProjectKey, presentationStateOpts } from '../common/canvasProjectKey.mjs'
import { READER_ROOM_CSS } from '../common/readerRoom.mjs'
import { useBarsClearOfLearnStrips } from '../components/learn/learnStripsClear.mjs'
import ReplacedList from '../components/slate/ReplacedList'
import { learningFrom, recalledLearning } from '../../api/client/learn'
import { drawReleased } from '../../api/client/drawReleased'
import { sendEdit } from '../../api/client/photoSteps.mjs'
// Slates kept on this device: opened with no connection, edits kept until the server has them (docs/offline.md).
import {
  drawWaiting, editsOf, followDrawing, keepWhileOffline, keptForGone, keptWords, openKept, placedAgain, placedHereNotice, rememberLoaded, rememberSaved, saveUnsaved, seatSays, sendKept, settleName, backOffer, heldForThem, keptOffers, nothingToOffer, saveLeft,
  putWordsBack, someoneElses, takenAway, tookAway, unsavedDrawn, unsavedFailed, unsavedNotice, waitsHere, watchRoom, wordsKept, wordsSeen,
  wordsWent,
} from '../../api/client/offlineCanvas'
import { handedOver, refusalOf } from '../../api/common/offline-slates.mjs'
import { carryOn, followSeat } from '../../api/client/liveSeat'
import { letInAgain, roomTokens } from '../../api/client/letInAgain'
import { setLiveCheck, setWaitingCheck } from '../../api/client/connectionWatch'
import { liveNow } from '../../api/common/connection-notice.mjs'
import { staysLive } from '../../api/client/liveReconnect'
import { watchCanvasKeys } from '../../api/client/canvasKeys'
import { guestHere } from '../../api/client/guest'
import CONSTANTS from '../../api/common/constants'
import { lanesOnCanvas } from '../components/presentations/workshopScenes.mjs'
import utils from '../../api/common/utils'
import {
  checksAnswered,
  onCanvas,
  currentSlate,
  currentSlateName,
  slateNameProblem,
  canManageSlate,
  slateDrawnFor,
  isExtensionsDrawerOpen,
  isPresentOpen,
  isShareDialogOpen,
  isSlateDrawerOpen,
  slateOutputOpen,
  isSlateEmbedded,
  huddleEnabled,
  huddleVisitorHidden,
  slateHuddleType,
  slatePrivacy,
  isSnapshotOpen,
  createSlateWithAIContent,
  autoPopulateTemplate,
  autoInvokeConversation,
  currentSlateAudioUrl,
  conversationOpen,
  conversationArrival,
  conversationHolds,
  conversationMinimised,
  conversationAvailable,
  globalMessage,
  collaborationUsers,
  slateRoom,
  askAboutNotes,
  slateBackgroundColorAtom,
  outstandingAIRequests,
  mermaidDialog,
  signOffDialog,
  signOffCount,
  importDiagramDialog,
  agentStarterRun,
  maintainedNoteIds,
  phoneViewSlate,
} from '../jotai/atoms'

// global models
import { Comments } from '../../api/common/models'
import { badgeNotes } from '../../api/common/comment-badges.mjs'
import { createUndoTalk } from '../../api/common/open-comments.mjs'
import initAIConversation from '../../api/common/initAIConversation'
import { sheetBackAfterDrop, watchNoteDrag } from '../../api/common/sheet-drag.mjs'
import JoinerKeepCard, { markJoinerEdit } from '../components/JoinerKeepCard'
import SharedArrivalLine from '../components/SharedArrivalLine'
import useCanvasTheme from '../common/useCanvasTheme'
import { shownGround } from '../common/previewGround.mjs'
import useDrillLinks from '../common/useDrillLinks'
import { opensOnClick } from '../../api/common/drill-links.mjs'
import useFitClear from '../common/useFitClear'
import { CORNER_RAISED } from '../../api/common/corner-dock.mjs'
import useFootTaken from '../common/useFootTaken'
import useEmbedFrame from '../common/useEmbedFrame'
import { canvasReserve, onlyWhole } from '../../api/client/canvas-reserve.mjs'
import { forExport, slatePng, slateSvg } from '../common/slatePicture.mjs'
import { registerCapture } from '../components/feedback/capture.mjs'
import AgentStarters from '../components/AgentStarters'
import { markGuestEdit } from '../components/GuestSaveNudge'
import { madeAt } from '../../api/common/guest-save.mjs'
import { markTeammateKept } from '../../api/common/teammate-nudge.mjs'
import ArchitectureViewerBar from '../components/ArchitectureViewerBar'
import { readyPart } from '../common/ready-part.mjs'
import Beside from '../common/Beside'
import { Guarded, GuardedOpen, lazy } from '../common/guarded'
import AskStopped from '../components/AskStopped'
// Ask Slatebox loads when the page is idle (or when it opens first): a page that never opens it never waits for it.
const loadNativeConversation = () => slicedImport(module, '../components/NativeCanvasConversation', () => import('../components/NativeCanvasConversation'))
const nativeTalk = readyPart(loadNativeConversation, React.lazy)
const StillShownNotice = lazy(() => import('../components/presentations/StillShownNotice'))
StillShownNotice.what = 'What shows these answers'
import CreativeSlate from '../components/CreativeSlate'
import useWorkshopOnCanvas from '../components/workshop/useWorkshopOnCanvas'
import { workshopNodeIds } from 'slateboxjs/workshops/model'
import { cheer } from '../delight/cheer'
import { FIRST_BOARD_DELAY_MS, claimFirstBoard, firstBoardDue, firstBoardPath } from '../../api/common/first-board-cheer.mjs'
import MoveAnywayDialog from '../components/workshop/MoveAnywayDialog'
import SlateTrail, { SlateLinkSheet, useSlateTrail, pulseNote, reducedMotion } from '../components/SlateTrail'
import { focusNote, noteFromSearch, threadOfNote } from '../common/note-focus.mjs'
import { keptSelection } from '../common/kept-selection.mjs'
import useLearnMode from '../components/learn/useLearnMode'
// The course bar and a knowledge check's strip load when a slate is opened from a course or a check is taken, not with
// every canvas (first load, 2026-12-06): most slates are neither.
const LearnBar = lazy(() => import('../components/learn/LearnBar'))
LearnBar.what = 'The course bar'
const CheckStrip = lazy(() => import('../components/learn/CheckStrip'))
CheckStrip.what = 'The check'
// Where the cards of a board Slatebox made come from: only on a slate that has one, and only for its owner.
const BoardSourceCard = lazy(() => import('../components/source/BoardSourceCard'))
BoardSourceCard.what = 'Where these cards come from'
import QuestionHere from '../components/learn/QuestionHere'
import useComponentTaking, { useFurtherChecks } from '../components/learn/useComponentTaking'
import { asksHere } from '../../api/common/learn/check-taking.mjs'
import { NOT_SAVED_GONE, dropAnswers } from '../../api/common/learn/own-placements.mjs'
import { SHEET_SETTLE_MS, drillHint, linkOrigins, slateLinkOf, stackFor, trailFocusAllows, trailKey, trailLabel } from '../../api/common/slate-links.mjs'
import { followWebLink } from '../../api/common/web-link.mjs'
import { askOfLink } from '../../api/common/ask-links.mjs'
import { releaseAskChip } from '../common/askChipPress.mjs'
import { drillDirection, noteIdsOf, screenBoxIn, screenBoxOf, solidColor } from '../../api/common/drill-zoom.mjs'
import { backgroundOf, cameraOf, drillMemory, lowerVeil, raiseVeil, rememberDrill, saveCamera, noteBackFrom } from '../common/drillVeil'
import DrillHint from '../components/DrillHint'
import { arrivalLineShows, arrivedByDrill, browserStorage, markWelcomeSeen, sharedWelcomeLine, welcomeDue } from '../../api/common/canvas-welcome.mjs'
import useConversationPreview from '../components/useConversationPreview'
import { rememberView, stayAtPreview } from '../../api/client/kept-view.mjs'
import takeKeptDrawing from '../common/keptDrawing.mjs'
import { showImported } from '../common/showImported.mjs'
import { cardsPredateLook } from '../../api/common/workshop-look.mjs'
// A board's conversation (its lane, rule and map sentences) loads only on a slate that holds a board.
// A slate opened from the person's own words on /new: Ask Slatebox is a conversation with the agent first (start/StartTalkPanel).
const startTalk = readyPart(() => import('../components/start/StartTalkPanel'), React.lazy)
const loadWorkshopConversation = () => slicedImport(module, '../components/workshop/WorkshopConversation', () => import('../components/workshop/WorkshopConversation'))
const workshopTalk = readyPart(loadWorkshopConversation, React.lazy)
// Ask Slatebox is drawn in the same paint as what turns it on (Join to edit, a board arriving) when its chunk is here
// already (it is fetched early, below): the canvas takes its final width at once, and the + dock in the canvas's corner
// shows where it stays (ready-part.mjs). Chosen once per mount, so the panel never remounts.
function WorkshopConversation(props) {
  const [Part] = React.useState(() => workshopTalk.now() ?? workshopTalk.lazy)
  return <Part {...props} />
}
function StartTalkPanel(props) {
  const [Part] = React.useState(() => startTalk.now() ?? startTalk.lazy)
  return <Part {...props} />
}
function NativeCanvasConversation(props) {
  const [Part] = React.useState(() => nativeTalk.now() ?? nativeTalk.lazy)
  return <Part {...props} />
}
// Where Ask Slatebox goes while its chunk is still on its way: its column on a wide screen (ConversationPanel's 344px at
// 1000px and wider), so the canvas and the + dock in its corner are already where they stay. Under the canvas, on a
// narrower screen, the panel is as tall as what it says: nothing is kept for it there.
const CONVERSATION_ROOM_SX = { flexShrink: 0, '@media (min-width:1000px)': { width: 344 } }
function ConversationRoom() {
  return <Box aria-hidden="true" data-conversation-room="" sx={CONVERSATION_ROOM_SX} />
}
import { WorkshopOutcomes, WorkshopStatus } from '../components/workshop/WorkshopChrome'
import GridPrintButton from '../components/workshop/GridPrintButton'
import { workshopNamesSlate } from '../../api/common/workshop-notes.mjs'
import { MAX_BOARDS, boardOrder, boardSlots, boardsCounterRecordId, firstBoard, slateBoards } from '../../api/common/slate-boards.mjs'
import VotingBar, { voteSelection } from '../components/voting/VotingBar'
import IdeasBar from '../components/ideas/IdeasBar'
import SlateDrawer from '../components/SlateDrawer'
import OutlineLink from '../components/slate/OutlineLink'
import SlateSharing from '../components/slate/SlateSharing'
import CollaborationUsers from '../components/CollaborationUsers'
import SlateAIRunner from '../components/ai/SlateAIRunner'
import CanvasBottomBar from '../components/CanvasBottomBar'
import QuickNodeActions from '../components/node/QuickNodeActions'
// The Undo and Redo controls load after the canvas (the keys work from the engine at once): a dynamic import.
const UndoRedoControls = lazy(() => import('../components/UndoRedoControls'))
UndoRedoControls.what = 'Undo and Redo'
import { expectOwnRuns } from '../../api/client/ownRuns.mjs'
import { customShapePackage } from '../../api/common/note-style.mjs'
import { LIBRARY_EVENT } from '../components/library/libraryBus'
import StyleBar from '../components/stylebar/StyleBar'

// Packages about the view or who is present: they change nothing a style bar shows.
const BAR_VIEW_ONLY = new Set(['onZoom', 'onCanvasMove', 'onFollowMeChanged', 'onSlateFollowMeChanged',
  'onSlateHuddleChanged', 'onCursorMoved', 'onPresenceChanged', 'onMouseMoved', 'onCollaborationUserCustomDataChanged'])
import NewerSlate from '../components/NewerSlate'
import AddTools from '../components/stylebar/AddTools'
import { designHere } from '../../api/common/photos/flag.mjs'
import { cutOutHere } from '../../api/common/design/parts.mjs'
import { typedPrice } from '../../api/common/design/price.mjs'
import { loadPhotoLayer, wordsChanged } from '../components/photos/photoBus'
import { loadNotesClipboard } from '../components/clipboard/clipboardBus'
import AskAboutNote from '../components/stylebar/AskAboutNote'
import { gathered } from '../../api/common/gathered.mjs'
import { drawsTheirs, keepEqual, slateShown } from '../../api/common/keep-equal.mjs'
import { canvasStep } from '../../api/common/undo-after-keep.mjs'
import { outsideSearchTold } from '../components/stylebar/useOutsideSearch'
import keepPictureCredits from '../../api/client/keepPictureCredits'
import { outsideAppsTold } from '../../api/client/outside-apps.mjs'
import SlateSnapshots from '../components/slate/SlateSnapshots'
import AuthManager from '../../api/common/AuthManager'
import confirmService from '../common/confirm'
import AIContentListener from '../components/ai/AIContentListener'
import NeuralThinking from '../components/ai/NeuralThinking'
import AdHocAINodes from '../components/AdHocAINodes'
import PresentSlateDialogue from '../components/PresentSlateDialogue'
import SlateOperationListener from '../components/SlateOperationListener'
import { answered, mayReadAnew } from '../../api/client/read-anew.mjs'
import LineToolStatus from '../components/stylebar/LineToolStatus'
import InkTools from '../components/ink/InkTools'
// The comments drawer and the presence corner load after the canvas (later-parts.mjs): presence is fetched with the
// canvas and run as soon as the page asks; the drawer when the browser is next idle after the slate is drawn, or when
// a thread is first opened.
import LaterPart from '../common/LaterPart'
import { loadOnce, whenIdle } from '../common/later-parts.mjs'
const loadPresence = loadOnce(() => slicedImport(module, '../components/presence/CanvasPresence', () => import('../components/presence/CanvasPresence')))
const loadComments = loadOnce(() => import('../components/CommentDrawer'))
import CanvasCornerDock from '../components/CanvasCornerDock'
import { hasAskDraft, keepLinkWords } from '../../api/client/ask-draft.mjs'
import { wordsOfLink } from '../../api/common/arriving-words.mjs'
import { nextWords } from './shellHandover.mjs'
import { askWasClosed, noteAsk } from '../../api/client/ask-closed.mjs'
// Only somebody not signed in, on an edit link, who opens Ask Slatebox sees it: it brings the whole conversation panel.
const AskAfterSignIn = lazy(() => import('../components/AskAfterSignIn'))
AskAfterSignIn.what = 'Ask Slatebox'
import { designsOnScreen } from '../common/designsOnScreen.mjs'
import EnterpriseSlot from '../common/EnterpriseSlot'
import { CreativeStates, livePresentationTicket, NativePresentationStates } from '../../api/client/creativeSlateStates'
import { nameTeammates, showPeople } from '../../api/common/presence.mjs'
import { solidsHere } from '../../api/common/solids/flag.mjs'
import { sidePanels } from '../../api/common/side-panels.mjs'
import SlateOutputDialog from '../components/slate/SlateOutputDialog'
import SlateWelcome from '../components/SlateWelcome'
import SeeWholeSlate from '../components/SeeWholeSlate'
import { handsOver, makeAtom } from '../jotai/make.mjs'
import SlateLoading from '../components/SlateLoading'
import StartStalled from '../components/StartStalled'
import EmbedOpening from '../components/EmbedOpening'
import { LARGE_SLATE } from '../../api/client/largeSlate'
import { startWait, wasMadeHere } from '../../api/client/startWait'
import { restoredNotice, restoredSince } from '../../api/client/replaceSlate.mjs'
import createAnonymousUser from '../../api/client/createAnonymousUser'
import { guestByLink, openWithGuest } from '../../api/client/guest-by-link.mjs'
import { onceHandedOver } from '../../api/client/coming-over.mjs'
import { useMayStartGuest } from '../../api/client/signOut'
import { DATA_MS } from '../../api/common/start-wait.mjs'
import useMinimapWhenNeeded, { useMapOffDesigns } from '../common/useMinimapWhenNeeded'
import usePhoneView from '../common/usePhoneView'
import { mergeNoteLimits, roleNoteLimits } from '../../api/common/group-edit.mjs'
import { PHONE_CONNECT_COPY, connectNotes, connectableNote, phoneConnectStep } from '../common/phoneConnect.mjs'
import { BOARD_SETTLING_LINE, PHONE_NOTE_LIMITS, phoneBannerSlate, phoneCanvasMode, phoneOpensWelcome, phoneStartsEditing, readPhoneEditing, writePhoneEditing } from '../common/phoneView.mjs'
import PhoneModeButton from '../components/PhoneModeButton'
import addNote, { bubblePlace } from '../components/node/addNote'
import { showDraftBubble, watchBubbles } from '../common/bubble-press.mjs'
import { BUBBLE_COLOR, BUBBLE_PATH, mayStartComments } from '../../api/common/comment-bubble.mjs'
import { useNoteOnDoubleClick } from '../common/newNote.mjs'
import '../common/main.css'
import '../common/canvas-foot.css'
import { noteSelection } from '../../api/common/chat-selection.mjs'
import LibrarySlot from '../components/library/LibrarySlot'
import MadeWithSlatebox from '../components/MadeWithSlatebox'
import { offersReport, slateReportsHere } from '../../api/common/slate-reports/offer.mjs'
import { waitsForReport } from '../components/report/report-hold.mjs'
import ViewerCopyCard from '../components/ViewerCopyCard'
import useCommentStart from '../components/useCommentStart'
import { huddleShownTo } from '../../api/common/huddle-visitor.mjs'
import { copyAllowed, viewerCanCopy } from '../../api/common/viewer-copy.mjs'
import { premadeBoard } from '../../api/common/own-slate-step.mjs'
import { markKeptChange, markOwnChange, onOwnChange } from '../common/ownChange.mjs'
import { roomJoined } from '../../api/client/roomCheck.mjs'
import ViewerDwell from '../components/ViewerDwell'
import OwnSlateCard from '../components/OwnSlateCard'
import { accountKind } from '../../api/common/account-kind.mjs'
import { canvasSurface, showMadeWith } from '../../api/common/made-with.mjs'
import LazyFactsPanel from '../components/infographics/LazyFactsPanel'
import { slateCarriesFacts } from '../components/infographics/factsModel.mjs'
import { cullView, editorCullOn, rectOfNote, uncullView } from '../common/viewCull.mjs'
import { composeCamera } from '../common/gpuCamera.mjs'
import { noteIdsKey } from '../common/noteIdsKey.mjs'
import { markPageDrawn } from '../../api/client/page-drawn.mjs'
import useBoardLoaded from './useBoardLoaded.mjs'
import { slicedImport } from '../../api/client/sliced-import-meteor'
import { confirmToOpen, formerTeamMessage, noAccessFor, withUnposted } from '../../api/common/no-access.mjs'
import { rememberLoginReturn } from '../../api/common/login-return.mjs'
import { VERIFY_WORDS } from '../components/teams/team-verify.mjs'
import { draftsOn } from '../components/comment-drafts.mjs'
import { leavesOnce } from './leaves-once.mjs'
import { agentMadeFor } from '../../api/common/agent-made.mjs'
import { BOARD_AWAY_WORDS } from '../../api/common/board-away.mjs'
import useBoardAway from '../components/workshop/useBoardAway'
import { boardStep } from '../../api/common/landed.mjs'

// The live-editing link (yjs, y-websocket), fetched at start (client/canvas-prefetch.js), runs in slices while the slate
// is asked for, so the engine's own import() of it finds it ready: run when the room opened, it was a 0.19 s task of a
// phone's thread (4x) right after the slate drew (canvas cold load, 2026-12-13). The same modules either way.
const warmLiveLink = () => Promise.all([
  slicedImport(module, 'yjs', () => import('yjs')),
  slicedImport(module, 'y-websocket', () => import('y-websocket')),
]).catch(() => { /* the engine imports them itself */ })

// With no connection after this long, a slate kept on this device opens from its copy (at once when the
// browser knows it is offline).
const OPEN_KEPT_AFTER_MS = 4000
const slateComments = () => Comments.find({}).fetch()

// Viewport and presence packages can save a snapshot without changing the team's work.
// Edits that can change which slates this slate links to (the slate trail looks again; SlateTrail.jsx notesChanged).
const TRAIL_EDITS = new Set(['onNodeAdded', 'onNodeDeleted', 'onNodeLinkAdded', 'onNodeLinkRemoved', 'onNodeOptionsChanged', 'onNodeTextChanged'])

const viewEvents = new Set(['onZoom', 'onCanvasMove', 'onMouseMoved', 'onCursorMoved', 'onPresenceChanged',
  'onFollowMeChanged', 'onSlateFollowMeChanged', 'onSlateHuddleChanged', 'onCollaborationUserCustomDataChanged',
  'onSlateChanged', 'onTakenBack'])

// 2D | 3D in the zoom control, unless 3D is turned off (solids/flag.mjs); 3D itself comes when it is first asked for.
const SolidButton = lazy(() => solidWanted().then(() => import('../components/solid/SolidButton')))
SolidButton.what = '3D'
// Mermaid's dialog (and the Mermaid code with it) loads only when someone opens it.
const MermaidDialog = lazy(() => import('../components/slate/MermaidDialog'))
MermaidDialog.what = 'Mermaid'
// Photos pasted, dropped or picked: its own chunk, only where the design studio is on (photos/flag.mjs).
const PhotoLayer = lazy(loadPhotoLayer)
PhotoLayer.what = 'Adding photos'
// Notes copied on one slate and pasted on another, through the browser's own clipboard: its own chunk, once the slate is drawn.
const NotesClipboard = lazy(loadNotesClipboard)
NotesClipboard.what = 'Copying and pasting notes'
// Cutting a photo out: what its bar, Ask Slatebox and a link open it through, only where it is set up (design/parts.mjs).
const CutOutHost = lazy(() => slicedImport(module, '../components/design/cutout/CutOutHost', () => import('../components/design/cutout/CutOutHost')))
CutOutHost.what = 'Cut out'
// Signed-off versions: Mark as reviewed, loaded only when opened.
const MarkReviewedDialog = lazy(() => import('../components/slate/MarkReviewedDialog'))
MarkReviewedDialog.what = 'Mark as reviewed'
// Import a diagram (draw.io, Visio, Lucidchart, Excalidraw, Miro and more), loaded only when opened.
const ImportDiagramDialog = lazy(() => import('../components/slate/ImportDiagramDialog'))
ImportDiagramDialog.what = 'Import a diagram'

// A public slate's share preview: uploaded 20 s after its last change, at most every 5 minutes.
const SHARE_PREVIEW_QUIET = 20_000
const SHARE_PREVIEW_EVERY = 5 * 60_000

/**
 * The part of the canvas a person can see now, in slate units: the canvas element's box (which
 * ends where Ask Slatebox or the settings begin) mapped through the engine's own screen-to-canvas
 * point. Null before the canvas is drawn. Agents place what they suggest inside it.
 */
export function visibleCanvasArea(slate, area) {
  const engine = slate?.v2 ?? slate
  const box = area?.getBoundingClientRect?.()
  if (!box?.width || !box?.height || typeof engine?.canvas?.point !== 'function') return null
  try {
    const a = engine.canvas.point(box.left, box.top)
    const b = engine.canvas.point(box.right, box.bottom)
    const view = { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y) }
    return [view.x, view.y, view.width, view.height].every(Number.isFinite) && view.width >= 40 && view.height >= 40 ? view : null
  } catch {
    return null
  }
}


// What the engine takes away from a note a recipe keeps up to date (events.nodeCapabilities): it is locked
// to people while it updates (owner 2026-12-03: a dragged frame covered the routes it held). The recipe still
// changes it; Stop updating gives it back.
// ?note=: the wait after the slate is drawn, so the engine's fit (and the trail's arrival) land first
const NOTE_FOCUS_DELAY_MS = 450
// how soon after a press opened the comments another press still belongs to it
const DOUBLE_PRESS_MS = 700
const MAINTAINED_NOTE = Object.freeze({ canMove: false, canDelete: false, canEditText: false, canResize: false, canRotate: false })

// The facilitation bars' box (dot voting and its timer, a private round of ideas), at the top of the canvas: 12 px down,
// or under a course's strip it would cover (learnStripsClear.mjs). It holds its own element (a callback ref's state) and
// its top, so the ref set as the slate is drawn renders this box alone: as the canvas page's state it rendered the whole
// page a second time in the same task as the drawn slate (the hand-off double render, canvas lazy panels 2026-12-15).
function FacilitationBars({ children }) {
  const [facilitationBars, setFacilitationBars] = React.useState(null)
  const facilitationTop = useBarsClearOfLearnStrips(facilitationBars, 12)
  return (
    <Box ref={setFacilitationBars} data-facilitation-bars="" sx={{ position: 'absolute', top: facilitationTop, left: 0, right: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, zIndex: 5, pointerEvents: 'none', '& > *': { pointerEvents: 'auto' } }}>
      {children}
    </Box>
  )
}

export default function Canvas() {
  const history = useNavigate()
  const { id, asEmbed } = useParams()
  const [searchparams, setSearchParams] = useSearchParams()
  const searchParamsRef = React.useRef(searchparams)
  searchParamsRef.current = searchparams
  // A drive link's key (?p=<key>, or the shared course this tab is taking): slates.open, the relay's
  // room token and saves send it, so a slate in a project shared by its link opens for the link's holder.
  const projectKeyRef = React.useRef(null)
  projectKeyRef.current = canvasProjectKey(searchparams, recalledLearning())
  const mayStartGuest = useMayStartGuest()
  // where a slate that is being checked says so (pages/SlateChecking.jsx)
  const checkingPath = `/checking/${encodeURIComponent(id)}${projectKeyRef.current ? `?p=${encodeURIComponent(projectKeyRef.current)}` : ''}`
  const withProjectKey = (input) => (projectKeyRef.current ? { ...input, projectKey: projectKeyRef.current } : input)
  // Opening the slate and its live room also say the course it was opened from: a course's knowledge check opens without the
  // notes its board keeps back, and is only looked at (server/learn/check-copy.mjs).
  const fromHere = (input) => {
    const learn = asEmbed ? null : learningFrom(searchParamsRef.current)
    return withProjectKey(learn ? { ...input, learn } : input)
  }
  // What the server said of such a page ({ mayEdit }), and the notes it was given: null for a slate that came whole.
  const checkCopy = React.useRef(null)
  const [copyMayEdit, setCopyMayEdit] = React.useState(false)
  // whether somebody signed out may answer this slate's quiz as a guest (slates.open)
  const [guestAnswers, setGuestAnswers] = React.useState(false)
  // Words in the address (?prompt=) stand in Ask Slatebox's field and wait for the press.
  // { id } of the slate whose field has them. The press takes them out of the address, and so does emptying the field: a reload before that brings them back, and one after it does not.
  const [linkFilled, setLinkFilled] = React.useState(null)
  const linkRead = React.useRef(null) // (once for each slate opened: a slate loaded again on this page never fills it a second time)
  const linkSent = React.useCallback(() => {
    setLinkFilled(null)
    const nextSearchParams = new URLSearchParams(searchparams)
    nextSearchParams.delete('prompt')
    setSearchParams(nextSearchParams, { replace: true })
  }, [searchparams, setSearchParams])

  const theme = useTheme()
  const slate = React.useRef(null)
  const leaves = React.useRef(null)
  leaves.current ??= leavesOnce()
  // The revision the canvas was drawn from: the agent runs it is sent are those saved after it.
  const loadedRevision = React.useRef(0)
  // A slate whose notes carry facts (an infographic slate): Facts and sources, a panel over it (FactsPanel). Editing the
  // slate is ordinary editing: nothing listens to the edits, lays the page out again or puts a deleted note back.
  const [factsHere, setFactsHere] = React.useState(false)
  const factsHereRef = React.useRef(false)
  factsHereRef.current = factsHere
  const [factsVersion, setFactsVersion] = React.useState(0)
  const [nativeBoard,setNativeBoard] = React.useState(null)
  // the slate is taking too long to open (start-wait.mjs), or was refused (then the words why): Try again in place of the loading mark
  const [openStalled, setOpenStalled] = React.useState(false)
  // A start conversation's plan just built (StartTalkPanel's Build it, no reload): its drawing is asked of Ask Slatebox
  // once, in memory, as a starter is, so the person sees the dashed preview and keeps it or not.
  const setStartDraw = useSetAtom(agentStarterRun)
  // An ask chip's click (onFollowLink below): sent to Ask Slatebox as a starter is, once it is open. Null where this person
  // may not ask here (a viewer, an embed), so the chip opens its address instead.
  const askChipRef = React.useRef(null)
  const askChipClick = link => Boolean(askChipRef.current) && Boolean(askOfLink(link, linkOrigins(window.location.origin)))
  const [nativeChatOpen,setNativeChatOpen] = useAtom(conversationOpen)
  const askSettled = React.useRef(null) // the slate whose arrival has said whether Ask Slatebox is open
  // ?card=<id>: a card an agent left for this person (signoffs.request, evidence.request) waits in Ask Slatebox: open it.
  React.useEffect(() => { if (searchparams.get('card')) setNativeChatOpen(true) }, [searchparams.get('card')])
  const [chatMinimised,setChatMinimised] = useAtom(conversationMinimised)
  React.useEffect(() => {
    askChipRef.current = nativeBoard?.canConverse && id ? (text) => {
      setNativeChatOpen(true)
      setChatMinimised(false)
      setStartDraw({ shareId: id, text, nonce: Date.now() })
      return true
    } : null
  }, [nativeBoard?.canConverse, id])
  // The + menu's "Boards and starters" row asks for the library: Ask Slatebox opens on it (or sends the add message).
  const [libraryRequest,setLibraryRequest] = React.useState(null)
  useEffect(() => { warmLiveLink() }, [])
  useEffect(() => {
    const go = () => { nativeTalk.load().catch(() => { /* Fetched again when it opens. */ }) }
    const idle = typeof window.requestIdleCallback === 'function' ? window.requestIdleCallback(go, { timeout: 3000 }) : setTimeout(go, 1500)
    return () => { if (typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idle); else clearTimeout(idle) }
  }, [])
  // Send feedback's "Attach a picture of this slate": this slate draws itself only when the person asks
  // (components/feedback/capture.mjs). Never a cloud link: the picture goes with the feedback only.
  useEffect(() => registerCapture(() => new Promise((resolve) => {
    const drawing = slate.current
    if (!drawing) return resolve(null)
    return slatePng(drawing, { base64: true }, resolve)
  })), [])
  // "Browse all boards" on the first run opens the new slate with the library showing.
  // The state is cleared once acted on, so a reload of the slate does not open the library again.
  const routeLocation = useLocation()
  // Whether this slate was reached by a drill (openSlate's { fromShareId }): loadSlate shows no welcome then.
  const arrivedByDrillRef = React.useRef(false)
  arrivedByDrillRef.current = arrivedByDrill(routeLocation.state)
  // A goal's link (/new?empty=1&goal=presentation, the start page's Make a presentation tile: GetStarted's openGoal) opens
  // Ask Slatebox on that goal's question, cleared the same way.
  useEffect(() => {
    const goal = routeLocation.state?.openGoal
    if (!routeLocation.state?.openLibrary && !goal) return
    setNativeChatOpen(true)
    setLibraryRequest(goal ? { goal, nonce: Date.now() } : { start: {}, nonce: Date.now() })
    history(routeLocation.pathname + routeLocation.search, { replace: true, state: null })
  }, [])
  // Something picked or typed on "What should we make?" (the start page, or the empty slate's card) opens Ask Slatebox on it.
  const handed = useAtomValue(makeAtom)
  const handedLast = React.useRef(null) // for loadSlate, which decides on a phone whether Ask Slatebox stays open
  if (handed) handedLast.current = handed
  useEffect(() => { if (handsOver(handed)) setNativeChatOpen(true) }, [handed?.at])
  useEffect(() => {
    const hear = event => { setNativeChatOpen(true); setLibraryRequest({ ...event.detail, nonce: Date.now() }) }
    window.addEventListener(LIBRARY_EVENT, hear)
    return () => window.removeEventListener(LIBRARY_EVENT, hear)
  }, [])
  const setConversationAvailable = useSetAtom(conversationAvailable)
  const setConversationArrival = useSetAtom(conversationArrival)
  const setChecksAnswered = useSetAtom(checksAnswered)
  const pendingConversationFit = React.useRef(null)
  const drawingState = useTracker(()=>{
    if(!nativeBoard || asEmbed || nativeBoard.creative && !nativeBoard.nativeCanvasDrawing) return null
    Meteor.subscribe('slates.presentationState', id, ...presentationStateOpts(projectKeyRef.current))
    const state = NativePresentationStates.findOne(id, { fields: { nativeConversationRevision: 1, holdsBoard: 1, workshopOrigin: 1, boards: 1, kept: 1 } })
    return state ? { revision: state.nativeConversationRevision ?? 0, holdsBoard: Boolean(state.holdsBoard), origin: state.workshopOrigin ?? null,
      boards: Array.isArray(state.boards) ? state.boards.map(board => board.id) : null, kept: state.kept ?? null } : null
  },[id,nativeBoard,asEmbed])
  // A board added to this slate on another page (a teammate's Keep, an agent's add_component) is
  // drawn here live: adding a board changes no note, so the notes on this page are still the slate's
  // own. Anything more than that one change since (a drawing kept meanwhile) asks for a reload.
  // A further board added beside the ones this page draws is the same one change: the page draws it from its
  // own live record (useWorkshopOnCanvas) and its saves name the new revision.
  const anotherBoard = Boolean(nativeBoard?.creative && drawingState?.boards && drawingState.boards.some(board => !(nativeBoard.boardIds ?? ['main']).includes(board)))
  const boardArrived = Boolean(nativeBoard && (!nativeBoard.creative && drawingState?.holdsBoard || anotherBoard) &&
    drawingState.revision === (nativeBoard.nativeConversationRevision ?? 0) + 1)
  // A board deleted on another page is the same one change: this page goes on without it (useWorkshopOnCanvas takes its notes off).
  const boardLeft = Boolean(nativeBoard?.creative && !boardArrived && drawingState?.boards && nativeBoard.boardIds?.some(board => !drawingState.boards.includes(board)) &&
    drawingState.revision === (nativeBoard.nativeConversationRevision ?? 0) + 1)
  // A Keep or a Build it on this page that added boards (add_component, a workshop edit): the page waits for the slate's
  // record to move and then draws what it holds in place (takeBoard), never a reload, and never "a teammate updated" it.
  const [awaitingOwn, setAwaitingOwn] = React.useState(false)
  const [keepingOwn, setKeepingOwn] = React.useState(0) // Keeps asked for and not answered yet: what lands meanwhile is this person's own
  // The slate's conversation revision this page's saves name from now on: it holds everything kept up to it.
  const holdRevision = (nativeConversationRevision) => {
    if (slate.current) slate.current.nativeConversationRevision = nativeConversationRevision
    setNativeBoard(board => board && { ...board, nativeConversationRevision })
  }
  const behind = Boolean(nativeBoard && drawingState && !keepingOwn && !boardLeft && !boardArrived && !awaitingOwn && drawingState.revision > (nativeBoard.nativeConversationRevision ?? 0))
  const newerDrawing = useKeptElsewhere({
    slate: slate.current, state: behind ? drawingState : null, held: nativeBoard?.nativeConversationRevision ?? 0, loaded: loadedRevision.current,
    take: (revision) => {
      holdRevision(revision)
      // a change made here while the kept drawing was on its way was refused: it is saved now
      const page = getOpenPage()
      if (page?.key === id && page.changed()) page.save().catch((error) => unsavedFailed(id, error))
    },
  })
  useEffect(()=>{const open=()=>setNativeChatOpen(true);window.addEventListener('slatebox:open-canvas-conversation',open);return ()=>window.removeEventListener('slatebox:open-canvas-conversation',open)},[])
  const [creativeKind, setCreativeKind] = React.useState(null)
  // Whether this slate was made before the card look: its boards then draw their cards as they did (workshop-look.mjs).
  const [plainCards, setPlainCards] = React.useState(false)
  // A board kept on this slate becomes part of the page as it is, with no reload: the slate's own
  // notes stay where they are and the board is drawn beside them (useWorkshopOnCanvas), at the place
  // the server stored. `nativeConversationRevision` is the revision the page's saves name from now on.
  const takeBoard = React.useCallback(({ origin = null, nativeConversationRevision, boardIds = null } = {}) => {
    const drawing = slate.current
    if (!drawing || !Number.isSafeInteger(nativeConversationRevision)) return false
    // A further board on a slate this page already draws boards on: only the revision its saves name moves.
    if (drawing.creativeKind === 'workshop') {
      drawing.nativeConversationRevision = nativeConversationRevision
      // (the first board is there again after an Undo: where it stands comes with it)
      const first = boardIds?.includes('main') && Number.isFinite(origin?.x) && Number.isFinite(origin?.y) ? { x: origin.x, y: origin.y } : null
      setNativeBoard(board => {
        const again = first && board?.boardIds && !board.boardIds.includes('main') ? first : null
        if (again) drawing.workshopOrigin = again
        return board && { ...board, nativeConversationRevision, ...(boardIds && { boardIds }), ...(again && { options: { ...board.options, workshopOrigin: again } }) }
      })
      return true
    }
    if (drawing.creativeKind) return false
    drawing.creativeKind = 'workshop'
    drawing.nativeConversationRevision = nativeConversationRevision
    const place = Number.isFinite(origin?.x) && Number.isFinite(origin?.y) ? { x: origin.x, y: origin.y } : null
    if (place) drawing.workshopOrigin = place
    setNativeBoard(board => board && { ...board, nativeCanvasDrawing: true, creative: { model: { kind: 'workshop' } }, nativeConversationRevision, boardIds: boardIds ?? ['main'],
      options: { ...board.options, ...(place && { workshopOrigin: place }) } })
    setCreativeKind('workshop')
    return true
  }, [])
  useEffect(() => { if (boardArrived) takeBoard({ origin: drawingState.origin, nativeConversationRevision: drawingState.revision, boardIds: drawingState.boards }) }, [boardArrived])
  // Waiting for this page's own change is short: past it, a newer drawing is a teammate's again (and says so).
  useEffect(() => {
    if (!awaitingOwn) return undefined
    const done = setTimeout(() => setAwaitingOwn(false), 20000)
    return () => clearTimeout(done)
  }, [awaitingOwn])
  // This page's own change landed (awaitingOwn): its boards are drawn from the live record, however far the revision moved.
  useEffect(() => {
    if (!awaitingOwn || !drawingState || !nativeBoard || boardArrived) return
    if (drawingState.revision <= (nativeBoard.nativeConversationRevision ?? 0)) return
    setAwaitingOwn(false)
    if ((drawingState.holdsBoard || drawingState.boards?.length) &&
      takeBoard({ origin: drawingState.origin, nativeConversationRevision: drawingState.revision, boardIds: drawingState.boards })) return
    // nothing more to draw (its notes come as runs, SlateOperationListener): the revision its saves name moves
    holdRevision(drawingState.revision)
  }, [awaitingOwn, drawingState?.revision, drawingState?.holdsBoard])
  // Which cards of a board made on this page are the agent's examples (nativeCanvas.keep and .land say it): offered to clear at once.
  const examplesHere = (examples) => examples && setNativeBoard(board => board && { ...board, options: { ...board.options, boardSource: { ...board.options?.boardSource, ...examples } } })
  // A board made on this page from a tool the person connected: drawn in place, and what is said beside it.
  const sourcesHere = (boardSource) => setNativeBoard(board => board && { ...board, options: { ...board.options, boardSource } })
  useEffect(() => {
    const made = ({ detail }) => { if (detail?.shareId !== id) return; setAwaitingOwn(true); sourcesHere(detail.sources); takeBoardName(detail.named) }
    window.addEventListener('slatebox:board-sources', made)
    return () => window.removeEventListener('slatebox:board-sources', made)
  }, [id])
  const [guestEditLink, setGuestEditLink] = React.useState(null)
  const [keepOffer, setKeepOffer] = React.useState(null)
  // the line someone reads on opening a slate shared with them (canvas-welcome.mjs): { key, line }, never a dialog
  const [arrival, setArrival] = React.useState(null)
  // who shared the slate, as organizations.trackGuest names them (a saved account's profile name, a guest sharer's name on
  // this slate): { key, name }, for the arrival line and the viewer card
  const [sharer, setSharer] = React.useState(null)
  const nativeProof = React.useRef(null)
  // the notes the server handed over as this page opened the slate, for the engine as it joins the room; none of a copy kept here
  const storedNotes = React.useRef(null)
  const stopRoomWatch = React.useRef(null)
  // what this page sends the server where it acts as its visitor (onInitCollaboration): { guestCollaboratorId, guestSecret? }
  const visitor = React.useRef(null)
  function editProof(create = false) {
    if (nativeProof.current?.key === id) return nativeProof.current.value
    let value
    try { value = sessionStorage.getItem('nativeEdit:' + id) } catch { /* private browsing */ }
    if (!value && create) {
      value = Random.hexString(48)
      try { sessionStorage.setItem('nativeEdit:' + id, value) } catch { /* keep in this session */ }
    }
    if (value) nativeProof.current = { key:id, value }
    return value
  }
  // The share preview of a public slate: SHARE_PREVIEW_QUIET after the last change, never sooner than
  // SHARE_PREVIEW_EVERY after the last one (each is a new image on the store).
  const sharePreview = React.useRef({ timer: null, at: 0, busy: false })
  useEffect(() => () => clearTimeout(sharePreview.current.timer), [id])
  function sharePreviewLater() {
    const preview = sharePreview.current
    clearTimeout(preview.timer)
    const wait = Math.max(SHARE_PREVIEW_QUIET, preview.at + SHARE_PREVIEW_EVERY - Date.now())
    preview.timer = setTimeout(async () => {
      // (loaded first: whether the slate is still public is asked after it, right before the picture)
      const framing = slate.current?.options?.style && await import('../components/presentations/previewFrame.mjs').catch(() => null)
      const drawing = slate.current
      const o = drawing?.options
      if (!drawing || preview.busy || !o?.isPublic || o.isPrivate || o.isUnlisted) return
      preview.busy = true
      const hid = [...hiddenNotes(drawing)] // (what this picture leaves out: share-image.mjs)
      // a slate that wears a style: its notes, large, with the decoration behind them
      const frame = o.style && framing?.previewFrame((drawing.v2 || drawing).nodes.allNodes.filter((node) => !hid.includes(node.options?.id)))
      slatePng(drawing, { base64: true, ...(frame && { frame }) }, async (base64) => {
        try {
          const urlDetails = await Meteor.callAsync(CONSTANTS.methods.utils.getCloudLink, o.id, base64, false, false, false, true, hid)
          if (urlDetails?.slateImageUrl && slate.current === drawing) drawing.options.staticImage = urlDetails.slateImageUrl
          preview.at = Date.now()
        } catch (error) {
          console.warn('The share preview was not saved.', error?.reason ?? error)
        } finally {
          preview.busy = false
        }
      })
    }, wait)
  }
  const accessLevel = React.useRef({
    isReadOnly: false,
    isCommentOnly: false,
    isEditable: false,
  })
  // What the slate's sharing grants this person, before a workshop's join rule is applied.
  const grantedReadOnly = React.useRef(false)
  // On a phone a slate opens in view mode (phoneView.mjs): pan, zoom, present, comment, agent chat and live
  // updates, no drags, resizes or edits, whatever the sharing grants, until Edit is tapped (and again after
  // Done). `phoneView` is that view mode. The engine asks per gesture, so Edit, Done, turning the phone or
  // resizing apply at once.
  const onPhone = usePhoneView()
  const sessionStore = () => { try { return window.sessionStorage } catch { return null } }
  const [phoneEditing, setPhoneEditingState] = React.useState(() => readPhoneEditing(sessionStore(), id))
  React.useEffect(() => { setPhoneEditingState(readPhoneEditing(sessionStore(), id)) }, [id])
  const setPhoneEditing = (on) => { writePhoneEditing(sessionStore(), id, on); setPhoneEditingState(on) }
  const phoneView = onPhone && !phoneEditing
  const phoneViewRef = React.useRef(phoneView)
  React.useLayoutEffect(() => { phoneViewRef.current = phoneView }, [phoneView])
  // A phone edits with the simple tools (2026-12-03): the engine hears it per note (events.nodeCapabilities).
  const onPhoneRef = React.useRef(onPhone)
  onPhoneRef.current = onPhone
  const renameTimer = React.useRef(null)
  const collabRef = React.useRef(undefined)
  const collaborator = React.useRef(undefined)
  //   Collaborators.findOne({ shareId: id, userId: Meteor.userId() })
  // )
  const setGlobalMessage = useSetAtom(globalMessage)
  const [isOnCanvas, setOnCanvas] = useAtom(onCanvas)
  const [getCurrentSlate, setSlate] = useAtom(currentSlate)
  const [getCurrentSlateName, setSlateName] = useAtom(currentSlateName)
  const setNameProblem = useSetAtom(slateNameProblem)
  const [currentCollaborators, setCurrentCollaborators] =
    useAtom(collaborationUsers)
  const setAskAbout = useSetAtom(askAboutNotes)
  // What is selected on the canvas and where, from the engine (contextToolbar: 'host').
  const [selectionFrame, setSelectionFrame] = React.useState(null)
  const [enteredGroup, setEnteredGroup] = React.useState(null)
  // While 3D is open it hears of every change to the slate and of the people on it (solid/SolidStage.jsx sets it).
  const solidFeed = React.useRef(null)
  // Nested-slate navigation: the engine asks here before it follows a note's link (onFollowLink), so a
  // link to another slate of this install opens it in place (openSlateRef, set below once rendered).
  const openSlateRef = React.useRef(null)
  const slateNamesRef = React.useRef(new Map())
  // What slates.trail said of each linked slate (its pile's depth, the badge's name), and whether a drill is under way.
  const slateStatusRef = React.useRef(new Map())
  // The trail (top first, this slate last): a note that opens one of these goes up, so it is never drawn as a pile.
  const slateTrailRef = React.useRef([])
  const drillingRef = React.useRef(false)
  // Whether linked slates open in place here (not in an embed, a creative slate or an overlay): when
  // off, the engine follows a link as before (a new tab), so an embedded slate never turns into the app.
  const trailOnRef = React.useRef(false)
  const slateTrailEditRef = React.useRef(null)
  // The notes a recipe keeps up to date (enterprise/ fills it): the engine takes no edits on them
  // (events.nodeCapabilities), and a click on one that opens another slate opens it (followLinkOnClick).
  const maintainedIds = useAtomValue(maintainedNoteIds)
  const maintainedRef = React.useRef(maintainedIds)
  maintainedRef.current = maintainedIds
  // Stop updating (or a recipe taking a note) while it is selected: its resize and turn handles follow. Keyed on the ids,
  // not the Set: an equal Set stored again (the enterprise chunk arriving at the first press) must not tear down the
  // resize or turn that press began (noteIdsKey.mjs).
  const maintainedKey = noteIdsKey(maintainedIds)
  React.useEffect(() => { slate.current?.v2?.updateSelectionResizeRotate?.() }, [maintainedKey])
  // The line tool is drawing (see LineToolStatus).
  const [drawingLine, setDrawingLine] = React.useState(false)
  // Connect to… on a phone (phoneConnect.mjs): { fromId } while it waits for the note to connect to, else null.
  const [phoneConnect, setPhoneConnect] = React.useState(null)
  // True only while Connect to… adds its one line: the phone's own limit (PHONE_NOTE_LIMITS) is left out for that add.
  const phoneLineLifted = React.useRef(false)
  // The Pen (InkTools): what the engine says is on ({tool, color, size}), null when off; and a phone's "+ Add" → Draw.
  const [inkTool, setInkTool] = React.useState(null)
  const [drawAsked, setDrawAsked] = React.useState(false)
  // What happened to a pasted video address, said once (a host that shared no picture, too many lookups).
  const [mediaNotice, setMediaNotice] = React.useState(null)
  // A board hid its answers again: what is published may still show them (StillShownNotice).
  const [answersHidden, setAnswersHidden] = React.useState({ id: null, times: 0 })
  useEffect(() => {
    const heard = ({ detail }) => setAnswersHidden((before) => ({ id: detail.shareId, times: before.times + 1 }))
    window.addEventListener('slatebox:answers-hidden', heard)
    return () => window.removeEventListener('slatebox:answers-hidden', heard)
  }, [])
  // Bumped by every change from someone else, so an open style bar reads its note again.
  const [barTick, setBarTick] = React.useState(0)
  const [getHuddleEnabled, setHuddleEnabled] = useAtom(huddleEnabled)
  const [getHuddleType, setHuddleType] = useAtom(slateHuddleType)
  const [snapshotOpen, setSnapshotOpen] = useAtom(isSnapshotOpen)
  const [getSlatePrivacy, setSlatePrivacy] = useAtom(slatePrivacy)
  const setSlateAudioURL = useSetAtom(currentSlateAudioUrl)
  const setSlateBackgroundColor = useSetAtom(slateBackgroundColorAtom)
  const setCanManageSlate = useSetAtom(canManageSlate)
  const [embeddedSlate, setEmbeddedSlate] = useAtom(isSlateEmbedded)
  const [extensionsDrawerOpen, setExtensionsDrawerOpened] = useAtom(
    isExtensionsDrawerOpen
  )
  const setOutstandingAIRequests = useSetAtom(outstandingAIRequests)


  const [slateDrawerOpen, setSlateDrawerOpen] = useAtom(isSlateDrawerOpen)
  const setSlateOutput = useSetAtom(slateOutputOpen)
  const [mermaidOpen, setMermaidOpen] = useAtom(mermaidDialog)
  const [signOffOpen, setSignOffOpen] = useAtom(signOffDialog)
  const setSignOffCount = useSetAtom(signOffCount)
  const manageNow = useAtomValue(canManageSlate)
  const [importOpen, setImportOpen] = useAtom(importDiagramDialog)
  const revealImported = (ids) => showImported(() => slate.current?.v2 ?? slate.current, ids)
  // (a diagram pasted into the chat: pasted-import.mjs)
  const revealPasted = (asked) => asked.then(kept => { if (kept?.imported?.length) revealImported(kept.imported) }, () => {})
  const [currentAIContext, setAIContext] = useAtom(createSlateWithAIContent)
  const [localAIContext, setLocalAIContext] = React.useState(null)
  const effectiveAIContext = localAIContext?.aid
    ? localAIContext
    : currentAIContext

  const [getAutoPopulateTemplate, setAutoPopulateTemplate] =
    useAtom(autoPopulateTemplate)

  const [getAutoInvokeConversation, setAutoInvokeConversation] = useAtom(
    autoInvokeConversation
  )

  const containerId = 'slateCanvas'

  const [commentDrawerOpts, setCommentDrawer] = React.useState({
    open: false,
    nodeId: null,
    slateId: null,
    slateName: null,
    orgId: null,
    cb: null,
  })
  const slateOrgId = React.useRef(null)
  // The drawer mounts when a thread is first opened (later-parts.mjs) and stays, so it closes with its slide as before.
  const commentsAskedRef = React.useRef(false)
  if (commentDrawerOpts.open) commentsAskedRef.current = true
  const commentsAsked = commentsAskedRef.current
  // Presence is asked for as the page mounts (its chunk came with the canvas's), so who's here shows with the slate.
  useEffect(() => { loadPresence().catch(() => { /* LaterPart asks again */ }) }, [])

  // A control beside the canvas that has no use for the keyboard hands it back, so Delete after
  // a colour is picked still means the selected note (see canvasKeys.js).
  useEffect(() => watchCanvasKeys(() => document.getElementById(containerId)), [])
  // In dark mode the canvas is dark too, unless the slate has a background of its own (canvasTheme.mjs).
  // A reader's share link opens this same page, so it follows the same rule.
  const canvasRef = React.useRef(null)
  // what this page calls itself to the server, and what the server told it as it opened the slate (SlateOperationListener)
  const pageName = React.useRef(null)
  pageName.current ??= Random.id(24)
  const openingNote = React.useRef(null)
  // an edit saved on the slate never reached this page: it is to be read anew
  const [feedBehind, setFeedBehind] = React.useState(false)
  useEffect(() => { setFeedBehind(false) }, [id])
  // Someone who only looks at the slate has it read anew at once, unless they are in the middle of something or that did not
  // help before (read-anew.mjs); anyone who may write here, a guest on a board included, is asked to.
  const boardWritable = React.useRef(false)
  const readAnew = () => {
    if (accessLevel.current?.isReadOnly && !boardWritable.current && mayReadAnew(id)) { window.location.reload(); return }
    setFeedBehind(true)
  }
  // when this page asked for the slate it shows (0: drawn from the copy on this device, which may be older)
  const askedAt = React.useRef(0)
  useCanvasTheme(canvasRef, () => shownGround(slate.current?.v2 ?? slate.current))
  // The server ended the comments while the page is open: the project's link they came by was lowered, renewed or switched
  // off, or their role was. The open drawer then says so, and keeps showing the words they had typed.
  // (not when this page itself lets them go: another slate, or leaving)
  const commentsStopped = React.useRef(() => {})
  // whether the server keeps this slate's comments from them: a project's link for viewing (slates.open commentsHidden)
  const commentsHidden = React.useRef(false)
  const commentRights = (opened) => ({
    canComment: [CONSTANTS.slateAccessPermissions.comment.id, CONSTANTS.slateAccessPermissions.edit.id].includes(opened?.accessLevel) || Boolean(opened?.accountMayComment),
    canEdit: opened?.accessLevel === CONSTANTS.slateAccessPermissions.edit.id,
    commentsHidden: !opened || Boolean(opened.commentsHidden),
  })
  const here = React.useRef(false)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])
  commentsStopped.current = async (slateId) => {
    if (!here.current || !projectKeyRef.current || slate.current?.options?.id !== slateId) return
    const now = await Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id })).catch(() => undefined)
    if (now === undefined) return
    const rights = commentRights(now)
    if (!rights.canComment && accessLevel.current.isCommentOnly) Object.assign(accessLevel.current, { isCommentOnly: false, isReadOnly: true })
    commentsHidden.current = rights.commentsHidden
    // (the line on arrival said they may comment)
    if (!rights.canComment) setArrival(null)
    setCommentDrawer((was) => (was.open ? { ...was, ...rights } : was))
    setBarTick((t) => t + 1) // (rights are no state of the page: it is drawn with them now)
  }
  // node: the bubble whose comments open; draft: the place of a comment being started ({ x, y }), whose bubble the server
  // puts on the slate once it is posted. (A press asks commentsHidden first; a thread's own address opens, and says why it is empty.)
  function openComments(node, draft = null) {
    const openedAt = performance.now()
    setCommentDrawer({
      nodeId: node?.options.id ?? null,
      draft,
      onStarted: (nodeId) => setCommentDrawer((was) => (was.open && was.draft ? { ...was, nodeId, draft: null } : was)),
      slateId: slate.current.options.id,
      shareId: slate.current.shareId,
      // Readers read; the comment role (or edit) posts and resolves, on a phone in view mode too. The server checks it too.
      // (someone it lets comment who has no account yet is asked to make one: CommentDrawer)
      canComment: Boolean(!accessLevel.current.isReadOnly || accessLevel.current.accountMayComment),
      canEdit: accessLevel.current.isEditable === true,
      projectKey: projectKeyRef.current,
      commentsHidden: commentsHidden.current,
      own: Boolean(Meteor.userId() && Meteor.userId() === slate.current.userId),
      slateName: slate.current.options.name,
      orgId: slateOrgId.current,
      open: true,
      closeDrawer: (reason) => {
        // the second press of a double click falls beside the drawer the first one opened
        if (reason === 'backdropClick' && performance.now() - openedAt < DOUBLE_PRESS_MS) return
        setCommentDrawer({
          open: false,
          nodeId: null,
          draft: null,
          slateId: null,
          slateName: null,
        })
      },
    })
  }

  // what an undo says when it takes a note away that somebody else commented on (UndoRedoControls)
  const [undoTalk] = React.useState(createUndoTalk)
  const openCommentsNow = React.useRef(openComments)
  openCommentsNow.current = openComments
  // "Comment" for someone who may comment and not edit: written first, on a bubble that is only a mark on this page.
  const writeCommentFirst = () => { if (slate.current) openComments(null, bubblePlace(slate.current)) }
  const commentDraft = commentDrawerOpts.open ? commentDrawerOpts.draft : null
  React.useEffect(() => (commentDraft
    ? showDraftBubble(slate.current?.v2?.canvas, { ...commentDraft, path: BUBBLE_PATH, color: BUBBLE_COLOR })
    : undefined), [commentDraft])
  // What others changed, shown once for all that comes together (gathered.mjs): the bar, and the slate panels where notes came or went.
  // Not what a room says once more to a page that joins it: notes that are here already (keep-equal.mjs).
  const onPage = React.useRef(null)
  onPage.current ??= slateShown()
  const drawTheirs = React.useRef(null)
  drawTheirs.current ??= gathered(drawsTheirs({
    shown: onPage.current,
    read: () => slate.current?.exportJSON() ?? null,
    drawSlate: () => contextuallySetSlate(slate.current),
    drawBar: () => setBarTick((t) => t + 1),
  }))
  function contextuallySetSlate({ userId, orgId, shareId }) {
    const text = slate.current.exportJSON()
    onPage.current.text = text
    const exportSlate = JSON.parse(text)
    exportSlate.userId = userId
    exportSlate.orgId = orgId
    exportSlate.shareId = shareId
    if (slate.current.creativeKind) exportSlate.creativeKind = slate.current.creativeKind
    if (slate.current.workshopTitled) exportSlate.workshopTitled = true
    if (slate.current.firstRun) exportSlate.firstRun = slate.current.firstRun
    if (slate.current.madeByAgent) exportSlate.madeByAgent = slate.current.madeByAgent
    if (slate.current.createdAt) exportSlate.createdAt = slate.current.createdAt
    setSlate(exportSlate)
  }

  const packageUp = (pkg, node) => {
    const ppkg = cloneDeep(pkg)
    if (ppkg.data.forEach) {
      ppkg.data.forEach((p) => {
        const pp = p
        pp.id = node.options.id
      })
    } else if (node) {
      // { type: "onNodeColorChanged", data: { attr: { fill: color, "fill-opacity": 1 }, color: color } }
      ppkg.data.id = node.options.id
    }
    // always attach the instanceId
    ppkg.instanceId = collaborator.current?.instanceId
    return ppkg
  }

  const mayConverse = (board, isNew = false) => Boolean(Meteor.userId() && !asEmbed && !checkCopy.current && !board.options?.isEmbedded &&
    (isNew || Meteor.userId() === board.userId || accessLevel.current.isEditable))

  const onUpdateNode = (pkg, node) => {
    let packages = pkg
    if (!Array.isArray(packages)) {
      packages = [packageUp(pkg, node)]
    }
    if (slate?.current) sendEdit(slate.current, packages)
  }

  // The style bar's changes. Each goes through packageUp (per note), collab.invoke (applied here
  // and put in undo history) and collab.send (shared and saved): the same path as every edit.
  // `pkgs` is a list of packages for every note, or a function from a note to its own list.
  function updateNode(pkgs, nodes) {
    const list = (nodes ?? []).filter(Boolean)
    if (!list.length) return
    const packages = list.flatMap((n) => (typeof pkgs === 'function' ? pkgs(n) : pkgs).map((pkg) => packageUp(pkg, n)))
    if (packages.length) onUpdateNode(packages)
  }
  function updateLine(pkg, line) {
    if (!line?.node) return
    onUpdateNode(pkg, line.node)
  }
  // Ask Slatebox from a bar: the conversation opens, with the note attached when it is a note.
  function askAbout(nodes, { card = designHere() && nodes.some((n) => n.options?.page || n.options?.pageId) } = {}) { // (a design's tag says what it is about)
    if (!card) setAskAbout({ ids: nodes.map((n) => n.id), text: nodes.length === 1 ? nodes[0].options?.text : '' })
    setNativeChatOpen(true)
  }
  // "Change this board" (the gear over a board, the bar of a selected lane, the chat's starter): the
  // conversation opens about the whole board, and the view is fitted to it once the panel has settled.
  // On a slate of many boards, the board the gear or bar is on: focus moves to it, unless a preview of
  // another board still waits for Keep or Discard (focus stays on the previewed board until then).
  function changeBoard(boardId = 'main') {
    setNativeChatOpen(true)
    const all = boardsRef.current ?? []
    const target = all.find(board => board.boardId === boardId) ?? all[0] ?? workshopRef.current
    const held = all.find(board => board.focusLocked && board.focus)
    if (held && held !== target) return
    for (const board of all) if (board !== target && board.focus) board.leaveFocus?.()
    target?.focusBoard?.()
    try { localStorage.setItem('slatebox:last-board:' + id, target?.boardId ?? 'main') } catch { /* Storage is optional. */ }
  }

  let saveTimeout = null
  // Notes the canvas grows to fit their words are stored at that size, once, by a page that may edit (settled-sizes.mjs).
  const settledWriter = React.useRef(null)
  // a new slate's first save, which makes it on the server
  const firstSave = React.useRef(null)
  // Notes of another slate are about to be pasted here (components/clipboard): the server hears it first, and a slate made here has to be there for that.
  async function notesArrive(from) {
    if (!Meteor.status().connected) throw new Error('not connected')
    if (!slate.current.saveBase && firstSave.current) { await firstSave.current(); rememberSaved(id, slate.current) }
    const slateId = slate.current.options.id
    const tell = () => Meteor.callAsync('classroom.notesArrive', withProjectKey({ slateId, from, routeKey: id, ...visitor.current }))
    // (a guest who was let in long ago is let in again, as for a save: saveSlateLite.js)
    await tell().catch(async (error) => {
      if (error?.error !== 'save-denied' || !await letInAgain({ slateId, ...visitor.current })) throw error
      await tell()
    })
  }
  // stops following what this person may do in the slate's live room (liveSeat.js)
  const seatStop = React.useRef(null)
  const liveRoom = React.useRef(null) // the slate (its address) the server gave this page a live room for
  // stops watching the slate's unsaved changes for the leave save (leaveSave.js)
  const unwatchLeave = React.useRef(null)
  async function loadSlate(slateBase, isNew, isGuest, offline = false) {
    const sBase = slateBase
    const savedPrivacy = !isNew && sBase.options && {
      isPrivate: sBase.options.isPrivate,
      isPublic: sBase.options.isPublic,
      isUnlisted: sBase.options.isUnlisted,
    }
    setSlatePrivacy(keepEqual(savedPrivacy || {}))
    if (Meteor.user() && Meteor.user().orgId) {
      sBase.orgId = Meteor.user().orgId
    }

    let pendingEdit = null
    settledWriter.current?.dispose()
    const settled = createSettledWriter({
      slate: () => slate.current,
      canWrite: () => !offline && maySettle({ access: accessLevel.current, engine: slate.current?.v2, embed: Boolean(asEmbed || slateBase.options?.isEmbedded) }),
      // Notes drawn before their web font loaded are fitted again once it has (the engine tells them too): one save.
      ready: () => fontsSettled(),
      // Nothing is written until this person changes something here (an open, a zoom, Present or 3D alone never writes).
      ownChanges: (heard) => onOwnChange(id, heard),
      // Only while the page is in its live room, with all it holds drawn: a teammate's size heard there is theirs to keep.
      inRoom: () => roomJoined(slate.current?.collab ?? slate.current?.v2?.collab),
      // The page's own save, not the person's edit: no save nudge, no Keep offer, nothing sent to the room.
      save: async () => {
        await saveSlateLite({ projectKey: projectKeyRef.current, routeKey: id, type: null, slate: slate.current,
          ...visitor.current })
        rememberSaved(id, slate.current)
      },
    })
    settledWriter.current = settled
    // A change not yet saved goes as the page is hidden or the canvas closes (leave-save.mjs): what the page holds now
    // against what the server last answered, as a patch over HTTP that outlives the page. Never a reader's or a
    // commenter's (their pan is not sent; a slate made here has no access level yet and is theirs), nor offline
    // (offlineCanvas.js keeps those changes on the device).
    unwatchLeave.current?.()
    unwatchLeave.current = watchLeave(leaveKeyOf(sBase), () => slate.current && !someoneElses(id) && !accessLevel.current?.isReadOnly && !accessLevel.current?.isCommentOnly && !offline && leaveSaveOf({
      projectKey: projectKeyRef.current, hasLocalEdit: Boolean(pendingEdit), routeKey: id, slate: slate.current,
      ...visitor.current,
    }))
    // attach events and collaboration
    const events = {
      onNotesSettled: (notes) => settled.onNotesSettled(notes),
      // a font this computer or this install cannot have: which one, and what its words are shown in
      onFontStandIn: asEmbed || slateBase.options?.isEmbedded ? undefined : createFontNotice((text) => setMediaNotice({ key: Date.now(), text })),
      onSlateChanged: async (pkg, collabUsers) => {
        // special handling of ai
        if (pkg.type === 'onNodeAITextChanged') {
          collabRef.current?.adhocAINodes([pkg])
          return
        }
        if (pkg.type === 'onSlateAISet') {
          collabRef.current?.potentiallySetAIContext(pkg.data)
        }

        // is slate initialized?
        if (!slate.current) {
          return
        }
        solidFeed.current?.heard(pkg)
        undoTalk.heard(pkg)
        if (pkg.type === 'onNodeTextChanged' && pkg.data?.id && designHere()) { wordsChanged(pkg.data); typedPrice(slate.current, pkg.data) }

        if (!asEmbed && pkg.type && !viewEvents.has(pkg.type)) editsOf(id).mine(pkg)
        if (pkg.type && !viewEvents.has(pkg.type)) drewChange(slate.current, pkg, true)
        if (pkg.type && !viewEvents.has(pkg.type)) pendingEdit = pkg
        // a guest's own first change is when the save nudge asks (GuestSaveNudge, once per slate; members never)
        markGuestEdit(id, pkg.type)
        // a note added, removed or relinked: the slate trail looks again (a new drill-in note shows its pile and the breadcrumb)
        if (TRAIL_EDITS.has(pkg.type)) slateTrailEditRef.current?.()
        // the pictures' credits go with the pictures, for who may edit this slate itself: asked as it is written, a moment later
        if (!asEmbed && pkg.type && !viewEvents.has(pkg.type)) {
          const open = slate.current
          keepPictureCredits(() => (slate.current === open && !accessLevel.current?.isReadOnly && !accessLevel.current?.isCommentOnly ? open : null))
        }
        // notes that carry facts (pasted, or an agent's infographic landed): Facts and sources shows; a fact's words
        // changed: its panel reads the facts again when open. Nothing else follows the edit.
        if (pkg.type && !viewEvents.has(pkg.type)) {
          if (!factsHereRef.current && slateCarriesFacts(slate.current?.v2 ?? slate.current)) setFactsHere(true)
          else if (factsHereRef.current && pkg.type === 'onNodeTextChanged') setFactsVersion((n) => n + 1)
        }
        async function save() {
          // A pan can debounce a note edit into the same save. Clear only the edit this snapshot includes.
          const edit = pendingEdit
          const proof = edit && !asEmbed && !slateBase.creative && !slateBase.options.isEmbedded &&
            !Meteor.userId() && accessLevel.current.isEditable && id !== slateBase.shareId && id !== slateBase.options.url_name
            ? editProof(true) : null
          // (a new slate the server has not made yet: made first, in its project)
          if (!slate.current.saveBase && firstSave.current) await firstSave.current().catch((error) => { unsavedFailed(id, error); throw error })
          const result = await saveSlateLite({
            projectKey: projectKeyRef.current,
            keepProof: proof,
            hasLocalEdit: Boolean(edit),
            routeKey: id,
            type: pkg.type,
            slate: slate.current,
            ...visitor.current,
          }).catch((error) => { if (!asEmbed) unsavedFailed(id, error); throw error })
          if (result?.canKeep) setKeepOffer({ key:id, proof, slateId:slateBase.options.id, visitor:visitor.current })
          // their own change saved, while they have no saved account: the joiner card counts it (JoinerKeepCard, joiner-keep.mjs)
          if (edit) markJoinerEdit(id, edit.type)
          // a change of theirs saved here: no Make your own slate on this board (OwnSlateCard, own-slate-step.mjs)
          if (edit) markOwnChange(id)
          rememberSaved(id, slate.current)
          if (edit === pendingEdit) pendingEdit = null
        }
        clearTimeout(saveTimeout)
        // Text edits are committed on Enter/blur. Dispatch their snapshot while
        // the editor is still connected, even if they immediately close the tab.
        // A page color can change the ink of many labels in one gesture. The engine reports
        // each as a text package, but only their colors changed. Save them with the page.
        const inkOnly = pkg.data?.fontColor !== undefined && Object.keys(pkg.data).every((key) => key === 'id' || key === 'fontColor' || key === 'textOpacity')
        if (pkg.type === 'onNodeTextChanged' && !inkOnly) await save().catch((error) => { if (error?.error !== SLATE_CLOSED) throw error })
        // A save the server refuses (a teammate kept a drawing meanwhile, so this page is behind and says
        // "A teammate updated this slate") is not a page error: the page's own notice takes it from there.
        else saveTimeout = setTimeout(() => save().catch(error => console.warn('This slate was not saved.', error?.error ?? error)), 500)
        // (the page closed while its save was on the way: there is no slate here any more)
        if (!slate.current) return
        // prior to getting here, the collab invoke function is called for the local slate in the onUpdateNode function here (in Canvas), and then...
        // saveSlate writes to Collaboration, and CollaborationUsers observes that and invokes the slate collab function for other slates
        if (pkg.type !== 'onMouseMoved') {
          contextuallySetSlate(slate.current)
        }

        const { isPublic, isPrivate, isUnlisted, isEmbedded } = slate.current.options

        // special handling of deleted comment node
        if (pkg.data.isComment && pkg.type === 'onNodeDeleted') {
          await Meteor.callAsync(CONSTANTS.methods.comments.removeForDeletedNote, {
            nodeId: pkg.data.id,
            ...withProjectKey({ slateId: slate.current.options.id }),
          }).catch((error) => console.warn("The deleted note's comments were not removed.", error?.reason ?? error))
        }

        // A public slate's share link shows a picture of its board (server/common/share-image.mjs): the
        // preview is uploaded once the slate has been still for a while, and at most every few minutes.
        if (!['onMouseMoved', 'onCanvasMove'].includes(pkg.type) && isPublic && !isPrivate && !isUnlisted &&
          !isEmbedded && accessLevel.current?.isEditable) {
          sharePreviewLater()
        }

        // An embedded slate keeps a picture of itself for its embeds.
        if (
          !['onMouseMoved', 'onCanvasMove'].includes(pkg.type) &&
          isEmbedded
        ) {
          slate.current.options.urlName = utils.safeForUrls(
            slate.current.options.name
          )
          if (!slate.current.savingTemplateImage) {
            slate.current.savingTemplateImage = true
            slatePng(slate.current, { base64: true }, async (base64) => {
              const urlDetails = await Meteor.callAsync(
                CONSTANTS.methods.utils.getCloudLink,
                slate?.current?.options.id,
                base64,
                false,
                false,
                slate?.current?.options?.isEmbedded
              )
              if (!urlDetails?.slateImageUrl) {
                slate.current.savingTemplateImage = false
                return
              }
              slate.current.options.staticImage = urlDetails.slateImageUrl
              await saveSlateLite({
                projectKey: projectKeyRef.current,
                routeKey: id,
                type: null,
                slate: slate.current,
                ...visitor.current,
              }).catch((error) => { if (!asEmbed) unsavedFailed(id, error); console.warn('This slate was not saved.', error?.error ?? error) })
              slate.current.savingTemplateImage = false
            })
          }
        }
      },
      onCollaborationUsersChanged: (users) => {
        const named = nameTeammates(users, collaborator.current?.teamNames)
        solidFeed.current?.users(named)
        showPeople(setCurrentCollaborators, named, collaborator.current?.personKey)
      },
      onCollaborationUsersRemoved: (users) => {
        const named = nameTeammates(users, collaborator.current?.teamNames)
        solidFeed.current?.users(named)
        showPeople(setCurrentCollaborators, named, collaborator.current?.personKey)
      },
      onCollaboration: async (pkg) => {
        if (!asEmbed && !viewEvents.has(pkg?.type)) editsOf(id).theirs(pkg)
        if (pkg?.type && !viewEvents.has(pkg.type)) drewChange(slate.current, pkg, false)
        solidFeed.current?.heard(pkg)
        switch (pkg.type) {
          case 'onCollaborationUserCustomDataChanged': {
            break
          }
          case 'onSlateHuddleChanged': {
            break
          }
          default: {
            // A change someone else made to the slate (not where they are looking or pointing).
            // A collaborator's note added, deleted or given a picture reaches the slate panels too
            // (the settings panel's icon credits), as this page's own changes do. Not moves or typing.
            if (!BAR_VIEW_ONLY.has(pkg?.type)) drawTheirs.current(/^onNodes?(Added|Deleted|ImageChanged)$/.test(String(pkg?.type ?? '')))
            // An earlier version was restored on another page while this one was open: whoever was writing in a note it doesn't have sees why the note is gone.
            if (!asEmbed && restoredSince(pkg, askedAt.current)) {
              setGlobalMessage(restoredNotice())
            }
            break
          }
        }
      },
      onWordsSeen: (noteId, words) => wordsSeen(id, noteId, words),
      onTakenAway: () => takenAway(id),
      onStoredNotes: () => storedNotes.current?.() ?? null,
      onInitCollaboration: async (clientID) => {
        // What this page tells the server it is: a guest's id with their browser's secret, kept for a day (guest-secret.mjs),
        // to the server only. The others in the room know the page by its number there (clientID).
        let own = { guestCollaboratorId: clientID }
        if (isGuest) {
          setGuestEditLink(null)
          // In a frame on another site (an embed in Notion, a wiki, any oEmbed reader) the browser drops
          // the cookie (SameSite, or all third-party cookies): the visit has a secret of its own.
          own = guestHere()
        }
        visitor.current = own
        const asVisitor = { id: own.guestCollaboratorId, ...(own.guestSecret && { guestSecret: own.guestSecret }) }
        // A guest's visit is recorded first: their admission is what lets the relay's room token
        // (the collaborators method below) carry the same edit rights their saves have.
        let trackGuest = null
        if (isGuest) {
          trackGuest = await Meteor.callAsync(
            CONSTANTS.methods.organizations.trackGuest,
            {
              slateOrgId: slateBase.orgId,
              slateId: slateBase.options.id,
              slateOwner: slateBase.userId,
              userId: Meteor.userId(),
              orgId: Meteor.user() ? Meteor.user().orgId || null : null,
              ...own,
              isUnlisted: slateBase.options.isUnlisted,
              isPublic: slateBase.options.isPublic,
            }
          )
        }

        // Who this person is to their peers, and the room token for this slate (only for someone
        // who may open it). If that fails, the visit is still recorded above
        // (organizations.trackGuest), or a visitor with no account could not save at all.
        let collaboratorDetails = {}
        try {
          collaboratorDetails = await Meteor.callAsync(
            CONSTANTS.methods.collaborators.init,
            fromHere({
              ...asVisitor,
              shareId: slateBase.shareId,
              routeKey: id,
            })
          )
        } catch (error) {
          // eslint-disable-next-line no-console
          console.warn('Collaboration details are unavailable; editing continues without them.', error?.reason ?? error)
        }

        collaborator.current = {
          // const collaborator = JSON.parse(JSON.stringify(opts))
          _id: clientID,
          instanceId: clientID,
          shareId: slateBase.shareId,
          userId: Meteor.userId(),
          created: Date.now(),
          isAnonymous: collaboratorDetails.isAnonymous,
          userName: collaboratorDetails.userName,
          color: collaboratorDetails.color,
          personKey: collaboratorDetails.personKey,
          teamNames: collaboratorDetails.teamNames,
        }
        setBarTick((t) => t + 1) // (their own color and name in Who's here, and what an agent hears: read from there as the page is drawn)

        // if user doesn't exist here, we should log them as a guest -- they're viewing
        // the canvas of an unlisted slate
        let verb = ''
        if (accessLevel.current.isReadOnly) {
          verb = 'read-only'
        } else if (accessLevel.current.isCommentOnly) {
          verb = 'comment-only'
        } else if (accessLevel.current.isEditable) {
          verb = 'full'
        }

        // (a project's link opens a private slate for viewing with no account too: slates.open and the room token said so,
        // and a visit is recorded only on a public or unlisted slate. It gives no more than that: a guest who comes later does)
        const viewsByProject = Boolean(projectKeyRef.current) && accessLevel.current.isReadOnly
        if (isGuest && !trackGuest.allow && !viewsByProject) {
          await confirmService.show({
            theme,
            title: `Slate is inaccessible`,
            message: `This slate is not shared with you.`,
            actionItems: [{ label: 'OK', return: false }],
          })
          history('/')
          return
        }

        const invitedCreativeGuest = !asEmbed && !Meteor.userId() && slateBase.creative && accessLevel.current.isEditable && trackGuest?.allow
        if (invitedCreativeGuest) setGuestEditLink(id)
        if (!asEmbed && !slateBase.creative && !slateBase.options.isEmbedded && !Meteor.userId() && trackGuest?.allow &&
            accessLevel.current.isEditable && editProof()) {
          const proof = editProof()
          if (await Meteor.callAsync('slates.canKeepNativeEdit', id, proof).catch(() => false)) {
            setKeepOffer({ key:id, proof, slateId:slateBase.options.id, visitor:own })
          }
        }
        // A returning follower has already accepted the invitation. Keep the
        // normal access and quota checks above; resume only this same live room.
        const live = slateBase.livePresentation
        const resuming = live?.expiresAt > Date.now() && livePresentationTicket(id)?.sessionId === live.sessionId
        // What someone opening a slate shared with them may do there: one line at the top of the canvas, never a dialog
        // (shared-link sign-up 2026-12-13: the old welcome dialog held the live room until its OK was pressed, and covered
        // the viewer card). Nothing here is awaited: the room is joined at once. Not on a phone, whose view-mode banner
        // says the same (one layer); never on a drill, and a visitor without an account reads it once (canvas-welcome.mjs).
        if (!resuming && !slateBase.creative && !asEmbed && !slateBase.options.isEmbedded &&
          !slateBase.options.basedOnTemplate && Meteor.userId() !== slateBase.userId &&
          (!isGuest || slateBase.options.isUnlisted || slateBase.options.isPublic) &&
          arrivalLineShows({ phone: onPhoneRef.current }) &&
          welcomeDue({ signedIn: Boolean(Meteor.userId()) && !Meteor.user()?.isAnonymous, drilled: arrivedByDrillRef.current, local: browserStorage('localStorage'), session: browserStorage('sessionStorage') })) {
          markWelcomeSeen({ local: browserStorage('localStorage'), session: browserStorage('sessionStorage') })
          setArrival({ key: id, line: sharedWelcomeLine({ verb, owner: isGuest ? trackGuest.slateOwnerUserName : '' }), owner: isGuest ? trackGuest.slateOwnerUserName : '' })
        }
        setSharer(isGuest && typeof trackGuest?.slateOwnerUserName === 'string' ? { key: id, name: trackGuest.slateOwnerUserName } : null)

        // The room token this page holds: the relay carries the open connection on with the next one.
        const nextToken = roomTokens({
          role: collaboratorDetails.relayRole,
          pass: collaboratorDetails.wsParams?.token ?? null,
          refresh: (pass) => Meteor.callAsync(CONSTANTS.methods.collaborators.refresh, fromHere({
            ...asVisitor, shareId: slateBase.shareId, routeKey: id, ...(pass && { pass }),
          })),
          carry: (fresh, pass) => (fresh?.carry && pass ? carryOn({ wsUrl: collaboratorDetails.wsUrl, room: fresh.carry, from: pass, to: fresh.wsParams.token }) : null),
          again: async () => isGuest && letInAgain({ slateId: slateBase.options.id, ...own }),
        })
        liveRoom.current = collaboratorDetails.wsParams?.token ? id : null
        // The server says at once when what this person may do here changes (liveSeat.js): the live room asks for a new
        // token (view only, or none), and the page stops or starts editing.
        seatStop.current?.()
        seatStop.current = asEmbed || checkCopy.current ? null : followSeat(fromHere({ ...asVisitor, shareId: slateBase.shareId, routeKey: id }), (role) => {
          const live = slate.current?.v2?.collab
          const held = live?.getRole?.() ?? null
          if (collaboratorDetails.wsParams && held && (role === 'none' || role !== held)) live.accessChanged?.()?.catch?.(() => { /* the engine asks again before its token runs out */ })
          seatSays(id, role)
        })
        const userBaseData = {
          websocketUrl: collaboratorDetails.wsUrl,
          // (a page that lacks notes never joins, whatever this person may do by now)
          websocketParams: checkCopy.current ? null : collaboratorDetails.wsParams,
          // 'read' or 'write': what the relay lets this socket do in the room.
          websocketRole: collaboratorDetails.relayRole ?? null,
          // A new room token for this slate, the access check run again: the engine asks before
          // its token runs out and when the relay refuses it. Resolves { token, exp } or null.
          refreshWebsocketParams: async () => {
            staysLive(slate.current?.v2?.collab)
            if (checkCopy.current) return null
            const fresh = await nextToken()
            if (fresh?.token) liveRoom.current = id
            return fresh
          },
          ...collaborator.current,
          x: 0,
          y: 0,
        }

        return userBaseData
      },
      onConfirmRequested: async (title, msg, cb) => {
        const res = await confirmService.show({
          theme,
          title,
          message: msg,
          actionItems: [
            { label: 'Cancel', return: false },
            { label: 'OK', return: true },
          ],
        })
        cb(res)
      },
      onTakeSnapshot: async (opts) => {
        // An undo still being drawn as the canvas closes, or as the slate is drawn again, ends on a slate without its notes.
        if (settledWriter.current !== settled || takenDown(slate.current)) return
        // A workshop slate's history is its workshop's revisions; version history is not offered there.
        if (slate.current?.creativeKind === 'workshop') return
        await Meteor.callAsync(CONSTANTS.methods.slates.createSnapshot, {
          slateId: opts.slateId,
          snapshot: opts.snapshot,
        })
      },
      // A comment's text is edited in the comments drawer. Any other note asked for this
      // (a picture or a locked note, which are not edited on the canvas) is selected, so its
      // style bar is there.
      onTextPaneRequested: (node) => {
        setExtensionsDrawerOpened(false)
        setSlateDrawerOpen(false)
        if (node.options.isComment) openComments(node)
        else slate.current?.v2?.selectNodes?.([node.v2 ?? node])
      },
      onSelectionFrame: (frame) => setSelectionFrame(frame),
      // Inside a group (a double-click, a slow second click or Enter on it): the bar's chip names it, with Exit.
      onGroupEntered: (groupId) => setEnteredGroup(groupId),
      // A YouTube, Vimeo or Loom address pasted or dropped on the canvas: a video note, its title
      // and poster looked up on the server (addMediaNote.js).
      onMediaRequested: (request) => {
        addMediaNote({
          slate: slate.current,
          request,
          lookup: (input) => Meteor.callAsync('media.lookup', input),
          notify: (text) => setMediaNotice({ key: Date.now(), text }),
        }).catch((error) => {
          // eslint-disable-next-line no-console
          console.error('Unable to add the video note', error)
          setMediaNotice({ key: Date.now(), text: 'The video note could not be added. Try pasting the link again.' })
        })
      },
      onLineToolChanged: (on) => setDrawingLine(Boolean(on)),
      onInkToolChanged: (tool) => {
        setInkTool(tool ? { ...tool } : null)
        if (tool) setDrawAsked(false)
      },
      onBase64ImageRequested: (imgUrl, docType, cb) => {
        async function get() {
          try {
            const results = await Meteor.callAsync(
              CONSTANTS.methods.utils.base64StringFromRemoteUrl,
              { type: docType, url: imgUrl }
            )
            cb(null, results)
          } catch (err) {
            cb(err)
          }
        }
        get()
      },
      isReadOnly: () => Boolean(accessLevel.current.isReadOnly || phoneViewRef.current),
      isCommentOnly: () => !phoneViewRef.current && Boolean(accessLevel.current.isCommentOnly),
      // A note's link to another slate opens it here, in this tab (SlateTrail.jsx); web links as before.
      onFollowLink: (link, event, node) => {
        // A chip that asks (welcome-ecosystem.mjs askLink: /new?say=…&ask=1): its words go to Ask Slatebox here, as a
        // starter does, and the conversation opens to show the preview. Where nobody may edit, it opens as a link.
        // The chip acts as a button: it is not left selected, with the style bar over the chips (askChipPress.mjs).
        const asked = askOfLink(link, linkOrigins(window.location.origin))
        if (asked && askChipRef.current) {
          releaseAskChip(node?.slate, node)
          return askChipRef.current(asked)
        }
        const to = slateLinkOf(link, linkOrigins(window.location.origin))
        if (!to || !openSlateRef.current || !trailOnRef.current) return followWebLink(link)
        openSlateRef.current(to.shareId, { event, noteId: node?.options?.id ?? null, fromEngine: true })
        return true
      },
      linkGlyph: link => (slateLinkOf(link, linkOrigins(window.location.origin)) ? '⧉' : null),
      linkLabel: (link) => {
        const asked = askOfLink(link, linkOrigins(window.location.origin))
        if (asked) return `Ask Slatebox: ${asked}`
        const to = slateLinkOf(link, linkOrigins(window.location.origin))
        if (!to) return 'Open link'
        const name = slateNamesRef.current.get(to.shareId)
        const st = slateStatusRef.current.get(to.shareId)
        if (st?.state === 'open' && name) return `Open slate: ${drillHint(st, name).replace(/ ›$/, '')}`
        return name ? `Open slate: ${name}` : 'Open slate'
      },
      // A note that opens another slate here is the top card of a pile (as deep as what is inside it), not a blue
      // dot; a web link's badge is a quieter outline (owner 2026-12-03: drill-ins and GitHub links looked alike).
      // Only where linked slates open here with the zoom (not in an embed), and never on a note that goes up.
      linkStack: (link) => {
        const to = trailOnRef.current && slateLinkOf(link, linkOrigins(window.location.origin))
        return to ? stackFor(to.shareId, slateStatusRef.current.get(to.shareId), slateTrailRef.current) : null
      },
      linkBadgeLook: link => (slateLinkOf(link, linkOrigins(window.location.origin)) ? 'solid' : 'outline'),
      linkHitRadius: () => (window.matchMedia?.('(pointer: coarse)').matches ? 22 : 12),
      // A note a recipe keeps is not moved, deleted or edited here (words, size, turn) until a person chooses
      // Stop updating in its bar; it still selects, copies, connects, takes comments and opens (owner 2026-12-03).
      // On a phone no note grows a line from its handles or turns (PHONE_NOTE_LIMITS): lines and turning are larger-screen tools
      // (Connect to… lifts it for its one plain line: phoneLineLifted).
      // The paper under other notes (a section's card, a frame, the page, artwork) shows no plug dots (group-edit.mjs).
      nodeCapabilities: (node) => {
        const maintained = maintainedRef.current.has(node?.options?.id ?? node?.id) ? MAINTAINED_NOTE : null
        return mergeNoteLimits(roleNoteLimits(node), onPhoneRef.current && !phoneLineLifted.current && PHONE_NOTE_LIMITS, maintained)
      },
      // A click on such a note that drills to another slate here opens it (a part's "10 containers ›"), as
      // the nested-slate trail does; Shift or Cmd/Ctrl still select it (drill-links.mjs opensOnClick).
      // An ask chip answers one click too (Shift or Cmd/Ctrl still select it to move or restyle it).
      followLinkOnClick: (node, link) => askChipClick(link) || (Boolean(trailOnRef.current) && opensOnClick({
        text: node?.options?.text, link, kept: maintainedRef.current.has(node?.options?.id ?? node?.id), origin: window.location.origin,
      })),
    }

    // Destroy any prior slate before creating a new one (a canvas switch that re-runs
    // loadSlate without a full Canvas unmount) — otherwise the old Slate leaks in
    // window.__slateboxInstances with its GLOBAL keyboard listeners, ResizeObserver, and
    // timers still live (they accumulate across navigations). destroy() is a no-op the
    // first time (slate.current is null) and best-effort/idempotent thereafter.
    slate.current?.destroy?.()
    // The new slate starts outside any group: a chip left from the old one would offer an Exit that does nothing.
    setEnteredGroup(null)

    loadedRevision.current = Number.isInteger(sBase.revision) ? sBase.revision : 0
    // Every change, this page's and other people's, also tells which notes go and come back (came-back.mjs).
    const cameBack = followNotes((sBase.nodes ?? []).map((note) => note?.options?.id).filter(Boolean))
    const draw = () => createSlate(
      sBase,
      hearing(events, cameBack.heard),
      isNew,
      isGuest,
      currentAIContext,
      { offline, reads: Boolean(asEmbed || accessLevel.current.isReadOnly || accessLevel.current.isCommentOnly), embed: Boolean(asEmbed) }
    )
    // Drawing that never ends is said too, with Try again (a slate just made here has its own, shorter limit: prep).
    slate.current = wasMadeHere(id) ? await draw()
      : await startWait('draw', draw, { limitMs: DATA_MS, recover: null, gone: () => settledWriter.current !== settled, onStalled: () => setOpenStalled(true) })

    followSlate(slate.current, cameBack)
    if (!asEmbed) followDrawing(id, slate.current, type => viewEvents.has(type))
    slate.current.nativeConversationRevision = sBase.nativeConversationRevision ?? 0
    // (saveSlateLite.js refuses such a page's save, whatever asks for one)
    slate.current.lacksNotes = Boolean(checkCopy.current)
    slate.current.creativeKind = sBase.creative?.model?.kind
    // A first-run slate (methods/first-slate.js): the toolbar's one-time Share label reads it.
    slate.current.firstRun = sBase.options?.firstRun ?? null
    // A slate an outside agent made for this person (agent-made.mjs): its name, for "Made by <agent> for you"
    const agentMade = agentMadeFor(sBase, Meteor.userId())
    slate.current.madeByAgent = agentMade
    // When the stored slate was made (ms; 0 for a new one): the guest save card asks a guest back on an earlier visit's slate
    slate.current.createdAt = isNew ? 0 : madeAt(sBase.created)
    slate.current.workshopTitled = workshopNamesSlate(sBase)
    setFactsHere(slateCarriesFacts(sBase))
    setNativeBoard({...sBase, routeKey:id, boardIds:slateBoards(sBase).map(board=>board.id), canConverse:mayConverse(sBase, isNew)})
    // A workshop's conversation starts open beside a wide canvas. On a phone the canvas keeps
    // the screen until the person asks, except for a map nobody has changed yet: that one is
    // authored through the conversation.
    const authored = firstBoard(sBase)?.model.workshop ?? null
    // Closed by the person before a reload, it stays closed (ask-closed.mjs); a link to a card that waits in it opens it all the same.
    const closedBefore = askWasClosed(id) && !isNew && !searchparams.get('card')
    const openConversation = closedBefore ? false : authored ? window.innerWidth >= 1000 || Boolean(authored.lanes?.[0]?.station && !sBase.creative.revision) || Boolean(sBase.options?.firstRun && !sBase.creative.revision)
      : !sBase.creative && Boolean(isNew || (sBase.options?.creationBrief && !agentMade) || sBase.nativeConversationRevision || !(sBase.nodes||[]).length || (sBase.options?.made && window.innerWidth >= 1000) || sBase.options?.firstRun?.welcome)
    // (a start conversation's slate, firstSlate.open, carries creationBrief: Ask Slatebox opens beside it at every width)
    // A phone's view mode opens clean: Ask Slatebox waits under the canvas until it is asked for. Editing on a phone,
    // it opens by itself only for a slate that starts as a conversation (a start talk, the agent building from
    // someone's words); a slate that is already built gets the screen (2026-12-03).
    // A launch-day welcome (Show HN, Product Hunt) opens it too, on its first arrival, so the hello is seen on a phone
    // (phoneOpensWelcome, arrival-friction-2).
    // An agent's slate (agentMade) is already drawn: its brief is the agent's words, not the person's, so Ask Slatebox
    // waits closed and "Bring a teammate" says who made it (agent-slates-opened 2026-12-13).
    const phoneOpensConversation = Boolean(sBase.options?.startTalk?.state === 'talk' || (sBase.options?.creationBrief && !agentMade) || phoneOpensWelcome(sBase)) || handsOver(handedLast.current)
    const openConversationNow = openConversation && !phoneViewRef.current && (!onPhoneRef.current || phoneOpensConversation)
    pendingConversationFit.current = openConversationNow && !sBase.creative ? slate.current : null
    setNativeChatOpen(openConversationNow)
    askSettled.current = id
    // Opened by the slate itself: its button opens it, not closes it, until it is in sight (conversation-toggle.mjs).
    setConversationArrival(openConversationNow ? { shownAt: null } : null)
    // back from signing in with words typed before it: they wait in the box (SignInToAsk.jsx)
    // (and the next message, begun on the start page while this slate was made: shellHandover.mjs)
    // (and the words of a link, never in place of what somebody wrote here before they signed in)
    const said = asEmbed || linkRead.current === id ? '' : wordsOfLink(searchParamsRef.current)
    linkRead.current = id
    if (said && !hasAskDraft(id)) { keepLinkWords(id, said); setLinkFilled({ id }) }
    if (hasAskDraft(id) || nextWords()) setNativeChatOpen(true)
    setCreativeKind(slate.current.creativeKind || null)

    // for outside access
    window.slate = slate.current
    window.slate.pngLinkSync = async ({ slateId }) => {
      const base64 = await slatePng(window.slate, { base64: true })
      const res = await Meteor.callAsync(
        CONSTANTS.methods.utils.getCloudLink,
        slateId,
        base64
      )
      return res
    }

    // ensure the neural thinking background color is set
    setSlateBackgroundColor(
      slate.current.options.containerStyle.backgroundColor
    )

    // set slate name and always attach shareId, userId and orgId to the dispatched slate
    slate.current.shareId = sBase.shareId
    if (isNew && !asEmbed && Meteor.userId() && Meteor.userId()===sBase.userId) {
      // "Add a slate" in a project: this save makes the slate, so it files it there (createSlate.js)
      const made = { routeKey: id, userId: sBase.userId, orgId: sBase.orgId, slate: slate.current }
      firstSave.current = async () => {
        const projectId = slate.current.newSlateProjectId
        try {
          await saveSlateLite({ ...made, ...(projectId && { projectId }) })
        } catch (error) {
          // the project takes no slates from this person: the slate is made in My slates, and they are told
          if (!projectId || !refusalOf(error)) throw error
          slate.current.newSlateProjectId = null
          await saveSlateLite(made)
          setGlobalMessage(placedHereNotice())
        }
      }
      // one that fails is said and tried again (offlineCanvas.js); the canvas is there to work on meanwhile
      await firstSave.current().catch((error) => unsavedFailed(id, error))
    }
    slate.current.userId = sBase.userId
    slate.current.orgId = sBase.orgId
    // What the server holds, as this page drew it: its saves send what changes from here (a page whose
    // relay drops then saves only its own edits). A slate this page just made has saved itself above.
    if (!slate.current.saveBase && !isNew) rememberSaveBase(slate.current, undefined, sBase.revision)

    contextuallySetSlate(slate.current)

    // setSlate(cloneDeep(slate.current))
    // needs to happeen after the clone above because of a max callstack error
    // await slate.current.collab.init()
    setHuddleEnabled(false) // slate.current.options.huddleEnabled
    setHuddleType(slate.current.options.huddleType)
    // }
    setSlateName(slate.current?.options?.name)
    setSlatePrivacy(keepEqual(savedPrivacy || {
      isPublic: slate.current?.options?.isPublic,
      isUnlisted: slate.current?.options?.isUnlisted,
      isPrivate: slate.current?.options?.isPrivate,
    }))

    if (slate.current?.options.ai) {
      setAIContext({
        ...slate.current?.options.ai,
      })
    }

    // flushSync(() => {
    //   setAIContext({
    //     ...slate.current?.options.ai,
    //   })
    //   console.log('set ai context onload', currentAIContext)
    // })

    return true
  } // loadSlate

  // useEffect(() => {
  //   if (slate.current?.options.ai?.aid) {
  //     flushSync(() => {
  //       setAIContext({
  //         ...slate.current?.options.ai,
  //       })
  //       console.log('set ai context onload', currentAIContext)
  //     })

  //     // setLocalAIContext({
  //     //   ...slate.current?.options.ai,
  //     // })
  //   }
  // }, [slate.current])

  // A note added from the tool dock (or "+ Add") is selected, so its style bar is there; text
  // is typed straight into a new text note.
  const handleNodeCreated = (node, shape) => {
    if (node.options.isComment) {
      openComments(node)
      return
    }
    const v2 = slate.current?.v2
    const added = node.v2 ?? node
    Promise.resolve(added?.ready).then(() => {
      v2?.selectNodes?.([added])
      if (shape?.key === 'addText') added.editor?.startInline?.({ fresh: true })
    })
  }

  useTracker(() => {
    if (slate.current) {
      const slateId = slate.current.options.id
      Meteor.subscribe(CONSTANTS.publications.comments, withProjectKey({ slateId }), { onStop: () => { commentsStopped.current(slateId) } })
      // Count comments per target node (resolved vs unresolved) and badge each commented note without touching its text
      // (comment-badges.mjs: the badge is the engine node's, never the v1 wrapper's).
      const comments = slateComments()
      badgeNotes(slate.current.nodes.allNodes, comments)
      undoTalk.know(slate.current.nodes.allNodes, comments)
    }
  })

  const onSlateUpdate = (pkg) => {
    const ppkg = pkg
    // invoke updates the local slate

    slate.current?.collab.invoke(ppkg)

    // always attach the instanceId
    // console.log("collab id is ", collaborator.current?.instanceId);
    ppkg.instanceId = collaborator.current?.instanceId
    // ppkg.shareId = slate?.shareId;

    // send updates any remote slates
    slate.current?.collab.send(ppkg)
  }

  // A slate this person may not open, on arrival or because access was taken away while it
  // was open: leave the page, so nothing of the slate stays on screen, and say why.
  // Changes this person made here offline and can no longer save: they are told, and can download them.
  // Answers whether they were told. Signed in, leaveWithoutAccess then shows no dialog: a dialog hides the rest of the
  // page from assistive technology and clicks, so the notice's Download could not be pressed, and OK closes the notice.
  async function tellUnsavedGone() {
    const unsaved = asEmbed ? [] : await keptForGone(id)
    if (unsaved.length) setGlobalMessage(unsavedNotice('refused', { key: id, entries: unsaved, why: 'gone', ...noticeWays }))
    return unsaved.length > 0
  }
  // Signed out (or a guest), signing in comes back here (noAccessFor: an agent's link opened in another browser).
  async function leaveWithoutAccess() {
    settleName(id, null)
    if (waitsForReport(leaveWithoutAccess)) return
    if (!leaves.current(id)) return
    const keptHere = tellUnsavedGone()
    // by its id (the account's row can arrive a moment after the login): a guest's row says isAnonymous
    const told = noAccessFor({ signedIn: Boolean(Meteor.userId() && !Meteor.user()?.isAnonymous), shareId: id })
    // a comment typed here and not posted: its words are shown, as the drawer that held them goes with the page
    const unposted = draftsOn({ userId: Meteor.userId(), slateId: slate.current?.options?.id })
    history(told.place)
    if (told.action === 'OK' && await keptHere) return // (tellUnsavedGone)
    // a slate of a team they were in: the server says so to them only; no answer in a moment, and the usual words stand
    let waits = null
    if (told.action === 'OK') {
      const inTime = (asked) => Promise.race([asked.catch(() => null), new Promise((done) => { setTimeout(done, 3000, null) })])
      const [teamName, waiting] = await Promise.all([inTime(Meteor.callAsync('teams.formerOf', id)), inTime(Meteor.callAsync('projects.waitsFor', { shareId: id }))])
      waits = waiting
      if (waits) Object.assign(told, confirmToOpen(waits.address))
      else if (teamName) told.message = formerTeamMessage(teamName)
    }
    // answers to this slate's quiz that wait here have nowhere to go now
    if (told.action === 'OK' && !waits && dropAnswers({ storage: browserStorage('localStorage'), userId: Meteor.userId(), shareId: id })) told.message = `${told.message} ${NOT_SAVED_GONE}`
    const pressed = await confirmService.show({
      theme,
      title: told.title,
      message: withUnposted(told.message, unposted),
      actionItems: [...(waits ? [{ label: 'Not now', return: false }] : []), { label: told.action, return: true }],
    })
    if (!waits || pressed !== true) return
    const sent = await Meteor.callAsync(CONSTANTS.methods.users.sendVerification).catch((error) => ({ why: error?.reason }))
    if (sent?.sent) rememberLoginReturn(globalThis.localStorage, `/canvas/${id}`, Date.now(), waits.address)
    setGlobalMessage({ visible: true, severity: sent?.sent ? 'success' : 'error', autoHide: 12000, text: sent?.sent ? `Sent. Open the link in the email to ${waits.address}.` : sent?.why || VERIFY_WORDS.noMail })
  }

  // the last slate's answer does not stand for the next one
  useEffect(() => () => outsideAppsTold(null), [id])

  // What this person may have of the slate, as the server says now
  const openNow = async (standsOn) => {
    const answer = await Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id, page: pageName.current, ...(standsOn !== undefined && { standsOn }) }))
    if (!asEmbed) wordsWent(id, answer?.wordsGone)
    return answer
  }

  // reported, and closed until somebody has looked at it (server/slate-reports): its page says so
  function leaveForChecking() {
    settleName(id, null)
    if (waitsForReport(leaveForChecking)) return
    if (leaves.current(id)) history(checkingPath)
  }

  const mayManageNow = () => Boolean(
    Meteor.userId() &&
      !phoneViewRef.current &&
      !accessLevel.current.isReadOnly &&
      !accessLevel.current.isCommentOnly
  )
  useEffect(() => {
    let active = true
    // Opened once: from the server, or (with no connection) from the copy kept on this device.
    let started = false
    // Each wait until the slate is drawn has a limit (start-wait.mjs); past it, Try again shows while it goes on. A slate
    // this page just made (/new) is small: it is asked for again by itself first. Any other may be a large download: it is
    // asked for again when nothing is on its way (largeSlate.js). Nothing is drawn yet, so nobody has written here.
    const told = { gone: () => !active, onStalled: () => setOpenStalled(true) }
    const opening = { ...told, ...(!wasMadeHere(id) && LARGE_SLATE) }
    const once = { ...told, limitMs: DATA_MS, recover: null }
    async function prep() {
      let isNew = false
      let slateBase = null
      askedAt.current = Date.now()
      let getSlate = await startWait('open', () => openNow(), opening)
      if (!active) return
      // (a guest who just signed in: their slate may have been asked for before it was the account's)
      getSlate = await startWait('open', () => onceHandedOver(askedAt.current, getSlate, openNow), opening)
      if (!active) return
      setOpenStalled(false)
      settleName(id, getSlate)
      outsideSearchTold(id, getSlate)
      outsideAppsTold(getSlate)
      // Edits made here while offline and not saved yet are saved first, as this person's changes on the
      // slate as it is stored now (others' work made meanwhile stays), then the slate is read again. When they cannot be
      // saved yet they are drawn on it, and the page goes on trying (saveUnsaved, below).
      let drawOn = null
      checkCopy.current = getSlate?.checkCopy ? { had: new Set(getSlate.slateBase.nodes?.map((node) => node?.options?.id)) } : null
      setCopyMayEdit(Boolean(getSlate?.checkCopy?.mayEdit))
      setGuestAnswers(getSlate?.guestAnswers === true)
      // (what waits here for this slate is saved when it is opened to be edited, never through a page that lacks notes)
      if (getSlate?.slateBase && !asEmbed && !checkCopy.current) {
        const kept = await startWait('open', () => sendKept(id, getSlate.slateBase.nativeConversationRevision, {
          opened: getSlate, open: () => Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id, page: pageName.current })),
        }), once)
        if (!active) return
        if (kept.sent) {
          getSlate = await startWait('open', () => Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id, page: pageName.current })), opening)
          if (!active) return
        } else if (kept.answer) getSlate = kept.answer
        setOpenStalled(false)
        drawOn = kept.waiting ?? null
        if (kept.restored) keptOffers(id, kept.restored, noticeWays).forEach(setGlobalMessage)
        if (kept.refused) setGlobalMessage(unsavedNotice('refused', { key: id, entries: kept.entries, why: kept.refused, ...noticeWays }))
      }
      openingNote.current = getSlate?.opening ?? null
      accessLevel.current = {}
      // A slate in the trash keeps its address: whoever may restore it is sent to the Trash page.
      if (getSlate?.inTrash) {
        const changesWait = !asEmbed && await waitsHere(id)
        history('/trash', { replace: true })
        await confirmService.show({
          theme,
          title: 'This slate is in the trash',
          message: `${getSlate.name || 'This slate'} was deleted. Restore it here to open it again.${changesWait ? ' Changes you made to it offline are kept in this browser, and are saved when you open it.' : ''}`,
          actionItems: [{ label: 'OK', return: true }],
        })
        return
      }
      // An embed starts no slate: an address with none says what one that is not this person's says, so neither tells which.
      if (asEmbed && getSlate?.exists === false) { await leaveWithoutAccess(); return }
      // Reported, and closed until somebody has looked at it (server/slate-reports): its page says so.
      if (getSlate?.checking) {
        settleName(id, null)
        if (!asEmbed) tellUnsavedGone()
        history(checkingPath, { replace: true })
        return
      }
      if (getSlate?.exists === false) {
        // A slate made here (/new, a blank slate) opens editing on a phone too, with the simple tools (phoneView.mjs).
        if (onPhoneRef.current) { setPhoneEditing(true); phoneViewRef.current = false }
        isNew = true
        // (an address whose slate went before deleted slates were recorded can be free again: what waited for that one
        // is not this one's. One deleted for good since stays deleted: slates.open answers null, leaveWithoutAccess)
        tellUnsavedGone()
        slateBase = {
          name: 'Untitled slate',
          userId: Meteor.userId(),
          shareId: id,
          options: {
            id: getSlate.id,
          },
        }
        if (Meteor.user().orgId) {
          slateBase.orgId = Meteor.user().orgId
        }
      } else if (getSlate?.accessLevel) {
        slateBase = getSlate.slateBase
        slateOrgId.current = getSlate.slateBase.orgId
        // Your own slate opens editing on a phone too, unless Done was tapped on it in this tab (phoneStartsEditing).
        if (onPhoneRef.current && slateBase?.userId && slateBase.userId === Meteor.userId() &&
          phoneStartsEditing({ storage: sessionStore(), shareId: id, owner: true })) { setPhoneEditing(true); phoneViewRef.current = false }
        accessLevel.current = {
          isReadOnly:
            getSlate.accessLevel === CONSTANTS.slateAccessPermissions.read.id,
          isCommentOnly:
            getSlate.accessLevel ===
            CONSTANTS.slateAccessPermissions.comment.id,
          isEditable:
            getSlate.accessLevel === CONSTANTS.slateAccessPermissions.edit.id,
          accountMayComment: Boolean(getSlate.accountMayComment),
        }
      }
      accessLevel.current.isMU = getSlate?.isMU
      accessLevel.current.inProject = Boolean(getSlate?.inProject)
      commentsHidden.current = Boolean(getSlate?.commentsHidden)
      grantedReadOnly.current = Boolean(accessLevel.current.isReadOnly)
      // A workshop slate is read-only for a visitor until they have joined.
      if (slateBase?.creative?.model?.kind === 'workshop' && !Meteor.userId()) accessLevel.current.isReadOnly = true
      if (!slateBase) {
        // A protected invitation link (a password, or an end date that passed): its gate, with
        // nothing of the slate (server/link-protection).
        const gate = id && await startWait('open', () => Meteor.callAsync(CONSTANTS.methods.slateAccess.linkGate, id), once).catch(() => null)
        if (!active) return
        setOpenStalled(false)
        if (gate?.gate) {
          history(`/link/${encodeURIComponent(id)}`, { replace: true })
          return
        }
        await leaveWithoutAccess()
        return
      }
      setCanManageSlate(mayManageNow())
      const requiresTracking =
        !Meteor.user() ||
        (!isNew && Meteor.user() && Meteor.user().orgId !== slateBase.orgId)

      setPlainCards(cardsPredateLook(slateBase))
      // Kept on this device as the server holds it, so it opens offline next time (offline-slates.mjs says which).
      if (!checkCopy.current) rememberLoaded({ key: id, slateBase, accessLevel: accessLevel.current, requiresTracking, asEmbed, isNew })
      storedNotes.current = isNew ? null : handedOver(slateBase)
      if (drawOn && !isNew) {
        const waiting = drawWaiting(id, slateBase, drawOn)
        await loadSlate(waiting.slateBase, isNew, requiresTracking)
        // Its next save sends them: measured from what the server holds, not from what was drawn.
        if (active && slate.current) slate.current.saveBase = waiting.base(slate.current.saveBase)
        if (active) unsavedDrawn(id, slate.current, waiting.slateBase, waiting.names)
      } else {
        // (any other slate's drawing has its limit in loadSlate)
        if (wasMadeHere(id)) await startWait('draw', () => loadSlate(slateBase, isNew, requiresTracking), opening)
        else await loadSlate(slateBase, isNew, requiresTracking)
        if (active && !asEmbed && !checkCopy.current) unsavedDrawn(id, slate.current, slateBase)
      }
      if (active && !isNew && !checkCopy.current) followRoom()
      if (active && !asEmbed && !checkCopy.current) shownRestores(askPutBack, () => !active)
    } // prep

    // The guest a project's link makes came after the slate had opened for viewing: what they may do now, without a reload.
    // The page stays as it is (what they typed, what is selected); the live room asks for its new token itself (followSeat).
    async function rightsArrived() {
      const now = await Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id }))
      if (!active || !slate.current || !now?.accessLevel) return
      const { edit, comment } = CONSTANTS.slateAccessPermissions
      if (checkCopy.current) { setCopyMayEdit(now.checkCopy ? Boolean(now.checkCopy.mayEdit) : now.accessLevel === edit.id); return }
      const isEditable = now.accessLevel === edit.id
      const isCommentOnly = now.accessLevel === comment.id
      Object.assign(accessLevel.current, { isEditable, isCommentOnly, isReadOnly: !isEditable && !isCommentOnly, accountMayComment: Boolean(now.accountMayComment) })
      grantedReadOnly.current = accessLevel.current.isReadOnly
      commentsHidden.current = Boolean(now.commentsHidden)
      setCanManageSlate(mayManageNow())
      setCommentDrawer((was) => (was.open ? { ...was, ...commentRights(now) } : was))
      setArrival((was) => was && { ...was, line: sharedWelcomeLine({ verb: isEditable ? 'full' : isCommentOnly ? 'comment-only' : 'read-only', owner: was.owner }) })
      setNativeBoard((board) => board && { ...board, canConverse: mayConverse(board) })
      setBarTick((t) => t + 1)
    }

    // What the live room holds from before an agent's edit is not what this page goes on with (roomCheck.mjs).
    function followRoom() {
      stopRoomWatch.current?.()
      if (slate.current) stopRoomWatch.current = watchRoom(id, slate.current, (roomSays, since) => Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id, roomSays, ...(since && { since }) })),
        () => Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id })))
    }

    // No connection: the slate opens from the copy kept on this device, if there is one. Sharing and
    // settings wait for the server; edits are kept here and saved when the connection is back.
    async function prepKept() {
      const kept = await openKept(id)
      if (!active || started || !kept || Meteor.status().connected) return
      // (the autorun below sees it started and stops)
      started = true
      accountHere()
      accessLevel.current = { isEditable: kept.access === 'edit', isCommentOnly: kept.access === 'comment', isReadOnly: kept.access === 'read' }
      grantedReadOnly.current = kept.access === 'read'
      setCanManageSlate(false)
      setPlainCards(cardsPredateLook(kept.slateBase))
      storedNotes.current = null
      openingNote.current = null
      askedAt.current = 0
      await loadSlate(kept.slateBase, false, false, true)
      // Its next save sends what changed since the server last held it, not since this copy, nor what the page filled in.
      if (active && slate.current) slate.current.saveBase = kept.base(slate.current.saveBase)
      if (active) followRoom()
      if (active) unsavedDrawn(id, slate.current, kept.slateBase, kept.takes)
    }

    // A private deep link can mount before the stored account has resumed on DDP.
    let accountHere
    const account = new Promise((resolve) => { accountHere = resolve })
    const ready = Tracker.autorun(computation => {
      if (started) { computation.stop(); return }
      if (!Meteor.status().connected || Meteor.loggingIn() || (Meteor.userId() && !Meteor.user())) return
      computation.stop()
      started = true
      accountHere()
      // Someone with no account at a slate's address that carries a project link's key (copied from the address bar) becomes
      // a guest there, as at the project's own address (SBRoutes ProjectRoute). When none can be made they view it as before.
      const byLink = guestByLink({ embed: asEmbed, userId: Meteor.userId(), mayStartGuest, projectKey: projectKeyRef.current })
      const open = async () => (active ? prep() : undefined)
      ;(byLink ? openWithGuest({ make: () => createAnonymousUser(), open, late: rightsArrived }) : open()).catch((error) => {
        // (refused, or it broke before the slate was drawn: the loader would stay forever)
        console.error('could not open the slate', error) // eslint-disable-line no-console
        const refused = error?.error !== 500 && error?.reason
        if (active) setOpenStalled(refused || 'Could not open this slate. Try again.')
        if (refused) settleName(id, null) // (the name this device painted goes with the refusal)
      })
    })
    startWait('account', () => account, { gone: () => !active, onStalled: () => setOpenStalled(true) }).then(() => { if (active) setOpenStalled(false) })
    const offlineOpen = asEmbed ? null : setTimeout(() => { if (!started && !Meteor.status().connected) prepKept() },
      navigator.onLine === false ? 0 : OPEN_KEPT_AFTER_MS)

    return () => {
      active = false
      stopRoomWatch.current?.()
      ready.stop()
      clearTimeout(offlineOpen)
    }
  }, [])
  // The app's frame takes the canvas's shape (no page padding, the canvas's toolbar: Main.jsx reads onCanvas) before the
  // canvas page is first painted: a layout effect, so no frame shows the canvas page in the padded frame and then moves it
  // (a layout shift of the whole page, 0.036 on a phone, once anything delayed the passive effects past a paint).
  React.useLayoutEffect(() => {
    if (asEmbed) setEmbeddedSlate(true)
    setOnCanvas(true)
    return () => setOnCanvas(false)
  }, [])
  // The canvas closes (Back): a note's or a card's box open for writing on it closes first, as on a click beside it, while it is still
  // on the page. Its words are then in what is sent before the slate is taken down (flushLeave); a phone's Edit text sheet does it itself.
  React.useLayoutEffect(() => () => closeTextBox(document), [])

  // While the server cannot be reached, what this page holds is kept on this device (offlineCanvas.js).
  useEffect(() => (asEmbed ? undefined : keepWhileOffline(id, () => (checkCopy.current ? null : slate.current))), [id])
  // What did not reach the server is saved as soon as it can be, for as long as the page is open.
  // what they had selected comes back with their right to edit (onBack)
  const selection = React.useRef(keptSelection())
  const noticeWays = { list: ReplacedList, show: (notice) => setGlobalMessage(placed(notice)), open: (shareId) => history(`/canvas/${shareId}`) }
  // Which restored version this browser has shown of the slate; one put back while it was not open is said (restoredAway.mjs).
  const shownRestores = async (ask = null, gone = undefined) => {
    const about = { storage: browserStorage('localStorage'), person: Meteor.userId(), slateId: id, marker: (slate.current?.v2 ?? slate.current)?.options?.collabBaseline }
    const { restoredAway, showsRestore } = await import('../../api/client/restoredAway.mjs')
    if (!ask) { showsRestore(about.storage, about.person, about.slateId, about.marker); return }
    await restoredAway({ ...about, ask, gone, mayEdit: Boolean(accessLevel.current?.isEditable), show: (notice) => {
      let up = false
      setGlobalMessage((shown) => { up = !shown?.visible; return up ? notice : shown })
      return up
    } }).catch(() => {}) // (not known now: the next opening asks again)
  }
  const askPutBack = (putBackSince) => Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id, putBackSince }))
  const saveMine = async () => {
    if (!slate.current.saveBase && firstSave.current) { await firstSave.current(); rememberSaved(id, slate.current); return }
    await saveSlateLite({ projectKey: projectKeyRef.current, hasLocalEdit: true, routeKey: id, type: null, slate: slate.current,
      ...visitor.current })
    rememberSaved(id, slate.current)
  }
  useEffect(() => (asEmbed ? undefined : saveUnsaved(id, {
    getSlate: () => slate.current,
    save: saveMine,
    look: async (standsOn) => { const since = Date.now(), ask = () => openNow(standsOn); return onceHandedOver(since, await ask(), ask) },
    askGone: (answered = true) => Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id, wordsGone: answered })),
    mayWrite: () => !checkCopy.current && !accessLevel.current?.isReadOnly && !accessLevel.current?.isCommentOnly,
    // (`on`: this opening of the slate, whose words a later one does not settle)
    tell: ((on) => (what, entries, more) => setGlobalMessage(placed(unsavedNotice(what, { key: id, on, entries, ...more, ...noticeWays }))))(`${id} ${Date.now()}`),
    // someone who only viewed or commented: the server opens nothing for them now (or it is in the trash, or being checked)
    onGone: (now) => {
      setHuddleEnabled(false)
      leavePageCall({ tell: (callId) => Meteor.callAsync(CONSTANTS.methods.daily.leave, { callId }), release: true })
      if (now?.checking) { leaveForChecking(); return }
      if (now?.inTrash) {
        settleName(id, null)
        if (!leaves.current(id)) return
        history('/trash')
        return
      }
      leaveWithoutAccess()
    },
    // no right to edit any more: view only (or comments only) from here, as it would open now. `now` null (or its
    // place in the trash): the slate is not theirs to open, and the page leaves it, as it would have on arrival (what they were told stays up).
    onLost: (now) => {
      if (now === null || now?.inTrash || now?.checking) {
        // out of the slate's call first, before the page moves on (the server's minute check stays the one that counts)
        setHuddleEnabled(false)
        leavePageCall({ tell: (callId) => Meteor.callAsync(CONSTANTS.methods.daily.leave, { callId }), release: true })
        settleName(id, null)
        const leave = () => {
          if (!leaves.current(id)) return
          if (now) { history(now.checking ? checkingPath : '/trash'); return }
          history(noAccessFor({ signedIn: Boolean(Meteor.userId() && !Meteor.user()?.isAnonymous), shareId: id }).place)
        }
        if (!waitsForReport(leave)) leave()
        return
      }
      const comments = now?.accessLevel === CONSTANTS.slateAccessPermissions.comment.id
      Object.assign(accessLevel.current, { isEditable: false, isCommentOnly: comments, isReadOnly: !comments })
      grantedReadOnly.current = !comments
      selection.current.take(slate.current?.v2)
      setCommentDrawer((was) => (was.open ? { ...was, ...commentRights(now) } : was))
      slate.current?.v2?.clearSelection?.()
      setNativeBoard((board) => board && { ...board, canConverse: false })
    },
    // opened to look at or comment on, by the slate's own sharing (a workshop's visitor joins its board instead; a check
    // step's page holds the learner's own board and is never drawn from the slate)
    mayReturn: () => !checkCopy.current && (grantedReadOnly.current || Boolean(accessLevel.current?.isCommentOnly)),
    // the slate as the server holds it, drawn over what the page has: the view stays where it is, undo starts from it
    redraw: async (stored) => {
      const engine = slate.current.v2 ?? slate.current
      selection.current.take(engine)
      await engine.loadJSON(JSON.stringify(stored), false, true)
      mirrorLoadedOptions(slate.current, engine)
    },
    // they may edit it, again or from now on: as the slate would open now (it was read again and drawn just before)
    onBack: (now, { first = false } = {}) => {
      if (checkCopy.current) { setCopyMayEdit(true); return }
      Object.assign(accessLevel.current, { isEditable: true, isCommentOnly: false, isReadOnly: false })
      grantedReadOnly.current = false
      selection.current.back(slate.current?.v2)
      setCommentDrawer((was) => (was.open ? { ...was, canComment: true, canEdit: true, commentsHidden: false } : was))
      // (a version put back while they could not edit)
      if (!first) shownRestores(askPutBack)
      if (first && slate.current?.options?.ai) setAIContext({ ...slate.current.options.ai })
      const stored = now?.slateBase
      const nativeConversationRevision = stored?.nativeConversationRevision ?? 0
      // (boards added meanwhile are drawn as when they arrive on an open page)
      if (stored?.creative) takeBoard({ origin: stored.options?.workshopOrigin ?? null, nativeConversationRevision, boardIds: slateBoards(stored).map((board) => board.id) })
      setNativeBoard((board) => board && { ...board, ...(stored && !stored.creative && { nativeConversationRevision }), ...(first && stored && { options: stored.options }), canConverse: mayConverse(board) })
    },
  })), [id])
  // After a disconnect, "All changes saved" also waits (a few seconds at most) for the slate's live
  // document to be back with the relay (connectionWatch.js).
  useEffect(() => setWaitingCheck(() => {
    try {
      const live = slate.current?.collab
      return typeof live?.isCollabConnected === 'function' && !live.isCollabConnected()
    } catch { return false }
  }), [id])
  // A network that lets the server through and not the slate's live connection: the page says it is not live. (An embed
  // shows the slate as it was opened, and has no room for a line.)
  useEffect(() => (asEmbed ? undefined : setLiveCheck(() => liveNow(slate.current?.v2?.collab, liveRoom.current === id))), [id])

  // The header asks whether this slate's room is up before it takes an empty list of people for "nobody else is here".
  const setSlateRoom = useSetAtom(slateRoom)
  useEffect(() => {
    setSlateRoom({ up: () => {
      const live = slate.current?.collab ?? slate.current?.v2?.collab
      return Boolean(live?.isCollabConnected?.() && live.synced !== false)
    } })
    return () => setSlateRoom({ up: () => false })
  }, [id])

  // hook for updating the slateName from outside the canvas -- via SlateSettings or Main
  useEffect(() => {
    if (slate.current) {
      if (
        getCurrentSlateName !== '' &&
        getCurrentSlateName !== slate.current.options.name
      ) {
        if (workshopTitled) {
          // The workshop's title is the slate's name. A new name is saved as the title, on the
          // workshop's revision, once the person stops typing.
          clearTimeout(renameTimer.current)
          renameTimer.current = setTimeout(() => workshopRef.current?.rename?.(getCurrentSlateName), 700)
        } else {
          onSlateUpdate({
            type: 'onSlateNameChanged',
            data: { name: getCurrentSlateName },
          })
          // what is drawn has it now; the page holds it too, or a file downloaded here would still be called by the old name
          slate.current.options.name = getCurrentSlateName
        }
      }
      if (
        getHuddleEnabled != null &&
        getHuddleEnabled !== slate.current.options.huddleEnabled
      ) {
        onSlateUpdate({
          type: 'onSlateHuddleChanged',
          data: { huddleEnabled: getHuddleEnabled, huddleType: getHuddleType },
        })
      }
    }
  }, [getCurrentSlateName, getHuddleEnabled, getHuddleType])

  useEffect(() => {
    if (asEmbed || slate.current?.options?.isEmbedded) {
      slate.current?.controller.scaleToFitAndCenter()
      if (asEmbed) {
        slate.current?.disable(null, null, true)
      }
      // if (accessLevel.current?.isReadOnly) {
      //   slate.current?.disable(null, null, true)
      // }
    }
  }, [slate.current])

  // hook to autoinvoke conversation
  useEffect(() => {
    async function initConvo() {
      if (getAutoInvokeConversation && slate.current) {
        const { entireAIContext, openChat } = await initAIConversation({
          slate: slate.current,
          intention: cloneDeep(getAutoInvokeConversation.intention),
          result: cloneDeep(getAutoInvokeConversation.result),
          aid: currentAIContext?.aid,
          showWelcome: true,
        })
        setAIContext(entireAIContext)
        if (openChat) setNativeChatOpen(true)
        setAutoInvokeConversation(null)
      }
    }
    initConvo()
  }, [slate.current, getAutoInvokeConversation])

  // // hook to ensure currentAIContext gets updated on Canvas.jsx when
  // // it is changed
  // useEffect(() => {
  //   console.log('currentAIContext is now', currentAIContext)
  // }, [currentAIContext])

  // nullify the aiContext on exit of the canvas
  // for conversations to ensure no carry-over
  useEffect(
    () => () => {
      if (
        currentAIContext?.isConversation ||
        Object.keys(currentAIContext ?? {}).filter((k) => k != null).length <= 1
      ) {
        setAIContext(null)
      }

      // stop transcription (if it is running)
      if (getHuddleEnabled) {
        dailyCall()?.stopTranscription()
      }

      setSlateBackgroundColor('#ffffff')

      // always disable the huddle
      setHuddleEnabled(false)

      setSlateAudioURL(null)

      // Reset outstanding AI requests
      setOutstandingAIRequests(false)

      // a change whose save still waits (500 ms after the last edit) goes now, before the slate is taken down
      if (slate.current) flushLeave(leaveKeyOf(slate.current))
      unwatchLeave.current?.()
      unwatchLeave.current = null
      seatStop.current?.()
      seatStop.current = null
      firstSave.current = null
      settledWriter.current?.dispose()
      settledWriter.current = null
      // always nullify and destroy collab on the currentSlate
      slate.current?.collab?.destroy()
      // full slate teardown on unmount — deregisters from window.__slateboxInstances,
      // unbinds GLOBAL keyboard listeners, disconnects the ResizeObserver, clears timers,
      // removes the SVG canvas. destroy()'s collab.disconnect is guarded, so the
      // double-call (collab torn down just above) is safe.
      slate.current?.destroy?.()
      slate.current = null
      // the next slate starts with nobody here: the engine only tells of people while it runs
      setCurrentCollaborators([])
      setSlate(null)
      setSlateName('')
    },
    []
  )

  const gstyle = embeddedSlate
    ? { height: '100%' }
    : { height: 'calc(100% - 64px)' }

  // A slate whose creative model is a workshop is an ordinary slate with the workshop drawn on
  // its canvas. The other creative kinds still fill the page with their own board. The chrome this turns on renders in
  // slices once the slate is drawn (useBoardLoaded.mjs: it was one 0.13 s task of a phone's main thread).
  const boardLoaded = useBoardLoaded(nativeBoard, id)
  // The slate itself is drawn (no wait for its chrome): the loading mark over the canvas goes with this, as it did before
  // the chrome was deferred, so it never sits over a drawn slate while the chrome renders.
  const boardDrawn = nativeBoard?.routeKey === id
  // A public slate's link arrives with its name painted by the server (server/first-load/canvas-shell.mjs): that page
  // gives way once the slate itself is drawn here (page-drawn.mjs), never on the app's header or its loading mark alone.
  useEffect(() => { if (boardLoaded) markPageDrawn() }, [boardLoaded])
  // The comments drawer's chunk, fetched once the browser is next idle after the slate is drawn (or when a thread opens).
  useEffect(() => boardLoaded ? whenIdle(window, () => { loadComments().catch(() => { /* fetched again when a thread opens */ }) }) : undefined, [boardLoaded])
  const workshopSlate = boardLoaded && creativeKind === 'workshop'
  // Fetched as soon as the slate is known to hold a board, so its conversation opens at once.
  useEffect(() => { if (workshopSlate) workshopTalk.load().catch(() => { /* Fetched again when the conversation opens. */ }) }, [workshopSlate])
  const overlayKind = creativeKind && creativeKind !== 'workshop'
  // Every board on the slate (boards S4a): its first ("main") and the further ones whose live records the
  // first board's subscription brings, in the order they were added.
  const furtherIds = useTracker(() => workshopSlate
    ? CreativeStates.find({ shareId: id, boardId: { $ne: 'main' } }, { fields: { boardId: 1 } }).map(record => record.boardId)
      .filter(boardId => typeof boardId === 'string').sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))).slice(0, MAX_BOARDS)
    : [], [workshopSlate, id])
  // Its first board was deleted and others are still there (slate-boards.mjs): the page speaks for the first of those (`lead`).
  const firstGone = useTracker(() => Boolean(workshopSlate && furtherIds.length && CreativeStates.findOne(boardsCounterRecordId(id), { fields: { _id: 1 } }) &&
    !CreativeStates.findOne(id, { fields: { _id: 1 } })), [workshopSlate, id, furtherIds.join()])
  // Each further board keeps its place here while it is on the slate: deleting one never draws another again.
  const slots = React.useRef([])
  slots.current = boardSlots(slots.current, furtherIds)
  const boardIds = workshopSlate ? ['main', ...slots.current] : []
  const workshopTitled = workshopSlate && !firstGone && workshopNamesSlate(nativeBoard)
  // One save queue for the page: the boards' saves go one after another, never racing each other.
  const saveQueue = React.useRef(Promise.resolve())
  const serial = React.useCallback(task => {
    const run = saveQueue.current.then(task, task)
    saveQueue.current = run.catch(() => {})
    return run
  }, [])
  // One view for the page: the board that frames it is the first, or the board last put in focus here.
  const framer = React.useMemo(() => {
    let last = null
    try { last = localStorage.getItem('slatebox:last-board:' + id) } catch { /* Storage is optional. */ }
    return last && boardIds.includes(last) && !(firstGone && last === 'main') ? last : firstGone ? furtherIds[0] : 'main'
  }, [id, boardIds.join(), firstGone])
  // The room every board keeps, by id: a board's notes put beside it go past the others.
  const rooms = React.useRef({})
  const avoidFor = React.useCallback(boardId => () => Object.entries(rooms.current).filter(([other, box]) => other !== boardId && box).map(([, box]) => box), [])
  const boardOptions = boardId => ({ engine: workshopSlate && boardId ? slate.current?.v2 : null, shareId: id, enabled: Boolean(workshopSlate && boardId),
    embedded: Boolean(asEmbed || checkCopy.current), guestAdmitted: guestEditLink === id, boardId: boardId ?? 'main', serial, avoid: avoidFor(boardId), frames: !asEmbed && boardId === framer, plainCards,
    // A builder slate of the shared library shows its board's rule controls at all times; any other, on a selected board.
    controls: nativeBoard?.library?.mode === 'build' ? 'always' : 'selected',
    // The slate's owner hosts its boards: a poll whose shares show to the host only shows them to them.
    host: Boolean(Meteor.userId() && Meteor.userId() === nativeBoard?.userId) })
  // Learn mode (?learn=<projectId>) and a knowledge check on this slate: a learner takes the check on its own board,
  // one question at a time, their chips theirs alone (on a course's check step, or when they cannot edit the slate).
  const learnMode = useLearnMode(asEmbed ? null : id)
  // the facilitation bars go under a course strip they would cover (a phone: the exercise strip under its private round)
  // The canvas's engine, for the check's delight effects (a ripple as a chip lands, a glow on a right answer).
  const getCheckEngine = React.useCallback(() => slate.current?.v2 ?? null, [])
  const checkOptions = { shareId: id, enabled: Boolean(workshopSlate && !asEmbed), engine: getCheckEngine, guestAnswers,
    // answered: the notes the board kept back come now, for this learner's page
    onSubmitted: () => {
      setChecksAnswered((n) => n + 1)
      if (!checkCopy.current || !slate.current) return
      Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id }))
        .then((now) => (now?.slateBase && checkCopy.current && slate.current ? drawReleased(slate.current, now.slateBase, checkCopy.current.had) : null))
        .catch((error) => console.warn('The notes of this check come when it is opened again.', error?.reason ?? error)) // eslint-disable-line no-console
    } }
  // (its slate's first board: where that was deleted, the first one still there, as the server reads it)
  const checkBoard = firstGone && learnMode.projectId ? furtherIds[0] : 'main'
  const checkTaking = useComponentTaking({ ...checkOptions, boardId: checkBoard, learnStepKind: learnMode.place?.step.kind ?? null, passMark: learnMode.place?.step.passMark ?? null })
  // The quizzes on its further boards, each taken for itself (a course's step is its slate's first board alone).
  const furtherChecks = useFurtherChecks(boardIds, { ...checkOptions, enabled: checkOptions.enabled && !learnMode.projectId })
  const checksTaken = [checkTaking, ...furtherChecks].filter((one) => one.taking)
  const workshop = useWorkshopOnCanvas({
    ...boardOptions('main'),
    check: checkBoard === 'main' ? checkTaking.check : null,
    engine: workshopSlate ? slate.current?.v2 : null, shareId: id, enabled: workshopSlate, embedded: Boolean(asEmbed || checkCopy.current),
    guestAdmitted: guestEditLink === id, namesSlate: workshopTitled,
    // The place is saved with the slate's next save, so notes put beside the workshop stay beside it.
    origin: nativeBoard?.options?.workshopOrigin, onPlaced: origin => { if (slate.current) slate.current.workshopOrigin = origin },
    // With a `problem`, the saved title goes back over a name the workshop did not take, and
    // Board settings says why beside the field.
    onTitle: (title, problem) => {
      if (!slate.current || (!problem && slate.current.options.name === title)) return
      clearTimeout(renameTimer.current)
      nameSlate(slate.current, title)
      setSlateName(title)
      if (problem) setNameProblem(problem)
    },
  })
  // A person's first board lands with a cheer (posture 2026-12-13, fun P2-1; first-board-cheer.mjs): once the board is
  // drawn (a workshop's once it is ready, a drawing once the slate is), a glow sweeps across its lanes or notes with a
  // small burst. Once per slate in this tab, only on a first-run slate nobody has changed; reduced motion plays the
  // still glow (ui/delight). Never in an embed, and only for the person whose board it is (a teammate opening an
  // unchanged first board later is not having their first board).
  const firstBoardMine = Boolean(nativeBoard?.userId && nativeBoard.userId === Meteor.userId())
  const firstBoardDrawn = Boolean(boardLoaded && !asEmbed && firstBoardMine && (workshopSlate ? workshop.ready : !creativeKind))
  const firstBoardModel = React.useRef(null)
  firstBoardModel.current = workshopSlate ? workshop.model ?? null : null
  useEffect(() => {
    if (!firstBoardDrawn || !firstBoardDue(nativeBoard)) return undefined
    const timer = setTimeout(() => {
      const engine = slate.current?.v2
      if (!engine || !claimFirstBoard(sessionStore(), id)) return
      const drawn = new Set((engine.nodes?.allNodes || []).map(node => node?.options?.id))
      const pathIds = firstBoardPath(nativeBoard, { model: firstBoardModel.current, laneName: workshopNodeIds.lane }).filter(nid => drawn.has(nid))
      cheer('first-board', 'landed', { engine, pathIds, laneNodeId: pathIds[0] ?? null, reason: 'landed' })
    }, FIRST_BOARD_DELAY_MS)
    return () => clearTimeout(timer)
  }, [firstBoardDrawn, id])
  // A board kept on an untitled slate named it (the server stored its title as the slate's name): shown
  // here at once, and held by the page so its next save keeps it.
  const takeBoardName = name => {
    if (typeof name !== 'string' || !name || !slate.current) return
    clearTimeout(renameTimer.current)
    nameSlate(slate.current, name)
    setSlateName(name)
  }
  // The start conversation's Build it: the questions are over (Ask Slatebox goes on with the same talk), its
  // boards are drawn in place as they land, and its drawing's brief goes to Ask Slatebox in memory. No reload.
  // Built by the agent and kept: "Bring a teammate" may ask (teammate-nudge.mjs, growth tick 53).
  const startBuilt = (out) => {
    // (a drawing alone is still to come, and lands without a press: useLanded.jsx)
    if (out?.boards > 0) markTeammateKept(id)
    if (out?.boards > 0) setAwaitingOwn(true)
    if (out?.name && slate.current?.options?.name === out.namedFrom) takeBoardName(out.name)
    setNativeBoard(board => board && { ...board, options: { ...board.options, startTalk: { ...board.options?.startTalk, state: 'built' } } })
    if (out?.drawBrief) {
      const { drawBrief, design } = out
      setNativeBoard(board => board && { ...board, options: { ...board.options, startTalk: { ...board.options?.startTalk, drawBrief, ...(design && { design }) } } })
      setNativeChatOpen(true)
      setChatMinimised(false)
      // (its words are the plan's, never shown as something the person said)
      setStartDraw({ shareId: id, text: out.drawBrief, quiet: true, nonce: Date.now() })
    }
    if (out?.sources) sourcesHere(out.sources)
  }
  // The further boards: one hook each, in fixed slots (a slate holds up to 8 boards).
  const checkOn = (slot) => (checkBoard !== 'main' && boardIds[slot] === checkBoard ? checkTaking : furtherChecks[slot - 1]).check
  const board2 = useWorkshopOnCanvas({ ...boardOptions(boardIds[1]), check: checkOn(1) })
  const board3 = useWorkshopOnCanvas({ ...boardOptions(boardIds[2]), check: checkOn(2) })
  const board4 = useWorkshopOnCanvas({ ...boardOptions(boardIds[3]), check: checkOn(3) })
  const board5 = useWorkshopOnCanvas({ ...boardOptions(boardIds[4]), check: checkOn(4) })
  const board6 = useWorkshopOnCanvas({ ...boardOptions(boardIds[5]), check: checkOn(5) })
  const board7 = useWorkshopOnCanvas({ ...boardOptions(boardIds[6]), check: checkOn(6) })
  const board8 = useWorkshopOnCanvas({ ...boardOptions(boardIds[7]), check: checkOn(7) })
  const boards = workshopSlate ? [workshop, board2, board3, board4, board5, board6, board7, board8].filter((board, index) => boardIds[index] && board.active && !(index === 0 && firstGone))
    .sort((a, b) => boardOrder(a.boardId) - boardOrder(b.boardId)) : []
  const lead = firstGone ? boards[0] ?? workshop : workshop
  for (const board of boards) rooms.current[board.boardId] = board.room
  useEmbedFrame(boardLoaded && asEmbed && !overlayKind ? slate.current?.v2 : null, !workshopSlate || (boards.length === furtherIds.length + (firstGone ? 0 : 1) && boards.every((board) => board.ready || board.failure)))
  const boardsRef = React.useRef(boards)
  boardsRef.current = boards
  // Drawn whole: the slate, and every board on it with its lanes, each having said which of its notes wait (hidesSettled);
  // a board that could not load is not waited for. Present's link starts on this (CanvasToolbar.jsx).
  const setDrawnFor = useSetAtom(slateDrawnFor)
  const drawnWhole = Boolean(boardLoaded && boards.every(board => (board.ready && board.hidesSettled) || board.failure || board.unavailable) &&
    lanesOnCanvas(slate.current?.v2, boards.filter(board => board.ready && board.model).map(board => ({ id: board.boardId, workshop: board.model }))))
  useEffect(() => { setDrawnFor(drawnWhole ? id : null) }, [drawnWhole, id])
  useEffect(() => () => setDrawnFor(null), [])
  // The board the page's chrome speaks for: the one in focus, or with a preview waiting, or with something
  // selected on it, or the first. Its status strip (saving, a refusal, Undo) and its outcomes.
  const current = boards.find(board => board.focus) ?? boards.find(board => board.preview) ?? boards.find(board => board.selection) ?? lead
  // A board just added from this page's chat is brought into view once it is drawn.
  const [revealing, setRevealing] = React.useState(null)
  const arrived = revealing && boards.find(board => board.boardId === revealing && board.ready)
  React.useEffect(() => { if (arrived) { arrived.showBoard?.(); setRevealing(null) } }, [arrived])
  // A visitor on a board's edit link who has not joined: the slate is view-only for them, where a press on a note
  // pans the canvas. Grabbing a card is asking to edit, so the press joins them and the view stays put (joinOnPress.mjs).
  // Joined, but the relay token is still the read one this screen opened with (the new one is on its way): the slate
  // is still view-only, so a note's press is held there too (the join itself does nothing then) and never pans.
  const [awaitingWrite, setAwaitingWrite] = React.useState(false)
  const joinsOnPress = Boolean(workshopSlate && (lead.canJoin || awaitingWrite) && !phoneView && !asEmbed)
  const workshopJoin = React.useRef(null)
  workshopJoin.current = lead.join
  React.useEffect(() => {
    if (!joinsOnPress) return undefined
    return joinOnNotePress(canvasRef.current, () => workshopJoin.current?.())
  }, [joinsOnPress])
  // The relay token this screen opened with was issued before they joined: a read token, which keeps the
  // canvas view-only (the engine's isReadOnly) whatever the board says. Once the board says they may edit,
  // a screen still holding a read token asks for a new one now (the engine's Collab.accessChanged).
  const boardEditable = Boolean(workshopSlate && lead.editable)
  boardWritable.current = boardEditable
  React.useEffect(() => {
    if (!boardEditable) return undefined
    const collab = slate.current?.v2?.collab
    if (!collab?.isReadOnlyRole?.() || !collab.accessChanged) return undefined
    let live = true
    setAwaitingWrite(true)
    Promise.resolve(collab.accessChanged())
      .catch(() => { /* The engine renews again before it runs out. */ })
      .finally(() => { if (live) setAwaitingWrite(false) })
    return () => { live = false; setAwaitingWrite(false) }
  }, [boardEditable])
  // "+ Add" waits while that new token is on its way: from the render the board turns editable (the effect above has
  // not run yet) until the engine holds write. A phone's Add sheet made a note in that gap that never went live.
  const holdAdd = awaitingWrite || Boolean(boardEditable && slate.current?.v2?.collab?.isReadOnlyRole?.())
  // Asked again each second while it waits for that alone: a later try that brings the token tells the page nothing.
  const holdsForToken = holdAdd && !awaitingWrite
  React.useEffect(() => {
    if (!holdsForToken) return undefined
    const timer = setInterval(() => setBarTick((t) => t + 1), 1000)
    return () => clearInterval(timer)
  }, [holdsForToken])
  const workshopRef = React.useRef(workshop)
  workshopRef.current = workshop
  React.useEffect(() => () => clearTimeout(renameTimer.current), [id])
  // The workshop's publication has nothing for this person. If the server agrees that they may
  // no longer open the slate, the page leaves it as it would have on arrival: its name and its
  // notes do not stay on screen. (A moment with nothing published, while a guest signs in, is
  // not that: the server still answers with the slate.)
  const lostWorkshop = Boolean(workshopSlate && !firstGone && workshop.unavailable)
  React.useEffect(() => {
    if (!lostWorkshop) return undefined
    let active = true
    const timer = setTimeout(async () => {
      let found
      const since = Date.now()
      try { found = await onceHandedOver(since, await openNow(), openNow) } catch { return }
      if (!active) return
      // (its last board was deleted: the slate goes on without one)
      if (found?.slateBase) { if (!found.slateBase.creative) dropBoard({ nativeConversationRevision: found.slateBase.nativeConversationRevision ?? 0, name: found.slateBase.options?.name }); return }
      if (found?.checking) {
        await wordsKept(id)
        if (active) leaveForChecking()
        return
      }
      await wordsKept(id)
      if (active) leaveWithoutAccess()
    }, 600)
    return () => { active = false; clearTimeout(timer) }
  }, [lostWorkshop, id])
  // Until a visitor has joined, a workshop slate is read-only for them: its cards and the notes beside it.
  // (a board says at once that a commenter was made an editor: the slate stays as it is until it was read again, onBack)
  if (workshopSlate) accessLevel.current.isReadOnly = Boolean(grantedReadOnly.current || !lead.editable || accessLevel.current.isCommentOnly)
  // A board still being drawn (its lanes and cards not on the canvas yet): read-only only for that moment, so it says
  // what is happening instead of "view mode" (phoneView.mjs phoneBannerSlate). A first build on a phone showed the typed
  // sentence and "Slates open in view mode here." for about 10 s before the board (TEST walk 2026-12-13, t+30s).
  const boardSettling = Boolean(workshopSlate && !lead.ready && !lead.failure && !lostWorkshop)
  // What the conversation proposes is drawn on the canvas until it is kept or discarded: a drawing's
  // draft in full, a workshop's proposal (drawn in place by the workshop) with the preview's caption.
  const [drawingPreview, setDrawingPreview] = React.useState(null)
  React.useEffect(() => { setDrawingPreview(null) }, [id])
  // A proposal is shown once it is drawn, so what it changes can be brought into view.
  const previewed = boards.find(board => board.previewing) ?? lead
  const workshopFrame = workshopSlate && previewed.previewing && previewed.changed !== undefined ? previewed.frame : null
  const workshopFocus = workshopFrame ? previewed.changed : null
  const workshopPreview = React.useMemo(() => workshopFrame ? { frame: workshopFrame, focus: workshopFocus } : null,
    [workshopFrame?.x, workshopFrame?.y, workshopFrame?.width, workshopFrame?.height, JSON.stringify(workshopFocus)])
  const keepView = useConversationPreview(boardLoaded ? slate.current?.v2 : null, drawingPreview ?? workshopPreview, { plainCards })
  // A preview is being kept: the view stays where it shows it (kept-view.mjs), also across the reload some Keeps need.
  const stayAtKept = ({ reload = false } = {}) => (reload ? rememberView(slate.current?.v2, id) : stayAtPreview(slate.current?.v2))
  // A drawing kept in the chat, drawn in place (common/keptDrawing.mjs).
  const keptDrawing = (kept, { stay = false } = {}) => takeKeptDrawing(kept, { slate: slate.current, stay, keepView,
    holdRevision: nativeConversationRevision => setNativeBoard(board => board && { ...board, nativeConversationRevision }),
    giveScreen: () => {
      setNativeChatOpen(false)
      requestAnimationFrame(() => document.querySelector('[data-conversation-toggle]')?.focus({ preventScroll: true }))
    } })
  // A board that landed on their empty slate by itself (useLanded.jsx): one step of their undo history, as a drawing's is.
  // Undo takes it off the slate (nativeCanvas.takeBack), Redo puts it there again.
  const dropBoard = ({ nativeConversationRevision, name }) => {
    const drawing = slate.current
    if (!drawing) return
    drawing.creativeKind = null
    drawing.workshopOrigin = null
    // (its board was gone a moment before the page heard why, and a board that can't be read is view-only: the slate is theirs to change again)
    accessLevel.current.isReadOnly = Boolean(grantedReadOnly.current || accessLevel.current.isCommentOnly)
    drawing.nativeConversationRevision = nativeConversationRevision
    setNativeBoard(board => board && { ...board, creative: null, nativeConversationRevision, boardIds: [], options: { ...board.options, workshopOrigin: null, boardSource: null } })
    setCreativeKind(null)
    takeBoardName(name || 'Untitled slate')
  }
  const callOwn = async (method, ...args) => {
    // (what the server tells of it meanwhile is this page's own, never a teammate's)
    setKeepingOwn(n => n + 1)
    try { return await Meteor.callAsync(method, id, ...args) } finally { setTimeout(() => setKeepingOwn(n => n - 1), 400) }
  }
  // The slate goes on without a board that was deleted: the others stay as they are drawn.
  const boardGone = ({ nativeConversationRevision, name, boardIds: left }) => {
    if (!left.length) { dropBoard({ nativeConversationRevision, name }); return }
    if (!left.includes('main') && slate.current) slate.current.workshopOrigin = null
    takeBoard({ nativeConversationRevision, boardIds: left })
  }
  useEffect(() => { if (boardLeft) boardGone({ nativeConversationRevision: drawingState.revision, name: slate.current?.options?.name, boardIds: drawingState.boards }) }, [boardLeft])
  const canChangeBoards = Boolean(boardEditable && !phoneView && !asEmbed)
  const boardAway = useBoardAway({ shareId: id, slate: () => slate.current, enabled: canChangeBoards, current, call: callOwn, off: boardGone, on: takeBoard })
  const boardLanded = (one) => slate.current?.v2?.recordHostStep?.(boardStep(one, {
    call: callOwn,
    off: dropBoard,
    on: (landed) => { takeBoardName(landed.name); takeBoard(landed); examplesHere(landed.examples) },
  }))
  // Viewing only: on a phone in view mode (whatever the sharing grants), or with read access.
  const viewOnly = phoneView || Boolean(accessLevel.current.isReadOnly)
  // A slate only looked at (a view-only link, the public architecture viewer, a phone in view mode): once it holds 150
  // notes or more, the notes far outside the view leave layout and paint, so panning and zooming a big slate stay smooth
  // (viewCull.mjs; the engine counts the notes as they come, so it is asked whatever the count now). Off the moment the
  // person may edit: an editor keeps every note laid out.
  const cullEngine = boardLoaded ? slate.current?.v2 : null
  React.useEffect(() => {
    if (!cullEngine || !viewOnly) return undefined
    cullView(cullEngine, { count: false })
    return () => uncullView(cullEngine)
  }, [cullEngine, viewOnly])
  // The camera moves as one composited layer (gpuCamera.mjs): a pan or a zoom moves the picture on the GPU and the slate is
  // drawn again once it settles. For a person who edits it waits for their pointer on the canvas and a quiet moment, and
  // every press ends the move first.
  React.useEffect(() => {
    if (!cullEngine) return undefined
    const wait = new AbortController()
    let gpu = null
    composeCamera(cullEngine, { storage: () => globalThis.localStorage, editor: !viewOnly, signal: wait.signal }).then((made) => {
      if (wait.signal.aborted) made?.destroy()
      else gpu = made
    })
    return () => {
      wait.abort()
      try { gpu?.destroy() } catch { /* gone */ }
    }
  }, [cullEngine, viewOnly])
  // The editor culls too only behind its flag (Meteor.settings.public.editorViewCull, or this browser's override:
  // viewCull.mjs editorCullOn), in the engine's editor mode: the selection and the focused note held, the index
  // refreshed every frame of a drag, a Tab keeps it on. Flag off: an editor keeps every note laid out, as before.
  const editorCull = React.useMemo(() => editorCullOn({ settings: Meteor.settings, storage: () => globalThis.localStorage }), [])
  React.useEffect(() => {
    if (!cullEngine || viewOnly || !editorCull) return undefined
    cullView(cullEngine, { count: false, editor: true })
    return () => uncullView(cullEngine)
  }, [cullEngine, viewOnly, editorCull])
  // Who can't edit is not asked for a photo ("Put your photo here", quietPlaces.mjs); an owner's phone in view mode still says it.
  const readsOnly = Boolean(asEmbed || accessLevel.current.isReadOnly || accessLevel.current.isCommentOnly)
  React.useLayoutEffect(() => (cullEngine && readsOnly ? readsPlaces(cullEngine) : undefined), [cullEngine, readsOnly])
  const commentOnly = !phoneView && Boolean(accessLevel.current.isCommentOnly)
  // Edit (view mode) or Done (editing) under a phone's canvas, for anyone the sharing lets comment or edit.
  // A visitor on a board's edit link is read-only until they join, and they join from the board's strip, which a
  // phone shows only while editing: the button is offered to them too, or a phone could never join (launch walk,
  // 2026-12-05: "Tap Edit to make changes" with no Edit and no Join to edit). Theirs says Join to edit and joins at once
  // (2026-12-21); the strip keeps its own for a join that failed.
  const mayJoinBoard = Boolean(workshopSlate && lead.canJoin && !asEmbed)
  const phoneMode = phoneCanvasMode({ phone: onPhone, editing: phoneEditing, readOnly: Boolean(accessLevel.current.isReadOnly) && !mayJoinBoard })
  // Someone the sharing lets comment and not edit: Comment stands where Edit does, and the banner says so.
  const phoneCommenter = Boolean(onPhone && accessLevel.current.isCommentOnly && !mayJoinBoard)
  // The phone banner speaks of view mode, so it shows only on this slate while this phone views it (growth tick 64):
  // not while editing, not on a course's step, and saying "Tap Edit" only where Edit is offered. Leaving the slate
  // takes it away (My slates, the pay sheet and a 404 have no slate, so no banner).
  const setPhoneViewSlate = useSetAtom(phoneViewSlate)
  // What its boards ask: where one asks a question, no notice lies over it on a phone.
  const boardModels = boards.map(board => board.model)
  const bannerSlate = phoneBannerSlate({ phone: onPhone, loaded: boardLoaded, embedded: Boolean(asEmbed), learning: Boolean(learnMode.projectId), quiz: checksTaken.length > 0 || asksHere(boardModels), mode: phoneMode, commentOnly: phoneCommenter, settling: boardSettling })
  const bannerOfferEdit = bannerSlate ? bannerSlate.offerEdit : null
  const bannerOfferComment = Boolean(bannerSlate?.offerComment)
  React.useEffect(() => { setPhoneViewSlate(bannerOfferEdit === null ? null : { offerEdit: bannerOfferEdit, offerComment: bannerOfferComment, join: mayJoinBoard }) }, [bannerOfferEdit, bannerOfferComment, mayJoinBoard])
  React.useEffect(() => () => setPhoneViewSlate(null), [])
  // In view mode an editor with an account still adds a comment, as "+ Add" offers it: the comment note, its thread open in
  // the drawer. (offerEdit: a phone in view mode, for someone the sharing lets comment or edit.)
  const viewComment = Boolean(phoneMode.offerEdit && !phoneCommenter && boardLoaded && !asEmbed && !creativeKind && mayStartComments(Meteor.user()))
  const addComment = () => {
    if (!slate.current) return
    // someone who may only comment writes it first, in view mode too: the server puts the bubble there once it is posted
    if (accessLevel.current.isCommentOnly) { writeCommentFirst(); return }
    handleNodeCreated(addNote(slate.current, { key: 'comment' }))
  }
  // Comment, wherever it is pressed: without an account it is asked for first, before anything is on the slate.
  const startComment = useCommentStart({ shareId: id, ready: boardLoaded, add: addComment, may: Boolean(!asEmbed && !overlayKind && (phoneMode.offerEdit || !viewOnly)),
    own: Boolean(Meteor.userId() && Meteor.userId() === slate.current?.userId), projectKey: projectKeyRef.current })
  const phoneModeControl = boardLoaded && !asEmbed && (phoneMode.offerEdit || phoneMode.offerDone)
    ? <PhoneModeButton editing={phoneMode.offerDone} onChange={setPhoneEditing} onComment={phoneCommenter ? startComment : null}
      onJoin={mayJoinBoard ? () => workshopJoin.current?.() : null} joining={Boolean(workshopSlate && lead.joining)} /> : null
  // Agent chat works in view mode too (the owner, 2026-12-01): what it proposes is kept through the conversation.
  const canShowConversation = boardLoaded && (workshopSlate ? Boolean(lead.editable && lead.ready) : !creativeKind && nativeBoard.canConverse)
  // Somebody not signed in who may edit this slate by its link: in the conversation's place, that signing in brings it
  // (AskAfterSignIn). With designs off the page is as it was.
  const askAfterSignIn = Boolean(designHere() && boardLoaded && !canShowConversation && !Meteor.userId() && !asEmbed && !nativeBoard?.options?.isEmbedded && accessLevel.current.isEditable && (workshopSlate || !creativeKind))
  // A start conversation (firstSlate.open) is its owner's, and only while the switch is on (settings.public.start.textTalk):
  // anyone else, or with it off, gets Ask Slatebox as usual, with the words it began with as its brief.
  const startTalking = nativeBoard?.options?.startTalk?.state === 'talk' && Meteor.settings.public?.start?.textTalk === true &&
    Boolean(Meteor.userId() && Meteor.userId() === nativeBoard?.userId)
  const phone = useMediaQuery('(max-width:599.95px)')
  // "+ Add" in the bar under the canvas, not the tool dock: below 600px, and on a touch phone held on its side.
  const addInBar = phone || onPhone
  // Below 1000px the header is one row and the slate's tools sit in a bar under the canvas.
  const narrow = useMediaQuery('(max-width:999.98px)')
  // There Ask Slatebox sits under the canvas too, and a note or card carried on the canvas minimises it to the
  // bar, so the drop has the room (sheet-drag.mjs). Minimised it is still open: mounted with what it holds, a
  // board kept in focus. Let go where the sheet won't cover it, the sheet comes back. Never while a proposal
  // waits for Keep or Discard: the board refuses moves then, and Keep stays in sight.
  const minimised = narrow && chatMinimised
  const conversationVisible = (canShowConversation || askAfterSignIn) && nativeChatOpen && !minimised
  const proposing = Boolean(drawingPreview) || Boolean(workshopSlate && lead.previewing)
  // A plain slate shows its minimap only while some of it is off screen (a workshop slate decides its own).
  useMinimapWhenNeeded(boardLoaded && !creativeKind && !asEmbed ? slate.current?.v2 : null, canvasRef.current, boardLoaded && !creativeKind && !asEmbed)
  useMapOffDesigns(boardLoaded && !asEmbed ? slate.current?.v2 : null, canvasRef.current, designHere() ? designsOnScreen : null, phone && Boolean(conversationVisible))
  // A double-click on empty canvas makes the note Add a note makes, open for typing.
  useNoteOnDoubleClick(boardLoaded && !creativeKind && !asEmbed ? slate.current : null, containerId)
  // One press, a tap or Enter on a bubble opens its comments, for everybody who may read them (bubble-press.mjs).
  const canvasTool = React.useRef(false)
  canvasTool.current = Boolean(drawingLine || inkTool || phoneConnect)
  React.useEffect(() => {
    const container = document.getElementById(containerId)
    if (!container || asEmbed) return undefined
    const bubble = (node) => (node?.options?.isComment ? node : null)
    return watchBubbles(container, {
      bubbleOf: (nodeId) => bubble(slate.current?.v2?.getNode?.(nodeId)),
      may: () => Boolean(slate.current) && !commentsHidden.current && !canvasTool.current,
      selected: () => { const chosen = slate.current?.v2?.getSelectedNodes?.() ?? []; return chosen.length === 1 ? bubble(chosen[0]) : null },
      open: (node) => openCommentsNow.current(node),
    })
  }, [boardLoaded, id])
  // Nested-slate navigation: the trail above this slate and the slates it links to (SlateTrail.jsx).
  const trailOn = Boolean(boardLoaded && !creativeKind && !asEmbed && !overlayKind && slate.current?.v2)
  trailOnRef.current = trailOn
  const slateTrail = useSlateTrail({ shareId: trailOn ? (slate.current.shareId ?? id) : null, v2: trailOn ? slate.current.v2 : null })
  slateTrailEditRef.current = slateTrail.notesChanged
  const [linkSheet, setLinkSheet] = React.useState(null)
  // When the phone's sheet opened: the tap that opened it (the engine follows the link on pointerup) is followed
  // by the browser's mouse events for the same tap, which land on the sheet's backdrop and closed it at once.
  const linkSheetAt = React.useRef(0)
  const [trailSpoken, setTrailSpoken] = React.useState('')
  React.useEffect(() => {
    const names = new Map()
    for (const e of slateTrail.trail) if (e.name) names.set(e.shareId, trailLabel(e))
    for (const [shareId, st] of slateTrail.status) if (st.state === 'open' && st.name) names.set(shareId, trailLabel(st))
    slateNamesRef.current = names
    // The server's answer sets each pile's depth, which notes go up (the trail) and each badge's name: draw the
    // linked notes again.
    const changed = slateStatusRef.current !== slateTrail.status || slateTrailRef.current.map((e) => e.shareId).join() !== slateTrail.trail.map((e) => e.shareId).join()
    slateStatusRef.current = slateTrail.status
    slateTrailRef.current = slateTrail.trail
    const v2 = slate.current?.v2
    if (changed && trailOn && v2) {
      for (const n of v2.nodes?.allNodes ?? []) if (slateLinkOf(n.options?.link, slateTrail.origins)) n.updateLinkIndicator?.()
    }
  }, [slateTrail.trail, slateTrail.status]) // eslint-disable-line react-hooks/exhaustive-deps
  // Open a linked slate: Cmd/Ctrl or the middle button in a new tab; on a phone a sheet first (one more
  // tap dives); else in this tab, a real history entry, the canvas diving toward the note it came from.
  openSlateRef.current = (shareId, { event = null, noteId = null, fromEngine = false } = {}) => {
    const path = `/canvas/${shareId}`
    if (event && (event.metaKey || event.ctrlKey || event.button === 1)) {
      window.open(path, '_blank', 'noopener')
      return
    }
    if (phone && fromEngine && noteId) {
      const link = slateTrail.links.find(l => l.shareId === shareId) || { shareId, noteId, text: '' }
      linkSheetAt.current = Date.now()
      setLinkSheet(link)
      return
    }
    const here = slate.current?.shareId ?? id
    // A drill line's click names no note: the first note that opens that slate (the trail's links) is the one.
    const via = noteId || slateTrail.links.find((l) => l.shareId === shareId)?.noteId || null
    const go = () => history(path, { state: { fromNote: via, fromShareId: here } })
    // The zoom (drill-zoom.mjs): the camera dives into the note (or, going up, this slate shrinks back into it), a
    // veil holds the place while the next slate loads, and that slate takes the zoom from there. Reduced motion:
    // no zoom, the next slate shows at once.
    const canvas = canvasRef.current
    const v2 = slate.current?.v2
    const camera = v2?.camera
    if (!canvas || !camera?.drill || drillingRef.current) return go()
    const reduced = reducedMotion()
    const rest = camera.current?.()
    const dir = drillDirection(slateTrail.trail, slateTrail.links, shareId)
    const leave = (kind, input, color) => {
      drillingRef.current = true
      const done = () => {
        drillingRef.current = false
        raiseVeil(canvas, reduced ? backgroundOf(canvas) : color)
        go()
      }
      if (reduced || !rest || !input.box) return done()
      camera.drill({ kind, rest, ...input }).then(done, done)
    }
    if (dir === 'up') {
      // Back into the note it came from when that is the slate above; else into the middle of the view.
      const memory = drillMemory(here, shareId, { maxAge: Infinity })
      return leave('exit', { box: camera.boxOf?.(noteIdsOf(v2)), screen: memory?.screen ?? null }, memory?.color || backgroundOf(canvas))
    }
    const note = via && canvas.querySelector(`[data-node-id="${CSS.escape(via)}"]`)
    // The dive only toward a slate this person may open: one that will not open is not zoomed into.
    if (dir !== 'in' || !note || slateTrail.status.get(shareId)?.state !== 'open') return go()
    const color = solidColor(v2.getNode?.(via)?.options?.backgroundColor) || backgroundOf(canvas)
    const box = camera.boxOf?.([via])
    const screen = screenBoxOf(box, rest, camera.viewport?.()) || screenBoxIn(canvas.getBoundingClientRect(), rectOfNote(note))
    rememberDrill({ from: here, to: shareId, noteId: via, screen, color })
    if (rest) saveCamera(here, rest)
    leave('dive', { box }, color)
  }
  // Arriving: the veil lowers and the camera takes the zoom's second half: in, this slate grows out of the note's
  // box; up, it pulls back from the note you came through (which then lights once). Reduced motion: no zoom, the
  // veil goes at once. Once per arrival: the trail is set again when the server answers.
  const trailHere = slateTrail.trail[slateTrail.trail.length - 1]?.shareId === (slate.current?.shareId ?? id)
  React.useEffect(() => {
    if (boardLoaded && !trailOn) { lowerVeil(0); return undefined }
    const canvas = canvasRef.current
    if (!trailOn || !canvas || !trailHere) return undefined
    const here = slate.current?.shareId ?? id
    const v2 = slate.current?.v2
    const camera = v2?.camera
    const reduced = reducedMotion()
    const memory = slateTrail.dir === 'in' ? drillMemory(here) : null
    let live = true
    // after the fit has settled (the engine's, then the one clear of the trail and the docked chips)
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!live) return
      lowerVeil(reduced ? 0 : 150)
      const rest = camera?.current?.()
      if (!camera?.drill || !rest) {
        if (slateTrail.dir === 'up' && slateTrail.pulse) pulseNote(canvas, slateTrail.pulse)
        return
      }
      if (slateTrail.dir === 'in' && memory) {
        // Landed, the fit clear of the trail and the docked chips looks again: one that showed or grew during the
        // zoom (the server's names arriving) was skipped while the view moved.
        camera.drill({ kind: 'enter', box: camera.boxOf?.(noteIdsOf(v2)), screen: memory.screen, rest, reduced }).then(() => canvasReserve.changed(), () => {})
      } else if (slateTrail.dir === 'up' && slateTrail.pulse) {
        const box = camera.boxOf?.([slateTrail.pulse])
        const back = cameraOf(here) || rest
        if (box) camera.drill({ kind: 'return', box, rest: back, reduced }).then(() => pulseNote(canvas, slateTrail.pulse), () => {})
        else pulseNote(canvas, slateTrail.pulse)
      }
    }))
    return () => { live = false; cancelAnimationFrame(frame) }
  }, [boardLoaded, trailOn, id, trailHere, slateTrail.dir, slateTrail.pulse]) // eslint-disable-line react-hooks/exhaustive-deps
  // A note's own address (?note=<id>: a course's exhibit, a cited fact; note-focus.mjs): once the slate is drawn and
  // its fit has settled, that note is selected and the camera flies to it, lit once; a comment note's thread opens.
  // Once per slate and note.
  const askedNote = noteFromSearch(searchparams)
  React.useEffect(() => {
    if (!boardLoaded || !askedNote) return undefined
    const canvas = canvasRef.current
    const timer = setTimeout(() => {
      focusNote(slate.current?.v2, askedNote, { reduced: reducedMotion(), pulse: (noteId) => pulseNote(canvas, noteId) })
      // a comment note's address opens its thread too (the drawer's chunk loads now if the idle fetch has not run)
      const thread = threadOfNote(slate.current, askedNote)
      if (thread) openComments(thread)
    }, NOTE_FOCUS_DELAY_MS)
    return () => clearTimeout(timer)
  }, [boardLoaded, askedNote, id]) // eslint-disable-line react-hooks/exhaustive-deps
  // The browser's Back and Forward to a slate of the trail: the veil goes up in the same task, before the next slate
  // (the router mounts a new Canvas per slate, SBRoutes) paints its loading screen, and that slate's arrival takes the
  // zoom. The popstate listener is drillVeil's, for the page's life: React Router's own listener runs first and
  // unmounts this Canvas at once, so a listener this Canvas owned was removed before the browser reached it (drill-
  // zoom.spec on TEST, patch5: the effect's cleanup ran inside the popstate, its handler never did). This slate
  // only tells it where Back would leave from.
  React.useEffect(() => {
    if (!trailOn) return undefined
    const canvas = canvasRef.current
    return noteBackFrom({ here: slate.current?.shareId ?? id, trail: slateTrail.trail, links: slateTrail.links, canvas, color: backgroundOf(canvas) })
  }, [trailOn, id, slateTrail.trail, slateTrail.links]) // eslint-disable-line react-hooks/exhaustive-deps
  // Arriving, the canvas keeps the keyboard: the engine's keys (Enter edits, typing, arrows, Delete) and the
  // trail's act only with the focus in the canvas or nowhere, so a focus left in the trail (the crumb or menu
  // row just pressed) goes back to the page; the polite status above says where you are. Once per arrival:
  // the trail is set again when the server's answer comes, and a late answer must not move the focus.
  const trailFocused = React.useRef('')
  React.useEffect(() => {
    const t = slateTrail.trail
    if (!trailOn || !t.length || (slateTrail.dir !== 'in' && slateTrail.dir !== 'up') || (slateTrail.dir === 'in' && t.length < 2)) return
    const here = t[t.length - 1]
    const depth = t.length - 1
    const levels = depth ? `, ${depth} ${depth === 1 ? 'level' : 'levels'} in` : ', the top level'
    if (here?.name) setTrailSpoken(`${slateTrail.dir === 'up' ? 'Back to' : 'Opened'} ${trailLabel(here)}${levels}.`)
    const arrival = `${here?.shareId}|${slateTrail.dir}|${t.length}`
    if (here?.shareId !== (slate.current?.shareId ?? id) || trailFocused.current === arrival) return
    trailFocused.current = arrival
    const active = document.activeElement
    if (active?.closest?.('[data-slate-trail]')) active.blur?.()
  }, [trailOn, id, slateTrail.trail, slateTrail.dir]) // eslint-disable-line react-hooks/exhaustive-deps
  // On a selected note that links to a slate, Enter opens it on a slate you only view; where you edit,
  // Enter types in the note as on every note (the engine) and Cmd/Ctrl+Enter opens it. Alt+↑ goes up the
  // trail. Only while the canvas has the keyboard: never in a field, a dialog, a menu or a note's words.
  React.useEffect(() => {
    if (!trailOn) return undefined
    const onKey = (event) => {
      const v2 = slate.current?.v2
      const what = trailKey(event, { canEdit: !v2?.isReadOnly?.() })
      if (!what) return
      // From the canvas or nowhere, and from the trail too (trailFocusAllows): a click on the canvas leaves the
      // focus where it was, so a focus in the trail once kept Alt+↑ from ever working after a step in.
      if (!trailFocusAllows(what, document.activeElement, canvasRef.current)) return
      if (what === 'up') {
        const t = slateTrail.trail
        if (t.length < 2) return
        event.preventDefault()
        event.stopPropagation()
        // a trail still of the slate left (the render before this slate's step): nothing, never a wrong step,
        // and the key kept from the engine too (its arrows ignore Alt and would nudge a selected note up)
        if (t[t.length - 1].shareId !== (slate.current?.shareId ?? id)) return
        openSlateRef.current?.(t[t.length - 2].shareId)
        return
      }
      const ids = selectionFrame?.kind === 'node' ? selectionFrame.ids : []
      if (ids.length !== 1) return
      const node = v2?.getNode?.(ids[0])
      if (node?.editor?.isInlineEditing?.()) return
      const to = slateLinkOf(node?.options?.link, slateTrail.origins)
      if (!to) return
      event.preventDefault()
      event.stopPropagation()
      openSlateRef.current?.(to.shareId, { noteId: ids[0] })
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [trailOn, id, selectionFrame, slateTrail.trail, slateTrail.origins]) // eslint-disable-line react-hooks/exhaustive-deps
  // A click or tap on a note's "… ›" line that links to another slate opens it here (Living architecture's
  // Up: and N components ›), before the engine selects the note and its group (useDrillLinks).
  // It opens them the canvas's one way (openSlateRef: the trail steps in, the canvas arrives).
  const openDrillPath = React.useCallback((path) => {
    const shareId = String(path).match(/^\/canvas\/([A-Za-z0-9_-]+)\/?$/)?.[1]
    if (shareId && openSlateRef.current) openSlateRef.current(shareId)
    else history(path)
  }, [history])
  // On a phone a tap on the rest of a linked note goes to the engine, which follows the link through the sheet.
  useDrillLinks(boardLoaded && !creativeKind && !asEmbed ? slate.current : null, containerId, openDrillPath, phone)
  // The fit keeps the diagram clear of the chips docked over the canvas (a recipe's, Listen to a call).
  useFitClear(boardLoaded && !creativeKind && !asEmbed ? slate.current?.v2 : null, canvasRef.current)
  useFootTaken(boardLoaded && !creativeKind && !asEmbed ? slate.current?.v2 : null, canvasRef.current)
  // Heard while the chat is open, minimised or not: the drop that may bring it back comes after it went down.
  const sheetOpen = (canShowConversation || askAfterSignIn) && nativeChatOpen
  React.useEffect(() => {
    if (!narrow || !sheetOpen || proposing) return undefined
    const canvas = document.getElementById(containerId)
    if (!canvas) return undefined
    let sheetTop = null
    return watchNoteDrag(canvas, () => {
      sheetTop = document.querySelector('aside[aria-label="Ask Slatebox"]')?.getBoundingClientRect().top ?? null
      setChatMinimised(true)
    }, { moves: document, onDrop: (at) => { if (sheetBackAfterDrop(at, sheetTop)) setChatMinimised(false) } })
  }, [narrow, sheetOpen, proposing])
  // Beside the canvas (1000px and wider) and on another slate, nothing is minimised.
  React.useEffect(() => { if (!narrow) setChatMinimised(false) }, [narrow])
  React.useEffect(() => { setChatMinimised(false) }, [id])
  React.useEffect(() => { setConversationAvailable(canShowConversation || askAfterSignIn) }, [canShowConversation || askAfterSignIn])
  React.useEffect(() => () => {
    setConversationAvailable(false); setNativeChatOpen(false); setSlateDrawerOpen(false); setSlateOutput(null)
  }, [])
  // One side panel at a time: opening Ask Slatebox (from the header, the bar under a narrow canvas,
  // a note's style bar or anywhere else) closes the slate settings, and opening the settings closes
  // Ask Slatebox. Each takes the keyboard as it opens. The settings only cover Ask Slatebox: it stays
  // mounted, out of sight, with what it holds (a preview waiting for Keep, a request in flight, a
  // typed message), and is back when they close (side-panels.mjs). Closed by the person, it is gone.
  const panelsBefore = React.useRef({ ask: nativeChatOpen, settings: slateDrawerOpen })
  const askKeptNow = React.useRef(false)
  // The page goes (a reload): whether Ask Slatebox was open, once this slate has said how it arrives.
  React.useEffect(() => {
    const leave = () => { if (askSettled.current === id) noteAsk(id, nativeChatOpen || askKeptNow.current) }
    window.addEventListener('pagehide', leave)
    return () => window.removeEventListener('pagehide', leave)
  }, [id, nativeChatOpen])
  const [askKept, setAskKept] = React.useState(false)
  React.useEffect(() => {
    const was = panelsBefore.current
    panelsBefore.current = { ask: nativeChatOpen, settings: slateDrawerOpen }
    const next = sidePanels(was, panelsBefore.current, askKeptNow.current)
    askKeptNow.current = next.kept
    if (next.kept !== askKept) setAskKept(next.kept)
    if (next.ask !== nativeChatOpen) setNativeChatOpen(next.ask)
    if (next.settings !== slateDrawerOpen) setSlateDrawerOpen(next.settings)
  }, [nativeChatOpen, slateDrawerOpen])
  // Closing the chat (its ×, the header, the bar under a narrow canvas) leaves the board's focus,
  // unless a preview still waits for Keep or Discard. The settings covering it are not a close.
  React.useEffect(() => { if (!nativeChatOpen && !askKept) for (const board of boardsRef.current) board.leaveFocus?.() }, [nativeChatOpen, askKept, boards.some(board => board.focusLocked)])
  // Closed by the person with a preview waiting (a board's proposal, or a drawing's draft): the conversation stays mounted,
  // out of sight, so its dashed outlines stay on the canvas with Keep and Discard over it (WorkshopConversation's
  // PreviewBar; growth tick 26: closing it hid Keep while the preview stayed). Held until it is opened again.
  // (On a plain slate too; and with words or files not sent yet, or an answer on its way: ConversationComposer. The start talk goes on by
  // itself after a while, so closed it is gone, and is there again from what was said.)
  const talkHolds = useAtomValue(conversationHolds)
  const previewWaiting = Boolean(drawingPreview || (talkHolds && !startTalking) || (workshopSlate && boards.some(board => board.preview)))
  const [heldForPreview, setHeldForPreview] = React.useState(false)
  const holdConversation = heldForPreview || (!nativeChatOpen && previewWaiting)
  React.useEffect(() => { if (nativeChatOpen) setHeldForPreview(false); else if (previewWaiting) setHeldForPreview(true) }, [nativeChatOpen, previewWaiting])
  React.useEffect(() => { setHeldForPreview(false) }, [id])
  const conversationMounted = Boolean(canShowConversation && (nativeChatOpen || askKept || holdConversation))
  // Another slate: nothing is kept from this one.
  React.useEffect(() => { askKeptNow.current = false; setAskKept(false); setSlateOutput(null) }, [id])
  // A phone keeps the view to the slate itself: no call controls either, viewing or editing (the bar has no room).
  // A visitor who only views someone else's slate with no saved account cannot start a call (huddle-visitor.mjs): no
  // Huddle for them, here or in the header (huddleVisitorHidden).
  const huddleAccount = useTracker(() => accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() }), [])
  const huddleForThem = huddleShownTo({ type: getHuddleType, account: huddleAccount, readOnly: Boolean(accessLevel.current.isReadOnly && !accessLevel.current.isCommentOnly),
    isOwner: Boolean(Meteor.userId() && Meteor.userId() === (nativeBoard?.userId ?? slate.current?.userId)) })
  const setHuddleVisitorHidden = useSetAtom(huddleVisitorHidden)
  const huddleHiddenNow = Boolean(boardLoaded && getHuddleType !== 'disabled' && !huddleForThem)
  React.useEffect(() => { setHuddleVisitorHidden(huddleHiddenNow) }, [huddleHiddenNow])
  React.useEffect(() => () => setHuddleVisitorHidden(false), [])
  const showHuddle = Boolean(boardLoaded && !onPhone && huddleForThem)
  // The menu's Rename, Settings, Style, History, Export, Embed and Delete, and leading a presentation, follow
  // the phone turning or a window resizing as well as the sharing (set first when the slate loads), and a
  // workshop board's access: it is read-only on the render that first draws the board (its publication only
  // starts then) and turns editable when the board arrives (scripts/slate-menu-manage.test.mjs).
  React.useEffect(() => {
    if (!boardLoaded) return
    setCanManageSlate(Boolean(Meteor.userId() && !viewOnly && !accessLevel.current.isCommentOnly))
  }, [phoneView, boardLoaded, viewOnly, commentOnly])
  // A slate a phone edits opens fitted to the screen, once per slate (a board already fits its width on a phone; a slate
  // that names the page it opens on shows that page: open-on.mjs).
  const phoneFitted = React.useRef(null)
  React.useEffect(() => {
    if (!boardLoaded || !onPhone || !phoneEditing || phoneFitted.current === id || slate.current?.creativeKind) return undefined
    phoneFitted.current = id
    const frame = requestAnimationFrame(() => { if ((slate.current?.v2?.nodes?.allNodes?.length ?? 0) > 0) (slate.current.phoneFrame ?? (() => slate.current.v2.fitToContent?.()))() })
    return () => cancelAnimationFrame(frame)
  }, [boardLoaded, onPhone, phoneEditing, id])
  // Turning to the phone view mid-selection: the selection's handles go with it.
  React.useEffect(() => { if (phoneView) slate.current?.v2?.clearSelection?.() }, [phoneView])
  // In view mode a tap on a comment note opens its thread (the engine opens no editor on a read-only canvas).
  React.useEffect(() => {
    if (!phoneView || selectionFrame?.kind !== 'node' || selectionFrame.ids?.length !== 1) return
    const tapped = slate.current?.v2?.getNode?.(selectionFrame.ids[0])
    if (!tapped?.options?.isComment) return
    slate.current.v2.clearSelection?.()
    if (!commentsHidden.current) openComments(tapped)
  }, [phoneView, selectionFrame])
  // Controls fixed to the canvas's corner (quick add) keep clear of the panel and the bar. The rows a
  // board docks under the canvas on a phone (its "View only" strip, Print / Export PDF) sit inside the
  // canvas's area: their height is --sb-board-footer, so the presence pill rises above them (cornerPlace).
  const canvasArea = React.useRef(null)
  const canvasBody = React.useRef(null)
  const placeCorner = React.useRef(null)
  React.useLayoutEffect(() => {
    const area = canvasArea.current
    if (!area) return undefined
    const root = document.documentElement.style
    const place = () => {
      const box = area.getBoundingClientRect()
      const body = canvasBody.current?.getBoundingClientRect()
      root.setProperty('--sb-canvas-right', Math.max(0, Math.round(innerWidth - box.right)) + 'px')
      root.setProperty('--sb-canvas-bottom', Math.max(0, Math.round(innerHeight - box.bottom)) + 'px')
      root.setProperty('--sb-board-footer', `${Math.max(0, Math.round(body ? box.bottom - body.bottom : 0))}px`)
      onlyWhole(canvasBody.current)
    }
    placeCorner.current = place
    place()
    const watch = new ResizeObserver(place)
    watch.observe(area)
    if (canvasBody.current) watch.observe(canvasBody.current)
    addEventListener('resize', place)
    addEventListener(CORNER_RAISED, place)
    return () => {
      watch.disconnect(); removeEventListener('resize', place); removeEventListener(CORNER_RAISED, place)
      for (const name of ['--sb-canvas-right', '--sb-canvas-bottom', '--sb-board-footer']) root.removeProperty(name)
    }
  }, [])
  // Ask Slatebox or the settings opening or closing changes the canvas's size in this same commit
  // (on a phone, closing the chat gives the board the screen back). The engine's view box takes the
  // new size now rather than on its ResizeObserver's next turn: the canvas is drawn with "slice",
  // so until then a taller canvas would crop the board's sides for anything that measures or paints.
  // The sheet minimising under a carried note, or coming back, grows or shrinks the canvas from its foot: the
  // view keeps its top rather than its centre (the engine's way), so the board stays still on screen and the
  // note under the finger.
  const sheetBefore = React.useRef({ open: nativeChatOpen, minimised })
  const keepBoardStill = (resize) => {
    const drawing = slate.current?.v2
    const top = drawing?.canvas?.viewbox?.()?.y
    resize()
    const was = sheetBefore.current
    const flipped = was.open && nativeChatOpen && was.minimised !== minimised
    const now = drawing?.canvas?.viewbox?.()?.y
    if (flipped && Number.isFinite(top) && Number.isFinite(now) && top !== now) drawing.panBy?.({ x: 0, y: top - now })
  }
  React.useLayoutEffect(() => { keepBoardStill(() => slate.current?.v2?.resizePanZoom?.()) }, [conversationVisible, slateDrawerOpen])
  // Ask Slatebox is in sight (main.css data-talking: on a phone held on its side the canvas's own buttons give way to it).
  React.useLayoutEffect(() => { document.body.toggleAttribute('data-talking', Boolean(conversationVisible)); return () => document.body.removeAttribute('data-talking') }, [conversationVisible])
  React.useLayoutEffect(() => { sheetBefore.current = { open: nativeChatOpen, minimised } })
  // Someone who only reads a plain slate: nothing stands under the canvas, so it reaches the foot of a wide screen even
  // under a cookie notice, its controls above the notice (READER_ROOM_CSS). The canvas grows from its foot: what is
  // on it stays where it was.
  const reading = Boolean(boardLoaded && !creativeKind && (viewOnly || commentOnly) && !conversationVisible)
  React.useLayoutEffect(() => {
    if (!reading) return undefined
    const fill = () => {
      const drawing = slate.current?.v2
      const top = drawing?.canvas?.viewbox?.()?.y
      drawing?.resizePanZoom?.()
      const now = drawing?.canvas?.viewbox?.()?.y
      if (Number.isFinite(top) && Number.isFinite(now) && top !== now) drawing.panBy?.({ x: 0, y: top - now })
    }
    fill()
    // the rule waits for the page to be drawn (page-drawn.mjs marks <html>), so the server's picture gives way in place
    const watch = new MutationObserver(fill)
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => watch.disconnect()
  }, [reading])
  // The style bar edits only for someone who may edit; the tool dock (on a phone, "+ Add") likewise.
  const barEditable = Boolean(!viewOnly && !commentOnly && !asEmbed)
  // Connect to… on a phone: the note's bar starts it; the next tap on another note makes one plain line to it (the
  // page's limits but the phone's own: a note's role, a kept note), and the chip's Cancel ends it without a line.
  const connectLimitsOf = (node) => mergeNoteLimits(roleNoteLimits(node), maintainedRef.current.has(node?.options?.id ?? node?.id) ? MAINTAINED_NOTE : null)
  // (not what lies on a page of a design: nobody draws a line from an invitation's words, and the bar was as wide as the phone)
  const phoneConnectable = (node) => !(designHere() && node?.options?.pageId) && connectableNote(slate.current?.v2, node, connectLimitsOf)
  const startPhoneConnect = (node) => { if (node?.id) setPhoneConnect({ fromId: node.id }) }
  React.useEffect(() => {
    if (!phoneConnect) return
    // Leaving the phone's editing (Done, a turn to a larger screen, the slate closing) ends it.
    if (!onPhone || !barEditable || !slate.current?.v2?.getNode?.(phoneConnect.fromId)) { setPhoneConnect(null); return }
    const step = phoneConnectStep(phoneConnect, selectionFrame)
    if (step.action !== 'connect') return
    const v2 = slate.current.v2
    setPhoneConnect(null)
    const lift = (add) => { phoneLineLifted.current = true; try { return add() } finally { phoneLineLifted.current = false } }
    const made = connectNotes(v2, v2.getNode(phoneConnect.fromId), v2.getNode(step.toId), { limitsOf: connectLimitsOf, lift })
    if (!made.ok) setGlobalMessage({ visible: true, text: PHONE_CONNECT_COPY.refused, severity: 'info', autoHide: 5000 })
  }, [phoneConnect, selectionFrame, onPhone, barEditable]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const tell = ({ detail }) => setGlobalMessage({ visible: true, text: detail, severity: 'warning', autoHide: 12000 })
    const offer = ({ detail }) => setGlobalMessage(placed({ ...detail, of: Meteor.user()?.isAnonymous ? null : Meteor.userId() }))
    // (the phone's keyboard came or went)
    const move = () => setGlobalMessage(placed)
    const view = window.visualViewport
    view?.addEventListener('resize', move)
    window.addEventListener(DRAWING_LEFT, tell)
    window.addEventListener(WORDS_APART, offer)
    return () => { window.removeEventListener(DRAWING_LEFT, tell); window.removeEventListener(WORDS_APART, offer); view?.removeEventListener('resize', move) }
  }, [setGlobalMessage])
  // Custom Shape with notes selected shapes them (one change, one undo step); with none, adds a note.
  const selectedOwnNotes = () => {
    const v2 = slate.current?.v2
    if (!v2 || !barEditable || !['node', 'nodes'].includes(selectionFrame?.kind)) return []
    return (selectionFrame.ids || []).map((nid) => v2.getNode(nid)).filter((n) => n && !v2.governanceOf?.(n) && !n.options?.isLocked)
  }
  // Custom Shape reshapes only notes a person may edit: never one a recipe keeps up to date (its bar has
  // no shape either, until Stop updating; owner 2026-12-02), though Ask Slatebox still reads it as selected.
  const shapeableNotes = () => selectedOwnNotes().filter((n) => !maintainedRef.current.has(n.options?.id ?? n.id))
  const shapeNotes = (notes, shape) => updateNode((n) => customShapePackage(shape, n.options), notes)
  const showTools = Boolean(boardLoaded && slate.current && !overlayKind && !viewOnly &&
    !asEmbed && !slate.current.options?.isEmbedded)
  // "Made with Slatebox" (made-with.mjs): on an embed, and on a slate opened by someone outside its team
  // (a share link) who only views it; never on a slate its owner or their team works on, nor while anyone
  // edits (their undo and redo have that corner).
  const viewer = useTracker(() => ({ userId: Meteor.userId(), orgId: Meteor.user()?.orgId ?? null, loading: Boolean(Meteor.userId() && !Meteor.user()) }))
  const embeddedView = Boolean(asEmbed || slate.current?.options?.isEmbedded)
  const madeWithSurface = canvasSurface({ embedded: embeddedView })
  // the small Report beside it, on somebody else's slate (server/slate-reports; off until the setting is on)
  const reportWhere = slate.current && offersReport({
    on: slateReportsHere(), user: viewer.userId ? { _id: viewer.userId, orgId: viewer.orgId } : null,
    slate: { shareId: id, userId: nativeBoard?.userId ?? slate.current.userId, orgId: slateOrgId.current, options: slate.current.options },
  }) ? { key: id, ...(projectKeyRef.current && { projectKey: projectKeyRef.current }) } : null
  const madeWithShown = Boolean(boardLoaded && slate.current && showMadeWith({
    surface: madeWithSurface, embedded: embeddedView, editing: showTools, loading: viewer.loading, inProject: Boolean(accessLevel.current.inProject),
    isOwner: Boolean(viewer.userId && viewer.userId === (nativeBoard?.userId ?? slate.current?.userId)),
    sameTeam: Boolean(viewer.orgId && viewer.orgId === slateOrgId.current),
  }))
  React.useLayoutEffect(() => {
    const drawing = slate.current
    if (!conversationVisible || !drawing || pendingConversationFit.current !== drawing) return
    // The engine initially loads against the full window, before the conversation
    // is known. Frame once against the final workspace; its ResizeObserver then
    // preserves the user's pan and zoom as the drawer or browser changes size.
    // ResizeObserver runs after animation-frame callbacks. Allow the engine to
    // apply its old camera to the new dimensions before fitting this first view.
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (drawing.phoneFrame) drawing.phoneFrame() // the page the slate opens on (createSlate.js)
        else drawing.controller.scaleToFitAndCenter()
        pendingConversationFit.current = null
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [conversationVisible, nativeBoard])

  // The bar takes its room from the canvas as it comes and goes: the corner is placed again in that same commit. The
  // ResizeObserver can answer a frame later, and the presence pill, shown with the bar, then jumped up by its height.
  React.useLayoutEffect(() => { placeCorner.current?.() }, [narrow, overlayKind, canShowConversation, showHuddle, addInBar, showTools, Boolean(phoneModeControl), boardLoaded]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Grid container className={'sb-canvas-page' + (workshopSlate ? ' sb-workshop-page' : '')} style={{ ...gstyle, width: '100%' }}>
      {reading && <style>{READER_ROOM_CSS}</style>}
      <Grid size={12} sx={{ display: 'flex', height: '100%', minHeight: 0, flexDirection: 'column', '@media (min-width:1000px)': { flexDirection: 'row' } }}>
        <div ref={canvasArea} data-creative-revision={workshopSlate && lead.ready ? lead.revision : undefined}
          style={{ position: 'relative', flex: '1 1 0', minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div ref={canvasBody} style={{ position: 'relative', flex: '1 1 0', minWidth: 0, minHeight: 0, display: 'flex' }}>
            <Beside again={id}>{boardLoaded && !overlayKind && !asEmbed && <OutlineLink slate={slate.current} />}</Beside>
            <div id={containerId} ref={canvasRef} style={{ position: 'relative', flex: '1 1 0', minWidth: 0, minHeight: 0, overflow: 'hidden',
              ...(overlayKind && { visibility: 'hidden', pointerEvents: 'none' }) }} />
            {/* An empty slate's welcome, in the middle of the canvas, until its first note or board. Not on a slate that
                builds or reviews a smart component: its own bar says what to do first (the shapes in Ask Slatebox). */}
            <Beside again={id}>
            <SlateWelcome slate={slate.current} canvasId={containerId} asked={Boolean(nativeBoard?.options?.creationBrief || nativeBoard?.options?.startTalk)} phone={phone} askOpen={conversationVisible} canPick={canShowConversation}
              active={Boolean(boardLoaded && slate.current && !creativeKind && !overlayKind && !asEmbed && !proposing && !nativeBoard?.library?.mode &&
                !viewOnly && !commentOnly)} />
            {/* The slate trail: the slates above this one and the slates it links to (nested-slate navigation). */}
            {trailOn && (
              <SlateTrail trail={slateTrail.trail} links={slateTrail.links} status={slateTrail.status} phone={phone}
                canvas={canvasRef.current} onMenu={slateTrail.refreshLinks} open={(shareId, opts) => openSlateRef.current?.(shareId, opts)} />
            )}
            </Beside>
            {/* Learn mode (?learn=<projectId>): the course bar, "Step 4 of 18", Back and Next, under the trail when it shows. */}
            {boardLoaded && !asEmbed && !overlayKind && slate.current && learnMode.projectId && (
              <React.Suspense fallback={null}><LearnBar shareId={slate.current.shareId ?? id} mode={learnMode} check={checkTaking} mayEdit={copyMayEdit} top={trailOn && (slateTrail.trail.length > 1 || slateTrail.links.length > 0) ? 52 : 12} /></React.Suspense>
            )}
            {/* A knowledge check opened outside a course (by someone who cannot edit it): its strip, where the course bar would be. */}
            {boardLoaded && !asEmbed && !overlayKind && slate.current && !learnMode.place && checksTaken.length > 0 && (
              <React.Suspense fallback={null}><CheckStrip shareId={id} checks={checksTaken} canvas={canvasRef.current} top={trailOn && (slateTrail.trail.length > 1 || slateTrail.links.length > 0) ? 52 : 12} /></React.Suspense>
            )}
            {/* The same check opened by someone who edits it: what it asks (its board shows the columns alone). */}
            {boardLoaded && workshopSlate && !asEmbed && !overlayKind && slate.current && !learnMode.projectId && !checksTaken.length && !nativeBoard?.library?.mode && (
              <Guarded what="The question" again={id}><QuestionHere boards={boardModels} shareId={id} canvas={canvasRef.current} top={trailOn && (slateTrail.trail.length > 1 || slateTrail.links.length > 0) ? 52 : 12} /></Guarded>
            )}
            <Beside again={id}>
            {trailOn && <DrillHint canvas={canvasRef.current} v2={slate.current.v2} status={slateTrail.status} origins={slateTrail.origins} open={(shareId, opts) => openSlateRef.current?.(shareId, opts)} />}
            </Beside>
            <Guarded what="The link" again={linkSheet} onClose={() => setLinkSheet(null)}>
            {trailOn && <SlateLinkSheet target={linkSheet} status={slateTrail.status} onClose={() => { if (Date.now() - linkSheetAt.current >= SHEET_SETTLE_MS) setLinkSheet(null) }}
              onOpen={(target) => { setLinkSheet(null); openSlateRef.current?.(target.shareId, { noteId: target.noteId }) }} />}
            </Guarded>
            <div role="status" aria-live="polite" style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{trailSpoken}</div>
            {/* While the slate opens (a new one, or one reopened), the same calm moment as /new, over the canvas. */}
            {!boardDrawn && !asEmbed && <SlateLoading fill={false} />}
            {/* and past its limit (start-wait.mjs), over the loading mark: what happened, and Try again */}
            {!boardDrawn && !asEmbed && openStalled && <StartStalled fill={false} {...(openStalled !== true && { line: openStalled })} />}
            {/* an embed: the same two, until its first note can be seen */}
            <Beside again={id}>
            {asEmbed && !overlayKind && <EmbedOpening key={`opening-${id}`} canvas={canvasRef} drawn={boardDrawn && !boardSettling} stalled={openStalled} />}
            </Beside>
            {/* and a board still being drawn says so, until its lanes and cards land */}
            {boardSettling && !asEmbed && <SlateLoading fill={false} label={BOARD_SETTLING_LINE} />}
            {/* Dot voting and the shared timer, and a private round of ideas, at the top of the canvas while either is on
                (everyone on the slate), one under the other: inside the canvas's own area, never over the panels beside it. */}
            <Guarded what="Voting and the timer" again={id}>
            {boardLoaded && !overlayKind && !asEmbed && slate.current && (
              <FacilitationBars>
                <VotingBar shareId={slate.current.shareId ?? id} {...voteSelection(selectionFrame, boards, slate.current)} />
                <IdeasBar shareId={slate.current.shareId ?? id} />
              </FacilitationBars>
            )}
            </Guarded>
            <Beside again={`${id} ${selectionFrame?.kind} ${selectionFrame?.ids}`}>
            {/* The bar over the selection, inside the canvas's own area: never under the panel beside it. */}
            {boardLoaded && !overlayKind && !asEmbed && slate.current && !phoneConnect && (
              <StyleBar slate={slate.current} frame={selectionFrame} editable={barEditable} simple={onPhone}
                conversation={canShowConversation} author={Boolean(Meteor.userId() && Meteor.userId() === nativeBoard?.userId)}
                updateNode={updateNode} updateLine={updateLine} onAsk={askAbout} tick={barTick} enteredGroup={enteredGroup}
                workshop={workshopSlate ? boards.find(board => board.selection) ?? current : null} boards={boards}
                onChangeBoard={workshopSlate && canShowConversation ? changeBoard : null} boardAway={canChangeBoards ? boardAway : null}
                onConnect={onPhone && barEditable ? startPhoneConnect : null} connectable={phoneConnectable} />
            )}
            </Beside>
            {/* The slate in 3D (behind its flag): the switch in the zoom control, for everyone here, and what it opens. */}
            {solidsHere() && boardLoaded && !overlayKind && !asEmbed && slate.current && (
              <React.Suspense fallback={null}>
                <SolidButton key={slate.current.shareId ?? id} again={id} slate={slate.current} frame={selectionFrame} feed={solidFeed} phone={onPhone || phone}
                  editable={barEditable} canExport={manageNow} copyable={viewerCanCopy({ isPublic: slate.current.options?.isPublic === true, allowCopy: slate.current.options?.allowCopy })} onOpenNote={(noteId) => { if (barEditable) slate.current?.v2?.getNode?.(noteId)?.editor?.startInline?.({ preventScroll: true }) }} />
              </React.Suspense>
            )}
            <Beside again={drawingLine}>
            {drawingLine && !overlayKind && !asEmbed &&
              <LineToolStatus phone={phone} onCancel={() => slate.current?.v2?.cancelLineTool?.()} />}
            </Beside>
            <Beside again={phoneConnect}>
            {phoneConnect && !overlayKind && !asEmbed &&
              <LineToolStatus phone title={PHONE_CONNECT_COPY.title} hint={PHONE_CONNECT_COPY.status} label="Connecting notes" onCancel={() => setPhoneConnect(null)} />}
            </Beside>
            {/* The Pen: draw freehand, highlight, erase and tidy ink into shapes (free for everyone who may edit). */}
            <Guarded what="The Pen" again={`${id} ${drawAsked}`} onClose={() => setDrawAsked(false)}>
            {boardLoaded && showTools && !commentOnly && slate.current?.v2 &&
              <InkTools engine={slate.current.v2} current={inkTool} phone={phone} open={drawAsked} onClosed={() => setDrawAsked(false)} />}
            </Guarded>
            <Guarded what="The board's status" again={id}>
            {workshopSlate && lead.active && !phone &&
              <WorkshopStatus board={boards.find(board => board.error || board.saving || board.failure) ?? current} dock={!(narrow && conversationVisible)} conversationOpen={conversationVisible || conversationMounted} onReview={() => setNativeChatOpen(true)} viewing={phoneView} />}
            </Guarded>
            {/* A grid sheet's Print / Export PDF: this page or all pages, as its notes are drawn (gridPrint.js). */}
            <Guarded what="Print and Export PDF" again={id}>
            {workshopSlate && !asEmbed && !phone && boards.filter(board => board.model?.kind === 'grid').slice(0, 1).map(board =>
              <GridPrintButton key={board.boardId} board={board} engine={slate.current?.v2} />)}
            </Guarded>
            <Beside again={id}>
            {!overlayKind && <Beside><MadeWithSlatebox surface={madeWithSurface} show={madeWithShown} tone={theme.palette.mode} report={reportWhere} /></Beside>}
            {/* Make this slate your own (viewer-copy.mjs): a guest who only views someone else's slate, once engaged. Granted
                read-only by the server (a workshop's visitor before joining is not: they were invited to take part). */}
            {!overlayKind && id && <ViewerCopyCard key={`viewer-copy-${id}`} shareId={id} name={slate.current?.options?.name} loaded={boardLoaded && Boolean(slate.current)}
              embedded={embeddedView} isPublic={slate.current?.options?.isPublic === true}
              allowCopy={copyAllowed(slate.current?.options)} sharer={sharer?.key === id ? sharer.name : ''}
              isOwner={Boolean(viewer.userId && viewer.userId === (nativeBoard?.userId ?? slate.current?.userId))}
              sameTeam={Boolean(viewer.orgId && viewer.orgId === slateOrgId.current)}
              editor={!grantedReadOnly.current || showTools} commenter={Boolean(accessLevel.current.isCommentOnly)} />}
            {/* The dwell step (growth viewer-engaged): 20 s on someone else's slate with no saved account, card or not. */}
            {!overlayKind && id && <ViewerDwell key={`dwell-${id}`} shareId={id} loaded={boardLoaded && Boolean(slate.current)}
              embedded={embeddedView} isPublic={slate.current?.options?.isPublic === true}
              isOwner={Boolean(viewer.userId && viewer.userId === (nativeBoard?.userId ?? slate.current?.userId))}
              sameTeam={Boolean(viewer.orgId && viewer.orgId === slateOrgId.current)}
              editor={!grantedReadOnly.current && !accessLevel.current.isCommentOnly} />}
            {/* Make your own slate (own-slate-step.mjs): the owner of a ready-made first-run board who has not touched it. */}
            {!overlayKind && id && <OwnSlateCard key={`own-${id}`} shareId={id} loaded={boardLoaded && Boolean(slate.current)}
              premade={premadeBoard(nativeBoard)} firstRun={nativeBoard?.options?.firstRun ?? null} embedded={embeddedView}
              isOwner={Boolean(viewer.userId && viewer.userId === (nativeBoard?.userId ?? slate.current?.userId))} />}
            {/* Keep what you made here (joiner-keep.mjs): someone with no saved account who took part on someone else's
                slate (an edit link, live beside its owner), after a change of theirs is saved or a minute live, never on
                arrival. Keep this slate where the server allows it (the canvas's keep offer). */}
            {!overlayKind && id && !asEmbed && <JoinerKeepCard key={`joiner-keep-${id}`} shareId={id} loaded={boardLoaded && Boolean(slate.current)}
              embedded={embeddedView} keep={keepOffer?.key === id ? keepOffer : null}
              isOwner={Boolean(viewer.userId && viewer.userId === (nativeBoard?.userId ?? slate.current?.userId))}
              sameTeam={Boolean(viewer.orgId && viewer.orgId === slateOrgId.current)}
              editor={!grantedReadOnly.current && !accessLevel.current.isCommentOnly} />}
            </Beside>
          </div>
          {/* On a phone the strip has a row of its own under the canvas, so it covers no card. */}
          {/* On a phone Print / Export PDF has a row of its own under the canvas too. */}
          <Guarded what="Print and Export PDF" again={id}>
          {workshopSlate && !asEmbed && phone && boards.filter(board => board.model?.kind === 'grid').slice(0, 1).map(board =>
            <GridPrintButton key={board.boardId} docked board={board} engine={slate.current?.v2} />)}
          </Guarded>
          <Guarded what="The board's status" again={id}>
          {workshopSlate && lead.active && phone &&
            <WorkshopStatus docked board={boards.find(board => board.error || board.saving || board.failure) ?? current} conversationOpen={conversationVisible || conversationMounted} onReview={() => setNativeChatOpen(true)} viewing={phoneView} barSays={Boolean(phoneModeControl)} />}
          </Guarded>
          <Guarded what="The board's outcome" again={id}>
          {workshopSlate && current.ready && <WorkshopOutcomes workshop={current.visible} />}
          </Guarded>
          {/* A shaped note that became a card, or a card that is its shape again: said once, to the
              person who moved it. Screen readers already hear the engine's own sentence, which names the
              shape too ("It was a diamond: drag it off the board to get its diamond back."), so this one
              is for the eye only. On a phone it sits at the top, clear of the message box and zoom. */}
          {/* A drop the board's rules refuse, which the person may make anyway: the rule's sentence, Move anyway or Cancel. */}
          <Guarded what="This move" again={boards.some(board => board.moveAnyway)}>
          {workshopSlate && (asking => asking ? <MoveAnywayDialog ask={asking.moveAnyway} onAnswer={asking.answerMoveAnyway} /> : null)(boards.find(board => board.moveAnyway))}
          </Guarded>
          {workshopSlate && (shaped => <Snackbar data-shape-notice key={shaped.shapeNotice?.key} open={Boolean(shaped.shapeNotice)} message={shaped.shapeNotice?.text}
            onClose={(_, reason) => { if (reason !== 'clickaway') shaped.clearShapeNotice?.() }} autoHideDuration={5000} aria-hidden="true"
            anchorOrigin={{ vertical: phone ? 'top' : 'bottom', horizontal: 'center' }} sx={phone ? { top: '64px !important' } : undefined} />)(boards.find(board => board.shapeNotice) ?? lead)}
          {/* A board this person deleted, or why it stays: Undo brings all of it back. */}
          <Snackbar data-board-away="" open={Boolean(boardAway.said)} message={boardAway.said?.words} autoHideDuration={8000}
            onClose={(_, reason) => { if (reason !== 'clickaway') boardAway.clear() }}
            action={boardAway.said?.step ? <Button color="inherit" size="small" data-board-undo="" onClick={boardAway.undo}>{BOARD_AWAY_WORDS.undo}</Button> : null}
            anchorOrigin={{ vertical: phone ? 'top' : 'bottom', horizontal: 'center' }} sx={phone ? { top: '64px !important' } : undefined} />
          {answersHidden.id === id && <React.Suspense fallback={null}><StillShownNotice again={id} shareId={id} times={answersHidden.times} phone={phone} /></React.Suspense>}
          {designHere() && showTools && barEditable && slate.current?.v2 && <React.Suspense fallback={null}><PhotoLayer key={id} slate={slate.current} body={canvasBody} phone={phone} updateNode={updateNode} /></React.Suspense>}
          {/* Who may copy the notes: who may edit the slate, and anyone where the slate itself may be copied (slates.copy). */}
          {boardLoaded && !asEmbed && slate.current?.v2 && <React.Suspense fallback={null}><NotesClipboard key={id} slate={slate.current} mayPaste={Boolean(showTools && barEditable)} arrive={notesArrive}
            mayCopy={(!grantedReadOnly.current && !accessLevel.current.isCommentOnly) || viewerCanCopy({ isPublic: slate.current.options?.isPublic === true, allowCopy: slate.current.options?.allowCopy })} /></React.Suspense>}
          {cutOutHere() && boardLoaded && !asEmbed && slate.current?.v2 && <React.Suspense fallback={null}><CutOutHost key={id} slate={slate.current} editable={barEditable} mayEdit={phoneView} selected={selectedOwnNotes} updateNode={updateNode} /></React.Suspense>}
          {/* A video link that could not become a video note, or a font that could not be loaded, said in plain words (the same place). */}
          <Snackbar data-media-notice key={mediaNotice?.key} open={Boolean(mediaNotice)} message={mediaNotice?.text}
            onClose={(_, reason) => { if (reason !== 'clickaway') setMediaNotice(null) }} autoHideDuration={5000}
            anchorOrigin={{ vertical: phone ? 'top' : 'bottom', horizontal: 'center' }} sx={phone ? { top: '64px !important' } : undefined} />
        </div>
        {askAfterSignIn && nativeChatOpen && !minimised && <Beside again={id}><React.Suspense fallback={<ConversationRoom />}><AskAfterSignIn again={id} shareId={id} onClose={() => setNativeChatOpen(false)} /></React.Suspense></Beside>}
        {canShowConversation && (nativeChatOpen || askKept || conversationMounted) && <div style={{ display: nativeChatOpen && !minimised ? 'contents' : 'none' }}><Beside again={`${id} ${nativeChatOpen}`} onBreak={() => { for (const part of [workshopTalk, nativeTalk, startTalk]) part.again() }}
          instead={({ error, tryAgain }) => <AskStopped error={error} onTryAgain={tryAgain} onClose={() => setNativeChatOpen(false)} />}>{startTalking
          ? <React.Suspense fallback={null}><StartTalkPanel key={'talk-' + id} shareId={id} startTalk={nativeBoard.options.startTalk}
              onClose={() => setNativeChatOpen(false)}
              // the plan's boards are on the slate now: drawn in place, and the drawing (if any) asked for at once (startBuilt)
              onBuilt={startBuilt} /></React.Suspense>
          : workshopSlate
          ? <React.Suspense fallback={<ConversationRoom />}><WorkshopConversation key={id} shareId={id} board={current} boards={boards} onChangeBoard={changeBoard} onDeleteBoard={canChangeBoards ? boardAway.remove : null} library={libraryRequest}
              isOwner={Boolean(viewer.userId && viewer.userId === (nativeBoard?.userId ?? slate.current?.userId))}
              firstRun={nativeBoard?.options?.firstRun ?? null} creationBrief={nativeBoard?.options?.firstRun ? nativeBoard.options.creationBrief ?? null : null} planned={nativeBoard?.options?.startTalk?.drawBrief ?? null}
              onKeeping={asked => { expectOwnRuns(slate.current, asked, kept => kept?.revisions); revealPasted(asked) }}
              onKept={kept => {
                // an agent change kept by this person: no Make your own slate on this board (own-slate-step.mjs)
                // (one that landed by itself is nothing they did: useLanded.jsx)
                markKeptChange(id, kept)
                if (Array.isArray(kept?.revisions)) { keptDrawing(kept, { stay: kept.stay }); return }
                takeBoardName(kept?.name)
                if (kept?.nativeConversationRevision !== undefined) takeBoard({ ...kept, boardIds: [...new Set([...(nativeBoard?.boardIds ?? ['main']), kept.boardId].filter(Boolean))] })
                examplesHere(kept?.examples)
                if (kept?.boardId) setRevealing(kept.boardId)
                if (kept === null) setAwaitingOwn(true)
              }} onClose={()=>setNativeChatOpen(false)} onPreview={setDrawingPreview} onStay={stayAtKept}
              selection={selectionFrame} slateNow={() => slate.current} readFrame={() => slate.current?.v2?.canvas?.viewbox?.()}
              onCanvasKey={kind=>canvasStep(slate.current, kind, showTools)}
              away={!nativeChatOpen && !askKept} canvasBar={!conversationVisible ? canvasBody.current : null} onOpen={() => setNativeChatOpen(true)} arrived={linkFilled?.id === id ? linkSent : null}
              readNodes={()=>JSON.stringify(JSON.parse(slate.current.exportJSON()).nodes)} /></React.Suspense>
          : <React.Suspense fallback={<ConversationRoom />}><NativeCanvasConversation key={id} shareId={id} board={nativeBoard} library={libraryRequest}
              canEdit={!viewOnly && !commentOnly}
              isOwner={Boolean(viewer.userId && viewer.userId === (nativeBoard?.userId ?? slate.current?.userId))}
              mayEdit={Boolean(accessLevel.current.isEditable && phoneMode.offerEdit)} selection={selectionFrame} slateNow={() => slate.current}
              about={<AskAboutNote send={(ids, pkg) => updateNode([pkg], ids.map((nid) => slate.current?.v2?.getNode(nid)))} />}
              onClose={()=>setNativeChatOpen(false)}
              away={!nativeChatOpen && !askKept} canvasBar={!conversationVisible ? canvasBody.current : null} onOpen={() => setNativeChatOpen(true)} arrived={linkFilled?.id === id ? linkSent : null}
              onKeeping={(asked, there=asked)=>{
                setKeepingOwn(n=>n+1)
                const over=()=>setTimeout(()=>setKeepingOwn(n=>n-1),400)
                there.then(over,over)
                expectOwnRuns(slate.current, asked, kept=>kept?.revisions)
                revealPasted(asked)
              }}
              onCanvasKey={kind=>canvasStep(slate.current, kind, showTools)}
              onKeep={kept=>{
                // (what landed by itself is nothing they changed: what waits for their own hand goes on waiting)
                markKeptChange(id, kept)
                takeBoardName(kept?.name)
                // The server already saved this title. Never issue another rename from this tab.
                if(kept?.pageName && untitledSlateName(slate.current?.options?.name)) takeBoardName(kept.pageName)
                if(Array.isArray(kept?.revisions)) { keptDrawing(kept,{stay:kept.stay}); return }
                if(kept?.board && (slate.current?.creativeKind==='workshop' || takeBoard(kept))) {
                  examplesHere(kept.examples)
                  if(kept.landed) boardLanded(kept)
                  // On a phone the sheet gives the screen to the board just kept (as it opens after a reload).
                  if(window.innerWidth<600) setNativeChatOpen(false)
                  return
                }
                // a Keep that added boards (or changed one): drawn in place once the slate's record moves, no reload
                setAwaitingOwn(true) }} onPreview={setDrawingPreview} onStay={stayAtKept}
              readNodes={()=>JSON.stringify(JSON.parse(slate.current.exportJSON()).nodes)}
              readFrame={() => slate.current?.v2?.canvas?.viewbox?.()}
              readSelection={() => {
                const line = slate.current?.getSelectedLine?.()
                if (line?.association?.id) return { kind: 'line', id: line.association.id, label: String(line.association.label || '').slice(0, 120) }
                // Plain notes: "these notes" and "this note" are the ones selected (capped, chat-selection.mjs).
                return noteSelection(selectedOwnNotes().map((n) => n.options?.id))
              }} /></React.Suspense>}</Beside></div>}
        <Guarded what="Slate settings" again={slateDrawerOpen} onClose={() => setSlateDrawerOpen(false)}>
        {slate.current && <SlateDrawer updateSlate={onSlateUpdate} slate={slate.current} importedFrom={nativeBoard?.importedFrom ?? null} />}
        </Guarded>
        {/* A builder or review slate of the shared library: its build bar or review panel (nothing on any other slate). */}
        {!asEmbed && <LibrarySlot slate={nativeBoard} />}
        {/* On a phone the tool dock folds into "+ Add", first in the bar under the canvas (a touch phone on its side too). */}
        <Guarded what="The bar under your slate" again={id}>
        {narrow && !asEmbed && !overlayKind && (canShowConversation || askAfterSignIn || showHuddle || (addInBar && showTools) || phoneModeControl) &&
          <CanvasBottomBar conversation={canShowConversation || askAfterSignIn} huddle={showHuddle} mode={phoneModeControl}
            comment={viewComment ? startComment : null}
            add={addInBar && showTools ? <AddTools slate={slate.current} onAdded={handleNodeCreated} onComment={startComment} selectedNotes={shapeableNotes} onShapeNotes={shapeNotes} commentOnly={commentOnly}
              canComment={mayStartComments(Meteor.user())} simple={onPhone} onDraw={onPhone ? null : () => setDrawAsked(true)} holding={holdAdd} /> : null} />}
        </Guarded>
      </Grid>
      {overlayKind && <div style={{ position: 'fixed', inset: asEmbed ? '0' : '64px 0 0', zIndex: 2, display: 'flex', flexDirection: 'column', background: theme.palette.background.default }}>
        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          <CreativeSlate key={id} shareId={id} readOnly={Boolean(asEmbed) || phoneView} guestAdmitted={guestEditLink === id} />
        </div>
        <Beside><MadeWithSlatebox surface={madeWithSurface} show={madeWithShown} tone={theme.palette.mode} report={reportWhere} /></Beside>
      </div>}
      {(newerDrawing || feedBehind) && <NewerSlate />}
      <Beside again={id}>
      {arrival?.key === id && !asEmbed && <SharedArrivalLine key={id} line={arrival.line} onDone={() => setArrival(null)} />}
      {/* A guest's slate that opened filled (a library copy, an example): two or three agent requests that fit it, once. */}
      {!asEmbed && !overlayKind && <AgentStarters shareId={id} slate={nativeBoard} available={canShowConversation}
        open={nativeChatOpen} minimised={minimised} busy={proposing} />}
      {/* A Living architecture slate opened by its link from GitHub: whose it is, make your own, ask to join. */}
      {!asEmbed && !overlayKind && <ArchitectureViewerBar shareId={id} />}
      <NeuralThinking />
      </Beside>
      {/* Undo and Redo of this person's own steps (the drawing's and their board changes), on every screen. */}
      {showTools && slate.current && <React.Suspense fallback={null}><UndoRedoControls key={id} slate={slate.current} narrow={phone} again={id} talk={undoTalk} comments={slateComments} /></React.Suspense>}
      <Guarded what="The + menu" again={id}>
      {showTools && !addInBar && (
          <QuickNodeActions
            slate={slate?.current}
            onNodeCreated={handleNodeCreated}
            onComment={startComment}
            selectedNotes={shapeableNotes}
            onShapeNotes={shapeNotes}
            isMU={accessLevel.current.isMU}
            commentAccessOnly={commentOnly}
            // Draw (the Pen) is in the + menu where the Pen can open: a board loaded, and edit access.
            onDraw={boardLoaded && !commentOnly && slate.current?.v2 ? () => setDrawAsked(true) : null}
          />
        )}
      </Guarded>
      {/* The comments drawer, from its own chunk: mounted once a thread is first opened, and kept for the page's life. */}
      <Guarded what="Comments" again={commentDrawerOpts.open} onClose={() => setCommentDrawer((now) => ({ ...now, open: false }))}>
      {commentsAsked && <LaterPart load={loadComments} {...commentDrawerOpts} />}
      </Guarded>
      {slate.current && (
        <>
          <Guarded what="The agent's notes" again={id}>
          <AdHocAINodes
            ref={collabRef}
            slate={slate.current}
            collaborator={collaborator.current}
          />
          </Guarded>
          <GuardedOpen what="Share" atom={isShareDialogOpen}>
          <SlateSharing slate={slate.current} />
          </GuardedOpen>
          {mermaidOpen && (
            <React.Suspense fallback={null}>
              <MermaidDialog
                open
                initialTab={mermaidOpen}
                slate={slate.current}
                row={{
                  shareId: slate.current.shareId ?? id,
                  options: { name: getCurrentSlateName, isPublic: getSlatePrivacy?.isPublic === true },
                  creative: lead?.model ? { model: { kind: 'workshop', workshop: lead.model } } : undefined,
                }}
                canEdit={!viewOnly && !commentOnly}
                onClose={(result) => {
                  setMermaidOpen(null)
                  if (result?.created?.length) revealImported(result.created)
                }}
              />
            </React.Suspense>
          )}
          {importOpen && (
            <React.Suspense fallback={null}>
              <ImportDiagramDialog
                open
                picture={importOpen === 'picture'}
                source={typeof importOpen === 'object' ? importOpen.source || null : null}
                shareId={slate.current.shareId ?? id}
                slate={slate.current}
                // A slate that keeps its own drawing (a presentation, a board kind other than a workshop) takes no import.
                canAddHere={!viewOnly && !commentOnly && (!creativeKind || creativeKind === 'workshop')}
                onClose={(result) => {
                  setImportOpen(false)
                  if (result?.created?.length) revealImported(result.created)
                }}
              />
            </React.Suspense>
          )}
          <GuardedOpen what="Export and Embed" atom={slateOutputOpen} shut={null}>
          <SlateOutputDialog
            onExport={(type, opts, cb) => {
              const s = slate.current
              // A copy holds the slate's own colours, not the ink lifted for the dark canvas, its own faces
              // written in, and none of the live overlays (cursors, name tags, the grid): slatePicture.mjs.
              // The SVG comes back as text; the dialog reads it as { svg }. The promise goes back to the
              // dialog, so a picture that fails is said, not waited on.
              if (type === 'svg') return slateSvg(s, opts).then((svg) => cb?.({ svg }))
              if (type === 'png') return slatePng(s, opts, cb)
              return forExport(() => s[type](opts, cb), { slate: s })
            }}
            getOrientation={() => slate.current.getOrientation()}
            slate={slate.current}
            editable={barEditable}
          />
          </GuardedOpen>
          <Guarded what="The agent's request" again={id}>
          {Meteor.userId() && !workshopSlate &&
            !viewOnly &&
            !commentOnly && (
              <SlateAIRunner
                slate={slate.current}
                onAIContextReady={setLocalAIContext}
              />
            )}
          </Guarded>
          <CollaborationUsers
            localCollaborator={collaborator.current}
            slate={slate.current}
            aiListening={Boolean(effectiveAIContext?.aid)}
            onSlateUpdate={onSlateUpdate}
          />
          {signOffOpen === 'review' && (
            <React.Suspense fallback={null}>
              <MarkReviewedDialog
                open
                shareId={slate.current.shareId ?? id}
                onDone={() => setSignOffCount((n) => n + 1)}
                onClose={() => setSignOffOpen(null)}
              />
            </React.Suspense>
          )}
          <Guarded what="Version history" again={snapshotOpen} onClose={() => setSnapshotOpen(false)}>
          <SlateSnapshots
            manage={Boolean(manageNow)}
            boards={lead?.model ? boards.map(board => board.model) : null}
            canReview={Boolean(Meteor.user() && !Meteor.user().isAnonymous)}
            onShowCard={(noteId) => focusNote(slate.current?.v2, noteId, { reduced: reducedMotion(), pulse: (one) => pulseNote(canvasRef.current, one) })}
            slate={slate.current}
            open={snapshotOpen}
            onDialogClosed={(e) => {
              setSnapshotOpen(false)
            }}
            save={saveMine}
            putWordsBack={(notes, done, cannot) => putWordsBack(id, notes, done, cannot)}
            projectKey={projectKeyRef.current}
            onRestored={(tell) => {
              contextuallySetSlate(slate.current)
              setSnapshotOpen(false)
              if (tell) setGlobalMessage(tell)
            }}
          />
          </Guarded>
          <GuardedOpen what="Present" atom={isPresentOpen}>
          <PresentSlateDialogue slate={slate.current} />
          </GuardedOpen>
        </>
      )}
      {effectiveAIContext?.aid && slate.current && (
        <>
          <Guarded what="The agent on this slate" again={id}>
          <AIContentListener
            slate={slate.current}
            collaboratorInstanceId={collaborator.current?.instanceId}
            aiContext={effectiveAIContext}
            onAIContextChange={setLocalAIContext}
          />
          </Guarded>
          {/* The AI listening to a huddle's call is in the huddle (HuddleIsland): Daily loads with the first huddle. */}
        </>
      )}
      {slate.current && <SlateOperationListener slate={slate.current} revision={loadedRevision.current} projectKey={projectKeyRef.current} page={pageName.current} opening={openingNote.current} onBehind={readAnew} onAnswered={() => answered(id)} ask={(roomSays) => Meteor.callAsync(CONSTANTS.methods.slates.open, fromHere({ shareId: id, roomSays, since: true }))} onRun={(added, removed, reworded, placed) => { storedNotes.current?.ran(added, removed); tookAway(id, removed, slate.current); keptWords(reworded, slate.current); placedAgain(id, placed, slate.current) }} onLacks={() => setFeedBehind(true)}
        reopen={openNow}
        onRestored={(notKept, own, notesBack) => { saveLeft(id); if (!asEmbed && !checkCopy.current && accessLevel.current?.isEditable) shownRestores(); if (!notKept) nothingToOffer(id); if (!asEmbed && !(own && !notKept) && !heldForThem(id, notKept, slate.current)) setGlobalMessage(notKept ? backOffer(id, notKept, { slate: slate.current, notesBack, ...noticeWays }) : restoredNotice(null, null, null, notesBack)) }} />}
      <Guarded what="Agents at work here" again={id}>
      {slate.current && <LaterPart load={loadPresence} part="AgentPresenceListener" slate={slate.current} canEdit={!viewOnly && !commentOnly} />}
      {/* an agent's change to a board's cards, told in one line with Undo (presence chunk, never the first load) */}
      {slate.current && boardLoaded && !asEmbed && <LaterPart load={loadPresence} part="TypedWords" slate={slate.current} canEdit={!viewOnly && !commentOnly} phone={phone} />}
      {slate.current && boardLoaded && !asEmbed && !viewOnly && !commentOnly && <LaterPart load={loadPresence} part="NoteGone" slate={slate.current} />}
      {slate.current && !viewOnly && !commentOnly && <LaterPart load={loadPresence} part="AgentBoardMoves" slate={slate.current} canEdit phone={phone} />}
      </Guarded>
      <Beside again={id}>
      {slate.current && factsHere && id && !asEmbed && !phoneView && <LazyFactsPanel shareId={id} canEdit={!viewOnly && !commentOnly} version={factsVersion} />}
      </Beside>
      <Guarded what="Who's here" again={id}>
      {/* Who's on the slate, beside Undo and Redo: people, agents, the agents menu (their details, Agent tasks,
          + Invite agent, Pause all agents) and a badge when tasks wait. A phone viewing only sees who's here. */}
      {slate.current && (
        <LaterPart load={loadPresence} part="CornerPresence" slate={slate.current} localCollaborator={collaborator.current} canEdit={!viewOnly && !commentOnly}
          phoneView={phoneView} embed={Boolean(asEmbed)} chatOpen={Boolean(sheetOpen)} undoRedo={Boolean(showTools)} />
      )}
      </Guarded>
      {/* The bottom-left corner's one stack above Undo/Redo and who's here: Listen to a call, its bar and
          Action items, the recipes' chips, a board's status and the guest save card render into it in a fixed
          order, never over each other (CanvasCornerDock.jsx). Out of the way while a narrow window shows the chat's sheet; back
          as soon as it is minimised (the sheet is gone then, as the guest card and the recipe row always assumed). */}
      <Beside again={id}>
      {slate.current && !asEmbed && <CanvasCornerDock hidden={narrow && Boolean(conversationVisible)} designs={designHere() ? () => designsOnScreen(slate.current?.v2) : null} />}
      </Beside>
      {nativeBoard?.routeKey === id && nativeBoard.options?.boardSource && !asEmbed && (
        <React.Suspense fallback={null}><BoardSourceCard key={`source-${id}`} again={id} shareId={nativeBoard.shareId} sources={nativeBoard.options.boardSource} boards={boards} slate={() => slate.current} /></React.Suspense>
      )}
      {boardLoaded && slate.current?.firstView && <Beside again={id}><SeeWholeSlate key={`whole-${id}`} slate={slate.current} shareId={id} /></Beside>}
      {/* Outside agents invited onto this slate (enterprise code: Slatebox Cloud and every self-hosted install whose build carries it): they join the corner's agents, and "+ Invite agent" there opens its panel. Empty where the build has no enterprise code. */}
      <Guarded what="Your invited agents" again={id}>
      {slate.current && !asEmbed && (
        <EnterpriseSlot name="canvas.agents" slate={slate.current} canEdit={!viewOnly && !commentOnly}
          readSelection={() => selectedOwnNotes().map((n) => n.options?.id).filter(Boolean)}
          readView={() => visibleCanvasArea(slate.current, canvasArea.current)} chatOpen={Boolean(sheetOpen)} />
      )}
      </Guarded>
      {/* The recipes keeping notes on this slate up to date, and the Undo of Stop updating (enterprise code; nothing elsewhere). */}
      <Guarded what="The recipes on this slate" again={id}>
      {slate.current && !asEmbed && Meteor.userId() && (
        <EnterpriseSlot name="canvas.recipes" slate={slate.current} canEdit={!viewOnly && !commentOnly}
          readSelection={() => selectedOwnNotes().map((n) => n.options?.id).filter(Boolean)} />
      )}
      </Guarded>
      {/* Listen to a call: the agent builds this slate from a call, and its Listening bar (enterprise code; nothing elsewhere). */}
      <Guarded what="Listen to a call" again={id}>
      {slate.current && !asEmbed && Meteor.userId() && <EnterpriseSlot name="canvas.live" slate={slate.current} canEdit={!viewOnly && !commentOnly} />}
      </Guarded>
    </Grid>
  )
}
