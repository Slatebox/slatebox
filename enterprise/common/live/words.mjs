// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Live's words, in one place: the browser and the server say the same thing. US spelling,
// "agent" (never "AI") where it names us. Two variants: Slatebox Cloud's names its paid plans (Pro
// and Business) where a free account meets the feature; a self-hosted install's never mentions a plan,
// a price or a payment, only what its administrator sets. Pure.

const COMMON = Object.freeze({
  feature: 'Listening to calls',
  listen: 'Listen to a call',
  listenHint: 'The Slatebox agent builds this slate from a call as people talk: a mind map, decisions, actions and open questions, as notes anyone can edit.',
  pickSource: 'Pick the call\'s browser tab with "Share tab audio" turned on, or use your microphone.',
  tellTheRoom: 'Tell the room',
  tellTheRoomHint: 'Everyone in the call must know the agent is listening. Tell the room copies a short notice to paste in the call\'s chat. Start stays off until you do.',
  start: 'Start listening',
  listening: 'Listening',
  paused: 'Paused',
  pause: 'Pause',
  resume: 'Resume',
  stop: 'Stop',
  undoLast: 'Undo last',
  undoAll: 'Undo everything from this call',
  steerPlaceholder: 'Tell the agent, for example "make the venue a pro/con"',
  agentName: 'Slatebox agent',
  agentsPaused: 'Agents are paused on this slate. The agent keeps listening and offers to catch up when they resume.',
  catchUp: 'Catch up',
  ended: 'The agent stopped listening. The slate is the record: share it or make a copy.',
  optOutWords: 'Slatebox opt out',
  stopWords: 'Slatebox stop',
  optedOut: 'The agent no longer hears this person.',
  privacy: 'Audio is never stored. The agent never quotes anyone, never guesses at feelings and never learns voices. Slatebox never uses a call to train models.',
  zoomImport: 'Turn a past Zoom meeting into a slate',
  needsAccount: 'Sign up or sign in to let the agent listen to calls.',
  // a student account (Slatebox Classes): never offered, so this is said only to an agent or a script that asks
  student: 'Slatebox Live is off for student accounts.',
  needsConfirmedEmail: 'Confirm your email address to let the agent listen to calls.',
  noEdit: 'You need to be able to edit this slate to let the agent build it from a call.',
  mustTell: 'Tell the room first: everyone in the call must know the agent is listening.',
  teamOff: 'Your team turned off letting the agent listen to calls. A team admin can turn it on in Team settings.',
  notStarter: 'Your team lets only some people start the agent listening to a call. Ask a team admin.',
  blockedDomain: 'Your team does not allow the agent on this call. A team admin chose to keep it out of calls with some organizations.',
  providerBlocked: 'Your team does not allow the speech-to-text service this server uses for calls. Ask a team admin.',
  personOff: 'You turned off letting the agent listen in your calls. Turn it back on in your profile to start it.',
})

const firstWord = (name) => (typeof name === 'string' && name.trim() ? name.trim().split(/\s+/)[0].slice(0, 40) : null)

/**
 * The notice Tell the room copies, to paste in the call's chat: who started the agent, the notice
 * page (what is captured, by whom, how long it is kept), the slate, and how to keep out.
 *   starter      the person's name (its first word is used)
 *   noticeLink   the /live/notice page's address; slateLink the slate's (link: the same, older name)
 *   optOutLink   the session's opt-out page, once listening started (Tell the room again shares it)
 */
export function roomNotice({ starter, noticeLink = null, slateLink = null, link = null, optOutLink = null } = {}) {
  const who = firstWord(starter) || 'someone in this call'
  const links = [noticeLink, slateLink || link].filter((x) => typeof x === 'string' && x).join(' ')
  const page = typeof optOutLink === 'string' && optOutLink ? ` or use ${optOutLink}` : ''
  return `Slatebox agent is building a slate from this call, started by ${who}${links ? `: ${links}` : ''}. Say "${COMMON.optOutWords}"${page} to stop it hearing you. It keeps no audio and never quotes anyone.`
}

