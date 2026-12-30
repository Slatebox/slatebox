import { Meteor } from 'meteor/meteor'
// A page address longer than any of ours is turned away before anything reads it (long-address.mjs).
import './long-address-meteor'
// Before any write: every write to a collection that may name a stored file keeps its fileKeys true
// (file-keys-writes.js, common/file-keys.mjs; the upload-removal check reads by that index).
import './file-keys-writes'
// Before anything watches a record: a page watching one record is not handed the others (common/own-record-watch.mjs).
import './common/own-record-watch-meteor'
// Which upgrade requests go on to the live-update sockets (live-update-door.mjs).
import './live-update-door-meteor'
// Method, login and publication timing per 5-minute window, when settings.metrics.methodTiming is on
// (server/metrics/method-timing.mjs). First, so it is listening before any client connects.
import './metrics/meteor'
// Connections closed per window, by cause, and the browsers' own one-line reports of each disconnect
// (server/metrics/connection-metrics.mjs): how often people see "Reconnecting" or "offline".
import './metrics/connection'
// the in-app pay sheet's public settings, checked before any browser loads (pay-settings.mjs), and
// the Cloud lock: payments and the meter run only on Slatebox Cloud by its signed key (cloud-lock.mjs)
import './pay-settings-startup'
// The launch plan's, pipeline's and budget's rules, plugged into the workshop model's one gate
// before any method reads a board (the browser loads the same modules with the board kits).
import 'slateboxjs/workshops/rules'
// A board's rulebook (how it behaves, as data) and the library of what can be added, read by every
// method that reads a board or an add request ("Add a retro").
import 'slateboxjs/workshops/behaviour'
import '../imports/api/common/library.mjs'
// The fonts: where their files are, and the design studio's own in every list, before a schema is written out from them.
import './design/fonts-meteor'
import { engineIdentity } from './engine-identity.mjs'
import { WebApp } from 'meteor/webapp'
import { exitOnTerminate, ROLLOUT } from './shutdown.mjs'
import { outlastTheProxy } from './keep-alive.mjs'

// A rollout's SIGTERM stops this server promptly (node runs as PID 1 in the image, which ignores signals it does not handle),
// after it is out of the proxy's list, closing its browsers' connections a few at a time (shutdown.mjs).
// `meteor run` restarts its server the same way on every server edit: no hold or drain wait there.
exitOnTerminate({
  server: WebApp.httpServer,
  ...(Meteor.isProduction ? ROLLOUT : { holdMs: 0, spreadMs: 0, drainMs: 0 }),
  connections: () => [...(Meteor.server?.sessions?.values?.() ?? [])].map(session => () => session.socket?.close?.()),
})

// An idle connection is kept longer than the proxy in front keeps it, so no request meets a closing one (keep-alive.mjs).
outlastTheProxy(WebApp.httpServer)

// Which engine build this server runs: the commit its dist was built from (dist/BUILD.json; Meteor resolves by path).
console.log(engineIdentity(() => require('slateboxjs/dist/BUILD.json')))

// A page's later import() comes from the build the page runs, whatever the User-Agent (client-arch.mjs).
import './dynamic-import-arch'
// Launch-traffic guards: the first visit's later code kept in memory, public files cached by the CDN,
// and a busy page for new visitors when this server falls behind (server/launch, docs/launch-day-runbook.md).
import './launch/meteor'
// The build's brotli quality-11 bundles, before Meteor compresses on the fly (precompressed-static.mjs).
import './precompressed-static'
// The page first, then the app: the bundle is asked for once the server's page has painted (first-load/bundle-after-paint.mjs).
import './first-load/bundle-after-paint-meteor'
// The canvas's code, fetched ahead of Edit by a diagram link's page, which runs no app before it (first-load/slate-code.mjs).
import './first-load/slate-code-meteor'

// Ending every session of an account is waited for (a password reset, "sign out everywhere"): Meteor does not wait.
// Before anything wraps the methods (the argument guard, single sign-on).
import './common/session-wipe-meteor'
// refuse Mongo operators and unsafe field names in every method and publication argument
import './argument-guard'

// The enterprise/ code (outside agent connections: integrations, free everywhere), registered before
// any module builds the action registry: on every self-hosted install whose build carries it, and on
// Slatebox Cloud by Cloud's key (server/enterprise-loader.mjs).
import './enterprise'
// The activity log (server/audit): its sink, sign-in entries and the sealer, before any method runs.
import './audit/meteor'

// global methods
import './methods/users'
import './methods/link-guest'
import './methods/guest-handover'
import './methods/slates'
import './methods/slate-trail'
import './methods/workshops'
import './methods/agent-board-moves'
// what is kept of a saved edit, and for how long
import './edit-receipts-meteor'
// ... and of the last saves of a slate
import './touches-meteor'
import './methods/creative-slates'
import './methods/first-slate'
import './methods/draw-link'
import './methods/educator-start'
import './methods/native-conversation'
import './boards-away/meteor'
import './methods/recipe-conversation'
import './methods/canvas-conversation'
import './methods/design-swap'
import './design/lab'
// Ask Slatebox's cards run registry actions as the person who pressed (server/chat-actions)
import './chat-actions/meteor'
// the interview in About you: the agent gets to know the person's work (server/interview/core.mjs)
import './methods/interview'
// voice: talking with the agent, full duplex, through the relay at /voice/ws (server/voice)
import './voice/meteor'
// learning from a connected tool in About you (server/profile/sources-core.mjs)
import './methods/profile-sources'
import './methods/profile-import'
import './methods/excalidraw-share'
import './agents/meteor'
import './agents/suggestions-meteor'
import './methods/workshop-rooms'
import './methods/colors'
import './methods/nounProject'
import './methods/collaborators'
import './methods/utils'
import './methods/organizations'
import './methods/team-member-slates'
// being in more than one team: the switch, invitations to another team, leaving one (server/teams)
import './teams/meteor'
import './teams/unused-account-meteor'
import './methods/organizationSettings'
import './methods/slateAccess'
import './methods/chatWoot'
import './methods/comments'
import './methods/messages'
import './methods/wallet'
import './methods/business'
import './methods/cloudLinks'
import './methods/daily'
import './methods/iconPacks'
import './methods/openai'
import './methods/stabilityai'
import './methods/auth'
import './methods/videoHelpGuides'
import './methods/images'

