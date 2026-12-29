// What stays of a saved edit's receipt (slateOperationRuns) once its words have had their time (RUN_WORDS_MS,
// imports/api/common/slate-operation-runs.mjs): who saved it, on which slate, under which key, at which revision. That is
// enough to refuse a request sent again, to number the slate's edits and to say that it is too late to undo one. The plan,
// what the person asked for, what was there before and after, the answer and the change to a board's cards are gone.
// Only a receipt that says until when (wordsUntil) is looked at. No Meteor here: edit-receipts-meteor.js runs it.
import { createHash } from 'node:crypto'
import { RUN_WORDS_MS } from '../imports/api/common/slate-operation-runs.mjs'

/** The fields that stay: ids, numbers, fingerprints and times. A field that is not here goes. */
export const STAYS = Object.freeze(['_id', 'userId', 'tokenId', 'slateId', 'slateShareId', 'boardId', 'idempotencyKey', 'workshopFingerprint', 'createMapFingerprint',
  'inviteFingerprint', 'inviteId', 'revision', 'beforeRevision', 'afterRevision', 'stepOf', 'undoes', 'undoneBy', 'undoneAt', 'redoneAt', 'gone', 'savedAtOnce', 'claimedAt', 'replaced', 'restored', 'createdAt', 'expiresAt'])
// An undo that began in time still writes to its edit's receipt as it ends: the words go a little after nobody may ask for them.
export const ENDING_MS = 10 * 60_000
const BATCH = 200
const LANES = 10

/** Whether it is too late to read this receipt's words: to undo its edit, make it again, or be answered with them. */
export const pastWords = (receipt, at) => Boolean(receipt) && at - new Date(receipt.createdAt).getTime() >= RUN_WORDS_MS

export const UNDO_TOO_LATE = 'That edit was saved more than three days ago, so it is too late to undo it. Nothing was changed.'
/** What a request sent again under its key is told then. */
export const doneBefore = (what = 'Read the slate to see it.') => `The request with this key was carried out more than three days ago, and its answer is not kept that long. Nothing was done again. ${what} Use a new key for a new request.`

// (an edit slates.undo could take back is still found by it, as the newest of its caller's, and says that it is too late;
// a server of an earlier version says that it was too large)
const TOO_LATE = Object.freeze({ notes: {}, connectors: {}, settings: {}, tooLarge: true, tooLate: true })
export const withoutWords = (receipt) => ({
  ...Object.fromEntries(STAYS.filter((key) => Object.hasOwn(receipt, key)).map((key) => [key, receipt[key]])),
  ...(Object.hasOwn(receipt, 'undoneBy') && { undoable: structuredClone(TOO_LATE) }),
  wordsGone: true,
})

/** runs: the raw collection. sweep() → how many receipts lost their words. */
export function createEditReceipts({ runs, now = Date.now }) {
  return {
    async sweep() {
      const due = { wordsUntil: { $lte: new Date(now() - ENDING_MS) } }, projection = Object.fromEntries(STAYS.map((key) => [key, 1]))
      let done = 0
      for (;;) {
        const rows = await runs.find(due, { projection, limit: BATCH }).toArray() // eslint-disable-line no-await-in-loop
        for (let i = 0; i < rows.length; i += LANES) await Promise.all(rows.slice(i, i + LANES).map((row) => runs.replaceOne({ _id: row._id, ...due }, withoutWords(row)))) // eslint-disable-line no-await-in-loop
        done += rows.length
        if (rows.length < BATCH) return done
      }
    },
  }
}

/** The id of the receipt for a slate made under a key: the record of deleted slates keeps it when the slate is gone (madeBy). */
export const createReceiptId = (tokenId, key) => 'create-map-' + createHash('sha256').update(JSON.stringify([tokenId, key])).digest('hex')

/**
 * After a receipt is written: it goes again when its slate was deleted for good meanwhile (the slate's other receipts went
 * then). slates, trash, runs: raw collections; recorded(slateId): whether that slate is recorded as deleted for good, which is
 * done before anything of it goes. A slate put back from the trash between two of these looks is seen by the last. → whether it went
 */
export function createReceiptCheck({ runs, slates, trash, recorded }) {
  const there = (rows, _id) => rows.findOne({ _id }, { projection: { _id: 1 } })
  return async (slateId) => {
    if (typeof slateId !== 'string' || await there(slates, slateId)) return false
    if (!await recorded(slateId) && (await there(trash, slateId) || await there(slates, slateId))) return false
    await runs.deleteMany({ slateId })
    return true
  }
}