const CLOUD = Object.freeze({
  ...COMMON,
  zoomWaiting: 'Starting the agent from inside Zoom arrives once Zoom turns it on for the Slatebox app. Until then, use Listen to a call on the slate, which works with Zoom, Meet and Teams.',
  upgrade: 'Listening to calls is part of Slatebox Pro and Business. Upgrade to let the agent build slates from your calls.',
  // a verified teacher or staff member (free Slatebox Pro for education): their own month, never a pay prompt
  educationUsed: 'This month\'s listening minutes are used up. They come back on the 1st. Free for teachers and staff, with no card.',
  educationLapsed: 'Your free access for teachers and staff needs renewing. Renew it in your profile to let the agent listen again.',
  upgradeAction: 'See Pro and Business',
  allowanceLeft: (minutes) => `${minutes} listening ${minutes === 1 ? 'minute' : 'minutes'} left this month.`,
  allowanceUsed: 'This month\'s listening minutes are used up. They come back on the 1st.',
  // a free account's one try (growth tick 31): what it is, what is left of it, and the honest notice once it is used
  tryOffer: (minutes) => `Sign up to try it: your first ${minutes} listening ${minutes === 1 ? 'minute is' : 'minutes are'} free, with no card. After that, listening comes with Slatebox Pro and Business.`,
  // a paid plan whose person has not confirmed the address yet, or is still a guest (listening asks for it whatever they hold)
  paidConfirm: (plan) => `Confirm your email address to start listening. It is ${plan === 'business' ? "part of your team's Slatebox Business" : 'part of your Slatebox Pro'}, so there is nothing more to pay.`,
  paidAccount: 'Slatebox Live is part of your Slatebox Pro. To start listening, open the link we emailed you, or save your work.',
  tryConfirm: (minutes) => `Confirm your email address to try it: your first ${minutes} listening ${minutes === 1 ? 'minute is' : 'minutes are'} free, with no card.`,
  tryLeft: (minutes) => `Free try: ${minutes} listening ${minutes === 1 ? 'minute' : 'minutes'} left.`,
  // the try's last minute (the bar's notice a minute before it ends): never "this month", since a try never comes back
  tryLastMinute: 'This is the last minute of your free try. Everything the agent added stays on the slate.',
  tryUsed: 'Your free listening minutes are used. Listening to calls comes with Slatebox Pro and Business, so the agent can keep building slates from your calls.',
  poolLeft: (minutes) => `${minutes} listening ${minutes === 1 ? 'minute' : 'minutes'} left for your team this month.`,
  poolUsed: 'Your team\'s listening minutes for this month are used up. They come back on the 1st.',
  allowanceOff: 'Listening to calls is not included in your plan right now.',
  lapsed: 'Slatebox Business has ended for this team. Listening to calls comes back with Business, or with Slatebox Pro for yourself.',
  proAction: 'Get Slatebox Pro',
  proContact: 'Talk to us about Slatebox Pro',
  businessAction: 'Get Slatebox Business',
  askAdmin: 'Ask a team admin to get Slatebox Business for the team.',
  dailyPause: 'Listening to calls is paused for today across Slatebox Cloud. It comes back tomorrow.',
  held: 'Listening to calls is paused across Slatebox Cloud for now. Try again later.',
  noProvider: 'Listening to calls is not available right now. Try again later.',
  // Team settings › Listening to calls, on Slatebox Cloud: which plans include it
  teamPlanNote: 'Listening to calls comes with Slatebox Pro, and with Slatebox Business for the whole team (its listening minutes are pooled across seats).',
  // Admin › Listening to calls, on Slatebox Cloud only (a self-hosted server shows no money)
  adminAllowances: 'Listening minutes each month',
  adminPro: 'Slatebox Pro, per person',
  adminBusiness: 'Slatebox Business, per seat (pooled for the team)',
  adminTry: 'Free try, once per account (0 turns it off)',
  adminBudget: 'Daily budget for all listening on Slatebox Cloud (US dollars)',
  adminSpent: (dollars, budget) => `Spent today: $${dollars} of $${budget}.`,
  adminPlanSpend: (dollars) => `Agent spend on the paid plans today: $${dollars}.`,
  adminBudgetBad: 'The daily budget is an amount in US dollars, such as 25.',
})

const SELF_HOST = Object.freeze({
  ...COMMON,
  noProvider: 'Listening to calls needs a speech-to-text provider. A server administrator chooses one in Admin › AI control › Listening to calls.',
  turnedOff: 'Listening to calls is turned off on this server by its administrator.',
  held: 'Listening to calls is paused on this server by its administrator.',
})

// liveMessage's codes: entitlement.mjs ACCESS_CODES, allowance.mjs admitSession, and the status's own
export const MESSAGE_CODES = Object.freeze([
  'needs-account', 'needs-confirmed-email', 'needs-plan', 'student', 'held', 'budget', 'allowance-off', 'allowance-used', 'no-provider', 'no-edit', 'turned-off',
  // the team's, the person's own and the administrator's switches (enterprise/server/live/team-settings.mjs)
  'team-off', 'not-starter', 'blocked-domain', 'provider-blocked', 'person-off',
])

/**
 * The sentence for why listening cannot start, in this edition's words. plan: 'business' says the
 * team's pooled minutes, 'try' a free account's used try; lapsed: the team's Business has ended; tryMinutes (Cloud):
 * the free try that signing up or confirming the address opens. With needs-account or needs-confirmed-email, plan is the
 * paid plan that already has listening, once the address is confirmed. → string | null (an unknown code)
 */
export function liveMessage(code, { cloud = false, plan = null, lapsed = false, educationLapsed = false, tryMinutes = null } = {}) {
  const words = cloud ? CLOUD : SELF_HOST
  // Slatebox Cloud's free try (growth tick 31): what signing up, or confirming the address, opens
  const offer = cloud && Number.isInteger(tryMinutes) && tryMinutes > 0
  switch (code) {
    case 'needs-account': return cloud && plan ? CLOUD.paidAccount : offer ? CLOUD.tryOffer(tryMinutes) : words.needsAccount
    case 'student': return words.student
    case 'needs-confirmed-email': return cloud && plan ? CLOUD.paidConfirm(plan) : offer ? CLOUD.tryConfirm(tryMinutes) : words.needsConfirmedEmail
    case 'no-edit': return words.noEdit
    case 'no-provider': return words.noProvider
    case 'held': return words.held
    case 'turned-off': return cloud ? words.noProvider : words.turnedOff
    case 'team-off': return words.teamOff
    case 'not-starter': return words.notStarter
    case 'blocked-domain': return words.blockedDomain
    case 'provider-blocked': return words.providerBlocked
    case 'person-off': return words.personOff
    // a self-hosted server has no plans, minutes or budget: these never arise there
    case 'needs-plan': return cloud ? (educationLapsed ? CLOUD.educationLapsed : lapsed ? CLOUD.lapsed : CLOUD.upgrade) : SELF_HOST.turnedOff
    case 'budget': return cloud ? CLOUD.dailyPause : SELF_HOST.held
    case 'allowance-off': return cloud ? CLOUD.allowanceOff : SELF_HOST.turnedOff
    case 'allowance-used': return cloud ? (plan === 'business' ? CLOUD.poolUsed : plan === 'education' ? CLOUD.educationUsed : plan === 'try' ? CLOUD.tryUsed : CLOUD.allowanceUsed) : SELF_HOST.held
    default: return null
  }
}

