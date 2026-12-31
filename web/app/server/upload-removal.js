// The Meteor side of common/upload-removal.mjs: the queue (uploadRemovals), the file store, the
// reference check over the database, and the sweep that runs the queue every hour on each server
// (each item is claimed, so two servers never run the same one). admin.orphanPhotos runs the orphan
// sweep: a dry run by default (counts only), apply: true queues what nothing names.
import { Meteor } from 'meteor/meteor'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { singleton } from './singleton'
import CONSTANTS from '../imports/api/common/constants'
import { AgentSuggestions, SlatePresentations, Slates, SystemSettings } from '../imports/api/common/models'
import { createOrphanSweep, createPreviewLook, createUploadRemoval, previewOf, uploadKeysIn, uploadKeysOfSlates, uploadKeysOfTrash } from './common/upload-removal.mjs'
import { createFileKeyReferences, FILE_KEYS_001, FILE_KEYS_INDEX, isReference, NOT_REFERENCES } from './common/file-keys.mjs'
import { ensureIndexes } from './indexes/ensure.mjs'
import { slateOfPicture, slatePicturesShown } from './common/slate-own-picture.mjs'
import { stampFileKeys } from './file-keys-writes'
import { dateFolder } from './common/upload-keys.mjs'
import { deleteStoredFile, listPreviews, listUploadFolder, listUploadsOf, storedFileBase, storedFileCdn } from './common/fileStore'
import { createCdnInvalidator } from './common/cdn-invalidation.mjs'
import { isInstanceAdmin } from './permissions'
import { accountLeft, accountPartDone } from './removal-hooks.mjs'

export const UploadRemovals = new Mongo.Collection('uploadRemovals')
const queueRows = () => UploadRemovals.rawCollection()

// The reference check (common/file-keys.mjs): one indexed query per collection that may name a file, by the fileKeys
// every document carries (stamped by the backfill, migrations/file-keys-001.mjs, and by the check itself for a
// document written since). Until the backfill is done it answers "used" and the sweep claims nothing.
export { NOT_REFERENCES }

function database() {
  return MongoInternals.defaultRemoteCollectionDriver().mongo.db
}

async function referencingCollections() {
  const collections = await database().listCollections({}, { nameOnly: true }).toArray()
  return collections.filter(({ name, type }) => type !== 'view' && isReference(name)).map(({ name }) => name)
}

let backfilled = false
async function fileKeysReady() {
  if (!backfilled) backfilled = Boolean(await SystemSettings.findOneAsync({ _id: FILE_KEYS_001 }, { fields: { _id: 1 } }))
  return backfilled
}

export const fileKeyReferences = createFileKeyReferences({
  collections: referencingCollections,
  collection: (name) => database().collection(name),
  stamp: stampFileKeys,
  ready: fileKeysReady,
  // a collection read for the first time gets its fileKeys index (the common ones are declared in indexes/sweeps.mjs)
  ensureIndex: (name) => ensureIndexes({ collection: (n) => database().collection(n), specs: [[name, FILE_KEYS_INDEX]], log: { info() {}, warn: (line) => console.warn(line) } }),
  log: (message, details) => console.log(`[upload-removal] ${message}`, details),
})

// A file queued again keeps the later wait ($max); an account is queued as asked.
const queuedFile = ({ _id, dueAt, ...item }) => ({ filter: { _id }, update: { $set: { ...item, queuedAt: Date.now() }, $unset: { failure: '' }, $max: { dueAt } }, upsert: true })
const queue = {
  put(item) {
    const { filter, update, upsert } = queuedFile(item)
    return item.kind === 'file' ? queueRows().updateOne(filter, update, { upsert }) : queueRows().replaceOne(filter, { ...item, queuedAt: Date.now() }, { upsert })
  },
  putFiles: (items) => queueRows().bulkWrite(items.map((item) => ({ updateOne: queuedFile(item) })), { ordered: false }),
  async claim({ at, limit, leaseMs }) {
    const items = []
    while (items.length < limit) {
      const item = await queueRows().findOneAndUpdate(
        { dueAt: { $lte: at } },
        { $set: { dueAt: at + leaseMs } },
        { sort: { dueAt: 1 }, returnDocument: 'after', includeResultMetadata: false }
      )
      if (!item) break
      items.push(item)
    }
    return items
  },
  // Only the row this run claimed: one released again meanwhile (a new dueAt) keeps its new wait.
  done: (item) => queueRows().deleteOne({ _id: item._id, dueAt: item.dueAt }),
  later: (item, { dueAt, attempts, failure }) => queueRows().updateOne({ _id: item._id, dueAt: item.dueAt }, { $set: { dueAt, attempts, failure } }),
  waiting: queuedFiles,
  suggested: suggestedFiles,
  sooner: (slateIds, dueAt) => queueRows().updateMany({ suggestedOn: { $in: slateIds } }, { $min: { dueAt } }),
}

