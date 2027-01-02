import React, { Suspense, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link, useLocation, useNavigate, useSearchParams } from '../router'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import { Meteor } from 'meteor/meteor'
import { useTracker } from 'meteor/react-meteor-data'
import CONSTANTS from '../../api/common/constants'
import { firstShareLabel } from '../../api/common/first-slate.mjs'
import { photoLinksHere } from '../../api/common/photos/flag.mjs'
import { hasPrivacy, serverShellHeader } from '../../api/client/shell-header.mjs'
import { forgetOwnName } from '../../api/client/offlineDevice'
import { quietPaintedName } from '../../api/common/own-slate-names.mjs'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import ButtonBase from '@mui/material/ButtonBase'
import ButtonGroup from '@mui/material/ButtonGroup'
import Dialog from '@mui/material/Dialog'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import InputBase from '@mui/material/InputBase'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import ListSubheader from '@mui/material/ListSubheader'
import MenuItem from '@mui/material/MenuItem'
import Popover from '@mui/material/Popover'
import Snackbar from '@mui/material/Snackbar'
import Tooltip from '@mui/material/Tooltip'
import Typography from '@mui/material/Typography'
import useMediaQuery from '@mui/material/useMediaQuery'
import { useTheme } from '@mui/material/styles'
import MenuIcon from '@mui/icons-material/Menu'
import CloseIcon from '@mui/icons-material/Close'
import PlayArrow from '@mui/icons-material/PlayArrow'
import ArrowDropDown from '@mui/icons-material/ArrowDropDown'
import AutoAwesome from '@mui/icons-material/AutoAwesome'
import Lock from '@mui/icons-material/Lock'
import LinkIcon from '@mui/icons-material/Link'
import Public from '@mui/icons-material/Public'
import InsertLink from '@mui/icons-material/InsertLink'
import Edit from '@mui/icons-material/Edit'
import Brush from '@mui/icons-material/Brush'
import History from '@mui/icons-material/History'
import Download from '@mui/icons-material/Download'
import Code from '@mui/icons-material/Code'
import AccountTree from '@mui/icons-material/AccountTree'
import ContentCopy from '@mui/icons-material/ContentCopy'
import Delete from '@mui/icons-material/Delete'
import CastIcon from '@mui/icons-material/Cast'
import Group from '@mui/icons-material/Group'
import GroupAdd from '@mui/icons-material/GroupAdd'
import Save from '@mui/icons-material/Save'
import Login from '@mui/icons-material/Login'
import MovieOutlined from '@mui/icons-material/MovieOutlined'
import SettingsOutlined from '@mui/icons-material/SettingsOutlined'
import VerifiedOutlined from '@mui/icons-material/VerifiedOutlined'
import UploadFile from '@mui/icons-material/UploadFile'
import HowToVote from '@mui/icons-material/HowToVote'
import FormatListBulleted from '@mui/icons-material/FormatListBulleted'
import LightbulbOutlined from '@mui/icons-material/LightbulbOutlined'
import HubOutlined from '@mui/icons-material/HubOutlined'
import FlagOutlined from '@mui/icons-material/FlagOutlined'
import { CONNECT_AGENT_WORDS } from '../../api/common/connect-agent-words.mjs'
import HuddleUp from './HuddleUp'
import CreativeSlate from './CreativeSlate'
import AccountMenu, { Avatar, displayName, useSaveYourWork } from './AccountMenu'
import { useUnreadNotifications, unreadColor } from './unreadNotifications'
import HeaderMenu from './HeaderMenu'
import HeaderSubmenu from './HeaderSubmenu'
import { WAITS, slateMenuLines, waitsForOthers } from '../common/slateMenu.mjs'
import { useLivePresentation } from './presentations/useLivePresentation'
import { useWalkthroughs } from './walkthroughs/useWalkthroughs'
import { presentTarget } from './presentations/presentTarget.mjs'
import { CreativeStates, NativePresentationStates } from '../../api/client/creativeSlateStates'
import copySlate from '../../api/client/copySlate'
import { countCopy } from '../../api/client/ownCounts'
import { Slates } from '../../api/common/models'
import { COPY_LINK_WORDS, COPY_SOURCE, copyByHand, copyLinkPlan, projectLinkOf, slateLinkUrl } from '../../api/common/copy-link.mjs'
import { copyAllowed } from '../../api/common/viewer-copy.mjs'
import { originCredit } from './library/libraryCopy.mjs'
import confirmService from '../common/confirm'
import { builderHeaderSlot, chatAskAtom, collaborationUsers, connectAgentOpen, conversationArrival, conversationAvailable, conversationOpen, exportFormatAsked, globalMessage, huddleVisitorHidden, importDiagramDialog, isPresentOpen, isShareDialogOpen, isSlateDrawerOpen, mermaidDialog, presentersOnScreen, shareDialogAsk, signOffDialog, slateDrawnFor, slateOutputOpen, slateRoom, whichSlatePanelIsExpanded } from '../jotai/atoms'
import { toggledConversation } from '../../api/common/conversation-toggle.mjs'
import { ONE_IS_MADE, SAVE_VIDEO, saveAsVideo } from './presentations/saveAsVideo.mjs'
import { PRESENT_LINK_WAIT_MS, presentedBoards } from './presentations/workshopScenes.mjs'
import usePhoneView from '../common/usePhoneView'
import { SLATE_VISIBILITY_WORDS, headerVisibility } from '../common/slateVisibility.mjs'
import { PHONE_MORE_TOOLS, openMadeSlateEditing } from '../common/phoneView.mjs'
import FeedbackButton from './feedback/FeedbackButton'
import { studentHere } from './billing/pay/pay-env'
import { SlateVoteViews, votingSetupOpen } from './voting/VotingBar'
import { SlateIdeaViews, ideasSetupOpen } from './ideas/IdeasBar'
import EnterpriseSlot from '../common/EnterpriseSlot'
import usePlaceItems, { PLACE_GROUP_HEADING } from '../common/usePlaceItems'
import { enterpriseSlots } from '../../api/client/enterprise-slots.mjs'
import { chatReturnAsk } from '../../api/common/chat-intents/chat-return.mjs'
import SyncIcon from '@mui/icons-material/Sync'
import Groups from '@mui/icons-material/Groups'
import SwapVert from '@mui/icons-material/SwapVert'
import QrCode2 from '@mui/icons-material/QrCode2'
import Poll from '@mui/icons-material/Poll'
import SchoolOutlined from '@mui/icons-material/SchoolOutlined'
import { courseBuilderLink } from '../../api/common/chat-intents/course.mjs'
import { roomsHere } from '../../api/common/rooms/flag.mjs'
import { opensRoomOnArrival } from '../../api/common/educator-start.mjs'
// (the host's own rooms, and when the presenter's screen takes up a room already open: small, so not in the chunk)
import { HostRooms } from './rooms/host-rooms'
import { adoptsRoom } from './rooms/room-codes.mjs'
import { joinerStartHref, rememberHeaderStart } from '../../api/common/joiner-keep.mjs'
import { lazy } from '../common/guarded'
import { REPORT_PARAM, useReportSlate } from './report/ReportSlate'
import { offersReport, slateReportsHere } from '../../api/common/slate-reports/offer.mjs'