/** The words for this edition: cloud true for Slatebox Cloud, false for a self-hosted install. */
export const liveWords = ({ cloud = false } = {}) => (cloud ? CLOUD : SELF_HOST)
export const LIVE_WORDS = Object.freeze({ cloud: CLOUD, selfHost: SELF_HOST })

// What the person reads when a listening session ends (the listen socket's closing message), the
// same in both editions: a plan, a budget or a switch is said in liveMessage's words (closingMessage).
export const CLOSING_WORDS = Object.freeze({
  ended: COMMON.ended,
  idle: 'The agent stopped listening after a quiet stretch. Start listening again to carry on.',
  limit: 'This call reached the longest the agent listens in one go. Start listening again to carry on.',
  moving: 'Reconnecting the agent…',
  busy: 'This server is listening to as many calls as it can. Try again in a minute.',
  another: 'The agent is already listening for you in another tab or window. Stop it there to listen here.',
  denied: 'This listening session could not be opened. Start listening again.',
  unavailable: 'The agent cannot listen right now. Try again in a minute.',
  error: 'The agent stopped listening because of a problem. Try again.',
  slow: 'The agent stopped listening: the connection is too slow for it.',
  unreadable: 'The agent stopped listening: a message from this page could not be read.',
  flood: 'The agent stopped listening: this page sent more messages than listening needs.',
  signedOut: 'The agent stopped listening because you signed out.',
})

// Notices while listening: a minute before the end, a moment the agent could not hear, and people
// pausing (and resuming) agents on the slate.
export const NOTICE_WORDS = Object.freeze({
  limit: 'The agent stops listening in a minute: this call reached the longest it listens in one go.',
  idle: 'The agent stops listening in a minute unless someone speaks.',
  allowance: 'This is the last listening minute this month.',
  gap: 'The agent missed a few seconds while it reconnected.',
  'agents-paused': COMMON.agentsPaused,
  'catch-up': 'Agents are back on. Catch up adds what the agent heard while they were paused, as one update you can undo.',
  // an opt-out the agent cannot carry out: it never says it stopped hearing someone it cannot tell apart
  'optout-unknown': 'The agent cannot tell speakers apart in this call, so it cannot stop hearing just one person. Pause or Stop to keep someone\'s words out.',
  'optout-unheard': 'The agent has not heard you under your name in this call, so it cannot stop hearing just you. Pick yourself under Speakers once you appear there, or Pause or Stop.',
  renumbered: 'The agent reconnected and its speaker numbers started over. Anyone who opted out should opt out again; until then the agent keeps the old numbers out.',
})

// What the agent says about its own updates to the slate (undo and catch up).
export const UPDATE_WORDS = Object.freeze({
  undone: 'The agent took back its last update.',
  nothingToUndo: 'There is nothing from this call left to undo.',
  undoPaused: 'Agents are paused on this slate, so the agent cannot take back its update now. Resume agents, then undo.',
  catchUpPaused: 'Agents are still paused on this slate. Resume agents, then catch up.',
  caughtUp: 'The agent caught up with the call.',
  nothingToCatchUp: 'The slate already has everything the agent heard.',
  notYours: 'Only the person who started the agent can change its updates.',
  slateChanged: 'The slate kept changing while the agent saved. It tries again with the next update.',
  undoneAll: (n) => (n ? `The agent took back ${n === 1 ? 'its update' : `all ${n} of its updates`} from this call.` : 'There is nothing from this call left to undo.'),
  undoneSome: (n) => `The agent took back ${n} ${n === 1 ? 'update' : 'updates'}, newest first, and stopped at one someone changed since: it stays as they left it.`,
  boardsStay: 'Boards the agent added stay on the slate, emptied of its cards.',
  recapSaved: 'The agent added the recap: a summary and a Recap board.',
  busy: 'The agent is saving another update from this call. Try again in a moment.',
  undoTooLarge: 'The agent\'s last update is too large to take back, so its notes stay on the slate.',
  undoTooLargeAfter: (n) => `The agent took back ${n} ${n === 1 ? 'update' : 'updates'}, newest first, and stopped at one that is too large to take back: its notes stay on the slate.`,
  undoMismatch: 'The slate changed while the agent took back its update, so it stopped there. Look at the slate, then try again.',
})