const log = (message, details) => console.log(`[upload-removal] ${message}`, details)

// With files in the bucket behind a CloudFront distribution (aws.cloudFrontDistributionId), what is
// removed is dropped from the CDN too. Files kept in the database (a self-host) have no CDN.
const cdnConfig = storedFileCdn()
const cdn = cdnConfig ? createCdnInvalidator({ ...cdnConfig, log }) : null
// Said once at start, so the logs show whether removed files are dropped from the CDN.
if (Meteor.settings.aws?.imageBucket) {
  log(cdnConfig ? 'CDN invalidation on' : 'CDN invalidation off (no aws.cloudFrontDistributionId); cached copies expire within a day', {})
}

// The preview pictures a published presentation shows (its own, or one it was copied with long ago), by their address.
// except(name, doc): a presentation that does not count (file-keys.mjs isUsed), asked with all of it.
async function previewsShown(keys, { except = null } = {}) {
  const base = storedFileBase()
  const rows = await SlatePresentations.rawCollection().find({ isPublished: true, imageUrl: { $in: keys.map((key) => `${base}/${key}`) } }, except ? {} : { projection: { imageUrl: 1 } }).toArray()
  return rows.filter((row) => !except?.('slatePresentations', row)).map((row) => row.imageUrl.slice(base.length + 1))
}

// Previews and the pictures of slates are asked for by their address, every other file by the reference check.
async function isUsed(keys, options) {
  const previews = [...keys].filter(previewOf), pictures = [...keys].filter(slateOfPicture)
  const others = previews.length || pictures.length ? new Set([...keys].filter((key) => !previewOf(key) && !slateOfPicture(key))) : keys
  const used = others.size ? await fileKeyReferences.isUsed(others, options) : new Set()
  if (previews.length) for (const key of await previewsShown(previews, options)) used.add(key)
  if (pictures.length) for (const key of await slatePicturesShown(Slates.rawCollection(), pictures, storedFileBase())) used.add(key)
  return used
}

export const uploadRemoval = createUploadRemoval({
  queue,
  files: { listUploadsOf, remove: (key) => deleteStoredFile(key) },
  isUsed,
  ready: fileKeysReady,
  cdn,
  log,
})

let running = null
let saidWaiting = false
// One run at a time on this server, started only by the hourly singleton below.
function sweepSoon() {
  if (running) return running
  running = uploadRemoval.sweep()
    .then((out) => {
      if (out?.waiting && !saidWaiting) log('sweep waits for the file keys backfill (file-keys-001)', {})
      saidWaiting = saidWaiting || Boolean(out?.waiting)
    })
    .catch((error) => log('sweep failed; it runs again within the hour', { name: error?.name }))
    .finally(() => { running = null })
  return running
}

/** Files a save or a suggestion stopped using (notBefore: not checked before then; suggestedOn: the suggestion's slate). Never throws. */
export function releaseUploads(keys, options) {
  if (!keys?.length) return Promise.resolve()
  return uploadRemoval.released(keys, options).catch((error) => log('could not queue released uploads', { name: error?.name }))
}

/** The files the suggestions on these slates name, as the slates are deleted for good and the suggestions with them. Never throws. */
export const releaseSuggestedOn = (slateIds, keys) => uploadRemoval.gone(keys, slateIds).catch((error) => log('could not queue suggested uploads', { name: error?.name }))

/**
 * One file a person took away on purpose (a photo added by link), or one whose adding did not go through (photos/store.js):
 * gone at once, the CDN's copy too, when nothing names it. Named by something still, or the store did not answer: queued like
 * any other, so it goes when the last name does.
 * Never throws.
 */
export async function removeUploadNow(key) {
  try {
    if (!(await fileKeyReferences.isUsed(new Set([key]))).size) {
      if (await deleteStoredFile(key) !== false) await cdn?.invalidate([key])
      return
    }
  } catch (error) {
    log('could not remove an upload now', { name: error?.name })
  }
  await releaseUploads([key])
}

