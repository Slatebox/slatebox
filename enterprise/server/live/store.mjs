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
//                        minutes, cost, updates and moves, when the room was told (toldAt) and
//                        whether listening is paused (the Listening badge). Never audio, a transcript, a caption or an
//                        instruction: only SESSION_FIELDS are ever written. Kept 400 days. The
//                        pipeline keeps its own place there too: windowSeq (windows numbered across
//                        servers), lastRevision (the slate revision it last saved or read), agents
//                        ('live', 'paused' while people paused agents on the slate, 'resumable' once
//                        they resumed and a catch-up waits) and latency (the last windows' fold, save
//                        and end-to-end milliseconds: numbers only), and gaps (a dropped Zoom
//                        stream's "Gap in listening at 2:41 PM" notes: a time, never anything said).
//   ledger   LiveLedger   the call's ledger (enterprise/live/ledger.mjs): one row per key, by session.
//                        Paraphrases of at most 8 words and speaker labels, never what was said.
//   notes    LiveNotes    which notes and lines on the slate are the agent's (as recipeNotes: the
//                        reconcile's rows), by session and slate; and its boards (kind board, the
//                        board's id) with their lanes and cards (kind lane and card, by boardKey)
//   receipts LiveReceipts one per saved update (a window, a typed instruction, the recap): its run, the
//                        save runs it made (slates.undo takes them back), its board edits with the
//                        edits that take them back, the revision, a summary and counts, what it
//                        added, and for an instruction or the tidy pass the ledger rows as they were;
//                        undoneAt once undone. The recap's receipt (kind recap) holds the recap.
//   roster   LiveRoster   the opt-out page's (optout.mjs): its short random id, the session, the
//                        speaker labels heard and who opted out. Labels only, never anything said
//                        or the slate; gone 10 minutes after the session ends (and 12 hours at most).
//   transcripts LiveTranscripts  a call's final lines, only where its retention is above 0, never an
//                        opted-out speaker's (transcripts.mjs); a TTL index deletes each at its expiresAt
// The ledger, the notes, the receipts and the transcripts of a call also go once its team's
// retention has passed (retention.mjs sweep: the session row is marked sweptAt), and with the
// slate or the account (retention.mjs slatesRemoved, accountRemoved).
// The administrator's overrides live in SystemSettings under _id 'live' (config.mjs STORED_KEYS).

import { ensureTranscriptIndexes } from './transcripts.mjs'

