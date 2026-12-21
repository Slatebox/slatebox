// What the browser of a visitor with no account keeps for a day, in the cookie CONSTANTS.guestCollaboratorCookieId, and
// sends the server where it acts as that guest (server/common/guest-id.mjs). It goes to this server only: never to a
// slate's live room, where the page is known by its number in the room, nor into anything the page shows or stores with a slate.
const SECRET = /^gs_[A-Za-z0-9_-]{40,64}$/

export const isGuestSecret = (value) => typeof value === 'string' && SECRET.test(value)

/**
 * This browser's: what it keeps (an id from an earlier release is used until its day is over), or a new one, kept where the
 * browser lets it be. One that keeps nothing (a frame on another site) has one for the page.
 * cookies: { get(name), set(name, value, options) }. random(): 43 random characters.
 */
export function guestSecretFor({ cookies, name, random, secure = false }) {
  const kept = cookies.get(name)
  if (kept) return kept
  const made = `gs_${random()}`
  cookies.set(name, made, { expires: 1, sameSite: 'Lax', secure })
  // (another tab may have kept its own just before)
  return cookies.get(name) || made
}
