// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The records Zoom listening keeps (driver collections: meteor.js passes rawCollection(), tests
// scripts/fakes/mongo-memory.mjs). Never published: every read goes through an action.
//   liveZoomStreams  one per meeting (_id: a hash of its UUID): who asked the agent to listen (the
//                    side panel's Start listening, live.zoom.prepare), on which slate, and where the
//                    stream is:
//                      pending   waiting for Zoom's meeting.rtms_started (2 minutes after Start;
//                                30 minutes after a pause or a dropped stream, carrying resume:
//                                the session id and how long it ran, so it goes on as one call)
//                      running   a server holds the stream (sessionId, streamId)
//                      ended     the call's agent stopped (kept 10 minutes for the panel to read)
//                    intent: what the panel (or Zoom's rtms_stopped) asked of a running stream:
//                    'pause' or 'stop'; the server holding it reads it every few seconds. view: what
//                    the panel shows (the speakers' labels, whether a catch-up waits, the last
//                    update's summary, minutes left): labels and counts only, never what was said.
//   liveZoomLinks    which Slatebox account a Zoom user opened the panel or imported a meeting as
//                    ({ zoomUserId, userId }), so Zoom's app_deauthorized finds whose data to delete
//   liveZoomEvents   Zoom events already handled (a hash of each, an hour), so a retry is dropped
// Pure apart from the injected collections.
import { createHash } from 'node:crypto'

export const ZOOM_COLLECTIONS = Object.freeze({ streams: 'liveZoomStreams', links: 'liveZoomLinks', events: 'liveZoomEvents', codes: 'liveZoomCodes' })
export const STREAM_TTL = Object.freeze({ pendingMs: 2 * 60_000, resumeMs: 30 * 60_000, runningMs: 9 * 3600_000, endedMs: 10 * 60_000, linkDays: 400, signInDays: 90, eventMs: 3600_000 })
export const STREAM_STATES = Object.freeze(['pending', 'running', 'ended'])
export const STREAM_INTENTS = Object.freeze(['pause', 'stop'])
const VIEW_FIELDS = Object.freeze(['state', 'minutesLeft', 'speakers', 'catchUp', 'summary', 'message', 'startedAt', 'endedReason', 'gap'])

export const meetingKey = (meetingUuid) => 'zm' + createHash('sha256').update(String(meetingUuid)).digest('hex').slice(0, 40)
const isDuplicate = (error) => error?.code === 11000 || /E11000/.test(String(error?.message || ''))

// a panel's view, held to labels and counts
function viewOf(view = {}) {
  const out = {}
  for (const key of VIEW_FIELDS) {
    const value = view[key]
    if (value === undefined) continue
    if (key === 'speakers') out.speakers = (Array.isArray(value) ? value : []).slice(0, 20).map((s) => ({ label: String(s?.label || '').slice(0, 80), out: Boolean(s?.out) })).filter((s) => s.label)
    else if (typeof value === 'string') out[key] = value.slice(0, 300)
    else if (value === null || typeof value === 'boolean' || Number.isFinite(value) || value instanceof Date) out[key] = value
  }
  return out
}

