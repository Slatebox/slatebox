/* eslint-disable react/jsx-no-useless-fragment */
/* eslint-disable no-underscore-dangle */
/* eslint-disable no-nested-ternary */
import React, { Suspense, useEffect, useState } from 'react'
import { afterReloadShown, answerShownFor, takeAfterReloadMessage } from './common/after-reload-message.mjs'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { useTracker } from 'meteor/react-meteor-data'
import { Link, useLocation } from './router'
import { opensCanvasPage } from './common/canvas-frame.mjs'
import { ThemeProvider } from '@mui/material/styles'
import { useAtom, useAtomValue, useSetAtom } from 'jotai'
import CssBaseline from '@mui/material/CssBaseline'
import SwipeableDrawer from '@mui/material/SwipeableDrawer'
import AppBar from '@mui/material/AppBar'
import Toolbar from '@mui/material/Toolbar'
import Typography from '@mui/material/Typography'
import List from '@mui/material/List'
import Divider from '@mui/material/Divider'
import IconButton from '@mui/material/IconButton'
import MenuIcon from '@mui/icons-material/Menu'
import Box from '@mui/material/Box'
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft'
import CloseIcon from '@mui/icons-material/Close'
import AddIcon from '@mui/icons-material/Add'
import SaveIcon from '@mui/icons-material/Save'
import LoginIcon from '@mui/icons-material/Login'
import Drawer from '@mui/material/Drawer'
import ListSubheader from '@mui/material/ListSubheader'
import Button from '@mui/material/Button'

import ListItemButton from '@mui/material/ListItemButton'
import ListItemIcon from '@mui/material/ListItemIcon'
import ListItemText from '@mui/material/ListItemText'
import DashboardIcon from '@mui/icons-material/Dashboard'
import SchoolIcon from '@mui/icons-material/School'
import LibraryBooksIcon from '@mui/icons-material/LibraryBooks'
import HubOutlinedIcon from '@mui/icons-material/HubOutlined'
import FolderSpecialOutlinedIcon from '@mui/icons-material/FolderSpecialOutlined'
import CastForEducationOutlinedIcon from '@mui/icons-material/CastForEducationOutlined'
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline'

import SettingsIcon from '@mui/icons-material/Settings'
import GroupIcon from '@mui/icons-material/Group'
import ViewComfy from '@mui/icons-material/ViewComfy'
import Tooltip from '@mui/material/Tooltip'
import useMediaQuery from '@mui/material/useMediaQuery'
import CookieNotice from './components/CookieNotice'
import { CARD } from '../api/common/card-tokens.mjs'
import ChatWootConfig from './components/ChatWootConfig'
import HelpMenu from './components/HelpMenu'
import { CONNECT_AGENT_WORDS } from '../api/common/connect-agent-words.mjs'
import FeedbackButton from './components/feedback/FeedbackButton'
import ConnectionStatus from './components/ConnectionStatus'
import MessageListener from './components/MessageListener'
import CONSTANTS from '../api/common/constants'
import { useSaveYourWork } from './components/saveYourWork'
import sbTheme from './common/muiThemes'
import './common/main.css'
import MainPaper from './components/MainPaper'
import Beside from './common/Beside'

import {
  isSlateDrawerOpen,
  slateOutputOpen,
  whichSlatePanelIsExpanded,
  registrationDetails,
  onCanvas,
  globalMessage,
  mainDrawerOpen,
  currentSlate,
  isSlateEmbedded,
  isShareDialogOpen,
  canManageSlate,
  slateHuddleType,
  currentSlateName,
  slatePrivacy,
  isSnapshotOpen,
  connectAgentOpen,
  outstandingAIRequests,
  feedbackOpenAtom,
} from './jotai/atoms'

import { Organizations, SlateAccess } from '../api/common/models'
import AuthManager from '../api/common/AuthManager'

