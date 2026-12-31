// "Draw it" in the Swap panel: three new drawings for the place of one that is there, each told how to be another picture,
// checked by code, and shown as they come. One metered request, which goes on after the answer to the press, is asked after
// once a second by the page, and stops with Cancel or when nobody asks any more.
//
// A new drawing that looks almost like the old one, or like one already offered, is drawn once more and then left out: it is
// never offered. Money as for a design made in steps (runs.mjs): nothing is charged until the page has been given a drawing
// to look at, so a press that was refused, canceled before that, or came to nothing costs the person nothing,
// however many there were. Pure: the model, the meter and the clock come in as deps.
import { SWAP_TAKES, swapHow } from '../../imports/api/common/design/swap.mjs'
import { tooAlike } from '../../imports/api/common/design/alike.mjs'

/** Nobody asked for this long: the page was closed. */
export const LEFT_MS = 15_000
/** The longest three drawings may take, their second tries with them. */
const TAKES_MS = 170_000
/** A run is forgotten this long after its end. */
const KEEP_MS = 5 * 60_000

class NothingMade extends Error {}

/**
 * deps: { metered(userId, fn), holdCharges(), settleCharges(made, { failed }),
 *   draw({ ...asked, how, n, again }, { signal }) → a candidate { candidateId, title, svg, tokens?, fit?, width, height }, now?, beatMs?, leftMs?, warn? }
 */
export function createSwapRuns(deps) {
  const { now = Date.now, warn = console.warn, beatMs = 500, leftMs = LEFT_MS } = deps
  const runs = new Map()
  const own = (id, userId) => { const run = runs.get(id); return run && run.userId === userId ? run : null }
  const forget = () => { for (const [id, run] of runs) if (run.endedAt && now() - run.endedAt > KEEP_MS) runs.delete(id) }

  /** One of the three: drawn, looked at beside the old one and those offered, and drawn once more when it is too near one. */
  async function take(run, n, asked) {
    const { words, old, box } = asked
    for (let again = 0; again < 2; again += 1) {
      const art = await deps.draw({ ...asked, how: swapHow(n, { said: Boolean(words) }), n, again }, { signal: run.stopping.signal })
      if (run.stopping.signal.aborted) return
      if (!art) return
      if (!tooAlike(art, [old, ...run.made], box)) { run.made.push(art); return }
      run.close += 1
    }
  }

  async function work(run, asked, begun) {
    const { userId } = run
    let settled = false
    run.free = Boolean(deps.holdCharges())
    begun()
    const settle = async (made, how) => { if (!settled) { settled = true; await deps.settleCharges(made, how) } }
    run.settle = settle
    const last = now() + (deps.takesMs ?? TAKES_MS)
    let late = false
    // per-pod: the watch over the run this server is drawing
    const watch = setInterval(() => {
      if (run.sent > 0) settle(true).catch(() => {})
      if (now() - run.readAt > leftMs) { run.left = true; run.stopping.abort() }
      else if (now() > last && !run.stopping.signal.aborted) { late = true; run.stopping.abort() }
    }, beatMs)
    let problem = null
    try {
      const all = await Promise.allSettled(Array.from({ length: SWAP_TAKES }, (_, n) => take(run, n, asked)))
      problem = all.find(({ status }) => status === 'rejected')?.reason ?? null
      if (problem && !run.made.length && !run.stopping.signal.aborted) warn('[swap] no drawing:', problem.code ?? problem.message)
    } finally {
      run.state = run.made.length ? 'done' : 'none'
      run.reason = run.stopping.signal.aborted ? 'stopped' : run.made.length ? null : run.close ? 'close' : 'none'
      if (!run.made.length && !run.stopping.signal.aborted && problem?.said) run.problem = problem.said
      // made, and their page has not asked since: it pays when it is given them, or not at all
      while (!settled && run.made.length && !run.sent && now() - run.readAt <= leftMs && !run.stopping.signal.aborted) await new Promise((resolve) => { setTimeout(resolve, beatMs) })
      clearInterval(watch)
      if (run.sent > 0) await settle(true)
      else {
        // nobody has seen one: there is none to have any more, so what costs nothing brings nothing
        // (none could be drawn, in time or at all: not a press they took back, nor drawings they left)
        const failed = !run.made.length && (late || !run.stopping.signal.aborted)
        run.made = []
        run.state = 'none'
        run.reason ??= 'stopped'
        await settle(false, { failed })
      }
      run.endedAt = now()
    }
    if (!run.sent) throw new NothingMade()
  }

  return {
    /**
     * Starts one once the meter has said who pays; its refusal is thrown here, before anything is drawn. A person has one at
     * a time: a new one stops the last. asked: { words, old: { svg, tokens, fit, align, title }, box } and whatever else draw needs. → { id, free: whether it costs nothing when nothing comes of it }
     */
    async start({ id, userId, ...asked }) {
      forget()
      for (const run of runs.values()) if (run.userId === userId && !run.endedAt) run.stopping.abort()
      const run = { id, userId, state: 'drawing', made: [], close: 0, sent: 0, readAt: now(), startedAt: now(), stopping: new AbortController(), reason: null }
      let begun
      const accepted = new Promise((resolve) => { begun = resolve })
      const done = deps.metered(userId, async () => { runs.set(id, run); return work(run, asked, begun) })
        .catch((error) => { if (!(error instanceof NothingMade)) throw error })
      done.catch(() => {})
      await Promise.race([accepted, done])
      return { id, done, free: Boolean(run.free) }
    },
    /** What the page is told: the ones since `seen`, and whether more are on their way. */
    read({ id, userId, seen = 0 }) {
      const run = own(id, userId)
      if (!run) return null
      run.readAt = now()
      const had = Math.min(seen, run.made.length), fresh = run.stopping.signal.aborted && !run.sent ? [] : run.made.slice(had)
      run.sent = Math.max(run.sent, had + fresh.length)
      return { state: run.endedAt || run.state !== 'drawing' ? run.state : 'drawing', here: run.sent, made: fresh, close: run.close, reason: run.state === 'drawing' ? null : run.reason, ...(run.problem && { problem: run.problem }) }
    },
    stop({ id, userId }) {
      const run = own(id, userId)
      if (!run || run.endedAt) return false
      run.stopping.abort()
      return true
    },
  }
}
