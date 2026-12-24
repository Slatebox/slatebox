// Who signed out themselves in this browser, and when (localStorage, one entry a person: their id and the time, nothing else).
// Written before anything is cleared, so that every tab of theirs knows, also one that slept meanwhile: it keeps nothing more of
// theirs here (offline-slates.mjs `left`, client/offlineCanvas.js), and the next page clears what was still written
// (client/offlineDevice.js sweepCopies). It goes when they sign in here again. A session that only ended writes none: what its
// person was writing waits for them.
const KEY = 'slatebox:left:'
// A sign-out is through by then (signOut.js waits 12 s at most). Someone signed in here later than that is back, or never left:
// the page was closed before their sign-out was through.
const THROUGH_MS = 30 * 1000
// (a tab whose session is older than this could not go on anyway)
const LASTS_MS = 180 * 24 * 60 * 60 * 1000

const storage = () => { try { return globalThis.window?.localStorage ?? null } catch { return null } }
const read = (key) => { try { return storage()?.getItem(key) ?? null } catch { return null } }
const drop = (key) => { try { storage()?.removeItem(key) } catch { /* Storage is blocked. */ } }
const all = () => {
  try { return Array.from({ length: storage().length }, (_, i) => storage().key(i)).filter(key => key?.startsWith(KEY)) } catch { return [] }
}

/** This person signed in here (again), or stays after all. */
export const cameBack = (userId) => { if (userId) drop(KEY + userId) }

/** This person signs out here now. */
export function leavesHere(userId, now = Date.now()) {
  all().filter(key => !(now - Number(read(key)) < LASTS_MS)).forEach(drop)
  if (userId) try { storage()?.setItem(KEY + userId, String(now)) } catch { /* Storage is blocked. */ }
}

/** Whether this person signed out here, and is not back. */
export function leftHere(userId, now = Date.now()) {
  const at = userId ? read(KEY + userId) : null
  if (at === null) return false
  if (Math.abs(now - Number(at)) < THROUGH_MS || read('Meteor.userId') !== userId || !read('Meteor.loginToken')) return true
  cameBack(userId)
  return false
}

/** Everyone who signed out here and is not back. */
export const allWhoLeft = () => all().map(key => key.slice(KEY.length)).filter(userId => leftHere(userId))
