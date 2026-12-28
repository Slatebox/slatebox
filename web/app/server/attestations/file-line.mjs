// The line that certificate files (PDFs, pictures) are drawn in. A class downloads its certificates together, from one
// address: so many drawings at once would keep the server from everybody else, and refusing them would leave pupils with
// an error page. So a few are drawn at a time, the others wait their turn and get their file, and what was made is kept a
// short while, so the same file is not drawn twice. Addresses take turns: one with fifty files waiting is not ahead of the next.
// Kept files are keyed by all that stands on them (routes.mjs), and each ask reads the record first: a revoked or erased
// certificate is never given out of here, and leaves memory within keepMs. PDFs have a shelf of their own: a picture is ten
// times their size, and a few dozen pushed every PDF out, to be drawn again. Each address has so many files newly drawn a
// minute, above what a class needs: somebody who knows many certificates cannot keep the server drawing.

const sizeOf = (file) => file?.length ?? 0
const busy = () => Object.assign(new Error('Too many files are being made right now. Try again shortly.'), { code: 'busy' })
const gone = () => Object.assign(new Error('Nobody waits for this file any more.'), { code: 'gone' })
const withdrawn = () => Object.assign(new Error('This file may no longer be given out.'), { code: 'withdrawn' })
const changed = () => Object.assign(new Error('What stands on this file has changed. Ask again.'), { code: 'changed' })
const often = () => Object.assign(new Error('This address has had many files made. Try again in a minute.'), { code: 'often' })
const pause = (ms) => new Promise((done) => { setTimeout(done, ms) })

/**
 * atOnce: how many are drawn at a time; most: how many may wait, mostEach: of one address; waitMs: how long, at most;
 * pauseMs: between two asks of a renderer that says busy; keepBytes, keepPdfBytes, keepMs: what is kept, of pictures and of PDFs;
 * newEach, newPdfsEach: how many of each are drawn for one address in a minute (forty people, both papers and the share card: 121 and 80).
 * → { get(key, make, { who, left, still, pdf }) → the file } : who: whose turn it is (an address); left(): whether the one who asked
 * has gone; still(): whether a file that had to be drawn may be given now (its record was read before the wait): true, false (never
 * again) or 'changed' (not this one, a new ask has the new one). Fails with the code 'busy' (too many wait, or too long), 'often' (the
 * address had its new files for this minute), 'gone', 'withdrawn' or 'changed', or as make does.
 */
export function createFileLine({ atOnce = 3, most = 400, mostEach = 200, waitMs = 40_000, pauseMs = 400, keepBytes = 48 * 1024 * 1024, keepPdfBytes = 16 * 1024 * 1024, newEach = 130, newPdfsEach = 90, keepMs = 10 * 60_000, now = () => Date.now() } = {}) {
  const shelfOf = (room, most) => ({ kept: new Map(), bytes: 0, room, most, fresh: new Map() }) // kept: key → { file, at }, the oldest first; fresh: address → { made, until }
  const pictures = shelfOf(keepBytes, newEach), pdfs = shelfOf(keepPdfBytes, newPdfsEach)
  const jobs = new Map() // key → the job drawn or waited for
  const waiting = []
  const lastTurn = new Map() // address → its last turn, while it has somebody waiting
  let drawing = 0
  let turn = 0

  const drop = (shelf, key) => { shelf.bytes -= sizeOf(shelf.kept.get(key)?.file); shelf.kept.delete(key) }
  function tidy() {
    const old = now() - keepMs
    for (const shelf of [pictures, pdfs]) { // eslint-disable-line no-restricted-syntax
      for (const [key, entry] of shelf.kept) { // eslint-disable-line no-restricted-syntax
        if (entry.at > old) break
        drop(shelf, key)
      }
    }
  }
  function keep(shelf, key, file) {
    if (sizeOf(file) > shelf.room) return
    if (shelf.kept.has(key)) drop(shelf, key)
    shelf.kept.set(key, { file, at: now() })
    shelf.bytes += sizeOf(file)
    while (shelf.bytes > shelf.room) drop(shelf, shelf.kept.keys().next().value)
  }
  // what this address has had drawn this minute. Counted when a drawing begins: an ask broken off before that takes nothing from its neighbours
  function minuteOf({ fresh }, who) {
    let row = fresh.get(who)
    if (!row || row.until < now()) {
      fresh.delete(who)
      while (fresh.size >= 20000) fresh.delete(fresh.keys().next().value)
      row = { made: 0, until: now() + 60_000 }
      fresh.set(who, row)
    }
    return row
  }
  const left = (job) => job.left.every((has) => has())
  // one more file for this address: whether it may have it this minute, with those that wait for it already
  const mayDraw = (shelf, who) => !who || minuteOf(shelf, who).made + waiting.filter((job) => job.who === who && job.shelf === shelf && !left(job)).length < shelf.most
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
      const nobody = left(job)
      if (!nobody && !tooLate(job)) continue // eslint-disable-line no-continue
      waiting.splice(i, 1)
      settle(job, 'fail', nobody ? gone() : busy())
    }
    while (drawing < atOnce && waiting.length) {
      let at = 0
      for (let i = 1; i < waiting.length; i++) if ((lastTurn.get(waiting[i].who) ?? 0) < (lastTurn.get(waiting[at].who) ?? 0)) at = i
      const [job] = waiting.splice(at, 1)
      if (job.who) minuteOf(job.shelf, job.who).made += 1
      turn += 1
      lastTurn.set(job.who, turn)
      drawing += 1
      draw(job).then((file) => { keep(job.shelf, job.key, file); settle(job, 'done', file) }, (error) => settle(job, 'fail', error)).finally(() => { drawing -= 1; next() })
    }
    if (!waiting.length && !drawing) lastTurn.clear()
  }

  const given = async (job, still) => {
    const file = await job.file
    const may = still ? await still() : true
    if (may === 'changed') throw changed()
    if (!may) throw withdrawn()
    return file
  }

  return {
    async get(key, make, { who = '', left: has = () => false, still = null, pdf = false } = {}) {
      tidy()
      const shelf = pdf ? pdfs : pictures
      if (shelf.kept.has(key)) return shelf.kept.get(key).file
      const same = jobs.get(key)
      if (same) { same.left.push(has); return given(same, still) }
      if (drawing >= atOnce && (waiting.length >= most || waiting.filter((job) => job.who === who).length >= mostEach)) throw busy()
      if (!mayDraw(shelf, who)) throw often()
      const job = { key, shelf, make, who, left: [has], at: now() }
      job.file = new Promise((done, fail) => { job.done = done; job.fail = fail })
      job.timer = setTimeout(next, waitMs + 5)
      job.timer.unref?.()
      jobs.set(key, job)
      waiting.push(job)
      next()
      return given(job, still)
    },
  }
}
