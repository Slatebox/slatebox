// A saved run that holds its plan twice (server/common/run-plan.mjs: one for pages from before the design studio, one for
// today's) is published with the same line in both, whoever reads the slate.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
for (const key of ['server/presence/publication', 'server/agents/suggestions-publication', 'server/learn/in-flight']) meteor.mock(key, {})
await import('../web/app/server/publications.js')
const { splitRun } = await import('../web/app/server/common/run-plan.mjs')
const { FAMILIES } = await import('../web/app/imports/api/common/design/fonts/catalog.mjs')
const { db } = meteor

test('both plans of a run carry one line, and what they draw is as it was saved', async () => {
  meteor.resetDb()
  await db.users.insertMany([{ _id: 'ann', orgId: 'team1' }, { _id: 'bob', orgId: 'team2' }])
  await db.slates.insertOne({ _id: 's', shareId: 'share-s', userId: 'ann', orgId: 'team1', options: { name: 'Flyer', isPublic: true } })
  const font = FAMILIES.find((family) => family.set === 'design').name
  const whole = { message: 'Kept 1 change', operations: [{ kind: 'update_nodes', target: { ids: ['a'] }, changes: { text: 'Hi', fontFamily: font } }] }
  const stored = splitRun(whole)
  assert.equal(stored.fullPlan, whole)
  await db.slateOperationRuns.insertOne({ _id: 'r', slateShareId: 'share-s', revision: 1, createdAt: 1, ...stored })
  const read = async (userId) => (await meteor.subscribe('slateOperationRuns', userId ? { userId } : {}, 'share-s', 0)).docs[0]
  const mine = await read('ann')
  assert.deepEqual([mine.plan, mine.fullPlan], [stored.plan, whole])
  for (const who of ['bob', null]) {
    const run = await read(who)
    assert.equal(run.fullPlan.message, run.plan.message, `${who}`)
    assert.notEqual(run.fullPlan.message, whole.message, `${who}`)
    assert.deepEqual([run.plan.operations, run.fullPlan.operations], [stored.plan.operations, whole.operations], `${who}`)
  }
})
