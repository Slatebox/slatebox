// Who a link lets in, while the rows that say so cannot be read: nobody. Each read of them fails in turn, at every door that
// asks (the canvas, an embed, the page's own title, the slate's feeds); none opens, and an address is not taken for an
// unused one. The real modules over the in-memory database.
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const { slateOpenStores } = await import('../web/app/server/methods/slates.js')
const { canCommentSlate, canReadSlate, findSlate } = await import('../web/app/server/common/slate-access.js')
const { onlyKnown } = await import('../web/app/server/common/known-answer.mjs')
const { createLinkOnlySlate } = await import('../web/app/server/first-load/link-only-slate.mjs')
const { oembed } = await import('../web/app/server/oembed/meteor.js')
const { db } = meteor

// what each failed read here writes into the log
const { error: logged } = console
console.error = (...said) => { if (said[0]?.message !== 'not read') logged(...said) }

const linkOnly = createLinkOnlySlate({ ...slateOpenStores, findSlate: (query, fields) => db.slates.findOne(query, { projection: fields }) })
// each door, for someone the slate is not shared with: what it lets them see, or a no (null or false)
const DOORS = {
  'the canvas, by its address': async () => (await meteor.call('slates.open', { userId: 'bo' }, { shareId: 'a1b2c3d4e5' }))?.slateBase ?? null,
  'the canvas, by its link': async () => { const answer = await meteor.call('slates.open', { userId: 'bo' }, { shareId: 'KEY12345' }); return answer?.exists === false ? 'an unused address' : answer?.slateBase ?? null },
  'the canvas, with no account': async () => (await meteor.call('slates.open', {}, { shareId: 'KEY12345' }))?.slateBase ?? null,
  'an embed, by its address': async () => (await oembed.resolve({ kind: 'slate', key: 'a1b2c3d4e5', projectKey: null })).embed,
  'an embed, by its link': async () => (await oembed.resolve({ kind: 'slate', key: 'KEY12345', projectKey: null })).embed,
  "the page's title, by its address": () => linkOnly('a1b2c3d4e5'),
  "the page's title, by its link": () => linkOnly('KEY12345'),
  'its feeds': async () => canReadSlate('bo', await findSlate({ slateId: 's1' })),
  'its feeds, with no account': async () => canReadSlate(null, await findSlate({ slateId: 's1' })),
  'its comments': async () => canCommentSlate('bo', await findSlate({ slateId: 's1' })),
}
const GUARDS = {
  'a password': { password: true, expiresAt: null, stamp: 'st' },
  'an end date that passed': { password: false, expiresAt: new Date(Date.now() - 1000), stamp: null },
}

async function link(guard = null, role = 'READ') {
  await db.slateAccess.insertOne({ _id: 's1', slateId: 's1', owningUserId: 'ana', accessKey: 'KEY12345', type: 'unlisted', userId: null, slateAccessPermissionId: guard ? 'NONE' : role, ...(guard && { guard: { role, ...guard } }) })
}
/** The nth read of the link's rows fails, until back(). */
function fails(nth) {
  const { find, findOne } = db.slateAccess
  let count = 0
  const no = async () => { throw new Error('not read') }
  const cursor = { toArray: no, next: no, sort: () => cursor, limit: () => cursor, project: () => cursor }
  db.slateAccess.find = (...given) => ((count += 1) === nth ? cursor : find.apply(db.slateAccess, given))
  db.slateAccess.findOne = (...given) => ((count += 1) === nth ? no() : findOne.apply(db.slateAccess, given))
  return { count: () => count, back: () => { db.slateAccess.find = find; db.slateAccess.findOne = findOne } }
}
const answerOf = (door) => door().then((said) => said || 'no', (error) => (error.message === 'not read' ? 'no' : Promise.reject(error)))

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([{ _id: 'ana' }, { _id: 'bo' }])
  await db.slates.insertOne({ _id: 's1', userId: 'ana', shareId: 'a1b2c3d4e5', projectId: null, nodes: [], options: { id: 's1', name: 'Plan', isUnlisted: true, isPrivate: false, isPublic: false } })
})

test('a link with nothing on it lets them in at every door', async () => {
  await link(null, 'COMMENT')
  for (const [name, door] of Object.entries(DOORS)) if (!name.startsWith('an embed')) assert.notEqual(await answerOf(door), 'no', name)
  await db.slateAccess.updateOne({ _id: 's1' }, { $set: { slateAccessPermissionId: 'READ' } })
  for (const [name, door] of Object.entries(DOORS)) if (name.startsWith('an embed')) assert.notEqual(await answerOf(door), 'no', name)
})

for (const [what, guard] of Object.entries(GUARDS)) {
  test(`a link with ${what} on it, and one read of its rows fails: no door lets them in`, async () => {
    await link(guard)
    for (const [name, door] of Object.entries(DOORS)) {
      const all = fails(0)
      const said = await answerOf(door)
      all.back()
      assert.equal(said, 'no', `${name}, every read well`)
      assert.ok(all.count() > 0, `${name} reads them`)
      for (let nth = 1; nth <= all.count(); nth += 1) {
        const one = fails(nth)
        try { assert.equal(await answerOf(door), 'no', `${name}, read ${nth} of ${all.count()} fails`) } finally { one.back() }
      }
    }
  })
}

test('what is open already is told that the rows could not be read, never no', async () => {
  await link({ password: true, expiresAt: null, stamp: 'st' })
  const slate = await findSlate({ slateId: 's1' })
  const one = fails(1)
  try { await assert.rejects(onlyKnown(() => canReadSlate('bo', slate)), /not read/) } finally { one.back() }
  assert.equal(await onlyKnown(() => canReadSlate('bo', slate)), false)
})

test('the rows the open rule reads are known, or the read fails', async () => {
  await link()
  for (const read of [() => slateOpenStores.findGrant({ accessKey: 'KEY12345' }), () => slateOpenStores.listGrants({ slateId: 's1', type: 'unlisted' })]) {
    assert.equal([await read()].flat()[0]._id, 's1')
    const one = fails(1)
    try { await assert.rejects(read(), /not read/) } finally { one.back() }
  }
  assert.equal(await slateOpenStores.findGrant({ accessKey: 'another' }), undefined)
})

test('a read of its rows that fails never makes an address in use a new slate', async () => {
  await link({ password: true, expiresAt: null, stamp: 'st' })
  // the link's address in the form the server gives new slates
  await db.slateAccess.updateOne({ _id: 's1' }, { $set: { accessKey: 'b1c2d3e4f5' } })
  const open = (shareId) => meteor.call('slates.open', { userId: 'bo' }, { shareId }).catch((error) => (error.message === 'not read' ? null : Promise.reject(error)))
  assert.equal((await open('c1d2e3f4a5')).exists, false, 'an address nobody uses')
  for (const address of ['a1b2c3d4e5', 'b1c2d3e4f5']) {
    const all = fails(0)
    await open(address)
    all.back()
    assert.ok(all.count() > 0)
    for (let nth = 1; nth <= all.count(); nth += 1) {
      const one = fails(nth)
      try { assert.equal(await open(address), null, `${address}, read ${nth} of ${all.count()} fails`) } finally { one.back() }
    }
  }
})
