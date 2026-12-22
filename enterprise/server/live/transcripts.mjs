// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A call's transcript (liveTranscripts), kept only so the person who started the agent (and their
// team's admins) can check what it heard, and only for the team's retention (team-settings.mjs
// retentionOf: 0 to 30 days, the strictest of the teams involved and the server's own most):
//   { _id, sessionId, slateId, orgId, speakerLabel, text, t0, t1, expiresAt }
// one row per final segment, written by the session as it hears it (session.mjs), never:
//   - where retention is 0 (no writer is made, nothing is written);
//   - for a speaker who opted out, from the moment they did (the session drops them first; a line
//     written in the moment before the opt-out reached this server is deleted when it does);
//   - the phrases "Slatebox opt out" and "Slatebox stop" (the session takes them before);
//   - audio, a voice, a feeling or anything the provider says beyond the words and the label.
// expiresAt carries the retention (a TTL index deletes the row then); the sweep (retention.mjs)
// also deletes a call's rows once its team's retention, as it is now, has passed.
//
// The actions' service: live.transcript.get (the starter and their team's admins), live.transcript.delete
// (the same, recorded live.transcript.deleted) and live.sessions.list (a person's own calls; a team's,
// for its owner and admins: who, when, the slate, minutes, where from, whether a transcript is kept).
import { LiveError } from './open.mjs'
import { liveEntries } from './audit.mjs'

export const TRANSCRIPTS_COLLECTION = 'liveTranscripts'
export const TRANSCRIPT_FIELDS = Object.freeze(['_id', 'sessionId', 'slateId', 'orgId', 'speakerLabel', 'text', 't0', 't1', 'expiresAt'])
export const TRANSCRIPT_LIMITS = Object.freeze({ lines: 5000, text: 2000, sessions: 50 })
const DAY = 86400_000

/**
 * The session's writer, or null where nothing may be written (retention 0).
 *   collection   liveTranscripts (driver); retentionDays the call's; runId this server's run of the
 *   session (row ids never meet another server's); isOut(label, t0) → whether the speaker opted out
 * → { add(segment) → Promise<boolean>, dropFrom(label, atMs) → Promise<number> }
 */
export function createTranscriptWriter({ collection, sessionId, slateId, orgId = null, retentionDays, runId, isOut = () => false, now = Date.now }) {
  if (!collection || !Number.isInteger(retentionDays) || retentionDays <= 0) return null
  let n = 0
  return {
    async add(seg) {
      if (!seg?.final || typeof seg.text !== 'string' || !seg.text.trim()) return false
      const label = seg.speakerLabel ?? null
      if (label && isOut(label, seg.t0)) return false
      n += 1
      const row = {
        _id: `${sessionId}:${runId}:${n}`, sessionId, slateId, orgId, speakerLabel: label,
        text: seg.text.slice(0, TRANSCRIPT_LIMITS.text), t0: Math.round(Number(seg.t0) || 0), t1: Math.round(Number(seg.t1) || 0),
        expiresAt: new Date(now() + retentionDays * DAY),
      }
      await collection.insertOne(row)
      return true
    },
    // a speaker opted out at atMs: anything of theirs from then on that was written goes
    async dropFrom(label, atMs = 0) {
      if (!label) return 0
      const out = await collection.deleteMany({ sessionId, speakerLabel: label, t0: { $gte: Math.max(0, Math.round(Number(atMs) || 0)) } })
      return out?.deletedCount ?? 0
    },
  }
}

/** The collection's indexes: the TTL on expiresAt, and the session's lines in order. */
export async function ensureTranscriptIndexes(collection) {
  await collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  await collection.createIndex({ sessionId: 1, t0: 1 })
  await collection.createIndex({ slateId: 1 })
}

const iso = (value) => (value instanceof Date ? value.toISOString() : Number.isFinite(value) ? new Date(value).toISOString() : null)
const source = (value) => (value === 'daily' ? 'huddle' : value || 'device')

