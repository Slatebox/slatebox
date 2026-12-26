// One server at a time runs the start-up seeding (the library's built-ins, decks, infographics, slates and courses).
// MIT, runs without Meteor (scripts/startup-seed-race.test.mjs); server/startup.js is its Meteor side.
//
// Why: a rollout starts many servers at once (24 on Slatebox Cloud). Each one read "no version 4 yet", each one wrote
// version 4, and all but one failed with E11000 duplicate key. Worse, a course's slates were made by one server while
// another server's version row recorded different share ids, so the published course pointed at slates that did not
// exist (2026-12-08 rollout). Now the seeding runs under a lease row in the given collection:
//
//   { _id: name, holder, expiresAt (ms), done: { build, at, ok } }
//
// - The first server to take the lease seeds. The others don't wait: their start goes on, and the seeding is retried
//   beside it.
// - When the lease is free again, a server checks `done`. The same build seeded and every step succeeded: nothing to
//   do. Otherwise (another build, a failure, or a server that died holding the lease until it expired) it seeds
//   again, under the lease. The seeders are idempotent, so a second run finds everything as the first one left it.
// - The lease expires after ttlMs, so a server that dies holding it never stops the others for long. While it runs, the
//   holder renews it.
// - A server that was ended and started again in the same place (a container's restart: the same HOSTNAME) does not wait
//   for its own old lease: that holder's process is gone, so the lease is free (goneHere). Only where the database is the
//   server's own: a company's database may serve a second container of the same name, which this one can't see.

import { readFileSync } from 'node:fs'

const DUPLICATE_KEY = 11000

/**
 * The lease over a collection (MongoDB driver API: findOne, updateOne with upsert).
 *   holder   this server's name (pod name and process id)
 *   ttlMs    how long the lease holds without a renewal
 *   gone     (holder) => whether that server is known to have ended (goneHere)
 */
export function createStartupLease({ locks, holder, now = Date.now, ttlMs = 5 * 60_000, gone = () => false }) {
  if (!locks || !holder) throw new Error('createStartupLease needs locks and holder')

  /** Take the lease when it is free, expired, already ours, or held by `ended` (a holder that is gone). → true when this server holds it. */
  async function acquire(name, ended = null) {
    const at = now()
    try {
      // An existing row matches only when it is free or ours. Otherwise the upsert's insert meets the taken _id.
      await locks.updateOne(
        { _id: name, $or: [{ holder: null }, { expiresAt: { $lt: at } }, { holder }, ...(ended ? [{ holder: ended }] : [])] },
        { $set: { holder, expiresAt: at + ttlMs, takenAt: at } },
        { upsert: true },
      )
      return true
    } catch (error) {
      if (error?.code === DUPLICATE_KEY) return false
      throw error
    }
  }

  /** Hold it a while longer (only while it is still ours). */
  async function renew(name) {
    const at = now()
    const out = await locks.updateOne({ _id: name, holder }, { $set: { expiresAt: at + ttlMs } })
    return Boolean(out?.matchedCount)
  }

  /** Give it up and record how the run went: `done` is what the next server reads. */
  async function release(name, done) {
    await locks.updateOne({ _id: name, holder }, { $set: { holder: null, expiresAt: 0, ...(done && { done }) } })
  }

  /** The row as it stands (done, holder, expiresAt), or null. */
  const read = (name) => locks.findOne({ _id: name })

  return { acquire, renew, release, read, gone, holder, ttlMs }
}

/**
 * Whether a server like this one runs under that number. A number that is in use is not enough: after a container's
 * restart the old server's belongs to whatever started meanwhile, on Linux to a thread of the database too (kill(pid, 0)
 * finds threads). So where /proc tells, it must be a process, not a thread, started with this server's own command.
 */
export function runs(pid, { kill = (id) => process.kill(id, 0), read = (file) => readFileSync(file, 'utf8'), linux = process.platform === 'linux' } = {}) {
  try {
    kill(pid)
  } catch (error) {
    if (error?.code !== 'EPERM') return false
  }
  if (!linux) return true
  try {
    return new RegExp(`^Tgid:\\s*${pid}$`, 'm').test(read(`/proc/${pid}/status`)) && read(`/proc/${pid}/cmdline`) === read('/proc/self/cmdline')
  } catch (error) {
    return error?.code !== 'ENOENT' && error?.code !== 'ESRCH' // ended just now; anything else can't be told: it may run
  }
}

