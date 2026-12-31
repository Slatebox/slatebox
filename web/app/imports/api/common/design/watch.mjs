// A design being made in steps, as the page that asked for it follows it (NativeCanvasConversation): asked after once a
// second until there is one to look at, then every two, one question at a time, until it ends. A lost answer is asked for
// again; one refused because too many ask from here (a class behind one address) is asked for again when the server says,
// however often that is; a run the server does not know ends.
// Pure: the method call and the clock come in.

const TRIES = 8
const LONGEST_WAIT_MS = 10_000 // the server goes on with a run its page asked about in the last 30 seconds

/**
 * call(method, ...args) → Meteor.callAsync. onState(state): every answer, with the newest canvas, labels and `ours` kept on
 * it, and `running`. → { first: the first answer with a whole design, or the last one, done: the last one, stop(), leave() }
 */
export function watchDesign({ call, shareId, id, onState = () => {}, everyMs = 1000, chooseMs = 4000, wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) }) }) {
  let state = { running: true, state: 'running', step: 'idea', n: 0 }
  let gone = false
  let stopping = false
  let settle
  let hurry = () => {}
  const first = new Promise((resolve) => { settle = resolve })
  async function follow() {
    let lost = 0
    let held = 0
    while (!gone && state.running) {
      // (while they choose nothing changes but a server that went away)
      await Promise.race([wait(held || (state.state === 'choose' ? chooseMs : state.n ? everyMs * 2 : everyMs)), new Promise((resolve) => { hurry = resolve })])
      held = 0
      if (gone) break
      try {
        const now = await call('canvasConversation.designProgress', shareId, id, state.n)
        if (gone) break
        lost = 0
        // the answer's picture is of version n; one without a picture leaves the last in place
        // (takes: the designs side by side that landed since, each with a picture of its own)
        const { canvas, labels, ours, left, n, takes, ...rest } = now
        state = { ...state, ...rest, ...(takes && { takes: [...(state.takes ?? []), ...takes], n: Math.max(state.n, ...takes.map((one) => one.n)) }), running: now.state === 'running' || now.state === 'choose', ...(canvas && { canvas, labels, ours: ours ?? null, left: left ?? [], n }) }
      } catch (error) {
        if (gone) break
        if (error?.error === 'too-many-requests') {
          // not all at the same moment again
          held = Math.min(LONGEST_WAIT_MS, Math.max(everyMs, Number(error.details?.timeToReset) || 0) + Math.random() * everyMs)
          continue
        }
        lost += 1
        if (error?.error !== 'unavailable' && lost < TRIES) continue
        state = { ...state, running: false, state: state.n ? 'made' : 'none', reason: 'lost' }
      }
      onState(state)
      if (state.n || !state.running) settle(state)
    }
    settle(state)
    return state
  }
  const done = follow()
  return {
    first, done,
    /** Asked again now, after something they pressed changed it. */
    now() { hurry() },
    /** No more is made; what there is stays, and is told as any answer is. */
    async stop() {
      if (stopping || gone || !state.running) return
      stopping = true
      try { await call('canvasConversation.designStop', id) } catch { stopping = false }
    },
    /**
     * The page is done with it (kept, discarded, closed): nothing more is told, and what waits for the first one gets `gone`.
     * The run is stopped, unless another chat may go on with it: later(id, stop) stops it when none does.
     */
    leave(later = null) {
      if (gone) return
      const running = state.running, stop = () => Promise.resolve(call('canvasConversation.designStop', id)).catch(() => {})
      gone = true
      state = { ...state, gone: true }
      settle(state)
      if (running && !stopping) (later ? later(id, stop) : stop())
    },
  }
}
