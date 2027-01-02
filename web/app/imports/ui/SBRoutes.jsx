/* eslint-disable react/jsx-props-no-spreading */
/* eslint-disable react/jsx-boolean-value */
/* eslint-disable no-underscore-dangle */
import React, { Suspense, useEffect, useState } from 'react'
import { lazyPage as lazy } from './common/guarded'
import { Meteor } from 'meteor/meteor'
import { recipeInstallPath } from '../api/common/recipe-install-path.mjs'
import { invitationSignIn } from '../api/common/invitation-link.mjs'
import { accountKind } from '../api/common/account-kind.mjs'
import { Navigate, Route, Routes, useLocation, useParams, useSearchParams } from './router'
import { infographicsPath } from './components/library/gallery/infographics-path.mjs'
import { presentationsPath } from './components/library/gallery/presentations-path.mjs'
import { infographicsHiddenHere } from '../api/common/infographics/flag.mjs'
import { useTracker } from 'meteor/react-meteor-data'
import { businessLoginPath, businessSheetPath, oldProLink, opensForVisitors } from './components/billing/pay/pay-url.mjs'
import { adminRouteState, installStatsOn, selfHostedServer } from '../api/common/server-admin-rules.mjs'
import { growthOn } from '../api/common/growth-on.mjs'
import useServerAdmin from './common/useServerAdmin'
import CONSTANTS from '../api/common/constants'
import { enterpriseState } from '../api/common/edition.mjs'
import { installConnectOn } from '../api/common/connect-on.mjs'
import { upgradeOn } from '../api/common/selfhost-offer.mjs'
import { signedOut as memberSignedOut, signedOutTarget } from '../api/client/signOut'
import EnterpriseSlot from './common/EnterpriseSlot'
import { brandingRedirectPath } from './components/teams/branding-path.mjs'
import { slicedImport } from '../api/client/sliced-import-meteor'
import { withStudio } from './withStudio.mjs'
import RouteLoading from './components/RouteLoading'
import { cleanProjectKey } from './common/canvasProjectKey.mjs'

