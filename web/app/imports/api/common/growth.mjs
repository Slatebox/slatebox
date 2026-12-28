// Growth funnel: which links bring people to Slatebox Cloud and how far they get. First-party only,
// Slatebox Cloud only. Shared by the browser (imports/ui/components/GrowthBeacon.jsx) and the server
// (server/growth/), so both read the same rules.
//
// - Cloud only: off and absent on a self-hosted Slatebox (public.env 'selfhost'), and wherever the
//   Cloud license is missing (public.payments.cloud, set at start by cloud-lock.mjs applyCloudLock).
// - A browser that sends Do Not Track or Global Privacy Control is never counted: it sends nothing,
//   keeps nothing, and asks the server to forget what it kept for that account before.
// - No cookies and no third-party scripts. The browser keeps one small entry in its own local storage
//   (GROWTH_STORAGE_KEY: where it first came from, and the day), so a guest who signs up next week
//   is counted under the link that brought them.
// - What is stored is a source label (the ref or utm_source of the link, or the referring site's
//   host name), a step and a day. Never a full address, a query, a name or an email.
// - An account's first touch (where its browser first came from: source, campaign, day) is also kept on the
//   account itself (users.firstTouch, server only), so it carries over when a guest signs up.
// - Our own probe and test traffic is marked, so funnel reads can leave it out: a link with ?probe=1 (the
//   browser remembers it), or a user agent that contains PROBE_UA_MARK. A probe is kept apart, never in
//   the Growth page's counts.

import { FOUND_US_STEPS } from './found-us.mjs'
import { MADE_WITH_REF, madeWithSurface } from './made-with.mjs'
import { VIEWER_COPY_REF, viewerEngagedSurface, viewerOffer, viewerSurface } from './viewer-copy.mjs'
import { JOINER_REF, joinerFrom, joinerMomentOf, joinerOffer } from './joiner-keep.mjs'

export const GROWTH_STORAGE_KEY = 'sb-growth'
/** The address parameter that marks our own probe and test traffic (?probe=1). */
export const PROBE_PARAM = 'probe'
/** A user agent that contains this marks our own probe and test traffic. */
export const PROBE_UA_MARK = 'slatebox-probe'

/** The funnel, in order. 'paid' is any first payment; the paid kinds are counted beside it. */
export const STEPS = Object.freeze(['landing', 'visit', 'slate', 'signup', 'share', 'return', 'invite', 'paid'])
export const PAID_KINDS = Object.freeze(['business', 'pro', 'topup', 'ownkey'])
export const STEP_LABELS = Object.freeze({
  landing: 'Arrived by a tagged link',
  visit: 'First visit to the app',
  slate: 'First slate',
  signup: 'Signed up',
  share: 'First share',
  return: 'Came back another day',
  invite: 'Invited their team',
  paid: 'Paid or added their own key',
})
// Where a first share or a first invitation came from (growth tick 28): the page names the control, and the step
// keeps it as its kind, so the funnel can say which way in works. Only these names are kept; anything else is
// dropped and the step is counted with no kind, as before. A share is a link opened to others or a teammate given
// access; an invitation is a team invitation sent.
// - nudge-copy, nudge-send: the Bring a teammate card on a person's own private slate (TeammateNudge.jsx,
//   teammate-nudge.mjs): Copy edit link, or Send (the device's own share sheet).
// - dialog-quick: the Share dialog's one-step Create edit link on a private slate.
// - dialog-link: the Share dialog's Unlisted or Public panel (Create link, Make public, Apply access).
// - dialog-member: the Share dialog's team list (a teammate given access to a private slate).
// - menu-copy: the Private chip beside the name of the owner's slate, which opens Share at its Copy edit link / Copy view
//   link step (copy-link.mjs). Until 2026-12-24 it was Copy link in the slate menu, on a phone too.
// - team-page: the Team page's Invite people; team-create: the invitations sent with a new team.
// 'team-start': Share's team step on a copy opened from slatebox.com's "Run it with your team" (team-start.mjs).
export const SHARE_SOURCES = Object.freeze(['nudge-copy', 'nudge-send', 'dialog-quick', 'dialog-link', 'dialog-member', 'menu-copy', 'team-start'])
export const INVITE_SOURCES = Object.freeze(['team-page', 'team-create'])
/** A share's or an invitation's source as kept (SHARE_SOURCES, INVITE_SOURCES), or null. */
export function stepSource(step, value) {
  const known = step === 'share' ? SHARE_SOURCES : step === 'invite' ? INVITE_SOURCES : null
  return known && typeof value === 'string' && known.includes(value) ? value : null
}
// Side steps beside the funnel (counted once per account, never in its shares): the free agent allowance
// (server/metering/agent-allowance.mjs), so the funnel shows how many asked the agent for free and how many
// used up a day's free requests, beside how many signed up and paid.
export const AGENT_STEPS = Object.freeze(['agent', 'agent-limit'])
export const AGENT_STEP_LABELS = Object.freeze({
  agent: 'Asked the agent for free',
  'agent-limit': "Used up a day's free agent requests",
})
// Side steps too: the agent starters a guest sees on a slate that opened filled (imports/api/common/agent-starters.mjs),
// shown, and one run, reported by the page (growth.starter), each with its kind (the slate's origin, the starter's id).
// Then what became of the preview of the example the agent ran by itself (growth tick 25): kept, discarded, or still
// waiting when the page went (closed, reloaded, left). Growth tick 55 (2026-12-05): 7 real guests ran it in 14 days and
// none recorded kept, discarded or abandoned (a call made as the page goes rarely reaches the server), so the preview
// showing is counted too (abandoned = shown, not kept, not discarded) and a lost abandoned is sent on the next visit.
// Growth tick 60 (2026-12-05): an example the agent declined, left unchanged or failed on the first try (asked once more,
// then the board's ready-made example), kind '<board>.<refused|no-ops|error>.<retry|fallback|none>' (agent-starters.mjs).
// Activation P5 (2026-12-14, own-slate-step.mjs): "Make your own slate" on a ready-made board its owner left untouched,
// shown, pressed and put away, kind the board's firstRun key.
export const STARTER_STEPS = Object.freeze(['starter-shown', 'starter-used', 'preview-shown', 'preview-kept', 'preview-discarded', 'preview-abandoned', 'example-failed', 'own-slate-shown', 'own-slate-used', 'own-slate-dismissed'])
export const STARTER_STEP_LABELS = Object.freeze({
  'starter-shown': 'Saw agent starters on a slate',
  'starter-used': 'Ran an agent starter',
  'preview-shown': "Saw the agent's example",
  'preview-kept': "Kept the agent's example",
  'preview-discarded': "Discarded the agent's example",
  'preview-abandoned': "Left with the agent's example not kept",
  'example-failed': "The agent's example needed a second try or a ready-made one",
  'own-slate-shown': 'Saw Make your own slate on a ready-made board they left untouched',
  'own-slate-used': 'Pressed Make your own slate on a ready-made board',
  'own-slate-dismissed': 'Put away Make your own slate',
})
// Side steps too: the paid funnel's prompts (W1.0, owner 2026-11-30): the moments where Slatebox offers the next step,
// each shown, clicked and converted, once per account per moment (and offer). No new gate: these are the offers the
// app already makes, counted. kind: the moment when shown, '<moment>.<offer>' when clicked or converted.
// - agent-limit: the free agent requests ran out (server/metering/agent-allowance.mjs). Shown is recorded by the server
//   when it refuses, by door: in the app (prompt-shown), or to an agent over the API, exec or MCP (prompt-agent-shown),
//   which may never reach a person. Clicked: a chat button in the app (prompt-clicked), or one of the refusal's links an
//   agent handed on, opened by the person (prompt-agent-clicked: the link carries ?offer=, the page reports it).
// - business-sso, business-scim, business-log: a team owner or admin on Slatebox Cloud opens single sign-on, SCIM or the
//   activity log, which come with Slatebox Business (imports/api/common/team-security.mjs). Only a notice with an offer
//   to click counts (a member told to ask a team admin does not).
// - business-live: listening to a call (Slatebox Live) on Cloud, which comes with Pro or Business; the same rule.
// - save-after-keep: a guest pressed Keep changes on an agent change on their own slate, and the save nudge asked them to
//   save their work then (GuestSaveNudge.jsx, guest-save.mjs, growth tick 24). Guests only; its one offer is sign-up.
// - save-after-edit: the same nudge, right after the guest's own first change on their own slate (growth tick 41).
//   Guests only; its one offer is sign-up.
// - save-nudge: the same nudge by its other rules: the slate reached 5 notes, or a slate that opened with something on
//   it was open about 3 minutes (growth tick 41; before it, these showings were not counted). Guests only; sign-up.
// - menu-pro: the account menu opened with its "Get Slatebox Pro" row in it (AccountMenu.jsx, menu-pro.mjs, growth tick
//   21), for a guest or a member. Only that row: "Your Pro" (Pro on), no row (Pro not sold here, a verified educator) and
//   an unread summary are not counted. Its one offer is pro. The pay sheet's own surface 'menu' says what came after.
// - live-try-end: a free account's one listening try ran out during a call (Slatebox Live on Cloud, growth tick 45), and
//   the ended Listening bar offered the way on right there (TryEndOffer.jsx, gate-model.mjs tryEndOffer): Get Slatebox
//   Pro with its price, in place (pay sheet surface 'live'), or Get Slatebox Business for a team owner or admin. The
//   moment of most intent: the person has just seen the agent build their slate. Saved accounts only (a guest has no try).
// - save-after-share: the same nudge, right after the guest tried to share their own slate (opened Share, then closed it;
//   growth t69, 2026-12-09). Guests only.
// - save-on-leave: the same nudge as the guest heads out (the pointer leaves the page by its top edge) with something to
//   keep: a change of their own, an agent change kept, or a filled slate looked at a minute or more (save-v2,
//   2026-12-10; it replaces save-nudge's ~3 minute rule). Guests only, wide screens.
// - save-after-copy: the same nudge, a few seconds after a guest made their own copy of someone else's slate from the
//   viewer card (or right after their first pan or click on it; viewer follow-ups, 2026-12-13). Guests only.
// - save-on-return: the same nudge, a few seconds after a guest came back to a slate of theirs made on an earlier visit (or
//   right after their first pan or click on it; guest-to-signup, 2026-12-16). Once a day per slate. Guests only.
// One-click save (growth t69): the save moments' card carries Continue with Google and Save with a passkey itself, so
// their offers are sign-up (More ways: the registration dialog), google and passkey. A save that ends from the card is
// reported by the page as converted with its offer (PAGE_CONVERTED): Continue with Google makes (or signs in to) another
// account than the guest's, so the server's own signup step could never tie it back to the nudge the guest saw.
// Converted: the account later signed up, paid for Pro, topped up, added its own key or got Business (the funnel's own
// signup and paid steps), within PROMPT_CONVERT_DAYS of the moment last being shown, once per moment and offer.
export const PROMPT_STEPS = Object.freeze(['prompt-shown', 'prompt-clicked', 'prompt-converted', 'prompt-agent-shown', 'prompt-agent-clicked'])
export const PROMPT_STAGES = Object.freeze(['shown', 'clicked', 'converted'])
/** Through which door a moment was shown or clicked: the app's own page, or an agent (its refusal, its links). */
export const PROMPT_VIAS = Object.freeze(['app', 'agent'])
/** The step a moment's stage is counted as, by door. */
export const promptStep = (stage, via = 'app') => (via === 'agent' && stage !== 'converted' ? `prompt-agent-${stage}` : `prompt-${stage}`)
export const PROMPT_MOMENTS = Object.freeze(['agent-limit', 'business-sso', 'business-scim', 'business-log', 'business-live', 'save-after-keep', 'menu-pro', 'save-after-edit', 'save-nudge', 'live-try-end', 'save-after-share', 'save-on-leave', 'save-after-copy', 'save-on-return'])
export const PROMPT_OFFERS = Object.freeze(['sign-up', 'verify', 'pro', 'topup', 'own-key', 'business', 'google', 'passkey'])
const SAVE_OFFERS = Object.freeze(['sign-up', 'google', 'passkey'])
/** Which offers each moment makes (a click or a conversion of any other is not counted for it). */
export const MOMENT_OFFERS = Object.freeze({
  'agent-limit': Object.freeze(['sign-up', 'verify', 'pro', 'topup', 'own-key']),
  'business-sso': Object.freeze(['business']),
  'business-scim': Object.freeze(['business']),
  'business-log': Object.freeze(['business']),
  'business-live': Object.freeze(['business', 'pro']),
  'save-after-keep': SAVE_OFFERS,
  'menu-pro': Object.freeze(['pro']),
  'save-after-edit': SAVE_OFFERS,
  'save-nudge': SAVE_OFFERS,
  'live-try-end': Object.freeze(['pro', 'business']),
  'save-after-share': SAVE_OFFERS,
  'save-on-leave': SAVE_OFFERS,
  'save-after-copy': SAVE_OFFERS,
  'save-on-return': SAVE_OFFERS,
})
/** The guest save nudge's moments (guests only when shown or clicked). */
export const SAVE_MOMENTS = Object.freeze(['save-after-keep', 'save-after-edit', 'save-nudge', 'save-after-share', 'save-on-leave', 'save-after-copy', 'save-on-return'])
/** Whether the page itself may report this moment and offer converted: a one-click save from the nudge's card, ended. */
export const pageConverts = (moment, offer) => SAVE_MOMENTS.includes(moment) && (offer === 'google' || offer === 'passkey')
export const PROMPT_CONVERT_DAYS = 30
export const PROMPT_MOMENT_LABELS = Object.freeze({
  'agent-limit': 'Free agent requests used up',
  'business-sso': 'Single sign-on on a team without Business',
  'business-scim': 'SCIM on a team without Business',
  'business-log': 'Activity log on a team without Business',
  'business-live': 'Slatebox Live without Pro or Business',
  'save-after-keep': 'Guest asked to save after keeping an agent change',
  'menu-pro': 'Get Slatebox Pro in the account menu',
  'save-after-edit': 'Guest asked to save after their first change',
  'save-nudge': 'Guest asked to save (5 notes)',
  'live-try-end': 'Free listening try ran out during a call',
  'save-after-share': 'Guest asked to save after trying to share',
  'save-on-leave': 'Guest asked to save as they left with work to keep',
  'save-after-copy': 'Guest asked to save after copying a slate they viewed',
  'save-on-return': 'Guest asked to save on coming back to their slate',
})
export const PROMPT_OFFER_LABELS = Object.freeze({
  'sign-up': 'Saved their work',
  verify: 'Confirmed their email',
  pro: 'Slatebox Pro',
  topup: 'Top-up',
  'own-key': 'Own key',
  business: 'Slatebox Business',
  google: 'Saved with Google (one click)',
  passkey: 'Saved with a passkey (one click)',
})
/** The funnel step (and paid kind) that converts an offer: signup → sign-up, paid pro → pro, and so on. */
export const CONVERSION_OFFER = Object.freeze({ signup: 'sign-up', 'paid:pro': 'pro', 'paid:topup': 'topup', 'paid:ownkey': 'own-key', 'paid:business': 'business' })

