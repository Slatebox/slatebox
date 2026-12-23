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

/**
 * Whether this feed's person may still read the slate, decided at every question (Meteor-free; the wiring is
 * live-recheck-meteor.js). fresh: the slate as the slates collection holds it now, or null when it is not there (in the
 * trash, or deleted for good). read(slate, options?): canReadSlate for this person. may(userId, slate): a stronger right the
 * publication asked for. ownerWhileTrashed(): who owns the slate now while it waits in the trash, or null. recipe(onlyByLink):
 * records whether the Living architecture link is the only thing admitting them, so the regular pass asks every time it is.
 *  - The owner reads their own slate, against who owns it NOW, and keeps their own open page through the trash so delete +
 *    restore needs no reload; a former owner (ownership moved) ends within one pass, and a slate deleted for good ends.
 *  - The link may be the only thing letting them in now or since they opened: ask without it first, and only with it if that
 *    is no, so someone taken off the project while the link is open is caught when the link later closes.
 */
export async function slateStillReadable({ sub, fresh, may, architectureLink, read, ownerWhileTrashed, recipe }) {
  if (!fresh) return Boolean(sub.userId) && (await ownerWhileTrashed()) === sub.userId
  if (may) return may(sub.userId, fresh)
  if (!architectureLink) return read(fresh)
  const without = await read(fresh)
  if (without) { recipe(false); return true }
  const withLink = await read(fresh, { architectureLink: true })
  recipe(withLink)
  return withLink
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
        // re-armed before EACH question (and arm()): a later question or a hanging arm() after a first yes still ends the
        // feed at UNANSWERED_MS. Cleared only once both the answer and the link's end date have come, so a steady stream of
        // sharing changes with slow-but-yes answers never ends a feed.
        deadline ??= setTimer(over, UNANSWERED_MS)
        const allowed = await mayRead()
        if (ended) return
        if (!allowed) { over(); return }
        await arm()
        clearTimer(deadline)
        deadline = null
      } while (again && !ended)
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
