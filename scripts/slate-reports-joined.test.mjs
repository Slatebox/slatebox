// A student's two accounts become one while a slate of theirs is closed: the report, the case and the blocks follow.
import assert from 'node:assert/strict'
import test from 'node:test'
import { createJoinAccounts } from '../web/app/server/roster/join-accounts.mjs'
import { createBlocks } from '../web/app/server/blocks/core.mjs'
import { memoryCollection } from './fixtures/roster/memory-store.mjs'
test('two accounts of a student, one with a closed slate, a report, blocks', async () => {
  const all = {}; const collection = (n) => (all[n] ||= memoryCollection())
  const j = createJoinAccounts({ collection, now: () => new Date('2026-12-28') })
  const at = new Date('2026-12-20')
  for (const u of [{ _id: 'now', orgId: 'school', teams: [{ orgId: 'school', role: 'member' }] }, { _id: 'was', orgId: 'school', teams: [{ orgId: 'school', role: 'member' }] }, { _id: 'stranger' }, { _id: 'teacher', orgId: 'school', teams: [{ orgId: 'school', role: 'member' }] }]) await collection('users').insertOne(u)
  const block = (by, who) => collection('personBlocks').insertOne({ _id: `${by}:${who}`, by, who, at, slate: { shareId: 's', name: 'n' } })
  await block('now', 'stranger'); await block('now', 'teacher'); await block('was', 'now')
  await collection('slateTrash').insertOne({ _id: 't1', shareId: 'sh', userId: 'now', checking: { state: 'checking' }, slate: { _id: 't1', userId: 'now', shareId: 'sh', options: {} } })
  await collection('slateReportCases').insertOne({ _id: 't1', ownerId: 'now', status: 'open', hidden: 'checking', teacherIds: ['teacher'] })
  await collection('slateReports').insertOne({ _id: 'r1', slateId: 't1', userId: 'was', ownerId: 'now', status: 'open' })
  await collection('slateReports').insertOne({ _id: 'r2', slateId: 'z', userId: 'now', ownerId: 'stranger', status: 'open' })
  await collection('slateReports').insertOne({ _id: 'r3', slateId: 'z', userId: 'was', ownerId: 'stranger', status: 'open' })
  const { moved } = await j.join('now', 'was')
  assert.ok(Object.keys(moved).length)
  for (const n of ['slateTrash', 'slateReportCases', 'slateReports', 'personBlocks']) assert.doesNotMatch(JSON.stringify(all[n].all()), /"now"|now:|:now/, n)
  const b = createBlocks({ blocks: collection('personBlocks'), users: collection('users'), on: () => true })
  assert.equal(await b.apart('was', 'stranger'), true); assert.equal(await b.apart('was', 'teacher'), false, 'a pupil and their teacher go on')
})