/** A prompt's kind as stored: the moment, or '<moment>.<offer>'. Null when the pair is not one the moment makes. */
export function promptKind(moment, offer = null) {
  if (!PROMPT_MOMENTS.includes(moment)) return null
  if (offer === null || offer === undefined) return moment
  return MOMENT_OFFERS[moment].includes(offer) ? `${moment}.${offer}` : null
}

/** A stored kind read back: { moment, offer|null }, or null. */
export function readPromptKind(kind) {
  if (typeof kind !== 'string') return null
  const [moment, offer = null, ...rest] = kind.split('.')
  if (rest.length || !promptKind(moment, offer)) return null
  return { moment, offer }
}

// Side steps too: the start conversation (typed words on /new open a slate and a talk with the agent, which reads a
// site the person named, proposes a plan and builds it), once per account each, and a talk that could not go on.
// And (growth tick 61) the first change the agent made on a person's slate, once per account, with how long it took
// (first-change, kind firstChangeKind: '<surface>.<auto|press>.<bucket>').
export const START_STEPS = Object.freeze(['start-talk', 'start-site', 'start-plan', 'start-built', 'start-fallback', 'first-change', 'made'])
export const START_STEP_LABELS = Object.freeze({
  'start-talk': 'Started a conversation from their own words',
  'start-site': 'Had a site read for their slate',
  'start-plan': 'Got a plan from the start conversation',
  'start-built': 'Built the start conversation’s plan',
  'start-fallback': 'Start conversation could not go on',
  'first-change': 'Got the first change on their slate',
  made: 'Had something made on their empty slate',
})
/** What was made on an empty slate and is there without a Keep (server/exec/landing.mjs): nothing the person changed themselves. */
export const MADE_KINDS = Object.freeze(['drawing', 'picture', 'design', 'board'])

// Time to the first change (growth tick 61): where it came from (talk: the start conversation's build on its slate;
// interview: the start page's "Talk it through", whose tile build opens the slate), whether the person
// pressed for it or it went ahead on its own after its countdown, and how long after the slate opened, in buckets.
export const FIRST_CHANGE_SURFACES = Object.freeze(['talk', 'interview'])
export const FIRST_CHANGE_HOW = Object.freeze(['auto', 'press'])
export const FIRST_CHANGE_BUCKETS = Object.freeze([['lt15s', 15], ['lt30s', 30], ['lt60s', 60], ['lt2m', 120], ['lt5m', 300], ['5m-plus', Infinity]])
/** The kind of a first-change step: '<surface>.<how>.<bucket>', or null for an unknown surface or no time. */
export function firstChangeKind(surface, how, ms) {
  if (!FIRST_CHANGE_SURFACES.includes(surface) || !FIRST_CHANGE_HOW.includes(how)) return null
  const seconds = Number(ms) / 1000
  if (!Number.isFinite(seconds) || seconds < 0) return null
  return `${surface}.${how}.${FIRST_CHANGE_BUCKETS.find(([, under]) => seconds < under)[0]}`
}
/** A first-change kind as kept: a known one, else none. */
export function readFirstChangeKind(kind) {
  if (typeof kind !== 'string') return null
  const [surface, how, bucket, ...rest] = kind.split('.')
  return !rest.length && FIRST_CHANGE_SURFACES.includes(surface) && FIRST_CHANGE_HOW.includes(how) && FIRST_CHANGE_BUCKETS.some(([name]) => name === bucket) ? kind : null
}

