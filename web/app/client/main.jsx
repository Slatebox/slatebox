/* eslint-disable no-underscore-dangle */
// First: every later import() names the build this page runs (imports/api/common/client-arch.mjs).
import './arch-pin'
// The engine's own stylesheet, before the app's (common/main.css overrides it): a line's end handles stay hidden until
// the line is hovered or selected, a culled note is out of paint, shadows rest while the view moves. Without it every
// line's ends showed and caught the pointer (owner report 2026-12-07, group-edit).
import 'slateboxjs/dist/slateboxjs.css'
import React, { Suspense, lazy, startTransition, use, useEffect, useRef } from 'react'
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { createRoot } from 'react-dom/client'
import { Provider, useAtom } from 'jotai'
import { BrowserRouter as Router, Navigate, Outlet, Routes, Route, useLocation } from '../imports/ui/router'
import { startQuickReconnect } from '../imports/api/client/quick-reconnect.mjs'
import { ThemeProvider, useColorScheme } from '@mui/material/styles'
import { CacheProvider } from '@emotion/react'
// The app's styles go through its own copy of Emotion's cache, which runs stylis without Meteor's live-binding setters
// (about 115 ms of a phone's load of /courses: scripts/emotion-cache-vendor.mjs says why).
import appEmotionCache from '../imports/ui/common/appEmotionCache.mjs'
import CssBaseline from '@mui/material/CssBaseline'
import Snackbar from '@mui/material/Snackbar'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Box from '@mui/material/Box'
import sbTheme from '../imports/ui/common/muiThemes'
import App from '../imports/ui/App'
import GetStarted from '../imports/ui/pages/GetStarted'
import StartSaveReturn from '../imports/ui/pages/StartSaveReturn'
import SlateLoading from '../imports/ui/components/SlateLoading'
import StartStalled, { useStartWait } from '../imports/ui/components/StartStalled'
import RouteLoading from '../imports/ui/components/RouteLoading'
import { useTracker } from 'meteor/react-meteor-data'
import { creationRoute } from '../imports/api/common/first-slate-route.mjs'
import { arrival, savingFromStart, storedStart, wideScreen } from '../imports/api/client/start-arrival.mjs'
import { signInWords } from '../imports/api/common/start-top.mjs'
import { rememberProjectForNew } from '../imports/api/client/pendingProject.mjs'
import CONSTANTS from '../imports/api/common/constants'
import GuestStartGate from '../imports/ui/components/GuestStartGate'
import PhoneViewGate from '../imports/ui/components/PhoneViewGate'
import { readBuildHash } from '../imports/ui/components/library/build/build-hash.mjs'
import PhoneAppBanner from '../imports/ui/components/PhoneAppBanner'
import StillYou from '../imports/ui/components/StillYou'
import Beside from '../imports/ui/common/Beside'
import { lazyQuiet } from '../imports/ui/common/guarded'
import { unreached } from '../imports/api/common/unreached.mjs'
// Slatebox on this device: opens offline in a normal tab, no install needed (docs/offline.md).
import { registerOffline } from '../imports/api/client/offlineDevice'
import { SsoDone, SsoGate } from '../imports/ui/sso/sso'
// Slatebox Cloud's first-party growth funnel; nothing on a self-hosted server. It draws nothing, so it loads after the
// page (its funnel rules, about 90 KB, were in every page's first load: r9 /new TBT, 2026-12-14); where the visit
// started is read in the first load (landing.mjs), before the router can change the address.
import '../imports/api/client/landing.mjs'
// A slate's fonts are files of this app, never a font host's (set before any slate is made).
import '../imports/api/client/hostFonts.mjs'
// Continue with Google / GitHub / Microsoft: its login hooks load with the page, before a redirect's login ends
import SocialSignInReturn from '../imports/ui/social/SocialSignInReturn'
import { globalMessage } from '../imports/ui/jotai/atoms'
import { closesFor } from '../imports/ui/jotai/notices.mjs'
import { followAccounts } from '../imports/ui/jotai/notices-of.mjs'
import { handOffAfter, leaveServerHead, leaveServerTitle, markPageDrawn } from '../imports/api/client/page-drawn.mjs'
import { authShellLost, dropAuthShell } from '../imports/api/common/auth-shell-here.mjs'
import { leaveShell } from '../imports/ui/pages/shellHandover.mjs'
import { dropServerArchBar } from '../imports/api/client/arch-bar-hand-off.mjs'
import { homeStart, startPage } from '../imports/api/client/first-load.mjs'
import { dropSplash } from '../imports/api/client/boot-splash.mjs'
import { slicedImport } from '../imports/api/client/sliced-import-meteor'
// A network that drops WebSockets: the next try goes straight to plain requests.
import '../imports/api/client/socketFallback'
// Sign out, and a session ending while a page is open, lead to the sign-in page.
import '../imports/api/client/signOut'
import { useMayStartGuest } from '../imports/api/client/signOut'
// The account of the person signed in, its team with it, for as long as the page is open.
import '../imports/api/client/accountFeed'
// Loads the enterprise/ browser chunk after start where the server says it runs (Cloud, and every
// self-hosted install whose build carries it); elsewhere nothing loads.
import './enterprise'
// On /new and /canvas/<id>: the slate's chunks are fetched at start, together (imports/api/client/first-load.mjs).
import './canvas-prefetch'

