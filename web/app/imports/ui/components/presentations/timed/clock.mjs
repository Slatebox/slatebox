// One clock for everything a timetable plays. While sound plays the sound card's time leads, else the page's. What the card says
// comes in lumps, a buffer at a time, so the page's time carries the picture and is drawn gently to what is heard; a real gap
// is taken at once. A slow machine draws fewer pictures of the same seconds: nothing here counts frames.
const JUMP = 0.08, PULL = 0.05

/**
 * now(): the page's time in ms (requestAnimationFrame's own); heard(ms): the second of the presentation that is heard at that
 * page time, or null while nothing is.
 */
export function createClock({ now = () => performance.now(), heard = () => null } = {}) {
  let at = 0, since = 0, running = false, off = null, last = 0
  return {
    get running() { return running },
    /** The second at a page time: a frame's, or the one after it, which is when what is drawn now is seen. */
    read(ms = now()) {
      if (!running) return at
      const page = at + (ms - since) / 1000, said = heard(ms)
      if (said !== null && Number.isFinite(said)) { const gap = said - page; off = off === null || Math.abs(gap - off) > JUMP ? gap : off + (gap - off) * PULL }
      const t = Math.max(at, page + (off ?? 0))
      // (a hair back is a hair's wait: a picture goes back for a real gap only)
      return (last = t < last && last - t < JUMP ? last : t)
    },
    go(second = at, ms = now()) { at = last = Math.max(0, second); since = ms; off = null; running = true },
    hold(second) { const t = second ?? this.read(); at = last = Math.max(0, t); running = false; off = null; return at },
  }
}

/**
 * What the ear hears now, in the time of an AudioContext, for a page time in ms, or null when the card says nothing that can
 * be true: for a moment after a pause it still names the time before it.
 */
export function heardAt(ctx, ms, now = performance.now()) {
  if (ctx?.state !== 'running') return null
  // (a browser without that answer: what is being made now, less the way to the ear)
  if (!ctx.getOutputTimestamp) return ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) + (ms - now) / 1000
  const { contextTime = 0, performanceTime = 0 } = ctx.getOutputTimestamp(), said = contextTime + (now - performanceTime) / 1000
  return contextTime > 0 && Math.abs(said - ctx.currentTime) <= 0.5 ? said + (ms - now) / 1000 : null
}