// The bell, for someone signed in: it loads then, with a space its size meanwhile, as in the app's own header (Main.jsx).
const MessagesMenuChunk = lazy(() => import('./MessagesMenu'))
MessagesMenuChunk.what = 'Notifications'
const MessagesMenu = () => <Suspense fallback={<Box component="span" aria-hidden="true" sx={{ display: 'block', width: 40, height: 40, flex: 'none' }} />}><MessagesMenuChunk /></Suspense>

// Photos people add through a link (off by default: photos/flag.mjs)
const LinkPhotosDialog = lazy(() => import('./photos/LinkPhotosDialog'))
LinkPhotosDialog.what = 'Photos by link'
// Join by phone (Present ▾ › Let people join, Ask the room): the presenter's room chrome is its own chunk, loaded
// only when it is used (server/actions/rooms-drawing.mjs draws what goes on the slate).
const RoomChrome = lazy(() => import('./rooms/RoomChrome'))
RoomChrome.what = 'Slatebox Rooms'
const AskTheRoomDialog = lazy(() => import('./rooms/RoomChrome').then((m) => ({ default: m.AskTheRoomDialog })))
AskTheRoomDialog.what = 'Ask the room'

// One entry per person (presentPeople), named as every viewer and their pointer name them.
const peerName = p => p.userName

// The header on a canvas. Left: the app's menu (≡), the logo (My Slates), and this slate's name, which
// opens the slate's own menu. Right: who is here, Huddle, Ask Slatebox, Present ▾ (or Follow
// presentation while someone else presents) and Share. Far right: notifications (or, for a guest,
// Save your work) and the account. Below 1000px it is one row — ≡, name, Present, Share, account —
// and the canvas page puts Ask Slatebox and Huddle in a bar under the canvas. On a builder slate, the build
// bar sits after the name (the whole of it from 1000px wide, one Builder button below that).
// What the slate menu leaves off on a phone (phoneView.mjs): tools built for a larger screen.
const LARGER_SCREEN_ITEMS = new Set(['vote', 'ideas', 'linear', 'import', 'embed'])
// The marks of the slate menu's submenus (slateMenu.mjs).
const GROUP_ICONS = { session: <Groups />, versions: <History />, files: <SwapVert />, connect: <HubOutlined />, copies: <ContentCopy /> }
const everySecond = (told) => { const id = setInterval(told, 1000); return () => clearInterval(id) }
const never = () => () => {}
// (the reason keeps its full contrast)
const OFF_LINE = { cursor: 'default', '&:hover': { bgcolor: 'transparent' }, '& .MuiListItemIcon-root, & .MuiListItemText-primary': { opacity: .45 } }

// What the tools for a group read while a menu is open: is the slate's room up, does a round or a timer already run.
// → waits(key): why that tool waits, or null. Once on, a tool stays on until the menu closes.
function useGroupTools({ open, shareId, others, owner }) {
  const room = useAtomValue(slateRoom)
  const connected = useSyncExternalStore(open ? everySecond : never, () => open && room.up())
  const running = useTracker(() => {
    if (!open || !shareId) return {}
    const vote = SlateVoteViews.findOne(shareId, { fields: { round: 1, timer: 1 } })
    return { vote: Boolean(vote?.round || vote?.timer), ideas: Boolean(SlateIdeaViews.findOne(shareId, { fields: { round: 1 } })?.round) }
  }, [open, shareId])
  const wasOn = useRef({})
  const waits = (key) => waitsForOthers({ others, connected, owner, running: running[key], wasOn: wasOn.current[key] })
  useEffect(() => { wasOn.current = open ? Object.fromEntries(['vote', 'ideas', 'everyone'].map((key) => [key, !waits(key)])) : {} })
  return waits
}