// Every page loads when its route is first opened. The canvas and My Slates too (public routes, 2026-12-11): the
// library, the course catalog and sign-in never download the canvas; where a slate opens (/new, /canvas/<id>) its
// chunks are fetched at start (client/canvas-prefetch.js), beside the slate's own data. The pages a shared link or a
// search brings people to (the library, an item's page, the course catalog) run their chunk in slices, not as one long
// task (api/client/sliced-import.mjs).
// The agent pass-through (/ai/...) and its waiting unicorn: only that route uses them, so they load with it
const AIPassthrough = lazy(() => import('./pages/AIPassthrough'))
const CSSUnicorn = lazy(() => import('./components/ai/Unicorn'))
const MySlates = lazy(() => import('./pages/MySlates'))
// The canvas runs in slices too (canvas cold load, 2026-12-13): fetched at start where a slate opens, it then ran in one
// 0.65 s task of a phone's main thread (4x) when the page asked for it; its modules now run a few at a time.
const Canvas = lazy(() => withStudio(() => slicedImport(module, './pages/Canvas', () => import('./pages/Canvas'))))
const TeamSlates = lazy(() => import('./pages/TeamSlates'))
const Team = lazy(() => import('./pages/Team'))
const Profile = lazy(() => import('./pages/Profile'))
const GetPro = lazy(() => import('./pages/GetPro'))
const RecoverPassword = lazy(() => import('./pages/RecoverPassword'))
const ResetPassword = lazy(() => import('./pages/ResetPassword'))
const ConfirmAddress = lazy(() => import('./pages/ConfirmAddress'))
const AccountReview = lazy(() => import('./pages/AccountReview'))
const Schools = lazy(() => import('./pages/Schools'))
const SignUp = lazy(() => slicedImport(module, './pages/SignUp', () => import('./pages/SignUp')))
const InstallRecipe = lazy(() => import('./pages/InstallRecipe'))
const AdminTools = lazy(() => import('./pages/AdminTools'))
const AdminEducation = lazy(() => import('./pages/admin/AdminEducation'))
const EducationVerify = lazy(() => import('./pages/EducationVerify'))
const TeamInvitation = lazy(() => import('./pages/TeamInvitation'))
const EducatorStart = lazy(() => import('./pages/EducatorStart'))
const Classroom = lazy(() => import('./pages/Classroom'))
const AIControl = lazy(() => import('./pages/admin/ai/AIControl'))
// Admin › Updates, on a self-hosted server only (Slatebox Cloud has no such page)
const Updates = lazy(() => import('./pages/admin/updates/Updates'))
// Admin › Registration, on a self-hosted server only: the opt-in registration the installer sent
const Registration = lazy(() => import('./pages/admin/Registration'))
// Admin › Phones: the Slatebox phone app on a self-hosted server
const AdminPhones = lazy(() => import('./pages/admin/Phones'))
// Send feedback's queue: Slatebox Cloud's for the Slatebox team, a self-hosted server's for its admin
const AdminFeedback = lazy(() => import('./pages/admin/Feedback'))
// Admin › Messages: send a priority message (a dialog seen once) to everyone, a team or one person
const AdminMessages = lazy(() => import('./pages/admin/Messages'))
// Admin › Sign-in providers: Continue with Google, GitHub and Microsoft (server/social-signin)
const SignInProviders = lazy(() => import('./pages/admin/SignInProviders'))
// Admin › Slatebox Cloud Connect, on a self-hosted server with settings.public.selfhost.cloudConnect on
const CloudConnect = lazy(() => import('./pages/admin/CloudConnect'))
const AdminEmail = lazy(() => import('./pages/admin/AdminEmail'))
const Growth = lazy(() => import('./pages/admin/Growth'))
// Admin › Installs, on Slatebox Cloud only: self-host adoption from public download counts
const Installs = lazy(() => import('./pages/admin/Installs'))
const TeamSettings = lazy(() => import('./pages/TeamSettings'))
// The activity log: a team's (its owner and admins) and the server administrator's view of all of them
const TeamAudit = lazy(() => import('./pages/TeamAudit'))
const AdminAudit = lazy(() => import('./pages/admin/AdminAudit'))
// The shared library: the public gallery and an item's page (signed out too), your own items, and the review queue.
const Library = lazy(() => slicedImport(module, './pages/Library', () => import('./pages/Library')))
const Integrations = lazy(() => import('./pages/Integrations'))
// Projects: every drive the person has, one project (or a folder in it), and a project's link.
const Projects = lazy(() => import('./pages/Projects'))
const Project = lazy(() => import('./pages/Project'))
const ProjectLink = lazy(() => import('./pages/ProjectLink'))
const GuestByProjectLink = lazy(() => import('./pages/ProjectLink').then((page) => ({ default: page.GuestByProjectLink })))
// sharing safety (server/link-protection, server/trash): a protected link's gate, and the trash
const LinkGate = lazy(() => import('./pages/LinkGate'))
const SharedLinks = lazy(() => import('./pages/SharedLinks'))
const Trash = lazy(() => import('./pages/Trash'))
// a reported slate that is closed until somebody has looked at it (server/slate-reports)
const SlateChecking = lazy(() => import('./pages/SlateChecking'))
// Slatebox Classes: a teacher's classes, a district's school rosters, a student's classes (server/roster)
const Classes = lazy(() => import('./pages/Classes'))
const LibraryItem = lazy(() => slicedImport(module, './pages/LibraryItem', () => import('./pages/LibraryItem')))
const LibraryMore = lazy(() => import('./pages/LibraryMore'))
const LibraryPlay = lazy(() => import('./pages/LibraryPlay'))
const LibrarySlateView = lazy(() => import('./pages/LibrarySlateView'))
// The public course catalog (Slatebox Learn, public courses): every shelf, signed out too; not indexed (the site's is).
const Courses = lazy(() => slicedImport(module, './pages/Courses', () => import('./pages/Courses')))
// Building a public course with the agent (/courses/new?topic=): the preview in learn mode beside Ask Slatebox
const CourseBuilder = lazy(() => import('./pages/CourseBuilder'))
const CourseResults = lazy(() => import('./pages/CourseResults'))
// My courses: in progress, finished, made by me, find and create (a guest's too)
const MyCourses = lazy(() => import('./pages/MyCourses'))
const MyLibrary = lazy(() => import('./pages/MyLibrary'))
const LibraryReview = lazy(() => import('./pages/LibraryReview'))
const LibraryIntegrationReview = lazy(() => import('./pages/LibraryIntegrationReview'))
// "Edit a copy" on a map of a GitHub repository (/map/<owner>/<repo>, server/repo-map: the map itself is the server's page)
const MapCopy = lazy(() => import('./pages/MapCopy'))
const Credits = lazy(() => import('./pages/Credits'))
// An address the app has no page for
const NotFound = lazy(() => import('./pages/NotFound'))

