// "This person changed something on this slate" (own-slate-step.mjs): the canvas's own save of a person's edit (Canvas.jsx
// save()), a board change the server took (useWorkshopOnCanvas creativeSlates.play) and an agent change they kept fire it
// on window, with the slate's share id; the Make your own slate card listens and never shows after one.
export const OWN_CHANGE_EVENT = 'sb-own-change'

export function markOwnChange(shareId) {
  try {
    if (!shareId || typeof window === 'undefined') return
    window.dispatchEvent(new CustomEvent(OWN_CHANGE_EVENT, { detail: { shareId: String(shareId), at: Date.now() } }))
  } catch { /* never in the way of the change */ }
}

// "This person went on with this slate": a second ask, Share opened on it, or a file of it downloaded. Nothing on it changed, but it is theirs by now
// (useQuestionTurn.js: what an agent made for them alone never says that).
export const OWN_USE_EVENT = 'sb-own-use'
export function markOwnUse(shareId) {
  try {
    if (!shareId || typeof window === 'undefined') return
    window.dispatchEvent(new CustomEvent(OWN_USE_EVENT, { detail: { shareId: String(shareId) } }))
  } catch { /* never in the way of the file */ }
}

/** An agent's change is on the slate, as a panel says it (onKeep): theirs when they kept it; what landed on their empty slate by itself is nothing they did. */
export const markKeptChange = (shareId, kept) => { if (!kept?.landed) markOwnChange(shareId) }

/** Calls heard() at each change of this person's on the slate `shareId` (markOwnChange), → a function that stops it. */
export function onOwnChange(shareId, heard) {
  if (typeof window === 'undefined' || !shareId) return () => {}
  const listen = (event) => { if (event?.detail?.shareId === String(shareId)) heard() }
  window.addEventListener(OWN_CHANGE_EVENT, listen)
  return () => window.removeEventListener(OWN_CHANGE_EVENT, listen)
}
