// What somebody typed in Ask Slatebox before they went to sign in: it is back in the box when they return to the slate, in another
// tab too (a sign-in link opens one). On this device only, for half an hour, once. A member's words are for that member only,
// also when it was the server that ended their session; what was typed signed out waits for whoever signs in on that slate.
import { storedMember } from '../common/sign-out.mjs'

const KEY = 'slatebox:ask-draft', LIFETIME_MS = 30 * 60 * 1000
// The words of a link are in the address already: this page holds them, no other tab and no storage.
let ofLink = null
export function keepAskDraft(shareId, words, now = Date.now()) {
  const text = String(words ?? '').trim()
  try { if (shareId && text) localStorage.setItem(KEY, JSON.stringify({ shareId, text, at: now, by: storedMember(localStorage) || undefined })) } catch { /* no storage: the words stay in the conversation */ }
}
export function keepLinkWords(shareId, words) {
  ofLink = { shareId, text: words }
}
const kept = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null') } catch { return null } }
const live = (one, now) => now - one.at < LIFETIME_MS
/** The words kept for this slate, or ''. Only read: a page may draw more than once before one drawing stands (useAskDraft). */
export function askDraft(shareId, now = Date.now()) {
  const one = kept()
  try {
    if (one?.shareId === shareId && typeof one.text === 'string' && live(one, now) && (!one.by || one.by === localStorage.getItem('Meteor.userId'))) return one.text
  } catch { /* no storage */ }
  return ofLink?.shareId === shareId ? ofLink.text : ''
}
/** Whether words wait for this slate: Ask Slatebox opens with them. */
export const hasAskDraft = (shareId, now = Date.now()) => Boolean(askDraft(shareId, now))
/** These words stand in the field now: kept no longer. (Old ones go too, whoever they were for.) */
export function dropAskDraft(shareId, words, now = Date.now()) {
  if (ofLink?.shareId === shareId && ofLink.text === words) ofLink = null
  const one = kept()
  try { if (one && (!live(one, now) || (one.shareId === shareId && one.text === words))) localStorage.removeItem(KEY) } catch { /* no storage: nothing was kept */ }
}