// A slate made from a brief or a source (/new#…, /new/<kind>): it reaches the engine and the Mermaid planner, so it
// loads with its route (prefetched at start on /new, client/canvas-prefetch.js), never on the library or a course.
const NewCreativeSlate = lazy(() => import('../imports/ui/pages/NewCreativeSlate'))
// An LMS launch's pages (server/lti: sign in, the content picker, a teacher's class) load with their routes: about 32 KB
// minified with the MUI parts only they use, never in another page's first load (perf/app-eager-headroom-1217).
const ltiPage = name => lazy(() => import('../imports/ui/lti/lti').then(lti => ({ default: lti[name] })))
const LtiDone = ltiPage('LtiDone')
const LtiRejoin = ltiPage('LtiRejoin')
const LtiPick = ltiPage('LtiPick')
const LtiClass = ltiPage('LtiClass')
// A newer release and this open page: after the page, so nothing of it is in the first load.
const ReleaseNotice = lazyQuiet(() => import('../imports/ui/components/ReleaseNotice'))
// The growth beacon (above: it loads after the page)
const GrowthBeacon = lazyQuiet(() => import('../imports/ui/components/GrowthBeacon'))
// The words on the browser's tab: after the page, so nothing of it is in the first load.
const PageTitle = lazyQuiet(() => import('../imports/ui/components/PageTitle'))
// The start page's question (/new for a first-time visitor): the server sends its words and jobs in the page itself
// (server/first-load/new-shell.mjs), so it reads at once while this loads (prefetched at start on /new).
const FirstSlate = lazy(() => import('../imports/ui/pages/FirstSlate'))
// Its modules first, in slices (CreationEntry waits for them): run by that import() in one go they were /new's longest task
// (about 45 ms, 180 on a phone; 2026-12-22). By the time the page is drawn, its import() finds them all run.
let startParts = null
const startPageParts = () => { startParts ??= slicedImport(module, '../imports/ui/pages/FirstSlate', () => import('../imports/ui/pages/FirstSlate'), { pauseFirst: true }); return startParts }
// A diagram carried in a link's fragment, drawn with no sign-up (skills/draw-diagram)
const DrawLink = lazy(() => import('../imports/ui/pages/DrawLink'))
// Sign in: its own page, loaded when opened (the library, a course and /new never need it first).
// Its modules run in slices: the form the server painted stays alive under the person's fingers meanwhile.
const Login = lazy(() => slicedImport(module, '../imports/ui/pages/Login', () => import('../imports/ui/pages/Login')))
// Pages a first visit to a slate never opens: each loads when its route is first opened.
const Present = lazy(() => import('../imports/ui/pages/Present'))
// a link anyone can open (/s/<id>, the server's own page): its presentation, and a copy of one's own
const SharedPresent = lazy(() => import('../imports/ui/pages/SharedPresent'))
const SharedCopy = lazy(() => import('../imports/ui/pages/SharedCopy'))
const LibraryPlay = lazy(() => import('../imports/ui/pages/LibraryPlay'))
const Workshops = lazy(() => import('../imports/ui/pages/DecisionWorkshopPage.jsx'))
const OpenTip = lazy(() => import('../imports/ui/pages/OpenTip'))
const OAuthConsent = lazy(() => import('../imports/ui/pages/OAuthConsent'))
const DeviceSignIn = lazy(() => import('../imports/ui/pages/DeviceSignIn'))
const TeamMoveResults = lazy(() => import('../imports/ui/pages/TeamMoveResults'))
const TeamMoveJoin = lazy(() => import('../imports/ui/pages/TeamMoveJoin'))
// Slatebox Classes: a student joining with a class link or a sign-in card, and the end of a Clever or ClassLink sign-in
const ClassJoin = lazy(() => import('../imports/ui/pages/ClassJoin'))
const ClassesSignedIn = lazy(() => import('../imports/ui/pages/ClassJoin').then((m) => ({ default: m.ClassesSignedIn })))
const SchoolSignInProblem = lazy(() => import('../imports/ui/pages/ClassJoin').then((m) => ({ default: m.SchoolSignInProblem })))

