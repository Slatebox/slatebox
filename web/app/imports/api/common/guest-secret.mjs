// What the browser of a visitor with no account keeps for a day, and what its pages send the server as (server/common/
// guest-id.mjs): the secret goes to this app's server only, never to a slate's live room, where the page is known by its
// number in the room, nor into anything the page shows or stores with a slate.
//
// The secret has a cookie of its own. The cookie of the earlier release held an id its pages also send to the live room:
// one a browser still has is used, with no secret, until its day is over.
const SECRET = /^gs_[A-Za-z0-9_-]{40,64}$/
const GUEST_ID_SALT = 'slatebox-guest:'

export const isGuestSecret = (value) => typeof value === 'string' && SECRET.test(value)

/** The guest's id: made from the secret, which cannot be made from it. digest(text) -> SHA-256, hex. */
export const guestIdFrom = (secret, digest) => `g_${digest(GUEST_ID_SALT + secret).slice(0, 32)}`

/** What this browser keeps, as sent to the server: { guestCollaboratorId, guestSecret? }, or null with nothing kept. */
export function keptGuest({ cookies, names, digest }) {
  const secret = cookies.get(names.secret)
  if (isGuestSecret(secret)) return { guestCollaboratorId: guestIdFrom(secret, digest), guestSecret: secret }
  const earlier = cookies.get(names.earlier)
  return earlier ? { guestCollaboratorId: earlier } : null
}

/**
 * The same, made where there is none yet and kept where the browser lets it be: one that keeps nothing (a frame on
 * another site) has one for the page. cookies: { get(name), set(name, value, options) }. random(): 43 random characters.
 */
export function guestFor({ cookies, names, digest, random, secure = false }) {
  const kept = keptGuest({ cookies, names, digest })
  if (kept) return kept
  const secret = `gs_${random()}`
  cookies.set(names.secret, secret, { expires: 1, sameSite: 'Lax', secure })
  // (another tab may have kept its own just before)
  return keptGuest({ cookies, names, digest }) ?? { guestCollaboratorId: guestIdFrom(secret, digest), guestSecret: secret }
}
