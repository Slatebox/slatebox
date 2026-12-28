// The pictures and files of a slate an administrator removed (server/slate-reports/files.mjs, docs/slate-reports.md):
// what only that slate used is out of reach at once, back when it is restored and deleted when it is gone; what anything else
// names stays, and a slate that is only closed loses none.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createFileKeyReferences } from '../web/app/server/common/file-keys.mjs'
import { createUploadRemoval } from '../web/app/server/common/upload-removal.mjs'
import { AGAIN_FAILED_MS, AGAIN_USED_MS, createSlateFiles, ownDocuments } from '../web/app/server/slate-reports/files.mjs'
import { FILES_SHOWN, attachedTo } from '../web/app/server/slate-reports/attached.mjs'
import { purgeSelectors } from '../web/app/server/trash/core.mjs'
import { heldKey, isHeldFileKey, servedFromStore } from '../web/app/server/common/stored-file-headers.mjs'
import { isReference } from '../web/app/server/common/file-keys.mjs'
import { createMemoryDb } from './fakes/mongo-memory.mjs'

const BASE = 'https://files.example.com'
const OWNER = 'A1111111111111111'
const pic = (n, who = OWNER, kind = 'u') => `2026/12/01/${kind}_${who}_${String(n).padStart(17, 'x')}.png`
const url = (key) => `${BASE}/${key}`
const NOW = Date.UTC(2026, 11, 24)

async function world({ state = 'removed', ready = true } = {}) {
  const db = createMemoryDb()
  const names = ['slates', 'slateTrash', 'slateSnapshots', 'agentSuggestions', 'slatePresentations', 'libraryItems', 'libraryVersions', 'messages', 'comments', 'organizationSettings']
  const removed = [] // addresses that answer nothing any more
  const invalidated = []
  const store = { files: new Map(), deleted: [] } // key → what lies there
  const failing = { on: null }
  const collection = (name) => db[name]
  const refs = createFileKeyReferences({ collections: async () => names, collection, stamp: async () => ({ modifiedCount: 0 }), ready: async () => ready })
  const removal = createUploadRemoval({
    queue: {}, isUsed: refs.isUsed, ready: async () => ready, cdn: { invalidate: async (keys) => { invalidated.push(...keys) } },
    files: { remove: async () => { throw new Error('nothing is deleted while it can come back') } },
  })
  await db.slateReportCases.insertOne({ _id: 's1', hidden: 'removed' })
  // (every file asked about lies in the store until it is moved)
  const move = async (from, to) => {
    if (failing.on === from) throw new Error('the store is down')
    if (from.startsWith('held/') ? !store.files.has(from) : removed.includes(from)) return false
    assert.ok((await db.slateReportCases.findOne({ _id: 's1' })).aside.some((one) => one.from === (from.startsWith('held/') ? to : from)), 'written down before it moves')
    if (from.startsWith('held/')) { store.files.delete(from); removed.splice(removed.indexOf(to), 1) } else { store.files.set(to, from); removed.push(from) }
    return true
  }
  let n = 0
  await db.slateTrash.insertOne({
    _id: 's1', shareId: 'share1', userId: OWNER, checking: { state },
    slate: { _id: 's1', shareId: 'share1', options: { id: 'opt1', name: 'x', staticImage: url('2026/12/02/opt1_1765000000000.png') }, nodes: [{ options: { image: url(pic(1)) } }, { options: { image: url(pic(2)) } }] },
  })
  const remove = createSlateFiles({ collection, checked: (_id) => db.slateTrash.findOne({ _id, checking: { $exists: true } }), removeNow: removal.removeNow, uncache: removal.uncache, move, remove: async (key) => { store.deleted.push(key); return store.files.delete(key) }, newKey: (key) => heldKey(key, String(n += 1).padStart(32, '0')), base: () => BASE, keyOf: (at) => (typeof at === 'string' && at.startsWith(`${BASE}/`) ? at.slice(BASE.length + 1) : null), now: () => NOW })
  const aside = async () => (await db.slateReportCases.findOne({ _id: 's1' })).aside || []
  return { db, removed, invalidated, failing, store, aside, run: () => remove({ slateId: 's1', shareId: 'share1' }) }
}

