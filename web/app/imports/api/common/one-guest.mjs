// Two tabs a new visitor opens at once are one guest. A browser keeps one sign-in for all its tabs, and each tab takes over
// the one stored last (accounts-base looks every 3 seconds): with a guest made in each tab, the first tab became the second
// tab's guest while its slate belonged to its own, and nothing could be saved or imported there ("Slate not found").
// So a guest is made in one tab at a time, and a tab that waited signs in as the guest it finds stored.
// Plain JavaScript, no Meteor: createAnonymousUser.js passes in the page's own.

export const GUEST_LOCK = 'sb.guest'
// A tab that makes a guest is through in about a second. One that is stuck does not hold the others up longer than this.
export const WAIT_MS = 8000
// Safari hands the lock on a moment before it shows what the other tab stored: a tab that waited looks again for this long.
export const SEEN_MS = 1000
const LOOK_MS = 25

/**
 * locks: navigator.locks (an old browser has none: as before). stored(): the sign-in the browser keeps now, or null.
 * adopt(token): sign this tab in with it. make(): make a guest and sign in. → what adopt or make answers.
 */
export async function oneGuest({ locks, stored, adopt, make, waitMs = WAIT_MS }) {
  const turn = async (waitedFor = false) => {
    let token = stored()
    for (let looked = 0; waitedFor && !token && looked < SEEN_MS; looked += LOOK_MS) {
      await new Promise((resolve) => { setTimeout(resolve, LOOK_MS) }) // eslint-disable-line no-await-in-loop
      token = stored()
    }
    if (token) {
      // (one that is no longer good: a guest of this tab's own)
      try { return await adopt(token) } catch { /* made below */ }
    }
    return make()
  }
  if (typeof locks?.request !== 'function') return turn()
  const waited = new AbortController(), timer = setTimeout(() => waited.abort(), waitMs)
  let began = false
  try {
    const mine = (waitedFor) => { began = true; clearTimeout(timer); return turn(waitedFor) }
    // (nobody at it, as for nearly everybody: at once)
    const free = await locks.request(GUEST_LOCK, { ifAvailable: true }, async (lock) => (lock ? { answer: await mine(false) } : null))
    if (free) return free.answer
    return await locks.request(GUEST_LOCK, { signal: waited.signal }, () => mine(true))
  } catch (error) {
    // (the turn's own failure is the caller's to tell; no turn in time, or no locks on this page: without one)
    if (began) throw error
    return turn()
  } finally { clearTimeout(timer) }
}