// /new: a brief or a source opens it; a retired source goes back to /new; with no hash, the first run for
// someone who has not answered it (first-slate-route.mjs), else a blank slate.
function CreationEntry({ alias = false }) {
  const { search, hash } = useLocation()
  // Who is here: nobody yet, a guest, or a member (whose next slate is blank: the first run is for newcomers).
  const account = useTracker(() => {
    if (Meteor.loggingIn()) return { loading: true }
    if (!Meteor.userId()) return { profileStart: null }
    if (!Meteor.subscribe(CONSTANTS.publications.users.me).ready()) return { loading: true }
    const user = Meteor.user()
    if (typeof user?.isAnonymous !== 'boolean') return { loading: true }
    return { profileStart: user.profile?.start ?? null, member: !user.isAnonymous, tiles: user.profile?.startTiles ?? 0 }
  }, [])
  const mayStart = useMayStartGuest()
  // Decided once per address: the first run makes the guest itself (a login), and must not be swapped out while it does.
  const decided = useRef(null)
  // "Add a slate" in a project opens /new?projectId=: the new slate's first save files it there. /new
  // without one forgets an earlier choice, so a slate started from the menu stays in My slates.
  useEffect(() => {
    if (alias) return
    try { rememberProjectForNew(window.sessionStorage, new URLSearchParams(search).get('projectId')) } catch { /* no storage */ }
  }, [alias, search])
  // (only while it holds the page back: once the start page is chosen, its own steps have their limits)
  const stalled = useStartWait(Boolean(account.loading) && !alias && !decided.current, 'account')
  if (alias) return <Navigate replace to={'/new' + search + hash} />
  if (decided.current?.at !== search + hash) decided.current = null
  const route = decided.current?.route ?? creationRoute({ ...arrival(), door: Meteor.settings.public?.design?.on === true, hash, search, profileStart: account.profileStart, member: account.member, startSave: savingFromStart(), typed: signInWords(window.localStorage, window.sessionStorage) !== '', stored: storedStart(), tiles: account.tiles, wide: wideScreen() })
  if (!account.loading && (route === 'first' || route === 'blank' || route === 'saved')) decided.current ??= { at: search + hash, route }
  // another page than the start page: the canvas needn't wait for that one (first-load.mjs startLine)
  if (!account.loading && route !== 'first') startPage.stands()
  // (its tags stay: the site's ref-pass adds them to the old Friday link, and a launch-day welcome reads them)
  if (route === 'retired') return <Navigate replace to={`/new${search}`} />
  // Building a smart component (/new#build): on a phone, a note instead (PhoneViewGate), before any guest is made.
  if (route === 'brief' && readBuildHash(hash)) return <PhoneViewGate><GuestStartGate><NewCreativeSlate fromBrief /></GuestStartGate></PhoneViewGate>
  if (route === 'brief') return <GuestStartGate><NewCreativeSlate fromBrief /></GuestStartGate>
  // A session resuming: its answer is read before choosing.
  if (account.loading && !decided.current) return <Box component="main">{stalled ? <StartStalled /> : <SlateLoading />}</Box>
  // a guest who just saved their account from the start page, with no tile: their last slate, or the start page
  if (route === 'saved') return <StartSaveReturn />
  // (not for someone the gate sends to sign in: they need none of it)
  if (route === 'first' && (mayStart || Meteor.userId() || Meteor.loggingIn())) use(startPageParts())
  return <GuestStartGate>{route === 'first' ? <FirstSlate /> : <GetStarted />}</GuestStartGate>
}

