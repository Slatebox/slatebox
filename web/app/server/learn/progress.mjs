// A learner's progress through a course (learnProgress): one document per learner per course, its _id the project's
// and the learner's (projectId + ':' + userId, or the guest account's id for a guest, claimed when they sign up).
//
// It keeps what the server saw, step by step, never a verdict a page sent: when a step was first opened (seenAt), when
// it was last opened (openedAt), when a lesson had been open long enough (dwellAt, from openedAt on the server's clock),
// when an overview's deck reached its last slide (lastSlideAt), a check's best scores (best: any attempt, bestApp: the
// learner's own, never an agent's practice) and a group exercise's credit. Which steps are done is worked out from
// these (imports/api/common/learn/course-model.mjs deriveProgress); doneAt and completedAt are kept the first time.
// Every write is read, changed and written only if nothing changed since the read (rev).
// No Meteor here: the store takes a MongoDB driver collection (server/learn/meteor.js).
import { LearnError } from './keys.mjs'

const TRIES = 8
// How often one learner may tell the server what they saw, in one course.
export const SEEN_RATE = Object.freeze({ count: 120, windowMs: 60_000 })

export const progressId = (projectId, learner) => projectId + ':' + (learner.userId || learner.guestId)

export function createLearnProgress({ collection, now = () => Date.now(), rate = SEEN_RATE, onProjectComplete = null }) {
  if (!collection) throw new Error('createLearnProgress needs a collection')
  const recent = new Map()
  function take(projectId, learner) {
    const at = now()
    const key = projectId + '\u0000' + learner.key
    const times = (recent.get(key) || []).filter((t) => at - t < rate.windowMs)
    if (times.length >= rate.count) {
      recent.set(key, times)
      const retryAfter = Math.max(1, Math.ceil((times[0] + rate.windowMs - at) / 1000))
      throw new LearnError(429, 'rate_limited', `Slow down a little. Wait ${retryAfter} seconds and try again.`, { retryAfter })
    }
    times.push(at)
    recent.set(key, times)
    if (recent.size > 5000) for (const [k, list] of recent) if (!list.some((t) => at - t < rate.windowMs)) recent.delete(k)
  }

  const get = (projectId, learner) => collection.findOne({ _id: progressId(projectId, learner) })

  // Notify once, only on the write that first marks completion. A reporting
  // failure cannot hold up a participant's credit or certificate.
  function saved(previous, next) {
    if (onProjectComplete && !previous?.completedAt && next.completedAt && next.userId && !next.projectId.startsWith('lib:')) {
      Promise.resolve().then(() => onProjectComplete(next)).catch(() => {})
    }
    return next
  }

  /**
   * Change a learner's progress: change(doc) gets a copy (a fresh one for the first write) and returns the fields to
   * set, or null for nothing. → the document as written (or as it is when nothing changed).
   */
  async function update(projectId, learner, change, { limit = true } = {}) {
    if (limit) take(projectId, learner)
    const _id = progressId(projectId, learner)
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      const doc = await collection.findOne({ _id })
      const base = doc ?? {
        _id, projectId, learner: learner.key, userId: learner.userId ?? null, guestId: learner.guestId ?? null,
        courseVersion: 0, steps: {}, startedAt: new Date(now()), completedAt: null, credentialId: null, rev: 0,
      }
      const fields = await change(structuredClone(base))
      // nothing to keep: the progress as it is (null for a learner who has done nothing yet)
      if (!fields) return doc
      const next = { ...base, ...fields, updatedAt: new Date(now()) }
      if (!doc) {
        try {
          await collection.insertOne({ ...next, rev: 1 })
          return saved(doc, { ...next, rev: 1 })
        } catch (error) {
          if (error?.code === 11000) continue
          throw error
        }
      }
      const { _id: _ignored, rev: _rev, ...set } = next
      const result = await collection.updateOne({ _id, rev: doc.rev }, { $set: { ...set, rev: doc.rev + 1 } })
      if (result.matchedCount) return saved(doc, { ...next, rev: doc.rev + 1 })
    }
    throw new LearnError(409, 'busy', 'Your progress changed somewhere else at the same moment. Try again.')
  }

  return {
    get,
    update,
    /** Every course this learner has started, newest first. */
    async mine(learner) {
      const docs = await collection.find(learner.userId ? { userId: learner.userId } : { guestId: learner.guestId }).toArray()
      return docs.sort((a, b) => new Date(b.updatedAt || b.startedAt || 0) - new Date(a.updatedAt || a.startedAt || 0))
    },
    /** Everyone's progress in a course (its managers' report: Learn U4). */
    everyone: (projectId) => collection.find({ projectId }).toArray(),

    /**
     * A guest signs up: their progress becomes their account's. Where the account already has progress in the same
     * course, the two are merged step by step (the first time seen, anything done, the best scores), the first
     * completion stands and a certificate either earned is kept.
     * → how many courses came over.
     */
    async claimGuest(guestId, userId) {
      if (!guestId || !userId) return 0
      if (guestId === userId) {
        // signed up in place (the same id): the progress is already under it; it is only marked the member's
        const result = await collection.updateMany({ guestId }, { $set: { guestId: null, userId, learner: 'user:' + userId } })
        return result?.modifiedCount ?? 0
      }
      const docs = await collection.find({ guestId }).toArray()
      let moved = 0
      for (const doc of docs) {
        const member = { userId, guestId: null, key: 'user:' + userId }
        await update(doc.projectId, member, (mine) => {
          const steps = { ...mine.steps }
          for (const [stepId, fact] of Object.entries(doc.steps || {})) steps[stepId] = mergeFacts(steps[stepId], fact)
          return {
            steps,
            courseVersion: Math.max(mine.courseVersion || 0, doc.courseVersion || 0),
            startedAt: earliest(mine.startedAt, doc.startedAt),
            completedAt: earliest(mine.completedAt, doc.completedAt),
            // a certificate either of them earned is kept
            credentialId: mine.credentialId ?? doc.credentialId ?? null,
          }
        }, { limit: false })
        await collection.deleteOne({ _id: doc._id })
        moved += 1
      }
      return moved
    },
    /** A course taken away (its project deleted, or its course record removed for good) takes everyone's progress. */
    removeCourse: (projectId) => collection.deleteMany({ projectId }),
    /** A deleted account takes its progress. */
    removeLearner: (id) => collection.deleteMany({ $or: [{ userId: id }, { guestId: id }] }),
  }
}

