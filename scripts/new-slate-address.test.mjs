// Opening an address (slates.open, getSlatesForUser): a new slate starts only at an address the server gave out; any other
// one nobody uses answers what a slate this person may not open answers. The real method over the in-memory database.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

await import('../web/app/server/methods/slates.js')
const { db } = meteor
const as = (userId) => ({ userId })
const open = (userId, shareId) => meteor.call('slates.open', as(userId), { shareId })

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([{ _id: 'ana' }, { _id: 'bo' }, { _id: 'guest', isAnonymous: true }])
  await db.slates.insertMany([
    { _id: 's1', userId: 'ana', shareId: 'a1b2c3d4e5', nodes: [], options: { id: 's1', name: 'Plan', isPrivate: true, url_name: 'spring-plan' } },
    { _id: 's2', userId: 'ana', shareId: 'plan-from-before', nodes: [], options: { id: 's2', name: 'Older', isPrivate: true } },
  ])
})

test('an address nobody uses answers what a slate the person may not open answers', async () => {
  for (const userId of ['bo', 'guest']) {
    for (const used of ['a1b2c3d4e5', 'spring-plan', 'plan-from-before']) assert.equal(await open(userId, used), null, used)
    for (const unused of ['autumn-plan', 'plan-from-after', 'budgetplan', 'A1B2C3D4E5', 'a1b2c3d4e5f', 'a1b2c3d4e5\n', 'k1c2d3e4']) assert.equal(await open(userId, unused), null, JSON.stringify(unused))
  }
  for (const used of ['a1b2c3d4e5', 'spring-plan', 'plan-from-before']) assert.equal((await open('ana', used)).slateBase.userId, 'ana', used)
})

test('a new slate starts at the address the server gave the page, and again after a reload', async () => {
  for (const userId of ['ana', 'guest']) {
    const address = await meteor.call('slates.generateShareId', as(userId))
    for (let i = 0; i < 2; i += 1) {
      const { exists, id } = await open(userId, address)
      assert.equal(exists, false)
      assert.match(id, /^[0-9a-f]{10}$/)
    }
  }
})