import getUserDisplayName from '../api/common/getUserName'
import { rememberSignedIn } from './common/signed-in-before.mjs'
import { enterpriseState } from '../api/common/edition.mjs'
import { educationActive } from '../api/education/active.mjs'
import { classesNavShown } from '../api/education/classroom-scope.mjs'
import { EDUCATION_METHODS } from '../api/education/method-names.mjs'
import { isStudentAccount } from '../api/common/student-account.mjs'
import useCoursesInFlight from '../api/client/coursesInFlight'
import { inFlightNav } from '../api/common/learn/in-flight.mjs'
import { lazy, lazyQuiet } from './common/guarded'
// logo color: #0F4C75
// The slate's toolbar (title, share, presence, the huddle): only on a slate, so it loads with the slate (prefetched at
// start on /new and /canvas/<id>, client/canvas-prefetch.js), never on the library, a course or a presentation.
const CanvasToolbarChunk = lazy(() => import('./components/CanvasToolbar'))
CanvasToolbarChunk.what = 'The bar over your slate'
const CanvasToolbar = (props) => <Suspense fallback={null}><CanvasToolbarChunk {...props} /></Suspense>
// The projects list in the side menu: for someone signed in only, so it loads then.
const ProjectsNavChunk = lazy(() => import('./components/projects/ProjectsNav'))
ProjectsNavChunk.what = 'Your list of projects'
const ProjectsNav = (props) => <Suspense fallback={null}><ProjectsNavChunk {...props} /></Suspense>
// You, at the header's far right: drawn only for someone signed in or a guest (it draws nothing for anyone else), so
// its menu, and the Slatebox Pro row's pay sheet with it, load then; a visitor reading the library or a course never
// downloads them. While it loads, a space the avatar's size keeps the header still.
const AccountMenuChunk = lazy(() => import('./components/AccountMenu'))
AccountMenuChunk.what = 'Your account menu'
// Send feedback: loaded the first time someone opens it (Help and support, Ask Slatebox: feedbackOpenAtom), then kept
// mounted so it closes as a dialog does. Its form, its screenshot capture and its words were in every page's first load
// (r9 /new TBT, 2026-12-14).
const FeedbackDialogChunk = lazy(() => import('./components/feedback/FeedbackDialog'))
FeedbackDialogChunk.what = 'Send feedback'
function FeedbackDialog() {
  const [opened, setOpened] = useAtom(feedbackOpenAtom)
  const [wanted, setWanted] = useState(false)
  useEffect(() => { if (opened) setWanted(true) }, [opened])
  return wanted || opened ? <Suspense fallback={null}><FeedbackDialogChunk again={Boolean(opened)} onClose={() => setOpened(null)} /></Suspense> : null
}
// Connect your agent (MCP): loaded the first time it is opened (the slate menu, the canvas menu: connectAgentOpen), then
// kept mounted so it closes as a dialog does. The sheet, its dialog and the install steps it reads were in every page's
// first load (perf/eager-headroom-1218); the menus' row needs only its words (connect-agent-words.mjs).
const ConnectAgentSheetChunk = lazy(() => import('./components/ConnectAgentSheet'))
ConnectAgentSheetChunk.what = 'Connect your agent'
function ConnectAgentSheet() {
  const [opened, setOpened] = useAtom(connectAgentOpen)
  const [wanted, setWanted] = useState(false)
  useEffect(() => { if (opened) setWanted(true) }, [opened])
  return wanted || opened ? <Suspense fallback={null}><ConnectAgentSheetChunk again={Boolean(opened)} onClose={() => setOpened(false)} /></Suspense> : null
}
// A self-hosted server's Move to Cloud button, its reasons sheet and its moved banner: each draws nothing on Slatebox
// Cloud, so they load after the page instead of with it.
// The first two hold a payment form, so they are not guarded yet, for the reason in App.jsx: Try again would make a second
// payment (server-upgrade.mjs; fix/one-payment-1221).
const MoveToCloudButtonChunk = React.lazy(() => import('./components/selfhost/MoveToCloudButton'))
const ReasonsSheetHostChunk = React.lazy(() => import('./components/selfhost/ReasonsSheetHost'))
const MovedBannerChunk = lazyQuiet(() => import('./components/selfhost/MovedBanner'))
const MoveToCloudButton = () => <Suspense fallback={null}><MoveToCloudButtonChunk /></Suspense>
const ReasonsSheetHost = () => <Suspense fallback={null}><ReasonsSheetHostChunk /></Suspense>
const MovedBanner = () => <Suspense fallback={null}><MovedBannerChunk /></Suspense>
const AccountMenu = ({ user, ...props }) => (user
  ? <Suspense fallback={<Box component="span" aria-hidden="true" sx={{ width: 40, height: 40, flex: 'none' }} />}><AccountMenuChunk {...props} /></Suspense>
  : null)
// The bell, and the team's name with its menu: for someone signed in only, so they load then too (2026-12-24). A slate's bar
// and the account menu carry the same two, so on My slates and on a slate they are here already. While they load, a space the
// bell's size, and the name as it will read.
const MessagesMenuChunk = lazy(() => import('./components/MessagesMenu'))
MessagesMenuChunk.what = 'Notifications'
const MessagesMenu = (props) => <Suspense fallback={<Box component="span" aria-hidden="true" sx={{ display: 'block', width: 40, height: 40, flex: 'none' }} />}><MessagesMenuChunk {...props} /></Suspense>
const HeaderTeamSwitcherChunk = lazy(() => import('./components/teams/TeamSwitcher').then((m) => ({ default: m.HeaderTeamSwitcher })))
HeaderTeamSwitcherChunk.what = 'Your team'
const HeaderTeamSwitcher = (props) => <Suspense fallback={<Typography noWrap sx={props.sx}>{props.name}</Typography>}><HeaderTeamSwitcherChunk {...props} /></Suspense>

// A team deletion this tab has a note of, or one that was begun, is followed by code of its own (teams/delete-outcome.mjs): almost no page
// has either. Where it does not load, the note stays, and the next page says how it went.
const teamDeletion = () => import('./components/teams/delete-outcome.mjs')
const deletionNoted = () => { try { return Boolean(window.sessionStorage.getItem('slatebox.deletingTeam')) } catch { return false } }

const shrunkDrawerWidth = '50px !important'
// The side menu's width, open.
const SIDE_MENU_WIDTH = 205

