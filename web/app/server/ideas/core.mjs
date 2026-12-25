// Private ideas on a slate (a private round), kept on the server: one document per slate, its _id the
// slate's. The ideas are kept here and NOT in the slate or its live document (Yjs) on purpose: the
// live document reaches every screen on the slate through the collaboration relay, and a round's
// ideas reach nobody but their author until the reveal. Each screen reads its own view (ideas.get,
// the ideas.forSlate publication), made by ideasView.
//
// The reveal is two steps around the slate's save (server/actions/ideas.mjs): claimReveal marks the
// round revealing (so two reveals at once draw the ideas once), and finishReveal records the notes and
// drops the ideas, authors included; releaseReveal puts the round back when the save fails.
// Every change is read, checked by the rules (imports/api/common/private-ideas.mjs) and written only if
// nothing changed since the read (rev). No Meteor here: the store takes a MongoDB driver collection.
import { documentWrites, waitForWriter, WRITE_ATTEMPTS } from '../common/document-writes.mjs'
import { ideaRefusal, ideaRoundSettings, ideaTurnout, withIdea } from '../../imports/api/common/private-ideas.mjs'

export class IdeaError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'IdeaError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}

// How fast one person (with their agents) may add or take back ideas on one slate.
export const IDEA_RATE = Object.freeze({ count: 30, windowMs: 60_000 })
// A reveal or a grouping asked for and not finished is taken as failed after this long.
const CLAIM_MS = 60_000

