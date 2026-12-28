// The addresses given to new-slate pages that were just opened: { _id: shareId, userId, at }, ids and a time only. `opened`
// is the raw collection. Losing a row, or failing to write one, only ever makes its slate show. No Meteor
// (scripts/only-opened.test.mjs).

/** The most rows one person has: opening pages in a loop drops the oldest, whose slates then show. */
export const MOST_OPENED = 200

export function createOpenedRows({ opened, most = MOST_OPENED, now = () => new Date(), log = console }) {
  const failed = (error) => log.error('[slates] opened', error?.message)
  return {
    /** Remembers an address. Never throws: /new opens whatever happens here. */
    async mark(shareId, userId) {
      try {
        await opened.insertOne({ _id: shareId, userId, at: now() })
        const old = await opened.find({ userId }, { projection: { _id: 1 } }).sort({ at: -1 }).skip(most).toArray()
        if (old.length) await opened.deleteMany({ _id: { $in: old.map((row) => row._id) } })
      } catch (error) { failed(error) }
    },
    /** Slates ({ shareId }) that show from now on: copied, given a call or a presentation, or put in the trash (one that comes back shows). */
    async forgetSlates(rows) {
      const ids = (Array.isArray(rows) ? rows : [rows]).map((row) => row?.shareId).filter((id) => typeof id === 'string' && id)
      if (!ids.length) return
      // one by one, which the driver tries again by itself through a failover (it never does a deleteMany), and once more
      // here: a row left behind keeps its slate out of the list
      const remove = () => opened.bulkWrite(ids.map((_id) => ({ deleteOne: { filter: { _id } } })), { ordered: false })
      await remove().catch(remove).catch(failed)
    },
    /** Its person said something to the agent on it: it shows from now on. → whether that is so (if not, the page tells again). */
    async workedOn(shareId, userId) {
      const remove = () => opened.deleteOne({ _id: shareId, userId })
      return remove().catch(remove).then(() => true, (error) => { failed(error); return false })
    },
    /** The account is deleted. */
    forgetPerson: (userId) => opened.deleteMany({ userId }),
    /** A guest's slates went to their account (guest-handover.js, pro.js): so do these. → how many */
    handOver: async (fromId, toId) => (await opened.updateMany({ userId: fromId }, { $set: { userId: toId } })).modifiedCount,
  }
}
