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
  zoomWaiting: 'Starting the agent from inside Zoom arrives once Zoom turns it on for the Slatebox app. Until then, use Listen to a call on the slate, which works with Zoom, Meet and Teams.',
  zoomImport: 'Turn a past Zoom meeting into a slate',
  needsAccount: 'Sign up or sign in to let the agent listen to calls.',
  needsConfirmedEmail: 'Confirm your email address to let the agent listen to calls.',
  noEdit: 'You need to be able to edit this slate to let the agent build it from a call.',
})

/**
 * The notice Tell the room copies: who started the agent and where the slate is, in plain words.
 * starter: the person's name; link: the slate's address.
 */
export function roomNotice({ starter, link }) {
  const who = typeof starter === 'string' && starter.trim() ? starter.trim().slice(0, 80) : 'someone in this call'
  const where = typeof link === 'string' && link ? ` See the slate: ${link}` : ''
  return `The Slatebox agent is building a slate from this call, started by ${who}. It keeps no audio and never quotes anyone.${where} Type "${COMMON.optOutWords}" in this chat to keep your words out, or "${COMMON.stopWords}" to stop it.`
}

const CLOUD = Object.freeze({
  ...COMMON,
  upgrade: 'Listening to calls is part of Slatebox Pro and Business. Upgrade to let the agent build slates from your calls.',
  upgradeAction: 'See Pro and Business',
  allowanceLeft: (minutes) => `${minutes} listening ${minutes === 1 ? 'minute' : 'minutes'} left this month.`,
  allowanceUsed: 'This month\'s listening minutes are used up. They come back on the 1st.',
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
})

const SELF_HOST = Object.freeze({
  ...COMMON,
  noProvider: 'Listening to calls needs a speech-to-text provider. A server administrator chooses one in Admin › AI control › Listening to calls.',
  turnedOff: 'Listening to calls is turned off on this server by its administrator.',
  held: 'Listening to calls is paused on this server by its administrator.',
})

// liveMessage's codes: entitlement.mjs ACCESS_CODES, allowance.mjs admitSession, and the status's own
export const MESSAGE_CODES = Object.freeze(['needs-account', 'needs-confirmed-email', 'needs-plan', 'held', 'budget', 'allowance-off', 'allowance-used', 'no-provider', 'no-edit', 'turned-off'])

/**
 * The sentence for why listening cannot start, in this edition's words. plan: 'business' says the
 * team's pooled minutes; lapsed: the team's Business has ended. → string | null (an unknown code)
 */
export function liveMessage(code, { cloud = false, plan = null, lapsed = false } = {}) {
  const words = cloud ? CLOUD : SELF_HOST
  switch (code) {
    case 'needs-account': return words.needsAccount
    case 'needs-confirmed-email': return words.needsConfirmedEmail
    case 'no-edit': return words.noEdit
    case 'no-provider': return words.noProvider
    case 'held': return words.held
    case 'turned-off': return cloud ? words.noProvider : words.turnedOff
    // a self-hosted server has no plans, minutes or budget: these never arise there
    case 'needs-plan': return cloud ? (lapsed ? CLOUD.lapsed : CLOUD.upgrade) : SELF_HOST.turnedOff
    case 'budget': return cloud ? CLOUD.dailyPause : SELF_HOST.held
    case 'allowance-off': return cloud ? CLOUD.allowanceOff : SELF_HOST.turnedOff
    case 'allowance-used': return cloud ? (plan === 'business' ? CLOUD.poolUsed : CLOUD.allowanceUsed) : SELF_HOST.held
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
