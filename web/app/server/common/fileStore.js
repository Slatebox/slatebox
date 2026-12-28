// Every file the app keeps (an upload, an image the server draws) goes through here. With an S3
// bucket in the settings (Slatebox Cloud) it is stored in the bucket and served from its address
// (aws.cloudUrl). Without one (a self-hosted instance) it is stored in the app's own database
// and served by the app at /files/, so a backup of the database carries it too.
import { Buffer } from 'buffer'
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { dateFolder, uploadKey } from './upload-keys.mjs'
import { accountFileKeyFor, bucketUploadsOf, dayFoldersBetween } from './upload-removal.mjs'
import { cdnDistributionOf } from './cdn-invalidation.mjs'
import { copyS3Object, createCloudFrontInvalidation, deleteS3Object, listS3Keys, openS3Object, putS3Object, readS3Object, s3ObjectExists } from './s3Utils'
import { EXPORT_KIND, baseType, storedDisposition, isSharedFileKey } from './stored-file-headers.mjs'
import { cleanSvg } from './clean-svg.mjs'
import { readExportSvg } from '../../imports/api/common/export-svg-sanitize.mjs'
import { isStoredPhotoKey } from '../../imports/api/common/stored-photo.mjs'
import { inTurns } from './turns.mjs'

const inBucket = () => Boolean(Meteor.settings.aws?.imageBucket)

// The address every stored file's URL starts with, without a trailing slash.
export const storedFileBase = () => (inBucket()
  ? String(Meteor.settings.aws.cloudUrl).replace(/\/+$/, '')
  : Meteor.absoluteUrl('files').replace(/\/+$/, ''))

// A key is a path of plain names ending in an extension: 2026/11/19/u_<user>_<id>.png.
const KEY = /^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*\.[a-z0-9]{2,4}$/
export const isStoredFileKey = (key) => typeof key === 'string' && key.length <= 300 && KEY.test(key)

// The key of a stored file's URL, or null when the URL is not one of this app's stored files.
export function storedFileKey(url) {
  const prefix = `${storedFileBase()}/`
  if (typeof url !== 'string' || !url.startsWith(prefix)) return null
  // (what follows a '#' is no part of the file's name: a cut-out keeps its original there, design/cutout-address.mjs)
  const key = url.slice(prefix.length).split('#')[0]
  return isStoredFileKey(key) ? key : null
}

function databaseFiles() {
  const { db } = MongoInternals.defaultRemoteCollectionDriver().mongo
  return new MongoInternals.NpmModules.mongodb.module.GridFSBucket(db, { bucketName: 'files' })
}

async function databaseFileIds(key) {
  return (await databaseFiles().find({ filename: key }, { projection: { _id: 1 } }).toArray()).map((file) => file._id)
}

// The one writer of the store. How the file is served follows from its type and kind
// (stored-file-headers.mjs): a caller never chooses a disposition.
async function writeFile({ body, key, contentType, kind }) {
  if (!isStoredFileKey(key)) throw new Error('A stored file needs a plain key.')
  const contentDisposition = storedDisposition({ contentType, kind })
  if (inBucket()) {
    await putS3Object({ body, key, contentType, contentDisposition, kind })
  } else {
    const files = databaseFiles()
    const older = await databaseFileIds(key)
    await new Promise((resolve, reject) => {
      const stream = files.openUploadStream(key, { metadata: { contentType, ...(contentDisposition ? { contentDisposition } : {}), ...(kind ? { kind } : {}) } })
      stream.once('finish', resolve)
      stream.once('error', reject)
      stream.end(Buffer.from(body))
    })
    // A key stored again (a slate's preview image) replaces what was there.
    for (const id of older) await files.delete(id).catch(() => {})
  }
  return `${storedFileBase()}/${key}`
}

// A file a person or a service brought (an upload, a fetched picture, a generated one): a raster
// picture is shown when opened, anything else is a download.
export function storeFile({ body, key, contentType }) {
  return writeFile({ body, key, contentType })
}

// A picture the app made from a slate for a hosted link: it opens in the browser. An SVG is written
// again from the allowlist first (export-svg-sanitize.mjs) and stored only as that; one that cannot
// be read throws SvgSanitizeError and nothing is stored. It is read in turns, so that
// other requests are answered meanwhile. onRead: called once only the writing is left.
export async function storeExport({ body, key, contentType, onRead }) {
  const type = baseType(contentType)
  if (type === 'image/svg+xml') {
    const { svg } = await inTurns(readExportSvg(Buffer.isBuffer(body) ? body.toString('utf8') : String(body)))
    const written = writeFile({ body: Buffer.from(svg, 'utf8'), key, contentType: 'image/svg+xml', kind: EXPORT_KIND })
    onRead?.()
    return written
  }
  return writeFile({ body, key, contentType, kind: EXPORT_KIND })
}