// Side steps too: Living architecture's slates opened from their GitHub pages (ref=github-arch,
// imports/api/common/architecture-public.mjs): viewed, "Make one for your repo" and "Request to join" clicked,
// and a request to join sent. A visitor with no account is counted by the day only (anonymousStep).
export const ARCH_STEPS = Object.freeze(['arch-view', 'arch-make', 'arch-join', 'arch-join-requested'])
export const ARCH_STEP_LABELS = Object.freeze({
  'arch-view': 'Opened an architecture from GitHub',
  'arch-make': 'Clicked Make one for your repo',
  'arch-join': 'Clicked Request to join a team',
  'arch-join-requested': 'Asked to join a team',
})

// Side steps too: maps of public GitHub repositories (/map; server/repo-map): a map looked at (kind 'page' or 'embed'), a
// map made (a commit read for the first time), a copy made as a slate, and a README badge fetched. GitHub's picture proxy
// fetches a badge for its readers and keeps it for hours, so 'map-badge' says badges are out there, not how many saw one.
// Counted by the day with no account, never with the repository's name.
export const MAP_STEPS = Object.freeze(['map-view', 'map-made', 'map-copy', 'map-badge'])
export const MAP_STEP_LABELS = Object.freeze({
  'map-view': 'Opened a map of a GitHub repository',
  'map-made': 'Had a repository mapped',
  'map-copy': 'Made a copy of a map',
  'map-badge': 'README badge fetched',
})
export const MAP_VIEW_KINDS = Object.freeze(['page', 'embed'])

// Side steps too: Slatebox Live (growth tick 31): listening to a call started (live.open handed out its ticket after every
// check passed), once per account, so the funnel shows who tried the agent on a call, from which link (the row's source)
// and from where in the app. kind '<entry>.<plan>': entry is where Start was pressed (LIVE_START_ENTRIES: the slate's
// Listen to a call, a huddle's, the + menu's Invite Slatebox to a Zoom meeting, the start page's Turn a call into a slate
// (new-tile, growth tick 37); anything else 'other'), plan the plan it
// ran on (LIVE_START_PLANS: 'try' is a free account's one try).
// (growth tick 46: also chat, Ask Slatebox's Live card, and link, a /new?live=start or ?live=zoom address that opened a
// fresh slate with Listen to a call asked)
export const LIVE_STEPS = Object.freeze(['live-start'])
export const LIVE_STEP_LABELS = Object.freeze({ 'live-start': 'Started the agent listening to a call' })
export const LIVE_START_ENTRIES = Object.freeze(['dock', 'huddle', 'zoom-invite', 'new-tile', 'chat', 'link'])
export const LIVE_START_PLANS = Object.freeze(['try', 'pro', 'business', 'education', 'self-host'])
/** A live-start's kind as stored: '<entry>.<plan>' from known names only ('other' for an unknown entry), or null. */
export function liveStartKind(entry, plan) {
  if (!LIVE_START_PLANS.includes(plan)) return null
  return `${LIVE_START_ENTRIES.includes(entry) ? entry : 'other'}.${plan}`
}
/** A stored live-start kind read back as kept (liveStartKind's shape), or null. */
export function readLiveStartKind(kind) {
  if (typeof kind !== 'string') return null
  const [entry, plan, ...rest] = kind.split('.')
  if (rest.length || !(LIVE_START_ENTRIES.includes(entry) || entry === 'other') || !LIVE_START_PLANS.includes(plan)) return null
  return kind
}

// Side steps too: Slatebox Live's ways in, seen and opened (growth tick 46: 0 listening sessions ever on prod, and nothing
// said whether anyone saw a way in). Each once per account per entry (funnel-core.mjs courseMark's shape), kind the entry
// (LIVE_START_ENTRIES), reported by the page (growth.live):
// - live-seen: the way in was on the person's screen: the slate's Listen to a call (dock: the button, or the notice's
//   button for a guest or a plan without it), the start page's Turn a call into a slate (new-tile), the + menu's Invite
//   Slatebox to a Zoom meeting (zoom-invite, when the menu showed it), a huddle's Listen to this huddle (huddle), Ask
//   Slatebox's Live card (chat), or a slate opened from a /new?live= link (link).
// - live-opened: pressed: the dialog or the notice opened from it. live-start (above) is the Start pressed after.
export const LIVE_ENTRY_STEPS = Object.freeze(['live-seen', 'live-opened'])
export const LIVE_ENTRY_STEP_LABELS = Object.freeze({
  'live-seen': 'Saw a way in to Slatebox Live',
  'live-opened': 'Opened Listen to a call',
})
/** A live-seen or live-opened kind as stored: the entry when it is a known one, else null (not counted). */
export const liveEntryKind = (entry) => (LIVE_START_ENTRIES.includes(entry) ? entry : null)

// Side steps too: courses (growth course funnel, 2026-12-04), so the funnel shows which links bring learners: a course
// started (the account's first learn.enroll of a library course, built-in or public), finished (the enrollment reached
// every required step of its badge criteria: deriveProgress complete) and its certificate issued (certificates.mjs
// certify, also when a guest's progress comes over to an account: enrollments.mjs awardClaimed). Each once per account
// per course, under the account's own source like every step. kind: the course's library item id (courseStepKind), never
// a title, a name or anything about the learner; a project course's certificate (no library item) is kind 'project'.
// A guest counts under their guest account, as every step does: signing up in place keeps the id (and the row); a guest
// who signs in to another account leaves the steps they reached on the guest's row, and what the account then earns
// (a certificate in awardClaimed) counts under the account.
export const COURSE_STEPS = Object.freeze(['course-start', 'course-finish', 'certificate-issued'])
export const COURSE_STEP_LABELS = Object.freeze({
  'course-start': 'Started a course',
  'course-finish': 'Finished a course',
  'certificate-issued': 'Earned a course certificate',
})
// The quick run's finale reached (posture 2026-12-13, fun P2-5 / edges C10): the quickFirst keep-or-revert rule reads how
// many learners finish the quick run, which course-finish cannot say (the badge needs the full course). Counted by the
// server (enrollments.mjs step) when a learner playing the quick run opens its finale; once per account per course, its
// kind the course's library item id, as the course steps.
export const COURSE_QUICK_STEPS = Object.freeze(['course-quick-finale'])
export const COURSE_QUICK_LABELS = Object.freeze({ 'course-quick-finale': 'Finished a course\'s quick run' })
/** The kind a project course's certificate is kept under (a project id names a team's own drive: never kept). */
export const PROJECT_COURSE_KIND = 'project'
const COURSE_ID = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
/** A course step's kind as stored: the library item id as it is (case kept), 'project', or null for anything else. */
export function courseStepKind(itemId) {
  if (itemId === PROJECT_COURSE_KIND) return PROJECT_COURSE_KIND
  return typeof itemId === 'string' && COURSE_ID.test(itemId) ? itemId : null
}
// And how far into a course a learner gets, stop by stop (2026-12-11: 79% of course starts left by step 1, and nothing
// said where the rest stopped): 'course-stop', counted by the server as a learner opens a stop of a course's tour they
// had not opened before (enrollments.mjs step), when the number of different stops they have opened reaches one of
// COURSE_STOP_MARKS. Kept once per account per course and mark, its kind the mark ('stop-3'), never the course or
// anything about the learner: summed over every course, the kinds draw the drop from stop to stop (launch-watch reads
// growthEvents by step and kind). The order a learner plays the stops in does not matter: it counts stops reached.
export const COURSE_STOP_STEPS = Object.freeze(['course-stop'])
export const COURSE_STOP_LABELS = Object.freeze({ 'course-stop': 'Reached a stop of a course' })
export const COURSE_STOP_MARKS = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80])
/** What the server reports for a course stop: '<itemId>:<stops reached>', or null for a count that is no mark. */
export function courseStopReport(itemId, stops) {
  const course = courseStepKind(itemId)
  return course && course !== PROJECT_COURSE_KIND && COURSE_STOP_MARKS.includes(stops) ? `${course}:${stops}` : null
}
/** A course stop report read back: { course, kind: 'stop-<n>', mark (the once-per-account field, dot-free) } or null. */
export function readCourseStop(report) {
  if (typeof report !== 'string') return null
  const cut = report.lastIndexOf(':')
  const course = cut > 0 ? courseStepKind(report.slice(0, cut)) : null
  const n = Number(report.slice(cut + 1))
  if (!course || course === PROJECT_COURSE_KIND || !/^\d{1,3}$/.test(report.slice(cut + 1)) || !COURSE_STOP_MARKS.includes(n)) return null
  return { course, kind: `stop-${n}`, mark: `${course}~${n}` }
}

