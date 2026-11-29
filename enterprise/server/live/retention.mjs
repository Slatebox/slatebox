// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What Slatebox Live keeps about a call, and when it goes. The slate is the record and always stays
// as it is: nothing here reads or writes a slate.
//   sweep          (every few hours, and at start): for each call that ended (or whose server stopped
//                  ticking a day ago), once its team's retention as it is now has passed, its
//                  transcript (liveTranscripts), ledger (liveLedger), the agent's notes (liveNotes:
//                  which notes on the slate were its), receipts (liveReceipts: what undo needs) and
//                  opt-out page (liveRoster) are deleted, and the session row is marked swept. A team
//                  that lowers its retention has older calls swept at the next pass. The session row
//                  itself (who, when, minutes, no words) stays its 400 days, for the activity log.
//   forgetCall     a call kept with no transcript (retention 0) as it ends: its ledger goes at once
//                  (and the paraphrases its receipts carry), so nothing of what was said outlives it
//   slatesRemoved  slates deleted: every call's records on them, sessions included
//   accountRemoved an account deleted: every call that person started, on any slate, and their
//                  listening counters
// The collections are driver collections (store.mjs createLiveStore's; tests: mongo-memory).
export const SWEEP_EVERY_MS = 6 * 3600_000
export const SWEEP_BATCH = 2000
const DAY = 86400_000
// a session row whose server stopped ticking this long ago counts as ended
export const STALE_AFTER_MS = DAY

/** Every record of these calls, apart from their session rows. → how many rows went, by collection */
async function purge(store, ids) {
  if (!ids.length) return {}
  const gone = {}
  const del = async (name, collection, query) => {
    if (!collection) return
    const out = await collection.deleteMany(query)
    gone[name] = (gone[name] || 0) + (out?.deletedCount ?? 0)
  }
  await del('transcripts', store.transcripts, { sessionId: { $in: ids } })
  await del('ledger', store.ledger, { sessionId: { $in: ids } })
  await del('notes', store.notes, { instanceId: { $in: ids } })
  await del('receipts', store.receipts, { sessionId: { $in: ids } })
  await del('roster', store.rosterRows, { sessionId: { $in: ids } })
  return gone
}

/**
 * store: { sessions, transcripts, ledger, notes, receipts, rosterRows } (driver collections: store.mjs createLiveStore's)
 * retentionOf(row) → the call's retention in days now (its team's, held to the server's most)
 * → { swept: number of calls, gone: { collection: rows } }
 */
export async function sweepRetention({ store, retentionOf, now = Date.now(), batch = SWEEP_BATCH }) {
  const rows = await store.sessions.find({
    sweptAt: { $exists: false },
    $or: [{ state: 'ended' }, { lastTickAt: { $lt: new Date(now - STALE_AFTER_MS) } }],
  }, { sort: { startedAt: 1 }, limit: batch, projection: { _id: 1, orgId: 1, userId: 1, slateId: 1, endedAt: 1, lastTickAt: 1, startedAt: 1 } }).toArray()
  const due = []
  for (const row of rows) {
    const ended = row.endedAt || row.lastTickAt || row.startedAt
    const at = ended instanceof Date ? ended.getTime() : Number(ended)
    if (!Number.isFinite(at)) continue
    const days = await retentionOf(row)
    if (at + Math.max(0, days) * DAY <= now) due.push(row._id)
  }
  const gone = await purge(store, due)
  if (due.length) await store.sessions.updateMany({ _id: { $in: due } }, { $set: { sweptAt: new Date(now) } })
  return { swept: due.length, gone }
}

/** A call kept with no transcript ended: its ledger, and the paraphrases in its receipts, go now. */
export async function forgetCall(store, sessionId) {
  await store.ledger.deleteMany({ sessionId })
  await store.receipts.updateMany({ sessionId }, { $set: { ledgerBefore: [] }, $unset: { recap: 1 } })
  if (store.transcripts) await store.transcripts.deleteMany({ sessionId })
}

/** Slates deleted (their ids): every call on them, sessions included. → number of calls */
export async function slatesRemoved(store, slateIds = []) {
  const ids = slateIds.filter((id) => typeof id === 'string' && id)
  if (!ids.length) return 0
  const sessions = (await store.sessions.find({ slateId: { $in: ids } }, { projection: { _id: 1 } }).toArray()).map((row) => row._id)
  await purge(store, sessions)
  // what is not by session: the agent's notes and transcripts on these slates from any call
  if (store.notes) await store.notes.deleteMany({ slateId: { $in: ids } })
  if (store.transcripts) await store.transcripts.deleteMany({ slateId: { $in: ids } })
  if (sessions.length) await store.sessions.deleteMany({ _id: { $in: sessions } })
  return sessions.length
}

/** An account deleted: every call they started, on any slate, and their listening counters. → number of calls */
export async function accountRemoved(store, userId) {
  if (typeof userId !== 'string' || !userId) return 0
  const sessions = (await store.sessions.find({ userId }, { projection: { _id: 1 } }).toArray()).map((row) => row._id)
  await purge(store, sessions)
  if (sessions.length) await store.sessions.deleteMany({ _id: { $in: sessions } })
  if (store.usage) await deleteByPrefix(store.usage, `live:user:${userId}:`)
  if (store.tickets) await store.tickets.deleteMany({ userId })
  return sessions.length
}

// counters are keyed by id (live:user:<id>:<month>): the last 400 days' months, by name
async function deleteByPrefix(collection, prefix, now = Date.now()) {
  const ids = []
  for (let i = 0; i < 14; i += 1) {
    const d = new Date(now)
    d.setUTCDate(1)
    d.setUTCMonth(d.getUTCMonth() - i)
    ids.push(`${prefix}${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`)
  }
  await collection.deleteMany({ _id: { $in: ids } })
}
