// Access that ends while a slate is open: a subscription to one slate's comments, chat, agent runs
// or transcripts asks the slate rule again whenever the slate's sharing changes (sharingRevision:
// a new password, an end date, a link made private, a person removed) and when its link's end
// date comes, and stops when the answer is no. The collaboration relay's room token ends at the
// link's end date too (common/slate-open-role.mjs guardEnd, collaborator-details.mjs).
// Meteor-free: the publication wiring is server/publications.js.
import { isGuarded } from './guard.mjs'

// setTimeout holds at most about 24.8 days; a later end date is waited for a day at a time.
export const RECHECK_MAX_DELAY_MS = 24 * 3600000
// a feed whose question gets no answer: asked again this soon, and ended when none has come in this time
export const ASK_AGAIN_MS = 2000
export const UNANSWERED_MS = 30000

const endOf = (guard) => {
  const at = guard?.expiresAt instanceof Date ? guard.expiresAt.getTime() : guard?.expiresAt ? new Date(guard.expiresAt).getTime() : NaN
  return Number.isFinite(at) ? at : null
}

/** The first end date still to come among a slate's protected link rows, as ms, or null. */
export function nextLinkEnd(rows, now = Date.now()) {
  let next = null
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isGuarded(row)) continue
    const end = endOf(row.guard)
    if (end !== null && end > now && (next === null || end < next)) next = end
  }
  return next
}

/**
 * Keeps one subscription honest. observe(onChange) -> a handle with stop(): calls onChange when
 * the slate's sharing changes or it is deleted. nextEnd() -> the next link end date (ms) or null.
 * mayRead() -> whether the subscriber may still read the slate; a throw is no answer. stop(): ends the subscription.
 * onStop(fn): runs fn when the subscription ends for any reason. Answers the watcher ({ check }).
 */
export async function watchSlateAccess({ observe, nextEnd, mayRead, stop, onStop, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now }) {
  let ended = false
  let timer = null
  let retry = null
  let deadline = null
  let handle = null
  let running = false
  let again = false
  async function arm() {
    clearTimer(timer)
    timer = null
    if (ended) return
    const end = await nextEnd()
    if (ended || end === null) return
    // a moment after the end, so the rule sees it as ended
    timer = setTimer(() => { check() }, Math.min(Math.max(end - now() + 50, 50), RECHECK_MAX_DELAY_MS))
  }
  function over() {
    if (ended) return
    finish()
    stop()
  }
  async function check() {
    if (ended) return
    if (running) { again = true; return }
    running = true
    clearTimer(retry)
    retry = null
    // a question that cannot be read, or never comes back, is not a no: it is asked again, and the feed waits for an answer
    // this long at most
    deadline ??= setTimer(over, UNANSWERED_MS)
    try {
      do {
        again = false
        const allowed = await mayRead()
        if (ended) return
        if (!allowed) { over(); return }
        await arm()
      } while (again && !ended)
      clearTimer(deadline)
      deadline = null
    } catch {
      if (!ended) retry = setTimer(() => { check() }, ASK_AGAIN_MS)
    } finally {
      running = false
    }
  }
  function finish() {
    if (ended) return
    ended = true
    for (const one of [timer, retry, deadline]) clearTimer(one)
    handle?.stop?.()
  }
  onStop(finish)
  // the answer is waited for by whoever asks many at once (slate-marks.mjs)
  handle = await observe(() => check())
  if (ended) handle?.stop?.()
  else await arm()
  return { check }
}
