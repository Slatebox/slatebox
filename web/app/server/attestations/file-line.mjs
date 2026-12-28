// The line that certificate files (PDFs, pictures) are drawn in. A class downloads its certificates together, from one
// address: so many drawings at once would keep the server from everybody else, and refusing them would leave pupils with
// an error page. So a few are drawn at a time, the others wait their turn and get their file, and what was made is kept a
// short while, so the same file is not drawn twice. Addresses take turns: one with fifty files waiting is not ahead of the next.
// Kept files are keyed by all that stands on them (routes.mjs), and each ask reads the record first: a revoked or erased
// certificate is never given out of here, and leaves memory within keepMs.

const sizeOf = (file) => file?.length ?? 0
const busy = () => Object.assign(new Error('Too many files are being made right now. Try again shortly.'), { code: 'busy' })
const gone = () => Object.assign(new Error('Nobody waits for this file any more.'), { code: 'gone' })
const pause = (ms) => new Promise((done) => { setTimeout(done, ms) })

/**
 * atOnce: how many are drawn at a time; most: how many may wait, mostEach: of one address; waitMs: how long, at most;
 * pauseMs: between two asks of a renderer that says busy; keepBytes, keepMs: what is kept.
 * → { get(key, make, { who, left }) → the file } : who: whose turn it is (an address); left(): whether the one who asked
 * has gone. Fails with the code 'busy' (too many wait, or too long) or 'gone', or as make does.
 */
export function createFileLine({ atOnce = 3, most = 400, mostEach = 200, waitMs = 40_000, pauseMs = 400, keepBytes = 48 * 1024 * 1024, keepMs = 10 * 60_000, now = () => Date.now() } = {}) {
  const kept = new Map() // key → { file, at }, the oldest first
  const jobs = new Map() // key → the job drawn or waited for
  const waiting = []
  const lastTurn = new Map() // address → its last turn, while it has somebody waiting
  let bytes = 0
  let drawing = 0
  let turn = 0

  const drop = (key) => { bytes -= sizeOf(kept.get(key)?.file); kept.delete(key) }
  function tidy() {
    const old = now() - keepMs
    for (const [key, entry] of kept) { // eslint-disable-line no-restricted-syntax
      if (entry.at > old) break
      drop(key)
    }
  }
  function keep(key, file) {
    if (sizeOf(file) > keepBytes) return
    if (kept.has(key)) drop(key)
    kept.set(key, { file, at: now() })
    bytes += sizeOf(file)
    while (bytes > keepBytes) drop(kept.keys().next().value)
  }
  const settle = (job, how, value) => { clearTimeout(job.timer); jobs.delete(job.key); job[how](value) }
  const tooLate = (job) => now() - job.at >= waitMs

  async function draw(job) {
    for (;;) {
      try { return await job.make() } catch (error) { // eslint-disable-line no-await-in-loop
        if (error?.code !== 'busy' || tooLate(job)) throw error
      }
      await pause(pauseMs) // eslint-disable-line no-await-in-loop
    }
  }
  function next() {
    // whoever has gone, or has waited too long, leaves the line first
    for (let i = waiting.length - 1; i >= 0; i--) {
      const job = waiting[i]
      const left = job.left.every((has) => has())
      if (!left && !tooLate(job)) continue // eslint-disable-line no-continue
      waiting.splice(i, 1)
      settle(job, 'fail', left ? gone() : busy())
    }
    while (drawing < atOnce && waiting.length) {
      let at = 0
      for (let i = 1; i < waiting.length; i++) if ((lastTurn.get(waiting[i].who) ?? 0) < (lastTurn.get(waiting[at].who) ?? 0)) at = i
      const [job] = waiting.splice(at, 1)
      turn += 1
      lastTurn.set(job.who, turn)
      drawing += 1
      draw(job).then((file) => { keep(job.key, file); settle(job, 'done', file) }, (error) => settle(job, 'fail', error)).finally(() => { drawing -= 1; next() })
    }
    if (!waiting.length && !drawing) lastTurn.clear()
  }

  return {
    async get(key, make, { who = '', left = () => false } = {}) {
      tidy()
      if (kept.has(key)) return kept.get(key).file
      const same = jobs.get(key)
      if (same) { same.left.push(left); return same.file }
      if (drawing >= atOnce && (waiting.length >= most || waiting.filter((job) => job.who === who).length >= mostEach)) throw busy()
      const job = { key, make, who, left: [left], at: now() }
      job.file = new Promise((done, fail) => { job.done = done; job.fail = fail })
      job.timer = setTimeout(next, waitMs + 5)
      job.timer.unref?.()
      jobs.set(key, job)
      waiting.push(job)
      next()
      return job.file
    },
  }
}
