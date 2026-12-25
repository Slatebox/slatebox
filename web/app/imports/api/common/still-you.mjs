// "Are you still Maya?" on a student's page (classroom.askSince): the school's list has another name for this account, and
// nobody has said yet whether it is the same student (server/roster/service.mjs settleAsked). Whoever is at work goes on;
// after a pause, a reload or in a new tab the page asks before it shows anything. "No" signs out and clears this browser of
// that person (client/signOut.js handOn). Pure: when it asks; components/StillYouAsks.jsx draws it.

/** How long nobody pressed a key, clicked or touched before the page asks. */
export const PAUSE_MS = 5 * 60 * 1000
/** What this browser keeps of the student signed in here: { id, name, asks, at (last time somebody was at work in any tab) }. */
export const STILL_KEY = 'slatebox:class-account'
/** How long a page that is opened waits for the account before it goes on without it (no connection). */
export const HOLD_MS = 6000

export const keptOf = (storage) => {
  try {
    const row = JSON.parse(storage.getItem(STILL_KEY))
    return row && typeof row.id === 'string' && row.id ? { id: row.id, name: typeof row.name === 'string' ? row.name : '', asks: row.asks === true, at: Number(row.at) || 0 } : null
  } catch { return null }
}
export const keep = (storage, row) => { try { storage.setItem(STILL_KEY, JSON.stringify(row)) } catch { /* storage is blocked: this tab counts for itself */ } }

// Pages that sign somebody in, or ask themselves who is there: a sign-in card, a school's or a course's sign-in, the sign-in page.
const SIGN_IN = /^\/(?:login|c|lti|sso|schools|device|oauth|classes\/signed-in)(?:\/|$)/
export const asksHere = (path = '') => !SIGN_IN.test(path)

/** Whether nobody was at work for a pause, by the clock: a computer that slept, or whose clock went back, counts as one. */
export const paused = (at, now) => !at || now - at >= PAUSE_MS || at - now >= PAUSE_MS

/**
 * What the page does now.
 *   userId     who is signed in here, as this browser knows it (before the server has answered too)
 *   user       their account, or null while it has not come
 *   kept       keptOf(this browser)
 *   answered   somebody said Yes, or signed in, in this page since it was opened
 *   at         the last time somebody was at work, in any tab
 *   late       the account has not come for HOLD_MS, or there is no connection
 * → 'open' | 'hold' (nothing is drawn yet) | 'ask'
 */
export function stillYou({ userId = null, user = null, kept = null, path = '/', answered = false, at = 0, now = 0, late = false } = {}) {
  if (!userId || !asksHere(path)) return 'open'
  const mine = kept?.id === userId ? kept : null
  const known = user?._id === userId && typeof user.isAnonymous === 'boolean'
  if (!known && !answered) {
    if (!mine) return 'open'
    if (mine.asks) return 'ask'
    return late ? 'open' : 'hold'
  }
  const asks = known ? Boolean(user.classroom?.student && user.classroom.askSince) : mine?.asks === true
  return asks && (!answered || paused(at, now)) ? 'ask' : 'open'
}
