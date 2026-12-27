// Ask Slatebox was closed when this tab left the slate: after a reload it stays closed, whatever the slate's own rule for its
// arrival says (Canvas.jsx openConversation). It only ever keeps the conversation closed; it never opens one. One slate, this tab, once.
const KEY = 'slatebox:ask-closed'
export function noteAsk(shareId, open) {
  try { if (open) sessionStorage.removeItem(KEY); else sessionStorage.setItem(KEY, shareId) } catch { /* no storage: the slate's own rule */ }
}
export function askWasClosed(shareId) {
  try {
    const was = sessionStorage.getItem(KEY)
    sessionStorage.removeItem(KEY)
    return was === shareId
  } catch { return false }
}