// What the agent says back to a typed instruction (steering.mjs).
export const STEER_WORDS = Object.freeze({
  none: 'The agent could not turn that into a change to the slate. Try, for example, "make pricing a pro/con" or "group the venue notes".',
  empty: 'Type what the agent should change.',
  unavailable: 'The agent could not read that instruction right now. Try again in a moment.',
  whichTopic: 'The agent could not tell which topic you mean. Name it as it is on the slate.',
  whichNotes: 'Name at least two notes to group.',
  whichNote: 'The agent could not tell which note you mean. Name it as it is on the slate.',
  procon: (topic) => `Weighing ${topic} as pros and cons.`,
  grouped: (n, name) => `Put ${n} notes under ${name}.`,
  renamed: (name) => `Renamed it ${name}. The agent keeps that name.`,
  dropped: (n) => `Took away ${n === 1 ? 'that note' : `${n} notes`}. The agent will not bring ${n === 1 ? 'it' : 'them'} back.`,
  focused: (topic) => `Put ${topic} at the center of the map.`,
  stopped: (topic) => `No more notes about ${topic}. Its open questions are parked.`,
  notListening: 'The agent is not listening on this slate right now.',
})

// The no-account opt-out page (/live/optout/<id>, optout.mjs). It never shows the slate or anything said.
export const OPTOUT_WORDS = Object.freeze({
  title: 'Keep your words out of the Slatebox agent',
  intro: 'Someone in your call let the Slatebox agent listen to build a slate. Pick your name or label, and the agent stops hearing you from now on. What you said before stays as it was.',
  done: (label) => `Done. The agent no longer hears ${label}.`,
  gone: 'This listening session has ended, so the agent is not hearing anyone. There is nothing to do.',
  limited: 'Too many requests from here. Wait a minute and try again.',
  allOut: 'The agent no longer hears anyone in this call.',
  nobody: 'The agent has not heard anyone speak yet. Open this page again once you have spoken, or say "Slatebox opt out" in the call.',
  alreadyOut: 'Not heard any more:',
  privacy: COMMON.privacy,
})

/**
 * The closing message for a reason. code: why a plan, budget or switch stopped it (liveMessage's
 * codes), said in this edition's words; without one, the reason's own words.
 */
export function closingMessage(reason, { cloud = false, code = null, plan = null, lapsed = false } = {}) {
  if (code) {
    const said = liveMessage(code, { cloud, plan, lapsed })
    if (said) return said
  }
  if (reason === 'budget') return liveMessage('budget', { cloud })
  if (reason === 'plan') return liveMessage(cloud ? 'needs-plan' : 'turned-off', { cloud })
  if (reason === 'blocked') return liveMessage('turned-off', { cloud })
  return CLOSING_WORDS[reason] || CLOSING_WORDS.error
}

// Listen to a call, Tell the room and the Listening bar, as the browser says them (both editions:
// nothing here names a plan or a price; minutes left are gate-model.mjs minutesLine, Cloud only).
// The start page's tile (growth tick 37): a new slate for a call coming up, with Listen to a call opened on it. No price
// and no claim about starting from inside Zoom: the free try's own sentence, or the minutes left, follows the line.
export const START_TILE_WORDS = Object.freeze({
  title: 'Turn a call into a slate',
  line: 'Have a call coming up? Open a slate, and the Slatebox agent listens and builds it as people talk.',
  // a visitor with no account yet (Slatebox Cloud): what signing up opens, without a number the page cannot read yet
  signUpLine: 'Sign up to try it free, with no card.',
  opening: 'Opening a slate for your call…',
})