export const LIVE_COLLECTIONS = Object.freeze({
  usage: 'liveUsage', tickets: 'liveTickets', sessions: 'liveSessions', ledger: 'liveLedger', notes: 'liveNotes', receipts: 'liveReceipts', roster: 'liveRoster',
  transcripts: 'liveTranscripts',
})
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
  'windowSeq', 'lastRevision', 'agents', 'latency', 'toldAt', 'paused', 'sweptAt',
])
export const AGENT_STATES = Object.freeze(['live', 'paused', 'resumable'])
export const LATENCY_KEEP = 200
export const GAPS_KEEP = 50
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
      const insertOnly = Object.fromEntries(Object.entries(row).filter(([key]) => ['userId', 'slateId', 'shareId', 'orgId', 'source', 'plan', 'startedAt', 'toldAt'].includes(key)))
      await collection.updateOne(
        { _id },
        {
          $setOnInsert: { ...insertOnly, expiresAt: new Date(now() + USAGE_KEEP_DAYS * 86400_000) },
          $set: { run, provider, model, state: 'open', lastTickAt, paused: row.paused === true },
          $inc: { moves: doc.resumed ? 1 : 0, minutes: 0, costMicros: 0 },
        },
        { upsert: true },
      )
    },
    // the state is this server's run's to set; the minutes and cost it counted always add up (an old
    // server's last minutes land after the next server took the row over)
    async tick(id, run, set, inc) {
      const fields = pick(set)
      delete fields._id
      delete fields.run
      const add = counts(inc)
      if (Object.keys(fields).length) await collection.updateOne({ _id: id, run }, { $set: fields })
      if (Object.keys(add).length) await collection.updateOne({ _id: id }, { $inc: add })
    },
    async end(id, run, set, inc) {
      const fields = pick(set)
      delete fields._id
      delete fields.run
      if (!SESSION_STATES.includes(fields.state)) fields.state = 'ended'
      const add = counts(inc)
      await collection.updateOne({ _id: id, run }, { $set: fields })
      if (Object.keys(add).length) await collection.updateOne({ _id: id }, { $inc: add })
    },
    /**
     * One holder at a time changes what the agent saved for a session (a window's save, an undo, an
     * instruction, a catch-up, the recap), across servers: a short lease on the row, free again after
     * ms (a server that stopped mid-save). → whether this holder has it (true when there is no row:
     * nothing to share)
     */
    async lease(id, holder, ms) {
      const at = now()
      const doc = await collection.findOneAndUpdate(
        { _id: id, $or: [{ busyUntil: null }, { busyUntil: { $lte: new Date(at) } }, { busyBy: holder }] },
        { $set: { busyUntil: new Date(at + ms), busyBy: holder } },
        { returnDocument: 'after' },
      )
      if (doc) return true
      return !(await collection.findOne({ _id: id }, { projection: { _id: 1 } }))
    },
    async release(id, holder) {
      await collection.updateOne({ _id: id, busyBy: holder }, { $set: { busyUntil: null, busyBy: null } })
    },
    /** Someone asked a session to stop from another server ("Slatebox stop" typed in Zoom's panel). */
    async askStop(id) {
      await collection.updateOne({ _id: id, state: { $in: ['open', 'moving'] } }, { $set: { stopAsked: new Date(now()) } })
    },
    /** A session's row (who started it, which slate), or null. */
    get: (id) => collection.findOne({ _id: id }),
    /** The next window number of a session, across servers (null: no row yet). */
    async nextSeq(id) {
      // the driver (6.x) answers the document itself
      const doc = await collection.findOneAndUpdate({ _id: id }, { $inc: { windowSeq: 1 } }, { returnDocument: 'after' })
      return Number.isInteger(doc?.windowSeq) ? doc.windowSeq : null
    },
    /** Where the pipeline is: { lastRevision, agents } (agents 'live' when unset). */
    async place(id) {
      const doc = await collection.findOne({ _id: id })
      return { lastRevision: Number.isInteger(doc?.lastRevision) ? doc.lastRevision : null, agents: AGENT_STATES.includes(doc?.agents) ? doc.agents : 'live' }
    },
    async setPlace(id, { lastRevision, agents } = {}) {
      const set = {}
      if (Number.isInteger(lastRevision)) set.lastRevision = lastRevision
      if (AGENT_STATES.includes(agents)) set.agents = agents
      if (Object.keys(set).length) await collection.updateOne({ _id: id }, { $set: set })
    },
    /** One window's timing in milliseconds (metadata only): the last LATENCY_KEEP are kept. */
    async latency(id, { foldMs = 0, saveMs = 0, e2eMs = 0 } = {}) {
      const entry = [foldMs, saveMs, e2eMs].map((n) => Math.max(0, Math.round(Number(n) || 0)))
      await collection.updateOne({ _id: id }, { $push: { latency: { $each: [entry], $slice: -LATENCY_KEEP } } })
    },
    /** A moment the agent could not hear and could not carry on from: { at (ms in the call), text } (the last 50 kept). */
    async addGap(id, { at, text }) {
      await collection.updateOne({ _id: id }, { $push: { gaps: { $each: [{ at: Math.max(0, Math.round(Number(at) || 0)), text: String(text).slice(0, 120) }], $slice: -GAPS_KEEP } } })
    },
    /** The session's gaps, in order. */
    async gaps(id) {
      const doc = await collection.findOne({ _id: id })
      return Array.isArray(doc?.gaps) ? doc.gaps : []
    },
    /** The person's session listening on a slate now (Ask Slatebox steers it), or null. */
    async openOn(userId, slateId) {
      const rows = await collection.find({ userId, slateId, state: 'open', lastTickAt: { $gt: new Date(now() - OPEN_WITHIN_MS) } }, { sort: { lastTickAt: -1 }, limit: 1 }).toArray()
      return rows[0]?._id ?? null
    },
    /** A person's sessions open now on any server, these ids aside. */
    openSessions(userId, { except = [] } = {}) {
      return collection.countDocuments({
        userId, state: 'open', lastTickAt: { $gt: new Date(now() - OPEN_WITHIN_MS) }, ...(except.length && { _id: { $nin: except } }),
      })
    },
  }
}

