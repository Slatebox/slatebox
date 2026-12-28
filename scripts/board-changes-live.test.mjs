// Who changed what on a board, by the doors it really goes through: a card is moved with creativeSlates.save and
// creativeSlates.play, by a sync and inside a transaction, and versions.list says it. (The rules: board-changes.test.mjs.)
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/board-changes-live.test.mjs
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { meteor } from './meteor-stubs.mjs'
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
meteor.mock('server/common/rawMongoSearch', { default: async (collection, query, op) => { const rows = await collection.rawCollection().find(query).toArray(); return op === 'count' ? rows.length : rows } })
meteor.db.slateEvents.aggregate = () => ({ toArray: async () => [] })
meteor.db.slateEvents.distinct = async () => []
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/permissions.js')
await import('../web/app/server/methods/creative-slates.js')
const { relaySeats } = await import('../web/app/server/common/relay-seats-meteor.js')
after(() => relaySeats.stop())
const { registry } = await import('../web/app/server/actions/mount.js')
const { slateSaveCore } = await import('../web/app/server/slate-save.js')
process.chdir(fileURLToPath(new URL('../web/app', import.meta.url)))
const { Meteor } = await import('meteor/meteor')
const { db } = meteor

const sprint = (lane, more = {}) => ({ version: 1, title: 'Sprint', lanes: [{ id: 'todo', label: 'To do' }, { id: 'done', label: 'Done' }], cards: [{ id: 'c1', label: 'Fix the door', laneId: lane, ...more }] })
const record = (workshop) => ({ revision: 3, model: { kind: 'workshop', version: 1, workshop } })
const slate = (id, more) => ({ _id: id, shareId: `share${id}`, userId: 'owner', orgId: 'A', sharingRevision: 1, revision: 1, nodes: [], nativeCanvasDrawing: true, options: { id, name: 'Sprint', isPublic: true }, isPublic: true, creative: record(sprint('todo')), ...more })
const person = (_id, orgId, more = {}) => ({ _id, orgId, teams: [{ orgId, via: 'invite' }], isAnonymous: false, emails: [{ address: `${_id}@x.example`, verified: true }], profile: { firstName: _id }, ...more })
const as = (userId) => ({ userId, connection: { id: `c-${userId}`, clientAddress: '127.0.0.1' } })
const caller = (userId, kind = 'person') => ({ kind, userId, tokenId: null, tokenName: null, scopes: ['slates:read', 'slates:write'] })
const program = (userId) => ({ kind: 'agent', userId, tokenId: `t-${userId}`, tokenName: 'Helper', scopes: ['slates:read', 'slates:write'] })
const history = async (who, id = 'board') => (await registry.run(who, 'versions.list', { shareId: `share${id}` }, who.kind === 'agent' ? {} : { inPage: true })).body
const texts = async (who, id) => (await history(who, id)).changes?.map((one) => one.text) ?? null
const settled = () => new Promise((resolve) => setTimeout(resolve, 20))
const move = async (userId, how) => {
  const done = await meteor.call('creativeSlates.play', as(userId), 'shareboard', [{ cardId: 'c1', laneId: 'done' }], null, ...(how ? [how] : []))
  await settled()
  return done
}
beforeEach(async () => {
  meteor.resetDb()
  await db.organizations.insertMany([{ _id: 'A', name: 'Team A' }, { _id: 'B', name: 'Team B' }])
  await db.users.insertMany([person('owner', 'A'), person('tom', 'A'), person('sue', 'B'), { _id: 'gus', isAnonymous: true, profile: {} },
    person('lea', 'B', { teams: [{ orgId: 'B', via: 'invite' }, { orgId: 'A', role: 'student', via: 'roster' }] })])
  await db.slates.insertMany([slate('board'), slate('mine', { userId: 'lea', orgId: 'B' })])
})

test('a card moved on the page is in the history a teammate and their agent read; nobody else is told of one', async () => {
  await move('owner')
  assert.deepEqual(await texts(caller('tom')), ['owner moved “Fix the door” from To do to Done'])
  assert.deepEqual(await texts(program('tom')), ['owner moved “Fix the door” from To do to Done'])
  assert.deepEqual(await texts(caller('owner')), ['You moved “Fix the door” from To do to Done'])
  for (const who of [caller('sue'), program('sue'), caller('gus', 'guest'), caller('lea')]) {
    const said = await history(who).then((body) => JSON.stringify(body), (error) => error.message)
    assert.ok(!/Fix the door|owner moved|changeCount|changesSince/.test(said), `${who.kind} ${who.userId}: ${said}`)
  }
})

test('beside versions that are kept, the changes are told too', async () => {
  await db.slateSnapshots.insertOne({ _id: 'v1', slateId: 'board', created: new Date(), title: 'Before', revision: 1, nodes: [], options: {} })
  await move('owner')
  const { changes, changeCount, changesSince } = await history(caller('owner'))
  assert.deepEqual([changes.length, changeCount, Number.isNaN(Date.parse(changesSince))], [1, 1, false])
})

