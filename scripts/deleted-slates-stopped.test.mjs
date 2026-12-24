// A delete for good that stops part way (a collection's delete fails, the server stops) is finished by the next run:
// the slate stays until its parts are gone, so the next run finds it again. One run per collection the parts name.
// Run: node --test scripts/deleted-slates-stopped.test.mjs
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createDeletedSlates } from '../web/app/server/deleted-slates/core.mjs'
import { purgeSelectors } from '../web/app/server/trash/core.mjs'
import { memoryCollection } from './sharing-test-stores.mjs'

const SLATES = [{ _id: 's1', shareId: 'share1', userId: 'gone' }, { _id: 's2', shareId: 'share2', userId: 'gone' }]
const NAMES = [...new Set(purgeSelectors(SLATES[0]).map((one) => one.collection))]

function world(failing) {
  const all = new Map()
  const collection = (name) => {
    if (!all.has(name)) all.set(name, memoryCollection())
    return all.get(name)
  }
  let failed = false
  const parts = (name) => {
    const real = collection(name)
    if (name !== failing) return real
    return { ...real, deleteMany: async (selector) => {
      if (!failed) { failed = true; throw new Error('server stopped') }
      return real.deleteMany(selector)
    } }
  }
  const deleted = createDeletedSlates({ deleted: collection('deletedSlates'), parts })
  return { collection, deleted }
}

async function seed({ collection }) {
  for (const one of SLATES) await collection('slates').insertOne({ ...one })
  // a row in every place the parts name, for each slate, and one of another slate that stays
  let n = 0
  for (const slate of [...SLATES, { _id: 'kept', shareId: 'kept-share' }]) {
    for (const { collection: name, selector } of purgeSelectors(slate)) {
      n += 1
      await collection(name).insertOne({ ...(selector._id ? {} : { _id: `${name}-${n}` }), ...selector })
    }
  }
}

const count = async (store, selector) => (await store.find(selector).toArray()).length

const leftOf = async ({ collection }, ids, shareIds) => {
  const left = {}
  for (const name of NAMES) {
    const rows = await collection(name).find({}).toArray()
    const theirs = rows.filter((row) => [row._id, row.slateId, row.slateShareId, row.boardId].some((value) => ids.includes(value) || shareIds.includes(value)))
    if (theirs.length) left[name] = theirs.length
  }
  return left
}

for (const failing of NAMES) {
  test(`stopped at ${failing}: the slates stay to be found, and the next run removes them and every part`, async () => {
    const w = world(failing)
    await seed(w)
    await assert.rejects(w.deleted.removeForGood(w.collection('slates'), { userId: 'gone' }), /server stopped/)
    // recorded, and still there: nothing of a slate that is gone can be left behind with nobody to find it
    assert.equal(await count(w.collection('slates'), { userId: 'gone' }), 2)
    assert.equal(await w.deleted.holds({ id: 's1' }), true)
    const again = await w.deleted.removeForGood(w.collection('slates'), { userId: 'gone' })
    assert.deepEqual(again.map((one) => one._id).sort(), ['s1', 's2'])
    assert.equal(await count(w.collection('slates'), { userId: 'gone' }), 0)
    assert.deepEqual(await leftOf(w, ['s1', 's2'], ['share1', 'share2']), {})
    // the other slate's rows stay
    const kept = await leftOf(w, ['kept'], ['kept-share'])
    assert.equal(Object.keys(kept).length, NAMES.length)
  })
}

test('the parts go before the slate, and again after it', async () => {
  const order = []
  const all = new Map()
  const collection = (name) => {
    if (!all.has(name)) all.set(name, memoryCollection())
    return all.get(name)
  }
  for (const one of SLATES) await collection('slates').insertOne({ ...one })
  const watched = (name) => ({ ...collection(name), deleteMany: async (selector) => { order.push(name); return collection(name).deleteMany(selector) } })
  const slates = watched('slates')
  slates.find = (...args) => collection('slates').find(...args)
  const deleted = createDeletedSlates({ deleted: collection('deletedSlates'), parts: watched })
  await deleted.removeForGood(slates, { userId: 'gone' })
  const at = order.indexOf('slates')
  assert.ok(order.slice(0, at).includes('comments') && order.slice(at + 1).includes('comments'), order.join(' '))
  // one delete per collection and field for the batch, not one per slate
  assert.equal(order.slice(0, at).filter((name) => name === 'comments').length, 1)
})

// What is left of a stopped delete is private.
const { resolveSlateRole } = await import('../web/app/server/methods/slate-role.mjs')
const roleOf = async (w, slateId, user) => {
  const slate = await w.collection('slates').findOne({ _id: slateId })
  const rows = await w.collection('slateAccess').find({ slateId }).toArray()
  return slate ? resolveSlateRole(slate, user, null, rows, undefined) : 'gone'
}
const PEOPLE = { stranger: { _id: 'stranger' }, barred: { _id: 'barred' }, 'signed out': null }
for (const failing of NAMES) {
  for (const [kind, options] of [['public', { isPublic: true, isPrivate: false }], ['unlisted', { isUnlisted: true, isPrivate: false }]]) {
    test(`stopped at ${failing}, a ${kind} slate: what is left is private`, async () => {
      const w = world(failing)
      await w.collection('slates').insertOne({ _id: 's1', shareId: 'share1', userId: 'gone', sharingRevision: 3, options })
      await w.collection('slateAccess').insertOne({ _id: 'link', slateId: 's1', type: kind, slateAccessPermissionId: 'READ', accessKey: 'key1' })
      await w.collection('slateAccess').insertOne({ _id: 'bar', slateId: 's1', type: kind, userId: 'barred', slateAccessPermissionId: 'NONE' })
      // before: its general link is READ
      if (kind === 'public') assert.equal(await roleOf(w, 's1', PEOPLE.stranger), 'READ')
      await assert.rejects(w.deleted.removeForGood(w.collection('slates'), { userId: 'gone' }), /server stopped/)
      const left = await w.collection('slates').findOne({ _id: 's1' })
      assert.ok(left, 'the slate stays until its parts are gone')
      assert.equal(left.sharingRevision, 4, 'open pages ask again at once')
      for (const [who, user] of Object.entries(PEOPLE)) assert.equal(await roleOf(w, 's1', user), null, `${who}: no role`)
      assert.equal(await roleOf(w, 's1', { _id: 'gone' }), 'EDIT', 'its owner still has it, to be finished')
      await w.deleted.removeForGood(w.collection('slates'), { userId: 'gone' })
      assert.equal(await w.collection('slates').findOne({ _id: 's1' }), null)
    })
  }
}
