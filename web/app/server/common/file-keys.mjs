// The upload keys each document names, kept on the document as `fileKeys: [String]` with a multikey index, so the
// upload-removal reference check is one indexed query per collection (and a second one for what nobody named) instead of a
// read of every document of every collection (speed P1-2, 2026-12-14). MIT, runs without Meteor (scripts/upload-removal.test.mjs); the Meteor side is
// server/file-keys-writes.js (the writes) and server/upload-removal.js (the check).
//
// How fileKeys stays true without every write path computing it:
//   - every write to a collection that may name a file (any collection not in NOT_REFERENCES) drops fileKeys: an
//     update gets `$unset: { fileKeys: '' }`, a replacement or an insert loses its fileKeys field (a copy of a
//     document never carries the original's list). A document without fileKeys is "unstamped";
//   - the reference check reads, per collection, the documents whose fileKeys name one of the keys asked about AND
//     every unstamped document (`fileKeys: null` matches a missing field, by the same index). An unstamped document
//     is read whole, as the old check read every document, then stamped with the keys it names;
//   - a stamp is written only if the document is still exactly what was read ($expr $eq $$ROOT): a write in between
//     leaves it unstamped, to be read whole next time. A stamp is never older than the document it describes;
//   - a leased one-time backfill (migrations/file-keys-001.mjs) stamps every document. Until it has finished
//     (SystemSettings FILE_KEYS_001), the check answers that every key is used, and the sweep waits.
// So a wrong answer needs a write that bypasses the driver (none in the app: file-keys-writes.js wraps the driver's
// own Collection methods, which Meteor's collections and every rawCollection() use).
import { uploadKeysIn } from './upload-removal.mjs'
import { createPace } from './paced.mjs'
import { smallSteps } from './memory-room.mjs'

export const FILE_KEYS = 'fileKeys'
export const FILE_KEYS_001 = 'migration:file-keys-001'
/** The multikey index every referencing collection carries (server/indexes/sweeps.mjs, and made on first use). */
export const FILE_KEYS_INDEX = Object.freeze({ fileKeys: 1 })
export const READ_BATCH = 200
/** The backfill pauses BACKFILL_PAUSE_MS after every BACKFILL_BATCH documents and logs progress every BACKFILL_LOG_EVERY. */
export const BACKFILL_BATCH = 500
export const BACKFILL_PAUSE_MS = 50
export const BACKFILL_LOG_EVERY = 10000
/** It reads so many at a time: a library version can be 1 MB, and a first start stamps all it has just written, on servers of 1 GB. */
export const BACKFILL_READ = 5

// Collections that never hold what a person sees (a slate, a snapshot, a library item, a suggestion, a team's
// logo...), so the reference check does not read them and their writes are left alone. Every other collection is
// read: a new one is checked until it is listed here, so a new place that keeps a picture keeps it safe.
export const NOT_REFERENCES = new Set([
  'uploadRemovals', // the removal queue names the keys it is checking
  'files.files', 'files.chunks', // the stored files themselves (self-hosted servers)
  'slateEvents', 'boardChanges', 'meterEvents', 'meterHolds', 'meterTotals', 'walletLedger', 'wallets', 'stripeEvents',
  'aiAudit', 'audit', 'aiControlAudit', 'cachedImages', 'nounProjectResults', 'nounProjectResultsMetaData',
  'startupLeases', // start-up and singleton leases
  'photoLinks', 'photoLinkCounts', // links people add photos through, and their limits (the photos waiting are in linkPhotos, which is read)
  'slateReportCases', // decisions about reported slates; they name the files set aside for one, until they go or come back
  'endedConnections', // apps whose connection is over, by id, until what they left is forgotten (server/connections)
  // Delivery channels, not places a picture is kept (2026-12-14: the backfill read all 818k + 150k of them on PROD).
  // collaboration holds a slate's live edits; a canvas reads only those dated after its own last save
  // (publications.js, collaboration: dated $gt asOfDate), so an edit that is saved lives on in the slate, which is read.
  // Nothing writes it any more either (permissions.js: no Collaboration.allow, no server insert; live edits go through
  // the relay): the newest PROD row is dated 2025-01-20.
  // aiContent holds an agent request's streamed rows; the canvas that asked applies them to the slate and saves it
  // (AIContentListener), and nothing shows a row again after its request. A picture either names is kept by the
  // slate (or its snapshots, read too) once saved, and the wait before a file goes outlasts any unsaved edit: 7 days
  // (GRACE_MS), and 3 after a slate was deleted for good (GONE_MS).
  'collaboration', 'aiContent',
])

/** Whether writes to this collection keep fileKeys true and the check reads it. */
export const isReference = (name) => typeof name === 'string' && !!name && !name.startsWith('system.') && !NOT_REFERENCES.has(name)

/** The documents a check of `keys` reads in one collection: those naming one of them, and every unstamped one. */
export const referenceQuery = (keys) => ({ $or: [{ fileKeys: { $in: [...keys] } }, { fileKeys: null }] })

