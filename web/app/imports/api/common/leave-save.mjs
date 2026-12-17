// A change the person made is never lost when the page goes away (reload, a link, a closed tab, a phone app sent to the
// background). r32 TEST walk (2026-12-16): a marker dropped on a course stop on a phone, then a reload, came back empty
// in 2 of 7 runs, all while TEST pods were being replaced. The answer was on its way over the app's connection (DDP)
// while that connection dropped: Meteor keeps such a call in memory and sends it again once it reconnects, and a page
// that reloads first takes it away with it. A canvas edit has a second window: its save waits 500 ms (Canvas.jsx), and
// the engine may still be reporting a drag that ended a moment ago.
//
// So every write that is not yet answered is known here, and as the page is hidden (pagehide, or visibilitychange to
// hidden: the last moment a phone gives) it goes once more over plain HTTP with keepalive (or sendBeacon), which the
// browser delivers after the page is gone (server/leave-save-meteor.js runs the same Meteor method for the same person).
// No unload listener (bfcache; scripts/no-unload.spec.mjs). Sending twice is safe: learn.respond carries its
// idempotency key, and the door does not run it again once the registry holds that key (a badge check run twice
// would use up an attempt: learn.respond replays by running again); a canvas save is a patch of values
// (slate-save-patch.mjs), the same when applied twice.
//
// Two kinds of write:
// - a call in flight (`inFlight(body)`, done when Meteor answers): learn.respond;
// - a watched key (`watch(key, build)`): build() makes the write the page would send now, or null when nothing waits
//   (the canvas: its slate as it is now against what the server last answered; a course move queued behind another).
//   Asked at every hide; the same body is never sent twice.
//
// Pure (no Meteor, no window): the client's glue is imports/api/client/leaveSave.js, the server's leave-save-server.mjs.

export const LEAVE_SAVE_PATH = '/sb/leave-save'
// keepalive requests share 64 KiB in flight per page; a body above this is not sent (the connection's own try stays)
export const LEAVE_SAVE_MAX_BYTES = 60000
// the only methods the HTTP door runs
export const LEAVE_SAVE_METHODS = Object.freeze(['slates.update', 'learn.respond'])

/** The request body, or null when it is too large to go as the page leaves. */
export function leaveSaveBody({ method, input, options = null }) {
  if (!LEAVE_SAVE_METHODS.includes(method) || !input || typeof input !== 'object') return null
  const idempotencyKey = typeof options?.idempotencyKey === 'string' ? options.idempotencyKey : null
  const text = JSON.stringify({ method, input, ...(idempotencyKey && { options: { idempotencyKey } }) })
  return text.length > LEAVE_SAVE_MAX_BYTES ? null : text
}

/** post(text) sends one body (the glue swallows a refusal). Returns the registry. */
export function createLeaveSaves({ post }) {
  const flights = new Map()
  const watched = new Map()
  let nextFlight = 0
  const send = (text) => {
    try { post(text) } catch { return false }
    return true
  }
  // a watched key's write, unless it has none or the same one already went
  const sendWatched = (w) => {
    if (!w) return false
    let body = null
    try { body = w.build() } catch { body = null }
    const text = body && leaveSaveBody(body)
    if (!text || text === w.last) return false
    w.last = text
    return send(text)
  }
  return {
    /** A call on its way. Returns done(), to call once Meteor answered it (either way). */
    inFlight(body) {
      const id = ++nextFlight
      flights.set(id, { body, sent: false })
      return () => { flights.delete(id) }
    },
    /** The write this key would send now (build() -> body or null). Returns a function that stops watching. */
    watch(key, build) {
      const w = { build, last: null }
      watched.set(key, w)
      return () => { if (watched.get(key) === w) watched.delete(key) }
    },
    /** This key's write goes now, as at a hide (the canvas closing inside the app). True when one was sent. */
    flush(key) { return sendWatched(watched.get(key)) },
    /**
     * The page is being hidden: every write not yet answered goes once more. A reload fires visibilitychange (hidden)
     * and then pagehide: what went at the first is not sent again. Returns how many bodies were sent.
     */
    leave() {
      let count = 0
      for (const flight of flights.values()) {
        if (flight.sent) continue
        flight.sent = true
        const text = leaveSaveBody(flight.body || {})
        if (text && send(text)) count += 1
      }
      for (const w of watched.values()) if (sendWatched(w)) count += 1
      return count
    },
  }
}

/** Listens for the page being hidden on `win` (pagehide) and its document (visibilitychange to hidden). */
export function listenForLeave(win, onLeave) {
  if (!win?.addEventListener) return () => {}
  const doc = win.document
  const hidden = () => { if (doc?.visibilityState === 'hidden') onLeave('hidden') }
  const gone = () => onLeave('pagehide')
  win.addEventListener('pagehide', gone)
  doc?.addEventListener?.('visibilitychange', hidden)
  return () => {
    win.removeEventListener('pagehide', gone)
    doc?.removeEventListener?.('visibilitychange', hidden)
  }
}