const isDuplicateKey = isDuplicate
const upsert = (collection, filter, update) => collection.updateOne(filter, update, { upsert: true })
const strip = ({ _id, sessionId, expiresAt, ...row }) => row

/**
 * The pipeline's records (pipeline.mjs): the ledger, the agent's notes and the receipts.
 *   ledger.rows(sessionId) → rows; ledger.save(sessionId, rows): a row someone tombstoned stays so
 *   notes.owned(sessionId, slateId) → Map<noteId, row>; notes.save(sessionId, slateId, updates, removals)
 *   receipts.insert(doc); receipts.newest(sessionId) (not undone); receipts.undone(id, at); receipts.list(sessionId)
 */
export function createPipelineStore({ ledger, notes, receipts }, { now = Date.now } = {}) {
  const keep = () => new Date(now() + USAGE_KEEP_DAYS * 86400_000)
  return {
    ledger: {
      async rows(sessionId) {
        return (await ledger.find({ sessionId }, { sort: { firstAt: 1, key: 1 } }).toArray()).map(strip)
      },
      /** Rows put back as they were (an undone instruction or tidy pass): a tombstone too; absent rows go. */
      async restore(sessionId, rows = []) {
        for (const row of rows) {
          const _id = `${sessionId}:${row.key}`
          await ledger.deleteOne({ _id })
          if (!row.absent) await ledger.updateOne({ _id }, { $set: { ...strip(row), sessionId, expiresAt: keep() } }, { upsert: true })
        }
      },
      async save(sessionId, rows = []) {
        for (const row of rows) {
          const _id = `${sessionId}:${row.key}`
          const doc = { ...strip(row), sessionId }
          if (row.state === 'tombstoned') {
            await upsert(ledger, { _id }, { $set: doc, $setOnInsert: { expiresAt: keep() } })
            continue
          }
          // a tombstone written meanwhile (an undo, a person's delete seen elsewhere) is never overwritten
          try {
            await ledger.updateOne({ _id, state: { $ne: 'tombstoned' } }, { $set: doc, $setOnInsert: { expiresAt: keep() } }, { upsert: true })
          } catch (error) {
            if (!isDuplicateKey(error)) throw error
          }
        }
      },
    },
    notes: {
      /** The agent's notes and lines on the slate (its boards' rows apart). */
      async owned(sessionId, slateId) {
        const rows = await notes.find({ instanceId: sessionId, slateId, boardKey: { $exists: false } }).toArray()
        return new Map(rows.map(({ expiresAt, ...row }) => [row.noteId, row]))
      },
      async save(sessionId, slateId, updates = [], removals = []) {
        for (const row of updates) {
          const { _id, expiresAt, boardKey: _b, ...fields } = row
          await upsert(notes, { _id: `${sessionId}:${slateId}:${row.noteId}` }, { $set: { ...fields, instanceId: sessionId, slateId }, $setOnInsert: { expiresAt: keep() } })
        }
        if (removals.length) await notes.deleteMany({ instanceId: sessionId, slateId, boardKey: { $exists: false }, noteId: { $in: removals } })
      },
      /** The agent's boards on the slate: Map(board key → { key, noteId: the board's id }). */
      async boards(sessionId, slateId) {
        const rows = await notes.find({ instanceId: sessionId, slateId, kind: 'board' }).toArray()
        return new Map(rows.map(({ expiresAt, ...row }) => [row.key, row]))
      },
      /** A board of this key an earlier session on the slate added (a second call fills the same log). */
      findBoard: (slateId, key) => notes.findOne({ slateId, kind: 'board', key }, { sort: { updated: -1 } }),
      async saveBoardRow(sessionId, slateId, key, boardId, now = new Date()) {
        await upsert(notes, { _id: `${sessionId}:${slateId}:board:${key}` }, { $set: { instanceId: sessionId, slateId, noteId: boardId, key, kind: 'board', boardKey: key, owner: 'recipe', personProps: [], gone: false, pending: false, updated: now }, $setOnInsert: { expiresAt: keep() } })
      },
      /** A board's lanes and cards the agent keeps: Map(item id → row). */
      async board(sessionId, slateId, boardKey) {
        const rows = await notes.find({ instanceId: sessionId, slateId, boardKey, kind: { $in: ['card', 'lane'] } }).toArray()
        return new Map(rows.map(({ expiresAt, ...row }) => [row.noteId, row]))
      },
      async saveBoard(sessionId, slateId, boardKey, updates = [], removals = []) {
        for (const row of updates) {
          const { _id, expiresAt, ...fields } = row
          await upsert(notes, { _id: `${sessionId}:${slateId}:${boardKey}:${row.noteId}` }, { $set: { ...fields, boardKey, instanceId: sessionId, slateId }, $setOnInsert: { expiresAt: keep() } })
        }
        // (not a row just written: a board gives the number of a card taken away to the next one)
        const written = new Set(updates.map((row) => row.noteId))
        const gone = removals.filter((id) => !written.has(id))
        if (gone.length) await notes.deleteMany({ instanceId: sessionId, slateId, boardKey, kind: { $in: ['card', 'lane'] }, noteId: { $in: gone } })
      },
    },
    receipts: {
      insert: (doc) => receipts.insertOne({ ...doc, undoneAt: null, expiresAt: keep() }),
      newest: (sessionId) => receipts.findOne({ sessionId, undoneAt: null }, { sort: { windowSeq: -1 } }),
      /** The recap saved at the end of the call, while not undone (every later save keeps it). */
      recap: (sessionId) => receipts.findOne({ sessionId, kind: 'recap', undoneAt: null }, { sort: { windowSeq: -1 } }),
      async undone(id, at) {
        await receipts.updateOne({ _id: id }, { $set: { undoneAt: new Date(at) } })
      },
      list: (sessionId) => receipts.find({ sessionId }, { sort: { windowSeq: 1 } }).toArray(),
    },
  }
}