// A file of a shared link (server/shared-links/files.mjs), under a random name nobody is told: it is sent by the link's own
// address, which asks first whether the link is on, never by the store's. An SVG is what the export sanitizer wrote
// (files.mjs keep); any other is written again here (clean-svg.mjs), so no caller can store one that was not.
export async function storeSharedFile({ body, key, contentType }) {
  if (!isSharedFileKey(key)) throw new Error('A shared link file needs its own key.')
  const bytes = baseType(contentType) === 'image/svg+xml' ? await cleanSvg(body) : body
  return writeFile({ body: bytes, key, contentType })
}

// A person's upload (the editor's image upload, a photo from the phone app): one name for both
// (upload-keys.mjs), so uploadKeyOf and images.removeImage know either as theirs.
export const newUploadKey = (userId, ext) => uploadKey(userId, Random.id(), ext)

// An image the server made for a slate: <date>/<name>_<time>.<ext>, or <date>/<name>.<ext>.
// With { asExport: true }, a picture of the slate for a hosted link (storeExport).
export function storeImage(imgBuffer, name, isSvg, ctype, fileExt, skipTimestamp = false, { asExport = false } = {}) {
  const stamp = skipTimestamp ? '' : `_${Date.now()}`
  const file = isSvg ? `${name}${stamp}.svg` : `${name}${stamp}.${fileExt || 'png'}`
  return (asExport ? storeExport : storeFile)({
    body: imgBuffer,
    key: `${dateFolder()}/${file}`,
    contentType: ctype || (isSvg ? 'image/svg+xml' : 'image/png'),
  })
}

// Removes a stored file. Answers whether there was one to remove: a key that is not a stored file's,
// or names nothing in the store, answers false (the upload-removal queue tells the CDN only of the
// files it really removed).
export async function deleteStoredFile(key) {
  if (!isStoredFileKey(key)) return false
  if (inBucket()) {
    if (!(await s3ObjectExists(key))) return false
    await deleteS3Object(key)
    return true
  }
  const files = databaseFiles()
  const ids = await databaseFileIds(key)
  for (const id of ids) await files.delete(id).catch(() => {})
  return ids.length > 0
}

/** Whether a file lies at this address. */
export async function storedFileThere(key) {
  return inBucket() ? s3ObjectExists(key) : (await databaseFileIds(key)).length > 0
}

/**
 * Puts a stored file out of reach without deleting it, and back: the pictures and files of a slate an administrator removed
 * (slate-reports/files.mjs). It lies under a random name nobody is told (stored-file-headers.mjs heldKey) with everything it
 * was stored with, so its own address answers nothing, and moved back it is served as before.
 * → whether there was such a file to move. A move that stopped between its two steps is finished by the next one.
 */
export async function moveStoredFile(from, to) {
  if (inBucket()) {
    if (!(await s3ObjectExists(from))) return false
    await copyS3Object(from, to)
    await deleteS3Object(from)
    return true
  }
  const files = databaseFiles()
  const ids = await databaseFileIds(from)
  for (const id of ids) await files.rename(id, to)
  return ids.length > 0
}

// The CDN in front of the bucket (cdn-invalidation.mjs), told what the upload-removal queue removes:
// { distributionId, cloudUrl, send }, or null without a bucket or without aws.cloudFrontDistributionId.
export function storedFileCdn() {
  const distributionId = inBucket() ? cdnDistributionOf(Meteor.settings) : null
  return distributionId ? { distributionId, cloudUrl: storedFileBase(), send: createCloudFrontInvalidation } : null
}

// Uploads before this day are not looked for when an account has no creation date.
const FIRST_UPLOAD_DAY = Date.UTC(2015, 0, 1)

// Every file of a person's the store holds: their uploads (the editor's and the phone app's,
// upload-keys.mjs), the agent's pictures for them and a presentation's copied pictures
// (upload-removal.mjs accountFileKeyFor). The bucket is listed by each day's and month's folder
// from the account's creation (a prefix per folder: the person's id is part of the name, not of a
// folder); the database by the names it keeps.
export async function listUploadsOf(userId, since) {
  if (typeof userId !== 'string' || !/^[A-Za-z0-9]{17}$/.test(userId)) return []
  if (!inBucket()) {
    const name = new RegExp(`^\\d{4}/\\d{2}/(?:\\d{2}/(?:u|ai)|presentation)_${userId}_`)
    const rows = await databaseFiles().find({ filename: name }, { projection: { filename: 1 } }).toArray()
    return [...new Set(rows.map((row) => row.filename).filter((key) => accountFileKeyFor(key, userId)))]
  }
  return bucketUploadsOf({ userId, since: since ?? FIRST_UPLOAD_DAY, until: Date.now(), listPrefix: listS3Keys, dateFolder })
}

