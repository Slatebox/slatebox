// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What Live's browser pieces share: the edition the server said at registration (Slatebox Cloud or
// a self-hosted install), and the one door between the huddle's "Listen to this huddle" and the
// canvas's listening session (one session per slate in a page: the huddle asks, the canvas listens).
let context = Object.freeze({ cloud: false })

export function setLiveContext(value) {
  context = Object.freeze({ cloud: value?.via === 'cloud' })
}
export const liveContext = () => context

// the canvas's ListenButton listens for the huddle's ask (synchronously, inside the click)
const huddleAsks = new Set()
/** The canvas registers: fn({ callObject }). → unregister */
export function onHuddleAsk(fn) {
  huddleAsks.add(fn)
  return () => huddleAsks.delete(fn)
}
/** The huddle's button: asks the canvas to listen to this call. → whether anything heard it. */
export function askToListenToHuddle(callObject) {
  for (const fn of huddleAsks) fn({ callObject })
  return huddleAsks.size > 0
}

// "Invite Slatebox to a Zoom meeting" in the + menu asks the canvas's Listen to a call to open on
// Zoom. The canvas says whether it can (an editor who may listen, or sees the upgrade notice);
// the entry shows only then, so it is never a control that does nothing.
let listenAsker = null
/** The canvas registers: { ready() → bool, ask({ source }) }. → unregister */
export function onListenAsk(asker) {
  listenAsker = asker
  // arrived from Live's link (live.startLink: ?live=start or ?live=zoom): Listen to a call opens once, and the
  // person still tells the room and presses Start
  // (at once, before live.status can answer, so the canvas's ask waits for that answer: askOnNextSlate)
  landFromLink()
  return () => { if (listenAsker === asker) listenAsker = null }
}
function landFromLink() {
  if (typeof window === 'undefined' || !window.location) return
  const params = new URLSearchParams(window.location.search)
  const asked = params.get('live')
  if (asked !== 'start' && asked !== 'zoom') return
  params.delete('live')
  const rest = params.toString()
  window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash)
  // Through the next-slate ask (growth tick 46): the canvas opens it once live.status has answered (and asks again while a
  // slate just made is not saved yet). Asked straight away, it was refused: the button is not known until status answers.
  askOnNextSlate(LINK_ENTRY, Date.now(), asked === 'zoom' ? 'zoom' : null)
}
/** The growth entry for a slate opened from Live's link (live.startLink, the start page's /new?live=start). */
export const LINK_ENTRY = 'link'
export const canAskToListen = () => Boolean(listenAsker?.ready?.())
/** → whether the canvas opened it */
export function askToListen(options = {}) {
  if (!canAskToListen()) return false
  listenAsker.ask(options)
  return true
}

// The start page's "Turn a call into a slate" (StartListenTile, growth tick 37) opens a new slate and asks its Listen to a
// call to open there, once the slate knows what it may offer: the dialog for someone who may listen, the sign-up or
// confirm notice that opens the free try for a guest. An ask is kept for one slate, and only briefly, so a later slate
// never opens the dialog by surprise. entry: where it was asked from (growth LIVE_START_ENTRIES), for live.open.
export const NEXT_SLATE_ASK_MS = 2 * 60_000
let nextSlateAsk = null
/** The start page: the next slate opened in this page asks to listen. */
export function askOnNextSlate(entry, at = Date.now(), source = null) {
  nextSlateAsk = { entry: typeof entry === 'string' ? entry : null, source: source === 'zoom' ? 'zoom' : null, at }
}
/** Whether an ask is waiting (and not too old). */
export const nextSlateAskWaiting = (at = Date.now()) => Boolean(nextSlateAsk && at - nextSlateAsk.at <= NEXT_SLATE_ASK_MS)
/** The canvas, once it knows what it may offer: the waiting ask, used up (null when none, or too old). */
export function takeNextSlateAsk(at = Date.now()) {
  const ask = nextSlateAsk
  nextSlateAsk = null
  return ask && at - ask.at <= NEXT_SLATE_ASK_MS ? { entry: ask.entry, source: ask.source ?? null } : null
}

// Ask Slatebox's Live card (the MIT app, imports/api/client/chatActions.js) asks through a window event, as it
// cannot import this code: { probe: true } asks only whether it could open; otherwise it opens Listen to a call
// ({ source: 'zoom' } on Invite Slatebox to a Zoom meeting). detail.handled says whether it did.
export const LIVE_ASK_EVENT = 'slatebox:live-ask'
if (typeof window !== 'undefined' && !window.__slateboxLiveAsk) {
  window.__slateboxLiveAsk = true
  window.addEventListener(LIVE_ASK_EVENT, (event) => {
    const detail = event.detail || {}
    detail.handled = detail.probe ? canAskToListen() : askToListen({ ...(detail.source && { source: detail.source }), ...(detail.entry && { entry: detail.entry }) })
  })
}
