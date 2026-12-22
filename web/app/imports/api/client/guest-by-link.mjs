// A slate's page and the guest account a project's link makes for someone with none (Canvas.jsx). Only such a link makes one
// here: a guest for every visitor of any shared slate would be an account nobody asked for.

/** Whether this page makes a guest: a project link's key in its address, nobody signed in, nobody who signed out here, and not an embed. */
export const guestByLink = ({ embed, userId, projectKey, mayStartGuest }) => Boolean(!embed && !userId && projectKey && mayStartGuest)

/** The longest a slate waits for its guest before it opens. */
export const GUEST_WAIT_MS = 3000

/**
 * Opens the slate (open) with the guest that make() signs in, or without after waitMs, or when none can be made: it then opens
 * for viewing. When the guest comes later, and the slate is open, late() gives the page the rights that came with it.
 */
export async function openWithGuest({ make, open, late, waitMs = GUEST_WAIT_MS, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let timer = null
  const made = Promise.resolve().then(make).then(() => true, () => false)
  const inTime = await Promise.race([made.then(() => true), new Promise((resolve) => { timer = setTimer(() => resolve(false), waitMs) })])
  clearTimer(timer)
  const opened = Promise.resolve().then(open)
  if (!inTime) made.then((yes) => (yes ? opened.then(late) : undefined)).catch(() => { /* view only, as it opened */ })
  return opened
}