/**
 * A certificate's course as a course step's kind (certificates.mjs certify's drive): a built-in library course's item id
 * (drive.libraryCourse), a public course's ('lib:<itemId>', enrollments.mjs courseKey), else 'project' (a project
 * course: its project id names a team's own drive, never kept).
 */
export function certificateCourseKind(drive) {
  if (typeof drive?.libraryCourse?.itemId === 'string') return courseStepKind(drive.libraryCourse.itemId)
  const id = typeof drive?._id === 'string' ? drive._id : ''
  return id.startsWith('lib:') ? courseStepKind(id.slice(4)) : PROJECT_COURSE_KIND
}

// The pay sheet's own steps (growth pay funnel, 2026-12-02), for Pro and Business: the sheet shown (with where it was
// opened), a Checkout session made for it (checkout-started; the sheet makes one as soon as it opens a payable pane for a
// member, and for a guest only once they have signed in from its account step), the payment completed, a session that
// ran out unpaid (checkout-expired, from the processor's webhook), and the sheet closed without paying (with how far the
// person got: before-account, a guest who closed the account step; before-card, after-card, after-error). Counted once per account
// per day per step and kind (payStep in funnel-core.mjs), never per click, so a reload or a quick change of mind is one.
// kind: '<plan>.<surface>', and '<plan>.<surface>.<stage>' for a close. No card data, no email, no account id in a row.
export const PAY_STEPS = Object.freeze(['pay-sheet-shown', 'checkout-started', 'checkout-completed', 'checkout-expired', 'pay-sheet-closed'])
export const PAY_PLANS = Object.freeze(['pro', 'business'])
// Where the sheet was opened: the account menu, the profile's Pro panel, the team page, the site's /pro and
// /business links (site), any other ?pay= link (link), Your Pro inside the sheet (manage), the reminder after a
// closed sheet (recovery), the in-place refusals by what the person was doing (draft, call, image, …), and the ended
// Listening bar once a free listening try ran out during a call (live, growth tick 45), and the Business notice on
// single sign-on, SCIM or the activity log, right where a team owner or admin found it off (security, growth tick 58).
export const PAY_SURFACES = Object.freeze(['menu', 'profile', 'team', 'site', 'link', 'manage', 'recovery', 'draft', 'call', 'image', 'pictures', 'plan', 'agents', 'voice', 'live', 'security', 'other'])
export const PAY_CLOSE_STAGES = Object.freeze(['before-account', 'before-card', 'after-card', 'after-error'])
export const PAY_STEP_LABELS = Object.freeze({
  'pay-sheet-shown': 'Opened the pay sheet',
  'checkout-started': 'A payment session was made',
  'checkout-completed': 'Paid',
  'checkout-expired': 'A payment session ran out unpaid',
  'pay-sheet-closed': 'Closed the pay sheet without paying',
})
/** A surface as counted: one of PAY_SURFACES, else 'other'. */
export const paySurface = (surface) => (PAY_SURFACES.includes(surface) && surface !== 'other' ? surface : 'other')
/** A pay step's kind as stored, or null when the step, plan or stage is not one counted. */
export function payKind(step, { plan, surface = null, stage = null } = {}) {
  if (!PAY_STEPS.includes(step) || !PAY_PLANS.includes(plan)) return null
  const where = paySurface(surface)
  if (step !== 'pay-sheet-closed') return `${plan}.${where}`
  return PAY_CLOSE_STAGES.includes(stage) ? `${plan}.${where}.${stage}` : null
}
/** A stored pay kind read back: { plan, surface, stage|null }, or null. */
export function readPayKind(kind) {
  if (typeof kind !== 'string') return null
  const [plan, surface, stage = null, ...rest] = kind.split('.')
  if (rest.length || !PAY_PLANS.includes(plan) || !PAY_SURFACES.includes(surface)) return null
  if (stage !== null && !PAY_CLOSE_STAGES.includes(stage)) return null
  return { plan, surface, stage }
}

// A side step too (growth tick 42): the account's browser had a person's first input on a page (a pointer press, a key,
// a touch or a wheel turn the browser marks as trusted; never a script's). Crawlers that run the page (and our own
// scripted runs) make accounts and slates but never press anything, so this is how a read tells people from pages
// opened by a program. Once per account, no kind.
export const HUMAN_STEPS = Object.freeze(['first-input'])
export const HUMAN_STEP_LABELS = Object.freeze({ 'first-input': 'Pressed, typed or touched on a page' })

// A side step too (growth tick 53): "Bring a teammate" (TeammateNudge.jsx, teammate-nudge.mjs) was on screen, once per
// account, its kind why it showed: 'kept' (an agent result kept, or the start conversation's plan built, on the person's
// own private slate) or 'notes' (two more notes of their own). Its shares count as before (share, nudge-copy/nudge-send),
// so shown against shared says whether the card works. Reported by the page (growth.teammate).
export const TEAMMATE_STEPS = Object.freeze(['teammate-shown'])
// And 'team-start' (growth tick 59): Share opened at its team step on a copy from "Run it with your team".
// And 'agent-made' (agent-slates-opened 2026-12-13): the card on a slate an outside agent made for the person (agent-made.mjs).
export const TEAMMATE_REASONS = Object.freeze(['kept', 'notes', 'team-start', 'agent-made'])
export const TEAMMATE_STEP_LABELS = Object.freeze({ 'teammate-shown': 'Saw Bring a teammate' })
/** A teammate-shown kind as kept: one of TEAMMATE_REASONS, or null. */
export const teammateReasonKind = (reason) => (typeof reason === 'string' && TEAMMATE_REASONS.includes(reason) ? reason : null)

// Side steps too (growth tick 56): a library item's page opened, and a copy made from it, each with its kind
// '<screen>-<item kind>' (dot-free: it names the account's once-only mark): 'phone' (a touch screen whose shorter side is under 600px, phoneView.mjs) or 'wide', so a read
// can tell how many phone visitors open a library item and get their own copy, beside wide screens. Reported by the page
// (growth.library); an account's once per step, a visitor with no account counted by the day (anonymousStep).
export const LIBRARY_STEPS = Object.freeze(['library-open', 'library-copy'])
export const LIBRARY_STEP_LABELS = Object.freeze({
  'library-open': 'Opened a library item',
  'library-copy': 'Made a copy from the library',
})
export const LIBRARY_SCREENS = Object.freeze(['phone', 'wide'])
export const LIBRARY_ITEM_KINDS = Object.freeze(['slate', 'presentation', 'component', 'infographic', 'recipe', 'course'])
/** A library step's kind as kept: '<screen>-<item kind>' from known names only, or null. */
export function libraryStepKind(value) {
  if (typeof value !== 'string') return null
  const [screen, kind, more] = value.split('-')
  return more === undefined && LIBRARY_SCREENS.includes(screen) && LIBRARY_ITEM_KINDS.includes(kind) ? `${screen}-${kind}` : null
}

// Side steps too: a diagram opened from a link (/draw, pages/DrawLink.jsx), and Edit or Share pressed on it, so a read can
// tell whether links people pass around bring anyone in. No kind: nothing about the diagram, its size or its kind is sent.
// Reported by the page (growth.drawLink); an account's once per step, a visitor with no account by the day (anonymousStep).
export const DRAW_STEPS = Object.freeze(['draw-open', 'draw-edit', 'draw-share'])
export const DRAW_STEP_LABELS = Object.freeze({
  'draw-open': 'Opened a diagram link',
  'draw-edit': 'Edited a diagram from a link',
  'draw-share': 'Shared a diagram from a link',
})

// A side step too (growth tick 69): 'together', a slate a second, different person joined live (their canvas took the
// slate's room token while the first person's was still live; server/growth/together-core.mjs). Recorded once per slate,
// counted under the slate owner's source; its kind who made it two: 'member' (an account) or 'guest'. No ids, no names.
export const TOGETHER_STEPS = Object.freeze(['together'])
export const TOGETHER_KINDS = Object.freeze(['member', 'guest'])
export const TOGETHER_STEP_LABELS = Object.freeze({ together: 'A second person joined a slate live' })
/** A together kind as kept: one of TOGETHER_KINDS, or null. */
export const togetherKind = (kind) => (typeof kind === 'string' && TOGETHER_KINDS.includes(kind) ? kind : null)