/** Preview pictures of presentations that go, or are drawn anew (upload-removal.mjs previews). Throws when they could not be queued. */
export const queuePreviews = (keys, options) => (keys?.length ? uploadRemoval.previews(keys, options) : Promise.resolve())

/** An earlier picture of a public slate (common/slate-own-picture.mjs): it stays on the list without a day, until they are let go. */
export const keepEarlierPicture = (slateId, key) => queueRows().updateOne({ _id: `preview:${key}` }, { $set: { kind: 'file', key, ofSlate: slateId, attempts: 0, queuedAt: Date.now() }, $unset: { dueAt: '' } }, { upsert: true })
/** Its earlier pictures are let go: the next sweep takes them. */
export const releaseEarlierPictures = (slateId) => queueRows().updateMany({ ofSlate: slateId }, { $set: { dueAt: Date.now() } })

/** The files these documents show, which are being deleted for good: looked at in three days. Throws when that could not be written down. */
export async function releaseUploadsOfGone(docs) {
  const keys = new Set()
  for (const doc of docs) uploadKeysIn(doc).forEach((key) => keys.add(key))
  if (keys.size) await uploadRemoval.gone([...keys])
}

/** One preview picture nothing shows any more: gone at once, the CDN's copy too; queued when the store did not answer. Never throws. */
export async function removePreviewNow(key) {
  try {
    if (await deleteStoredFile(key) !== false) await cdn?.invalidate([key])
  } catch (error) {
    log('could not remove a preview now', { name: error?.name })
    await queuePreviews([key]).catch((failed) => log('could not queue a preview', { name: failed?.name }))
  }
}

/** The files documents show (what is removed with an account). Never throws. */
export async function releaseUploadsOfDocs(docs) {
  try {
    const keys = new Set()
    for (const doc of docs) uploadKeysIn(doc).forEach((key) => keys.add(key))
    await releaseUploads([...keys])
  } catch (error) {
    log('could not read the slates\' uploads', { name: error?.name })
  }
}

/**
 * The files the slates in these rows of the trash show, about to be deleted for good. A database error reaches the caller:
 * the rows are still there, so it is tried again and no picture is left behind in the store.
 */
export async function releaseUploadsOfTrash(rows, trash) {
  await uploadRemoval.gone(await uploadKeysOfTrash(trash, rows))
}

/**
 * The slates matching selector are about to be deleted for good: the files they show, and the photos agents
 * suggested on them (their suggestions go with them, suggestions-removal.js), are removed after three days when
 * nothing else shows them. Never throws.
 */
export async function releaseUploadsOfSlates(selector) {
  try {
    const { keys } = await uploadKeysOfSlates({ slates: Slates.rawCollection(), suggestions: AgentSuggestions.rawCollection() }, selector)
    await uploadRemoval.gone(keys)
  } catch (error) {
    log('could not read the slates\' uploads', { name: error?.name })
  }
}

/**
 * An account was removed: its uploads are queued, and removed by the next hourly sweep (one server, singleton below,
 * one reference check for every account it claims). Never throws and never waits for the file store or the check,
 * so the account removal answers at once.
 */
export async function removeUploadsOfAccount(user) {
  try {
    await uploadRemoval.accountRemoved({ userId: user?._id, createdAt: user?.createdAt })
  } catch (error) {
    log('could not queue the account\'s uploads', { name: error?.name })
    // the daily job queues them (account-data/leftovers.mjs), looking from the first upload day
    await accountLeft(user?._id, ACCOUNT_UPLOADS)
    return
  }
  // queued: taken off what is left of the account, if a try before did not queue them (a guest's, run again)
  await accountPartDone(user?._id, ACCOUNT_UPLOADS)
}
/** The part an account's uploads make of what is left of it (account-data/leftovers.mjs). */
export const ACCOUNT_UPLOADS = 'uploads'
/** What the daily job runs for that part: the account's day is not known any more, so every day is looked at. */
export const queueUploadsOfGone = (userId) => uploadRemoval.accountRemoved({ userId, createdAt: undefined })

// Which of these files wait on the queue now for being released (not those of a slate deleted for good, gone:), read a thousand at a time.
async function queuedFiles(keys) {
  const found = new Set()
  for (let i = 0; i < keys.length; i += 1000) {
    const ids = keys.slice(i, i + 1000).map((key) => `file:${key}`)
    // eslint-disable-next-line no-await-in-loop -- one page after another keeps each query small
    await queueRows().find({ _id: { $in: ids } }, { projection: { key: 1 } }).forEach((row) => { found.add(row.key) })
  }
  return found
}