/**
 * deps: {
 *   transcripts         the liveTranscripts collection
 *   sessions            the liveSessions collection
 *   person(userId)      → { user } (user: { _id, orgId, profile })
 *   isTeamAdmin(userId, orgId) → bool: its owner or an admin now (server/common/team-person.js managesTeam)
 *   slateOf(slateId)    → { shareId, name } | null
 *   nameOf(userId)      → a first name, or null
 *   audit               api.audit (for live.transcript.deleted)
 * }
 */
export function createTranscriptService({ transcripts, sessions, person, isTeamAdmin, slateOf = async () => null, nameOf = async () => null, audit = async () => {} }) {
  async function caller(principal) {
    // a person, or their agent's token with live:read: what the person may see, never more
    const userId = ['person', 'agent'].includes(principal?.kind) ? principal.userId : null
    const { user = null } = (userId && (await person(userId))) || {}
    if (!user) throw new LiveError('needs-account', 'Sign in to see the calls the agent listened to.', 403)
    return user
  }
  const manages = async (user, orgId) => Boolean(orgId && user.orgId === orgId && (await isTeamAdmin(user._id, orgId)))

  // the session, if this person may see and delete its transcript (its starter, or an admin of its team)
  async function sessionFor(principal, sessionId) {
    const user = await caller(principal)
    const row = typeof sessionId === 'string' ? await sessions.findOne({ _id: sessionId }) : null
    if (!row || (row.userId !== user._id && !(await manages(user, row.orgId)))) throw new LiveError('not_found', 'That call is not one you can see.', 404)
    return { user, row }
  }

  return {
    async get(principal, { sessionId }) {
      const { row } = await sessionFor(principal, sessionId)
      const lines = await transcripts.find({ sessionId: row._id }, { sort: { t0: 1, _id: 1 }, limit: TRANSCRIPT_LIMITS.lines }).toArray()
      const slate = await slateOf(row.slateId)
      return {
        sessionId: row._id,
        slate: { id: row.slateId, shareId: slate?.shareId ?? row.shareId ?? null, name: slate?.name ?? null },
        startedAt: iso(row.startedAt),
        expiresAt: lines.length ? iso(lines.reduce((at, l) => (l.expiresAt > at ? l.expiresAt : at), lines[0].expiresAt)) : null,
        lines: lines.map((l) => ({ speaker: l.speakerLabel ?? null, text: l.text, t0: l.t0, t1: l.t1 })),
      }
    },

    async delete(principal, { sessionId }) {
      const { row } = await sessionFor(principal, sessionId)
      const out = await transcripts.deleteMany({ sessionId: row._id })
      const slate = await slateOf(row.slateId)
      await Promise.resolve(audit(liveEntries.transcriptDeleted({ slate: { _id: slate?.shareId ?? row.shareId ?? row.slateId, name: slate?.name }, orgId: row.orgId ?? null }))).catch(() => {})
      return { sessionId: row._id, deleted: out?.deletedCount ?? 0 }
    },

    /** orgId: a team's calls (its owner and admins); without: the person's own. */
    async list(principal, { orgId = null, limit = TRANSCRIPT_LIMITS.sessions } = {}) {
      const user = await caller(principal)
      if (orgId && !(await manages(user, orgId))) throw new LiveError('forbidden', 'Only the team\'s owner and admins can see its calls.', 403)
      const query = orgId ? { orgId } : { userId: user._id }
      const rows = await sessions.find(query, { sort: { startedAt: -1 }, limit: Math.max(1, Math.min(TRANSCRIPT_LIMITS.sessions, limit)) }).toArray()
      const out = []
      for (const row of rows) {
        const slate = await slateOf(row.slateId)
        const kept = await transcripts.countDocuments({ sessionId: row._id })
        out.push({
          sessionId: row._id, userId: row.userId, who: row.userId === user._id ? 'You' : (await nameOf(row.userId)) || 'Someone on the team',
          startedAt: iso(row.startedAt), endedAt: iso(row.endedAt), state: row.state || 'ended',
          slate: { id: row.slateId, shareId: slate?.shareId ?? row.shareId ?? null, name: slate?.name ?? null },
          minutes: Math.max(0, Math.round(Number(row.minutes) || 0)), source: source(row.source), transcript: kept > 0,
        })
      }
      return { sessions: out }
    },
  }
}
