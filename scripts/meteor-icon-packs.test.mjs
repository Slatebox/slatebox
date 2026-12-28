// iconPacks.update and the iconPacks publication (web/app/server/methods/iconPacks.js, server/publications.js), run as
// Meteor runs them. r3 walk B5: NodeShape's Create sends { _id: null } for a new pack, and Match.Maybe inside an object
// only lets a key be left out, so Create answered 400 Match failed. And a person's own packs come first in the picker.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { ownPacksFirst } from '../web/app/imports/api/common/icon-packs-order.mjs'

await import('../web/app/server/methods/iconPacks.js')
const { db } = meteor
const icon = (id) => ({ id, name: `icon ${id}`, path: 'M0 0h1v1z' })

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([{ _id: 'ana' }, { _id: 'ben' }])
})

test('a new pack as NodeShape sends it ({ _id: null }) is made, private and the maker\'s own', async () => {
  // exactly NodeShape.updateOrCreateIconPack(true)'s shape
  assert.equal(await meteor.call('iconPacks.update', { userId: 'ana' }, { _id: null, visibility: 'private', icons: [icon('a'), icon('b')], name: 'My icons' }), true)
  const packs = [...db.iconPacks.docs.values()]
  assert.equal(packs.length, 1)
  assert.equal(packs[0].userId, 'ana')
  assert.equal(packs[0].name, 'My icons')
  assert.equal(packs[0].visibility, 'private')
  assert.deepEqual(packs[0].icons.map((i) => i.id), ['a', 'b'])
})

test('a new pack with no name (null) or no _id key at all is made too; a wrong type is still refused', async () => {
  await meteor.call('iconPacks.update', { userId: 'ana' }, { _id: null, visibility: null, name: null, icons: [icon('a')] })
  await meteor.call('iconPacks.update', { userId: 'ana' }, { visibility: 'private', icons: [icon('b')] })
  assert.equal(db.iconPacks.docs.size, 2)
  await assert.rejects(meteor.call('iconPacks.update', { userId: 'ana' }, { _id: 7, icons: [icon('c')] }), /Match/)
  await assert.rejects(meteor.call('iconPacks.update', { userId: 'ana' }, { _id: null, icons: 'nope' }), /Match/)
  assert.equal(db.iconPacks.docs.size, 2)
})

test('adding to a pack still needs it to be your own', async () => {
  await db.iconPacks.insertOne({ _id: 'p1', userId: 'ana', name: 'A', visibility: 'private', icons: [icon('a')] })
  await meteor.call('iconPacks.update', { userId: 'ana' }, { _id: 'p1', visibility: 'private', icons: [icon('b')] })
  assert.deepEqual(db.iconPacks.docs.get('p1').icons.map((i) => i.id), ['a', 'b'])
  await assert.rejects(meteor.call('iconPacks.update', { userId: 'ben' }, { _id: 'p1', visibility: 'private', icons: [icon('c')] }), /own packs/)
})

test('an icon leaves a pack by its id', async () => {
  await db.iconPacks.insertOne({ _id: 'p2', userId: 'ana', name: 'B', visibility: 'private', icons: [icon('a'), icon(7), icon('c')] })
  const left = async () => (await db.iconPacks.findOne({ _id: 'p2' })).icons.map((i) => i.id)
  for (const id of [undefined, null, { $ne: null }]) await assert.rejects(meteor.call('iconPacks.removeIcon', { userId: 'ana' }, 'p2', id), /Match/)
  assert.deepEqual(await left(), ['a', 7, 'c'])
  await meteor.call('iconPacks.removeIcon', { userId: 'ana' }, 'p2', 'a')
  await meteor.call('iconPacks.removeIcon', { userId: 'ana' }, 'p2', 7)
  assert.deepEqual(await left(), ['c'])
})

test('the picker lists the person\'s own packs first, then everyone else\'s, each by name', () => {
  const packs = [
    { _id: '1', name: 'Alpha public', userId: 'x' },
    { _id: '2', name: 'zebra mine', userId: 'ana' },
    { _id: '3', name: 'Beta team', userId: 'y' },
    { _id: '4', name: 'Apple mine', userId: 'ana' },
  ]
  assert.deepEqual(ownPacksFirst(packs, 'ana').map((p) => p._id), ['4', '2', '1', '3'])
  assert.deepEqual(ownPacksFirst(packs, null).map((p) => p._id), ['1', '4', '3', '2'], 'signed out: just by name')
  assert.deepEqual(ownPacksFirst(null, 'ana'), [])
})

test('NodeShape reads the packs through ownPacksFirst, and the publication\'s cursor is sorted by name', () => {
  const shape = readFileSync(new URL('../web/app/imports/ui/components/node/NodeShape.jsx', import.meta.url), 'utf8')
  assert.match(shape, /return ownPacksFirst\(IconPacks\.find\(\{\}, \{ sort: \{ name: 1 \} \}\)\.fetch\(\), Meteor\.userId\(\)\)/)
  assert.match(shape, /_id: isNew \? null : currentIconPackId/, 'NodeShape still sends null for a new pack (the case tested above)')
  const pub = readFileSync(new URL('../web/app/server/publications.js', import.meta.url), 'utf8')
  assert.match(pub, /return IconPacks\.find\(selector, \{ fields: \{ icons: 0 \}, sort: \{ name: 1 \} \}\)/)
})