/** The keys a document names, its own fileKeys left out. */
export function keysOfDocument(doc) {
  if (!doc || typeof doc !== 'object') return new Set()
  const { fileKeys, ...rest } = doc // eslint-disable-line no-unused-vars
  return uploadKeysIn(rest)
}

/** The stamp's filter: the document as it was read, exactly ($literal: a value starting with $ is not a path). */
export const stampFilter = (doc) => ({ _id: doc._id, $expr: { $eq: ['$$ROOT', { $literal: doc }] } })
export const stampUpdate = (keys) => ({ $set: { fileKeys: [...keys].sort() } })

// ---- the writes ----------------------------------------------------------------------------------------------------

const dropsKey = (path) => path === FILE_KEYS || path.startsWith(`${FILE_KEYS}.`)

function withoutFileKeys(doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc) || !Object.keys(doc).some(dropsKey)) return doc
  const copy = {}
  for (const [key, value] of Object.entries(doc)) if (!dropsKey(key)) copy[key] = value
  return copy
}

/** An insert's document loses its fileKeys in place (the driver sets _id on the caller's object; keep it the same). */
export function insertWithoutFileKeys(doc) {
  if (doc && typeof doc === 'object' && FILE_KEYS in doc) delete doc[FILE_KEYS]
  return doc
}

export const isOperatorUpdate = (update) => !!update && typeof update === 'object' && !Array.isArray(update) && Object.keys(update).some((key) => key.startsWith('$'))

/**
 * An update as the app wrote it → the same update that also drops fileKeys. A pipeline gets a last $unset stage; an
 * operator update loses any fileKeys path it names (a copy's $set or $setOnInsert never writes a stale list) and gets
 * `$unset: { fileKeys: '' }`; a replacement document loses its fileKeys field.
 */
export function updateDroppingFileKeys(update) {
  if (Array.isArray(update)) return [...update, { $unset: FILE_KEYS }]
  if (!isOperatorUpdate(update)) return withoutFileKeys(update)
  const out = {}
  for (const [op, value] of Object.entries(update)) {
    const kept = op.startsWith('$') ? withoutFileKeys(value) : value
    if (kept && typeof kept === 'object' && !Array.isArray(kept) && !Object.keys(kept).length && op !== '$unset') continue
    out[op] = kept
  }
  out.$unset = { ...(out.$unset || {}), [FILE_KEYS]: '' }
  return out
}

/** bulkWrite's operations, each made to drop fileKeys like its own method. */
export function bulkDroppingFileKeys(operations) {
  if (!Array.isArray(operations)) return operations
  return operations.map((op) => {
    if (op?.insertOne) return { insertOne: { ...op.insertOne, document: insertWithoutFileKeys(op.insertOne.document) } }
    if (op?.updateOne) return { updateOne: { ...op.updateOne, update: updateDroppingFileKeys(op.updateOne.update) } }
    if (op?.updateMany) return { updateMany: { ...op.updateMany, update: updateDroppingFileKeys(op.updateMany.update) } }
    if (op?.replaceOne) return { replaceOne: { ...op.replaceOne, replacement: withoutFileKeys(op.replaceOne.replacement) } }
    return op
  })
}

export const WRAPPED_METHODS = Object.freeze(['insertOne', 'insertMany', 'updateOne', 'updateMany', 'replaceOne', 'findOneAndUpdate', 'findOneAndReplace', 'bulkWrite'])

/**
 * Wrap a driver Collection prototype's write methods so a write to a referencing collection drops fileKeys.
 * → { stamp(collection, filter, update) }: the one write that sets fileKeys, through the original updateOne.
 * Installing twice is a no-op (the first wrapping stays).
 */
export function installFileKeysWrites(proto, { references = isReference } = {}) {
  if (proto.__fileKeysOriginals) return { stamp: (coll, filter, update) => proto.__fileKeysOriginals.updateOne.call(coll, filter, update) }
  const originals = {}
  for (const method of WRAPPED_METHODS) originals[method] = proto[method]
  Object.defineProperty(proto, '__fileKeysOriginals', { value: originals })
  const wrap = (method, change) => {
    const original = originals[method]
    if (typeof original !== 'function') return
    proto[method] = function wrapped(...args) {
      // an unbound call (this undefined) or a collection that names no file goes through as it was
      if (this && references(this.collectionName)) args = change(args)
      return original.apply(this, args)
    }
  }
  wrap('insertOne', ([doc, ...rest]) => [insertWithoutFileKeys(doc), ...rest])
  wrap('insertMany', ([docs, ...rest]) => [Array.isArray(docs) ? docs.map(insertWithoutFileKeys) : docs, ...rest])
  for (const method of ['updateOne', 'updateMany', 'findOneAndUpdate']) wrap(method, ([filter, update, ...rest]) => [filter, updateDroppingFileKeys(update), ...rest])
  for (const method of ['replaceOne', 'findOneAndReplace']) wrap(method, ([filter, replacement, ...rest]) => [filter, withoutFileKeys(replacement), ...rest])
  wrap('bulkWrite', ([operations, ...rest]) => [bulkDroppingFileKeys(operations), ...rest])
  return { stamp: (coll, filter, update) => originals.updateOne.call(coll, filter, update) }
}