// Side steps too (save-v2, 2026-12-10): the guest save card's context and what became of it, so a read can tell why it
// converts or not (v2.17.15: shown 10 times, clicked 0, and nothing said whether guests closed it, ignored it or left).
// save-card-shown, kind '<reason>-<screen>-<open>': the rule that showed it (SAVE_CARD_REASONS), phone or wide, and how
// long the slate had been open (SAVE_CARD_OPEN). save-card-outcome, kind '<reason>-<outcome>-<screen>': later (Not now),
// ignored (on screen SAVE_CARD_IGNORE_MS untouched; it folds into the small Save button), left (the page hidden or left
// with the card up), reopened (the small Save button pressed), google, passkey or more (a button chosen). Dot-free (each
// names the account's once-only mark): once per account per step and kind. Reported by the page (growth.saveCard),
// guests only. No ids, no names, no slate content.
// save-card-method, kind '<method>-<end>-<screen>' (save-card-converts, 2026-12-16): how a way to save picked on the card
// ended, so a read can tell which step loses people. PROD, 7 days to 2026-12-16: 14 cards seen, one Continue with Google
// pressed (after a Keep, 3.5 s after the card showed), and no account came of it; nothing said whether the Google window
// was closed, refused or never opened. Methods (SAVE_CARD_METHODS): google, passkey, more (the Save your work dialog).
// Ends (SAVE_CARD_METHOD_ENDS): emailed (a passkey's email given, the device's prompt asked for), closed (the Google window
// or the device's prompt dismissed, the dialog closed still a guest), failed (an error said: a window blocked, a refusal,
// an address with an account already), done (the account saved: said by the saved account).
export const SAVE_CARD_STEPS = Object.freeze(['save-card-shown', 'save-card-outcome', 'save-card-method'])
export const SAVE_CARD_STEP_LABELS = Object.freeze({
  'save-card-shown': 'Saw the save card (why, screen, time open)',
  'save-card-outcome': 'What became of the save card',
  'save-card-method': 'How a way to save from the card ended',
})
export const SAVE_CARD_METHODS = Object.freeze(['google', 'passkey', 'more'])
export const SAVE_CARD_METHOD_ENDS = Object.freeze(['emailed', 'closed', 'failed', 'done'])
export const SAVE_CARD_REASONS = Object.freeze(['kept', 'share', 'leave', 'edit', 'notes', 'copy', 'return'])
export const SAVE_CARD_SCREENS = Object.freeze(['phone', 'wide'])
export const SAVE_CARD_OUTCOMES = Object.freeze(['later', 'ignored', 'left', 'reopened', 'google', 'passkey', 'more'])
export const SAVE_CARD_OPEN = Object.freeze([['lt30s', 30], ['lt2m', 120], ['lt5m', 300], ['lt15m', 900], ['15m-plus', Infinity]])
/** The kind of save-card-shown: '<reason>-<screen>-<open bucket>', or null for an unknown reason or screen, or no time. */
export function saveCardShownKind(reason, screen, openedMs) {
  if (!SAVE_CARD_REASONS.includes(reason) || !SAVE_CARD_SCREENS.includes(screen)) return null
  const seconds = Number(openedMs) / 1000
  if (!Number.isFinite(seconds) || seconds < 0) return null
  return `${reason}-${screen}-${SAVE_CARD_OPEN.find(([, under]) => seconds < under)[0]}`
}
/** The kind of save-card-outcome: '<reason>-<outcome>-<screen>', or null for an unknown name. */
export function saveCardOutcomeKind(reason, outcome, screen) {
  return SAVE_CARD_REASONS.includes(reason) && SAVE_CARD_OUTCOMES.includes(outcome) && SAVE_CARD_SCREENS.includes(screen) ? `${reason}-${outcome}-${screen}` : null
}
/** The kind of save-card-method: '<method>-<end>-<screen>', or null for an unknown name (emailed: a passkey's only). */
export function saveCardMethodKind(method, end, screen) {
  if (!SAVE_CARD_METHODS.includes(method) || !SAVE_CARD_METHOD_ENDS.includes(end) || !SAVE_CARD_SCREENS.includes(screen)) return null
  return end === 'emailed' && method !== 'passkey' ? null : `${method}-${end}-${screen}`
}
/** Whether a save-card-method kind is a save that ended (said by the saved account, a member by then). */
export const saveCardMethodDone = (kind) => typeof kind === 'string' && kind.split('-')[1] === 'done'
/** A save-card step's kind as kept: one these functions make, else null. */
export function readSaveCardKind(step, kind) {
  if (typeof kind !== 'string') return null
  const parts = kind.split('-')
  if (step === 'save-card-shown') {
    const [reason, screen, ...open] = parts
    return SAVE_CARD_REASONS.includes(reason) && SAVE_CARD_SCREENS.includes(screen) && SAVE_CARD_OPEN.some(([name]) => name === open.join('-')) ? kind : null
  }
  if (step === 'save-card-outcome') return parts.length === 3 && saveCardOutcomeKind(...parts) === kind ? kind : null
  if (step === 'save-card-method') return parts.length === 3 && saveCardMethodKind(...parts) === kind ? kind : null
  return null
}

// Side steps too (Team from a shared slate, 2026-12-10, server/teams/from-slate-core.mjs): the owner's one-time card
// "2 people worked on this together" shown (once per slate), then Add to my team pressed (or said in Ask Slatebox, or
// an agent's team.fromSlate saved), then a project started with the slate. Counted for the slate's owner per slate, like
// together: no kind, no slate id, no names.
export const TOGETHER_CARD_STEPS = Object.freeze(['together-card-shown', 'together-card-added', 'together-card-project'])
export const TOGETHER_CARD_STEP_LABELS = Object.freeze({
  'together-card-shown': 'Saw the worked-together card',
  'together-card-added': 'Added the people on a slate to their team',
  'together-card-project': 'Started a project with a shared slate',
})

// Side steps too (agent-slate-share-loop, 2026-12-14): sharing a slate an outside agent made. PROD, 7 days: agents made 21
// slates and their owners hand-edited 13, yet 0 were shared. Each is counted once per slate (the store that says "first
// time" keeps it: server/mcp/share-offers.mjs, adoption-core.mjs), every slate counts, an account from before the funnel
// too. The offer is counted for the account the agent works for, the link and the teammate for the slate's owner. Kinds:
//   agent-slate-share-offered: an MCP result on a slate the agent made or changed asked it to offer the team a way in;
//     'invite' (it holds slates:share and can make the link) or 'share' (it points the person to Share).
//   agent-slate-link-copied: the owner copied ('copy') or sent ('send') the edit link from "Made by <agent> for you".
//   agent-slate-teammate-joined: someone else first opened the agent-made slate on the canvas: 'member' or 'guest'.
// No ids, no names, no slate content.
export const AGENT_SLATE_STEPS = Object.freeze(['agent-slate-share-offered', 'agent-slate-link-copied', 'agent-slate-teammate-joined'])
export const AGENT_SLATE_KINDS = Object.freeze({
  'agent-slate-share-offered': Object.freeze(['invite', 'share']),
  'agent-slate-link-copied': Object.freeze(['copy', 'send']),
  'agent-slate-teammate-joined': Object.freeze(['member', 'guest']),
})
export const AGENT_SLATE_STEP_LABELS = Object.freeze({
  'agent-slate-share-offered': 'An agent was asked to offer the team a way onto a slate it made or changed',
  'agent-slate-link-copied': 'Copied or sent the edit link of a slate an agent made',
  'agent-slate-teammate-joined': 'Someone else joined a slate an agent made',
})
/** An agent-slate step's kind as kept: one of AGENT_SLATE_KINDS[step], or null. */
export const agentSlateKind = (step, kind) => (AGENT_SLATE_KINDS[step]?.includes(kind) ? kind : null)

// Activated (adoption metrics, 2026-12-11; honest since feat/activation-1213): the person changed a slate of their own by
// hand, its notes (leaving ACTIVATED_NOTES or more) or a board's cards, so a ready-made board nobody touched does not
// count, and a board worked on does. Counted from the save itself, and caught up at the account's next report
// (server/growth/adoption-core.mjs activatingSave, activatedRead). Once per account. No kind.
export const ACTIVATION_STEPS = Object.freeze(['activated'])
export const ACTIVATED_NOTES = 3
export const ACTIVATION_STEP_LABELS = Object.freeze({ activated: 'Changed a slate of their own by hand: 3 or more notes, or a board\'s cards' })

