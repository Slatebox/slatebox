// The regular pass: every half minute, on every server, one batched question for every feed open on a slate (comments,
// chat, agent runs, transcripts, live edits, presence, suggestions, boards), in case the notice of a change never reached
// this server. A change to a slate's sharing, a project, a team, a roster or a class marks the slates it touches
// (sharingRevision), and the open feeds of those slates ask again at once (slate-marks.mjs); this pass finds a change whose
// notice was lost.
//
// What each feed's access rests on is read for all of them together, once for a person on a slate however many feeds they
// have there (common/relay-seat-prints.mjs, the roster's rows included); a feed whose print changed is asked again (its
// own check, which reads afresh). A quiet pass is one read a collection for every few hundred of them.
// A new feed's print is read in a small batch as it opens. It is asked again then only when its slate changed since it
// opened (the slate's sharingRevision in the print is not the one it opened with), so a change between the opening and that
// first read is caught, and a minute with many openings rechecks none of the others.
//
// deps: { prints (createSeatPrints), now, everyMs, gather() → resolves when the feeds opening together are in, within (how
//   long one read or one check is waited for, in ms), onError(error) }.

const AT_ONCE = 8
const READ_TOGETHER = 250

/** The slate's sharingRevision a print was made with (common/relay-seat-prints.mjs), or undefined. */
export function revisionIn(print) {
  try { return JSON.parse(JSON.parse(print)[0])[0]?.sharingRevision } catch { return undefined }
}

async function eachOf(list, limit, fn) {
  const queue = [...list]
  await Promise.all(Array.from({ length: Math.min(limit, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift())
  }))
}

export function createRegularPass({ prints, now = () => Date.now(), everyMs = 30_000, gather = () => Promise.resolve(), within = 20_000, onError = () => {} }) {
  const watched = new Set()
  const others = new Set()
  let last = now()
  let looking = false
  let pending = []
  let flushing = null

  // what never answers holds up neither the rest of the pass nor the next one
  async function soon(promise) {
    let timer
    const late = new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('no answer in time')), within); timer.unref?.() })
    try { return await Promise.race([promise, late]) } finally { clearTimeout(timer) }
  }

  // same: what its access rests on reads as it did, and it is asked for a reason of its own (every)
  async function ask(one, same = false) {
    if (!watched.has(one)) return
    try { await soon(one.check(same)) } catch { /* the feed's own check ends it on any doubt */ }
  }

  /** Each feed's print: read once for a person on a slate. */
  async function read(list) {
    const alike = new Map()
    for (const one of list) {
      const key = JSON.stringify([one.slateId, one.ask.userId, one.ask.login, one.ask.tokenId])
      if (!alike.has(key)) alike.set(key, [])
      alike.get(key).push(one)
    }
    const groups = [...alike.values()]
    const found = new Map()
    for (let at = 0; at < groups.length; at += READ_TOGETHER) {
      const some = groups.slice(at, at + READ_TOGETHER)
      const read = await soon(prints(some.map(([first]) => first))) // eslint-disable-line no-await-in-loop
      for (const group of some) for (const one of group) found.set(one, read.get(group[0]) ?? null)
    }
    return found
  }

  /** The prints of the feeds that just opened, read together, and each asked once where its slate moved on. */
  function flush() {
    if (!flushing) {
      flushing = (async () => {
        await gather()
        const batch = pending.filter((one) => watched.has(one))
        pending = []
        if (!batch.length) return
        let found = null
        try {
          found = await read(batch)
          for (const one of batch) one.print = found.get(one)
        } catch { /* not read: each is asked now, and read at the next pass */ }
        await eachOf(found ? batch.filter((one) => one.print === null || revisionIn(one.print) !== one.opened) : batch, AT_ONCE, ask)
      })().finally(() => { flushing = null; if (pending.length) flush() })
    }
    return flushing
  }

  async function pass() {
    const all = [...watched]
    if (!all.length) return 0
    const found = await read(all)
    // one whose first read failed (print undefined) is asked once: nothing it opened with is known
    const changed = all.filter((one) => one.every() || one.print === undefined || found.get(one) !== one.print)
    const same = new Set(changed.filter((one) => one.print !== undefined && found.get(one) === one.print))
    for (const one of all) one.print = found.get(one)
    await eachOf(changed, AT_ONCE, (one) => ask(one, same.has(one)))
    return changed.length
  }

  return {
    /**
     * Watches one open feed: { slate (with _id and sharingRevision as it was read), userId: who reads it, login, tokenId,
     * every() → whether this pass asks it whatever its print says } and its check(same: whether its print says the same). → a function that stops watching it.
     */
    async add({ slate, userId = null, login = null, tokenId = null, every = () => false }, check) {
      if (!slate?._id || typeof check !== 'function') return () => {}
      const one = { slateId: slate._id, ask: { userId, login, tokenId }, check, every, print: undefined, opened: slate.sharingRevision }
      watched.add(one)
      pending.push(one)
      const stop = () => { watched.delete(one) }
      await flush()
      return stop
    },
    /** Another check of this server's, run with every pass: fn() → anything. → a function that takes it out. */
    also(fn) {
      others.add(fn)
      return () => { others.delete(fn) }
    },
    /** The pass, at most once every everyMs: → how many feeds were asked again. One that could not read is tried at the next call. */
    async look() {
      if (looking || now() - last < everyMs) return 0
      const before = last
      last = now()
      looking = true
      try {
        const [asked] = await Promise.all([
          pass().catch((error) => { last = before; onError(error); return 0 }),
          ...[...others].map((fn) => soon((async () => fn())()).catch(onError)),
        ])
        return asked
      } finally { looking = false }
    },
    size: () => watched.size,
    stop() { watched.clear(); others.clear(); pending = [] },
  }
}