test('everything only the slate named goes: its notes, versions, suggestions, presentations, chat and what was hidden with it', async () => {
  const w = await world()
  await w.db.slateSnapshots.insertOne({ _id: 'v', slateId: 's1', snapshot: JSON.stringify({ image: url(pic(3)) }) })
  await w.db.agentSuggestions.insertOne({ _id: 'a', slateId: 's1', items: [{ node: { options: { image: url(pic(4, OWNER, 'ai')) } } }] })
  await w.db.slatePresentations.insertOne({ _id: 'deck1', slateShareId: 'share1', isPublished: true, snapshotGeneration: 'gen', imageUrl: url('2026/12/03/present_deck1_gen.png'), direction: { image: url(`2026/12/presentation_${OWNER}_${'y'.repeat(17)}.jpg`) } })
  await w.db.libraryItems.insertOne({ _id: 'item1', hiddenBySlate: 's1', status: 'hidden' })
  await w.db.libraryVersions.insertOne({ _id: 'item1:1', itemId: 'item1', content: { image: url(pic(5)) } })
  await w.db.messages.insertOne({ _id: 'm', slateShareId: 'share1', image: url(pic(6)) })
  assert.equal(await w.run(), null, 'nothing is left to do')
  assert.deepEqual(w.removed.sort(), [
    '2026/12/02/opt1_1765000000000.png', '2026/12/03/present_deck1_gen.png', `2026/12/presentation_${OWNER}_${'y'.repeat(17)}.jpg`,
    pic(1), pic(2), pic(3), pic(4, OWNER, 'ai'), pic(5), pic(6),
  ].sort())
  assert.deepEqual(w.invalidated.sort(), [...w.removed].sort(), 'and a cache in front of them is told')
  const row = await w.db.slateTrash.findOne({ _id: 's1' })
  assert.ok(row.slate.options.staticImage, 'brought back, its link shows its picture again')
  assert.equal(row.slate.nodes.length, 2, 'the slate itself is as it was')
  assert.ok((await w.db.slatePresentations.findOne({ _id: 'deck1' })).imageUrl)
  assert.deepEqual(w.store.deleted, [], 'nothing is deleted while it can come back')
})

test('what anything else names stays: another slate, a copy, somebody’s own library item, a picture two presentations show', async () => {
  const w = await world()
  await w.db.slates.insertOne({ _id: 'other', options: { id: 'opt2' }, nodes: [{ options: { image: url(pic(1)) } }] })
  await w.db.slatePresentations.insertOne({ _id: 'deck1', slateShareId: 'share1', isPublished: true, snapshotGeneration: 'gen', imageUrl: url('2026/12/03/present_deck1_gen.png') })
  await w.db.slatePresentations.insertOne({ _id: 'copy', slateShareId: 'share2', isPublished: true, imageUrl: url('2026/12/03/present_deck1_gen.png') })
  await w.db.libraryVersions.insertOne({ _id: 'theirs:1', itemId: 'theirs', content: { image: url(pic(2)) } })
  assert.equal(await w.run(), NOW + AGAIN_USED_MS, 'looked at again tomorrow')
  assert.deepEqual(w.removed, ['2026/12/02/opt1_1765000000000.png'])
  await w.db.slates.deleteOne({ _id: 'other' })
  await w.db.libraryVersions.deleteOne({ _id: 'theirs:1' })
  assert.equal(await w.run(), null)
  assert.ok(w.removed.includes(pic(1)) && w.removed.includes(pic(2)))
})

test('a slate that is only closed, one that was restored, and one that is gone lose nothing here', async () => {
  const closed = await world({ state: 'checking' })
  assert.equal(await closed.run(), null)
  assert.deepEqual(closed.removed, [])
  const w = await world()
  // brought back while its files are looked up
  const find = w.db.libraryItems.find
  w.db.libraryItems.find = (...given) => { w.db.slateTrash.deleteOne({ _id: 's1' }); return find(...given) }
  assert.equal(await w.run(), null)
  assert.deepEqual(w.removed, [])
})

test('a picture address that is not this slate’s own is never deleted: another slate’s name, another slate that shows it', async () => {
  const w = await world()
  const set = (staticImage) => w.db.slateTrash.updateOne({ _id: 's1' }, { $set: { 'slate.nodes': [], 'slate.options.staticImage': staticImage } })
  for (const other of ['2026/12/02/opt9_1765000000000.png', 'logo.png', '2026/12/02/opt1_1765000000000.png/../x.png']) {
    await set(url(other))
    await w.run()
  }
  await set('https://elsewhere.example/2026/12/02/opt1_1765000000000.png')
  await w.run()
  await set(url('2026/12/02/opt1_1765000000000.png'))
  await w.db.slates.insertOne({ _id: 'same', options: { id: 'opt1', staticImage: url('2026/12/02/opt1_1765000000000.png') } })
  await w.run()
  assert.deepEqual(w.removed, [])
})