export default function Main() {
  const userName = React.useRef('')
  const drawerWidth = React.useRef(0)
  const canvasMounted = useAtomValue(onCanvas)
  const slate = useAtomValue(currentSlate)
  const embeddedSlate = useAtomValue(isSlateEmbedded)
  const [slateName, setSlateName] = useAtom(currentSlateName)
  const getSlatePrivacy = useAtomValue(slatePrivacy)
  const getSlateHuddleType = useAtomValue(slateHuddleType)
  const [openShareDialog, setOpenShareDialog] = useAtom(isShareDialogOpen) // useSelector((state) => state.openShareDialog)
  const getCanManageSlate = useAtomValue(canManageSlate) // useSelector((state) => state.canManageSlate)
  const setRegistrationDetails = useSetAtom(registrationDetails)
  const areAIRequestsOutstanding = useAtomValue(outstandingAIRequests)
  const [message, setGlobalMessage] = useAtom(globalMessage)
  // a message an action that ended in a full load left for this load (leaving a team: "You left <team>.")
  // (a long one, as a deleted team's answer with the ways to sign in, stays twice as long)
  useEffect(() => {
    const said = takeAfterReloadMessage(window.sessionStorage)
    if (said) setGlobalMessage({ visible: true, isSnackBar: true, ...afterReloadShown(said), autoHide: said.length > 120 ? 20000 : 10000 })
  }, [])
  // a team deletion whose answer its page could not hear: signed in as the person who deleted it, what is true (components/teams/delete-outcome.mjs)
  // (a page that has just loaded knows from the tab who it is before the server does: asked then, the server knows nobody)
  const signedInId = useTracker(() => (Meteor.loggingIn() ? null : Meteor.userId()))
  const followDeletion = async () => {
    const { takeDeleteOutcome } = await teamDeletion()
    // (stay: it is true until the words that end it take its place, so neither time nor a click takes it away)
    let deletingWords = ''
    return takeDeleteOutcome({
      storage: window.sessionStorage,
      signedInAs: () => Meteor.userId(),
      mine: () => Meteor.callAsync(CONSTANTS.methods.teams.mine),
      deleting: (words) => { deletingWords = words; setGlobalMessage({ visible: true, isSnackBar: true, text: words, severity: 'info', stay: true }) },
      show: (words) => {
        setGlobalMessage({ visible: true, isSnackBar: true, text: words, severity: 'info', autoHide: 20000 })
        // drawn: the second frame after it (none comes while the tab is in the background)
        return new Promise((drawn) => { window.requestAnimationFrame(() => window.requestAnimationFrame(drawn)) })
      },
    }).then((said) => {
      // it ended with nothing to say (signed out meanwhile, or no answer any more): a later load says how it went
      if (!said && deletingWords) setGlobalMessage((now) => (now?.text === deletingWords ? { ...now, visible: false } : now))
    })
  }
  useEffect(() => { if (signedInId && deletionNoted()) followDeletion().catch(() => {}) }, [signedInId])
  // their own team's deletion was begun and the team is still there: followed too, and said when it was not finished
  const begunTeam = useTracker(() => (signedInId && Organizations.findOne({ _id: Meteor.user()?.orgId, deletionBegunAt: { $exists: true } })?._id) || null, [signedInId])
  useEffect(() => {
    if (begunTeam) teamDeletion().then(({ followBegun }) => followBegun(window.sessionStorage, { user: Meteor.user(), team: Organizations.findOne({ _id: begunTeam }) }) && followDeletion()).catch(() => {})
  }, [begunTeam])
  // a session a deleted team's sign-on ended (another tab, a phone): why, and how to sign in, not a bare sign-out
  useEffect(() => {
    const handle = Accounts.onLoginFailure((details) => {
      const error = details?.error
      // not over the answer this load already shows (the tab that deleted the team: it names the same ways)
      if (error?.details?.ended && error.reason && !answerShownFor(error.reason)) setGlobalMessage({ visible: true, isSnackBar: true, text: error.reason, severity: 'info', autoHide: 20000 })
    })
    return () => handle?.stop?.()
  }, [])
  const [isMainDrawerOpen, setMainDrawerOpen] = useAtom(mainDrawerOpen)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  // On a canvas the app's menu opens over the canvas from the header's ≡.
  const [canvasNavOpen, setCanvasNavOpen] = useState(false)
  const setSlatePanel = useSetAtom(whichSlatePanelIsExpanded)
  const saveYourWork = useSaveYourWork()
  const narrow = useMediaQuery('(max-width:999.98px)')
  // const setVideoGuideOpen = useSetAtom(videoGuideOpen)
  const setSlateDrawerOpen = useSetAtom(isSlateDrawerOpen)
  const setSlateOutput = useSetAtom(slateOutputOpen)
  const setConnectAgent = useSetAtom(connectAgentOpen)

  // let noDrawer = useSelector(state => state.noDrawer) || false;
  const setSnapshotOpen = useSetAtom(isSnapshotOpen)
  // const [chatIsOpen, setChatOpen] = useAtom(isChatOpen)

  const location = useLocation()
  const isOnCanvas = canvasMounted
  // The frame (no main drawer, no page padding) is the canvas's from the first paint on a slate's address, before the
  // canvas page's chunk has mounted (canvas-frame.mjs); its toolbar still waits for the page.
  const frameOnCanvas = canvasMounted || opensCanvasPage(location.pathname)
  const isOnPresentPage = location.pathname.includes('/present/')

  const mdmq = useMediaQuery(sbTheme.breakpoints.up('md'))

  const slateAccess = useTracker(() => {
    // only with a session: the server publishes nothing to a visitor, so a public page's first round trip skips it
    if (Meteor.userId()) Meteor.subscribe(CONSTANTS.publications.slateAccess, {})
    return SlateAccess.find().fetch()
  })

  const loadedUser = useTracker(() => Meteor.user())
  if (loadedUser && userName.current === '' && !Meteor.loggingOut()) {
    userName.current = getUserDisplayName()
    drawerWidth.current = SIDE_MENU_WIDTH
  }
  // /signup makes a guest by itself, and the side menu comes with the guest: on a wide screen its room is kept from the
  // first drawing, so neither the page nor the header moves when it opens (2026-12-19: CLS 0.16).
  const menuComing = mdmq && !loadedUser && /^\/signup\/?$/.test(location.pathname)
  const menuWidth = menuComing ? SIDE_MENU_WIDTH : drawerWidth.current

  // Signed in to an account on this browser: the next sign-in page greets them as returning.
  useEffect(() => {
    if (loadedUser && loadedUser.isAnonymous === false) rememberSignedIn(globalThis.localStorage)
  }, [loadedUser?._id, loadedUser?.isAnonymous])

  const orgName = useTracker(() => {
    const org =
      Meteor.user() && Meteor.user().orgId ? Organizations.findOne() : null
    return org && org.name
  })

  const handleDrawerOpen = () => {
    if (mdmq) setMainDrawerOpen(true)
    else setMobileNavOpen(true)
  }

  const handleDrawerClose = () => {
    if (mdmq) setMainDrawerOpen(false)
    else setMobileNavOpen(false)
  }

  // A guest may name the slate; colours, exports and the rest ask them to save their work first,
  // as the settings themselves do.
  const guestAskedToSave = () => {
    if (!Meteor.user()?.isAnonymous) return false
    setRegistrationDetails({
      type: 'registration',
      registrationOpen: true,
      registrationMessage: `Save your work to use colors, exports, and sharing controls.`,
    })
    return true
  }
  // Slate settings, opened at one of its sections.
  const handleSettings = (section = 'settingsPanel') => {
    if (section !== 'settingsPanel' && guestAskedToSave()) return
    setSlatePanel(section)
    setSlateDrawerOpen(true)
  }
  // Export or Embed, from the slate menu.
  const handleOutput = (kind) => {
    if (guestAskedToSave()) return
    setSlateOutput(kind)
  }

  const handleSnapshots = () => {
    setSnapshotOpen(true)
  }

  // const handleChat = () => {
  //   setChatOpen(!chatIsOpen)
  // }

  // const showVideoGuides = (e) => {
  //   setVideoGuideOpen(true)
  // }

  // const handleSlateName = (e) => {
  //   // cause hook on Canvas to do the work to update
  //   setSlateName(e.target.value)
  // }

  const handleClose = () => {
    setGlobalMessage({
      visible: false,
      isSnackBar: true,
      text: '',
      severity: 'info',
      autoHide: 10000,
    })
  }

  // global message for AI requests
  // useEffect(() => {
  //   if (areAIRequestsOutstanding) {
  //     setGlobalMessage({
  //       visible: true,
  //       text: `Slatebox AI Is Working`,
  //       severity: 'info',
  //       autoHide: 60000,
  //     })
  //   } else {
  //     setGlobalMessage({
  //       visible: false,
  //       text: ``,
  //       severity: 'info',
  //     })
  //   }
  // }, [areAIRequestsOutstanding])

  // Add state variables for permission claims
  const [hasTeamManagementClaims, setHasTeamManagementClaims] = useState(false)
  const [hasTeamSlatesClaims, setHasTeamSlatesClaims] = useState(false)
  const [hasAdminClaim, setHasAdminClaim] = useState(false)

  // Add useEffect to handle async permissions check
  useEffect(() => {
    async function checkPermissions() {
      if (Meteor.userId()) {
        // Check team management claims
        const hasTeamClaims = await AuthManager.userHasClaim(Meteor.userId(), [
          CONSTANTS.claims.canEditUsers._id,
          CONSTANTS.claims.canViewUsers._id,
          CONSTANTS.claims.canRemoveUsers._id,
        ])
        setHasTeamManagementClaims(hasTeamClaims)

        // Check team slates claims
        const hasSlatesClaims = await AuthManager.userHasClaim(
          Meteor.userId(),
          [
            CONSTANTS.claims.admin._id,
            CONSTANTS.claims.canCopyTeamSlates._id,
            CONSTANTS.claims.canAddSlates._id,
          ]
        )
        setHasTeamSlatesClaims(hasSlatesClaims)

        // Check admin claim
        const isAdmin = await AuthManager.userHasClaim(Meteor.userId(), [
          CONSTANTS.claims.admin._id,
        ])
        setHasAdminClaim(isAdmin)
      }
    }

    checkPermissions()
  }, [Meteor.userId()])

  // The app's navigation: one list, shown in the drawer beside every page and, on a canvas, in the
  // menu the header's ≡ opens. A guest is offered only what a guest can use.
  const signedIn = Boolean(loadedUser && !loadedUser.isAnonymous)
  const guest = Boolean(loadedUser?.isAnonymous)
  // a verified teacher or staff member (free Slatebox Pro for education) calls their team a classroom
  const teaching = educationActive(loadedUser?.education)
  const team = teaching ? 'classroom' : 'team'
  const Team = teaching ? 'Classroom' : 'Team'
  // Classes in the menu (owner, 2026-12-05): a verified educator at once; a school address, a class team or a
  // co-teacher by the server's answer (education.classroomHint, the one Share to Classroom reads). Never a
  // student (their class view comes from their class link) or a guest.
  const student = isStudentAccount(loadedUser)
  const [classesHint, setClassesHint] = useState(null)
  useEffect(() => {
    if (!signedIn || teaching || student) return setClassesHint(null)
    let live = true
    Meteor.callAsync(EDUCATION_METHODS.classroomHint, { slateId: null }).then((hint) => { if (live) setClassesHint(hint) }, () => {})
    return () => { live = false }
  }, [loadedUser?._id, signedIn, teaching, student])
  // My courses (2): the courses in flight, started and not finished (owner, 2026-12-07), live; nothing at 0
  const myCourses = inFlightNav('My courses', useCoursesInFlight(Boolean(loadedUser?._id)))
  const showClasses = classesNavShown({ guest: !signedIn, student, reason: teaching ? 'educator' : classesHint?.reason, coTeacher: classesHint?.classes === true })
  const drawerItems = [
    {
      // On a phone too (phoneView.mjs, 2026-12-03).
      title: 'Create slate',
      path: '/new',
      icon: <AddIcon />,
      show: true,
      primary: true,
    },
    {
      title: 'My slates',
      path: '/',
      icon: <DashboardIcon />,
      show: true,
    },
    {
      // My courses (owner, 2026-12-05): in progress, finished, made by me, find and create. A guest's too: their
      // courses are kept on the server like a member's (pages/MyCourses.jsx). On a phone too, in the same menu.
      title: myCourses.text,
      label: myCourses.label,
      path: '/courses/mine',
      icon: <SchoolIcon />,
      show: Boolean(loadedUser),
    },
    {
      // Classes: rosters, class codes, sign-in cards, OneRoster and ClassLink (pages/Classes.jsx). Teachers only
      // (showClasses above). On a phone too, in the same menu.
      title: 'Classes',
      path: '/classes',
      icon: <CastForEducationOutlinedIcon />,
      show: showClasses,
    },
    {
      // Projects: drives of slates, with folders, shared like a drive. The open menu lists them under it.
      title: 'Projects',
      path: '/projects',
      icon: <FolderSpecialOutlinedIcon />,
      show: signedIn && !loadedUser?.isAnonymous,
      nested: (onNavigate) => <ProjectsNav key="projects-nav" onNavigate={onNavigate} />,
    },
    {
      // Deleted slates, kept 30 days to restore (server/trash): anyone with an account, a guest's too.
      title: 'Trash',
      path: '/trash',
      icon: <DeleteOutlineIcon />,
      show: Boolean(loadedUser),
    },
    {
      // The shared library: smart components, slates and presentations anyone can use, signed in or not.
      title: 'Library',
      path: '/library',
      icon: <LibraryBooksIcon />,
      show: true,
    },
    {
      // Outside agents and Google, connected once and invited onto any slate (enterprise code only).
      title: 'Integrations',
      path: '/integrations',
      icon: <HubOutlinedIcon />,
      show: signedIn && enterpriseState(Meteor.settings).unlocked && !isStudentAccount(loadedUser),
    },
    {
      title: loadedUser?.orgId ? `Manage ${team}` : `Create ${team}`,
      path: '/team',
      icon: <GroupIcon />,
      group: Team,
      show:
        signedIn &&
        (hasTeamManagementClaims ||
          (!loadedUser?.isAnonymous && !loadedUser?.orgId)),
    },
    {
      title: `${Team} slates`,
      path: '/team/slates',
      icon: <ViewComfy />,
      group: Team,
      show:
        signedIn && loadedUser?.orgId &&
        (hasTeamSlatesClaims ||
          slateAccess.find((sa) => sa.userId === Meteor.userId())),
    },
    {
      title: `${Team} settings`,
      path: '/team/settings',
      icon: <SettingsIcon />,
      group: Team,
      show: signedIn && hasAdminClaim && loadedUser?.orgId,
    },
  ].filter((item) => item.show)

  // The list itself. `collapsed` is the icon-only rail beside pages on a wide screen.
  const navList = ({ collapsed = false, onNavigate, extra = null } = {}) => {
    const rowSx = { mx: .5, mb: .25, borderRadius: 1, color: 'shell.ink',
      '&.Mui-selected, &.Mui-selected:hover': { color: 'shell.selectedInk', bgcolor: 'shell.selected' } }
    const row = (item) => {
      const isSelected = location.pathname === item.path
      if (item.primary && !collapsed) {
        return <Box component="li" key={item.path} sx={{ listStyle: 'none', px: 1, pb: 1 }}>
          <Button component={Link} to={item.path} onClick={onNavigate} fullWidth variant="contained" color="primary"
            disableElevation startIcon={item.icon} sx={{ borderRadius: 6, py: 1, fontWeight: 700 }}>{item.title}</Button>
        </Box>
      }
      const link = <Box component="li" key={item.path} sx={{ listStyle: 'none' }}><Tooltip placement="right" title={collapsed ? item.title : ''}>
        <ListItemButton component={Link} onClick={onNavigate} to={item.path} selected={isSelected}
          aria-current={isSelected ? 'page' : undefined} aria-label={item.label || undefined} sx={rowSx}>
          <ListItemIcon sx={{ color: 'inherit' }}>{item.icon}</ListItemIcon>
          <ListItemText primary={item.title} sx={{ ml: -2, color: 'inherit' }} />
        </ListItemButton>
      </Tooltip></Box>
      // A row with its own list under it (Projects: the person's drives), when the menu is open.
      return item.nested && !collapsed ? [link, item.nested(onNavigate)] : link
    }
    const groups = [...new Set(drawerItems.filter((item) => item.group).map((item) => item.group))]
    return <List aria-label="Pages">
      {drawerItems.filter((item) => !item.group).map(row)}
      {extra && <Box component="li" sx={{ listStyle: 'none' }}>{extra}</Box>}
      {groups.map((group) => <React.Fragment key={group}>
        {!collapsed && <ListSubheader disableSticky sx={{ bgcolor: 'transparent', color: 'shell.secondaryInk',
          lineHeight: '32px', fontSize: 12, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase' }}>{group}</ListSubheader>}
        {drawerItems.filter((item) => item.group === group).map(row)}
      </React.Fragment>)}
    </List>
  }


  const closeCanvasNav = () => setCanvasNavOpen(false)
  const canvasNav = (
    <Drawer anchor="left" open={canvasNavOpen} onClose={closeCanvasNav}
      slotProps={{ paper: { role: 'dialog', 'aria-modal': true, 'aria-label': 'Menu', sx: { width: 'min(300px, calc(100vw - 48px))', bgcolor: 'shell.surface', color: 'shell.ink',
        backgroundImage: 'none', display: 'flex', flexDirection: 'column' } } }}>
      <Box component="nav" aria-label="Slatebox" sx={{ display: 'flex', flexDirection: 'column', minHeight: '100%' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, px: 1.5, minHeight: 64, borderBottom: 1, borderColor: 'shell.border' }}>
          <IconButton color="inherit" aria-label="Close menu" onClick={closeCanvasNav}><CloseIcon /></IconButton>
          <img src="/brand/slatebox.svg" alt="" width="26" height="26" />
          <Typography sx={{ fontWeight: 750, letterSpacing: '-.04em', fontSize: 21 }}>Slatebox</Typography>
        </Box>
        {guest && <Box sx={{ m: 1.5, mb: .5, p: 1.5, border: 1, borderColor: 'shell.border', borderRadius: 2 }}>
          <Typography variant="body2" sx={{ mb: 1.25 }}>You are working as a guest. Save your work to keep your slates in an account.</Typography>
          <Button fullWidth variant="contained" color="primary" disableElevation startIcon={<SaveIcon />} sx={{ borderRadius: 6 }}
            onClick={() => { closeCanvasNav(); saveYourWork() }}>Save your work</Button>
        </Box>}
        <Box sx={{ pt: 1 }}>{navList({ onNavigate: closeCanvasNav, extra: narrow && signedIn ? <MessagesMenu variant="row" onFollow={closeCanvasNav} /> : null })}</Box>
        {!loadedUser && <List><Box component="li" sx={{ listStyle: 'none' }}><ListItemButton component={Link} to="/login" onClick={closeCanvasNav} sx={{ mx: .5, borderRadius: 1 }}>
          <ListItemIcon sx={{ color: 'inherit' }}><LoginIcon /></ListItemIcon><ListItemText primary="Sign in" sx={{ ml: -2 }} />
        </ListItemButton></Box></List>}
        <Box sx={{ flex: 1 }} />
        {/* Connect your own agent to Slatebox over MCP, guests too (ConnectAgentSheet) */}
        <List sx={{ borderTop: 1, borderColor: 'shell.border' }}>
          <Box component="li" sx={{ listStyle: 'none' }}>
            <ListItemButton onClick={() => { closeCanvasNav(); setConnectAgent(true) }} sx={{ mx: .5, borderRadius: 1 }} data-connect-agent-nav="">
              <ListItemIcon sx={{ color: 'inherit' }}><HubOutlinedIcon /></ListItemIcon>
              <ListItemText primary={CONNECT_AGENT_WORDS.label} sx={{ ml: -2 }} />
            </ListItemButton>
          </Box>
          <HelpMenu onDone={closeCanvasNav} />
        </List>
      </Box>
    </Drawer>
  )

  // if (!userName.current && !Meteor.loggingIn() && !Meteor.user()) {
  //   createAnonymousUser()
  // }

  const appBarAndDrawer = (
    <>
      <AppBar
        position="fixed"
        sx={{
          bgcolor: 'shell.surface',
          color: 'shell.ink',
          boxShadow: 'none',
          borderBottom: 1, borderColor: 'shell.border',
          zIndex: (theme) => theme.zIndex.drawer + 1,
          transition: (theme) =>
            theme.transitions.create(['width', 'margin'], {
              easing: theme.transitions.easing.sharp,
              duration: theme.transitions.duration.leavingScreen,
            }),
          ...(isMainDrawerOpen && mdmq &&
            !frameOnCanvas && {
              marginLeft: `${menuWidth}px`,
              width: `calc(100% - ${menuWidth}px)`,
              transition: (theme) =>
                theme.transitions.create(['width', 'margin'], {
                  easing: theme.transitions.easing.sharp,
                  duration: theme.transitions.duration.enteringScreen,
                }),
            }),
        }}
      >
        {isOnCanvas ? <CanvasToolbar slate={slate} user={loadedUser} title={slateName} privacy={getSlatePrivacy}
          manage={getCanManageSlate} busy={areAIRequestsOutstanding} huddle={getSlateHuddleType} onSettings={handleSettings} onOutput={handleOutput}
          onHistory={handleSnapshots} onShare={() => setOpenShareDialog(true)}
          onRename={setSlateName} navOpen={canvasNavOpen} onOpenNav={() => setCanvasNavOpen(true)} /> :
          <Toolbar sx={{ gap: 1.5, minHeight: '64px !important', '@media (max-width:359.95px)': { gap: 0.5, px: 1 } }}>
            {loadedUser && (!mdmq || !isMainDrawerOpen) && <IconButton color="inherit" aria-label="Open navigation" onClick={handleDrawerOpen}><MenuIcon /></IconButton>}
            <Box component={Link} to="/" aria-label="My slates" sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, color: 'inherit', textDecoration: 'none' }}>
              <img src="/brand/slatebox.svg" alt="" width="29" height="29" />
              {/* On a small phone the mark alone, so the header's buttons always fit */}
              <Typography sx={{ fontWeight: 750, letterSpacing: '-.04em', fontSize: 22, '@media (max-width:419px)': { display: 'none' } }}>Slatebox</Typography>
            </Box>
            {/* the current team; with two or more teams, a menu to switch (components/teams/TeamSwitcher) */}
            {orgName && mdmq && <HeaderTeamSwitcher name={orgName} sx={{ color: 'shell.secondaryInk', borderLeft: 1, borderColor: 'shell.border', pl: 2 }} />}
            <Box sx={{ flex: 1 }} />
            {/* A self-hosted install: its administrator may move the team to Slatebox Cloud */}
            {signedIn && <MoveToCloudButton />}
            {signedIn && <MessagesMenu />}
            {/* one line at every width: on a phone, Save */}
            {guest && <Button variant="outlined" color="inherit" startIcon={<SaveIcon />} onClick={saveYourWork} aria-label="Save your work" sx={{ whiteSpace: 'nowrap', flexShrink: 0 }}>
              Save<Box component="span" sx={{ whiteSpace: 'pre', '@media (max-width:599px)': { display: 'none' } }}> your work</Box>
            </Button>}
            {/* Send feedback, one click from every page */}
            <FeedbackButton />
            <AccountMenu user={loadedUser} sheet={narrow} />
          </Toolbar>}
      </AppBar>
      {/* Self-hosted, for its administrator: the Do more sheet and the move panel, on every page (the canvas included), opened by the header or a hint */}
      {signedIn && <ReasonsSheetHost />}
      {isOnCanvas && canvasNav}
      {menuComing && <Box aria-hidden="true" data-side-menu-room=""
        sx={{ width: isMainDrawerOpen ? `${menuWidth}px` : shrunkDrawerWidth, flexShrink: 0, boxSizing: 'border-box', bgcolor: 'shell.surface', borderRight: 1, borderColor: 'divider' }} />}
      {Meteor.user() && !embeddedSlate && !frameOnCanvas && (
        <SwipeableDrawer
          variant={mdmq ? "permanent" : "temporary"}
          anchor="left"
          sx={{
            width:
              !mdmq ? 0 : isMainDrawerOpen && !frameOnCanvas
                ? `${drawerWidth.current}px`
                : shrunkDrawerWidth,
            marginTop: frameOnCanvas ? shrunkDrawerWidth : '0px',
            flexShrink: 0,
            '& .MuiDrawer-paper': {
              bgcolor: 'shell.surface',
              color: 'shell.ink',
              width:
                (!mdmq || isMainDrawerOpen) && !frameOnCanvas
                  ? `${drawerWidth.current}px`
                  : shrunkDrawerWidth,
              boxSizing: 'border-box',
              overflowX: 'hidden',
              whiteSpace: 'nowrap',
              transition: (theme) =>
                theme.transitions.create('width', {
                  easing: theme.transitions.easing.sharp,
                  duration: theme.transitions.duration.enteringScreen,
                }),
              ...(isMainDrawerOpen && !frameOnCanvas
                ? {}
                : {
                    transition: (theme) =>
                      theme.transitions.create('width', {
                        easing: theme.transitions.easing.sharp,
                        duration: theme.transitions.duration.leavingScreen,
                      }),
                    width: (theme) => theme.spacing(7),
                  }),
            },
          }}
          open={(mdmq ? isMainDrawerOpen : mobileNavOpen) && !frameOnCanvas}
          onOpen={handleDrawerOpen}
          onClose={handleDrawerClose}
        >
          <>
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'flex-end',
                padding: '12px',
                minHeight: '64px',
                bgcolor: 'shell.surface',
              color: 'shell.ink',
                borderBottom: 1, borderColor: 'shell.border',
              }}
            >
              <IconButton aria-label="Collapse navigation" color="inherit" onClick={handleDrawerClose}>
                <ChevronLeftIcon />
              </IconButton>
            </Box>
            <Divider />
          </>
          {navList({ collapsed: mdmq && !isMainDrawerOpen, onNavigate: () => { if (!mdmq) handleDrawerClose() } })}
          <Box sx={{ flex: 1 }} />
          <List sx={{ borderTop: 1, borderColor: 'shell.border' }}><HelpMenu collapsed={mdmq && !isMainDrawerOpen} /></List>
        </SwipeableDrawer>
      )}
    </>
  )

  return (
    <Box
      sx={{
        display: 'flex',
        height: '100vh',
        // The page beside a slate reaches 64px past the foot (MainPaper: a screen's height, under the header). hidden can
        // still be scrolled, by a focus, a find in the page or anything brought into view, and nothing scrolled it back:
        // the slate stood under the header with an empty strip below. clip cannot be.
        overflow: 'hidden',
        '@supports (overflow: clip)': { overflow: 'clip' },
        position: 'fixed',
        width: '100%',
        top: 0,
        left: 0,
      }}
    >
      <CssBaseline />
      <ChatWootConfig />
      <ThemeProvider theme={sbTheme} defaultMode="light">
        {!isOnPresentPage && <ConnectionStatus />}
        {!embeddedSlate && appBarAndDrawer}
        <MainPaper
          isOnCanvas={isOnCanvas}
          embeddedSlate={embeddedSlate}
          loadedUser={loadedUser}
        />
        <MessageListener />
        {/* Send feedback: opened from Help and support or from Ask Slatebox (feedbackOpenAtom) */}
        {!embeddedSlate && <FeedbackDialog />}
        {/* Connect your agent (MCP): from the slate menu and the canvas menu (connectAgentOpen) */}
        {!embeddedSlate && <ConnectAgentSheet />}
        <Beside>
        {/* After a move to Slatebox Cloud, when the administrator switched it on */}
        {!embeddedSlate && !frameOnCanvas && <MovedBanner />}
        {!slate?.options?.isEmbedded && !embeddedSlate && (
          // The cookie notice: a small card in the corner, and on a phone one slim line along the
          // foot that the canvas pages leave room for (main.css --sb-cookie-strip), so it never
          // lies over + Add, the bar or the message box.
          <CookieNotice sx={theme => ({
            '&.sb-cookie': {
              position: 'fixed', right: 'max(12px, env(safe-area-inset-right))',
              bottom: 'max(12px, env(safe-area-inset-bottom)) !important',
              zIndex: theme.zIndex.drawer + 2, display: 'flex', alignItems: 'center', gap: 1.5,
              width: 'max-content', maxWidth: 'calc(100vw - 24px)', boxSizing: 'border-box',
              p: `10px ${CARD.barPadX}px`, fontSize: 13, lineHeight: 1.4, margin: 0, borderRadius: `${CARD.radius}px`,
              bgcolor: '#fffef8', color: '#193c2f', border: '1px solid #a5bba7',
              boxShadow: '0 4px 18px #182b2026',
              ...theme.applyStyles('dark', { bgcolor: '#263c30', color: '#f5f3e9', borderColor: '#667d68' }),
              [theme.breakpoints.down('sm')]: { left: 'max(8px, env(safe-area-inset-left))', right: 'max(8px, env(safe-area-inset-right))', bottom: 'max(8px, env(safe-area-inset-bottom)) !important', width: 'auto', maxWidth: 'none', height: 40, p: '0 4px 0 14px', gap: 1, borderRadius: 20, boxShadow: '0 2px 10px #182b201f' },
            },
            '& .sb-cookie-text': { m: 0, minWidth: 0, flex: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' },
            '& button': { whiteSpace: 'nowrap', cursor: 'pointer', border: 0, margin: 0, flex: 'none' },
            // Got it is a finger's size to touch (44px each way) however slim it is drawn: its touch area reaches past it.
            '& #rcc-confirm-button': { position: 'relative', minWidth: 44 },
            '& #rcc-confirm-button::after': { content: '""', position: 'absolute', top: '50%', left: '50%', width: 'max(100%, 44px)', height: 'max(100%, 44px)', transform: 'translate(-50%, -50%)' },
            [theme.breakpoints.down('sm')]: { '& #rcc-confirm-button': { padding: '4px 14px !important', borderRadius: '16px !important', fontSize: 13, lineHeight: '24px' } },
          })} />
        )}
        </Beside>
      </ThemeProvider>
    </Box>
  )
}
