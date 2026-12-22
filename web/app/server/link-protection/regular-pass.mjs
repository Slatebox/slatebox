// The regular pass: once a minute, on every server, one batched question for every subscription open on a school's
// slates (comments, chat, agent runs, transcripts: live-recheck.mjs), in case the notice of a change never reached this
// server. A roster, membership or class change marks the slates it touches (sharingRevision), and every server's open
// subscriptions ask again at once (live-recheck.mjs observe); this pass is what finds a change whose mark was lost.
//
// Only slates of a class (its project) or of a student account are watched: whether a slate is one is asked once, when it
// is first opened here, and kept for the slate where it is and whose it is, so an ordinary or a popular public slate costs one lookup and nothing
// after. What each watched subscription's access rests on is read for all of them at once (common/relay-seat-prints.mjs,
// the roster's rows included); a subscription whose print changed is asked again (its check, which reads afresh:
// roster/staff-reach.mjs keeps nothing between questions). A quiet minute is one read a collection, whatever the number.
// A new subscription's print is read in a small batch as it opens. It is asked again then only when its slate changed
// since it opened (the slate's sharingRevision in the print is not the one it opened with), so a change between the
// opening and that first read is caught, and a minute with many openings rechecks none of the others.
//
// deps: { prints (createSeatPrints), projects, users (raw collections), now, everyMs }.

const KEPT_SLATES = 20_000
const AT_ONCE = 8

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

export function createRegularPass({ prints, projects, users, now = Date.now, everyMs = 60_000 }) {
  const watched = new Set()
  const schoolSlate = new Map()
  let last = now()
  let pending = []
  let flushing = null

  /**
   * Whether this slate is a class's or a student account's: asked once for a slate where it is and whose it is (a slate
   * moved into a class's project, or given to someone else, is asked again when next opened).
   */
  async function isSchool(slate) {
    const key = `${slate._id}\u0000${slate.projectId || ''}\u0000${slate.userId || ''}`
    if (schoolSlate.has(key)) return schoolSlate.get(key)
    let yes = false
    if (slate.projectId) {
      const folder = await projects.findOne({ _id: slate.projectId }, { projection: { rootId: 1, roster: 1 } })
      const drive = folder && folder.rootId && folder.rootId !== folder._id ? await projects.findOne({ _id: folder.rootId }, { projection: { roster: 1 } }) : folder
      yes = Boolean(drive?.roster?.classId)
    }
    if (!yes && slate.userId) yes = (await users.findOne({ _id: slate.userId }, { projection: { 'classroom.student': 1 } }))?.classroom?.student === true
    if (schoolSlate.size >= KEPT_SLATES) schoolSlate.clear()
    schoolSlate.set(key, yes)
    return yes
  }

  async function ask(one) {
    if (!watched.has(one)) return
    try { await one.check() } catch { /* the subscription's own check stops it on any doubt */ }
  }

  /** The prints of the subscriptions that just opened, read together, and each asked once. */
  function flush() {
    if (!flushing) {
      flushing = (async () => {
        await Promise.resolve()
        const batch = pending
        pending = []
        if (!batch.length) return
        let found = null
        try {
          found = await prints(batch)
          for (const one of batch) one.print = found.get(one) ?? null
        } catch { /* not read: each is asked now, and read at the next pass */ }
        const changed = found ? batch.filter((one) => one.print === null || one.opened === undefined || revisionIn(one.print) !== one.opened) : batch
        await eachOf(changed, AT_ONCE, ask)
      })().finally(() => { flushing = null; if (pending.length) flush() })
    }
    return flushing
  }

  return {
    /**
     * Watches one open subscription: { slate (with _id, userId, projectId), userId: who reads it, login, tokenId } and its
     * check (live-recheck.mjs watchSlateAccess's). → a function that stops watching it.
     */
    async add({ slate, userId = null, login = null, tokenId = null }, check) {
      if (!slate?._id || typeof check !== 'function') return () => {}
      if (!(await isSchool(slate))) return () => {}
      const one = { slateId: slate._id, ask: { userId, login, tokenId }, check, print: undefined, opened: slate.sharingRevision }
      watched.add(one)
      pending.push(one)
      await flush()
      return () => { watched.delete(one) }
    },
    /** The pass, at most once every everyMs: → how many subscriptions were asked again. */
    async look() {
      if (now() - last < everyMs) return 0
      last = now()
      // one whose first read failed (print undefined) is read now and asked once: nothing it opened with is known
      const all = [...watched]
      if (!all.length) return 0
      let found
      try { found = await prints(all) } catch { return 0 }
      const changed = all.filter((one) => one.print === undefined || found.get(one) !== one.print)
      for (const one of changed) one.print = found.get(one)
      await eachOf(changed, AT_ONCE, ask)
      return changed.length
    },
    size: () => watched.size,
    stop() { watched.clear(); pending = [] },
  }
}