export default function CanvasToolbar({ slate, title: appTitle, privacy: appPrivacy, user, manage, busy, huddle, navOpen, onOpenNav, onSettings, onOutput, onHistory, onShare, onRename }) {
  const { pathname } = useLocation()
  const route = pathname.match(/^\/canvas\/([a-zA-Z0-9]{1,40})\/?$/)?.[1]
  // Until the slate has loaded and the page is drawn, the header names the slate as the server's shell does, so it does
  // not change at the hand-off (shell-header.mjs). Read here, in the toolbar's own chunk, not in Main.jsx: that kept
  // ~0.5 KB gzip in every page's first download (r26-1216 bundle gate).
  const shellHeader = serverShellHeader(pathname, { loaded: Boolean(slate) })
  const title = appTitle || shellHeader?.name || ''
  // a name painted from this device is this header's now (own-slate-names.mjs): a screen reader meets it once
  useLayoutEffect(() => { quietPaintedName() }, [])
  const privacy = shellHeader && !hasPrivacy(appPrivacy) ? shellHeader.privacy : appPrivacy
  const navigate = useNavigate()
  const theme = useTheme()
  const narrow = useMediaQuery('(max-width:999.98px)')
  const noHover = useMediaQuery('(hover: none)')
  const [projection, setProjection] = useState(null)
  const setPresentOpen = useSetAtom(isPresentOpen)
  const setGlobalMessage = useSetAtom(globalMessage)
  const [told, setTold] = useState('')
  const [slateMenu, setSlateMenu] = useState(null)
  const setConnectAgent = useSetAtom(connectAgentOpen)
  const [presentMenu, setPresentMenu] = useState(null)
  const [peopleAnchor, setPeopleAnchor] = useState(null)
  const [renaming, setRenaming] = useState(false)
  const titleButton = useRef(null)
  const openMermaid = useSetAtom(mermaidDialog)
  const openPanel = useSetAtom(isSlateDrawerOpen), choosePanel = useSetAtom(whichSlatePanelIsExpanded)
  const openSignOff = useSetAtom(signOffDialog)
  const openImport = useSetAtom(importDiagramDialog)
  const openVoting = useSetAtom(votingSetupOpen)
  const openIdeas = useSetAtom(ideasSetupOpen)
  // Linear cards (enterprise slot canvas.syncedCards): on a slate with a board, where enterprise code runs.
  const syncedCardsSlot = useSyncExternalStore(enterpriseSlots.subscribe, () => enterpriseSlots.get('canvas.syncedCards'))
  const [syncedCards, setSyncedCards] = useState(false)
  const [linkPhotos, setLinkPhotos] = useState(false)
  const [roomOpen, setRoomOpen] = useState(false)
  // a room already open on the slate, taken up when presenting started (its id), and the rooms taken up so far
  const [roomAdopted, setRoomAdopted] = useState(null)
  const adoptedRooms = useRef(new Set())
  const [askRoomOpen, setAskRoomOpen] = useState(false)
  const report = useReportSlate({ key: route, ...(new URLSearchParams(window.location.search).get('p') && { projectKey: new URLSearchParams(window.location.search).get('p') }) })
  const afterSlateMenu = useRef(null)
  const [askOpen, setAskOpen] = useAtom(conversationOpen)
  // Pressed as soon as it is in sight, even while the conversation is still on its way (conversation-toggle.mjs).
  const [askArrival, setAskArrival] = useAtom(conversationArrival)
  const canAsk = useAtomValue(conversationAvailable)
  // no Huddle for a visitor who only views with no saved account (huddle-visitor.mjs; the canvas page decides)
  const huddleHidden = useAtomValue(huddleVisitorHidden)
  const people = useAtomValue(collaborationUsers)
  const unread = useUnreadNotifications()
  const saveYourWork = useSaveYourWork()
  // A builder slate puts its status and its Save and Submit here (library/build/BuildBar.jsx), never over the canvas.
  const setBuilderSlot = useSetAtom(builderHeaderSlot)

  // A first-run slate's Share says who it is for ("Invite your team") until Share is first opened.
  const [shareSeen, setShareSeen] = useState(false)
  const shareLabel = shareSeen ? 'Share' : firstShareLabel(slate?.firstRun, { short: narrow })
  const openShare = () => {
    if (!shareSeen && firstShareLabel(slate?.firstRun) !== 'Share') {
      setShareSeen(true)
      Meteor.callAsync(CONSTANTS.methods.firstSlate.shareSeen, route).catch(() => { /* Shown once more next time. */ })
    }
    onShare()
  }
  const onWorkshop = Boolean(route && slate?.creativeKind === 'workshop')
  // A workshop slate's saved workshop, as the canvas page has subscribed to it. The board records
  // decide, reactively: a board kept on this slate during this visit (slate.creativeKind changes
  // in place, which renders nothing) opens a live presentation with its lanes too. On a slate of
  // many boards, every board (board by board) does.
  const draft = useTracker(() => (route
    ? presentedBoards(CreativeStates.findOne(route, { fields: { model: 1 } }),
      CreativeStates.find({ shareId: route, boardId: { $ne: 'main' } }, { fields: { boardId: 1, model: 1 } }).fetch(),
      NativePresentationStates.findOne(route, { fields: { boards: 1 } })?.boards)
    : null), [route])
  const overlayKind = presentTarget(slate) === 'overlay'
  // The boards as [{ id, workshop }] (one board is the main one): what Linear cards lists.
  const draftBoards = Array.isArray(draft) ? draft : draft ? [{ id: 'main', workshop: draft }] : []
  const live = useLivePresentation({ enabled: Boolean(route && slate && !overlayKind), shareId: route,
    title: title || slate?.options?.name, workshop: draft, mayLead: Boolean(manage) })
  // Walkthroughs (Present ▾): record a voice over the presentation, and play the slate's walkthroughs.
  const walkthroughs = useWalkthroughs({ enabled: Boolean(route && slate && !overlayKind), shareId: route, slate,
    title: title || slate?.options?.name, workshop: draft, mayRecord: Boolean(manage), userId: user ? Meteor.userId() : null })
  // Agent places (Present ▾ > Make with an agent): what the person's connected agents make from this slate, such as a
  // version in a deck tool. Each opens its card beside this menu; nothing leaves Slatebox until it is approved there.
  const presentAnchor = useRef(null)
  const placeItems = usePlaceItems('present.menu', { enabled: Boolean(route && slate && !overlayKind && user && !user.isAnonymous), shareId: route })

  const guest = Boolean(user?.isAnonymous)
  const owner = Boolean(user && user._id === slate?.userId)
  // Share and Invite people are the owner's, on a phone too (2026-12-03: a phone makes slates, and sharing is how
  // they reach a team). A phone keeps the simple tools: the slate menu and Present leave off what is built on a
  // larger screen (voting, private ideas, Linear cards, importing, embedding, recording, rooms, agent places),
  // and the sheet says so once.
  const phoneView = usePhoneView()
  const sharer = owner
  const desk = !phoneView
  // A slate opened from the library credits its author, as its licence asks (libraryOrigin, kept on every copy).
  const credit = useTracker(() => originCredit(slate?.options?.id ? Slates.findOne({ _id: slate.options.id }, { fields: { libraryOrigin: 1 } })?.libraryOrigin : null), [slate?.options?.id])
  // A private slate says "Private" only while nobody but its owner opens it: the owner's page asks the server once the
  // slate is here, and again after Share closes; anyone else has it because it is shared. Nothing is said until it has answered.
  const [headerWord, setHeaderWord] = useState({}) // { route, openTo }: the answer belongs to the slate it was asked for
  const sharing = useAtomValue(isShareDialogOpen)
  const shared = Boolean(privacy.isPublic || privacy.isUnlisted)
  useEffect(() => {
    if (!owner || !route || shared || sharing) return undefined
    let here = true
    Meteor.callAsync(CONSTANTS.methods.slates.open, { shareId: route, openTo: true })
      .then((answer) => { if (here) setHeaderWord({ route, openTo: answer?.openTo ?? null }) }).catch(() => { /* It says what it said. */ })
    return () => { here = false }
  }, [owner, route, shared, sharing])
  const theirs = Boolean(slate?.userId) && slate.userId !== Meteor.userId()
  const openTo = headerWord.route === route ? headerWord.openTo : undefined
  const seen = hasPrivacy(privacy) ? headerVisibility(privacy, theirs ? 'shared' : openTo) : null
  const visibility = seen ? SLATE_VISIBILITY_WORDS[seen] : ''
  const visibilityIcon = seen === 'public' ? <Public /> : seen === 'unlisted' || seen === 'projectLink' ? <InsertLink /> : seen === 'private' ? <Lock /> : <Group />
  const name = title || 'Untitled slate'
  const others = people.length
  const presence = others ? `${others} other${others > 1 ? 's' : ''} here` : visibility

  // Present opens the presenter on every slate drawn on the canvas; a board drawn by its own
  // renderer shows its own read-only view.
  function startPresentation() {
    if (presentTarget(slate) === 'overlay') setProjection(slate)
    else setPresentOpen(true)
  }

  // A presentation's link (/canvas/<id>?present=1, from presentations.create or an agent) presents the slate as Present
  // does, for whoever may press Present, once the canvas has drawn it whole: every board with its lanes, each having said
  // which of its notes wait (slateDrawnFor, pages/Canvas.jsx). Started before that, the presenter planned a slate still
  // being drawn: a board alone planned as empty, a board's lanes left out. Lanes that never come are waited for
  // PRESENT_LINK_WAIT_MS after the slate is drawn, then it starts with what is there. It waits as well to know whether a
  // live presentation is going on: one is followed, and a tab already in it opens nothing more. Once it starts,
  // present=1 leaves the address, so a reload or Back does not start it again.
  const [search, setSearch] = useSearchParams()
  const presentAsked = search.get('present') === '1'
  const drawnFor = useAtomValue(slateDrawnFor)
  const lanesDrawn = Boolean(route && drawnFor === route)
  const [linkWaited, setLinkWaited] = useState(false)
  useEffect(() => {
    setLinkWaited(false)
    if (!presentAsked || !route || !slate) return undefined
    const late = setTimeout(() => setLinkWaited(true), PRESENT_LINK_WAIT_MS)
    return () => clearTimeout(late)
  }, [presentAsked, route, Boolean(slate)])
  useEffect(() => {
    if (!presentAsked || !slate || !((lanesDrawn && (live.known || overlayKind)) || linkWaited)) return
    const rest = new URLSearchParams(search)
    rest.delete('present')
    setSearch(rest, { replace: true })
    // a live presentation is followed; a tab already in it (back after a reload) is left as it is
    if (live.live) live.follow()
    else if (!live.joined) startPresentation()
  }, [presentAsked, Boolean(slate), lanesDrawn, linkWaited, live.known])

  // An agent's link to this slate's call (huddle.link: ?huddle=join) or to invites waiting for the owner's Send
  // (invites.email: ?invites=pending): Ask Slatebox opens with that card. Nothing joins or sends until a click.
  // Report beside an embed opens the slate here with the form up (?report=1, report/ReportSlate.jsx), once.
  const reportAsked = search.get(REPORT_PARAM) === '1'
  useEffect(() => {
    if (!reportAsked || !slate) return
    const rest = new URLSearchParams(search)
    rest.delete(REPORT_PARAM)
    setSearch(rest, { replace: true })
    if (offersReport({ on: slateReportsHere(), slate, user })) report.open()
  }, [reportAsked, Boolean(slate)])
  const setChatAsk = useSetAtom(chatAskAtom)
  const linkAsked = search.get('huddle') === 'join' ? 'huddle' : search.get('invites') === 'pending' ? 'invites' : null
  useEffect(() => {
    if (!linkAsked || !slate) return
    const rest = new URLSearchParams(search)
    rest.delete('huddle')
    rest.delete('invites')
    setSearch(rest, { replace: true })
    setAskOpen(true)
    if (linkAsked === 'huddle') setChatAsk({ text: 'start a huddle', nonce: Date.now() })
  }, [linkAsked, Boolean(slate)])
  // Back from a sign-in begun on Ask Slatebox's import card (same tab: ?chat=import-<kind>, chat-return.mjs): Ask
  // Slatebox opens and asks the import again, once the enterprise code has handed over its import sources.
  const chatBack = chatReturnAsk(search)
  const importsReady = useSyncExternalStore(enterpriseSlots.subscribe, () => Boolean(enterpriseSlots.get('chat.importSources')) || enterpriseSlots.status() === 'off')
  useEffect(() => {
    if (!chatBack || !slate || !importsReady) return
    const rest = new URLSearchParams(search)
    chatBack.drop.forEach((key) => rest.delete(key))
    setSearch(rest, { replace: true })
    setAskOpen(true)
    setChatAsk({ text: chatBack.text, nonce: Date.now() })
  }, [chatBack?.text, Boolean(slate), importsReady])

  // A link to a file of this slate (/canvas/<id>?download=png, server/shared-links/handover.mjs): Export opens with that
  // kind chosen, for whoever the slate opened for. A guest on their own slate is asked to save it first, as Export asks.
  const setExportAsked = useSetAtom(exportFormatAsked)
  const setOutputOpen = useSetAtom(slateOutputOpen)
  const downloadAsked = ['png', 'svg', 'pdf', 'pptx'].find((format) => format === search.get('download')) || null
  useEffect(() => {
    if (!downloadAsked || !slate) return
    const rest = new URLSearchParams(search)
    rest.delete('download')
    setSearch(rest, { replace: true })
    setExportAsked(downloadAsked)
    if (manage) onOutput('export')
    else setOutputOpen('export')
  }, [downloadAsked, Boolean(slate), manage])

  // The slate's link (copy-link.mjs) has one place for each person. The owner's is Share, which knows the link that opens
  // (a password, view or edit); on their private slate the chip beside the name opens it at its copy step (Copy edit link,
  // Copy view link: the slate becomes unlisted, and Share says so). Anyone else copies the address here, told on a private
  // slate who it opens for: by the header's button, or by the slate menu's line where the header has none.
  const setShareAsk = useSetAtom(shareDialogAsk)
  const copyPlan = copyLinkPlan({ owner, privacy })
  const linkInHeader = Boolean(!narrow && !owner && slate && (privacy.isPublic || privacy.isUnlisted))
  const openVisibility = () => {
    if (copyPlan === 'share') setShareAsk(COPY_SOURCE)
    openShare()
  }
  async function copyLink() {
    const url = slateLinkUrl({ href: window.location.href, origin: window.location.origin })
    // opened by its project's link: a private slate's own address does not open for others, so that link is offered beside
    // it, as a choice of its own (it opens the whole project)
    const projectLink = projectLinkOf(window.location.search, window.location.origin)
    try {
      await navigator.clipboard.writeText(url)
      if (copyPlan === 'copy-private' && projectLink) { setTold(COPY_LINK_WORDS.projectCopied); setProjectLinkOffer(projectLink); return }
      setTold(copyPlan === 'copy-private' ? COPY_LINK_WORDS.privateCopied : COPY_LINK_WORDS.copied)
    } catch { setTold(url === window.location.href ? COPY_LINK_WORDS.manual : copyByHand(url)) }
  }
  const [projectLinkOffer, setProjectLinkOffer] = useState(null)
  async function copyProjectLink() {
    const link = projectLinkOffer
    setProjectLinkOffer(null)
    try { await navigator.clipboard.writeText(link); setTold(COPY_LINK_WORDS.projectLinkCopied) } catch { setTold(copyByHand(link)) }
  }

  async function makeCopy() {
    try {
      // The server makes the copy from the stored slate (slates.copy); no browser writes slates.
      const shareId = await copySlate(slate.shareId, { name: `${name} (copy)`.slice(0, 200), tell: setGlobalMessage })
      openMadeSlateEditing(shareId)
      if (!owner) countCopy(shareId, 'link')
      navigate(`/canvas/${shareId}`)
    } catch { setTold('This slate could not be copied. Try again.') }
  }

  async function deleteSlate() {
    const sure = await confirmService.show({
      theme, title: `Delete ${name}?`,
      message: 'The slate goes to the trash and closes for everyone it is shared with. You can restore it there for 30 days.',
      actionItems: [{ key: 'delete', label: 'Delete slate', return: true }, { key: 'keep', label: 'Keep it', return: false }],
    })
    if (!sure) return
    try {
      await Meteor.callAsync(CONSTANTS.methods.slates.remove, { slateIds: [slate.options?.id ?? slate._id] })
      forgetOwnName(slate.shareId)
      navigate('/')
    } catch (err) { setTold(`The slate could not be deleted: ${err.reason || err.message}`) }
  }

  // Enter saves, Escape keeps the old name, and leaving the field saves. Each ends the edit once.
  const renameDone = useRef(false)
  const startRename = () => { renameDone.current = false; setRenaming(true) }
  const cancelRename = () => {
    if (renameDone.current) return
    renameDone.current = true
    setRenaming(false)
    requestAnimationFrame(() => titleButton.current?.focus())
  }
  const commitRename = value => {
    if (renameDone.current) return
    renameDone.current = true
    setRenaming(false)
    const next = value.trim()
    if (next && next !== title) onRename(next)
    requestAnimationFrame(() => titleButton.current?.focus())
  }

  const closeSlateMenu = () => setSlateMenu(null)
  const waits = useGroupTools({ open: Boolean(slateMenu || presentMenu), shareId: slate?.shareId ?? route, others, owner })
  // Who may see which line is decided here, line by line; where a line stands is slateMenu.mjs. `off` is why a line cannot
  // be used now, in words (it stays in reach and says so), or null.
  const working = busy ? WAITS.busy : null
  const allSlateItems = [
    manage && { key: 'rename', label: 'Rename', icon: <Edit />, run: () => { afterSlateMenu.current = startRename } },
    manage && { key: 'settings', label: 'Slate settings', icon: <SettingsOutlined />, run: () => onSettings('settingsPanel'), off: working },
    manage && { key: 'colors', label: 'Slate style', icon: <Brush />, run: () => onSettings('colorPanel'), off: working },
    // Dot voting and the shared timer (free for everyone): someone who may edit starts them; everyone on the slate sees the bar.
    manage && !overlayKind && { key: 'vote', label: 'Vote and timer', hint: 'Dot vote with a shared timer', icon: <HowToVote />, run: () => openVoting(true), off: working || waits('vote') },
    // A private round (free for everyone): everyone adds ideas only they see, revealed together as notes.
    manage && !overlayKind && { key: 'ideas', label: 'Private ideas', hint: 'Everyone adds ideas unseen, then you reveal them', icon: <LightbulbOutlined />, run: () => openIdeas(true), off: working || waits('ideas') },
    // Photos from people without an account, through a link (off by default).
    manage && !guest && !overlayKind && photoLinksHere() && { key: 'photos', label: 'Photos by link', hint: 'Guests add theirs, you choose', icon: <LinkIcon />, run: () => setLinkPhotos(true), off: working },
    // Cards that are live Linear issues, both ways (free, needs the person's Linear connection).
    manage && !guest && syncedCardsSlot && onWorkshop && draftBoards.length > 0 && { key: 'linear', label: 'Linear cards', hint: 'Cards that are live Linear issues', icon: <SyncIcon />, run: () => setSyncedCards(true), off: working },
    // Signed-off versions (free for everyone): an editor, or someone in the slate's team, signs off the version
    // saved now; everyone signed in reads the signed-off versions (and an editor the recent ones) in Versions.
    user && !guest && (manage || (user.orgId && slate?.orgId === user.orgId)) && { key: 'review', label: 'Mark as reviewed', hint: 'Sign off this version', icon: <VerifiedOutlined />, run: () => openSignOff('review'), off: working },
    user && !guest && { key: 'history', label: 'Versions', icon: <History />, run: onHistory, off: working },
    // Make a course from this slate (team training from your own slates): the course builder reads it (frames become
    // modules, every fact points back at its note) and talks it through; the slate is only read (courses.fromSlate).
    user && !guest && !studentHere() && route && !overlayKind && { key: 'course', label: 'Make a course from this slate', hint: 'Team training, built by talking it through', icon: <SchoolOutlined />, run: () => navigate(courseBuilderLink({ slate: true }, route)) },
    // Only where the header has no Copy link (a private slate, a narrow screen), and never the owner's: theirs is Share.
    !owner && !linkInHeader && { key: 'link', label: 'Copy link', icon: <LinkIcon />, run: copyLink },
    // Where it came from, where the header has no room to show it beside the name.
    narrow && credit && { key: 'origin', label: credit.text, icon: <ContentCopy />, run: () => navigate(credit.href) },
    // Mermaid: any slate as Mermaid text, and Mermaid drawn as notes. A guest and a reader use it too: the text is
    // theirs to copy; only opening a diagram as a slate of its own asks for an account (MermaidDialog).
    { key: 'mermaid', label: 'Mermaid', hint: manage ? 'Export or import a diagram' : 'Copy this slate as a diagram', icon: <AccountTree />, run: () => openMermaid('export') },
    // The whole slate as a list, in the settings' place beside the canvas (SlateOutline): for everyone who may read it.
    !overlayKind && { key: 'outline', label: 'Outline', hint: 'The whole slate as a list', icon: <FormatListBulleted />, run: () => { choosePanel('outline'); openPanel(true) } },
    // Your own agent on this slate over MCP (ConnectAgentSheet): for everyone, a guest and a reader too, on a phone too.
    { key: 'mcp', label: CONNECT_AGENT_WORDS.label, hint: CONNECT_AGENT_WORDS.hint, icon: <HubOutlined />, run: () => setConnectAgent(true) },
    manage && { key: 'export', label: 'Export', icon: <Download />, run: () => onOutput('export') },
    // A diagram from draw.io, Visio, Lucidchart, Excalidraw, Miro and more: onto this slate, or a new one of the person's own.
    user && !guest && { key: 'import', label: 'Import a diagram', hint: 'draw.io, Visio, Lucidchart and more', icon: <UploadFile />, run: () => openImport(true) },
    manage && { key: 'embed', label: 'Embed', icon: <Code />, run: () => onOutput('embed') },
    // A copy goes into your own account: for people who can edit this slate, or anyone on a public one.
    // A read-only link is for looking; it does not hand over the owner's slate.
    // a viewer copies a public slate only while its owner leaves copying on (viewer-copy.mjs copyAllowed; slates.copy agrees)
    user && (manage || owner || (privacy.isPublic && copyAllowed(slate?.options))) && !overlayKind && { key: 'copy', label: 'Make a copy', icon: <ContentCopy />, run: makeCopy },
    owner && manage && { key: 'delete', label: 'Delete slate…', icon: <Delete />, run: deleteSlate, danger: true },
    // on somebody else's slate, for a guest and a visitor too, on a phone too (off until the setting is on)
    route && offersReport({ on: slateReportsHere(), slate, user }) && { key: 'report', label: 'Report this slate', icon: <FlagOutlined />, run: report.open },
  ].filter(Boolean)
  // On a phone the hint shows only when the menu really left something off for this person.
  const slateMenuLeftOff = !desk && allSlateItems.some((item) => LARGER_SCREEN_ITEMS.has(item.key))
  const slateItems = allSlateItems.filter((item) => desk || !LARGER_SCREEN_ITEMS.has(item.key))
  const slateLines = slateMenuLines(slateItems).map((line) => (line.items ? { ...line, icon: GROUP_ICONS[line.key] } : line))

  // Join by phone is for people who may present the slate (edit it), on a canvas slate, while this server has it on.
  // (on a phone rooms are a larger-screen tool: roomsLeftOff says the hint has something to stand for)
  const rooms = Boolean(route && slate && manage && desk && user && !user.isAnonymous && !overlayKind && roomsHere())
  const roomsLeftOff = Boolean(!desk && route && slate && manage && user && !user.isAnonymous && !overlayKind && roomsHere())
  // A teacher's class poll (/teach, educator-start.mjs) opens with ?phones=1: the room opens on arrival, once, as
  // Present ▾ › Let people join does, and the address forgets it (a reload does not open a second room).
  const phonesAsked = opensRoomOnArrival(search.toString())
  useEffect(() => {
    if (!phonesAsked || !rooms) return
    const rest = new URLSearchParams(search)
    rest.delete('phones')
    setSearch(rest, { replace: true })
    setRoomOpen(true)
  }, [phonesAsked, rooms])
  // A room opened before presenting started (from Ask Slatebox, by an agent, in another tab, or before a reload) has no
  // chrome on this screen: once a presentation is on the screen, the presenter's own live room on this slate is taken
  // up, so its badge and code show over the presentation as they do for a room opened from the Present menu.
  const presenting = useAtomValue(presentersOnScreen) > 0
  const liveRoom = useTracker(() => {
    if (!rooms || !presenting || roomOpen) return null
    Meteor.subscribe('rooms.liveForHost', route)
    return HostRooms.findOne({ shareId: route, live: true }, { fields: { _id: 1 } })?._id || null
  }, [rooms, presenting, roomOpen, route])
  useEffect(() => {
    if (!adoptsRoom({ presenting, roomOpen, liveRoom, adopted: adoptedRooms.current })) return
    adoptedRooms.current.add(liveRoom)
    setRoomAdopted(liveRoom)
    setRoomOpen(true)
  }, [presenting, roomOpen, liveRoom])
  // The presentation as a video, from beside Present too: whoever has Export has it, and a guest is asked to save first, as there.
  const saveVideo = async () => {
    if (guest) { onOutput('export'); return }
    const why = await saveAsVideo({ shareId: route, title: slate?.options?.name })
    if (why !== ONE_IS_MADE) setTold(why) // (the video's own card says that one, and would lie over this notice)
  }
  const presentItems = [
    { key: 'here', label: 'Present on this screen', icon: <PlayArrow />, run: startPresentation },
    live.canStart && { key: 'everyone', label: 'Present to everyone here',
      hint: 'Everyone on this slate follows your presentation', icon: <CastIcon />, run: live.start,
      off: live.offline ? WAITS.reconnecting : live.disabled ? WAITS.moment : waits('everyone') },
    // Join by phone: people answer from their phones (a QR and a typed code); only while the switch is on.
    rooms && { key: 'join', label: 'Let people join', hint: 'A QR code and a short code people answer with from their phones',
      icon: <QrCode2 />, run: () => setRoomOpen(true), off: roomOpen ? WAITS.roomOpen : null },
    rooms && { key: 'ask-room', label: 'Ask the room', hint: 'Make a step a poll, rating or pace check', icon: <Poll />, run: () => setAskRoomOpen(true) },
    manage && slate && { key: 'video', label: SAVE_VIDEO, icon: <MovieOutlined />, run: saveVideo },
    ...walkthroughs.items.filter((item) => desk || item.key !== 'walkthrough'),
    ...(desk ? placeItems.items : []),
  ].filter(Boolean)
  const presentLeftOff = !desk && (roomsLeftOff || placeItems.items.length > 0 || walkthroughs.items.some((item) => item.key === 'walkthrough'))

  // Hide (a row's dismiss) closes the menu too: its Undo message sits outside the menu, which a menu left open
  // keeps out of reach (the open menu hides the rest of the page from keyboards and screen readers).
  // A line that is off stays in the arrows' reach and does nothing: its reason is a tooltip, or its small print where nothing
  // hovers, and always its description to a screen reader. The tooltip is there from the start for a line that can be off, so
  // a line that turns on under the keyboard is the same line.
  const printed = narrow || noHover
  const menuItem = (item, close) => {
    const why = item.off ? `sb-off-${item.key}` : undefined
    const row = <MenuItem key={item.key} onClick={item.off ? undefined : () => { close(); item.run() }} disableRipple={Boolean(item.off)}
      aria-disabled={item.off ? true : undefined} aria-label={item.off ? item.label : undefined} aria-describedby={why}
      sx={item.off ? OFF_LINE : item.danger ? { color: 'error.main' } : undefined}>
      <ListItemIcon sx={{ color: 'inherit', '& svg': { fontSize: 20 } }}>{item.icon}</ListItemIcon>
      <ListItemText primary={item.label} secondary={(printed && item.off) || item.hint} secondaryTypographyProps={{ variant: 'caption' }} />
      {item.off && <span id={why} hidden>{item.off}</span>}
      {item.dismiss && <IconButton size="small" edge="end" aria-label={item.dismissLabel || 'Hide'} title="Hide" sx={{ ml: 1 }}
        onClick={(e) => { e.stopPropagation(); close(); item.dismiss() }}><CloseIcon fontSize="small" /></IconButton>}
    </MenuItem>
    return item.off === undefined ? row
      : <Tooltip key={item.key} describeChild placement="right" title={item.off && !printed ? <>{item.off}</> : ''}>{row}</Tooltip>
  }

  const peerList = <>
    {[{ key: 'you', you: true }, ...people].map(p => <Box component="li" key={p.key}
      sx={{ display: 'flex', alignItems: 'center', gap: 1.25, py: .75 }}>
      <Avatar name={p.you ? displayName(user) : peerName(p)} colour={p.color} size={28} />
      <span>{p.you ? 'You' : peerName(p)}</span>
    </Box>)}
  </>

  const slateLabel = <Box sx={{ display: 'flex', flexDirection: 'column', minWidth: 0, alignItems: 'flex-start' }}>
    <strong title={name}>{name}</strong>
    {/* (a phone's line keeps its place while the word is on its way, so the name above it stands still) */}
    {narrow && (presence || hasPrivacy(privacy)) && <small className="sb-board-presence">{presence || '\u00a0'}</small>}
  </Box>

  const presentButton = live.live
    ? <Button className="sb-follow" variant="outlined" color="inherit" onClick={live.follow} disabled={live.disabled}
        aria-label="Follow presentation" startIcon={<Box component="span" aria-hidden="true" className="sb-live-dot" />}>
        <span className="sb-follow-long">Follow presentation</span><span className="sb-follow-short" aria-hidden="true">Follow</span>
      </Button>
    : narrow
      // a phone shows Present as its icon (main.css sb-present-narrow), so the slate's name keeps room to be read
      ? <Button className="sb-present-narrow" variant="outlined" color="inherit" disabled={!slate} startIcon={<PlayArrow />} aria-label="Present"
          aria-haspopup={presentItems.length > 1 ? 'menu' : undefined}
          onClick={e => {
            presentAnchor.current = e.currentTarget
            if (presentItems.length > 1) setPresentMenu(e.currentTarget)
            else startPresentation()
          }}><span className="sb-btn-text">Present</span></Button>
      : <ButtonGroup variant="outlined" color="inherit" className="sb-present">
          <Button className="sb-present-main" startIcon={<PlayArrow />} onClick={startPresentation} disabled={!slate} aria-label="Present"><span className="sb-btn-text">Present</span></Button>
          {presentItems.length > 1 && <Button size="small" aria-label="Presentation options" aria-haspopup="menu"
            aria-expanded={Boolean(presentMenu)} onClick={e => { presentAnchor.current = e.currentTarget.parentElement; setPresentMenu(e.currentTarget) }}><ArrowDropDown /></Button>}
        </ButtonGroup>

  const shell = theme.palette.shell
  const tokens = { '--sb-surface': shell.surface, '--sb-border': shell.border, '--sb-offset': shell.offset,
    '--sb-ink2': shell.secondaryInk, '--sb-selected': shell.selected, '--sb-selected-ink': shell.selectedInk }
  return <div className={'sb-board-toolbar' + (narrow ? ' sb-board-toolbar-narrow' : '')} style={tokens}>
    <Tooltip title="Menu">
      <IconButton color="inherit" onClick={onOpenNav} className="sb-board-nav" aria-haspopup="dialog" aria-expanded={Boolean(navOpen)}
        aria-label={narrow && unread && !guest ? `Open menu, ${unread} unread notification${unread > 1 ? 's' : ''}` : 'Open menu'}>
        <MenuIcon />
        {narrow && unread > 0 && !guest && <Box component="span" aria-hidden="true" className="sb-unread-dot" sx={{ bgcolor: unreadColor }} />}
      </IconButton>
    </Tooltip>
    <Tooltip title="My slates">
      <Link className="sb-board-brand" to={user ? '/' : '/start'} aria-label="My slates"><img src="/brand/slatebox.svg" alt="" /></Link>
    </Tooltip>
    <div className="sb-board-name">
      {renaming
        ? <InputBase autoFocus defaultValue={title} className="sb-board-rename"
            inputProps={{ 'aria-label': 'Slate name', maxLength: slate?.workshopTitled ? 120 : 200 }}
            onFocus={e => e.target.select()}
            onKeyDown={e => {
              if (e.key === 'Enter') { e.preventDefault(); commitRename(e.currentTarget.value) }
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancelRename() }
            }}
            onBlur={e => commitRename(e.currentTarget.value)} />
        // The name opens the slate menu (its one tab stop, where the keyboard comes back to); the cog
        // beside it is the visible way in, so the name carries no chevron.
        : <ButtonBase ref={titleButton} className="sb-board-title" aria-label={`${name}${narrow && presence ? `, ${presence}` : ''}, slate menu`} aria-haspopup={narrow ? 'dialog' : 'menu'}
            aria-expanded={Boolean(slateMenu)} onClick={e => setSlateMenu(e.currentTarget)} disabled={!slate}>
            {slateLabel}
          </ButtonBase>}
      {/* The cog beside the name opens the slate menu (settings, style, history and the rest): easier
          to find than knowing the name is a button. On a phone too, where the menu is a sheet (a dialog).
          For the pointer only: the name is the same control's one tab stop, so a keyboard meets it once. */}
      {!renaming && <Tooltip title="Slate settings and actions">
        <span className="sb-board-cog-wrap">
          <IconButton className="sb-board-cog" color="inherit" size="small" tabIndex={-1} aria-label="Slate settings and actions" aria-haspopup={narrow ? 'dialog' : 'menu'}
            aria-expanded={Boolean(slateMenu)} data-slate-cog onClick={() => setSlateMenu(titleButton.current)} disabled={!slate}>
            <SettingsOutlined fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>}
      {!narrow && visibility && (sharer
        ? <ButtonBase className="sb-board-privacy" onClick={openVisibility} aria-label={`${visibility}. Change who can see this slate`}>
            {visibilityIcon}{visibility}</ButtonBase>
        : <span className="sb-board-privacy">{visibilityIcon}{visibility}</span>)}
      {!narrow && credit && <Box component={Link} to={credit.href} data-library-credit="" title={credit.text}
        sx={{ ml: 1, minWidth: 0, maxWidth: 280, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 13, color: 'var(--sb-ink2)', textDecoration: 'underline', textUnderlineOffset: '0.15em' }}>
        {credit.text}</Box>}
    </div>
    <div ref={setBuilderSlot} className="sb-board-builder" />

    {!narrow && others > 0 && <ButtonBase className="sb-board-peers" aria-haspopup="dialog" aria-expanded={Boolean(peopleAnchor)}
      aria-label={`People on this slate: you and ${others} other${others > 1 ? 's' : ''}`} onClick={e => setPeopleAnchor(e.currentTarget)}>
      {people.slice(0, 3).map(p => <Avatar key={p.key} name={peerName(p)} colour={p.color} size={28} />)}
      {others > 3 && <span className="sb-board-more">+{others - 3}</span>}
    </ButtonBase>}
    <Popover open={Boolean(peopleAnchor)} anchorEl={peopleAnchor} onClose={() => setPeopleAnchor(null)}
      anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }} transformOrigin={{ vertical: 'top', horizontal: 'center' }}
      slotProps={{ paper: { role: 'dialog', 'aria-label': 'On this slate', sx: { width: 280, mt: 1, p: 2, pb: 1 } } }}>
      <Typography variant="overline" component="h2" sx={{ fontWeight: 700, lineHeight: 1.5 }}>On this slate</Typography>
      <Box component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>{peerList}</Box>
      {sharer && <><Divider sx={{ my: 1 }} />
        <Button fullWidth color="inherit" startIcon={<GroupAdd />} sx={{ justifyContent: 'flex-start' }}
          onClick={() => { setPeopleAnchor(null); onShare() }}>Invite people</Button></>}
    </Popover>

    {!narrow && slate && huddle !== 'disabled' && !huddleHidden && <HuddleUp />}
    {!narrow && canAsk && <Button className="sb-ask" data-conversation-toggle color="inherit" variant="outlined" aria-pressed={Boolean(askOpen)}
      startIcon={<AutoAwesome />} aria-label="Ask Slatebox" onClick={() => { setAskOpen(toggledConversation({ open: askOpen, arrival: askArrival, now: performance.now() })); setAskArrival(null) }}><span className="sb-btn-text">Ask Slatebox</span></Button>}
    {presentButton}
    {sharer && <Button className="sb-board-share" variant="contained" color="primary" disableElevation onClick={openShare}>{shareLabel}</Button>}
    {linkInHeader && <Button color="inherit" variant="outlined" startIcon={<LinkIcon />} onClick={copyLink}>Copy link</Button>}
    {!narrow && <span className="sb-board-divider" aria-hidden="true" />}
    {!narrow && user && !guest && <MessagesMenu />}
    {!narrow && guest && <Button className="sb-save-work" variant="outlined" color="inherit" startIcon={<Save />} onClick={saveYourWork}
      aria-label="Save your work"><span className="sb-save-long">Save your work</span><span className="sb-save-short" aria-hidden="true">Save</span></Button>}
    {/* Someone with no account on a slate shared with them: a way to start their own next to Sign in (shared-link sign-up
        2026-12-13: the header offered Sign in only). A whole-page link, so the funnel reads ref=shared-join&from=header; pressed,
        it keeps a pending Start so the sign-up after counts as joiner-signup header-start (rememberHeaderStart). */}
    {!user && !narrow && <Button className="sb-try-free" variant="contained" color="primary" disableElevation component="a" href={joinerStartHref('header')}
      onClick={() => rememberHeaderStart()} data-try-free="">Try free</Button>}
    {!user && <Button color="inherit" variant="outlined" startIcon={narrow ? undefined : <Login />} onClick={() => navigate('/login')}>Sign in</Button>}
    {/* Send feedback, one click from the slate */}
    <FeedbackButton size="small" />
    <AccountMenu sheet={narrow} />

    <HeaderMenu label="Slate" sheet={narrow} anchorEl={slateMenu} open={Boolean(slateMenu)} onClose={closeSlateMenu} width={240}
      footer={slateMenuLeftOff ? PHONE_MORE_TOOLS : null}
      onExited={() => { const next = afterSlateMenu.current; afterSlateMenu.current = null; next?.() }}
      heading={narrow ? <Box sx={{ pb: .5 }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
          <Typography component="h2" sx={{ fontWeight: 800, fontSize: 18 }}>{name}</Typography>
          {visibility && <span className="sb-board-privacy">{visibilityIcon}{visibility}</span>}
        </Box>
        <Typography variant="body2" sx={{ color: 'shell.secondaryInk', mt: .5 }}>
          On this slate: {['you', ...people.map(peerName)].join(', ')}</Typography>
      </Box> : null}>
      {(list) => <HeaderSubmenu {...list} menu="slate" sheet={narrow} lines={slateLines} line={(item) => menuItem(item, closeSlateMenu)} />}
    </HeaderMenu>
    {linkPhotos && <Suspense fallback={null}><LinkPhotosDialog shareId={route} onClose={() => setLinkPhotos(false)} /></Suspense>}
    {syncedCards && <EnterpriseSlot name="canvas.syncedCards" shareId={route} boards={draftBoards} onClose={() => setSyncedCards(false)} />}
    <HeaderMenu label="Present" sheet={narrow} anchorEl={presentMenu} open={Boolean(presentMenu)} onClose={() => setPresentMenu(null)}
      footer={presentLeftOff ? PHONE_MORE_TOOLS : null}
      align="right" width={290} heading={narrow ? <Typography component="h2" sx={{ fontWeight: 800, fontSize: 18 }}>Present</Typography> : null}>
      {presentItems.flatMap((item, i) => {
        const close = () => setPresentMenu(null)
        if (item.group !== 'agent') return [menuItem(item, close)]
        // An agent's row: its card opens beside the Present button, once the menu has closed.
        const row = menuItem({ ...item, run: () => item.run(presentAnchor.current) }, close)
        return presentItems[i - 1]?.group === 'agent' ? [row]
          : [<Divider key="agents-divider" />, <ListSubheader key="agents-heading" disableSticky
            sx={{ lineHeight: '28px', bgcolor: 'transparent', fontSize: 12, fontWeight: 600 }}>{PLACE_GROUP_HEADING}</ListSubheader>, row]
      })}
    </HeaderMenu>
    {placeItems.view}

    {live.view}
    {walkthroughs.view}
    {report.view}
    {rooms && (roomOpen || askRoomOpen) && <Suspense fallback={null}>
      {roomOpen && <RoomChrome shareId={route} adopt={roomAdopted} slate={slate} onClose={() => { setRoomOpen(false); setRoomAdopted(null) }} />}
      {askRoomOpen && <AskTheRoomDialog shareId={route} open onClose={(added) => { setAskRoomOpen(false); if (added) setTold('Added a question for the room to the step.') }} />}
    </Suspense>}
    <Snackbar open={Boolean(told)} autoHideDuration={projectLinkOffer || told.includes('://') ? 12000 : 4000} onClose={(_, reason) => { if (reason !== 'clickaway') { setTold(''); setProjectLinkOffer(null) } }} message={told}
      action={projectLinkOffer && told === COPY_LINK_WORDS.projectCopied && <Button color="inherit" size="small" data-copy-project-link="" onClick={copyProjectLink}>{COPY_LINK_WORDS.projectChoice}</Button>}
      anchorOrigin={{ vertical: 'top', horizontal: 'center' }}
      // on a phone, below the notice about view mode (PhoneAppBanner lies above this bar, and would take the press)
      // (which also keeps clear of a phone's own bar at the top)
      sx={{ top: {
        xs: 'calc(72px + env(safe-area-inset-top, 0px) + var(--sb-phone-banner, calc(-64px - env(safe-area-inset-top, 0px))))',
        sm: 'calc(80px + env(safe-area-inset-top, 0px) + var(--sb-phone-banner, calc(-56px - env(safe-area-inset-top, 0px))))',
      } }}
      ContentProps={{ role: 'status', sx: { '& .MuiSnackbarContent-message': { overflowWrap: 'anywhere' } } }} />
    {projection && <Dialog fullScreen open onClose={() => setProjection(null)} slotProps={{ paper: { 'aria-label': 'Slate presentation' } }}>
      <Box sx={{ display: 'flex', justifyContent: 'flex-end', p: 1 }}><Button onClick={() => setProjection(null)}>Exit presentation</Button></Box>
      <CreativeSlate shareId={projection.shareId} readOnly onExitPresentation={() => setProjection(null)} />
    </Dialog>}
  </div>
}
