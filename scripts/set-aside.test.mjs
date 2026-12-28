// A stored file moved to another key and back (server/common/fileStore.js moveStoredFile), in both stores: the bucket, and the database of
// a self-hosted server. A move that stopped between its two steps is finished by the next one.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const sent = []
const lies = new Map() // key → what the bucket holds
let failing = null
const command = (name) => class { constructor(input) { this.name = name; this.input = input } }
const missing = () => Object.assign(new Error('not there'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } })
meteor.mock('@aws-sdk/client-s3', {
  ...Object.fromEntries(['CopyObjectCommand', 'DeleteObjectCommand', 'DeleteObjectsCommand', 'GetObjectCommand', 'HeadObjectCommand', 'ListObjectsV2Command', 'PutObjectCommand'].map((name) => [name, command(name)])),
  S3Client: class {
    async send({ name, input }) {
      sent.push(name)
      if (failing === name) throw new Error('the store is down')
      if (name === 'HeadObjectCommand') { if (!lies.has(input.Key)) throw missing(); return {} }
      if (name === 'CopyObjectCommand') {
        const [bucket, ...key] = input.CopySource.split('/').map(decodeURIComponent)
        assert.equal(bucket, input.Bucket)
        assert.equal('MetadataDirective' in input, false, 'its type and headers are copied with it')
        if (!lies.has(key.join('/'))) throw missing()
        lies.set(input.Key, lies.get(key.join('/')))
      }
      if (name === 'DeleteObjectCommand') lies.delete(input.Key)
      return {}
    }

    destroy() {}
  },
})
const { moveStoredFile, storedFileThere } = await import('../web/app/server/common/fileStore.js')
const FROM = '2026/12/28/u_ana_a photo+1.png'
const TO = `held/${'a'.repeat(32)}.png`

beforeEach(() => { sent.length = 0; lies.clear(); failing = null; meteor.Meteor.settings = { public: {}, aws: { imageBucket: 'pictures' } } })

test('in the bucket: it lies under the other key alone, and back; no such file is said', async () => {
  lies.set(FROM, 'bytes')
  assert.deepEqual([await storedFileThere(FROM), await storedFileThere(TO)], [true, false])
  assert.equal(await moveStoredFile(FROM, TO), true)
  assert.deepEqual([...lies], [[TO, 'bytes']])
  assert.equal(await moveStoredFile(TO, FROM), true)
  assert.deepEqual([...lies], [[FROM, 'bytes']])
  assert.equal(await moveStoredFile('2026/12/28/u_ana_none.png', TO), false)
})

test('in the bucket: a copy that fails leaves the file; a delete that fails is made good by the next move', async () => {
  lies.set(FROM, 'bytes')
  failing = 'CopyObjectCommand'
  await assert.rejects(moveStoredFile(FROM, TO), /store is down/)
  assert.deepEqual([...lies.keys()], [FROM])
  failing = 'DeleteObjectCommand'
  await assert.rejects(moveStoredFile(FROM, TO), /store is down/)
  assert.deepEqual([...lies.keys()], [FROM, TO])
  failing = null
  assert.equal(await moveStoredFile(FROM, TO), true)
  assert.deepEqual([...lies], [[TO, 'bytes']])
})

test('in the database of a self-hosted server: every file of that name takes the other one', async () => {
  meteor.Meteor.settings = { public: {} }
  const rows = [{ _id: 1, filename: FROM }, { _id: 2, filename: FROM }, { _id: 3, filename: 'other.png' }]
  meteor.MongoInternals.NpmModules.mongodb.module.GridFSBucket = class {
    constructor(db, { bucketName }) { assert.ok(db); assert.equal(bucketName, 'files') }

    find({ filename }) { return { toArray: async () => rows.filter((row) => row.filename === filename) } }

    async rename(id, name) { rows.find((row) => row._id === id).filename = name }
  }
  assert.equal(await moveStoredFile(FROM, TO), true)
  assert.deepEqual(rows.map((row) => row.filename), [TO, TO, 'other.png'])
  assert.deepEqual([await storedFileThere(FROM), await storedFileThere(TO)], [false, true])
  assert.equal(await moveStoredFile(FROM, TO), false)
  assert.deepEqual(sent, [], 'the bucket is not asked')
})