export const UI_WORDS = Object.freeze({
  dialogTitle: 'Listen to a call',
  sourceLabel: 'Where is the call?',
  sourceTab: 'A call in another tab',
  sourceTabHint: 'Pick the call\'s tab and turn on "Share tab audio". Works with Google Meet, Microsoft Teams and Zoom in the browser.',
  sourceMic: 'My microphone',
  sourceMicHint: 'The agent hears the room through your microphone. Use it for a call on another device or in a desktop app.',
  sourceZoom: 'Zoom',
  zoomPanel: 'Open Slatebox in Zoom\'s Apps panel',
  zoomPanelHint: 'In the Zoom meeting, open Apps, find Slatebox and choose this slate.',
  zoomWaiting: 'Listening inside Zoom is waiting on Zoom\'s review. Use a call tab or your microphone for now.',
  zoomOffHere: 'Listening inside Zoom is turned off on this server. Use a call tab or your microphone.',
  withMic: 'Also hear my microphone',
  withMicHint: 'A tab\'s sound leaves out your own voice. Keep this on unless you are only listening.',
  macZoom: 'On a Mac, the Zoom desktop app does not share its sound. Join from the browser or use your microphone.',
  meetingLink: 'Meeting link (optional)',
  meetingLinkHint: 'Your team may not allow the agent on some kinds of call. The link lets Slatebox check.',
  meetingLinkBad: 'That is not a meeting link. Paste the call\'s web address, or leave it empty.',
  tellFirst: 'Tell the room before you start.',
  told: 'Notice copied. Paste it in the call\'s chat, then start.',
  copyFailed: 'Slatebox could not copy the notice. Select it below and copy it yourself, then start.',
  noticeLabel: 'The notice for the call\'s chat',
  tellAgain: 'Tell the room again',
  toldAgain: 'Notice copied, with the opt-out link. Paste it in the call\'s chat.',
  close: 'Close',
  optOutReady: 'The opt-out page is ready. Tell the room again to share its link in the call\'s chat.',
  cancel: 'Cancel',
  starting: 'Starting…',
  reconnecting: 'Reconnecting…',
  noTabAudio: 'That share has no sound. Start again, pick the call\'s tab and turn on "Share tab audio".',
  shareCanceled: 'Nothing was shared. Start again and pick the call\'s tab.',
  shareBlocked: 'Slatebox cannot capture that tab: sharing is blocked. Allow screen sharing for this site in your browser, then try again.',
  tabUnsupported: 'This browser cannot share a tab\'s sound. Use a current Chrome or Edge, or choose My microphone.',
  insecure: 'Listening needs a secure address: open Slatebox over https.',
  unsupported: 'This browser cannot listen to calls. Try a current Chrome, Edge, Firefox or Safari.',
  micBlocked: 'Slatebox cannot hear your microphone: it is blocked. Allow it for this site in your browser, then try again.',
  micMissing: 'No microphone was found. Connect one, or choose A call in another tab.',
  micBusy: 'The microphone is in use by another app. Close it and try again.',
  micSkipped: 'Your microphone is off, so the agent hears only the tab.',
  tabEnded: 'Tab sharing stopped, so the agent stopped listening.',
  failed: 'Listening could not start. Try again.',
  connect: 'Listening could not connect. Check your connection and try again.',
  brokeListening: 'Listening stopped, because something in Slatebox broke. Nothing more from the call reaches this slate.',
  brokeZoom: 'The bar for this Zoom call stopped working. The agent may still be listening to the call.',
  broke: 'Listen to a call stopped working.',
  listenAgain: 'Listen again',
  tryAgain: 'Try again',
  barLabel: 'Slatebox agent listening',
  elapsed: (time) => `for ${time}`,
  undoAllTitle: 'Undo everything from this call?',
  undoAllBody: 'The agent takes back each of its updates from this call, newest first. It stops at a note someone changed since, which stays as they left it.',
  undoAllConfirm: 'Undo everything',
  undoAllKeep: 'Keep them',
  speakers: 'Speakers',
  noSpeakers: 'No one heard yet.',
  optOut: 'Opt out',
  optOutOf: (label) => `Stop the agent hearing ${label}`,
  optedOut: 'opted out',
  instructLabel: 'Tell the agent',
  send: 'Send',
  saved: (summary) => `Saved: ${summary}`,
  catchUpPrompt: 'Save what was said while paused',
  catchUpHint: 'Agents are back on. The agent adds what it heard while they were paused, as one update you can undo.',
  viewer: (name) => `Listening: the Slatebox agent is building this slate from a call${name ? ` started by ${name}` : ''}.`,
  viewerPaused: (name) => `Paused: the Slatebox agent stopped listening to the call${name ? ` ${name} started` : ''} for now.`,
  huddleListen: 'Listen to this huddle',
  huddleHint: 'The Slatebox agent builds this slate from the huddle as people talk.',
  carryOn: 'Carry on listening',
  carryOnHint: 'The page reloaded while the agent was listening. Carry on within a minute to keep the same session.',
  stopped: 'The agent stopped listening.',
})

// The notice page (/live/notice): what Tell the room links to. Both editions; no prices.
export const NOTICE_PAGE_WORDS = Object.freeze({
  title: 'The Slatebox agent in your call',
  intro: 'Someone in your call asked the Slatebox agent to listen and build a shared slate from it: a mind map, decisions, actions and open questions, as notes people can edit.',
  capturedTitle: 'What it captures',
  captured: 'The call\'s sound goes to a speech-to-text service while the agent listens. The agent writes short paraphrases on the slate. It never quotes anyone, never guesses at feelings and never learns voices.',
  providersTitle: 'Who processes it',
  providers: (listen, build) => `Speech to text: ${listen || 'the service this server\'s administrator chose'}. Building the slate: ${build || 'the model this server\'s administrator chose'}.`,
  keptTitle: 'What is kept',
  kept: (days) => (days > 0
    ? `Audio is never stored. The agent's working notes from the call are kept ${days} ${days === 1 ? 'day' : 'days'}, then deleted. The slate stays until its owners delete it.`
    : 'Audio is never stored, and neither are the agent\'s working notes from the call. The slate stays until its owners delete it.'),
  trainingTitle: 'Training',
  training: 'Slatebox never uses a call to train models.',
  optOutTitle: 'Keep your words out',
  optOut: `Say "${COMMON.optOutWords}" in the call, or use the opt-out link in the call's chat, and the agent stops hearing you from then on. "${COMMON.stopWords}" stops it for everyone.`,
})

