// A stored file put out of reach without deleting it, and back: the pictures and files of a slate an administrator removed
// (slate-reports/files.mjs). It lies under a random name nobody is told (stored-file-headers.mjs heldKey) with everything it
// was stored with, so its own address answers nothing, and moved back it is served as before.
import { Meteor } from 'meteor/meteor'
import { MongoInternals } from 'meteor/mongo'
import * as bucket from './s3Utils'

/** Whether a file lies at this address. */
export async function storedFileThere(key) {
  if (Meteor.settings.aws?.imageBucket) return bucket.s3ObjectExists(key)
  return (await databaseFiles().find({ filename: key }, { projection: { _id: 1 } }).toArray()).length > 0
}

function databaseFiles() {
  const { db } = MongoInternals.defaultRemoteCollectionDriver().mongo
  return new MongoInternals.NpmModules.mongodb.module.GridFSBucket(db, { bucketName: 'files' })
}

/** → whether there was such a file to move. A move that stopped between its two steps is finished by the next one. */
export async function moveStoredFile(from, to) {
  if (Meteor.settings.aws?.imageBucket) {
    if (!(await bucket.s3ObjectExists(from))) return false
    await bucket.copyS3Object(from, to)
    await bucket.deleteS3Object(from)
    return true
  }
  const files = databaseFiles()
  const rows = await files.find({ filename: from }, { projection: { _id: 1 } }).toArray()
  for (const { _id } of rows) await files.rename(_id, to)
  return rows.length > 0
}
