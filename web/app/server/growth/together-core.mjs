// The "together" signal (growth tick 69): a slate a second, different person joined live. Pure: the Meteor glue
// (server/growth/meteor.js, server/methods/collaborators.js) hands in the store, the owner read and the recorder; the
// tests hand in fakes.
//
// A person is on a slate live when their canvas takes the slate's room token (collaborators.init on opening, then
// collaborators.refresh about every 15 minutes while it stays open). A slate's picture (readOnly) and an agent's live
// read (relay-live.mjs) are not people on the canvas and never arrive here.
//
// Privacy: one small row per slate in growthTogether { _id: the slate's id, first: { k, at }, together?, at }, where k is
// a one-way hash of the person's slate-scoped key (person-key.mjs: an HMAC that already never says the account and
// cannot link one visitor across slates). It holds at most one person's hash, and none once the slate is together.
// The funnel event itself carries only the step, 'member' or 'guest' (who made it two) and the owner's source and
// campaign (funnel-core reach): no slate id, no account id, no name, no address.
//
// Once per slate: the row's together date is set once ($exists guard), and only that call records. Rows go
// TOGETHER_TTL_DAYS after their last write.
import { createHash } from 'node:crypto'

// two arrivals this close are "at the same time": a canvas refreshes its token every 15 minutes while open
export const TOGETHER_LIVE_MS = 20 * 60_000
export const TOGETHER_TTL_DAYS = 400
// slates already together, remembered per server process so an open, busy slate costs no reads
const REMEMBER = 20000

const isKey = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
/** The stored form of a person's slate-scoped key: one-way, short. */
export const presenceHash = (personKey) => createHash('sha256').update(`together:${personKey}`).digest('base64url').slice(0, 16)

/**
 * rooms: the growthTogether collection (raw: findOne, insertOne, updateOne). ownerOf(slateId) -> the slate owner's
 * account id or null. record({ ownerId, kind }) -> records the funnel step (never throws to us; errors are swallowed).
 * on() -> whether to count at all (Slatebox Cloud with the funnel on).
 */
export function createTogether({ rooms, ownerOf, record, on = () => false, now = () => Date.now(), liveMs = TOGETHER_LIVE_MS, log = console }) {
  const done = new Set()
  const remember = (slateId) => {
    done.add(slateId)
    if (done.size > REMEMBER) done.delete(done.values().next().value)
  }

  /**
   * A person's canvas took the room token of a slate. { slateId, personKey, member } (member: an account that is not a
   * guest). → true only for the one arrival that made the slate together.
   */
  async function arrive({ slateId, personKey, member = false } = {}) {
    if (!on() || !isKey(slateId) || !isKey(personKey) || done.has(slateId)) return false
    const k = presenceHash(personKey)
    const at = now()
    const row = await rooms.findOne({ _id: slateId })
    if (row?.together) { remember(slateId); return false }
    if (!row) {
      try {
        await rooms.insertOne({ _id: slateId, first: { k, at: new Date(at) }, at: new Date(at) })
        return false
      } catch (error) {
        if (error?.code !== 11000) throw error
        // two people opened it in the same moment: read the row the other one made
        return arrive({ slateId, personKey, member })
      }
    }
    const { first } = row
    const firstAt = first?.at ? new Date(first.at).valueOf() : 0
    // the same person again (another tab, a refresh), or the first one long gone: this person is now the one waiting
    if (!first || first.k === k || at - firstAt > liveMs) {
      await rooms.updateOne({ _id: slateId, together: { $exists: false } }, { $set: { first: { k, at: new Date(at) }, at: new Date(at) } })
      return false
    }
    // a second, different person while the first is still on it: together, once
    const result = await rooms.updateOne({ _id: slateId, together: { $exists: false } }, { $set: { together: new Date(at), at: new Date(at) }, $unset: { first: '' } })
    remember(slateId)
    if ((result?.modifiedCount ?? 0) !== 1) return false
    const ownerId = await ownerOf(slateId)
    if (typeof ownerId === 'string' && ownerId) await record({ ownerId, kind: member === true ? 'member' : 'guest' })
    return true
  }

  /** Never throws, never fails the request it rides on. */
  const safely = (input) => arrive(input).catch((error) => { log.warn?.(`together: not counted (${error.message})`); return false })

  return { arrive: safely }
}

export async function ensureTogetherIndexes(rooms) {
  await rooms.createIndex({ at: 1 }, { expireAfterSeconds: TOGETHER_TTL_DAYS * 86400 })
}
