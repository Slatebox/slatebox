// One screen's live view of a slate's private round (the ideas.forSlate publication): this viewer's
// own ideas and the turnout, made by ideasView for this viewer only, so nobody's words reach another
// screen. Kept cheap: who the viewer is on the slate is worked out when the screen subscribes and
// again every recheckMs, or as soon as it is heard that they may no longer read it (recheck), and a burst of changes is one read.
// No Meteor here: server/ideas/meteor.js gives it the reads and the publication's send.
import { ideasView } from '../../imports/api/common/private-ideas.mjs'

export const IDEAS_FEED_TIMING = Object.freeze({ batchMs: 250, recheckMs: 60_000 })

/**
 * access(): { slateId, canWrite, canRun } or null when this viewer may not read the slate.
 * readIdeas(slateId): the stored round document. send(row | null): what this screen shows.
 */
export function createIdeasFeed({ userId, access, readIdeas, send, timing = IDEAS_FEED_TIMING, timers = globalThis, onError = () => {} }) {
  let who = null
  let stopped = false
  let pending = null
  let recheck = null
  let running = false
  let again = false

  async function refresh() {
    if (stopped) return
    if (running) { again = true; return }
    running = true
    try {
      do {
        again = false
        if (!who) { send(null); continue }
        const doc = await readIdeas(who.slateId)
        if (stopped) return
        send({ ...ideasView(doc, userId), canWrite: who.canWrite, canRun: who.canRun, ...(who.canRun && who.canAsk === false && { canAsk: false }) })
      } while (again && !stopped)
    } catch (error) {
      onError(error)
    } finally { running = false }
  }

  async function checkAccess() {
    if (stopped) return
    try { who = await access() } catch (error) { onError(error); return }
    await refresh()
  }

  return {
    async start() {
      who = await access()
      if (!who) return false
      await refresh()
      recheck = timers.setInterval(() => { checkAccess() }, timing.recheckMs) // per-pod: this subscriber's access, checked again
      return true
    },
    get slateId() { return who?.slateId || null },
    changed() {
      if (stopped || pending) return
      pending = timers.setTimeout(() => { pending = null; refresh() }, timing.batchMs)
    },
    recheck: checkAccess,
    stop() {
      stopped = true
      if (pending) timers.clearTimeout(pending)
      if (recheck) timers.clearInterval(recheck)
    },
  }
}
