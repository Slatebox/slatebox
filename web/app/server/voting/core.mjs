// Dot voting and the shared timer on a slate, kept on the server (one document per slate, its _id
// the slate's). Votes are kept here and not in the slate's live document (Yjs) on purpose: the
// live document reaches every screen on the slate, and a round's dots stay hidden until the reveal.
// Each screen reads its own view (votes.get, the votes.forSlate publication), made by voteView.
//
// Every change is read, checked by the rules (imports/api/common/voting.mjs) and written only if
// nothing changed since the read (rev), so two dots cast at once can never pass the budget.
// No Meteor here: the store takes a MongoDB driver collection (server/voting/meteor.js).
import { documentWrites, waitForWriter, WRITE_ATTEMPTS } from '../common/document-writes.mjs'
import { castRefusal, nextTimer, roundSettings, withCast } from '../../imports/api/common/voting.mjs'

export class VoteError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'VoteError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}

// How fast one person (with their agents) may add or take back dots on one slate: enough to vote
// and change their mind, never a loop that makes every screen on the slate read it again.
export const CAST_LIMIT = Object.freeze({ count: 30, windowMs: 60_000 })
// A summary asked for and not yet recorded is taken as failed after this long (the next ask runs).
const SUMMARY_CLAIM_MS = 60_000

