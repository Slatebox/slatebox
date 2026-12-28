// The Slates page's list (slates.open, getSlatesForUser) reads slate rows raw: the server's own fields (the nameless
// student mark, whose a held slate was) come off before it answers.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/slate-list-hidden.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
// the stand-in has no text search: every row answers any word, so only a list's own limits decide what it holds
const everyWord = (part) => (Array.isArray(part) ? part.map(everyWord)
  : part?.constructor === Object ? Object.fromEntries(Object.entries(part).filter(([key]) => key !== '$text').map(([key, value]) => [key, everyWord(value)])) : part)
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query, op, sort, skip, limit) => {
  const rows = await collection.rawCollection().find(everyWord(query), { sort: typeof sort === 'string' ? { [sort]: -1 } : sort }).toArray()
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

test('a list is My slates, a team\'s or a project\'s: any other kind is an empty one', async () => {
  meteor.resetDb()
  await db.users.insertOne({ _id: 'ana', orgId: 'A', teams: [{ orgId: 'A' }], emails: [{ address: 'ana@a.example', verified: true }], profile: { firstName: 'Ana' } })
  await db.users.insertOne({ _id: 'guest', isAnonymous: true, profile: { firstName: 'Guest' } })
  const slate = (id, userId, orgId, options) => ({ _id: id, shareId: `share-${id}`, userId, orgId, lastSaved: 1, nodes: [{ options: { id: 'n', text: 'plan words' } }], options: { id, name: `Plan ${id}`, nameSearch: 'plan', ...options } })
  await db.slates.insertOne(slate('own', 'ana', 'A', { isPrivate: true }))
  await db.slates.insertOne(slate('mate', 'ben', 'A', { isPublic: true }))
  await db.slates.insertOne(slate('mate-private', 'ben', 'A', { isPrivate: true }))
  await db.slates.insertOne(slate('stranger', 'cy', 'B', { isPrivate: true }))
  await db.slates.insertOne(slate('stranger-public', 'cy', null, { isPublic: true }))
  const ids = async (userId, opts) => (await meteor.call('slates.open', { userId }, { skip: 0, limit: 20, ...opts }))?.slates?.map((one) => one.shareId).sort()
  for (const filterString of ['', 'plan']) {
    for (const userId of ['ana', 'guest']) {
      for (const type of [undefined, null, '', 'all', 'Mine', 'community', 'constructor', 1, true, ['mine'], ['team'], { type: 'mine' }]) {
        for (const more of [{}, { private: true }, { projectId: 'p1' }, { projectIds: ['p1'] }, { orgId: 'B' }, { courseSlates: 'hide' }]) {
          const said = await meteor.call('slates.open', { userId }, { skip: 0, limit: 20, type, filterString, ...more })
          assert.deepEqual(said, { slates: [], counts: { total: 0 } }, `${userId} ${JSON.stringify({ type, filterString, ...more })}`)
        }
      }
    }
    // the three kinds hold what they held
    assert.deepEqual(await ids('ana', { type: 'mine', filterString }), ['share-own'])
    assert.deepEqual(await ids('guest', { type: 'mine', filterString }), [])
    assert.deepEqual(await ids('ana', { type: 'team', filterString }), ['share-mate'])
    assert.deepEqual(await ids('guest', { type: 'team', filterString }), [])
    assert.deepEqual(await ids('ana', { type: 'project', projectId: 'none', filterString }), [])
  }
})
