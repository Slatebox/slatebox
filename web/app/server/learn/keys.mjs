// The answers of a slate's knowledge checks, kept on the server: one document per slate, its _id the slate's, with
// each board's answers by the keyRef its answer rule names ({ boards: { main: { 'k-q1': { lane: 'c2' } } } }).
//
// They are kept here and NOT on the board on purpose. A board reaches everyone who can open the slate, by every read
// path there is (the live document, slates.get, exports, the library, versions and snapshots, MCP), so a board never
// holds an answer: its answer rule says only where the answer is kept. Only people who may edit the slate read or
// write this store (server/actions/learn.mjs checks it; learn.submit grades with it on the server, so a learner
// never receives it). Every write is read, merged and written only if nothing changed since the read (rev).
// No Meteor here: the store takes a MongoDB driver collection (server/learn/meteor.js gives it the real one).
//
// An entry's shape is the engine's (readQuizKey checks it against the board before it is kept here; a compiled
// course's keys sit in its pack's secrets, never on its client slates: course-compile.mjs forClient leaves them out):
//   single, truefalse  { lane }                multi  { lanes: [laneId] }        sort  { lanes: { chipId: laneId } }
//   order, rank        { order: [cardId] }     match  { pairs: { chipId: laneId } }
//   place (timeline)   { at: { chipId: value }, tolerance?: { full, half } }
//   estimate           { value, tolerance?: { kind: 'ratio' | 'abs', full, half } }
//   tree               { parent: { cardId: parentId } }
//   slot (a flow)      { slot: { stationId: cardId }, captions?: { stationId: words } }
// Once a learner's answer is graded, what a reveal draws from the key (the truth) goes to that learner alone, in their
// answer's release (component-answers.mjs releaseFor): never on the board, never in anyone else's state.

export class LearnError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'LearnError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}

const TRIES = 8
const slug = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/

export function createLearnKeys({ collection, now = () => Date.now() }) {
  if (!collection) throw new Error('createLearnKeys needs a collection')
  const read = (slateId) => collection.findOne({ _id: slateId })

  /** A board's answers and the store's revision: { keys, rev } ({}, 0 when none are kept). */
  async function boardKeys(slateId, boardId) {
    const doc = await read(slateId)
    return { keys: structuredClone(doc?.boards?.[boardId] ?? {}), rev: doc?.rev ?? 0 }
  }

  /**
   * Keep answers for one board, merged over the ones it has (a keyRef given null is taken away). The caller has
   * checked them against the board (the engine's readQuizKey). → { keys, rev }.
   */
  async function set(slateId, boardId, keys, { by = null } = {}) {
    if (!slug.test(String(boardId))) throw new LearnError(400, 'invalid_request', 'Name the board by its id.')
    for (const keyRef of Object.keys(keys || {})) if (!slug.test(keyRef)) throw new LearnError(400, 'invalid_request', 'A keyRef is a short slug.')
    for (let attempt = 0; attempt < TRIES; attempt += 1) {
      const doc = await read(slateId)
      const boards = structuredClone(doc?.boards ?? {})
      const merged = { ...(boards[boardId] ?? {}) }
      for (const [keyRef, entry] of Object.entries(keys || {})) {
        if (entry === null) delete merged[keyRef]
        else merged[keyRef] = structuredClone(entry)
      }
      boards[boardId] = merged
      const fields = { boards, updatedAt: new Date(now()), updatedBy: by }
      if (!doc) {
        try {
          await collection.insertOne({ _id: slateId, rev: 1, ...fields })
          return { keys: merged, rev: 1 }
        } catch (error) {
          if (error?.code === 11000) continue
          throw error
        }
      }
      const result = await collection.updateOne({ _id: slateId, rev: doc.rev }, { $set: { ...fields, rev: doc.rev + 1 } })
      if (result.matchedCount) return { keys: merged, rev: doc.rev + 1 }
    }
    throw new LearnError(409, 'busy', 'Many people changed these answers at once. Try again.')
  }

  return {
    read,
    boardKeys,
    set,
    /** A slate deleted for good takes its answers with it. */
    remove: (slateId) => collection.deleteOne({ _id: slateId }),
  }
}
