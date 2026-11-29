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