// The server's own page (/library, an item's page, /courses: server/seo/library-crawl.mjs) stays on screen until the
// app has drawn that page (each marks it, page-drawn.mjs). This is the safety net: leaving the first address hands
// off at once, and nothing keeps it longer than 12 s. Leaving the first address before the canvas took over a Living
// architecture slate's bar (server/first-load/arch-bar-shell.mjs) takes that bar away too.
function ServerPageHandOff() {
  const { pathname } = useLocation()
  const first = useRef(pathname)
  const title = useRef(document.title)
  useEffect(() => handOffAfter(window), [])
  useEffect(() => { if (pathname !== first.current) leaveServerTitle(title.current) }, [pathname])
  useEffect(() => { if (pathname !== first.current) leaveServerHead() }, [pathname])
  useEffect(() => { if (pathname !== first.current) markPageDrawn() }, [pathname])
  useEffect(() => { if (pathname !== first.current) dropServerArchBar(document, { unlessTaken: true }) }, [pathname])
  // the sign-in or sign-up form the server painted belongs to its own address (server/first-load/auth-shell.mjs)
  useEffect(() => { if (pathname !== first.current) dropAuthShell() }, [pathname])
  // the start page's question the server painted belongs to the start page (server/first-load/new-shell-early.mjs)
  useEffect(() => { if (!/^\/(?:new|start)?\/?$/.test(pathname)) leaveShell() }, [pathname])
  return null
}

// A first visit on / (the site's "Open app", 2026-12-13): the server showed the start page's question and named where the
// app goes (first-load.mjs homeStart: /new with the arrival tags, what / -> /start -> /new would reach for someone with no
// session). The app goes straight there before it draws anything, so the question stays on screen until the start page
// draws it again. Read once, at the first address; any later visit to / is My slates as before.
function HomeStart({ children }) {
  const { pathname } = useLocation()
  const start = useRef(undefined)
  if (start.current === undefined) start.current = homeStart(document, pathname)
  useEffect(() => { if (pathname !== '/') start.current = null }, [pathname])
  if (start.current && pathname === '/') return <Navigate replace to={start.current} />
  return children
}

// New AppWrapper component
// Starts the small reconnect helper once for every route outside <App/> (quick-reconnect.mjs), then renders the
// matched route. These pages have no ConnectionStatus/full watch; without it a page loaded offline would fall back to
// Meteor's default backoff (up to ~5 min) and ignore 'online', so a sign-in could arrive long after the network is
// back. It stands down by itself wherever the full watch runs, so there is never a duplicate 'online' handler.
function OutsideShell() {
  useEffect(() => startQuickReconnect(), [])
  return <Outlet />
}

