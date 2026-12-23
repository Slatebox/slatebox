// The worked-together card's words (Team from a shared slate, server/teams/from-slate-core.mjs): one place for the
// canvas card (TogetherCardDock.jsx), Ask Slatebox's card (chat-cards: together-team) and their tests. Plain US English,
// "agent" never "AI", and no pricing or upgrade words. Pure.
/** The card's words (shared by the canvas card, Ask Slatebox's card and their tests). No pricing, no upgrade. */
export const TOGETHER_COPY = Object.freeze({
  title: (count) => `${Math.max(2, count)} people worked on this together.`,
  body: 'Add them to your team and keep it in a project.',
  // Add to my team cannot work here (one team per person on this server, or no permission to invite)
  bodyNoTeam: 'Keep it in a project. To bring them onto your team, invite them from Team settings.',
  addTeam: 'Add to my team',
  project: 'Start a project with this slate',
  dismiss: 'Dismiss',
  guest: 'Guest',
  askSignUp: 'Ask them to sign up',
  invited: 'Invited. They join when they accept.',
  guestInvited: 'Invited. They join when they sign up and accept.',
  alreadyIn: 'Already on your team',
  guestTitle: (owner) => `Join ${owner}'s team to keep working here`,
  guestBodyGuest: 'Sign up, then accept the invitation. You join only when you say so.',
  guestBodyMember: 'Accept the invitation to join. You join only when you say so.',
  signUp: 'Sign up to join',
  join: 'Join the team',
  projectAlone: 'Keep this slate in a project of its own. Add people to your team once someone joins.',
})

/** The people line for one person on the owner's card, before and after Add to my team. */
export function personLine(person) {
  const kind = person?.kind === 'member' ? 'member' : 'guest'
  const name = kind === 'member' ? String(person?.name || '').trim() || 'A member' : TOGETHER_COPY.guest
  if (person?.state === 'invited') return { name, note: kind === 'member' ? TOGETHER_COPY.invited : TOGETHER_COPY.guestInvited }
  if (person?.state === 'member') return { name, note: TOGETHER_COPY.alreadyIn }
  if (person?.state === 'no-account' || kind === 'guest') return { name, note: TOGETHER_COPY.askSignUp }
  return { name, note: '' }
}

/** What the owner's card says after a save (team.fromSlate's answer). */
export function doneWords(result) {
  const parts = []
  const invited = (result?.people || []).filter((p) => p.state === 'invited').length
  const noAccount = (result?.people || []).filter((p) => p.state === 'no-account').length
  if (result?.team) {
    if (invited) parts.push(`Invited ${invited === 1 ? '1 person' : `${invited} people`} to ${result.team.name}. They join when they accept.`)
    else if (!noAccount) parts.push(`Everyone here is already on ${result.team.name}.`)
    if (noAccount) parts.push(`Ask ${noAccount === 1 ? 'the guest' : 'the guests'} here to sign up, then add them.`)
  }
  if (result?.project) parts.push(result.project.made ? `Started the project ${result.project.name}, with this slate in it.` : 'This slate is already in a project.')
  return parts.join(' ')
}

// The canvas asks the server (team.togetherCard) only while someone else is on the slate, at most this often, and stops
// once the card has shown, been dismissed or answered.
export const ASK_EVERY_MS = 60_000
/**
 * Whether the canvas asks now. Never while the card is held (a call, a talk, listening): the server's first answer marks
 * the card shown, and it offers it for only 30 minutes after. afterHold: someone was here during a hold that has just
 * ended, so it asks even when everyone else has left (the server counts people live for 20 minutes after they go).
 */
export function shouldAsk({ signedIn = false, othersHere = 0, done = false, lastAskAt = 0, now = Date.now(), held = false, afterHold = false } = {}) {
  return Boolean(signedIn) && !held && (othersHere > 0 || Boolean(afterHold)) && !done && (!lastAskAt || now - lastAskAt >= ASK_EVERY_MS)
}
/** A guest's Not now on their card: kept per slate on this device. */
export const guestAwayKey = (shareId) => `sb.together.guest.${shareId}`

// Never over a call, a talk or listening (owner 2026-12-23: it opened mid-call above the faces). The page does not ask
// while one of these is on (shouldAsk held); it asks when it ends, and a card it already has waits off screen till then.
/** Whether the card waits now: this person is in a call (huddle on), presenting or watching a talk, or Live is listening. */
export function togetherHeld({ huddle = false, presenting = false, listening = false } = {}) {
  return Boolean(huddle || presenting || listening)
}
// how often the dock looks at Slatebox Live's bar (a part of the page outside the app's atoms) on a slate, signed in
export const LISTEN_LOOK_MS = 1000
