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

/** Calls heard() at each change of this person's on the slate `shareId` (markOwnChange), → a function that stops it. */
export function onOwnChange(shareId, heard) {
  if (typeof window === 'undefined' || !shareId) return () => {}
  const listen = (event) => { if (event?.detail?.shareId === String(shareId)) heard() }
  window.addEventListener(OWN_CHANGE_EVENT, listen)
  return () => window.removeEventListener(OWN_CHANGE_EVENT, listen)
}
