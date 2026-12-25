// What a guest who signed in is still owed: their slates, which come over in a call of their own after the sign-in
// (client/guest-handover.js). A page that was reloaded or closed before that call was through lost them for good
// (2026-12-24), as the next page knows only the account. So it is written down in this browser (localStorage, one entry a
// guest: the guest's session, their id, the account that took over from them) and goes once the server says it is done.
// It is for that account alone: nobody else who signs in here reads it. It holds the guest's session, so it goes when its
// person signs out (a last try comes first: client/signOut.js); a session that only ended leaves it.
// A guest whose session was replaced by a sign-in that did not say it brings them (Zoom, a team's sign-in page) stays written
// down with no account (`to` null): nothing asks for it, moves it or speaks of it, so it can still be found for 30 days, or until somebody signs out here.
const KEY = 'slatebox:guest-owed:'
const LASTS_MS = 30 * 24 * 60 * 60 * 1000

const all = (storage) => {
  try {
    return Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((key) => key?.startsWith(KEY))
      .map((key) => { try { return { key, ...JSON.parse(storage.getItem(key)) } } catch { return { key } } })
  } catch { return [] }
}
const drop = (storage, those) => all(storage).filter(those).forEach(({ key }) => { try { storage.removeItem(key) } catch { /* Storage is blocked. */ } })

/** What was written down too long ago goes. */
export const tidyOwed = (storage, now = Date.now()) => drop(storage, ({ at }) => !(now - at < LASTS_MS))
/** The account `to` took over from the guest `from`, whose session was `token`; null: nobody can say for whom. */
export function owe(storage, { from, token, to = null, now = Date.now() }) {
  tidyOwed(storage, now)
  if (!to && all(storage).some((entry) => entry.from === from && entry.to)) return
  try { storage?.setItem(KEY + from, JSON.stringify({ from, token, to, at: now })) } catch { /* Storage is blocked. */ }
}
/** What this account is owed: [{ from, token, to }]. */
export const owedTo = (storage, userId, now = Date.now()) => (userId ? all(storage).filter(({ to, token, at }) => to === userId && token && now - at < LASTS_MS) : [])
/** The guest's slates came over, or the server knows no such guest. */
export const settleOwed = (storage, token) => drop(storage, (entry) => entry.token === token)
/** This account is gone. */
export const forgetOwedTo = (storage, userId) => { if (userId) drop(storage, ({ to }) => to === userId) }
/** This person signed out here, or someone else goes on at this computer: theirs go, and those nobody can say the account of.
 * What another account is owed stays for its person. */
export const forgetGuestsHere = (storage, userId) => drop(storage, ({ to }) => !to || to === userId)
