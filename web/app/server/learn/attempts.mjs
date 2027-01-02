// Attempts at a knowledge check (learnAttempts): one document per attempt, a learner's own.
//
// A learner answers by moving chips into columns. Those placements are theirs alone: they are kept here, never on the
// board (the board everyone sees does not move), and only the learner reads them. One attempt per person per check is
// open at a time; learn.submit grades it on the server (the engine's gradeQuiz, with the answers from the key store)
// and closes it, and the next start opens attempt n + 1. Every write names the revision it was made on (rev) and is
// written only if nothing changed since, and one person (with their agents) may change their attempts on a slate at
// most ATTEMPT_RATE times a minute.
//
// via: 'app' while only the person has touched the attempt; 'agent' once an agent started, answered or submitted it.
// An attempt an agent touched is practice: it never earns a certificate (Learn U4 checks via).
// No Meteor here: the store takes a MongoDB driver collection (server/learn/meteor.js).
import { createHash } from 'node:crypto'
import { LearnError } from './keys.mjs'

const TRIES = 8
// How fast one person (with their agents) may start, answer and submit attempts on one slate.
export const ATTEMPT_RATE = Object.freeze({ count: 60, windowMs: 60_000 })
// The most attempts one person keeps at one check (each retry is one more).
export const ATTEMPT_LIMIT = 200

/** Who answers: a person by their account, a guest by their guest account (claimed when they sign up: claimGuest). */
export const learnerOf = (principal) => {
  if (!principal?.userId) throw new LearnError(401, 'unauthorized', 'Sign in, or open the slate as a guest, to take a knowledge check.')
  return principal.kind === 'guest' ? { userId: null, guestId: principal.userId, key: 'guest:' + principal.userId } : { userId: principal.userId, guestId: null, key: 'user:' + principal.userId }
}

