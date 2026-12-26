// A computer more than one person opens Slatebox at from their LMS: whoever is signed in there goes before somebody else is
// signed in, as with a class's sign-in card. One rule for every way in on the launch pages (lti.jsx). Plain, no Meteor.

/**
 * The account a launch in this browser just opened, or null: from the cookie the launch set (server/lti/routes.mjs whoCookie),
 * never from the address, which anybody can write.
 */
export const launchedHere = (cookies) => /(?:^|; )slatebox_lti_who=([\w-]{1,64})(?:;|$)/.exec(String(cookies || ''))?.[1] || null

/** Said when whoever is signed in stays, because of changes that are not saved yet. It names nobody. */
export const STILL_HERE = 'Someone is still signed in here, with changes that are not saved yet. Save them first, then open Slatebox again from your LMS.'

/**
 * here()           the id of whoever is signed in in this browser, or null
 * settled()        → once this browser's own session has resumed, or ended
 * signOutHere      api/client/signOut.js: their unsaved changes are saved or asked about first; false when they stay
 * → (launched) => whether the sign-in goes on. launched: the account it opens, when that is known; its own person goes on at once
 */
export const createHandOn = ({ here, settled, signOutHere }) => async (launched = null) => {
  const mayGoOn = () => !here() || (Boolean(launched) && here() === launched)
  if (mayGoOn()) return true
  await settled()
  return mayGoOn() || (await signOutHere({ forget: true })) === true
}

/** Who was signed in here as the question whether somebody is new came (localStorage): their id, until it is answered. */
const BEFORE_KEY = 'slatebox:lti-before'

/**
 * Before a launch asks whether its person is new here: anybody may read that page, so nobody is signed in on it. It is the end
 * of a session, not a Sign out: what they wrote stays in this browser for them alone (they may be that very person, whose name
 * changed). saveFirst(id): what waits to be saved is saved, if that works in a few seconds.
 */
export const createAskNobody = ({ here, saveFirst, signOutHere, storage }) => async () => {
  const id = here()
  if (!id) return
  await saveFirst(id)
  try { storage().setItem(BEFORE_KEY, id) } catch { /* storage is blocked */ }
  await signOutHere({ keep: true })
}

/** Somebody new goes on here: who was here before the question, or null. Asked once. */
export function takeBefore(storage) {
  try {
    const id = storage().getItem(BEFORE_KEY)
    storage().removeItem(BEFORE_KEY)
    return id
  } catch { return null }
}