/**
 * Tells of a lease's holder (`${HOSTNAME}:${pid}`) whether it ran in this very place and has ended: the server before a
 * container's restart. Ask before taking the lease, when a holder with this server's own pid is the one before it too.
 * Without a HOSTNAME nobody can tell one place from another, so nobody is gone. Nor where the database may serve others:
 * own says it is this container's alone (the self-hosted image's bundled MongoDB; lib/configure.mjs writes the variable).
 */
export const goneHere = ({ own = process.env.SLATEBOX_OWN_DATABASE === '1', host = process.env.HOSTNAME, pid = process.pid, alive = runs } = {}) => (holder) => {
  const at = String(holder ?? '').lastIndexOf(':')
  const before = Number(String(holder).slice(at + 1))
  return own && Boolean(host) && at > 0 && String(holder).slice(0, at) === host && Number.isInteger(before) && before > 0 && (before === pid || !alive(before))
}

/**
 * What a library run is recorded under: the build, and the parts of the library this server's settings turn on. A switch
 * turned either way is then seeded at the next start, with no new build ({ starters: true } → 'sha+starters').
 */
export const seedBuild = (build, parts = {}) => [build, ...Object.keys(parts).filter((part) => parts[part])].join('+')

/**
 * Run `seed` under the lease, once per build across the servers.
 *   lease     createStartupLease()
 *   name      the lease's _id
 *   build     this server's build (a commit): a run recorded by the same build that succeeded is not repeated
 *   seed      async () => ({ ok }): ok false when a step failed (it is run again by the next server)
 *   retryMs   how often a server that lost the lease looks again
 *   giveUpMs  how long it keeps looking (past it, it logs and stops: the next start tries again)
 *   sleep, log, renewMs
 * → { ran, ok?, waited, skipped? } when it settles. `first` resolves as soon as this server knows whether it seeds now
 * (true) or not now (false); `why` resolves at the same moment with the reason, for the start-up log:
 *   'seeding'   this server took the lease and seeds before it serves
 *   'seeded'    this build already seeded successfully: nothing to do
 *   'held'      another server holds the lease: this one starts, looks again beside the start, and skips the seeding
 *               once that run is recorded as done (or seeds, if it failed or its holder died)
 *   'error'     the lease could not be read or taken (logged by the caller from `settled`)
 */
export function seedOnce({ lease, name, build, seed, retryMs = 10_000, giveUpMs = 20 * 60_000, renewMs = null, sleep = null, log = () => {}, now = Date.now }) {
  let settleWhy
  const why = new Promise((resolve) => { settleWhy = resolve })
  const first = why.then((reason) => reason === 'seeding')
  const settleFirst = (reason) => settleWhy(reason)
  const startedAt = now()
  // Between renewals. By itself this timer never keeps a process open: the seed it renews for does that.
  const pause = sleep ?? ((ms) => new Promise((resolve) => { setTimeout(resolve, ms).unref?.() }))
  const wait = sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))

  async function runHeld() {
    const every = renewMs ?? Math.max(1_000, Math.floor(lease.ttlMs / 3))
    let stop = false
    const renewing = (async () => {
      while (!stop) {
        await pause(every)
        if (!stop) await lease.renew(name).catch(() => false)
      }
    })()
    let ok = false
    try {
      const out = await seed()
      ok = out?.ok !== false
      return { ran: true, ok }
    } finally {
      stop = true
      await lease.release(name, { build, at: now(), ok, by: lease.holder }).catch((error) => log('release', error))
      // the renewal loop ends at its next wake-up; nothing waits for it
      renewing.catch(() => null)
    }
  }

  const settled = (async () => {
    let waited = false
    for (;;) {
      const row = await lease.read(name).catch(() => null)
      const ended = !waited && row?.holder && lease.gone?.(row.holder) ? row.holder : null
      const free = !row?.holder || (row.expiresAt ?? 0) < now() || Boolean(ended)
      if (free && row?.done?.build === build && row.done.ok) {
        if (!waited) settleFirst('seeded')
        return { ran: false, skipped: 'seeded', waited }
      }
      if (free && (await lease.acquire(name, ended))) {
        if (!waited) settleFirst('seeding')
        return { ...(await runHeld()), waited }
      }
      if (!waited) { waited = true; settleFirst('held') }
      if (now() - startedAt >= giveUpMs) {
        log('gave_up', null)
        return { ran: false, skipped: 'gave_up', waited }
      }
      await wait(retryMs)
    }
  })()
  settled.catch(() => settleFirst('error'))
  return { first, why, settled }
}

