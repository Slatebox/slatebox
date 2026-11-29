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
//   tickets LiveTickets  listen tickets (tickets.mjs): a SHA-256 of the ticket, the person, the part
//                        and the slate, gone 60 seconds after it was minted (or once taken)
//   sessions LiveSessions one row per listening session (session.mjs): who, which slate and team,
//                        where the audio came from, the provider and model, when, why it ended,
//                        minutes, cost, updates and moves. Never audio, a transcript, a caption or an
//                        instruction: only SESSION_FIELDS are ever written. Kept 400 days.
// The administrator's overrides live in SystemSettings under _id 'live' (config.mjs STORED_KEYS).

export const LIVE_COLLECTIONS = Object.freeze({ usage: 'liveUsage', tickets: 'liveTickets', sessions: 'liveSessions' })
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

/** The ticket store tickets.mjs takes: insert, and one atomic find-and-delete of an unexpired ticket. */
export function createTicketStore(collection) {
  return {
    insert: (doc) => collection.insertOne(doc),
    // the driver (6.x) answers the document itself
    take: (id, at) => collection.findOneAndDelete({ _id: id, expiresAt: { $gt: at } }),
  }
}

// What a session row may hold, and nothing else (session.mjs record).
export const SESSION_FIELDS = Object.freeze([
  '_id', 'run', 'userId', 'slateId', 'shareId', 'orgId', 'source', 'plan', 'provider', 'model', 'state', 'reason',
  'startedAt', 'endedAt', 'lastTickAt', 'minutes', 'costMicros', 'windows', 'moves', 'expiresAt',
])
export const SESSION_STATES = Object.freeze(['open', 'moving', 'ended'])
// a row still ticking within this long counts as open (a server that died leaves its rows open)
export const OPEN_WITHIN_MS = 3 * 60_000
const SAFE_SCALAR = (value) => value === null || ['string', 'number', 'boolean'].includes(typeof value) || value instanceof Date
const pick = (doc) => Object.fromEntries(Object.entries(doc || {}).filter(([key, value]) => SESSION_FIELDS.includes(key) && SAFE_SCALAR(value)))
const counts = (inc) => Object.fromEntries(Object.entries(inc || {}).filter(([key, value]) => ['minutes', 'costMicros'].includes(key) && Number.isFinite(value) && value !== 0))

/**
 * The session rows (session.mjs record): start(doc) makes or reopens a session's row (a session that
 * moved to this server keeps its id: its minutes and cost add up), tick and end change it only while
 * this server's run holds it (an old server's late end never closes the new one's).
 */
export function createSessionRecord(collection, { now = Date.now } = {}) {
  return {
    async start(doc) {
      const row = pick(doc)
      const { _id, run, provider = null, model = null, lastTickAt } = row
      const insertOnly = Object.fromEntries(Object.entries(row).filter(([key]) => ['userId', 'slateId', 'shareId', 'orgId', 'source', 'plan', 'startedAt'].includes(key)))
      await collection.updateOne(
        { _id },
        {
          $setOnInsert: { ...insertOnly, expiresAt: new Date(now() + USAGE_KEEP_DAYS * 86400_000) },
          $set: { run, provider, model, state: 'open', lastTickAt },
          $inc: { moves: doc.resumed ? 1 : 0, minutes: 0, costMicros: 0 },
        },
        { upsert: true },
      )
    },
    async tick(id, run, set, inc) {
      const fields = pick(set)
      delete fields._id
      delete fields.run
      const add = counts(inc)
      await collection.updateOne({ _id: id, run }, { $set: fields, ...(Object.keys(add).length && { $inc: add }) })
    },
    async end(id, run, set, inc) {
      const fields = pick(set)
      delete fields._id
      delete fields.run
      if (!SESSION_STATES.includes(fields.state)) fields.state = 'ended'
      const add = counts(inc)
      await collection.updateOne({ _id: id, run }, { $set: fields, ...(Object.keys(add).length && { $inc: add }) })
    },
    /** A person's sessions open now on any server, these ids aside. */
    openSessions(userId, { except = [] } = {}) {
      return collection.countDocuments({
        userId, state: 'open', lastTickAt: { $gt: new Date(now() - OPEN_WITHIN_MS) }, ...(except.length && { _id: { $nin: except } }),
      })
    },
  }
}

/** @param {(name: string) => object} collection  a driver collection by name */
export function createLiveStore(collection, { now = Date.now } = {}) {
  const usage = collection(LIVE_COLLECTIONS.usage)
  const tickets = collection(LIVE_COLLECTIONS.tickets)
  const sessions = collection(LIVE_COLLECTIONS.sessions)
  return {
    usage,
    tickets,
    sessions,
    usageIo: createLiveUsageIo(usage),
    ticketStore: createTicketStore(tickets),
    sessionRecord: createSessionRecord(sessions, { now }),
    async ensureIndexes() {
      await usage.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await tickets.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await sessions.createIndex({ userId: 1, state: 1, lastTickAt: -1 })
      await sessions.createIndex({ slateId: 1, startedAt: -1 })
    },
  }
}
