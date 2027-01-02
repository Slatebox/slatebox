// Group exercises as lessons (Slatebox Learn U5b): one run of a course's exercise step (learnSessions), kept on the
// server. Its injects stay here, never on the slate, until the facilitator reveals each one; a participant reads the
// session (learn.exercise.get) with the words of every inject not yet revealed left out (exercises.mjs sessionView).
//
// What counts as taking part, for the credit closing the session gives: having joined, and an idea in one of its
// private rounds, a dot in one of its votes, or a card moved on its board while it ran (the move log's `by`). The
// rounds' ideas are anonymous and dropped at their reveal, so each round's count per person is read just before (only
// counts, never the words), and each vote's when it ends. Those counts are kept per round, so reading a round twice
// never counts it twice.
//
// Every change is read, changed and written only if nothing changed since the read (rev). No Meteor here: the store
// takes a MongoDB driver collection (server/learn/meteor.js gives it the real one).
import { documentWrites, waitForWriter, WRITE_ATTEMPTS } from '../common/document-writes.mjs'
import { LearnError } from './keys.mjs'
import { SESSION_LIMITS, creditOf, decisionKey, rehearsalProgress } from '../../imports/api/common/learn/exercises.mjs'

const CREDIT_RETRY_MS = 60_000
const DAY = 24 * 60 * 60 * 1000
const fail = (status, code, message, details) => new LearnError(status, code, message, details)

/** A person's contributions in a session: ideas and dots by round, cards moved. */
export function contributionsOf(session, userId) {
  const sum = (rounds) => Object.values(rounds || {}).reduce((total, counts) => total + (Number(counts?.[userId]) || 0), 0)
  return { ideas: sum(session?.ideaRounds), votes: sum(session?.voteRounds), moves: Number(session?.moves?.[userId]) || 0 }
}

/** How many ideas each person has in a round (counts only): { [userId]: n }. */
export const ideaCounts = (round) => {
  const out = {}
  for (const idea of round?.ideas || []) if (idea?.by && !idea.agent) out[idea.by] = (out[idea.by] || 0) + 1
  return out
}

/** How many dots each person put in a vote (a ballot is { notes: [noteId, one per dot] }): { [userId]: n }. */
export const voteCounts = (round) => {
  const out = {}
  for (const [userId, ballot] of Object.entries(round?.ballots || {})) {
    const dots = Array.isArray(ballot?.notes) ? ballot.notes.length : 0
    if (dots > 0) out[userId] = dots
  }
  return out
}

// Record a facilitator's actual decision separately from an anonymous preference.
// Bind it to the update and run the facilitator was viewing, including on a retry.
export function validateResolution(doc, resolution, by) {
  if (!resolution) return
  const key = decisionKey(doc)
  if (!doc.teamDrill || doc.phase !== 'vote' || !by || key === 'round' ||
      resolution.sessionId !== doc._id || resolution.injectId !== key)
    throw fail(409, 'wrong_update', 'The exercise has moved on. Review the current update before saving your decision.')
  const text = typeof resolution.text === 'string' ? resolution.text.trim() : ''
  if (!text || text.length > 500) throw fail(400, 'invalid_request', 'Use 1 to 500 characters for the decision.')
  return { key, text }
}

function recordDecision(doc, resolution, by, at) {
  if (!resolution) return {}
  const { key, text } = validateResolution(doc, resolution, by)
  return { resolutions: { ...doc.resolutions, [key]: { text, by, at: new Date(at), ...(resolution.agent && { agent: true }) } } }
}

