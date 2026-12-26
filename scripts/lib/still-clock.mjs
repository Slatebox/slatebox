// A page whose time stands still until it is told to go on: performance.now, Date.now, timers, animation frames and CSS
// transitions all follow it, so that a talk can be drawn one picture at a time, each exactly 1/30 s after the last, however
// long a picture takes. Real until hold() is called. Runs in the page (addInitScript): it can use nothing from here.
export function stillClock() {
  const real = { now: performance.now.bind(performance), date: Date.now, timeout: window.setTimeout.bind(window), clear: window.clearTimeout.bind(window), frame: window.requestAnimationFrame.bind(window), unframe: window.cancelAnimationFrame.bind(window), idle: window.requestIdleCallback?.bind(window) }
  let held = false, at = 0, day = 0, ids = 1e6
  const timers = new Map(), seen = new WeakMap()
  let frames = new Map()
  /** Whatever was waiting for a promise, or for the worker, has its turn. */
  const settle = async (turns = 3) => { for (let i = 0; i < turns; i += 1) await new Promise((done) => { real.timeout(done, 0) }) }
  performance.now = () => (held ? at : real.now())
  Date.now = () => (held ? Math.round(day + at) : real.date())
  window.setTimeout = (run, ms = 0, ...more) => { if (!held) return real.timeout(run, ms, ...more); timers.set(ids += 1, { run: () => run(...more), due: at + Math.max(0, Number(ms) || 0) }); return ids }
  window.clearTimeout = (id) => { if (!timers.delete(id)) real.clear(id) }
  window.requestAnimationFrame = (run) => { if (!held) return real.frame(run); frames.set(ids += 1, run); return ids }
  window.cancelAnimationFrame = (id) => { if (!frames.delete(id)) real.unframe(id) }
  window.requestIdleCallback = (run, how) => (held ? window.setTimeout(() => run({ didTimeout: false, timeRemaining: () => 10 }), 1) : real.idle(run, how))
  /** CSS transitions and page animations, put where they would be by now. */
  const animate = () => {
    for (const one of document.getAnimations()) {
      if (!seen.has(one)) { seen.set(one, at); one.pause() }
      const ms = at - seen.get(one), end = one.effect?.getComputedTiming().endTime ?? 0
      if (ms >= end) one.finish(); else one.currentTime = ms
    }
  }
  window.still = {
    hold() { at = real.now(); day = real.date() - at; held = true; return at },
    /** On to `to` (ms): every timer on the way at its own moment, then one frame there. */
    async go(to) {
      for (;;) {
        const next = [...timers].filter(([, one]) => one.due <= to).sort(([a, one], [b, two]) => one.due - two.due || a - b)[0]
        if (!next) break
        timers.delete(next[0])
        at = Math.max(at, next[1].due)
        next[1].run()
        await settle(1)
        animate()
      }
      at = to
      const due = frames
      frames = new Map()
      for (const run of due.values()) run(at)
      await settle(1)
      animate()
    },
    get at() { return at },
  }
}