/**
 * This server's build, the same on every server started from one image and different for the next one. The Docker
 * build has no .git, so Meteor.gitCommitHash is undefined on Slatebox Cloud and self-host; a build keyed on the pod
 * would never match and every server would seed again, one after another. The server program's app.js (its size and
 * modified time, fixed in the image layer; rebuilt by `meteor run` on every change) names the build instead.
 *   env         SLATEBOX_BUILD, when set, wins
 *   serverDir   the server program's folder (__meteor_bootstrap__.serverDir)
 *   statSync    fs.statSync
 *   commit      Meteor.gitCommitHash, the last resort before null
 */
export function bundleBuild({ env = {}, serverDir = null, statSync = null, commit = null } = {}) {
  if (env.SLATEBOX_BUILD) return String(env.SLATEBOX_BUILD)
  if (serverDir && statSync) {
    try {
      const stat = statSync(`${serverDir}/app/app.js`)
      return `app.js:${stat.size}:${Math.round(stat.mtimeMs)}`
    } catch {
      // no app.js where Meteor keeps it: fall through
    }
  }
  return commit || null
}

/**
 * Periodic work that one server does for all of them (an hourly sweep, a daily purge): every server keeps its own
 * timer, and at each tick claims the run in the locks collection; the claim holds when nobody ran it in the last 90%
 * of the period. So a sweep runs about once per period across a rollout of any size, and a server that dies only
 * moves the next run to another server's tick. Before 2026-12-11 six sweeps ran on all 24 servers every hour.
 *
 *   locks                the start-up leases collection (updateOne with upsert)
 *   holder               this server's name
 *   setTimeout, setInterval, clearTimeout, clearInterval   the timers (Meteor's on the server)
 * → singleton(name, everyMs, fn, { firstAfterMs }) → { tick, stop }: tick() claims and runs once (→ true when this
 *   server ran it), stop() ends the timers. A failure in fn is logged and the next period runs again.
 * Row: { _id: 'singleton:<name>', lastRunAt (ms), by }.
 */
export function createSingleton({ locks, holder, now = Date.now, log = () => {}, setTimeout: later = setTimeout, setInterval: every = setInterval, clearTimeout: cancelLater = clearTimeout, clearInterval: cancelEvery = clearInterval }) {
  if (!locks || !holder) throw new Error('createSingleton needs locks and holder')

  async function claim(name, everyMs) {
    const at = now()
    const gap = Math.floor(everyMs * 0.9)
    try {
      // matches only a row whose last run is old enough; otherwise the upsert's insert meets the taken _id
      await locks.updateOne(
        { _id: `singleton:${name}`, $or: [{ lastRunAt: { $lt: at - gap } }, { lastRunAt: null }] },
        { $set: { lastRunAt: at, by: holder } },
        { upsert: true },
      )
      return true
    } catch (error) {
      if (error?.code === DUPLICATE_KEY) return false
      throw error
    }
  }

  function singleton(name, everyMs, fn, { firstAfterMs = null } = {}) {
    if (!name || !(everyMs > 0) || typeof fn !== 'function') throw new Error('singleton needs a name, a period and a function')
    let running = false
    async function tick() {
      if (running) return false
      running = true
      try {
        if (!(await claim(name, everyMs))) return false
        await fn()
        return true
      } catch (error) {
        log(name, error)
        return false
      } finally {
        running = false
      }
    }
    const first = firstAfterMs != null ? later(tick, firstAfterMs) : null
    const timer = every(tick, everyMs)
    return { tick, stop: () => { if (first) cancelLater(first); cancelEvery(timer) } }
  }

  return { singleton, claim }
}
