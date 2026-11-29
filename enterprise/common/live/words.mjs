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
  dailyPause: 'Listening to calls is paused for today across Slatebox Cloud. It comes back tomorrow.',
  noProvider: 'Listening to calls is not available right now. Try again later.',
})

const SELF_HOST = Object.freeze({
  ...COMMON,
  noProvider: 'Listening to calls needs a speech-to-text provider. A server administrator chooses one in Admin › AI control › Listening to calls.',
  turnedOff: 'Listening to calls is turned off on this server by its administrator.',
})

/** The words for this edition: cloud true for Slatebox Cloud, false for a self-hosted install. */
export const liveWords = ({ cloud = false } = {}) => (cloud ? CLOUD : SELF_HOST)
export const LIVE_WORDS = Object.freeze({ cloud: CLOUD, selfHost: SELF_HOST })