// Side steps too (viewer-to-signup, 2026-12-13, viewer-copy.mjs): the "Make this slate your own" card a guest sees after
// looking at someone else's slate (a shared link, a public slate, an embed). viewer-card-shown and viewer-card-dismissed,
// kind the surface; viewer-card-clicked, kind '<surface>-<offer>' (copy or start); viewer-copy-made, kind the surface; and
// viewer-signup, kind '<surface>-<offer>': the account signed up within VIEWER_SIGNUP_DAYS of a copy made or Start pressed
// (said by the saved account's page: a Google sign-up may be another account than the guest's). Dot-free kinds (each names
// the account's once-only mark): once per account per step and kind; a visitor with no account (shown, clicked,
// dismissed) is counted by the day under the source their browser remembers. No ids, no names, no slate content.
// viewer-engaged (shared-link leftovers, 2026-12-14): the dwell step. Someone with no saved account stayed VIEWER_ENGAGE_MS
// (20 s, page visible) on a slate someone else made, card or not, kind the surface or 'edit' (an edit link, a workshop
// joined), once per slate in a tab: launch-watch's shared path counts opens, then engaged, then the cards.
export const VIEWER_STEPS = Object.freeze(['viewer-card-shown', 'viewer-card-clicked', 'viewer-card-dismissed', 'viewer-copy-made', 'viewer-signup', 'viewer-engaged'])
/** The viewer steps a visitor with no account may report (a copy makes a guest account first; a sign-up is an account). */
export const VIEWER_ANONYMOUS_STEPS = Object.freeze(['viewer-card-shown', 'viewer-card-clicked', 'viewer-card-dismissed', 'viewer-engaged'])
export const VIEWER_STEP_LABELS = Object.freeze({
  'viewer-card-shown': 'Saw Make this slate your own on someone else\'s slate',
  'viewer-card-clicked': 'Pressed Make your own copy or Start your own slate',
  'viewer-card-dismissed': 'Put away Make this slate your own',
  'viewer-copy-made': 'Made their own copy of someone else\'s slate',
  'viewer-signup': 'Signed up after a copy or Start from someone else\'s slate',
  'viewer-engaged': 'Stayed 20 s on someone else\'s slate',
})
const VIEWER_OFFER_STEPS = new Set(['viewer-card-clicked', 'viewer-signup'])
/** A viewer step's kind as kept: the surface, or '<surface>-<offer>' for a click or a sign-up; anything else null. */
export function viewerStepKind(step, kind) {
  if (!VIEWER_STEPS.includes(step) || typeof kind !== 'string') return null
  // the dwell step is counted for editors too (an edit link, a workshop joined): kind 'edit'
  if (step === 'viewer-engaged') return viewerEngagedSurface(kind)
  const [surface, offer, ...rest] = kind.split('-')
  if (rest.length || !viewerSurface(surface)) return null
  if (VIEWER_OFFER_STEPS.has(step)) return viewerOffer(offer) ? `${surface}-${offer}` : null
  return offer === undefined ? surface : null
}

// Side steps too (shared-link sign-up, 2026-12-13, joiner-keep.mjs): "Keep what you made here", the card someone with no
// account (or a guest) gets after taking part on someone else's slate: a change made through an edit link, or time live
// beside someone. joiner-card-shown and joiner-card-dismissed, kind the moment (edit, live); joiner-card-clicked, kind
// '<moment>-<offer>' (keep or start); joiner-kept, kind the moment (the guest account the keep made); and joiner-signup,
// kind '<moment>-<offer>': the account signed up within JOINER_SIGNUP_DAYS of a keep or a Start (said by the saved
// account's page). Once per account per step and kind; a visitor with no account (shown, clicked, dismissed) is counted by
// the day under the source their browser remembers. No ids, no names, no slate content.
export const JOINER_STEPS = Object.freeze(['joiner-card-shown', 'joiner-card-clicked', 'joiner-card-dismissed', 'joiner-kept', 'joiner-signup'])
/** The joiner steps a visitor with no account may report (a keep makes a guest account first; a sign-up is an account). */
export const JOINER_ANONYMOUS_STEPS = Object.freeze(['joiner-card-shown', 'joiner-card-clicked', 'joiner-card-dismissed'])
export const JOINER_STEP_LABELS = Object.freeze({
  'joiner-card-shown': 'Saw Keep what you made here on someone else\'s slate',
  'joiner-card-clicked': 'Pressed Keep this slate or Start your own slate',
  'joiner-card-dismissed': 'Put away Keep what you made here',
  'joiner-kept': 'Kept someone else\'s slate they worked on in My slates',
  'joiner-signup': 'Signed up after a keep or Start from someone else\'s slate',
})
const JOINER_OFFER_STEPS = new Set(['joiner-card-clicked', 'joiner-signup'])
/** A joiner step's kind as kept: the moment, or '<moment>-<offer>' for a click or a sign-up; anything else null. */
export function joinerStepKind(step, kind) {
  if (!JOINER_STEPS.includes(step) || typeof kind !== 'string') return null
  const [moment, offer, ...rest] = kind.split('-')
  // the shared slate header's Try free is a Start with no card: its sign-up is 'header-start' (joiner-keep.mjs rememberHeaderStart)
  if (step === 'joiner-signup' && moment === 'header' && offer === 'start' && !rest.length) return 'header-start'
  if (rest.length || !joinerMomentOf(moment)) return null
  if (JOINER_OFFER_STEPS.has(step)) return joinerOffer(offer) ? `${moment}-${offer}` : null
  return offer === undefined ? moment : null
}

// Side steps too: files and links a slate leaves Slatebox by (server/shared-links/counting.mjs). export-made: a file made
// ('<format>-agent' or '<format>-person'); link-made and link-off: a link anyone can open made or turned off ('agent' or
// 'person', whoever asked); link-open: a person had its page before them for two seconds ('<view|present>-<agent|person>',
// whoever made it); link-file: one of its files fetched whole, saved ('<format>') or shown somewhere else than on its page
// ('<format>-shown'), which a program can do too, so it is never called an open. Totals by day: no slate, link, name or address.
export const LINK_STEPS = Object.freeze(['export-made', 'link-made', 'link-off', 'link-open', 'link-file'])
export const LINK_STEP_LABELS = Object.freeze({
  'export-made': 'Made a file of a slate',
  'link-made': 'Shared a slate with a link anyone can open',
  'link-off': 'Turned off a shared link',
  'link-open': 'Opened a shared link',
  'link-file': 'Fetched a file of a shared link',
})
/** The link steps an account takes; the others are a visitor's. */
export const LINK_ACCOUNT_STEPS = Object.freeze(['export-made', 'link-made', 'link-off'])
export const LINK_MAKERS = Object.freeze(['agent', 'person'])
const LINK_FILE_KINDS = Object.freeze(['png', 'svg', 'pdf', 'pptx', 'drawio', 'excalidraw', 'mermaid'])
/** A link step's kind as kept, or null. */
export function linkStepKind(step, kind) {
  if (!LINK_STEPS.includes(step) || typeof kind !== 'string') return null
  const [what, maker, ...rest] = kind.split('-')
  if (rest.length) return null
  if (step === 'link-made' || step === 'link-off') return maker === undefined && LINK_MAKERS.includes(what) ? what : null
  if (step === 'link-file') return (maker === undefined || maker === 'shown') && LINK_FILE_KINDS.includes(what) ? kind : null
  return (step === 'link-open' ? ['view', 'present'] : LINK_FILE_KINDS).includes(what) && LINK_MAKERS.includes(maker) ? `${what}-${maker}` : null
}

/** Every side step beside the funnel. */
// And "How did you hear about Slatebox?" (growth tick 44, found-us.mjs): the choice, and which agent.
export const SIDE_STEPS = Object.freeze([...AGENT_STEPS, ...STARTER_STEPS, ...PROMPT_STEPS, ...START_STEPS, ...ARCH_STEPS, ...MAP_STEPS, ...LIVE_STEPS, ...LIVE_ENTRY_STEPS, ...COURSE_STEPS, ...COURSE_QUICK_STEPS, ...COURSE_STOP_STEPS, ...HUMAN_STEPS, ...FOUND_US_STEPS, ...TEAMMATE_STEPS, ...LIBRARY_STEPS, ...DRAW_STEPS, ...TOGETHER_STEPS, ...SAVE_CARD_STEPS, ...TOGETHER_CARD_STEPS, ...ACTIVATION_STEPS, ...VIEWER_STEPS, ...JOINER_STEPS, ...AGENT_SLATE_STEPS, ...LINK_STEPS])
export const PAID_LABELS = Object.freeze({
  business: 'Slatebox Business',
  pro: 'Slatebox Pro',
  topup: 'Top-up',
  ownkey: 'Own AI key added',
})

export const DIRECT = 'direct'
export const SHARED_LINK = 'shared-link'
export const EXISTING = 'existing'
export const OTHER = 'other'
const LABEL = /^[a-z0-9][a-z0-9._-]{0,39}$/
// app hosts: a click inside Slatebox Cloud is not a source
const OWN_HOSTS = /(^|\.)app\.slatebox\.com$|(^|\.)test\.slatebox\.com$|^localhost$|^127\.0\.0\.1$/

// whether the funnel runs (growth-on.mjs: on its own, so the routes and the first load need not carry the funnel)
export { growthOn } from './growth-on.mjs'

// Do Not Track and Global Privacy Control (privacy-signal.mjs: on their own, so the page's error reports need not carry the funnel)
export { privacySignal, privacySignalFromHeaders } from './privacy-signal.mjs'

/** Whether a user agent is one of our own probes (it contains PROBE_UA_MARK). */
export function probeUserAgent(userAgent) {
  return typeof userAgent === 'string' && userAgent.toLowerCase().includes(PROBE_UA_MARK)
}