// /i/<slug>: an infographic's short share link. The server answers it with a 301 to /library/<slug>; inside the app, the
// same. (/c/<slug>, a course's, is answered by the server alone: inside the app /c/* is the class link, ClassJoin.)
function CourseShortLink() {
  const { slug } = useParams()
  return <Navigate to={`/library/${encodeURIComponent(slug || '')}`} replace />
}

// /infographics (owner 2026-12-06): the library's infographic slates (an infographic is a slate; the word is its tag and
// format), as /learn is its Courses; a search or topic in the address comes along (/infographics?q=okr&category=plan).
// /i/<slug>: an infographic's short share link.
function InfographicsCatalog() {
  const [params] = useSearchParams()
  // hidden by the one switch (infographics/flag.mjs): the library, where the note says they are coming back
  if (infographicsHiddenHere()) return <Navigate to="/library" replace />
  return <Navigate to={infographicsPath(params.toString())} replace />
}

// /presentations: the library with Presentations chosen, as /infographics is its infographic slates; a search or topic in
// the address comes along (/presentations?q=okr&category=plan).
function PresentationsCatalog() {
  const [params] = useSearchParams()
  return <Navigate to={presentationsPath(params.toString())} replace />
}

// /recipes/new?words=… (older links): the install wizard building one from those words.
// The address before the wizard (/recipes/new?words=…&from=<library item>): that item's wizard, else built from the words.
function RecipeNewRedirect() {
  const [params] = useSearchParams()
  const from = params.get('from')
  return <Navigate to={recipeInstallPath(from || 'new', { words: from ? null : params.get('words') || null }) || recipeInstallPath('new', { words: params.get('words') || null })} replace />
}

// /team/branding (older links, the old sidebar entry): the brand kit is in Team settings > Branding now,
// with the link's own query parameters and #anchor kept.
function BrandingRedirect() {
  const { search, hash } = useLocation()
  return <Navigate to={brandingRedirectPath(search, hash)} replace />
}

function PrivateRoute({ children }) {
  const { pathname, search } = useLocation()
  const isAuthorized =
    Meteor.loggingIn && (Meteor.loggingIn() || Meteor.userId())
  // Someone who signed out goes to the sign-in page; a first visit starts as a guest, keeping its ?ref= (a launch
  // welcome reads it: slatebox.com's "Open app" lands here with ?ref=producthunt).
  if (!isAuthorized) {
    // a shared pay link (/team?pay=business): the price first, as a guest; a member who signed out here signs in first
    if (Meteor.settings.public.payments?.cloud === true && opensForVisitors(search)) return memberSignedOut() ? <Navigate to={`/login${search}`} replace /> : <GetPro to={pathname + search} />
    return <Navigate to={signedOutTarget(search)} replace />
  }

  return children
}