// ---- the check and the backfill --------------------------------------------------------------------------------------

/**
 * deps:
 *   collections  async () → the names of the collections to read (every referencing collection)
 *   collection   name → a driver collection (find)
 *   stamp        (collection, filter, update) → the stamp write (installFileKeysWrites' stamp)
 *   ready        async () → whether the backfill has finished
 *   room         async () → asked before each document of the backfill: gives back what the ones before took
 *   ensureIndex  optional async (name) → make the fileKeys index on a collection read for the first time
 * → { isUsed(keys) → Set, backfill() → { stamped, unchanged, failed } }
 */
export function createFileKeyReferences({ collections, collection, stamp, ready, ensureIndex = null, log = () => {}, pace = null, room = smallSteps() }) {
  const indexed = new Set()
  async function indexedCollection(name) {
    if (ensureIndex && !indexed.has(name)) {
      await ensureIndex(name)
      indexed.add(name)
    }
    return collection(name)
  }

  // Stamp an unstamped document with the keys it names. A document changed since it was read is left unstamped.
  async function stampOne(coll, doc, keys) {
    if (doc?._id === undefined) return false
    try {
      const out = await stamp(coll, stampFilter(doc), stampUpdate(keys))
      return Boolean(out?.modifiedCount ?? out?.matchedCount)
    } catch (error) {
      log('file keys not stamped', { name: error?.name })
      return false
    }
  }

  /**
   * The keys of `keys` any document names: one indexed query per referencing collection. A key counts as named by nothing only
   * when two looks, one after the other, find nobody: what the first one did not find is asked once more, and only that.
   * except(name, doc): a document that does not count (a removed slate's own, slate-reports/files.mjs).
   */
  async function isUsed(keys, { except = null } = {}) {
    const asked = keys instanceof Set ? keys : new Set(keys)
    if (!asked.size) return new Set()
    // until the backfill is done, an unstamped document is not yet in the index's sense of "names nothing": all used
    if (!(await ready())) return new Set(asked)
    const names = (await collections()).filter(isReference)
    const found = await namedIn(names, asked, except)
    const open = new Set([...asked].filter((key) => !found.has(key)))
    if (open.size) for (const key of await namedIn(names, open, except)) found.add(key)
    return found
  }

  // One look through these collections, one after another: the keys of `asked` a document there names.
  async function namedIn(names, asked, except) {
    const found = new Set()
    for (const name of names) {
      const coll = await indexedCollection(name)
      const cursor = coll.find(referenceQuery(asked), { batchSize: READ_BATCH })
      try {
        for await (const doc of cursor) {
          if (except?.(name, doc)) continue
          if (Array.isArray(doc.fileKeys)) {
            for (const key of doc.fileKeys) if (asked.has(key)) found.add(key)
            continue
          }
          const own = keysOfDocument(doc)
          for (const key of own) if (asked.has(key)) found.add(key)
          await stampOne(coll, doc, own)
        }
      } finally {
        await cursor.close?.().catch?.(() => {})
      }
    }
    return found
  }

  /**
   * Stamp every unstamped document of every referencing collection (the one-time backfill, under a lease). Paced
   * (common/paced.mjs): a pause after every BACKFILL_BATCH documents, so the one mongod serves the app meanwhile, and a
   * progress line every BACKFILL_LOG_EVERY and at the end of each collection. A rerun reads only unstamped documents.
   */
  async function backfill() {
    const report = { stamped: 0, unchanged: 0, failed: [] }
    const names = (await collections()).filter(isReference)
    const step = pace || createPace({ batch: BACKFILL_BATCH, pauseMs: BACKFILL_PAUSE_MS, logEvery: BACKFILL_LOG_EVERY, log: (line, details) => log(`file keys backfill ${line}`, details) })
    for (const [at, name] of names.entries()) {
      const where = { collection: name, of: `${at + 1}/${names.length}` }
      try {
        const coll = await indexedCollection(name)
        const cursor = coll.find({ fileKeys: null }, { batchSize: BACKFILL_READ })
        let read = 0
        try {
          for await (const doc of cursor) {
            await room()
            if ((await stampOne(coll, doc, keysOfDocument(doc)))) report.stamped += 1
            else report.unchanged += 1
            read += 1
            await step.tick(where)
          }
        } finally {
          await cursor.close?.().catch?.(() => {})
        }
        if (read) log('file keys backfill collection done', { ...where, read, stamped: report.stamped, unchanged: report.unchanged })
      } catch (error) {
        report.failed.push(name)
        log('file keys backfill failed', { collection: name, name: error?.name })
      }
    }
    return report
  }

  return { isUsed, backfill }
}
