// An account deleted with parts of it left behind: a database write failed part way (private-rows.mjs, guests.mjs). A
// marker says so, in accountLeftovers: the account's id and the names of the parts left ({ _id, parts, since }), never a
// name, an address or anything they made. The roster's daily job (roster/meteor.js) finishes each marker whose account is
// gone; while the account is still there, the delete that is under way finishes it (a roster student's is kept until it
// has: roster/student-removal.mjs). The marker goes once nothing is left.

/** rows: the accountLeftovers collection (the driver's). */
export function createLeftovers({ rows }) {
  /**
   * One run of the parts named in done ({ name: true when it is done, false when it is left }): the parts left are
   * added, the parts done taken off, and the marker goes when it names none.
   */
  async function settle(userId, done) {
    const left = Object.keys(done).filter((name) => !done[name])
    const finished = Object.keys(done).filter((name) => done[name])
    if (left.length) await rows.updateOne({ _id: userId }, { $addToSet: { parts: { $each: left } }, $setOnInsert: { since: new Date() } }, { upsert: true })
    // nothing was left before: no write
    else if (!(await rows.findOne({ _id: userId }, { projection: { _id: 1 } }))) return
    if (finished.length) await rows.updateOne({ _id: userId }, { $pull: { parts: { $in: finished } } })
    await rows.deleteOne({ _id: userId, parts: { $size: 0 } })
  }

  /** The parts of an account still left: [] when there is no marker. */
  async function partsOf(userId) {
    return (await rows.findOne({ _id: userId }))?.parts || []
  }

  /**
   * The markers of accounts that are gone, oldest first, each run again by finish(userId, parts) (which settles them);
   * one that fails waits for the next run. → how many were run.
   */
  async function finishGone({ accountExists, finish, log = console, limit = 100 }) {
    let ran = 0
    for (const { _id, parts = [] } of await rows.find({}, { sort: { since: 1 }, limit }).toArray()) {
      if (await accountExists(_id)) continue
      try {
        if (parts.length) await finish(_id, parts)
        else await rows.deleteOne({ _id, parts: { $size: 0 } })
        ran += 1
      } catch (error) {
        log.warn('[account-data] what is left of an account was not finished; the next run tries again', error?.message)
      }
    }
    return ran
  }

  return { settle, partsOf, finishGone }
}
