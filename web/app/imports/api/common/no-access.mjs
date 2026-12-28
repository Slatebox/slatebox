// What a person who may not open a slate is told (agent-slates-opened 2026-12-13). An agent's slate is private, and the
// natural move is to paste its /canvas link to a teammate, who was sent away with only "This slate is not accessible."
// It says why and the one way in that exists: an invite link from the person who shared it (Share on the slate, then
// Copy link). The server answers a private slate and a missing one alike (no one learns which slates exist), so the
// words cover both. There is no request-access control (greenfield rules): this names the way that works.
export const NO_ACCESS_TITLE = 'This slate is private'
export const NO_ACCESS_MESSAGE = 'It is shared only with some people, or it no longer exists. If someone sent you this link, ask them for an invite link: they press Share on the slate and copy the link.'

// agent-made-slate-landing (2026-12-16): an agent hands its person the slate's link in Claude or ChatGPT, and the person
// opens it in a browser where they are not signed in to Slatebox (a phone, another browser). They were sent to the sign-in
// page told to ask someone for an invite link (wrong for the owner), and signing in then went home, not to their slate.
// Signed out (or a guest), the words say that signing in opens it if it is theirs or shared with them, and the sign-in page
// comes back to the slate (login-return.mjs ?slate=). Signed in, nothing changes: home, and ask for an invite link.
export const NO_ACCESS_SIGNED_OUT_MESSAGE = 'It is shared only with some people, or it no longer exists. If it is yours or shared with you, sign in to open it. If someone sent you this link, ask them for an invite link: they press Share on the slate and copy the link.'
/**
 * To someone who was in the slate's team and is not any more (teams.formerOf names the team only to them): why it does not
 * open, and that nothing of theirs is gone. Anyone else reads the words above.
 */
export const formerTeamMessage = (teamName) => `You're no longer on the team ${teamName}, so this slate isn't open to you. Your account and your own slates are still here.`

/** To someone it opens for once they confirm their address (projects.waitsFor says so only to them). */
export const confirmToOpen = (address) => ({ title: 'Confirm your address', message: `Confirm ${address} to open this slate. We send you a link: open it in this browser, and you come back here.`, action: 'Send the link' })

/** The message with the comments typed on the slate and not posted: the page that held them is left. */
export const withUnposted = (message, words = []) => (words.length
  ? `${message}\n\n${words.length > 1 ? 'Your comments were not posted. Their words:' : 'Your comment was not posted. Its words:'}\n\n${words.join('\n\n')}` : message)
const SHARE_ID = /^[A-Za-z0-9_-]{1,80}$/

/** Where the page goes and what it says for a slate this person may not open. signedIn: a saved account (not a guest). */
export function noAccessFor({ signedIn = false, shareId = null } = {}) {
  if (signedIn) return { place: '/', title: NO_ACCESS_TITLE, message: NO_ACCESS_MESSAGE, action: 'OK' }
  const place = SHARE_ID.test(String(shareId || '')) ? `/login?slate=${shareId}` : '/login'
  return { place, title: NO_ACCESS_TITLE, message: NO_ACCESS_SIGNED_OUT_MESSAGE, action: 'Sign in' }
}