// /team. Its link in an invitation's mail asks for an account first (invitation-link.mjs).
function TeamRoute() {
  const { search } = useLocation()
  const kind = useTracker(() => accountKind({ userId: Meteor.userId(), loggingIn: Meteor.loggingIn(), user: Meteor.user() }), [])
  const signIn = invitationSignIn(search, kind)
  if (signIn) return <Navigate to={signIn} replace />
  return <PrivateRoute><Team /></PrivateRoute>
}

// The server admin pages (/admin, /admin/ai, /admin/library): for an administrator of this server
// (the uberMensch claim alone; no team needed). Anyone else meets the page an unknown address shows.
// The server decides (admin.status) and checks again on every admin method.
function AdminRoute({ children }) {
  const admin = useServerAdmin()
  const loggingIn = useTracker(() => Meteor.loggingIn())
  const state = adminRouteState({ loggingIn, userId: Meteor.userId(), admin })
  if (state === 'wait') return null
  if (state === 'notfound') return <NotFound />
  return children
}

function SlateCreateRoute() {
  const [searchparams] = useSearchParams()
  const bearer = searchparams.get('bearer')
  const dateString = searchparams.get('dateString')
  const referralCode = searchparams.get('referralCode')
  const welcomeMessage = searchparams.get('welcomeMessage')
  const extendedPrompt = searchparams.get('extendedPrompt')
  const templateId = searchparams.get('templateId')
  const isEmbedded = searchparams.get('isEmbedded') === 'true'
  if (!bearer || !dateString) {
    return <Navigate to="/start" replace />
  }
  const [hasAuth, setAuth] = React.useState('unknown')
  useEffect(() => {
    async function checkAuth() {
      const isAuth = await Meteor.callAsync(
        CONSTANTS.methods.auth.isAuthenticated,
        {
          bearer,
          dateString,
        }
      )
      setAuth(isAuth ? 'authorized' : 'unauthorized')
    }
    checkAuth()
  }, [])

  if (hasAuth === 'unauthorized') {
    return <Navigate to="/start" replace />
  }
  if (hasAuth === 'authorized') {
    return (
      <AIPassthrough
        referralCode={!Meteor.userId() ? referralCode : null}
        welcomeMessage={welcomeMessage}
        extendedPrompt={extendedPrompt}
        templateId={templateId}
        isEmbedded={isEmbedded}
      />
    )
  }
  return <CSSUnicorn />
}

// /profile. Credits is a member's: anyone else who opens a link to it goes on to what the link is for, Get Pro, a balance,
// or signing in first for Your Pro (pay-url.mjs oldProLink).
function ProfileRoute() {
  const [params] = useSearchParams()
  // A guest's link that opens the pay sheet: the sheet reads it and takes it out of the address (PaySheetHost.jsx), and the
  // page goes on to their slates after that, never at the same time: one of the two would undo the other.
  const sheet = opensForVisitors(params)
  const sheetHere = React.useRef(false)
  if (sheet) sheetHere.current = true
  const credits = ['credits', 'free'].includes(params.get('tab'))
  const account = useTracker(() => {
    if (!credits) return 'skip'
    if (Meteor.loggingIn()) return 'loading'
    if (!Meteor.userId()) return 'none'
    if (!Meteor.subscribe(CONSTANTS.publications.users.me).ready()) return 'loading'
    const user = Meteor.user()
    if (typeof user?.isAnonymous !== 'boolean') return 'loading'
    return user.isAnonymous ? 'guest' : 'member'
  }, [credits])
  if (account === 'loading') return null
  // /profile?tab=integrations: the Integrations page, where enterprise code runs (Profile otherwise).
  if (params.get('tab') === 'integrations' && enterpriseState(Meteor.settings).unlocked) return <Navigate to="/integrations" replace />
  if (account === 'guest' && sheet) return <RouteLoading />
  if (account === 'guest' && sheetHere.current) return <Navigate to="/" replace />
  const to = account === 'skip' ? null : oldProLink(params, account)
  if (to) return <Navigate to={to} replace />
  return <PrivateRoute><Profile /></PrivateRoute>
}

