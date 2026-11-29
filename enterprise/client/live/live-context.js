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