function AppWrapper() {
  const [message, setGlobalMessage] = useAtom(globalMessage)
  const { mode, setMode } = useColorScheme()
  // The page's boot splash (client/main.html #sb-boot) hides itself by CSS once #react-target holds anything;
  // drawn at mount, it goes. A route still loading (RouteLoading) holds it on screen until its page draws.
  useEffect(() => dropSplash(), [])
  useEffect(() => {
    const handleKeyPress = (e) => {
      if (e.metaKey && e.key === 'j') {
        setMode(mode === 'dark' ? 'light' : 'dark')
      }
    }

    window.addEventListener('keydown', handleKeyPress)
    return () => {
      window.removeEventListener('keydown', handleKeyPress) 
    }
  }, [mode, setMode])
  useEffect(() => followAccounts({ Accounts, Meteor, set: setGlobalMessage }), [setGlobalMessage])
  const handleClose = () => {
    message.onClose?.()
    setGlobalMessage({
      visible: false,
      closed: message,
      isSnackBar: true,
      text: '',
      severity: 'info',
      autoHide: 10000,
    })
  }

  return (
    <>
      <Snackbar
        key={message.turn ?? 0}
        // place 'course': a course being played keeps its title and bar along the top, so the toast sits bottom left
        // (above Back and Next on a phone) instead of over them (guestRegistration.mjs afterSavePlace)
        anchorOrigin={message.place === 'course' ? { vertical: 'bottom', horizontal: 'left' } : {
          vertical: 'top',
          horizontal: 'center',
        }}
        open={message.visible}
        // stay: what it says is not said again (changes that could not be saved, with their download): closed only by its own buttons
        // waits: until what it waits for is over (whoever said it takes it away) or its button is pressed
        // leaves: ... or after this long (ms), but never by a click beside it
        onClose={(_event, reason) => { if (closesFor(message, reason, document.hasFocus())) handleClose() }}
        id="sbGlobalMessage"
        data-place={message.place || undefined}
        autoHideDuration={message.stay ? message.leaves ?? null : message.waits ? null : message.autoHide || 10000}
        sx={{
          position: 'fixed',
          zIndex: 10000,
          // under the header, never over its buttons (Huddle, Ask Slatebox, Share)
          ...(message.place !== 'course' && { top: { xs: 68, sm: 76 } }),
          ...(message.place === 'course' && { bottom: { xs: 80, sm: 24 }, maxWidth: { sm: 520 } }),
          // (clear of the notes it is about: ui/common/clearOfNotes.mjs)
          ...(message.at?.top !== undefined && { top: { xs: Number(message.at.top), sm: Number(message.at.top) } }),
          ...(message.at?.bottom !== undefined && { top: { xs: 'auto', sm: 'auto' }, bottom: { xs: Number(message.at.bottom), sm: Number(message.at.bottom) } }),
        }}
      >
        {/* message.action: one way on, e.g. a refusal's "Top up" (PayNotice.jsx usePayAction) */}
        <Alert severity={message.severity}
          sx={{
            ...(message.stay && { maxWidth: 520 }),
            // the app's own surface, not the kit's pale blue
            ...(message.severity === 'info' && { bgcolor: 'background.paper', color: 'text.primary', border: 1, borderColor: 'divider', borderRadius: 3, boxShadow: 3, '& .MuiAlert-icon': { color: 'primary.main' } }),
            // its button keeps to one line; on a phone it stands under the words
            ...(message.action && !message.stay && { flexWrap: { xs: 'wrap', sm: 'nowrap' }, '& .MuiAlert-message': { flex: { xs: '1 1 70%', sm: '1 1 auto' } }, '& .MuiAlert-action .MuiButton-root': { whiteSpace: { sm: 'nowrap' } } }),
          }}
          action={message.action && !message.stay ? (
            <Button color="inherit" size="small" onClick={() => { handleClose(); message.action.run() }}>{message.action.label}</Button>
          ) : undefined}>
          {message.text}
          {message.line2 ? (
            <>
              <br />
              {message.line2}
            </>
          ) : (
            ''
          )}
          {/* (it covers the note it asks about: what stands there now) */}
          {message.at?.covers && message.under && <><br />{message.under}</>}
          {message.Body && <message.Body notice={message} close={handleClose} />}
          {/* stay: its ways on in a row under the words, the first one first */}
          {message.stay && (
            // (main: the first one is the button, the others are quiet beside it)
            <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1, mt: 1, ...(message.main ? { '& .MuiButton-root': { minWidth: 0, minHeight: 36, px: 1.5 } } : { ml: -0.75, '& .MuiButton-root': { minWidth: 0 } }) }}>
              {[message.action, message.also].filter(Boolean).map((way, i) => (
                <Button key={way.label} color="inherit" size="small" {...(message.main && !i && { variant: 'contained', color: 'primary', disableElevation: true })} onClick={() => { handleClose(); way.run() }}>{way.label}</Button>
              ))}
              {message.more && <Button color="inherit" size="small" onClick={() => { handleClose(); message.more.run() }}>{message.more.label}</Button>}
              <Button color="inherit" size="small" onClick={handleClose}>Close</Button>
            </Box>
          )}
        </Alert>
      </Snackbar>
      <Router>
        <ServerPageHandOff />
        <SsoGate />
        <Suspense fallback={null}><PageTitle /><ReleaseNotice /></Suspense>
        {/* On a phone: viewing only, and the app is where slates are made (once, until dismissed). */}
        <Beside><PhoneAppBanner /></Beside>
        <Suspense fallback={null}><GrowthBeacon /></Suspense>
        <SocialSignInReturn />
        {/* a student's page asks who is here, after a pause, while the school says whose account it is */}
        <StillYou>
        <HomeStart>
        <Suspense fallback={<RouteLoading />}>
        <Routes>
          {/* Every route OUTSIDE <App/> lives here, so the small reconnect helper starts in ONE place (quick-reconnect.mjs):
              these pages have no ConnectionStatus/full watch, which otherwise leaves a card or sign-in stuck "offline"
              long after the network is back. It stands down by itself wherever the full watch runs, and /* (App) is left
              out — App has its own watch. Embeds live under /canvas inside App, so they are not here. */}
          <Route element={<OutsideShell />}>
          <Route path="/workshops" element={<Workshops />} />
          <Route path="/present/:slateShareId" element={<Present />} />
          <Route path="/s/:linkId/present" element={<SharedPresent />} />
          <Route path="/s/:linkId/copy" element={<SharedCopy />} />
          {/* Play on a library item: a course plays as its course slate (learn mode), a presentation as a published one plays. */}
          <Route path="/library/:slug/play" element={<LibraryPlay />} />
          {/* Making a slate, on a phone too (phoneView.mjs, 2026-12-03); building a smart component waits for a larger screen (CreationEntry). */}
          <Route path="/start" element={<CreationEntry alias />} />
          <Route path="/canvas/new" element={<CreationEntry alias />} />
          <Route path="/new/:creativeKind" element={<GuestStartGate><NewCreativeSlate /></GuestStartGate>} />
          <Route path="/new" element={<CreationEntry />} />
          <Route path="/draw" element={<DrawLink />} />
          <Route path="/tips/:link" element={<OpenTip />} />
          <Route path="/login/:email?" element={<Login />} />
          <Route path="/oauth/consent" element={<OAuthConsent />} />
          <Route path="/device" element={<DeviceSignIn />} />
          <Route path="/team-move/join" element={<TeamMoveJoin />} />
          <Route path="/team-move/results" element={<TeamMoveResults />} />
          <Route path="/sso/done" element={<SsoDone />} />
          {/* an LMS launch (server/lti): sign in, the content picker, a teacher's class */}
          <Route path="/lti/done" element={<LtiDone />} />
          <Route path="/lti/rejoin" element={<LtiRejoin />} />
          <Route path="/lti/pick/:launchId" element={<LtiPick />} />
          <Route path="/lti/class/:classId" element={<LtiClass />} />
          <Route path="/c/*" element={<ClassJoin />} />
          <Route path="/c" element={<ClassJoin />} />
          <Route path="/classes/signed-in" element={<ClassesSignedIn />} />
          <Route path="/schools/sign-in" element={<SchoolSignInProblem />} />
          </Route>
          <Route path="/*" element={<App />} />
        </Routes>
        </Suspense>
        </HomeStart>
        </StillYou>
      </Router>
    </>
  )
}

