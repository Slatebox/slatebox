// End dates for four records that have none (web/app/server/connections/end-dates.mjs): off until the server's owner
// sets a number of days, and then only what is old enough and nothing else.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { createEndDates, endDateIndexes, endDates, FEWEST_DAYS } from '../web/app/server/connections/end-dates.mjs'

const DAY = 86400000
const NOW = Date.UTC(2027, 0, 1)
const ago = (days) => NOW - days * DAY
const on = (endDatesGiven) => endDates({ connections: { endDates: endDatesGiven } })
function setup(days) {
  const rows = createMemoryDb()
  return { rows, sweep: createEndDates({ collection: (name) => rows[name], days, now: () => NOW, batch: 2, sourcePage: (id) => `https://slatebox.test/courses/sources/${id}` }) }
}
const ids = async (collection) => (await collection.find({}).toArray()).map((row) => row._id).sort()

test('off: no settings, the example settings, and anything that is not a whole number of days large enough', async () => {
  const example = JSON.parse(readFileSync(new URL('../web/app/settings.example.json', import.meta.url), 'utf8'))
  assert.deepEqual(Object.keys(example.connections.endDates).sort(), Object.keys(FEWEST_DAYS).sort())
  assert.equal(example.connections.forgetEarlier, false)
  for (const settings of [undefined, {}, { connections: {} }, example]) assert.deepEqual(endDates(settings), {})
  assert.deepEqual(on({ saveLogDays: 0, firstActionDays: 1, usageDays: '400', courseFileDays: -5, other: 10 }), {})
  assert.deepEqual(endDateIndexes({}), [])
  const { rows, sweep } = setup({})
  await rows.aiAudit.insertOne({ _id: 'a', created: 0 })
  assert.deepEqual(await sweep(), {})
  assert.deepEqual(await ids(rows.aiAudit), ['a'])
})

test('nothing runs and no index is made while they are off', () => {
  const source = readFileSync(new URL('../web/app/server/connections/meteor.js', import.meta.url), 'utf8')
  const stop = source.indexOf('if (!Object.keys(days).length) return')
  assert.ok(stop > 0)
  for (const later of ["ensureDeclaredIndexes({ name: 'end-date-indexes'", 'endDateIndexes(days)', 'createEndDates({', "singleton('connections.endDates'"]) assert.ok(source.indexOf(later) > stop, later)
})

test('save log: only of slates deleted for good that long ago, never of one that is there', async () => {
  const { rows, sweep } = setup(on({ saveLogDays: 90 }))
  for (const [_id, days] of [['gone', 100], ['recent', 10], ['back', 100], ['trash', 100], ['more1', 95], ['more2', 95]]) {
    await rows.deletedSlates.insertOne({ _id, deletedAt: new Date(ago(days)) })
    await rows.slateEvents.insertOne({ _id: `${_id}:1`, slateId: _id, at: ago(900) })
  }
  await rows.slateEvents.insertOne({ _id: 'live:1', slateId: 'live', at: ago(3000) })
  await rows.slates.insertOne({ _id: 'back' }); await rows.slates.insertOne({ _id: 'live' }); await rows.slateTrash.insertOne({ _id: 'trash' })
  assert.deepEqual(await sweep(), { saveLogDays: 3 })
  assert.deepEqual(await ids(rows.slateEvents), ['back:1', 'live:1', 'recent:1', 'trash:1'])
  assert.deepEqual(await sweep(), { saveLogDays: 0 })
  assert.equal(on({ saveLogDays: 5000 }).saveLogDays, 335, 'while the deleted slate is still remembered')
})

test('first agent action: the app\'s name goes, the row stays while the account does', async () => {
  const { rows, sweep } = setup(on({ firstActionDays: 90 }))
  await rows.users.insertOne({ _id: 'ana' }); await rows.users.insertOne({ _id: 'ben' })
  await rows.agentFirstActions.insertOne({ _id: 'ana', client: 'Some App', via: 'mcp', at: new Date(ago(100)) })
  await rows.agentFirstActions.insertOne({ _id: 'ben', client: 'Some App', via: 'mcp', at: new Date(ago(10)) })
  await rows.agentFirstActions.insertOne({ _id: 'left', client: 'Some App', at: new Date(ago(100)) })
  assert.deepEqual(await sweep(), { firstActionDays: 2 })
  assert.equal('client' in await rows.agentFirstActions.findOne({ _id: 'ana' }), false)
  assert.equal((await rows.agentFirstActions.findOne({ _id: 'ana' })).via, 'mcp')
  assert.equal((await rows.agentFirstActions.findOne({ _id: 'ben' })).client, 'Some App')
  assert.deepEqual(await ids(rows.agentFirstActions), ['ana', 'ben'])
  assert.deepEqual(await sweep(), { firstActionDays: 0 })
})

test('usage records: the old ones, in batches; money records never', async () => {
  const { rows, sweep } = setup(on({ usageDays: 400 }))
  for (let i = 0; i < 7; i += 1) await rows.aiAudit.insertOne({ _id: `old${i}`, created: ago(500 + i) })
  await rows.aiAudit.insertOne({ _id: 'new', created: ago(399) })
  for (const name of ['meterEvents', 'walletLedger']) await rows[name].insertOne({ _id: 'cost', created: ago(2000) })
  assert.deepEqual(await sweep(), { usageDays: 7 })
  assert.deepEqual([await ids(rows.aiAudit), await ids(rows.meterEvents), await ids(rows.walletLedger)], [['new'], ['cost'], ['cost']])
})

test('files of published courses: a date once no published course cites them, none while one does', async () => {
  const { rows, sweep } = setup(on({ courseFileDays: 30 }))
  await rows.courseResources.insertOne({ _id: 'used', cited: true })
  await rows.courseResources.insertOne({ _id: 'byAddress', cited: true, canonicalUrl: 'https://example.org/page' })
  await rows.courseResources.insertOne({ _id: 'unused', cited: true })
  await rows.courseResources.insertOne({ _id: 'dated', cited: true, expiresAt: new Date(ago(-5)) })
  await rows.courseResources.insertOne({ _id: 'draftOnly', expiresAt: new Date(ago(-20)) })
  await rows.libraryItems.insertOne({ _id: 'c1', kind: 'course', status: 'published', course: { basedOn: [{ url: 'https://slatebox.test/courses/sources/used' }, { url: 'https://example.org/page' }] } })
  await rows.libraryItems.insertOne({ _id: 'c2', kind: 'course', status: 'removed', course: { basedOn: [{ url: 'https://slatebox.test/courses/sources/unused' }] } })
  assert.deepEqual(await sweep(), { courseFileDays: 1 })
  const dated = async (_id) => (await rows.courseResources.findOne({ _id })).expiresAt?.getTime()
  assert.deepEqual([await dated('used'), await dated('byAddress'), await dated('unused'), await dated('dated')], [undefined, undefined, NOW + 30 * DAY, ago(-5)])
})
