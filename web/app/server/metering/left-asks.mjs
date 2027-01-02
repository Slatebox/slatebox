// Stop, while the agent works on an answer: nothing was made, so nothing is counted, whatever was asked for. The page names what it asks for
// (ask, a name of its own) and says over HTTP which one was stopped (asks.leave, through the leave save's door): its connection answers one
// call after the other, and the ask itself is in front. Any server may hear it, so it is written down for the one at work.
// It is looked at once, as the agent is done and before anything is charged (context.mjs unlessLeft). Stopped by then: it ends as an ask that
// made nothing does, and its answer is not sent. One heard after the charge and before the answer is sent gives back what was charged; once
// it was sent it is given, and a Stop changes nothing.
// Nor is it worked on any longer: whatever is at it hears of the Stop (common/stopped-ask.mjs), at once on this server, and on another one as
// soon as that looks again. Pure: left-asks-meteor.js passes in the rows.
import { endsWhenStopped, whenStopped } from '../common/stopped-ask.mjs'

/** How long a Stop is known. */
export const LEFT_MS = 60 * 60_000
/** How often the server at work on an ask looks whether another one heard its Stop. */
export const LOOK_MS = 500
export const isAskName = (name) => typeof name === 'string' && /^[A-Za-z0-9]{17}$/.test(name)

/** rows: { put(id, expiresAt), has(id) }; unlessLeft: context.mjs; stopped() → the error a stopped ask ends with. */
export function createLeftAsks({ rows, unlessLeft, stopped, now = Date.now, lookMs = LOOK_MS }) {
  const idOf = (userId, ask) => `${userId}:${ask}`
  const working = new Map() // per-pod: who works on an ask here, by its name
  function watch(id, stop) {
    const all = working.get(id) ?? working.set(id, new Set()).get(id)
    all.add(stop)
    let timer = null
    const look = () => {
      timer = setTimeout(async () => {
        // (nobody can tell: it goes on as ever, and is asked again)
        if (await rows.has(id).catch(() => false)) stop()
        else if (all.has(stop)) look()
      }, lookMs)
      timer.unref?.()
    }
    look()
    return () => {
      clearTimeout(timer)
      all.delete(stop)
      if (!all.size && working.get(id) === all) working.delete(id)
    }
  }
  return {
    /** This person stopped this ask of theirs. → whether it is written down */
    async leave(userId, ask) {
      if (!userId || !isAskName(ask)) return false
      await rows.put(idOf(userId, ask), new Date(now() + LEFT_MS))
      for (const stop of [...working.get(idOf(userId, ask)) ?? []]) stop()
      return true
    },
    /**
     * fn answers what was asked for. dropped(answer): what was made for one that was stopped, which nobody will see. freed(): called the
     * moment it is stopped (its page's next call waits for it no longer).
     */
    stoppable({ userId, ask, dropped = null, freed = null }, fn) {
      if (!userId || !isAskName(ask)) return fn()
      const id = idOf(userId, ask)
      return endsWhenStopped({ watch: (stop) => watch(id, stop), stopped }, () => {
        if (freed) whenStopped(freed)
        return unlessLeft({ left: () => rows.has(id), dropped, stopped }, fn)
      })
    },
  }
}
