// Stop, while the agent works on an answer: nothing was made, so nothing is counted, whatever was asked for. The page names what it asks for
// (ask, a name of its own) and says over HTTP which one was stopped (asks.leave, through the leave save's door): its connection answers one
// call after the other, and the ask itself is in front. Any server may hear it, so it is written down for the one at work.
// It is looked at once, as the agent is done and before anything is charged (context.mjs unlessLeft). Stopped by then: it ends as an ask that
// made nothing does, and its answer is not sent. Not stopped: it is given, and a Stop on its way by then changes nothing.
// Pure: left-asks-meteor.js passes in the rows.

/** How long a Stop is known. */
export const LEFT_MS = 60 * 60_000
export const isAskName = (name) => typeof name === 'string' && /^[A-Za-z0-9]{17}$/.test(name)

/** rows: { put(id, expiresAt), has(id) }; unlessLeft: context.mjs; stopped() → the error a stopped ask ends with. */
export function createLeftAsks({ rows, unlessLeft, stopped, now = Date.now }) {
  const idOf = (userId, ask) => `${userId}:${ask}`
  return {
    /** This person stopped this ask of theirs. → whether it is written down */
    async leave(userId, ask) {
      if (!userId || !isAskName(ask)) return false
      await rows.put(idOf(userId, ask), new Date(now() + LEFT_MS))
      return true
    },
    /** fn answers what was asked for. dropped(answer): what was made for one that was stopped, which nobody will see. */
    stoppable({ userId, ask, dropped = null }, fn) {
      if (!userId || !isAskName(ask)) return fn()
      return unlessLeft({ left: () => rows.has(idOf(userId, ask)), dropped, stopped }, fn)
    },
  }
}
