/**
 * Stop when asked. The k8s image runs `node main.js` as PID 1, and PID 1 ignores any signal it has no
 * handler for: without this, a rollout's SIGTERM did nothing, the old pod kept serving (the previous
 * build) for the whole 30 s grace period, and then SIGKILL cut every open DDP connection mid-session
 * ("Disconnected… retrying"), long after `kubectl rollout status` had said the new pod was in charge.
 *
 * On SIGTERM or SIGINT (owner report 2026-12-02: "You are offline" on every deploy):
 *   1. hold (holdMs): keep serving while /readyz answers 503 (isStopping) and the cluster and its proxy
 *      take this server out of their lists. Closing at once sent the browsers' first quick tries back
 *      here, to a closed port, and their next try came seconds later.
 *   2. close the listener, then the open connections a few at a time over spreadMs (not all at once onto
 *      the next server), so each browser reconnects at once to a server that is in the list;
 *   3. give calls in flight drainMs to finish, then exit.
 * Answers the stop function.
 */
// Production timing (server/main.js): exits by 8 s, inside k8s' 30 s grace period and hookMs.
export const ROLLOUT = Object.freeze({ holdMs: 5000, spreadMs: 2000, drainMs: 1000 })

let stoppingNow = false
/** True from the stop signal on: /readyz answers 503 so no new browsers are sent here. */
export const isStopping = () => stoppingNow

// What else must happen before the process exits (the voice relay hands each open session a ticket
// to carry on elsewhere and settles its meter and record: server/voice/meteor.js). Each runs once,
// at the signal; the exit waits for them (at least drainMs, at most hookMs).
const hooks = new Set()
export function onTerminate(fn) {
  hooks.add(fn)
  return () => hooks.delete(fn)
}

export function exitOnTerminate({ proc = process, server = null, holdMs = 0, spreadMs = 0, connections = () => [], drainMs = 1000, hookMs = 10_000, log = console.log } = {}) {
  let stopping = false
  const stop = signal => {
    if (stopping) return
    stopping = true
    stoppingNow = true
    log(`${signal}: stopping; open connections move to the next server${holdMs ? ` in ${holdMs} ms` : ''}.`)
    // the hooks still working (a hook that is done at once is not waited for)
    const running = []
    for (const hook of hooks) {
      try {
        const out = hook(signal)
        if (out && typeof out.then === 'function') running.push(Promise.resolve(out).catch(error => log(`${signal}: ${error?.message || error}`)))
      } catch (error) { log(`${signal}: ${error?.message || error}`) }
    }
    // the drain time for open connections, and the hooks' own work (a meter released, a record
    // closed), whichever is longer, but never past hookMs (k8s ends the pod at its grace period)
    let drained = false
    let settled = !running.length
    let gone = false
    const exit = () => { if (!gone) { gone = true; proc.exit(0) } }
    if (running.length) Promise.allSettled(running).then(() => { settled = true; if (drained) exit() })
    const close = () => {
      try { server?.close() } catch { /* already closed */ }
      let closers = []
      try { closers = [...(connections() || [])] } catch (error) { log(`${signal}: ${error?.message || error}`) }
      if (closers.length) log(`${signal}: closing ${closers.length} open connection(s) over ${spreadMs} ms.`)
      closers.forEach((closeOne, index) => {
        const run = () => { try { closeOne() } catch { /* already gone */ } }
        const at = closers.length > 1 ? Math.floor((index * spreadMs) / closers.length) : 0
        if (at > 0) setTimeout(run, at); else run()
      })
      setTimeout(() => { drained = true; if (settled) exit() }, spreadMs + drainMs)
    }
    if (holdMs > 0) setTimeout(close, holdMs); else close()
    setTimeout(exit, Math.max(holdMs + spreadMs + drainMs, hookMs))
  }
  const signals = ['SIGTERM', 'SIGINT']
  signals.forEach(signal => proc.on(signal, () => stop(signal)))
  return stop
}