export function createLearnAttempts({ collection, now = () => Date.now(), rate = ATTEMPT_RATE }) {
  if (!collection) throw new Error('createLearnAttempts needs a collection')
  const recent = new Map()
  function take(slateId, learner) {
    const at = now()
    const key = slateId + '\u0000' + learner.key
    const times = (recent.get(key) || []).filter((t) => at - t < rate.windowMs)
    if (times.length >= rate.count) {
      recent.set(key, times)
      const retryAfter = Math.max(1, Math.ceil((times[0] + rate.windowMs - at) / 1000))
      throw new LearnError(429, 'rate_limited', `You are answering very fast. Wait ${retryAfter} seconds and try again.`, { retryAfter })
    }
    times.push(at)
    recent.set(key, times)
    if (recent.size > 5000) for (const [k, list] of recent) if (!list.some((t) => at - t < rate.windowMs)) recent.delete(k)
  }

  // An attempt's id is made from the check, the learner and its number, so two starts at once open one attempt.
  const idOf = (slateId, boardId, learner, n) => createHash('sha256').update([slateId, boardId, learner.key, n].join('\u0000')).digest('hex').slice(0, 24)
  const mine = (slateId, boardId, learner) => collection.find({ slateId, boardId, learner: learner.key }).toArray()
    .then((docs) => docs.sort((a, b) => a.n - b.n))

  async function own(attemptId, slateId, learner, boardId) {
    const doc = typeof attemptId === 'string' ? await collection.findOne({ _id: attemptId }) : null
    // Someone else's attempt (or one at another board) is not found: placements are their own.
    if (!doc || doc.slateId !== slateId || doc.learner !== learner.key || (boardId && doc.boardId !== boardId)) throw new LearnError(404, 'not_found', 'There is no attempt of yours with that id on this slate.')
    return doc
  }

  async function write(doc, fields) {
    const result = await collection.updateOne({ _id: doc._id, rev: doc.rev }, { $set: { ...fields, rev: doc.rev + 1 } })
    if (!result.matchedCount) return null
    return { ...doc, ...fields, rev: doc.rev + 1 }
  }

  return {
    mine,

    /** The open attempt at this check, or a new one (n + 1 after the last). `counted`: it uses up a badge check's attempt. */
    async start(slate, boardId, learner, { via = 'app', projectId = null, courseVersion = null, counted = false } = {}) {
      take(slate._id, learner)
      for (let attempt = 0; attempt < TRIES; attempt += 1) {
        const docs = await mine(slate._id, boardId, learner)
        const open = docs.find((doc) => doc.state === 'open')
        if (open) {
          if (via === 'agent' && open.via !== 'agent') return (await write(open, { via: 'agent' })) ?? (await collection.findOne({ _id: open._id }))
          return open
        }
        if (docs.length >= ATTEMPT_LIMIT) throw new LearnError(409, 'too_many_attempts', `You have made ${ATTEMPT_LIMIT} attempts at this check.`)
        const n = (docs.at(-1)?.n ?? 0) + 1
        const doc = {
          _id: idOf(slate._id, boardId, learner, n), slateId: slate._id, shareId: slate.shareId, boardId, projectId, courseVersion,
          userId: learner.userId, guestId: learner.guestId, learner: learner.key, placements: [], rev: 1, state: 'open', score: null, max: null,
          perQuestion: null, keyRev: null, via, n, startedAt: new Date(now()), submittedAt: null,
          // a badge check's attempt graded under its attempt rules (assessment.mjs attemptWindow counts only these)
          ...(counted && { counted: true }),
        }
        try {
          await collection.insertOne(doc)
          return doc
        } catch (error) {
          if (error?.code === 11000) continue
          throw error
        }
      }
      throw new LearnError(409, 'busy', 'Your attempt changed while it was opened. Try again.')
    },

    /** The learner's placements, all at once, on the revision they were made on. `check` reads them against the board. */
    async answer(slate, learner, { attemptId, boardId, placements, rev, via = 'app' }, check = (value) => value) {
      take(slate._id, learner)
      const doc = await own(attemptId, slate._id, learner, boardId)
      if (doc.state !== 'open') throw new LearnError(409, 'attempt_submitted', 'That attempt was submitted. Start a new attempt to try again.')
      if (!Number.isInteger(rev) || rev !== doc.rev) throw new LearnError(409, 'stale', 'Your answers changed somewhere else. Read the attempt again and answer on its latest revision.', { rev: doc.rev })
      const read = check(placements)
      const saved = await write(doc, { placements: read, ...(via === 'agent' && { via: 'agent' }) })
      if (!saved) throw new LearnError(409, 'stale', 'Your answers changed somewhere else. Read the attempt again and answer on its latest revision.')
      return saved
    },

    /**
     * Close an attempt with its grade: `grade(attempt)` → { score, max, perQuestion, keyRev, kept? }, all in one write
     * (kept: a badge check's rules, form and review, enrollments.mjs recordCheckAttempt). Submitting a submitted
     * attempt again answers with its result (a retry of the same request), and grades nothing.
     */
    async submit(slate, learner, { attemptId, boardId, via = 'app' }, grade) {
      take(slate._id, learner)
      for (let attempt = 0; attempt < TRIES; attempt += 1) {
        const doc = await own(attemptId, slate._id, learner, boardId)
        if (doc.state === 'submitted') return { doc, again: true }
        const result = await grade(doc)
        const saved = await write(doc, {
          state: 'submitted', score: result.score, max: result.max, perQuestion: result.perQuestion, keyRev: result.keyRev, ...(result.kept || {}),
          submittedAt: new Date(now()), ...(via === 'agent' && { via: 'agent' }),
        })
        if (saved) return { doc: saved, again: false }
      }
      throw new LearnError(409, 'busy', 'Your attempt changed while it was submitted. Try again.')
    },

    /** A stop of a failed attempt's review was looked at (check-guide.mjs): the first time stands. Their own attempt only. */
    async reviewed(attemptId, learner, stopId) {
      if (!/^[A-Za-z0-9_~-]{1,96}$/.test(String(stopId))) return
      const field = `review.done.${stopId}`
      await collection.updateOne({ _id: attemptId, learner: learner.key, [field]: { $exists: false } }, { $set: { [field]: new Date(now()) } })
    },

    /**
     * A guest signs up: their attempts become their account's (Learn U3). An attempt keeps its id; a later attempt is
     * numbered after the last of both. -> how many came over.
     */
    async claimGuest(guestId, userId) {
      // the same id (signed up in place) only marks the attempts the member's
      if (!guestId || !userId) return 0
      const result = await collection.updateMany({ guestId }, { $set: { guestId: null, userId, learner: 'user:' + userId } })
      return result?.modifiedCount ?? 0
    },

    /** Everyone's attempts at a check (for its editors): scores only, never anyone's placements. */
    async everyone(slateId, boardId) {
      const docs = await collection.find({ slateId, boardId }).toArray()
      return docs.sort((a, b) => (a.learner === b.learner ? a.n - b.n : a.learner < b.learner ? -1 : 1))
    },
  }
}