test('the file store fails half way: it is told, and the next look finishes it; before the index of files is there, nothing is deleted', async () => {
  const w = await world()
  w.failing.on = pic(2)
  await assert.rejects(w.run(), /store is down/)
  assert.deepEqual(w.invalidated, w.removed, 'what went is dropped from the cache all the same')
  w.failing.on = null
  assert.equal(await w.run(), null)
  assert.ok(w.removed.includes(pic(2)))
  const early = await world({ ready: false })
  assert.equal(await early.run(), NOW + AGAIN_FAILED_MS)
  assert.deepEqual(early.removed, [])
})

test('a slate’s own documents are what goes with it for good, and what is kept beside it', () => {
  const own = ownDocuments({ slateId: 's1', shareId: 'share1', items: ['i'] })
  for (const part of purgeSelectors({ _id: 's1', shareId: 'share1' })) assert.ok(own.some((one) => one.collection === part.collection && JSON.stringify(one.selector) === JSON.stringify(part.selector)), part.collection)
  assert.ok(ownDocuments({ slateId: 's1', shareId: null }).every((one) => Object.values(one.selector).every((value) => value === 's1')), 'never by an address that is missing')
})

test('restored, every file is at its own address again, and the cache is told; restored half way, the next look finishes it', async () => {
  const w = await world()
  await w.run()
  const went = [...w.removed]
  assert.equal(went.length, 3)
  assert.deepEqual((await w.aside()).map((one) => one.from).sort(), [...went].sort())
  w.invalidated.length = 0
  const slate = (await w.db.slateTrash.findOne({ _id: 's1' })).slate
  await w.db.slateTrash.deleteOne({ _id: 's1' })
  await w.db.slates.insertOne(slate)
  w.failing.on = (await w.aside())[1].to
  await assert.rejects(w.run(), /store is down/)
  assert.equal(w.removed.length, 2)
  w.failing.on = null
  assert.equal(await w.run(), null)
  assert.deepEqual([w.removed, await w.aside(), w.store.deleted, w.store.files.size], [[], [], [], 0])
  assert.deepEqual(w.invalidated.sort(), went.sort())
})

test('the slate is gone for good: what was set aside is deleted, and nothing else', async () => {
  const w = await world()
  await w.run()
  const held = (await w.aside()).map((one) => one.to)
  await w.db.slateTrash.deleteOne({ _id: 's1' })
  assert.equal(await w.run(), null)
  assert.deepEqual([w.store.deleted.sort(), await w.aside(), w.store.files.size], [held.sort(), [], 0])
  assert.equal(w.removed.length, 3, 'and the addresses still answer nothing')
})

test('a file set aside has a random name the store’s own address never serves, and the list of them keeps no file', async () => {
  const key = heldKey(pic(1), 'a'.repeat(32))
  assert.equal(key, `held/${'a'.repeat(32)}.png`)
  assert.ok(isHeldFileKey(key))
  assert.equal(await servedFromStore(key, async () => ({ bytes: 'x' })), null)
  assert.equal(isReference('slateReportCases'), false)
})

test('what the drawing leaves out: a file kept here, a picture from another site by its name, one inside the slate, and those closed with it', () => {
  const note = (image) => ({ options: { image } })
  const slate = {
    nodes: [note(url(pic(1))), note(url(pic(2))), note('https://pictures.example/a.png'), note('https://pictures.example/a.png'), note('data:image/png;base64,AAAA'), note('javascript:alert(1)'), note('/art/hill.svg'), note(''), { options: {} }, {}],
    options: { containerStyle: { backgroundImage: 'url("https://sky.example/b.jpg")' } },
  }
  assert.deepEqual(attachedTo(slate, { base: BASE, aside: [pic(2)] }), {
    files: [{ href: url(pic(1)), from: null }, { href: 'https://pictures.example/a.png', from: 'pictures.example' }, { href: 'https://sky.example/b.jpg', from: 'sky.example' }],
    more: 0, closed: 1, inside: 1,
  })
  const none = { files: [], more: 0, closed: 0, inside: 0 }
  for (const empty of [undefined, {}, { nodes: [], options: {} }]) assert.deepEqual(attachedTo(empty, { base: BASE }), none)
  const many = attachedTo({ nodes: Array.from({ length: FILES_SHOWN + 5 }, (_, i) => note(`https://pictures.example/${i}.png`)) }, { base: BASE })
  assert.deepEqual([many.files.length, many.more], [FILES_SHOWN, 5])
})