test('a guest is told by the name the board shows for them', async () => {
  const had = { ...Meteor.settings }
  Object.assign(Meteor.settings, { slateboxAPI: { publicKey: 'pk', secretKey: 'relay-secret' } })
  try {
    await db.slates.updateOne({ _id: 'board' }, { $set: { publicAccess: 'edit' } })
    await slateSaveCore.save({ slateId: 'board', actor: { kind: 'guest', userId: 'gus' }, source: 'workshop', build: () => ({ set: { 'creative.model': record(sprint('done')).model } }) })
    await settled()
    const [said] = await texts(caller('tom'))
    assert.match(said, /^\S+ \S+ \(guest\) moved “Fix the door” from To do to Done$/)
  } finally { for (const key of Object.keys(Meteor.settings)) if (!(key in had)) delete Meteor.settings[key] }
})

test('a move that waited for a connection stands at the time it was made', async () => {
  await move('owner', { waited: 7_200_000 })
  const { changes: [one] } = await history(caller('tom'))
  assert.equal(Date.parse(one.arrived) - Date.parse(one.at), 7_200_000)
  assert.match(one.text, /made without a connection/)
})

test('what a sync moves is told as the sync’s, never as a person’s or their agent’s', async () => {
  const sync = { kind: 'agent', builtin: 'recipe', userId: 'owner', tokenId: 'cards:linear', scopes: ['slates:read', 'slates:write'], agent: { name: 'Linear sync', onBehalfOf: 'owner', colorIndex: 0 } }
  await registry.run(sync, 'slates.applyOperations', { shareId: 'shareboard', plan: { message: 'Keep cards in step', operations: [{ kind: 'workshop_edits', boardId: 'main', expectedRevision: 3, edits: [{ kind: 'move_card', card: { id: 'c1' }, lane: { id: 'done' } }] }] } }, { idempotencyKey: 'sync-1' })
  await settled()
  assert.deepEqual((await db.boardChanges.findOne({ slateId: 'board' })).by, { kind: 'agent', source: 'linear' })
  for (const who of ['tom', 'owner']) assert.deepEqual(await texts(caller(who)), ['From Linear: moved “Fix the door” from To do to Done'])
})

test('a student reads no others’ moves: not in the school’s team, and with an account of their own not on a class’s slate', async () => {
  const saved = async (id) => { await slateSaveCore.save({ slateId: id, actor: { kind: 'person', userId: 'sue' }, source: 'workshop', build: () => ({ set: { 'creative.model': record(sprint('done')).model } }) }); await settled() }
  // lea learns in team A and works in team B: a slate of B is hers to read, unless a class works on it
  await saved('mine')
  assert.deepEqual(await texts(caller('lea'), 'mine'), ['sue moved “Fix the door” from To do to Done'])
  await db.users.insertOne(person('pip', 'B', { classroom: { student: true } }))
  await db.slates.insertOne(slate('class', { userId: 'pip', orgId: 'B' }))
  await saved('class')
  assert.equal((await db.boardChanges.find({ slateId: 'class' }).toArray()).length, 1)
  assert.deepEqual(await texts(caller('sue'), 'class'), ['You moved “Fix the door” from To do to Done'])
  for (const who of ['lea', 'pip']) assert.ok(!/Fix the door|changesSince/.test(JSON.stringify(await history(caller(who), 'class').catch((error) => error.message))), who)
  await db.slates.updateOne({ _id: 'mine' }, { $set: { orgId: 'A' } })
  assert.ok(!/Fix the door|changesSince/.test(JSON.stringify(await history(caller('lea'), 'mine').catch((error) => error.message))))
})

test('in a transaction the save waits for the row, and hands its session on', async () => {
  const session = { id: 'tx' }, rows = db.boardChanges, plain = rows.replaceOne, given = []
  rows.replaceOne = async (query, doc, options) => { given.push(options); await settled(); return plain.call(rows, query, doc, options) }
  try {
    await slateSaveCore.save({ slateId: 'board', actor: { kind: 'person', userId: 'owner' }, source: 'workshop', session, build: () => ({ set: { 'creative.model': record(sprint('done')).model } }) })
    assert.equal((await rows.find({ slateId: 'board' }).toArray()).length, 1, 'the row is there when the save answers')
    assert.equal(given[0].session, session)
  } finally { rows.replaceOne = plain }
})

test('since when changes are kept is noted once, at the first start', async () => {
  await meteor.startup()
  await settled()
  const first = await db.boardChanges.findOne({ _id: 'since' })
  assert.ok(first?.since instanceof Date && !('at' in first) && !('slateId' in first))
  await meteor.startup()
  await settled()
  assert.deepEqual(await db.boardChanges.findOne({ _id: 'since' }), first)
})