// What tells our server that a page broke: after the page, or at once when it breaks, and never from inside the tree, where
// a part that breaks would take the telling with it. Not fetched (offline), it is asked for again a minute later.
const tellOfBreaks = () => { import('../imports/api/client/page-errors').catch(() => { window.setTimeout(tellOfBreaks, 60000) }) }

Meteor.startup(() => {
  const root = createRoot(document.querySelector('#react-target'), {
    // a part of the page that could not be fetched takes the whole app down: the sign-in form painted by the server is then
    // all that is left, and it says so. The error goes where React sends it by itself.
    // Anywhere else the page says so itself (client/main.html's card, which needs nothing of the app), and we are told.
    onUncaughtError: (error, info) => {
      authShellLost()
      window.sbPage?.note('page', error, info?.componentStack)
      window.sbPage?.stopped(unreached(error))
      tellOfBreaks()
      if (typeof window.reportError === 'function') window.reportError(error)
      else console.error(error)
    },
  })
  window.sbPage?.up()
  window.setTimeout(tellOfBreaks, 4000)
  // key 'css': the class names stay as Emotion's default cache makes them (the same cache the Confirm dialog's root takes)
  const emotionCache = appEmotionCache()
  // The first render as a transition: React draws the app in slices that yield to the browser (a phone's main thread
  // was blocked for one long task here), and the page the server sent stays readable meanwhile.
  startTransition(() => {
    root.render(
      <CacheProvider value={emotionCache}>
        <Provider>
          <ThemeProvider theme={sbTheme} defaultMode="light">
            <CssBaseline />
            <AppWrapper />
          </ThemeProvider>
        </Provider>
      </CacheProvider>
    )
  })
  registerOffline()

  // swallow debug messages
  Meteor._debug = (function (superMeteorDebug) {
    return function (error, info) {
      if (error !== 'discarding unknown livedata message type') {
        superMeteorDebug(error, info)
      }
    }
  })(Meteor._debug)
})