const time = (value) => (value ? new Date(value).getTime() : NaN)
function earliest(a, b) {
  if (!a) return b ?? null
  if (!b) return a
  return time(a) <= time(b) ? a : b
}
const better = (a, b) => {
  if (!a) return b ?? null
  if (!b) return a
  const pa = a.max ? a.score / a.max : 0
  const pb = b.max ? b.score / b.max : 0
  return pb > pa ? b : a
}

/** One step's facts, two learners' worth (a guest's and their account's) as one. */
export function mergeFacts(a = {}, b = {}) {
  if (!a) return { ...b }
  if (!b) return { ...a }
  return {
    ...a,
    ...b,
    seenAt: earliest(a.seenAt, b.seenAt),
    openedAt: [a.openedAt, b.openedAt].filter(Boolean).sort((x, y) => time(y) - time(x))[0] ?? null,
    dwellAt: earliest(a.dwellAt, b.dwellAt),
    lastSlideAt: earliest(a.lastSlideAt, b.lastSlideAt),
    doneAt: earliest(a.doneAt, b.doneAt),
    best: better(a.best, b.best),
    bestApp: better(a.bestApp, b.bestApp),
    attempts: (a.attempts || 0) + (b.attempts || 0),
    credited: a.credited === true || b.credited === true,
  }
}
