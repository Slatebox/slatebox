// What somebody typed in Ask Slatebox before they went to sign in: it is back in the box when they return to the slate, in another
// tab too (a sign-in link opens one). On this device only, for half an hour, once.
const KEY = 'slatebox:ask-draft', LIFETIME_MS = 30 * 60 * 1000
export function keepAskDraft(shareId, words, now = Date.now()) {
  const text = String(words ?? '').trim()
  try { if (shareId && text) localStorage.setItem(KEY, JSON.stringify({ shareId, text: text.slice(0, 1200), at: now })) } catch { /* no storage: the words stay in the conversation */ }
}
/** Whether words wait for this slate: Ask Slatebox opens with them. */
export function hasAskDraft(shareId, now = Date.now()) {
  try { const kept = JSON.parse(localStorage.getItem(KEY) || 'null'); return Boolean(kept?.text && kept.shareId === shareId && now - kept.at < LIFETIME_MS) } catch { return false }
}
/** The words kept for this slate, or ''. They are taken out as they are read. */
export function takeAskDraft(shareId, now = Date.now()) {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) || 'null')
    if (!kept) return ''
    const old = !(now - kept.at < LIFETIME_MS)
    if (!old && kept.shareId !== shareId) return ''
    localStorage.removeItem(KEY)
    return old || typeof kept.text !== 'string' ? '' : kept.text
  } catch { return '' }
}