// Team settings › Listening to calls, the profile's own switch and Admin › Listening to calls, as
// the browser says them (both editions: nothing here names a plan, a price or money; Cloud's plan
// note and money fields are LIVE_WORDS.cloud's).
export const SETTINGS_WORDS = Object.freeze({
  title: 'Listening to calls',
  teamIntro: 'The Slatebox agent can listen to a call and build a slate from it as people talk. These choices apply to everyone on the team.',
  teamSwitch: 'The agent may listen to calls',
  teamSwitchOff: 'No one on the team can start the agent listening. Slates it already built stay as they are.',
  whoMayStart: 'Who may start it',
  whoEveryone: 'Everyone on the team',
  whoAdmins: 'Team owners and admins',
  whoMembers: 'These people',
  whoMembersHint: 'Pick the people who may start the agent listening. Owners and admins always may.',
  retention: 'Keep transcripts for',
  retentionDays: (days) => (days === 0 ? 'Keep no transcript' : `${days} ${days === 1 ? 'day' : 'days'}`),
  retentionHint: 'Audio is never stored. A transcript lets the person who started the agent check what it heard, and is deleted after this many days. With no transcript, the agent keeps its working notes only until the call ends.',
  providers: 'Speech-to-text services allowed',
  providersHint: 'Leave all of them on to allow whichever service this server uses. Listening cannot start with a service your team turned off.',
  providerNames: Object.freeze({ 'deepgram-listen': 'Deepgram', 'openai-transcription': 'OpenAI transcription', 'whisper-http': 'A Whisper server run by this server\'s administrator' }),
  blockedDomains: 'Calls the agent stays out of',
  blockedDomainsHint: 'One web domain per line, such as client.example. The agent does not listen when the meeting link or a participant\'s email address is on one of them.',
  blockedDomainsBad: (domain) => `${domain} is not a web domain. Use a name like client.example.`,
  save: 'Save',
  saved: 'Saved. The change is in the activity log.',
  onlyAdmins: 'Only the team\'s owner and admins can change these.',
  personSwitch: 'Let the agent listen in my calls',
  personHint: 'Off, no one can start the agent listening as you. In a call someone else starts, say "Slatebox opt out" to keep your words out.',
  zoomPairings: 'Signed in inside Zoom',
  zoomPairingsHint: 'Zoom accounts that sign in to Slatebox as you inside Zoom, without asking. Remove any you do not recognize.',
  zoomPairingLine: (pairedAt, until) => `A Zoom account, paired ${pairedAt || 'earlier'}${until ? `, until ${until}` : ''}`,
  zoomPairingRemove: 'Remove',
  zoomPairingsRemoveAll: 'Remove all',
  sessions: 'Recent calls the agent listened to',
  noSessions: 'The agent has not listened to a call yet.',
  sessionLine: (who, minutes, source) => `${who}, ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} (${source})`,
  sources: Object.freeze({ device: 'browser', huddle: 'Slatebox huddle', 'zoom.rtms': 'Zoom', 'zoom.after': 'a past Zoom meeting' }),
  transcript: 'Transcript',
  showTranscript: 'Show transcript',
  hideTranscript: 'Hide transcript',
  noTranscript: 'No transcript is kept for this call.',
  deleteTranscript: 'Delete transcript',
  deleteTranscriptTitle: 'Delete this transcript?',
  deleteTranscriptBody: 'The transcript of this call is deleted now. The slate stays as it is.',
  transcriptDeleted: 'The transcript is deleted.',
  adminIntro: 'The Slatebox agent listens to calls and builds slates from them. These switches apply to the whole server.',
  adminSwitch: 'Listening to calls is on',
  adminSwitchOff: 'Listening to calls is off',
  adminOffConfirmTitle: 'Turn listening to calls off?',
  adminOffConfirmBody: 'No new call can start, and every call the agent listens to now stops within a minute. Slates stay as they are.',
  hold: 'Hold',
  holdNone: 'No hold',
  holdNew: 'No new calls (running calls carry on)',
  holdAll: 'Stop every call at the end of its current minute',
  sessionMinutes: 'Longest call in one go (minutes)',
  perPod: 'Calls at once on each server',
  serverRetention: 'Keep transcripts (days)',
  serverRetentionHint: 'At most, for every team.',
  provider: 'The speech-to-text service is chosen in Admin › AI control › Listening to calls.',
  providerLink: 'Open AI control',
  today: (minutes, sessions) => `Today: ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} of listening in ${sessions} ${sessions === 1 ? 'call' : 'calls'}.`,
  zoom: 'Zoom',
  zoomRtms: 'Listening inside a Zoom meeting',
  zoomPanel: 'The side panel inside Zoom',
  zoomImport: 'Turning a past Zoom meeting into a slate',
  zoomOn: 'On',
  zoomOffHere: 'Turned off here',
  zoomWaiting: 'Waiting on Zoom: it is turned on in the server\'s settings file once Zoom turns it on for the Slatebox app.',
  // a self-hosted server registers its own Zoom app, and the import needs no Zoom review at all
  zoomFileOff: 'Turned off in this server\'s settings file.',
  zoomFileOffSetup: 'Turned off in this server\'s settings file. Set up Zoom below, then turn it on there.',
  zoomPilot: 'Early access in Zoom',
  zoomPilotHint: 'Who can use Slatebox inside Zoom before everyone: email addresses or account ids, one a line. They can invite Slatebox into their Zoom meetings while the switches above are off for everyone, for example to try it while Zoom reviews the app.',
  zoomInstallUrl: 'Add to Zoom address',
  zoomInstallUrlHint: 'The Slatebox app\'s page in the Zoom App Marketplace (an https address on zoom.us). Leave it empty to use this server\'s own Add to Zoom address, once Zoom is set up in Integration apps.',
  zoomSave: 'Save Zoom settings',
  failed: 'That could not be saved. Try again.',
  numbersBad: 'Use whole numbers.',
})

/**
 * A dropped stream's note on the slate: "Gap in listening at 2:41 PM", in the call's time zone where
 * the panel said it (an IANA name), else UTC (said so).
 */
export function gapLine({ at = Date.now(), timeZone = null } = {}) {
  const when = new Date(Number(at) || Date.now())
  let zone = typeof timeZone === 'string' && /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+){0,2}$/.test(timeZone) ? timeZone : null
  let time
  try {
    time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: zone || 'UTC' }).format(when)
  } catch {
    zone = null
    time = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' }).format(when)
  }
  return `Gap in listening at ${time}${zone ? '' : ' UTC'}`
}

