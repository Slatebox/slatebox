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
// - a call in flight (`inFlight(body)`, done when Meteor answers): learn.respond, security.set;
// - a watched key (`watch(key, build)`): build() makes the write the page would send now, or null when nothing waits
//   (the canvas: its slate as it is now against what the server last answered; a course move queued behind another;
//   words just typed in the Security panel). Asked at every hide; the same body is never sent twice.
//
// A course answer is also kept in the tab (its session store) from the moment it is sent until Meteor answers it. r34
// and r35 TEST walks (2026-12-17): a marker dropped on a course stop while the connection was down, then a reload at
// once, came back empty 3 times in 160. The request the page sends as it goes is not enough on its own: on a phone
// between networks it never gets out, and when it does it can reach the server after the next page has read the course
// (learn.enroll reads the learner's answers once; that page then draws the stop empty and never reads again). So the
// next course page settles what the tab kept before it reads the course (settleKeptAnswers): each kept answer goes
// through the door once more and is waited for. The door runs a key once (leave-save-server.mjs alreadyAnswered): an
// answer that got there first is not run again, one still running is waited for.
//
// Pure (no Meteor, no window): the client's glue is imports/api/client/leaveSave.js, the server's leave-save-server.mjs.

export const LEAVE_SAVE_PATH = '/sb/leave-save'
// keepalive requests share 64 KiB in flight per page; a body above this is not sent (the connection's own try stays)
export const LEAVE_SAVE_MAX_BYTES = 60000
// the only methods the HTTP door runs
export const LEAVE_SAVE_METHODS = Object.freeze(['slates.update', 'learn.respond', 'security.set', 'asks.leave'])

/** The request body, or null when it is too large to go as the page leaves. */
export function leaveSaveBody({ method, input, options = null }) {
  if (!LEAVE_SAVE_METHODS.includes(method) || !input || typeof input !== 'object') return null
  const idempotencyKey = typeof options?.idempotencyKey === 'string' ? options.idempotencyKey : null
  // (after: the same person's save this one goes on from, still on its way perhaps: leave-save-server.mjs)
  const after = typeof options?.after === 'string' ? options.after : null
  const text = JSON.stringify({ method, input, ...(idempotencyKey && { options: { idempotencyKey, ...(after && { after }) } }) })
  return text.length > LEAVE_SAVE_MAX_BYTES ? null : text
}

/**
 * post(text) sends one body (the glue swallows a refusal). keep(text) / forget(text), when given, hold a course answer
 * in the tab until it is answered (keptAnswers below). Returns the registry.
 */
export function createLeaveSaves({ post, keep = null, forget = null }) {
  const flights = new Map()
  const watched = new Map()
  let nextFlight = 0
  const hold = (text) => { if (keep && text) { try { keep(text) } catch { /* the request still goes */ } } }
  const send = (text) => {
    // kept first: the request may never leave a page that is going
    hold(text)
    try { post(text) } catch { return false }
    return true
  }
  // a watched key's write, unless it has none or the same one already went
  const sendWatched = (w, larger = null) => {
    if (!w) return false
    let body = null
    try { body = w.build() } catch { body = null }
    const text = body && leaveSaveBody(body)
    if (!text && larger && LEAVE_SAVE_METHODS.includes(body?.method)) { larger(body); return true }
    if (!text || text === w.last) return false
    w.last = text
    return send(text)
  }
  return {
    /** A call on its way. Returns done(), to call once Meteor answered it (either way). */
    inFlight(body) {
      const id = ++nextFlight
      // kept in the tab at once: a page that is gone before its hide (or whose hide request is lost) still has it
      const text = leaveSaveBody(body || {})
      hold(text)
      flights.set(id, { body, text, sent: false })
      return () => {
        flights.delete(id)
        // answered on the connection (either way): nothing for the next page to settle
        if (text && forget) { try { forget(text) } catch { /* the next page settles it: the door runs a key once */ } }
      }
    },
    /** The write this key would send now (build() -> body or null). Returns a function that stops watching. */
    watch(key, build) {
      const w = { build, last: null }
      watched.set(key, w)
      return () => { if (watched.get(key) === w) watched.delete(key) }
    },
    /**
     * This key's write goes now, as at a hide (the canvas closing inside the app). True when one was sent. `larger(body)` is
     * handed one too large for that: the page stays, and can send it over its connection.
     */
    flush(key, larger = null) { return sendWatched(watched.get(key), larger) },
    /**
     * The page is being hidden: every write not yet answered goes once more. A reload fires visibilitychange (hidden)
     * and then pagehide: what went at the first is not sent again. Returns how many bodies were sent.
     */
    leave() {
      let count = 0
      for (const flight of flights.values()) {
        if (flight.sent) continue
        flight.sent = true
        const { text } = flight
        if (text && send(text)) count += 1
      }
      for (const w of watched.values()) if (sendWatched(w)) count += 1
      return count
    },
  }
}

/**
 * A note's text box that is open as the page goes closes as on a click beside it: the engine puts its words on the note
 * (at its blur), and the save the page sends then has them. For a page that really goes, never for one that is only
 * hidden: in a tab somebody looks away from, the box stays open.
 */
export function closeTextBox(doc) {
  const box = doc?.activeElement
  if (box?.classList?.contains('sb-inline-editor')) box.blur()
}

