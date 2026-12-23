// One screen's live view of a slate's vote and timer (the votes.forSlate publication), kept cheap
// however many people vote at once:
//   - who this viewer is on the slate (may read, vote, run it) is worked out when the screen
//     subscribes and again every recheckMs, never on each dot. So a viewer whose access is taken
//     away stops seeing the vote within recheckMs, even when nobody votes.
//   - changes to the vote are batched (batchMs) into one read of the vote's document.
//   - the notes' words are read only once the results show (after the reveal), as ids and words
//     only, and read again on each recheck (a note renamed after the reveal).
// No Meteor here: server/voting/meteor.js gives it the reads and the publication's send.
import { voteView } from '../../imports/api/common/voting.mjs'

export const FEED_TIMING = Object.freeze({ batchMs: 250, recheckMs: 60_000 })

/**
 * access(): { slateId, canVote, canRun } or null when this viewer may not read the slate.
 * readVotes(slateId): the stored vote document. readNotes(slateId): the votable notes (nodes).
 * send(row | null): what this screen shows (null: nothing, access gone).
 */
export function createVoteFeed({ userId, access, readVotes, readNotes, send, now = () => Date.now(), timing = FEED_TIMING, timers = globalThis, onError = () => {} }) {
  let who = null
  let notes = null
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
        const doc = await readVotes(who.slateId)
        if (doc?.round?.status === 'revealed' && !notes) notes = await readNotes(who.slateId)
        if (doc?.round?.status !== 'revealed') notes = null
        if (stopped) return
        const at = now()
        send({ ...voteView(doc, userId, { now: at, nodes: notes || [] }), canVote: who.canVote, canRun: who.canRun, ...(who.canRun && who.canAsk === false && { canAsk: false }), serverNow: at })
      } while (again && !stopped)
    } catch (error) {
      onError(error)
    } finally { running = false }
  }

  async function checkAccess() {
    if (stopped) return
    try {
      who = await access()
    } catch (error) {
      onError(error)
      return
    }
    notes = null
    await refresh()
  }

  return {
    /** The first look: false when this viewer may not read the slate (nothing is sent). */
    async start() {
      who = await access()
      if (!who) return false
      await refresh()
      recheck = timers.setInterval(() => { checkAccess() }, timing.recheckMs) // per-pod: this subscriber's access, checked again
      return true
    },
    get slateId() { return who?.slateId || null },
    /** The vote's document changed: one read for a burst of changes. */
    changed() {
      if (stopped || pending) return
      pending = timers.setTimeout(() => { pending = null; refresh() }, timing.batchMs)
    },
    /** Access again now (tests; the recheck timer calls it every recheckMs). */
    recheck: checkAccess,
    stop() {
      stopped = true
      if (pending) timers.clearTimeout(pending)
      if (recheck) timers.clearInterval(recheck)
    },
  }
}