// A link from one slate to another (Make a copy, a notification) opens the other slate afresh.
function CanvasForSlate() {
  const { id } = useParams()
  const { search } = useLocation()
  // bare /canvas names no slate: the start page, as the server's 302 does (new-shell.mjs bareCanvasRedirect)
  if (!id) return <Navigate replace to={'/new' + search} />
  return <Canvas key={id} />
}

// A folder or another project opens afresh (its own list, paging and tab).
function ProjectFor() {
  const { projectId, folderId } = useParams()
  return <Project key={`${projectId}/${folderId || ''}`} />
}

// Someone new at a project's address that carries its link's key (?p=, copied from the address bar) becomes a guest there,
// as at the link itself (/p/<key>). A member who signed out signs in first, as on any page of theirs. A sign-in still on
// its way is waited for (createAnonymousUser): it may end signed in, or as a session that has expired.
function ProjectRoute() {
  const [params] = useSearchParams()
  const [byLink] = useState(() => Boolean(cleanProjectKey(params.get('p'))) && !Meteor.userId() && !memberSignedOut())
  const page = <PrivateRoute><ProjectFor /></PrivateRoute>
  return byLink ? <GuestByProjectLink>{page}</GuestByProjectLink> : page
}

// /business?plan=monthly|yearly: the site's "Get Slatebox Business". The team page with the sheet
// preselected; the team page asks a visitor to sign in or make a team first (pay-url.mjs). Someone not signed
// in at all signs in (or creates an account) first and comes back to the sheet (businessLoginPath).
function GetBusiness() {
  const [params] = useSearchParams()
  const signedOut = useTracker(() => !Meteor.loggingIn() && !Meteor.userId(), [])
  return <Navigate replace to={signedOut ? businessLoginPath(params) : businessSheetPath(params)} />
}

// What is on the account waits for a look (server/account-review): that page opens once by itself in a browser; the
// profile keeps a link to it. Never over a slate or an emailed link's own page.
function AccountHold() {
  const since = useTracker(() => { const user = Meteor.user(); return user?.accountHold?.since ? `${user._id}:${+user.accountHold.since}` : '' }, [])
  const { pathname } = useLocation()
  const away = /^\/(account-review|verify-email|login-link|reset-password|enroll-account|canvas)(\/|$)/.test(pathname)
  let shown = true
  try { shown = !since || window.localStorage.getItem('slatebox.accountReview') === since } catch { /* storage blocked: the profile's link */ }
  const go = Boolean(since) && !away && !shown
  useEffect(() => {
    if (since && pathname === '/account-review') try { window.localStorage.setItem('slatebox.accountReview', since) } catch { /* storage blocked */ }
  }, [since, pathname])
  return go ? <Navigate to="/account-review" /> : null
}

