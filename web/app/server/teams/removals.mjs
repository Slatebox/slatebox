/* eslint-disable no-underscore-dangle */
// The record of someone's removal from a team: who, by whom, to whom their work there went, and the ids of exactly those
// slates and projects (never a name or a title). Written before anything moves, so a removal that stopped has all of it and
// the next run goes on with the same one (finish-leaving.mjs, by itself). Gone 30 days after the removal, whether it finished or not (indexes/sweeps.mjs).
// Runs without Meteor (scripts/hand-over-work.test.mjs).
const DAY_MS = 86400_000
export const REMOVAL_KEPT_DAYS = 30

/** collection: teamRemovals (driver collection); newId() → string; now() → ms */
export function createRemovals({ collection, newId, now = Date.now }) {
  /** One that stopped before its end, or null. since: when they joined the team; one from before that was of another membership. */
  const open = (orgId, from, since) => collection.findOne({ orgId, from, doneAt: null, ...(since && { at: { $gte: since } }) })
  return Object.freeze({
    open,
    async begin({ orgId, from, to, by, since }) {
      const stopped = await open(orgId, from, since)
      if (stopped?.to === to) return stopped
      const at = now()
      const row = { _id: newId(), orgId, from, to, by, at: stopped?.at || new Date(at), slateIds: [], projectIds: [], doneAt: null, expiresAt: new Date(at + REMOVAL_KEPT_DAYS * DAY_MS) }
      await collection.insertOne(row)
      // the team got another owner in between: what went before stays in the first record, and this one goes on
      if (stopped) await collection.updateOne({ _id: stopped._id }, { $set: { doneAt: new Date(at) } })
      return row
    },
    note: (_id, { slateIds, projectIds }) => collection.updateOne({ _id }, { $addToSet: { slateIds: { $each: slateIds }, projectIds: { $each: projectIds } } }),
    /** The ones that began before this time and never came to their end, tried again fewer than `most` times, the oldest first. */
    unfinished: (before, most) => collection.find({ doneAt: null, at: { $lt: before }, tries: { $not: { $gte: most } } }, { sort: { at: 1 }, limit: 100 }).toArray(),
    tried: (_id) => collection.updateOne({ _id }, { $inc: { tries: 1 } }),
    finish: (_id) => collection.updateOne({ _id }, { $set: { doneAt: new Date(now()) } }),
  })
}