/** liveZoomStreams. */
export function createZoomStreams(collection, { now = Date.now } = {}) {
  const at = (ms) => new Date(now() + ms)
  return {
    /**
     * Start listening asked for on this meeting (the panel). Another person's stream running there is
     * refused (busy); one's own pending or paused stream on the same slate keeps its resume.
     * → { ok: true, row } | { ok: false, code: 'busy' }
     */
    async arm({ meetingUuid, userId, slateId, shareId = null, toldAt, timeZone = null, starterName = null, zoomUserId = null, plan = null, pilot = false }) {
      const _id = meetingKey(meetingUuid)
      const had = await collection.findOne({ _id })
      const live = had && had.state !== 'ended' && had.expiresAt > new Date(now())
      if (live && had.userId !== userId) return { ok: false, code: 'busy' }
      if (live && had.state === 'running') return { ok: true, row: had, running: true }
      const resume = live && had.slateId === slateId && had.resume ? had.resume : null
      const row = {
        _id, meetingUuid: String(meetingUuid), userId, slateId, shareId, state: 'pending', intent: null, toldAt: new Date(toldAt),
        timeZone, starterName, zoomUserId: typeof zoomUserId === 'string' ? zoomUserId : null, plan: typeof plan === 'string' ? plan : null,
        pilot: pilot === true, resume, sessionId: resume?.sessionId ?? null, streamId: null, view: viewOf({ state: 'waiting' }),
        createdAt: had?.createdAt ?? new Date(now()), updatedAt: new Date(now()), expiresAt: at(resume ? STREAM_TTL.resumeMs : STREAM_TTL.pendingMs),
      }
      const { _id: _key, ...fields } = row
      await collection.updateOne({ _id }, { $set: fields }, { upsert: true })
      return { ok: true, row }
    },
    get: (meetingUuid) => collection.findOne({ _id: meetingKey(meetingUuid) }),
    /**
     * Zoom's rtms_started: the pending row taken by this stream, once (any server), and only when the
     * Zoom user who started the stream (operatorId) is the one who opened the panel. → row | null
     */
    async claim(meetingUuid, streamId, operatorId) {
      if (typeof operatorId !== 'string' || !operatorId) return null
      return collection.findOneAndUpdate(
        { _id: meetingKey(meetingUuid), state: 'pending', zoomUserId: operatorId, expiresAt: { $gt: new Date(now()) } },
        { $set: { state: 'running', streamId: String(streamId), intent: null, updatedAt: new Date(now()), expiresAt: at(STREAM_TTL.runningMs) } },
        { returnDocument: 'after' },
      )
    },
    /** The running session's id (once it has one), and the panel's view. */
    async report(meetingUuid, streamId, { sessionId, view } = {}) {
      const set = { updatedAt: new Date(now()) }
      if (sessionId) set.sessionId = sessionId
      if (view) for (const [key, value] of Object.entries(viewOf(view))) set[`view.${key}`] = value
      await collection.updateOne({ _id: meetingKey(meetingUuid), streamId: String(streamId), state: 'running' }, { $set: set })
    },
    /** The panel's Pause or Stop, or Zoom's rtms_stopped: only for the person who started it (userId null: Zoom's). → whether a row took it */
    async ask(meetingUuid, intent, { userId = null } = {}) {
      if (!STREAM_INTENTS.includes(intent)) return false
      const query = { _id: meetingKey(meetingUuid), state: { $in: ['pending', 'running'] }, ...(userId && { userId }) }
      // Zoom's own stop never turns a person's pause into a stop
      if (!userId) query.intent = { $ne: 'pause' }
      const out = await collection.updateOne(query, { $set: { intent, updatedAt: new Date(now()) } })
      return out.modifiedCount === 1 || out.matchedCount === 1
    },
    /** A paused or dropped stream: pending again for 30 minutes, carrying where the call was. */
    async release(meetingUuid, streamId, { resume = null, view = {} } = {}) {
      await collection.updateOne({ _id: meetingKey(meetingUuid), streamId: String(streamId) }, {
        $set: {
          state: 'pending', intent: null, streamId: null, resume, ...(resume?.sessionId && { sessionId: resume.sessionId }),
          view: viewOf(view), updatedAt: new Date(now()), expiresAt: at(STREAM_TTL.resumeMs),
        },
      })
    },
    /** The call's agent stopped. */
    async finish(meetingUuid, streamId = null, { view = {} } = {}) {
      await collection.updateOne({ _id: meetingKey(meetingUuid), ...(streamId && { streamId: String(streamId) }) }, {
        $set: { state: 'ended', intent: null, resume: null, view: viewOf({ ...view, state: 'ended' }), updatedAt: new Date(now()), expiresAt: at(STREAM_TTL.endedMs) },
      })
    },
    /** The sessions of these people's Zoom streams (Zoom's app removed): their ids. */
    async sessionsOf(userIds = []) {
      if (!userIds.length) return []
      return (await collection.find({ userId: { $in: userIds } }, { projection: { sessionId: 1 } }).toArray()).map((row) => row.sessionId).filter(Boolean)
    },
    /** Zoom's app removed for these people, or their accounts deleted: their rows go. → how many */
    async removeForUsers(userIds = []) {
      if (!userIds.length) return 0
      const out = await collection.deleteMany({ userId: { $in: userIds } })
      return out?.deletedCount ?? 0
    },
    ensureIndexes: async () => {
      await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await collection.createIndex({ userId: 1 })
    },
  }
}