export default function SBRoutes() {
  return (
    <Suspense fallback={<RouteLoading />}>
    <Routes>
      <Route
        path="/"
        element={
          <PrivateRoute>
            <MySlates />
          </PrivateRoute>
        }
      />
      <Route path="/profile" element={<ProfileRoute />} />
      <Route path="/integrations" element={<PrivateRoute><Integrations /></PrivateRoute>} />
      {/* Add to Slack begun at Slack: sign in or make an account, then it is finished here (enterprise code) */}
      <Route path="/integrations/slack/installed" element={<EnterpriseSlot name="page.slackInstalled" />} />
      <Route path="/integrations/zoom/installed" element={<EnterpriseSlot name="page.zoomInstalled" />} />
      {/* Slatebox Live's side panel inside a Zoom meeting (enterprise code; renders nothing elsewhere) */}
      <Route path="/zoom/panel" element={<EnterpriseSlot name="page.zoomPanel" />} />
      <Route path="/projects" element={<PrivateRoute><Projects /></PrivateRoute>} />
      <Route path="/projects/:projectId/:folderId?" element={<ProjectRoute />} />
      <Route path="/p/:accessKey" element={<ProjectLink />} />
      <Route path="/link/:key" element={<LinkGate />} />
      <Route path="/shared-links" element={<PrivateRoute><SharedLinks /></PrivateRoute>} />
      <Route path="/checking/:key" element={<SlateChecking />} />
      <Route path="/trash" element={<PrivateRoute><Trash /></PrivateRoute>} />
      <Route path="/classes" element={<PrivateRoute><Classes /></PrivateRoute>} />
      <Route path="/map/:owner/:repo/copy" element={<MapCopy />} />
      <Route path="/credits" element={<Credits />} />
      {/* Slatebox for schools: sign-in a school has not approved yet, sites to allow, student privacy (public) */}
      <Route path="/schools" element={<Schools />} />
      {/* Free Slatebox Pro for teachers and staff: the school email link lands here (signed out, it asks to sign in first) */}
      <Route path="/education/verify" element={<EducationVerify />} />
      <Route path="/teach" element={<EducatorStart />} />
      {/* Google Classroom for teachers: classes in, assignments out, scores back (signed out, it asks to sign in) */}
      <Route path="/classroom" element={<Classroom />} />
      <Route path="/pro" element={<GetPro />} />
      {/* the link in an invitation's mail: signed out, it asks to sign in and comes back */}
      <Route path="/team/invitation/:key" element={<TeamInvitation />} />
      <Route path="/business" element={<GetBusiness />} />
      <Route
        path="/team/slates"
        element={
          <PrivateRoute>
            <TeamSlates />
          </PrivateRoute>
        }
      />
      <Route
        path="/team/settings"
        element={
          <PrivateRoute>
            <TeamSettings />
          </PrivateRoute>
        }
      />
      <Route path="/team/audit" element={<PrivateRoute><TeamAudit /></PrivateRoute>} />
      <Route path="/team/branding" element={<BrandingRedirect />} />
      <Route
        path="/team"
        element={<TeamRoute />}
      />
      <Route path="/admin" element={<PrivateRoute><AdminRoute><AdminTools /></AdminRoute></PrivateRoute>} />
      <Route path="/admin/library" element={<PrivateRoute><AdminRoute><LibraryReview /></AdminRoute></PrivateRoute>} />
      <Route path="/admin/library/review/:itemId" element={<PrivateRoute><AdminRoute><LibraryIntegrationReview /></AdminRoute></PrivateRoute>} />
      <Route path="/admin/ai" element={<PrivateRoute><AdminRoute><AIControl /></AdminRoute></PrivateRoute>} />
      <Route path="/admin/audit" element={<PrivateRoute><AdminRoute><AdminAudit /></AdminRoute></PrivateRoute>} />
      <Route path="/admin/feedback" element={<PrivateRoute><AdminRoute><AdminFeedback /></AdminRoute></PrivateRoute>} />
      <Route path="/admin/messages" element={<PrivateRoute><AdminRoute><AdminMessages /></AdminRoute></PrivateRoute>} />
      <Route path="/admin/sign-in" element={<PrivateRoute><AdminRoute><SignInProviders /></AdminRoute></PrivateRoute>} />
      {selfHostedServer(Meteor.settings) && <Route path="/admin/updates" element={<PrivateRoute><AdminRoute><Updates /></AdminRoute></PrivateRoute>} />}
      {selfHostedServer(Meteor.settings) && <Route path="/admin/registration" element={<PrivateRoute><AdminRoute><Registration /></AdminRoute></PrivateRoute>} />}
      {selfHostedServer(Meteor.settings) && <Route path="/admin/phones" element={<PrivateRoute><AdminRoute><AdminPhones /></AdminRoute></PrivateRoute>} />}
      {(installConnectOn(Meteor.settings) || upgradeOn(Meteor.settings)) && <Route path="/admin/cloud-connect" element={<PrivateRoute><AdminRoute><CloudConnect /></AdminRoute></PrivateRoute>} />}
      {growthOn(Meteor.settings) && <Route path="/admin/education" element={<PrivateRoute><AdminRoute><AdminEducation /></AdminRoute></PrivateRoute>} />}
      {growthOn(Meteor.settings) && <Route path="/admin/email" element={<PrivateRoute><AdminRoute><AdminEmail /></AdminRoute></PrivateRoute>} />}
      {growthOn(Meteor.settings) && <Route path="/admin/growth" element={<PrivateRoute><AdminRoute><Growth /></AdminRoute></PrivateRoute>} />}
      {installStatsOn(Meteor.settings) && <Route path="/admin/installs" element={<PrivateRoute><AdminRoute><Installs /></AdminRoute></PrivateRoute>} />}
      {/* The recipe install wizard: every recipe and every way in (slatebox.com's Install this recipe and Build it in
          Slatebox, the library, a project's Recipes tab, chat). Someone signed out makes an account inside it. */}
      <Route path="/recipes/install/:key" element={<InstallRecipe />} />
      {/* The older address for building one from words: the wizard, with its words */}
      <Route path="/recipes/new" element={<RecipeNewRedirect />} />
      <Route path="/courses" element={<Courses />} />
      <Route path="/infographics" element={<InfographicsCatalog />} />
      <Route path="/presentations" element={<PresentationsCatalog />} />
      <Route path="/i/:slug" element={<CourseShortLink />} />
      <Route path="/library" element={<Library />} />
      {/* /learn lands on the Library's Courses (owner hit a 404 at /learn, 2026-12-03); /courses is the public course catalog */}
      <Route path="/learn" element={<Navigate replace to="/library?kind=course" />} />
      {/* Build a public course by talking with the agent: anyone, a visitor becomes a guest on the first send (noindex) */}
      <Route path="/courses/new" element={<CourseBuilder />} />
      {/* My courses: continue, completed, made by me, find courses, create a course */}
      <Route path="/courses/mine" element={<PrivateRoute><MyCourses /></PrivateRoute>} />
      <Route
        path="/library/mine"
        element={
          <PrivateRoute>
            <MyLibrary />
          </PrivateRoute>
        }
      />
      {/* Get more from the Slatebox library: a self-hosted server copies anything in the public library into itself */}
      {selfHostedServer(Meteor.settings) && <Route path="/library/more" element={<LibraryMore />} />}
      <Route path="/library/:slug" element={<LibraryItem />} />
      {/* Taking a library course: the guided course player (enrolls; no copy) and, for its owner, the results */}
      <Route path="/library/:slug/play" element={<LibraryPlay />} />
      {/* A slate's own canvas address in the library: the whole slate, read-only, to move around and zoom (no copy made) */}
      <Route path="/library/:slug/slate" element={<LibrarySlateView />} />
      <Route path="/library/:slug/results" element={<PrivateRoute><CourseResults /></PrivateRoute>} />
      <Route path="/canvas/:id?/:nodeId?/:asEmbed?" element={<CanvasForSlate />} />
      <Route path="/ai/:prompt?" element={<SlateCreateRoute />} />
      <Route path="/verify-email/:token" element={<ConfirmAddress kind="verify" />} />
      <Route path="/login-link/:token" element={<ConfirmAddress kind="link" />} />
      <Route path="/account-review" element={<PrivateRoute><AccountReview /></PrivateRoute>} />
      <Route
        path="/enroll-account/:token"
        element={<ResetPassword asEnroll={true} />}
      />
      <Route path="/recover/:email?" element={<RecoverPassword />} />
      <Route path="/reset-password/:token" element={<ResetPassword />} />
      <Route path="/signup" element={<SignUp />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
    <AccountHold />
    </Suspense>
  )
}
