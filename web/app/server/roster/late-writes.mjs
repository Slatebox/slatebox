// A student's account is deleted while another server's work on the same roster has ended, or lost its hold (hold.mjs).
// One write of it may have been on its way still, and land after the account went. So each deleted account is written down
// by its id alone (rosterDeletedAccounts: { _id, connectionId, at }), and the roster's hourly job removes whatever stands
// under that id once more, when no such write can come any more. Then the id goes too.

// a closed account's row (same-after-all.mjs LEFT); its student's own row is a delete's to finish
const CLOSED = { externalId: { $gte: 'left:', $lt: 'left;' } }

/** Longer than a connection to the database is tried on by any system (about 16 minutes), and one more try after it. */
export const LATE_MS = 30 * 60_000
/** Accounts one run takes: a whole school's go over several. */
const PER_RUN = 2000

// collection(): rosterDeletedAccounts; removeAgain(userId): everything kept for an account, and the account if it is there
// (student-removal.mjs)
export function createLateWrites({ collection, users, identities, removeAgain, now, log }) {
  /** Before a delete starts, so that one which stops half way is written down too. */
  const note = async (connection, ids) => {
    for (const _id of ids.filter(Boolean)) await collection().updateOne({ _id }, { $set: { connectionId: connection._id, at: new Date(now()) } }, { upsert: true })
  }
  /** An account that was not deleted after all. */
  const forget = (_id) => collection().deleteOne({ _id })

  // an account that is there: its delete stopped and is pressed again ('wait'), or it was let back ('living'), or it came to
  // be after its student was deleted, which nobody's row says
  async function stands(userId) {
    const user = await users.findOne({ _id: userId }, { projection: { 'classroom.deletingAt': 1 } })
    if (!user) return 'gone'
    if (user.classroom?.deletingAt) return 'wait'
    return (await identities.findOne({ userId, tombstone: { $ne: true }, joined: { $exists: false } }, { projection: { _id: 1 } })) ? 'living' : 'late'
  }

  /** → how many could not be finished now; the next run tries them again. */
  async function finish() {
    let failed = 0
    const due = await collection().find({ at: { $lte: new Date(now() - LATE_MS) } }, { sort: { at: 1 }, limit: PER_RUN }).toArray()
    for (const { _id } of due) {
      try {
        const how = await stands(_id)
        if (how === 'wait') { await collection().updateOne({ _id }, { $set: { at: new Date(now()) } }); continue }
        if (how !== 'living') {
          await identities.deleteMany({ userId: _id, ...CLOSED })
          await removeAgain(_id)
        }
        await forget(_id)
      } catch (error) {
        failed += 1
        log?.(`could not look once more after a deleted account: ${error?.message || error}`)
        // behind the others, so one that never ends holds nobody up
        await collection().updateOne({ _id }, { $set: { at: new Date(now()) } }).catch(() => {})
      }
    }
    return failed
  }

  return { note, forget, finish }
}