/** Said on the window right before the page's last save is made: what is still open in the person's hand ends now. */
export const LEAVING = 'slatebox:leaving'
/**
 * Says it, as the page goes. In a listener of its own, there before the save's: what ends draws its change (some of it
 * after a promise or two), and the save has it. A browser calls a window's own pagehide listeners in the order they were
 * added, also one that asked to be first, so whoever begins to listen later hears of it only after the save.
 */
export function sayLeaving(win) { win?.addEventListener?.('pagehide', () => win.dispatchEvent(new Event(LEAVING))) }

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

// ------------------------------------------------------------------ course answers kept in the tab for the next page
export const KEPT_ANSWERS_KEY = 'slatebox.keptAnswers'
// older than this, a kept answer is not sent again (the course has long since been read back)
export const KEPT_ANSWERS_MAX_AGE_MS = 10 * 60 * 1000
export const KEPT_ANSWERS_MAX = 20

// only a course answer with its idempotency key is kept: the door runs a key once, so sending it again is safe
const keyOf = (text) => {
  try {
    const body = JSON.parse(text)
    return body?.method === 'learn.respond' && typeof body.options?.idempotencyKey === 'string' && body.options.idempotencyKey ? body.options.idempotencyKey : null
  } catch { return null }
}

// the course stop an answer is for (a later answer to it replaces an earlier one)
const stopOf = (text) => {
  try {
    const { input } = JSON.parse(text)
    return JSON.stringify([input?.itemId ?? null, input?.componentId ?? null, input?.stepId ?? null])
  } catch { return null }
}

function readKept(store, now) {
  try {
    const list = JSON.parse(store?.getItem(KEPT_ANSWERS_KEY) || '[]')
    return Array.isArray(list)
      ? list.filter((k) => typeof k?.text === 'string' && keyOf(k.text) && Number.isFinite(k.at) && now - k.at < KEPT_ANSWERS_MAX_AGE_MS && (k.user === null || typeof k.user === 'string'))
      : []
  } catch { return [] }
}

function writeKept(store, list) {
  try {
    if (list.length) store?.setItem(KEPT_ANSWERS_KEY, JSON.stringify(list.slice(-KEPT_ANSWERS_MAX)))
    else store?.removeItem(KEPT_ANSWERS_KEY)
    return true
  } catch { return false } // no store (private mode, full): the request as the page goes is all there is
}

/**
 * The tab's kept course answers over `store` (sessionStorage: a reload keeps it, another tab never sees it). `user()` is
 * who is signed in now: an answer is only ever settled for the person who gave it. `now()` the clock.
 */
export function keptAnswers(store, { user = () => null, now = () => Date.now() } = {}) {
  return {
    /** Keep a course answer (by its key: the same key twice is one). True when kept. */
    keep(text) {
      const key = typeof text === 'string' ? keyOf(text) : null
      if (!store || !key) return false
      const at = now()
      const list = readKept(store, at).filter((k) => keyOf(k.text) !== key)
      list.push({ text, at, user: user() ?? null })
      return writeKept(store, list)
    },
    /**
     * Its call was answered: nothing to settle, for it or for any answer to the same stop kept before it (a move kept at
     * a hide whose request was lost, then sent again over the connection with a key of its own once the tab came back:
     * settled later, it would put back an answer the learner has since changed).
     */
    forget(text) {
      const key = typeof text === 'string' ? keyOf(text) : null
      if (!store || !key) return
      const list = readKept(store, now())
      // kept in the order given (keep puts a key last): the answers before this one to its stop are older moves
      const own = list.findIndex((k) => keyOf(k.text) === key)
      const stop = stopOf(text)
      const left = list.filter((k, i) => keyOf(k.text) !== key && !(i < own && stopOf(k.text) === stop))
      if (left.length !== list.length) writeKept(store, left)
    },
    /** This person's kept answers, oldest first (none: the course page waits for nothing). */
    mine() {
      const me = user() ?? null
      return readKept(store, now()).filter((k) => k.user === me).map((k) => k.text)
    },
  }
}

/**
 * The next page, before it reads the course: each of this person's kept answers goes through the door once more, oldest
 * first, and is waited for. send(text) -> Promise of the door's HTTP status (it throws when the request did not get
 * through). Answered (2xx), or refused as the page would have been (4xx but 429): settled. 503 is a first request with
 * the same key still running on the server: asked again (up to `tries` times, `pause` ms apart) so the read that follows
 * has it. Not through, 429 or another 5xx: kept for the next page. Returns { settled, left }.
 */
export async function settleKeptAnswers({ kept, send, tries = 6, pause = 500, wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) }) }) {
  const counts = { settled: 0, left: 0 }
  const statusOf = async (text, attempt = 0) => {
    let status = 0
    try { status = Number(await send(text)) || 0 } catch { status = 0 }
    if (status !== 503 || attempt + 1 >= tries) return status
    await wait(pause)
    return statusOf(text, attempt + 1)
  }
  // one after another, oldest first: a later move is the one the course keeps
  await kept.mine().reduce((before, text) => before.then(async () => {
    const status = await statusOf(text)
    if (status >= 200 && status < 500 && status !== 429) { counts.settled += 1; kept.forget(text) } else counts.left += 1
  }), Promise.resolve())
  return counts
}
