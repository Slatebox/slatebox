// One clock for everything a timetable plays. While sound plays the sound card's time leads, else the page's. What the card says
// comes in lumps, a buffer at a time, so the page's time carries the picture and is drawn gently to what is heard; a real gap
// is taken at once. Where the sound is behind (headphones without a wire are, by 0.2 s), the picture stands until it is heard:
// going back to it was seen after every start, and as a phone was turned. Only sound that was there and then gone for longer is taken up
// where it is; and left there (stopped, turned, closed) the second is the one on screen, always. A slow machine draws fewer pictures of the same seconds: nothing here counts frames.
const JUMP = 0.08, PULL = 0.05, WAIT = 0.5

/**
 * now(): the page's time in ms (requestAnimationFrame's own); heard(ms): the second of the presentation that is heard at that
 * page time, or null while nothing is.
 */
export function createClock({ now = () => performance.now(), heard = () => null } = {}) {
  let at = 0, since = 0, running = false, off = null, last = 0, met = false /* its sound has been there since it began */
  return {
    get running() { return running },
    /** The second at a page time: a frame's, or the one after it, which is when what is drawn now is seen. */
    read(ms = now()) {
      if (!running) return at
      const page = at + (ms - since) / 1000, said = heard(ms)
      if (Number.isFinite(said)) { const gap = said - page; off = off === null || Math.abs(gap - off) > JUMP ? gap : off + (gap - off) * PULL }
      const t = Math.max(at, page + off) // (none yet counts as 0)
      if (t > last && off !== null) met = true
      // (longer than half a second no picture stands: the sound was gone, and it is taken up again where that is)
      return (last = t < last && (!met || last - t < WAIT) ? last : t)
    },
    /** The second it is left at: what goes on from here begins its sound here too, so there is nothing to go back for. */
    left() { return (last = Math.max(last, this.read())) },
    go(second = at, ms = now()) { at = last = Math.max(0, second); since = ms; off = null; met = false; running = true },
    hold(second) { const t = second ?? this.left(); at = last = Math.max(0, t); running = false; off = null; return at },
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