// the meter for AI and calls, own keys and the shared budget
import './metering/meteor'
// Server admin: admin.status and the admin home's Overview (server/admin/meteor.js)
import './admin/meteor'
// Admin › Unlinked subscriptions (paid Pro/Business with no account or team)
import './admin/unlinked-meteor'
// The growth funnel (Slatebox Cloud only): the browser's visit reports and the admin Growth page
import './growth/meteor'
// Library demand on every server: item pages seen, players started, links shared, last steps, copies (Admin › Library review › Demand)
import './library/demand-meteor'
// Request to join a team, and the viewer bar of a Living architecture slate opened from GitHub
import './join-requests/meteor'
import './teams/picture-search-meteor'
import './installs/meteor' // Admin › Installs: self-host adoption from npm and GitHub's public counts (Cloud)
import './installs/registrations-meteor' // opted-in install registrations (Cloud) and Admin › Registration (self-host)
import './installs/hostnames-meteor'
import './installs/pings-meteor' // the anonymous install count: POST /api/install-ping (Cloud)
import './installs/telemetry-meteor' // a self-hosted server's weekly install-count ping and its off switch
import './education/meteor' // free Slatebox Pro for teachers and staff: verification, Admin › Education (Cloud only)
import './feedback/meteor' // Send feedback: Admin › Feedback, Cloud's intake for self-hosted installs, the self-host switch
import './account-data/meteor' // what goes with an account when it ends: library drafts and other private rows
import './offline-device/meteor' // a browser asks whether the account its session was for is gone (forgets what it kept)
// The header's Move to Cloud on a self-hosted install: move the team to Slatebox Cloud
import './selfhost-options/meteor'
// Slatebox Cloud Connect on a self-hosted install: pair with a Cloud team (off unless settings.public.selfhost.cloudConnect)
import './cloud-connect/meteor'
// The "Made with Slatebox" mark's setting (server/made-with/meteor.js)
import './made-with/meteor'
import './agent-reach/sov-meteor' // share of voice: the weekly job (Cloud) and its admin methods

// AI control: the snapshot of providers, models, bindings and prompts administrators manage at runtime
import './ai-control/index.mjs'

// stripe hooks (Slatebox Pro, top-ups, refunds, disputes; with them the Pro methods)
import './stripeHooks'

// user hooks (for embedding and API calls)
import './apiHooks'

// github hooks
// import './githubHooks'

// global models
import '../imports/api/common/models'

// global publications
import './publications'

// startup code
import './startup'

// permissions
import './permissions'

// sbimages
import './sbImages'

// a write the page could not see answered, sent again as it was hidden (leave-save.mjs)
import './leave-save-meteor'

// the vendor icon files (AWS, Azure, Google Cloud, Kubernetes), served as they came: /sbimages/icons/<pack>/<key>.svg
import './vendor-icons'

// cutting a photo out in the browser: its files (/cutout/files), only where their folder is named
import './cutout/meteor'

// a course video's picture, fetched once from YouTube's picture server: /sbimages/media-posters/youtube/<id>.jpg
import './media/poster-route'

// a picture this app keeps, handed to its own page so an export can read it: /stored-photo?of=<its address>
import './media/stored-photo-route'

// manage heartbeats
import './heartbeats/manage'

// tts hooks for text to speech

// tts hooks for text to speech

// presentations methods
import './methods/presentations'
// the slate a presentation's drill step opens (course-slate A8)
import './methods/presentationStepSlate'
// Custom shapes: the AI feature `shape`, the shape library and its methods.
import './shapes/meteor'

// a self-hosted server's setup link: nobody signs up until its first admin exists (Cloud: off)
import './self-host-setup/meteor'
// Admin › Updates: update checks against the signed GitHub feed (self-hosted only)
import './updates/meteor'
// single sign-on: each team's own connections, and a self-hosted server's bundled Keycloak (see server/sso)
import './sso'
// LTI 1.3: LMSs (Canvas, Moodle, Schoology, Blackboard Learn, D2L Brightspace, Sakai) launch Slatebox (see server/lti)
import './lti/meteor'
// Slatebox Classes: teacher teams from Clever, ClassLink, OneRoster, a roster file or a roster picture (see server/roster)
import './roster/meteor'
// passkeys: sign in, add one, save a guest with one (server/passkeys; on wherever ROOT_URL is https or localhost)
import './passkeys/meteor'
// Continue with Google / GitHub / Microsoft (server/social-signin): off until Admin > Sign-in providers sets a client
import './social-signin/meteor'
// the one look at what was on an account already, and confirming an address (server/account-review, server/confirm-address)
import './account-review/meteor'
// reporting a slate, blocking its owner and the administrators' queue (server/slate-reports): off until the setting is on
import './slate-reports/meteor'
import './confirm-address/meteor'
// one line in the log when this server has no key to encrypt saved keys with
import './metering/key-notice'
// the per-server session recheck, hung off the regular pass's timer. Last, after the methods and enterprise/audit, so it
// does not pull their files in ahead of them (it needs only regularPass, which exists by the time startup runs).
import './common/session-recheck-meteor'