export const ROSTER_KEEP_MS = Object.freeze({ open: 12 * 3600_000, ended: 10 * 60_000 })
export const ROSTER_SPEAKERS = 50

/**
 * The opt-out page's records (optout.mjs), one per session: open(sessionId, newId) → its page id (a
 * session that moved keeps its page), speakers(id, labels), optOut(id, label) → 'done' | 'unknown' |
 * 'gone', page(id) → { labels, out, open } | null, forSession(sessionId) → id | null, outs(id) →
 * [{ label, at }], close(id).
 */
export function createRoster(collection, { now = Date.now } = {}) {
  return {
    async open(sessionId, newId) {
      const had = await collection.findOne({ sessionId })
      if (had) {
        await collection.updateOne({ _id: had._id }, { $set: { open: true, expiresAt: new Date(now() + ROSTER_KEEP_MS.open) } })
        return had._id
      }
      for (let tries = 0; tries < 3; tries += 1) {
        const _id = newId()
        try {
          await collection.insertOne({ _id, sessionId, labels: [], out: [], open: true, createdAt: new Date(now()), expiresAt: new Date(now() + ROSTER_KEEP_MS.open) })
          return _id
        } catch (error) {
          if (!isDuplicate(error)) throw error
        }
      }
      throw new Error('no free opt-out page id')
    },
    async speakers(id, labels = []) {
      const doc = await collection.findOne({ _id: id })
      if (!doc) return
      const fresh = labels.filter((label) => typeof label === 'string' && label && !doc.labels.includes(label)).slice(0, Math.max(0, ROSTER_SPEAKERS - doc.labels.length))
      if (fresh.length) await collection.updateOne({ _id: id }, { $addToSet: { labels: { $each: fresh } } })
    },
    async optOut(id, label) {
      const doc = await collection.findOne({ _id: id })
      if (!doc || !doc.open) return 'gone'
      if (!doc.labels.includes(label)) return 'unknown'
      if (!doc.out.some((o) => o.label === label)) await collection.updateOne({ _id: id }, { $push: { out: { label, at: new Date(now()) } } })
      return 'done'
    },
    async page(id) {
      const doc = await collection.findOne({ _id: id })
      return doc ? { labels: [...doc.labels], out: doc.out.map((o) => o.label), open: Boolean(doc.open) } : null
    },
    async forSession(sessionId) {
      const doc = await collection.findOne({ sessionId, open: true })
      return doc?._id ?? null
    },
    async outs(id) {
      const doc = await collection.findOne({ _id: id })
      return doc ? doc.out.map((o) => ({ label: o.label, at: o.at })) : []
    },
    async close(id) {
      await collection.updateOne({ _id: id }, { $set: { open: false, expiresAt: new Date(now() + ROSTER_KEEP_MS.ended) } })
    },
  }
}