// Which of these files wait on the queue now because an agent suggested them on some slate.
async function suggestedFiles(keys) {
  const found = new Set()
  for (let i = 0; i < keys.length; i += 1000) {
    // eslint-disable-next-line no-await-in-loop -- one page after another keeps each query small
    await queueRows().find({ key: { $in: keys.slice(i, i + 1000) }, suggestedOn: { $exists: true } }, { projection: { key: 1 } }).forEach((row) => { found.add(row.key) })
  }
  return found
}

// The orphan sweep reads every day folder from the first upload day, unless asked to start later.
const FIRST_UPLOAD_DAY = Date.UTC(2015, 0, 1)
const orphanSweep = createOrphanSweep({
  listFolder: listUploadFolder,
  isUsed: fileKeyReferences.isUsed,
  release: (keys) => uploadRemoval.released(keys),
  queued: async (keys) => new Set([...await queuedFiles(keys), ...await suggestedFiles(keys)]),
  dateFolder,
  log,
})
let sweepingOrphans = null

// The previews without a presentation: counted, and removed only where settings.uploads.removeOldPreviews is true.
const previewLook = createPreviewLook({
  listPreviews,
  existing: async (ids) => (await SlatePresentations.rawCollection().find({ _id: { $in: ids } }, { projection: { _id: 1 } }).toArray()).map((row) => row._id),
  queue: (keys) => queuePreviews(keys),
  remove: () => Meteor.settings.uploads?.removeOldPreviews === true,
  log,
})
// And the presentations without a slate: counted only.
async function countWithoutSlate() {
  const db = database(), slates = db.collection('slates')
  const shares = (await SlatePresentations.rawCollection().aggregate([{ $match: { 'learn.compiled': { $ne: true } } }, { $group: { _id: '$slateShareId', count: { $sum: 1 } } }]).toArray()).filter((one) => typeof one._id === 'string')
  let left = 0
  for (let i = 0; i < shares.length; i += 1000) {
    const page = shares.slice(i, i + 1000), of = { shareId: { $in: page.map((one) => one._id) } }
    const there = new Set()
    // eslint-disable-next-line no-await-in-loop -- one page after another keeps each query small
    for (const rows of [slates, db.collection('slateTrash'), slates]) for (const row of await rows.find(of, { projection: { shareId: 1 } }).toArray()) there.add(row.shareId)
    for (const one of page) if (!there.has(one._id)) left += one.count
  }
  log('presentations without their slate', { presentations: shares.reduce((sum, one) => sum + one.count, 0), withoutSlate: left })
}

Meteor.methods({
  /**
   * The orphan photo sweep, for a server administrator: { apply, since } (since: a date, the first
   * upload day by default). Answers counts only. One run at a time on this server.
   */
  async [CONSTANTS.methods.admin.orphanPhotos]({ apply = false, since = FIRST_UPLOAD_DAY } = {}) {
    if (!this.userId || (await isInstanceAdmin(this.userId)) !== true) throw new Meteor.Error('denied', 'Only an administrator of this server can sweep stored photos.')
    if (typeof apply !== 'boolean' || !Number.isFinite(new Date(since).getTime())) throw new Meteor.Error('invalid', 'apply is true or false; since is a date.')
    if (sweepingOrphans) throw new Meteor.Error('busy', 'A sweep is already running on this server. Try again when it ends.')
    // It reads the whole file store: the caller's other methods do not wait for it.
    this.unblock()
    sweepingOrphans = orphanSweep.run({ apply, since: new Date(since).getTime() })
    try {
      return await sweepingOrphans
    } finally {
      sweepingOrphans = null
    }
  },
})

// The queue's index is declared in server/indexes/sweeps.mjs. The hourly sweep runs on one server (singleton).
Meteor.startup(() => {
  singleton('uploads.removal', 60 * 60 * 1000, sweepSoon, { firstAfterMs: 2 * 60 * 1000 })
  // once a day: it lists a folder of the store for every day there is
  singleton('uploads.previews', 24 * 60 * 60 * 1000, () => previewLook().then(countWithoutSlate).catch((error) => log('the look for previews failed', { name: error?.name })), { firstAfterMs: 15 * 60 * 1000 })
})
