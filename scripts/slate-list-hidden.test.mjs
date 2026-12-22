// The Slates page's list (slates.open, getSlatesForUser) reads slate rows raw: the server's own fields (the nameless
// student mark, whose a held slate was) come off before it answers.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/slate-list-hidden.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query, op, sort, skip, limit) => {
  const rows = await collection.rawCollection().find(query, { sort: typeof sort === 'string' ? { [sort]: -1 } : sort }).toArray()
  return op === 'count' ? rows.length : rows.slice(skip || 0, limit ? (skip || 0) + limit : undefined)
} })
await import('../web/app/server/methods/slates.js')
const { db } = meteor

test('the Slates page\'s list never carries the student mark or a held slate\'s owner', async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'ana', orgId: 'A', teams: [{ orgId: 'A', owner: true }], emails: [{ address: 'ana@a.example', verified: true }], profile: { firstName: 'Ana' } })
  await db.slates.insertOne({ _id: 's1', shareId: 'share1', userId: 'ana', orgId: 'A', lastSaved: 2, nodes: [], studentTouched: true, heldOwnerId: 'ben', held: { classId: 'c1' }, options: { id: 's1', name: 'Plan', nameSearch: 'plan', isPrivate: true } })
  const listed = await meteor.call('slates.open', { userId: 'ana' }, { type: 'mine', skip: 0, limit: 20 })
  assert.equal(listed.slates.length, 1, 'the slate is listed')
  for (const field of ['studentTouched', 'heldOwnerId', 'held']) assert.equal(field in listed.slates[0], false, field)
  assert.equal(listed.slates[0].shareId, 'share1')
  // and the slate opened by its share id (read through the Slates wrapper, models.js)
  const opened = await meteor.call('slates.open', { userId: 'ana' }, { shareId: 'share1' })
  const one = opened?.slates?.[0] ?? opened?.slate ?? opened
  assert.ok(one && typeof one === 'object', 'the slate opens')
  for (const field of ['studentTouched', 'heldOwnerId', 'held']) assert.equal(JSON.stringify(opened).includes(`"${field}"`), false, field)
})

// (an undefined selector is passed on as it came, so Meteor matches nothing: models.js selectorOf, checked in
// student-marks.test.mjs; the in-memory stand-in here does not model Meteor's undefined)
test('a read with no selector at all is every row, the mark left out', async () => {
  meteor.resetDb()
  await db.slates.insertOne({ _id: 's1', shareId: 'share1', userId: 'ana', studentTouched: true, options: { id: 's1' } })
  const { Slates, SlatePresentations } = await import('../web/app/imports/api/common/models.js')
  await db.slatePresentations.insertOne({ _id: 'p1', slateShareId: 'share1', sourceOwnerId: 'ana' })
  assert.equal('sourceOwnerId' in (await SlatePresentations.findOneAsync()), false)
  const all = await Slates.find().fetchAsync()
  assert.deepEqual(all.map((one) => [one._id, 'studentTouched' in one]), [['s1', false]])
})