// The Zoom pieces: the side panel inside a meeting (/zoom/panel), its chat notice, the after-call
// import, and a self-hosted server's guided Zoom setup. Nothing here names a plan or a price: the
// panel's plan refusals are liveMessage's.
export const ZOOM_WORDS = Object.freeze({
  panelTitle: 'Slatebox',
  panelOff: 'Starting the agent from inside Zoom is not turned on yet. Until it is, open the slate in your browser and use Listen to a call, which works with Zoom too.',
  openSlatebox: 'Open Slatebox',
  oldClient: 'Listening from inside Zoom needs Zoom 6.5.5 or later. Update Zoom (your picture › Check for updates), then open Slatebox again.',
  notInZoom: 'This page runs inside Zoom: open it from the Apps panel in a Zoom meeting.',
  notInMeeting: 'Open Slatebox from the Apps panel in a Zoom meeting to let the agent listen.',
  signIn: 'Sign in to Slatebox to let the agent build a slate from this meeting.',
  signInAction: 'Sign in',
  pickSlate: 'Which slate should the agent build?',
  newSlate: 'A new slate for this meeting',
  recent: 'Or one of your recent slates',
  noRecent: 'You have no slates you can edit yet.',
  start: 'Start listening',
  starting: 'Starting…',
  waiting: 'Waiting for Zoom to share the meeting audio. If the host has to approve apps, Zoom asks them now.',
  listening: 'The agent is listening and building the slate.',
  paused: 'Paused. The agent hears nothing until you resume.',
  stopped: 'The agent stopped listening and added its recap. The slate is the record.',
  dropped: 'The stream from Zoom dropped, so the agent stopped hearing the meeting. Start listening again to carry on: the slate goes on where it left off.',
  chatFailed: 'Zoom did not post the notice in the meeting chat, so the agent did not start. Copy the notice below into the chat yourself, then start.',
  chatToldAction: 'I posted it: start listening',
  chatNotice: ({ starter, noticeLink = null, slateLink = null } = {}) => {
    const who = typeof starter === 'string' && starter.trim() ? starter.trim().split(/\s+/)[0].slice(0, 40) : 'someone in this call'
    const links = [noticeLink, slateLink].filter((x) => typeof x === 'string' && x).join(' ')
    return `Slatebox agent is building a slate from this call, started by ${who}${links ? `: ${links}` : ''}. Say "Slatebox stop" or "Slatebox opt out".`
  },
  // refusals of live.zoom.prepare beyond liveMessage's
  zoomOff: 'Listening from inside Zoom is not turned on on this server.',
  notSetUp: 'This server\'s Zoom app is not set up yet. A server administrator enters it in Admin › AI control › Integration apps › Zoom.',
  notThisMeeting: 'Zoom did not confirm this meeting. Close Slatebox and open it again from the Apps panel.',
  busy: 'Someone else already has the agent listening to this meeting.',
  notYours: 'Only the person who started the agent in this meeting can pause or stop it.',
  // signing in inside Zoom (Google and some single sign-on providers do not work in Zoom's window)
  signInHere: 'Sign in here',
  signInBrowserHint: 'Use Google or single sign-on? Zoom\'s window may not allow it. Get a code from Slatebox in your browser instead.',
  openBrowser: 'Open Slatebox in my browser',
  codeLabel: 'Code from your browser',
  codeAction: 'Sign in with the code',
  codeSigningIn: 'Signing in…',
  signInCodeTitle: 'Sign in inside Zoom',
  signInCodeHint: 'Get a code here and type it into Slatebox in your Zoom meeting. It works once, for 10 minutes.',
  signInCodeAction: 'Get a code for Zoom',
  signInCodeShown: (code) => `Your code: ${code}. Type it into Slatebox inside Zoom within 10 minutes. Never give it to anyone else: it signs in as you.`,
  signInBadCode: 'That code did not work. Get a new one in your browser and try again.',
  signInTooMany: 'Too many codes did not work. Wait 10 minutes, then get a new one.',
  signInNotPaired: 'Sign in to Slatebox to continue.',
  signInNeedsAccount: 'Sign in with a Slatebox account first.',
  signInSsoOnly: 'This server signs in with single sign-on only. Use Sign in here.',
  signInTeamSso: 'Your team signs in with single sign-on. Use Sign in here.',
  signInConfirm: (email) => (email ? `This signs Zoom in as ${email}. Continue?` : 'This signs Zoom in to the account that made the code. Continue?'),
  signInConfirmAction: 'Continue',
  signInConfirmCancel: 'Cancel',
  signedInAs: (email) => (email ? `Signed in as ${email}` : 'Signed in'),
  notYou: 'Not you? Sign out and forget this Zoom',
  pairingGone: 'That Zoom sign-in is already removed.',
  // "Invite Slatebox to a Zoom meeting": the + menu and Listen to a call
  inviteTitle: 'Invite Slatebox to a Zoom meeting',
  inviteReady: 'In your Zoom meeting, open Apps, choose Slatebox and pick a slate. Slatebox posts a notice in the meeting chat, and everyone sees it build the slate.',
  inviteInstall: 'Add Slatebox to Zoom',
  inviteFallback: 'Join the Zoom call in your browser, then listen from this slate',
  inviteFallbackHint: 'Works today with Zoom, Google Meet and Microsoft Teams calls open in a Chrome or Edge tab on a computer.',
  // the after-call import (Listen to a call, and the + menu)
  importTitle: 'Turn a past Zoom meeting into a slate',
  importHint: 'Pick a meeting. The agent reads its transcript, or Zoom\'s summary of it, through your Zoom connection and builds the slate: a mind map, decisions, actions, open questions and a recap.',
  importField: 'Meeting ID, or words from its title',
  importFieldHint: 'Leave it empty for your most recent meeting with a transcript.',
  importFind: 'Find meetings',
  importFinding: 'Looking in Zoom…',
  importListLabel: 'Your recent Zoom meetings',
  importNoneListed: 'Zoom found no meetings for that. Try other words, or type a meeting ID.',
  importTyped: 'The meeting ID or title words above',
  importUse: 'Build it from',
  importUseTranscript: 'The transcript (who said what)',
  importUseSummary: 'Zoom\'s meeting summary',
  importAction: 'Build the slate',
  importing: 'Reading the meeting…',
  importDone: (updates, topic, from = 'transcript') => `Done: ${updates} ${updates === 1 ? 'update' : 'updates'} from ${topic || 'the meeting'}${from === 'summary' ? '\'s summary' : ''}. Undo everything from this call takes them all back.`,
  importNothing: 'The agent read the meeting but found nothing to put on the slate.',
  importNotConnected: 'Connect Zoom on the Integrations page first, then come back.',
  connectAction: 'Open Integrations',
  importNoTranscript: 'Zoom has no transcript or summary for that meeting. Zoom keeps a transcript when the meeting is recorded to the cloud with audio transcripts on, and a summary when meeting summaries are on.',
  importNoMeeting: 'No Zoom meeting with a transcript or summary matched that.',
  importNoTools: 'Your Zoom connection does not offer meeting transcripts or summaries. Connect Zoom again on the Integrations page and allow its meeting and recording tools.',
  importOff: 'Turning a past Zoom meeting into a slate is turned off on this server.',
  importFailed: 'Zoom did not answer. Try again in a moment.',
  // Admin › Listening to calls on a self-hosted server: the Zoom app this server registers itself
  setupTitle: 'Set up Zoom for this server',
  setupIntro: 'Listening inside Zoom and the after-call import use a Zoom app this server registers itself, in the Zoom App Marketplace.',
  setupSteps: ({ origin = '' } = {}) => [
    'In the Zoom App Marketplace, choose Develop › Build App › General App, managed by each user.',
    `OAuth redirect address and its allow list: ${origin}/connectors/oauth/callback`,
    `Home address, and the domain allow list for the side panel: ${origin}/zoom/panel and ${origin.replace(/^https?:\/\//, '') || 'this server\'s domain'}`,
    'Features › Surface: turn on Meetings, and Zoom Apps with these features: startRTMS, stopRTMS, getMeetingContext, getMeetingUUID, getAppContext, sendMessageToChat and openUrl.',
    `Events (the event notification endpoint): ${origin}/integrations/zoom/events, with meeting.rtms_started and meeting.rtms_stopped. Use the same address as the deauthorization notification endpoint.`,
    'Scopes: meeting:read:meeting_audio for listening, and the Zoom card\'s read scopes for the after-call import.',
    'Enter the app\'s client id, client secret and webhook secret token in Admin › AI control › Integration apps › Zoom.',
    'Then turn on live.zoom.rtms and live.zoom.panel in this server\'s settings file and restart it.',
  ],
})

