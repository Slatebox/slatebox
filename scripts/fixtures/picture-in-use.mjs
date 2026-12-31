// The app's photo store (server/photos/store.js) as the server has it: a bucket in memory, and the real look at who names a
// file (server/upload-removal.js) over the memory database. For the tests that add a picture to a slate and don't hear back.
import { fileURLToPath } from 'node:url'
import { meteor } from '../meteor-stubs.mjs'

/** Whose uploads these are: the names of a person's files hold the 17 letters of their id. */
export const OWNER = 'A1111111111111111'
/** What lies in the bucket: key → its bytes. */
export const lies = new Map()

const command = (name) => class { constructor(input) { this.name = name; this.input = input } }
meteor.mock('@aws-sdk/client-s3', {
  ...Object.fromEntries(['CopyObjectCommand', 'DeleteObjectCommand', 'DeleteObjectsCommand', 'GetObjectCommand', 'HeadObjectCommand', 'ListObjectsV2Command', 'PutObjectCommand'].map((name) => [name, command(name)])),
  S3Client: class {
    async send({ name, input }) {
      if (name === 'PutObjectCommand') lies.set(input.Key, input.Body)
      if (name === 'DeleteObjectCommand') lies.delete(input.Key)
      if (name === 'HeadObjectCommand' && !lies.has(input.Key)) throw Object.assign(new Error('not there'), { name: 'NotFound' })
      return {}
    }

    destroy() {}
  },
})
Object.assign(meteor.Meteor.settings, { aws: { imageBucket: 'pictures', cloudUrl: 'https://files.slatebox.test' } })
const cwd = process.cwd()
process.chdir(fileURLToPath(new URL('../../web/app', import.meta.url)))
const { FILE_KEYS_001 } = await import('../../web/app/server/common/file-keys.mjs')
const store = await import('../../web/app/server/photos/store.js')
const { deleteStoredFile } = await import('../../web/app/server/common/fileStore.js')
const { MongoInternals } = await import('meteor/mongo')
process.chdir(cwd)

const { db } = meteor
const read = (rows) => ({ toArray: () => rows.toArray(), async* [Symbol.asyncIterator]() { yield* await rows.toArray() } })
const raw = (name) => ({ find: (...asked) => read(db[name].find(...asked)), updateOne: (...asked) => db[name].updateOne(...asked), createIndex: async () => 'fileKeys_1', indexes: async () => [] })
let answers = true
const READ = ['slates', 'slateTrash', 'slateSnapshots', 'agentSuggestions', 'linkPhotos']
Object.defineProperty(MongoInternals.defaultRemoteCollectionDriver().mongo, 'db', { configurable: true, get: () => ({ collection: raw, listCollections: () => ({ toArray: async () => { if (!answers) throw new Error('The database is away.'); return READ.map((name) => ({ name })) } }) }) })

export { db, deleteStoredFile }
export const photoStore = { ...store.photoStore, store: (photo) => store.photoStore.store({ ...photo, userId: OWNER }) }
export const photoAllowed = (url) => [...lies.keys()].some((key) => url.endsWith(`/${key}`))

/** Nothing stored, nothing named; answers: whether who names a file can be asked. */
export async function begin(given = {}) {
  meteor.resetDb()
  lies.clear()
  answers = given.answers !== false
  await db.systemSettings.insertOne({ _id: FILE_KEYS_001 })
}
/** The document stands in the database, and whoever wrote it never hears so. */
export async function landed(name, doc) {
  await db[name].insertOne(structuredClone(doc))
  throw Object.assign(new Error('The answer was lost.'), { code: 'server_error' })
}
/** What the file store holds, and which of it waits on the queue. */
export const kept = async () => ({ files: lies.size, waits: (await db.uploadRemovals.find({}).toArray()).map((row) => row.key).filter((key) => lies.has(key)).length })