/** The same from request headers (Meteor passes user-agent over DDP). */
export function probeFromHeaders(headers) {
  return Boolean(headers && typeof headers === 'object' && probeUserAgent(headers['user-agent']))
}

/**
 * A user agent that names a crawler, a link preview or a headless browser (growth tick 42: search and answer engines
 * that run the page followed slatebox.com's "Open a copy" links, and each run made a guest and a slate nobody saw).
 * Our own probes say so with PROBE_UA_MARK instead, and stay counted as probes.
 */
const CRAWLER_UA = /bot\/|\bbot\b|\+https?:\/\/|crawl|spider|slurp|headlesschrome|phantomjs|lighthouse|google-inspectiontool|googleother|mediapartners-google|feedfetcher|bingpreview|facebookexternalhit|meta-external|embedly|quora link preview|skypeuripreview|chatgpt-user|claude-user|perplexity-user|anthropic-ai|cohere-ai|python-requests|python-urllib|aiohttp|go-http-client|okhttp|curl\/|wget\/|node-fetch|undici|axios\//i
/** Whether a user agent names a crawler, a link preview or a headless browser (CRAWLER_UA). */
export function crawlerUserAgent(userAgent) {
  return typeof userAgent === 'string' && CRAWLER_UA.test(userAgent)
}

/**
 * An automated browser is never counted: navigator.webdriver (test suites, crawlers that say so), or a user agent that
 * names a crawler or a headless browser (crawlerUserAgent). Our own probes (?probe=1, PROBE_UA_MARK) are counted apart
 * as probes, so a probe that also runs headless says so in its user agent.
 */
export function automatedBrowser(nav = globalThis.navigator) {
  try {
    if (nav?.webdriver === true) return true
    const agent = nav?.userAgent
    return crawlerUserAgent(agent) && !probeUserAgent(agent)
  } catch {
    return false
  }
}

/** A crawler or headless browser by its request headers (crawlerUserAgent), never one of our own probes. */
export function automatedFromHeaders(headers) {
  const agent = headers && typeof headers === 'object' ? headers['user-agent'] : null
  return crawlerUserAgent(agent) && !probeUserAgent(agent)
}

/** A source label as stored: lower case, letters, digits, '.', '_' and '-', at most 40. Else null. */
export function cleanLabel(value) {
  if (typeof value !== 'string') return null
  // an address or a link is never a label (nothing that could name a person is kept)
  if (/[@:/\\]|%40/i.test(value)) return null
  const text = value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '-').replace(/[^a-z0-9._-]/g, '').replace(/^[._-]+/, '').slice(0, 40)
  if (!text || !LABEL.test(text)) return null
  // nothing that looks like contact details or a secret
  if (/\b(?:sk|rk|pk)[-_][a-z0-9]{6,}/.test(text)) return null
  return text
}

/** The host a referrer names, without www. Null for none, an unreadable one, or Slatebox Cloud itself. */
export function referrerHost(referrer) {
  if (typeof referrer !== 'string' || !referrer) return null
  try {
    const host = new URL(referrer).hostname.toLowerCase().replace(/^www\./, '')
    if (!host || OWN_HOSTS.test(host)) return null
    return cleanLabel(host)
  } catch {
    return null
  }
}

/**
 * Where a page load came from: { source, campaign, tagged }.
 * - ref, else utm_source, from the address (tagged: true: a landing);
 * - else the referring site's host name (news.ycombinator.com, slatebox.com);
 * - else a shared slate or presentation opened straight from a link ('shared-link');
 * - else 'direct'.
 * A tag that does not clean is 'other', and still a landing.
 * "Made with Slatebox · Make your own" (made-with.mjs: ref=made-with&from=<surface>): with no utm_campaign, the surface
 * it was pressed on is the campaign (share, embed, present, follow, library, course, certificate, room), so the funnel
 * says which shared surface brings people; an unknown surface is none.
 * Start your own slate on the viewer card (viewer-copy.mjs: ref=viewer-copy&from=<surface>) the same: share, public, embed.
 * And a shared slate's own ways in (joiner-keep.mjs: ref=shared-join&from=<from>): edit, live (the joiner card), header (Try free).
 * With ?probe=1 the result also says probe: true (our own probe and test traffic).
 */
export function sourceFromLocation({ search = '', path = '/', referrer = '' } = {}) {
  let params
  try {
    params = new URLSearchParams(search)
  } catch {
    params = new URLSearchParams()
  }
  const raw = params.get('ref') ?? params.get('utm_source')
  const campaign = cleanLabel(params.get('utm_campaign') ?? '') || (raw === MADE_WITH_REF ? madeWithSurface(params.get('from')) : raw === VIEWER_COPY_REF ? viewerSurface(params.get('from')) : raw === JOINER_REF ? joinerFrom(params.get('from')) : null) || null
  const probe = params.get(PROBE_PARAM) === '1' ? { probe: true } : {}
  if (raw !== null && raw.trim()) return { source: cleanLabel(raw) || OTHER, campaign, tagged: true, ...probe }
  const host = referrerHost(referrer)
  if (host) return { source: host, campaign, tagged: false, ...probe }
  if (/^\/(?:canvas|present)\/[^/]+/.test(path || '')) return { source: SHARED_LINK, campaign, tagged: false, ...probe }
  return { source: DIRECT, campaign, tagged: false, ...probe }
}

// ---- first-touch details (growth/signup-attribution-1217) ----
// A sign-up on 2026-12-17 came with nothing to say where it came from. The browser now keeps, on its first visit only,
// a few more facts beside the source label, and the account keeps them in users.firstTouch: { source, campaign, day,
// at, path, refHost, ref, utm, device, srsltid }. Each is cleaned here, on both sides:
// - path: the landing page's path, never its query or hash; a segment that looks like an id (a slate's share id, a
//   token) is ':id', so no private slate is named. At most 4 segments.
// - refHost: the referring site's host name only (referrerHost), never the full address.
// - ref and utm: only the allow-listed keys (ref, utm_source, utm_medium, utm_campaign, utm_term, utm_content), each a
//   clean label; any other query key is dropped.
// - srsltid: true when the landing carried Google's srsltid (a Google search or Shopping click). Its value, a click
//   id, is never kept.
// - device: 'phone', 'tablet' or 'desktop', from the user agent and the screen.
export const UTM_KEYS = Object.freeze(['source', 'medium', 'campaign', 'term', 'content'])
export const DEVICES = Object.freeze(['phone', 'tablet', 'desktop'])
const PATH_SEGMENT = /^[a-z][a-z0-9-]{0,39}$/
// a segment with a digit or a capital in it, or a long one, is taken for an id (share ids, Meteor ids, tokens)
const ID_LIKE = (segment) => /[\dA-Z]/.test(segment) || segment.length > 24
// the pages whose next segment is always a slate, a person or a token, whatever it looks like
const ID_AFTER = new Set(['canvas', 'present', 'embed', 's', 'invite', 'join', 'room', 'rooms', 'verify-email', 'reset-password', 'enroll-account', 'u', 'profile'])