// After the call: the slate's action items, sending them to an issue tracker, and its meeting history
// (enterprise/client/live/ActionItems.jsx, live.actions.* and live.history).
export const TRACKED_UI_WORDS = Object.freeze({
  button: (n) => `Action items (${n})`,
  title: 'Action items from calls',
  tabActions: 'Action items',
  tabHistory: 'Meeting history',
  action: 'Action',
  owner: 'Owner',
  due: 'Due',
  status: 'Status',
  said: 'Said',
  noOwner: 'No owner yet',
  statuses: Object.freeze({ todo: 'To do', doing: 'Doing', done: 'Done' }),
  noCard: 'Not on the board',
  sentTo: (system) => `Sent to ${system}`,
  saidAt: (day, at) => `${day}, ${at} in`,
  sendTo: 'Send to',
  where: 'Where they go (optional)',
  whereHint: 'For example "the web team" or "acme/web".',
  send: (n) => (n ? `Send ${n} as issues` : 'Send the next ones as issues'),
  sending: 'Sending…',
  sendHint: 'Each issue waits on the slate as a card until you approve it. Nothing is made before.',
  pickUpTo: (n) => `Pick up to ${n} at a time.`,
  noTracker: 'Invite Linear, Jira, GitHub or GitLab from + Invite agent to send these as issues.',
  othersTracker: (names) => `Only the person who invited ${names} can send to it. Invite your own from + Invite agent.`,
  askLabel: 'Ask when something came up',
  askPlaceholder: 'For example "when did we decide the venue?"',
  ask: 'Find',
  noMatch: 'Nothing in these calls matches that.',
  decisions: 'Decisions',
  actions: 'Actions',
  questions: 'Open questions',
  startedBy: (name) => `started by ${name || 'someone'}`,
  noHistory: 'No calls on this slate yet.',
  failed: 'That did not work. Try again.',
  close: 'Close',
})
