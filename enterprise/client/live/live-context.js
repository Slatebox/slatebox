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
  return () => { if (listenAsker === asker) listenAsker = null }
}
export const canAskToListen = () => Boolean(listenAsker?.ready?.())
/** → whether the canvas opened it */
export function askToListen(options = {}) {
  if (!canAskToListen()) return false
  listenAsker.ask(options)
  return true
}
