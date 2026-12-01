// Dot voting and the shared timer on a slate, kept on the server (one document per slate, its _id
// the slate's). Votes are kept here and not in the slate's live document (Yjs) on purpose: the
// live document reaches every screen on the slate, and a round's dots stay hidden until the reveal.
// Each screen reads its own view (votes.get, the votes.forSlate publication), made by voteView.
//
// Every change is read, checked by the rules (imports/api/common/voting.mjs) and written only if
// nothing changed since the read (rev), so two dots cast at once can never pass the budget.
// No Meteor here: the store takes a MongoDB driver collection (server/voting/meteor.js).
import { castRefusal, nextTimer, roundSettings, withCast } from '../../imports/api/common/voting.mjs'

export class VoteError extends Error {
  constructor(status, code, message) {
    super(message)
    this.name = 'VoteError'
    this.status = status
    this.code = code
  }
}

const TRIES = 8

export function createVoting({ collection, now = () => Date.now(), newId }) {
  if (!collection) throw new Error('createVoting needs a collection')
  const id = newId || (() => Math.random().toString(36).slice(2, 12))

  const read = (slateId) => collection.findOne({ _id: slateId })

  // Read, change, write when unchanged; again when someone else wrote first.
  async function change(slate, edit) {
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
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

    /** A new round, replacing any round before it (its dots go). seconds starts the timer too. */
    start(slate, by, { budget, perNote, seconds } = {}) {
      let settings
      try { settings = roundSettings({ budget, perNote }) } catch (error) { throw new VoteError(400, 'invalid_request', error.message) }
      return change(slate, (state, at) => {
        let timer = state.timer
        if (seconds !== undefined) {
          try { timer = nextTimer(state.timer, 'start', { seconds, now: at }) } catch (error) { throw new VoteError(400, 'invalid_request', error.message) }
        }
        return {
          timer,
          round: { id: id(), status: 'open', ...settings, startedBy: by.label, startedById: by.userId, startedAt: at, revealedAt: null, ballots: {} },
        }
      })
    },

    /** One dot on a note, or one taken back (remove). The voter is the person (their agents included). */
    cast(slate, voter, noteId, { remove = false, noteExists = true } = {}) {
      return change(slate, (state) => {
        const refusal = castRefusal(state.round, voter.userId, noteId, { remove, noteExists })
        if (refusal) refuse(refusal)
        return { ...state, round: withCast(state.round, voter.userId, noteId, { remove }) }
      })
    },

    /** Close the round and show the tallies. Revealing twice is the same reveal. */
    reveal(slate) {
      return change(slate, (state, at) => {
        if (!state.round) refuse({ status: 409, code: 'no_vote', message: 'There is no vote on this slate to reveal.' })
        if (state.round.status === 'revealed') return null
        return { ...state, round: { ...state.round, status: 'revealed', revealedAt: at } }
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