export function createLearnSessions({ collection, now = () => Date.now(), newId = () => Math.random().toString(36).slice(2, 14) }) {
  if (!collection) throw new Error('createLearnSessions needs a collection')

  const enqueue = documentWrites()
  const change = (sessionId, edit) => enqueue(sessionId, () => update(sessionId, edit))
  async function update(sessionId, edit) {
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      if (attempt > 1) await waitForWriter(attempt)
      const doc = await collection.findOne({ _id: sessionId })
      if (!doc) throw fail(404, 'not_found', 'That exercise is not here any more.')
      const fields = await edit(structuredClone(doc), now())
      if (!fields) return doc
      const result = await collection.updateOne({ _id: sessionId, rev: doc.rev }, { $set: { ...fields, rev: doc.rev + 1, updatedAt: new Date(now()) } })
      if (result.matchedCount) return { ...doc, ...fields, rev: doc.rev + 1 }
    }
    throw fail(409, 'busy', 'Many people changed the exercise at once. Try again.')
  }

  return {
    get: (sessionId) => collection.findOne({ _id: sessionId }),
    /** The run of a step that is not closed, if there is one. */
    current: (slateId, stepId) => collection.findOne({ slateId, stepId, state: { $in: ['open', 'running'] } }),
    /** A step's run that has ended (one by id, else the last to end), for its after-action report. */
    lastClosed: async (projectId, stepId, sessionId = null) => (await collection.find({ projectId, stepId, state: 'closed', ...(sessionId && { _id: sessionId }) }, { sort: { closedAt: -1 }, limit: 1 }).toArray())[0] || null,
    /** Every ended run of a course's exercise step (who took part and was credited). */
    ended: (projectId, stepId) => collection.find({ projectId, stepId, state: 'closed' }).toArray(),
    latest: async (slateId, stepId) => (await collection.find({ slateId, stepId }, { sort: { created: -1 }, limit: 1 }).toArray())[0] || null,

    /**
     * A new run of an exercise step, or the one already open. Its injects (from the step's draft, server/learn/builder
     * learnBuild) are copied in now and stay here until revealed.
     */
    async open({ slate, projectId, stepId, format, title = '', prompt = '', injects = [], roles = [], teamDrill = false, facilitatorId, mode = 'live', closesAt = null }) {
      const at = now()
      const existing = await collection.findOne({ slateId: slate._id, stepId, state: { $in: ['open', 'running'] } })
      if (existing) return { session: existing, opened: false }
      if (mode === 'async') {
        const ends = closesAt ? new Date(closesAt).getTime() : NaN
        if (!Number.isFinite(ends) || ends <= at) throw fail(400, 'invalid_request', 'An exercise people do in their own time needs a closing time in the future.')
        if (ends - at > SESSION_LIMITS.asyncDays * DAY) throw fail(400, 'invalid_request', `An exercise stays open at most ${SESSION_LIMITS.asyncDays} days.`)
      }
      const doc = {
        _id: newId(), slateId: slate._id, shareId: slate.shareId, projectId, stepId, format, title, prompt,
        ...(teamDrill && { teamDrill }), facilitatorId, mode, opensAt: new Date(at), closesAt: mode === 'async' ? new Date(closesAt) : null,
        roleNames: roles.slice(0, 8), roles: {},
        injects: injects.slice(0, SESSION_LIMITS.injects).map((inject, i) => ({ id: inject.id || `i${i + 1}`, text: inject.text, revealedAt: null })),
        participants: {}, ideaRounds: {}, voteRounds: {}, moves: {}, phase: 'idle',
        // live: one run of a step at a time (a unique index on live runs, server/learn/meteor.js)
        state: 'open', live: true, created: new Date(at), rev: 1,
      }
      try {
        await collection.insertOne(doc)
      } catch (error) {
        if (error?.code === 11000) return { session: await collection.findOne({ slateId: slate._id, stepId, state: { $in: ['open', 'running'] } }), opened: false }
        throw error
      }
      return { session: doc, opened: true }
    },

    /** A participant joins (a person, or a guest with the course's link): the next free role is theirs. */
    join(sessionId, { userId, guest = false }) {
      return change(sessionId, (doc, at) => {
        if (doc.state === 'closed') throw fail(409, 'closed', 'This exercise has ended.')
        if (doc.participants[userId]?.joinedAt) return null
        if (Object.keys(doc.participants).length >= SESSION_LIMITS.participants) throw fail(409, 'full', 'This exercise is full.')
        const taken = new Set(Object.values(doc.roles))
        const role = (doc.roleNames || []).find((name) => !taken.has(name)) || null
        return {
          participants: { ...doc.participants, [userId]: { joinedAt: new Date(at), guest: Boolean(guest), credited: false } },
          ...(role && { roles: { ...doc.roles, [userId]: role } }),
        }
      })
    },

    /** The facilitator starts the run (it stays running until they end it). */
    start: (sessionId, phase = 'round') => change(sessionId, (doc) => {
      if (doc.state === 'closed') throw fail(409, 'closed', 'This exercise has ended.')
      return { state: 'running', phase, startedAt: doc.startedAt || new Date(now()) }
    }),

    /** The next inject not yet revealed, now revealed: → { session, inject } (inject null when none is left). */
    async revealNextInject(sessionId, { resolution, by } = {}) {
      let revealed = null
      const session = await change(sessionId, (doc, at) => {
        if (doc.state === 'closed') throw fail(409, 'closed', 'This exercise has ended.')
        const next = doc.injects.findIndex((inject) => !inject.revealedAt)
        if (doc.teamDrill && next !== 0 && (doc.phase !== 'vote' || !doc.decisions?.[decisionKey(doc)]?.length))
          throw fail(409, 'missing_vote', 'Reveal the ideas and vote on this update before moving on.')
        if (next < 0) {
          revealed = null
          return null
        }
        const injects = doc.injects.map((inject, i) => (i === next ? { ...inject, revealedAt: new Date(at) } : inject))
        revealed = injects[next]
        return { ...recordDecision(doc, resolution, by, at), injects, state: 'running', phase: 'round', startedAt: doc.startedAt || new Date(at) }
      })
      return { session, inject: revealed }
    },

    /** Bind the vote and its revealed note ids in the same revision. A later brainstorm
     * on this slate can replace the idea store without changing what this vote is about. */
    own: (sessionId, roundId, { voteOn } = {}) => change(sessionId, (doc) => {
      if (doc.state === 'closed' || !roundId || doc.ownRounds?.includes(roundId)) return null
      return {
        ownRounds: [...(doc.ownRounds || []), roundId].slice(-40),
        ...(voteOn && { phase: 'vote', ...(doc.teamDrill && { voteNoteIds: [...voteOn] }) }),
      }
    }),

    /**
     * Keep counts and anonymous choices from the same snapshot in one write. The round's
     * source revision prevents a slow earlier cast or undo overwriting the final tally.
     * A vote stays with the update it was first recorded under, even on a later read.
     */
    tally: (sessionId, kind, roundId, counts, { rev, key, choices } = {}) => change(sessionId, (doc) => {
      if (doc.state === 'closed' || !roundId || !doc.ownRounds?.includes(roundId)) return null
      const voting = kind === 'votes'
      if (doc.teamDrill && (roundId !== doc.ownRounds.at(-1) ||
          (voting ? doc.phase !== 'vote' || key !== decisionKey(doc) : doc.phase !== 'round'))) return null
      if (rev != null && doc.roundRevisions?.[roundId] >= rev) return null
      const field = voting ? 'voteRounds' : 'ideaRounds'
      const fields = {}
      if (rev != null) fields.roundRevisions = { ...doc.roundRevisions, [roundId]: rev }
      if (JSON.stringify(doc[field]?.[roundId] || {}) !== JSON.stringify(counts || {}))
        fields[field] = { ...doc[field], [roundId]: { ...counts } }
      if (voting && key && choices) {
        const at = doc.voteKeys?.[roundId] || key
        fields.voteKeys = { ...doc.voteKeys, [roundId]: at }
        fields.decisions = { ...doc.decisions, [at]: choices.slice(0, 5).map(c => ({
          text: String(c.text || '').slice(0, 160), dots: Number(c.dots) || 0,
        })) }
      }
      return Object.keys(fields).length ? fields : null
    }),

    /**
     * End the run: each participant who joined and took part is credited (creditOf). → the closed session and who was
     * credited ([{ userId, guest }]). Closing again changes nothing.
     */
    async close(sessionId, { moves = {}, by = null, resolution, expected } = {}) {
      const credited = []
      let closedNow = false
      const session = await change(sessionId, (doc, at) => {
        credited.length = 0
        closedNow = doc.state !== 'closed'
        if (!closedNow) return null
        if (doc.teamDrill && expected && (expected.phase !== doc.phase || expected.key !== decisionKey(doc)))
          throw fail(409, 'wrong_update', 'The exercise has moved on. Review the current update before ending it.')
        const participants = {}
        const merged = { ...doc, moves: { ...(doc.moves || {}), ...moves } }
        const ready = !doc.teamDrill || rehearsalProgress(doc).ready
        for (const [userId, p] of Object.entries(doc.participants)) {
          const contributions = contributionsOf(merged, userId)
          const done = doc.teamDrill
            ? ready && Boolean(p.joinedAt) && contributions.ideas + contributions.votes > 0
            : creditOf({ ...p, contributions })
          participants[userId] = { ...p, contributions, credited: done }
          if (done) credited.push({ userId, guest: Boolean(p.guest) })
        }
        // Progress is stored separately. Save the obligation with the closed run so
        // a failed write or interrupted request cannot lose earned participation.
        const creditSync = doc.teamDrill && credited.length
          ? { pending: credited.map(p => p.userId), retryAt: at + CREDIT_RETRY_MS } : null
        return {
          ...recordDecision(doc, resolution, by, at), state: 'closed', live: false, phase: 'closed',
          closedAt: new Date(at), closedBy: by, participants, moves: merged.moves,
          ...(creditSync && { creditSync }),
        }
      })
      return { session, credited, closedNow }
    },

    // Many participants may refresh the same run. Only one request retries each
    // minute, and only unconfirmed writes. Course progress is itself idempotent.
    async claimCredits(sessionId) {
      let claimed = false
      const session = await change(sessionId, (doc, at) => {
        claimed = doc.state === 'closed' && !!doc.creditSync?.pending.length && doc.creditSync.retryAt <= at
        if (!claimed) return null
        return { creditSync: { ...doc.creditSync, retryAt: at + CREDIT_RETRY_MS } }
      })
      return { session, claimed }
    },

    confirmCredits: (sessionId, saved) => change(sessionId, doc => {
      if (!doc.creditSync) return null
      const pending = doc.creditSync.pending.filter(id => !saved.has(id))
      if (pending.length === doc.creditSync.pending.length) return null
      return { creditSync: pending.length ? { ...doc.creditSync, pending } : null }
    }),

    setDebrief: (sessionId, noteId) => change(sessionId, () => ({ debriefNoteId: noteId })),

    removeSlate: (slateIds) => collection.deleteMany({ slateId: { $in: slateIds } }),
    removeCourse: (projectId) => collection.deleteMany({ projectId }),
  }
}