export function createIdeas({ collection, now = () => Date.now(), newId, rate = IDEA_RATE }) {
  if (!collection) throw new Error('createIdeas needs a collection')
  const id = newId || (() => Math.random().toString(36).slice(2, 12))
  const recent = new Map()
  function take(slateId, userId) {
    const at = now()
    const key = slateId + '\u0000' + userId
    const times = (recent.get(key) || []).filter((t) => at - t < rate.windowMs)
    if (times.length >= rate.count) {
      recent.set(key, times)
      const retryAfter = Math.max(1, Math.ceil((times[0] + rate.windowMs - at) / 1000))
      throw new IdeaError(429, 'rate_limited', `You are changing your ideas very fast. Wait ${retryAfter} seconds and try again.`, { retryAfter })
    }
    times.push(at)
    recent.set(key, times)
    if (recent.size > 5000) for (const [k, list] of recent) if (!list.some((t) => at - t < rate.windowMs)) recent.delete(k)
  }

  const read = (slateId) => collection.findOne({ _id: slateId })
  const refuse = (refusal) => { throw new IdeaError(refusal.status, refusal.code, refusal.message) }

  const enqueue = documentWrites()
  const change = (slate, edit) => enqueue(slate._id, () => update(slate, edit))
  async function update(slate, edit) {
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      if (attempt > 1) await waitForWriter(attempt)
      const doc = (await read(slate._id)) || null
      const at = now()
      const next = edit(doc?.round ?? null, at)
      if (next === undefined) return doc
      const fields = { shareId: slate.shareId, round: next, updatedAt: new Date(at) }
      if (!doc) {
        try {
          await collection.insertOne({ _id: slate._id, rev: 1, ...fields })
          return { _id: slate._id, rev: 1, ...fields }
        } catch (error) {
          if (error?.code === 11000) continue
          throw error
        }
      }
      const result = await collection.updateOne({ _id: slate._id, rev: doc.rev }, { $set: { ...fields, rev: doc.rev + 1 } })
      if (result.matchedCount) return { _id: slate._id, ...fields, rev: doc.rev + 1 }
    }
    throw new IdeaError(409, 'busy', 'Many people changed the round at once. Try again.')
  }

  return {
    read,

    /** A new round. Refused while one is on the slate unless replace (which drops its private ideas). */
    start(slate, by, { prompt, anonymous, replace = false, keepOpen = false, teamDrill = false } = {}) {
      const settings = ideaRoundSettings({ prompt, anonymous })
      return change(slate, (round, at) => {
        if (round && round.status === 'revealing' && at - (round.claimAt ?? 0) < CLAIM_MS)
          refuse({ status: 409, code: 'reveal_in_progress', message: 'The round is being revealed now. Wait a moment.' })
        if (round && (!replace || (keepOpen && round.status !== 'revealed')))
          refuse({ status: 409, code: 'round_in_progress', message: 'There is a private round on this slate already. Clear it first, or start again with replace (it removes everyone\'s private ideas).' })
        return { id: id(), status: 'open', ...settings, ...(teamDrill && { teamDrill: true }), startedBy: by.label || '', startedById: by.userId || null, startedAt: at, revealedAt: null, ideas: [] }
      })
    },

    /** One private idea added (text), or taken back (remove: its id). The author is the person. */
    async add(slate, author, { text, remove = null, roundId } = {}) {
      take(slate._id, author.userId)
      let added = null
      const doc = await change(slate, (round, at) => {
        if (roundId && round?.id !== roundId) throw new IdeaError(409, 'wrong_update', 'The private round changed. Review the current update.')
        const refusal = ideaRefusal(round, author.userId, { text, remove })
        if (refusal) refuse(refusal)
        added = remove ? null : id()
        return withIdea(round, author.userId, { id: added, text, at, remove, agent: author.agent })
      })
      return { doc, ideaId: added }
    },

    /**
     * Claim the reveal of the open round: { claimed: true, round } with every idea, for the caller to
     * draw; { claimed: false, doc } when it is revealed already (revealing twice is one reveal).
     */
    async claimReveal(slate, { roundId } = {}) {
      let answer = null
      const doc = await change(slate, (round, at) => {
        if (roundId && round?.id !== roundId) throw new IdeaError(409, 'wrong_update', 'The private round changed. Review the current update.')
        if (!round) refuse({ status: 409, code: 'no_round', message: 'There is no private round on this slate to reveal.' })
        if (round.status === 'revealed') { answer = { claimed: false }; return undefined }
        if (round.status === 'revealing' && at - (round.claimAt ?? 0) < CLAIM_MS)
          refuse({ status: 409, code: 'reveal_in_progress', message: 'The round is being revealed now. Read it again in a moment.' })
        answer = { claimed: true }
        return { ...round, status: 'revealing', claimAt: at }
      })
      return { ...answer, doc, round: doc?.round ?? null }
    },

    /** The reveal is drawn: the notes are kept, the ideas and their authors go. */
    finishReveal(slate, roundId, { noteIds }) {
      return change(slate, (round, at) => {
        if (!round || round.id !== roundId) return undefined
        const { ideas, people } = ideaTurnout({ ...round, status: 'open' })
        const { ideas: _dropped, claimAt: _claim, ...kept } = round
        return { ...kept, status: 'revealed', revealedAt: at, count: ideas, people, noteIds: [...noteIds] }
      })
    },

    /** The reveal could not be drawn: the round is open again, with every idea. */
    releaseReveal(slate, roundId) {
      return change(slate, (round) => {
        if (!round || round.id !== roundId || round.status !== 'revealing') return undefined
        const { claimAt: _claim, ...kept } = round
        return { ...kept, status: 'open' }
      })
    },

    /** Before the Slatebox agent is asked to group the revealed round: one grouping per round unless again. */
    async claimCluster(slate, roundId, { again = false } = {}) {
      let answer = null
      await change(slate, (round, at) => {
        if (!round || round.id !== roundId) refuse({ status: 409, code: 'no_round', message: 'The round changed. Read it again, then group.' })
        const asked = round.cluster
        const pending = asked && !asked.taskId && at - asked.at < CLAIM_MS
        if (asked && (pending || (asked.taskId && !again))) { answer = { claimed: false, cluster: asked }; return undefined }
        answer = { claimed: true }
        return { ...round, cluster: { at, taskId: null, text: '' } }
      })
      return answer
    },

    recordCluster(slate, roundId, { taskId = null, text = '' } = {}) {
      return change(slate, (round, at) => {
        if (!round || round.id !== roundId) return undefined
        return { ...round, cluster: taskId ? { at, taskId, text } : null }
      })
    },

    /** Remove the round (an open round's private ideas go with it; revealed notes stay on the slate). */
    clear(slate) {
      return change(slate, (round, at) => {
        if (!round) return undefined
        if (round.status === 'revealing' && at - (round.claimAt ?? 0) < CLAIM_MS)
          refuse({ status: 409, code: 'reveal_in_progress', message: 'The round is being revealed now. Wait a moment.' })
        return null
      })
    },

    remove(slateId) {
      return collection.deleteOne({ _id: slateId })
    },
  }
}