/** liveZoomLinks: a Zoom user's Slatebox accounts. */
export function createZoomLinks(collection, { now = Date.now } = {}) {
  return {
    // signIn: the person paired this Zoom user with their account by a code from a signed-in browser
    // (zoom/sign-in.mjs): Slatebox inside Zoom then signs them in by Zoom's app context alone, for
    // STREAM_TTL.signInDays. A link from the Zoom card or the panel itself never does.
    async link(zoomUserId, userId, accountId = null, { signIn = false } = {}) {
      if (typeof zoomUserId !== 'string' || !zoomUserId || typeof userId !== 'string' || !userId) return
      await collection.updateOne({ _id: `${zoomUserId}:${userId}` }, {
        $set: {
          zoomUserId, userId, ...(accountId && { accountId }), at: new Date(now()), expiresAt: new Date(now() + STREAM_TTL.linkDays * 86400_000),
          ...(signIn && { signInAt: new Date(now()), signInUntil: new Date(now() + STREAM_TTL.signInDays * 86400_000) }),
        },
      }, { upsert: true })
    },
    /** The accounts this Zoom user paired for signing in inside Zoom (still within signInDays). */
    async signInUsers(zoomUserId) {
      return [...new Set((await this.signInPairs(zoomUserId)).map((row) => row.userId))]
    },
    /** The same, with when each was paired: [{ userId, signInAt }] */
    async signInPairs(zoomUserId) {
      if (typeof zoomUserId !== 'string' || !zoomUserId) return []
      return (await collection.find({ zoomUserId, signInUntil: { $gt: new Date(now()) } }, { projection: { userId: 1, signInAt: 1 } }).toArray())
        .map((row) => ({ userId: row.userId, signInAt: row.signInAt instanceof Date ? row.signInAt : null }))
    },
    /**
     * Signing in inside Zoom forgotten for this account: a password reset or change, single sign-on
     * taking its sessions away (revokeCredentials), or the person removing every pairing.
     */
    async forgetSignIn(userId) {
      if (typeof userId !== 'string' || !userId) return
      await collection.updateMany({ userId }, { $unset: { signInUntil: '', signInAt: '' } })
    },
    /** Signing in inside Zoom forgotten for this Zoom user, whichever accounts it paired (Not you? in the panel). */
    async forgetZoomSignIn(zoomUserId) {
      if (typeof zoomUserId !== 'string' || !zoomUserId) return
      await collection.updateMany({ zoomUserId }, { $unset: { signInUntil: '', signInAt: '' } })
    },
    /** This account's pairings that still sign in inside Zoom: [{ zoomUserId, accountId, signInAt, signInUntil }] */
    async pairsOf(userId) {
      if (typeof userId !== 'string' || !userId) return []
      return (await collection.find({ userId, signInUntil: { $gt: new Date(now()) } }, { projection: { zoomUserId: 1, accountId: 1, signInAt: 1, signInUntil: 1 } }).toArray())
        .map((row) => ({ zoomUserId: row.zoomUserId, accountId: row.accountId ?? null, signInAt: row.signInAt ?? null, signInUntil: row.signInUntil ?? null }))
    },
    /** One pairing of this account forgotten (its Zoom link itself stays). */
    async forgetPair(userId, zoomUserId) {
      if (typeof userId !== 'string' || !userId || typeof zoomUserId !== 'string' || !zoomUserId) return 0
      const out = await collection.updateMany({ userId, zoomUserId }, { $unset: { signInUntil: '', signInAt: '' } })
      return out?.modifiedCount ?? out?.matchedCount ?? 0
    },
    async usersOf(zoomUserId) {
      if (typeof zoomUserId !== 'string' || !zoomUserId) return []
      return [...new Set((await collection.find({ zoomUserId }, { projection: { userId: 1 } }).toArray()).map((row) => row.userId))]
    },
    async removeZoomUser(zoomUserId) {
      await collection.deleteMany({ zoomUserId })
    },
    async removeUser(userId) {
      await collection.deleteMany({ userId })
    },
    ensureIndexes: async () => {
      await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
      await collection.createIndex({ zoomUserId: 1 })
      await collection.createIndex({ userId: 1 })
    },
  }
}

/** liveZoomEvents: claim(id) is true the first time only. */
export function createZoomEvents(collection, { now = Date.now } = {}) {
  return {
    async claim(id) {
      try {
        await collection.insertOne({ _id: id, expiresAt: new Date(now() + STREAM_TTL.eventMs) })
        return true
      } catch (error) {
        if (isDuplicate(error)) return false
        throw error
      }
    },
    ensureIndexes: () => collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
  }
}
