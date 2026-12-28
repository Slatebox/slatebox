// A line of what was done beside the canvas, kept in Ask Slatebox as Slatebox's own turn: said there now when it is open, and
// found there when it is opened next. Nothing opens by itself.
import { mayKeepWords } from '../../../api/common/clear-browser-storage.mjs'
import { TALK_KEPT } from '../../../api/common/talk-sent.mjs'

export const TOLD = 'slatebox:told'
/** The key a slate's kept conversation has on this device (NativeCanvasConversation.jsx). */
export const chatKey = (userId, shareId) => `slatebox:native-chat:${userId}:${shareId}`
export function tellChat({ shareId, userId, line }) {
  const turn = { id: `told-${Date.now().toString(36)}`, message: '', reply: line }
  // whoever shows the conversation takes it (preventDefault)
  if (!window.dispatchEvent(new window.CustomEvent(TOLD, { cancelable: true, detail: { shareId, turn } }))) return
  if (!mayKeepWords(userId)) return
  try {
    const key = chatKey(userId, shareId), rows = JSON.parse(localStorage.getItem(key) || '[]')
    localStorage.setItem(key, JSON.stringify([...(Array.isArray(rows) ? rows : []), turn].slice(-TALK_KEPT)))
  } catch { /* a private window keeps none */ }
}
