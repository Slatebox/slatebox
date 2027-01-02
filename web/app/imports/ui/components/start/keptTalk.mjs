// The conversation a slate began with (useStartTalk.js), as this browser keeps it: read by whatever goes on with that conversation.
export const storeKey = (shareId) => `slatebox.startTalk.${shareId}`

/** The kept talk: [{ id, role: 'user' | 'assistant' | 'status', content, suggestions?, plan?, auto? }] (auto: an answer
 * the page sent for the person when a question's wait ran out, growth tick 61). */
export function readTalk(shareId) {
  try {
    const rows = JSON.parse(localStorage.getItem(storeKey(shareId)) || '[]')
    return Array.isArray(rows) ? rows.filter((row) => row && ['user', 'assistant', 'status'].includes(row.role) && typeof row.content === 'string').slice(-40) : []
  } catch { return [] }
}

// The message a guest sent when today's free amount was used up, with what the refusal said: it goes again once they have saved their work
// (useSentAgain.js), also when the page was loaded again in between. It lies under the talk's own name, so signing out takes it along.
const refusedKey = (shareId) => `${storeKey(shareId)}.refused`
const KEPT_MS = 24 * 60 * 60_000
export const today = () => new Date().toISOString().slice(0, 10)

/** one: { id, who, message, files?, planNow, auto, error, reason, details, build? } (build: Build it was refused, not a message). → whether it is kept */
export function keepRefused(shareId, one) {
  try { localStorage.setItem(refusedKey(shareId), JSON.stringify({ ...one, goesOn: true, day: today(), at: Date.now() })); return true } catch { return false /* private browsing: it lasts this visit */ }
}
export function dropRefused(shareId) {
  try { localStorage.removeItem(refusedKey(shareId)) } catch { /* nothing kept */ }
}
/** What is kept for this person, not older than a day; null otherwise. */
export function readRefused(shareId, who) {
  try {
    const one = JSON.parse(localStorage.getItem(refusedKey(shareId)) || 'null')
    return one && one.who === who && typeof one.id === 'string' && typeof one.message === 'string' && one.message && Date.now() - one.at < KEPT_MS ? one : null
  } catch { return null }
}
/** Taken by whoever comes first, of all tabs of this browser: that one sends it. → it, or null for everybody after. */
export async function claimRefused(shareId, who, id) {
  const take = () => { const one = readRefused(shareId, who); if (one?.id !== id) return null; dropRefused(shareId); return one }
  return globalThis.navigator?.locks ? navigator.locks.request(refusedKey(shareId), take) : take()
}
