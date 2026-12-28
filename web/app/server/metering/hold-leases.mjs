// Which holds belong to a request that is still running (2026-12-21). A request's hold is added to counters it shares
// with other people (Cloud's day, a network address's day, the month), so when a server stopped in the middle of one,
// nothing said which part of the held money was the dead request's: the shared row was cleared only after 15 minutes
// without a new hold, and on a busy day that moment never came. Sixteen infographics cut off by a restart could keep
// every guest waiting for hours.
//
// Now each free agent request writes down what it holds and on which rows (one document in meterHolds, its lease). The
// server running it marks its leases every BEAT_MS, whatever the request is waiting for. A lease nobody marked for
// QUIET_MS belongs to a server that is gone: the call tick takes the lease away and gives its money back to the rows.
//
// Every step errs toward holding too much, never too little: a lease is written after its rows are held, shrinks before
// they do, and is removed before they are given back. Each removal is one atomic delete, so a hold is given back once,
// by its request or by the tick. A request that finds its lease gone (its server was frozen for minutes) no longer holds
// anything: it takes nothing off the rows and stops (hold.freed). A lease whose write was not answered (a dropped connection, a
// failover) may be there all the same, and is never taken for missing (open).
//
// The use of the day the request took goes back with the money where nobody had been shown anything of it when its server
// stopped: a request that gives its whole result or nothing (context.mjs allOrNothing), or one that shows its work as it
// goes and had not begun to (untilShown). Such a lease names the use (`use`) until something is there (useStays).
//
// coll: gives the raw MongoDB collection, or anything with the same few methods (scripts/meter-hold-leases.test.mjs).
export const BEAT_MS = 30_000
export const QUIET_MS = 3 * 60_000

const docOf = (out) => (out && Object.hasOwn(out, 'ok') && Object.hasOwn(out, 'value') ? out.value : out) || null

export function createHoldLeases({ coll, newId, now = Date.now }) {
  // the leases of the requests this server is running: id → hold
  const live = new Map()
  const lost = (id, hold = live.get(id)) => {
    live.delete(id)
    if (hold) hold.freed = true
  }
  return {
    live,
    /**
     * Writes the lease of a hold just taken. When that is not answered, nobody knows whether it is there: it is emptied by
     * its id, which leaves nothing to give back whichever write arrives first, and the hold goes on without one, cleared as
     * before. When that is not answered either the hold keeps the id: its request gives the money back only if it finds the
     * lease and takes it away (close), and otherwise the money stays held until the older clearing.
     */
    async open(hold) {
      const _id = newId()
      const lease = { keys: hold.keys, guestShare: hold.guestShare === true, leftMicros: hold.leftMicros, use: hold.comesBack === true && hold.counted ? hold.field : null, at: now() }
      const failed = (error) => { console.error('[meter] a hold could not be written down', error.message); return false }
      if (!await coll().insertOne({ _id, ...lease }).then(() => true, failed)
        && await coll().updateOne({ _id }, { $set: { ...lease, leftMicros: 0, use: null } }, { upsert: true }).then(() => true, failed)) return
      hold.leaseId = _id
      hold.useOnLease = lease.use !== null
      live.set(_id, hold)
    },
    /** A request that took no use at its start has taken one (agent-allowance.mjs countAgentUse). */
    async useTaken(hold) {
      if (!hold.leaseId || hold.comesBack !== true || hold.useOnLease) return
      // (on the lease or not, nobody knows after an error: then only the lease gives it back)
      hold.useOnLease = true
      await coll().updateOne({ _id: hold.leaseId }, { $set: { use: hold.field } })
    },
    /** Something of the request is there for the person: its use stays taken, whatever becomes of this server. */
    async useStays(hold) {
      if (!hold.leaseId || hold.comesBack !== true) return
      hold.comesBack = false
      if (!hold.useOnLease) return
      const { matchedCount } = await coll().updateOne({ _id: hold.leaseId }, { $set: { use: null } })
      if (matchedCount) hold.useOnLease = false
      else lost(hold.leaseId, hold)
    },
    /** The hold grew (negative) or shrank by micros. → false when its lease is gone: the hold was given back already. */
    async take(hold, micros) {
      if (!hold.leaseId) return true
      const { matchedCount } = await coll().updateOne({ _id: hold.leaseId }, { $inc: { leftMicros: -micros }, $set: { at: now() } })
      if (!matchedCount) lost(hold.leaseId, hold)
      return matchedCount > 0
    },
    /**
     * The request ended. → false when its lease is gone, so there is nothing left to give back. When the delete is not
     * answered it throws, and this server stops marking the lease, so the call tick finds it quiet and gives it back.
     */
    async close(hold) {
      if (!hold.leaseId) return true
      const { leaseId } = hold
      const { deletedCount } = await coll().deleteOne({ _id: leaseId }).catch((error) => { live.delete(leaseId); throw error })
      if (deletedCount) live.delete(leaseId)
      else lost(leaseId, hold)
      return deletedCount > 0
    },
    /** Marks this server's running requests as running. */
    async beat() {
      const ids = [...live.keys()]
      if (!ids.length) return
      const { matchedCount } = await coll().updateMany({ _id: { $in: ids } }, { $set: { at: now() } })
      if (matchedCount >= ids.length) return
      const kept = new Set((await coll().find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray()).map((row) => row._id))
      for (const id of ids) if (!kept.has(id)) lost(id)
    },
    /** Takes away one lease no server has marked for QUIET_MS. → the lease, or null when there is none. */
    async takeDead() {
      return docOf(await coll().findOneAndDelete({ at: { $lt: now() - QUIET_MS } }))
    },
    /** The rows that running requests hold money on. */
    async rows() {
      const open = await coll().find({}, { projection: { keys: 1 } }).toArray()
      return [...new Set(open.flatMap((row) => Object.values(row.keys || {})))]
    },
  }
}

/** Gives back what requests whose server is gone still held, and the use of the day of one that had shown nothing. giveBack(lease): takes it off the rows. → how many */
export async function sweepDeadHolds(leases, giveBack, { most = 1000 } = {}) {
  let n = 0
  while (n < most) {
    const dead = await leases.takeDead()
    if (!dead) break
    n += 1
    if (dead.leftMicros > 0 || dead.use) await giveBack(dead)
  }
  return n
}