// The keys of one day's uploads (<day>/u_...), for the orphan photo sweep (upload-removal.mjs).
export async function listUploadFolder(folder) {
  if (typeof folder !== 'string' || !/^\d{4}\/\d{2}\/\d{2}$/.test(folder)) return []
  if (inBucket()) return listS3Keys(`${folder}/u_`)
  const rows = await databaseFiles().find({ filename: new RegExp(`^${folder}/u_`) }, { projection: { filename: 1 } }).toArray()
  return [...new Set(rows.map((row) => row.filename))]
}

// The keys of every stored preview picture of a presentation (<day>/present_...), for the daily look (upload-removal.mjs
// createPreviewLook). A bucket is listed day by day, one after another; the database by the names it keeps.
export async function listPreviews() {
  if (inBucket()) {
    const keys = []
    // eslint-disable-next-line no-await-in-loop -- thousands of folders at once would throttle the bucket
    for (const folder of dayFoldersBetween(FIRST_UPLOAD_DAY, Date.now(), dateFolder)) keys.push(...await listS3Keys(`${folder}/present_`))
    return keys
  }
  const rows = await databaseFiles().find({ filename: /^\d{4}\/\d{2}\/\d{2}\/present_/ }, { projection: { filename: 1 } }).toArray()
  return [...new Set(rows.map((row) => row.filename))]
}

// A file kept in the database, by key: { bytes, contentType, contentDisposition, kind }, or null.
export async function readDatabaseFile(key) {
  if (inBucket() || !isStoredFileKey(key)) return null
  const files = databaseFiles()
  const [file] = await files.find({ filename: key }).sort({ uploadDate: -1 }).limit(1).toArray()
  if (!file) return null
  const chunks = []
  for await (const chunk of files.openDownloadStream(file._id)) chunks.push(chunk)
  return { bytes: Buffer.concat(chunks), contentType: file.metadata?.contentType, contentDisposition: file.metadata?.contentDisposition, kind: file.metadata?.kind }
}

// The server reads a file it stored in its database directly, never over the network (its own
// address may be a loopback one the outbound fetch refuses). Null when the URL is not such a
// file, so the caller fetches it as any public address.
export async function readStoredFile(url) {
  if (inBucket()) return null
  const key = storedFileKey(url)
  if (!key) return null
  const file = await readDatabaseFile(key)
  if (!file) throw new Error('That file is no longer stored.')
  return file
}

// A stored file's bytes by key, or null when it is not there. Larger than maxBytes answers with
// maxBytes + 1 bytes, so the caller refuses it by its size (as readS3Object does).
export async function readStoredObject(key, maxBytes) {
  if (!isStoredFileKey(key)) return null
  if (inBucket()) return readS3Object(key, maxBytes)
  const files = databaseFiles()
  const [file] = await files.find({ filename: key }).sort({ uploadDate: -1 }).limit(1).toArray()
  if (!file) return null
  if (Number(file.length) > maxBytes) return Buffer.alloc(maxBytes + 1)
  const chunks = []
  for await (const chunk of files.openDownloadStream(file._id)) chunks.push(chunk)
  return Buffer.concat(chunks)
}

// A stored picture to be read as it comes: { size, tag, body } (body: its bytes, in parts), or null when it is not there.
// Its key may be one of the names of before December 2026 (stored-photo.mjs), which only a bucket holds.
export async function openStoredPhoto(key, { signal } = {}) {
  if (!isStoredPhotoKey(key)) return null
  if (inBucket()) return openS3Object(key, { signal })
  const [file] = await databaseFiles().find({ filename: key }).sort({ uploadDate: -1 }).limit(1).toArray()
  if (!file) return null
  return { size: Number(file.length), tag: String(file._id), body: databaseParts(file._id) }
}

// (a file's parts two at a time: read as one stream, the database hands over as many as fill 16 MB)
async function* databaseParts(id) {
  const { db } = MongoInternals.defaultRemoteCollectionDriver().mongo
  const parts = db.collection('files.chunks').find({ files_id: id }).sort({ n: 1 }).batchSize(2)
  try {
    for await (const { data } of parts) yield Buffer.isBuffer(data) ? data : data.buffer.subarray(0, data.position)
  } finally {
    await parts.close()
  }
}
