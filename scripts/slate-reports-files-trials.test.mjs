// A removed slate's files over the real who-names-it check, by the reader of this work: two removed slates, two servers at once,
// a stop between copy and delete, a purge that has begun, and a slate that names the picture later (server/slate-reports/files.mjs).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFileKeyReferences } from '../web/app/server/common/file-keys.mjs'
import { createUploadRemoval } from '../web/app/server/common/upload-removal.mjs'
import { createSlateFiles } from '../web/app/server/slate-reports/files.mjs'
import { heldKey } from '../web/app/server/common/stored-file-headers.mjs'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
const BASE = 'https://files.example.com', OWNER = 'A1111111111111111'
const pic = (n) => `2026/12/01/u_${OWNER}_${String(n).padStart(17, 'x')}.png`
const url = (k) => `${BASE}/${k}`
async function world(ids, pics) {
  const db = createMemoryDb()
  const names = ['slates', 'slateTrash', 'slateSnapshots', 'agentSuggestions', 'slatePresentations', 'libraryItems', 'libraryVersions', 'messages', 'comments', 'organizationSettings']
  const collection = (n) => db[n]
  const bytes = new Map()
  const crash = { afterCopy: null }
  let n = 0
  const refs = createFileKeyReferences({ collections: async () => names, collection, stamp: async () => ({ modifiedCount: 0 }), ready: async () => true })
  const removal = createUploadRemoval({ queue: {}, isUsed: refs.isUsed, ready: async () => true, cdn: { invalidate: async () => {} }, files: { remove: async () => { throw new Error('no') } } })
  for (const id of ids) {
    const slate = { _id: id, shareId: `share-${id}`, options: { id: `opt-${id}` }, nodes: pics[id].map((p) => ({ options: { image: url(pic(p)) } })) }
    for (const p of pics[id]) bytes.set(pic(p), `bytes ${p}`)
    await db.slateTrash.insertOne({ _id: id, shareId: slate.shareId, userId: OWNER, checking: { state: 'removed' }, slate })
    await db.slateReportCases.insertOne({ _id: id, hidden: 'removed' })
  }
  const server = () => createSlateFiles({ collection,
    checked: async (_id) => { const r = await db.slateTrash.findOne({ _id, checking: { $exists: true } }); return r?.purgingAt ? null : r },
    removeNow: removal.removeNow, uncache: removal.uncache,
    there: async (key) => bytes.has(key), move: async (from, to) => { if (!bytes.has(from)) return false; bytes.set(to, bytes.get(from)); await new Promise((r) => setTimeout(r, 2)); if (crash.afterCopy === from) { crash.afterCopy = null; throw new Error('stopped') } bytes.delete(from); return true },
    remove: async (k) => bytes.delete(k), newKey: (k) => heldKey(k, String(n += 1).padStart(32, '0')), base: () => BASE, keyOf: (at) => (at?.startsWith?.(`${BASE}/`) ? at.slice(BASE.length + 1) : null) })
  const restore = async (id) => { const r = await db.slateTrash.findOne({ _id: id }); await db.slates.insertOne(r.slate); await db.slateTrash.deleteOne({ _id: id }) }
  const aside = async (id) => (await db.slateReportCases.findOne({ _id: id })).aside || []
  return { db, bytes, crash, server, restore, aside, go: (s, id) => s({ slateId: id, shareId: `share-${id}` }) }
}
test('two removed slates name one picture', async () => {
  const w = await world(['a', 'b'], { a: [1], b: [1] }); const s = w.server()
  await w.go(s, 'a'); await w.go(s, 'b'); await w.go(s, 'a'); await w.go(s, 'b')
  assert.equal(w.bytes.has(pic(1)), false, 'still served at its own address')
})
test('a purge that has begun brings nothing back', async () => {
  const w = await world(['a'], { a: [1, 2] }); const s = w.server()
  await w.go(s, 'a'); assert.equal(w.bytes.has(pic(1)), false)
  await w.db.slateTrash.updateOne({ _id: 'a' }, { $set: { purgingAt: new Date() } })
  await w.go(s, 'a')
  assert.equal(w.bytes.has(pic(1)), false, 'back at its public address')
})
test('two servers at once, then restored', async () => {
  const w = await world(['a'], { a: [1, 2, 3] })
  await Promise.all([w.go(w.server(), 'a'), w.go(w.server(), 'a')])
  assert.ok(![1, 2, 3].some((p) => w.bytes.has(pic(p))), 'out of reach')
  await w.restore('a'); await Promise.all([w.go(w.server(), 'a'), w.go(w.server(), 'a')])
  for (const p of [1, 2, 3]) assert.equal(w.bytes.get(pic(p)), `bytes ${p}`)
  assert.equal(w.bytes.size, 3, [...w.bytes.keys()].join()); assert.deepEqual(await w.aside('a'), [])
})
test('two servers at once, then gone for good', async () => {
  const w = await world(['a'], { a: [1, 2, 3] })
  await Promise.all([w.go(w.server(), 'a'), w.go(w.server(), 'a')])
  await w.db.slateTrash.deleteOne({ _id: 'a' }); await Promise.all([w.go(w.server(), 'a'), w.go(w.server(), 'a')])
  assert.equal(w.bytes.size, 0)
})
test('stopped between copy and delete, aside and back', async () => {
  const w = await world(['a'], { a: [1, 2] }); const s = w.server()
  w.crash.afterCopy = pic(1); await w.go(s, 'a').catch(() => {}); await w.go(w.server(), 'a')
  assert.equal(w.bytes.has(pic(1)), false)
  await w.restore('a'); w.crash.afterCopy = (await w.aside('a'))[0].to
  await w.go(s, 'a').catch(() => {}); await w.go(w.server(), 'a')
  for (const p of [1, 2]) assert.equal(w.bytes.get(pic(p)), `bytes ${p}`)
  assert.equal(w.bytes.size, 2)
})
test('restored while it is set aside by another server', async () => {
  const w = await world(['a'], { a: [1, 2, 3, 4] })
  const running = w.go(w.server(), 'a'); await new Promise((r) => setTimeout(r, 4)); await w.restore('a')
  await Promise.all([running, w.go(w.server(), 'a')])
  for (const p of [1, 2, 3, 4]) assert.equal(w.bytes.get(pic(p)), `bytes ${p}`)
  assert.equal(w.bytes.size, 4)
})
test('named by another slate after it was set aside, then the removed one is gone: it goes too', async () => {
  const w = await world(['a'], { a: [1] }); const s = w.server(); await w.go(s, 'a')
  await w.db.slates.insertOne({ _id: 'late', shareId: 'l', options: { id: 'l' }, nodes: [{ options: { image: url(pic(1)) } }] })
  await w.go(s, 'a'); await w.db.slateTrash.deleteOne({ _id: 'a' }); await w.go(s, 'a')
  assert.equal(w.bytes.size, 0, 'an address written later keeps no removed picture')
})
