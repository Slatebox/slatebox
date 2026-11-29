// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Slatebox Live's records, as MongoDB driver collections (meteor.js passes each Mongo collection's
// rawCollection(); tests pass scripts/fakes/mongo-memory.mjs). Never published: every read goes
// through an action.
//   usage   LiveUsage   listening counters (allowance.mjs): one document per key
//             live:user:<userId>:<month>   a Pro person's minutes (milli), and a Business member's
//                                          own share of the team's (pooledMilli, shown, never capped)
//             live:org:<teamId>:<month>    a Business team's pooled minutes (milli)
//             live:global:<day>            what Live cost Slatebox Cloud that day (micros)
//           Minutes are kept in thousandths (milli), so an after-call import's quarter minute adds up
//           exactly. Each counter expires 400 days after it was made.
// The administrator's overrides live in SystemSettings under _id 'live' (config.mjs STORED_KEYS).

export const LIVE_COLLECTIONS = Object.freeze({ usage: 'liveUsage' })
export const LIVE_SETTINGS_ID = 'live'
export const USAGE_KEEP_DAYS = 400

const isDuplicate = (error) => error?.code === 11000 || /E11000/.test(String(error?.message || ''))

/**
 * The counters' io (allowance.mjs), over the usage collection:
 *   get(key) → doc | null
 *   incIf(key, inc, { field, max }, now) → boolean   one conditional update: inc only while doc[field]
 *                                                    (missing as 0) is at most max
 *   add(key, fields, now)                            an unconditional $inc, made on first use
 */
export function createLiveUsageIo(collection) {
  const born = (now) => ({ created: now, expiresAt: new Date(now + USAGE_KEEP_DAYS * 86400_000) })
  const ensure = async (key, now) => {
    await collection.updateOne({ _id: key }, { $setOnInsert: born(now) }, { upsert: true }).catch((error) => {
      if (!isDuplicate(error)) throw error
    })
  }
  return {
    async get(key) {
      return collection.findOne({ _id: key })
    },
    async incIf(key, inc, guard, now = Date.now()) {
      await ensure(key, now)
      const filter = guard
        ? { _id: key, $or: [{ [guard.field]: { $exists: false } }, { [guard.field]: { $lte: guard.max } }] }
        : { _id: key }
      const result = await collection.updateOne(filter, { $inc: inc, $set: { updated: now } })
      return result.modifiedCount === 1
    },
    async add(key, fields, now = Date.now()) {
      await ensure(key, now)
      await collection.updateOne({ _id: key }, { $inc: fields, $set: { updated: now } })
    },
  }
}

/** @param {(name: string) => object} collection  a driver collection by name */
export function createLiveStore(collection) {
  const usage = collection(LIVE_COLLECTIONS.usage)
  return {
    usage,
    usageIo: createLiveUsageIo(usage),
    async ensureIndexes() {
      await usage.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    },
  }
}