export function createVoting({ collection, now = () => Date.now(), newId, castLimit = CAST_LIMIT }) {
  if (!collection) throw new Error('createVoting needs a collection')
  const id = newId || (() => Math.random().toString(36).slice(2, 12))
  // Casts per slate and voter in the last window (this server's memory; every surface casts through here).
  const casts = new Map()
  function takeCast(slateId, voterId) {
    const at = now()
    const key = slateId + '\u0000' + voterId
    const recent = (casts.get(key) || []).filter((t) => at - t < castLimit.windowMs)
    if (recent.length >= castLimit.count) {
      casts.set(key, recent)
      const retryAfter = Math.max(1, Math.ceil((recent[0] + castLimit.windowMs - at) / 1000))
      throw new VoteError(429, 'rate_limited', `You are changing your dots very fast. Wait ${retryAfter} seconds and try again.`, { retryAfter })
    }
    recent.push(at)
    casts.set(key, recent)
    // Keep the map small: forget voters with nothing in the window.
    if (casts.size > 5000) for (const [k, times] of casts) if (!times.some((t) => at - t < castLimit.windowMs)) casts.delete(k)
  }

  const read = (slateId) => collection.findOne({ _id: slateId })

  // Read, change, write when unchanged; again when someone else wrote first.
  const enqueue = documentWrites()
  const change = (slate, edit) => enqueue(slate._id, () => update(slate, edit))
  async function update(slate, edit) {
    for (let attempt = 0; attempt < WRITE_ATTEMPTS; attempt += 1) {
      if (attempt > 1) await waitForWriter(attempt)
      const doc = (await read(slate._id)) || null
      const at = now()
      const next = edit(doc ? { round: doc.round ?? null, timer: doc.timer ?? null } : { round: null, timer: null }, at)
      if (!next) return doc
      const fields = { shareId: slate.shareId, round: next.round ?? null, timer: next.timer ?? null, updatedAt: new Date(at) }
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
    throw new VoteError(409, 'busy', 'Many people changed the vote at once. Try again.')
  }

  const refuse = (refusal) => { throw new VoteError(refusal.status, refusal.code, refusal.message) }

  return {
    read,

    /**
     * A new round. While a round is on the slate (open, or revealed), it is refused unless replace is
     * true: replacing removes that round and everyone's dots, which a person agrees to first (the bar
     * asks; an agent's script is held for its person). seconds starts the timer too.
     */
    async start(slate, by, { budget, perNote, seconds, replace = false, keepOpen = false, teamDrill = false } = {}) {
      let settings
      try { settings = roundSettings({ budget, perNote }) } catch (error) { throw new VoteError(400, 'invalid_request', error.message) }
      return change(slate, (state, at) => {
        if (state.round && (!replace || (keepOpen && state.round.status === 'open')))
          refuse({ status: 409, code: 'vote_in_progress', message: 'There is a vote on this slate already. Clear it first, or start again with replace to remove it and everyone\'s dots.' })
        let timer = state.timer
        if (seconds !== undefined) {
          try { timer = nextTimer(state.timer, 'start', { seconds, now: at }) } catch (error) { throw new VoteError(400, 'invalid_request', error.message) }
        }
        return {
          timer,
          round: { id: id(), status: 'open', ...settings, ...(teamDrill && { teamDrill: true }), startedBy: by.label, startedById: by.userId, startedAt: at, revealedAt: null, ballots: {} },
        }
      })
    },

    /** One dot on a note, or one taken back (remove). The voter is the person (their agents included). */
    async cast(slate, voter, noteId, { remove = false, noteExists = true, roundId } = {}) {
      takeCast(slate._id, voter.userId)
      return change(slate, (state) => {
        if (roundId && roundId !== state.round?.id) throw new VoteError(409, 'wrong_update', 'The vote has changed. Check the current update.')
        const refusal = castRefusal(state.round, voter.userId, noteId, { remove, noteExists })
        if (refusal) refuse(refusal)
        return { ...state, round: withCast(state.round, voter.userId, noteId, { remove, agent: voter.agent }) }
      })
    },

    /** Close the round and show the tallies. Revealing twice is the same reveal. */
    reveal(slate, { roundId, beforeReveal } = {}) {
      return change(slate, (state, at) => {
        if (roundId && roundId !== state.round?.id) throw new VoteError(409, 'wrong_update', 'The vote has changed. Check the current update.')
        if (!state.round) refuse({ status: 409, code: 'no_vote', message: 'There is no vote on this slate to reveal.' })
        if (state.round.status === 'revealed') return null
        // A rehearsal checks turnout on the exact revision we are closing, including on retries.
        beforeReveal?.(state.round)
        return { ...state, round: { ...state.round, status: 'revealed', revealedAt: at } }
      })
    },

    /**
     * Before the Slatebox agent is asked to summarize the round roundId: claim it, so one round gets one
     * summary (again: true asks for another). Answers { claimed: true } when this caller asks, or
     * { claimed: false, summary } with the summary already asked for (a retry, or a second click).
     */
    async claimSummary(slate, roundId, { again = false } = {}) {
      let answer = null
      await change(slate, (state, at) => {
        const round = state.round
        if (!round || round.id !== roundId) refuse({ status: 409, code: 'no_vote', message: 'The vote changed. Read it again, then summarize.' })
        const asked = round.summary
        const pending = asked && !asked.taskId && at - asked.at < SUMMARY_CLAIM_MS
        if (asked && (pending || (asked.taskId && !again))) { answer = { claimed: false, summary: asked }; return null }
        answer = { claimed: true }
        return { ...state, round: { ...round, summary: { at, taskId: null, text: '' } } }
      })
      return answer
    },

    /** The summary task asked for, recorded on its round (or the claim let go when taskId is null). */
    recordSummary(slate, roundId, { taskId = null, text = '' } = {}) {
      return change(slate, (state, at) => {
        const round = state.round
        if (!round || round.id !== roundId) return null
        return { ...state, round: { ...round, summary: taskId ? { at, taskId, text } : null } }
      })
    },

    /** Remove the round and its dots (the timer stays). */
    clear(slate) {
      return change(slate, (state) => (state.round ? { ...state, round: null } : null))
    },

    /** Start, pause, resume or reset the shared timer. */
    timer(slate, action, { seconds } = {}) {
      return change(slate, (state, at) => {
        try {
          return { ...state, timer: nextTimer(state.timer, action, { seconds, now: at }) }
        } catch (error) {
          throw new VoteError(action === 'start' ? 400 : 409, action === 'start' ? 'invalid_request' : 'timer_state', error.message)
        }
      })
    },

    /** Everything kept for this slate goes (the slate was deleted). */
    remove(slateId) {
      return collection.deleteOne({ _id: slateId })
    },
  }
}