const collection_upsert = (collection, filter, update) => collection.updateOne(filter, update, { upsert: true })

/** @param {(name: string) => object} collection  a driver collection by name */
export function createLiveStore(collection, { now = Date.now } = {}) {
  const usage = collection(LIVE_COLLECTIONS.usage)
  const tickets = collection(LIVE_COLLECTIONS.tickets)
  const sessions = collection(LIVE_COLLECTIONS.sessions)
  const ledger = collection(LIVE_COLLECTIONS.ledger)
  const notes = collection(LIVE_COLLECTIONS.notes)
  const receipts = collection(LIVE_COLLECTIONS.receipts)
  const rosterRows = collection(LIVE_COLLECTIONS.roster)
  const transcripts = collection(LIVE_COLLECTIONS.transcripts)
  return {
    transcripts,
    rosterRows,
    usage,
    tickets,
    sessions,
    ledger,
    notes,
    receipts,
    pipeline: createPipelineStore({ ledger, notes, receipts }, { now }),
    usageIo: createLiveUsageIo(usage),
    ticketStore: createTicketStore(tickets),
    sessionRecord: createSessionRecord(sessions, { now }),
    roster: createRoster(rosterRows, { now }),
    async ensureIndexes() {
      await usage.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await tickets.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await sessions.createIndex({ userId: 1, state: 1, lastTickAt: -1 })
      await sessions.createIndex({ slateId: 1, startedAt: -1 })
      for (const c of [ledger, notes, receipts]) await c.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await ledger.createIndex({ sessionId: 1, firstAt: 1 })
      await notes.createIndex({ instanceId: 1, slateId: 1 })
      await receipts.createIndex({ sessionId: 1, windowSeq: -1 })
      await notes.createIndex({ slateId: 1, kind: 1, key: 1 })
      await rosterRows.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await rosterRows.createIndex({ sessionId: 1 })
      await ensureTranscriptIndexes(transcripts)
      await sessions.createIndex({ orgId: 1, startedAt: -1 })
      await sessions.createIndex({ sweptAt: 1, state: 1 })
      await ledger.createIndex({ sessionId: 1 })
      await notes.createIndex({ slateId: 1 })
    },
  }
}
