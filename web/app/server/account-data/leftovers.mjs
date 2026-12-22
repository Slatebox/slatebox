// An account deleted with parts of it left behind: a database write failed part way (private-rows.mjs, guests.mjs, a
// listener of removal-hooks.mjs, the queue of its uploads). A marker says so, in accountLeftovers: the account's id and
// the names of the parts left ({ _id, parts, since }), never a name, an address or anything they made. Deleted slates
// whose listeners failed are written down the same way, by their ids only ({ _id: 'slates:<id>', parts, slateIds }), and
// a deleted team's by its id ({ _id: 'team:<id>' }). The roster's daily job (roster/meteor.js) finishes each marker whose
// account is gone; while the account is still there, the delete that is under way finishes it (a roster student's is kept
// until it has: roster/student-removal.mjs). The marker goes once nothing is left.
export const SLATES = 'slates:'
export const TEAM = 'team:'
export const SLATES_PART = 'slatesRemoved'
export const TEAM_PART = 'teamRemoved'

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

  /** Deleted slates whose listeners did not all finish: one marker for them, by their ids. */
  async function slatesLeft(ids) {
    const slateIds = (ids || []).filter((id) => typeof id === 'string' && id)
    if (!slateIds.length) return
    await rows.updateOne({ _id: `${SLATES}${slateIds[0]}` }, { $addToSet: { parts: SLATES_PART, slateIds: { $each: slateIds } }, $setOnInsert: { since: new Date() } }, { upsert: true })
  }

  /** A deleted team whose listeners did not all finish. */
  async function teamLeft(orgId) {
    await rows.updateOne({ _id: `${TEAM}${orgId}` }, { $addToSet: { parts: TEAM_PART }, $setOnInsert: { since: new Date() } }, { upsert: true })
  }

  /** The parts of an account still left: [] when there is no marker. */
  async function partsOf(userId) {
    return (await rows.findOne({ _id: userId }))?.parts || []
  }

  /**
   * The markers of accounts that are gone (and of slates and teams), the one tried longest ago first (never tried: first
   * of all), each run again by finish(id, parts, marker) (which settles them); one that fails waits for the next run, and
   * the ones behind it come first then, so markers that cannot finish never hold the others up. → how many were run.
   */
  async function finishGone({ accountExists, finish, log = console, limit = 100, now = () => new Date() }) {
    let ran = 0
    for (const marker of await rows.find({}, { sort: { tried: 1, since: 1 }, limit }).toArray()) {
      const { _id, parts = [] } = marker
      await rows.updateOne({ _id }, { $set: { tried: now() } })
      if (!_id.startsWith(SLATES) && !_id.startsWith(TEAM) && (await accountExists(_id))) continue
      try {
        if (parts.length) await finish(_id, parts, marker)
        else await rows.deleteOne({ _id, parts: { $size: 0 } })
        ran += 1
      } catch (error) {
        log.warn('[account-data] what is left of an account was not finished; the next run tries again', error?.message)
      }
    }
    return ran
  }

  return { settle, slatesLeft, teamLeft, partsOf, finishGone }
}