/** The landing path as kept: '/', or up to 4 lower-case word segments, ids as ':id'. Null when it cannot be read. */
export function landingPath(path) {
  if (typeof path !== 'string' || !path.startsWith('/')) return null
  const bare = path.split(/[?#]/)[0]
  const segments = bare.split('/').filter(Boolean).slice(0, 4)
  if (!segments.length) return '/'
  const kept = segments.map((raw, index) => {
    if (index > 0 && ID_AFTER.has(String(segments[index - 1]).toLowerCase())) return ':id'
    let segment
    try {
      segment = decodeURIComponent(raw)
    } catch {
      return ':id'
    }
    if (ID_LIKE(segment)) return ':id'
    const lower = segment.toLowerCase()
    return PATH_SEGMENT.test(lower) ? lower : ':id'
  })
  return `/${kept.join('/')}`
}

/** 'phone', 'tablet' or 'desktop' for a browser, from its user agent, touch points and screen. */
export function deviceClass(nav = globalThis.navigator, screen = globalThis.screen) {
  try {
    const agent = String(nav?.userAgent || '')
    if (/ipad|tablet|kindle|silk|playbook/i.test(agent)) return 'tablet'
    // an iPad that asks for the desktop site says Macintosh, with touch
    if (/macintosh/i.test(agent) && Number(nav?.maxTouchPoints) > 1) return 'tablet'
    if (/iphone|ipod|mobi|windows phone/i.test(agent)) return 'phone'
    if (/android/i.test(agent)) return 'tablet'
    const side = Math.min(Number(screen?.width) || Infinity, Number(screen?.height) || Infinity)
    if (side < 600) return 'phone'
    return 'desktop'
  } catch {
    return 'desktop'
  }
}

/**
 * The first-touch details of a page load (see above): { path, refHost, ref, utm, device, srsltid? }, each only when it
 * has a value (utm only with at least one key). Never a full address, a query or anything typed.
 */
export function touchFromLocation({ search = '', path = '/', referrer = '' } = {}, nav = globalThis.navigator, screen = globalThis.screen) {
  let params
  try {
    params = new URLSearchParams(search)
  } catch {
    params = new URLSearchParams()
  }
  const utm = {}
  for (const key of UTM_KEYS) {
    const value = cleanLabel(params.get(`utm_${key}`) ?? '')
    if (value) utm[key] = value
  }
  const touch = {}
  const where = landingPath(path)
  if (where) touch.path = where
  const host = referrerHost(referrer)
  if (host) touch.refHost = host
  const ref = cleanLabel(params.get('ref') ?? '')
  if (ref) touch.ref = ref
  if (Object.keys(utm).length) touch.utm = utm
  if (params.has('srsltid')) touch.srsltid = true
  touch.device = deviceClass(nav, screen)
  return touch
}

/**
 * A first touch's details as kept (from a browser's report or its local entry): only the known keys, each cleaned
 * again, at a time in ms when given. Null when nothing is left.
 */
export function cleanTouch(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null
  const touch = {}
  const at = Number(value.at)
  if (Number.isFinite(at) && at > 0) touch.at = Math.floor(at)
  if (typeof value.path === 'string') {
    const where = landingPath(value.path)
    if (where && where === value.path) touch.path = where
  }
  const refHost = cleanLabel(value.refHost ?? '')
  if (refHost && !OWN_HOSTS.test(refHost)) touch.refHost = refHost
  const ref = cleanLabel(value.ref ?? '')
  if (ref) touch.ref = ref
  if (value.utm && typeof value.utm === 'object' && !Array.isArray(value.utm)) {
    const utm = {}
    for (const key of UTM_KEYS) {
      const label = cleanLabel(value.utm[key] ?? '')
      if (label) utm[key] = label
    }
    if (Object.keys(utm).length) touch.utm = utm
  }
  if (value.srsltid === true) touch.srsltid = true
  if (DEVICES.includes(value.device)) touch.device = value.device
  return Object.keys(touch).length ? touch : null
}

/**
 * The first thing an account made (users.firstMade { kind, template?, at }), from the slate as the save core stores it
 * and the writer's name (slate-save-core source). Never its name, notes or any content.
 * - kind: the writer for a slate a person made by hand ('create': 'board' when it holds a board, else 'blank'), else
 *   the writer itself as a label: 'copy', 'library', 'first-run', 'start-tile', 'for-you', 'import'...; with no writer
 *   known (a catch-up read of the slate), what the slate itself says (first-run, library, copy, board, blank).
 * - template: the ready-made thing it started from, when there is one: the first-run board's key, the library item's
 *   id, or the board's kind.
 */
export function firstMadeOf(row, source = null) {
  if (!row || typeof row !== 'object') return null
  const options = row.options && typeof row.options === 'object' ? row.options : {}
  const board = Boolean(row.creative && typeof row.creative === 'object')
  let derived = board ? 'board' : 'blank'
  if (row.libraryOrigin || row.library) derived = 'library'
  if (options.firstRun) derived = 'first-run'
  const writer = cleanLabel(source ?? '')
  // a slate made by hand says what it holds; any other writer is the kind
  const kind = writer && writer !== 'create' ? writer : derived
  const template = cleanLabel(options.firstRun?.key ?? '') || cleanLabel(row.libraryOrigin?.itemId ?? '') || cleanLabel(row.creative?.model?.kind ?? '') || null
  return { kind, ...(template && { template }) }
}

/**
 * Whether this browser is one of our own probes: the load has ?probe=1, the browser remembered it from an earlier
 * load (readRemembered p: 1), or its user agent carries PROBE_UA_MARK.
 */
export function probeBrowser({ location = {}, remembered = null, nav = globalThis.navigator } = {}) {
  if (remembered?.p === 1) return true
  if (sourceFromLocation(location || {}).probe === true) return true
  try {
    return probeUserAgent(nav?.userAgent)
  } catch {
    return false
  }
}

/**
 * Whether the beacon stays silent for an automated browser: navigator.webdriver (test suites, crawlers that say so),
 * unless it is one of our own probes. A probe drives an automated browser too (Playwright, agent-browser) and is
 * still recorded, marked probe: true and never in the counts; silencing it left the server with no people row for
 * the probe's account, so its slates, sign-ups and course starts were never recorded either.
 */
export function uncountedBrowser({ nav = globalThis.navigator, location = {}, remembered = null } = {}) {
  return automatedBrowser(nav) && !probeBrowser({ location, remembered, nav })
}

/** The day (UTC, YYYY-MM-DD) of a time in ms. */
export const dayOf = (at) => new Date(at).toISOString().slice(0, 10)

/** The Monday (UTC) of the week a day is in, as YYYY-MM-DD. */
export function weekOf(day) {
  const at = Date.parse(`${day}T00:00:00Z`)
  if (!Number.isFinite(at)) return null
  const weekday = (new Date(at).getUTCDay() + 6) % 7
  return dayOf(at - weekday * 86_400_000)
}

/**
 * What this browser remembers (GROWTH_STORAGE_KEY), or null: { s: source, c: campaign|null, d: day },
 * p: 1 when this browser is one of our own probes, and t: the first visit's details (cleanTouch) when it kept them.
 */
export function readRemembered(storage = globalThis.localStorage) {
  try {
    const value = JSON.parse(storage?.getItem(GROWTH_STORAGE_KEY) ?? 'null')
    if (!value || typeof value !== 'object') return null
    const s = cleanLabel(value.s)
    const d = typeof value.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.d) ? value.d : null
    if (!s || !d) return null
    const t = cleanTouch(value.t)
    return { s, c: cleanLabel(value.c ?? '') || null, d, ...(value.p === 1 && { p: 1 }), ...(t && { t }) }
  } catch {
    return null
  }
}

export function remember(value, storage = globalThis.localStorage) {
  try {
    storage?.setItem(GROWTH_STORAGE_KEY, JSON.stringify(value))
  } catch {
    /* no storage here: this visit still counts, a later one may count as new */
  }
}

export function forgetRemembered(storage = globalThis.localStorage) {
  try {
    storage?.removeItem(GROWTH_STORAGE_KEY)
  } catch {
    /* nothing kept */
  }
}

/**
 * What the browser sends for this page load, and what it keeps.
 * → { send: { source, campaign, first, tagged, tagSource, tagCampaign }, keep }
 * keep.t: the first visit's details (touchFromLocation, with at), which every report carries as touch (visitInput).
 * first: no earlier entry (the browser's first visit). The first source is kept for good: a later
 * tagged link counts as a landing under its own tag, never moves the account's source.
 * A probe (?probe=1 on this or any earlier load) is remembered, and every report says probe: true.
 */
export function planVisit({ location, remembered, now = Date.now(), nav = globalThis.navigator, screen = globalThis.screen }) {
  const here = sourceFromLocation(location)
  const first = !remembered
  // the first visit's details (touchFromLocation) are kept with it; a browser that remembered a visit from before
  // they were kept has none, and none is made up for it later
  let keep = remembered || { s: here.source, c: here.campaign, d: dayOf(now), t: cleanTouch({ ...touchFromLocation(location, nav, screen), at: now }) }
  if (here.probe && keep.p !== 1) keep = { ...keep, p: 1 }
  return {
    send: {
      source: keep.s,
      campaign: keep.c,
      first,
      tagged: here.tagged,
      tagSource: here.tagged ? here.source : null,
      tagCampaign: here.tagged ? here.campaign : null,
      ...(keep.p === 1 && { probe: true }),
    },
    keep,
  }
}

/** The first report of a page load for a visit (planVisit): the landing, the first visit and its details. */
export const firstVisit = (plan) => ({ ...plan.send, since: plan.keep.d, ...(plan.keep.t && { touch: plan.keep.t }) })

/**
 * A report after the load's first (who is here now): the kept source, campaign and day, the probe mark, and the first
 * visit's details (touch) so an account made later in this browser (a guest, Continue with Google) keeps them too.
 */
export function laterVisitInput(keep, extra = {}) {
  return { source: keep.s, campaign: keep.c, first: false, tagged: false, since: keep.d, ...(keep.p === 1 && { probe: true }), ...(keep.t && { touch: keep.t }), ...extra }
}

/** A later step as a share of an earlier one (whole percent), or null when the earlier is 0. */
export function rate(later, earlier) {
  if (!earlier) return null
  return Math.round((100 * later) / earlier)
}

/**
 * The funnel rows the Growth page shows for one set of counts: each step with its count and its
 * share of the step before it that has any (landing is skipped as a base: untagged visits never
 * landed). steps: { step: n }.
 */
export function funnelRows(steps) {
  const counts = steps && typeof steps === 'object' ? steps : {}
  let base = null
  return STEPS.map((step) => {
    const n = Number(counts[step]) || 0
    const row = { step, label: STEP_LABELS[step], n, rate: step === 'landing' || step === 'visit' ? null : rate(n, base) }
    if (step !== 'landing') base = n
    return row
  })
}
