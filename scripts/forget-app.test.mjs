// What a connected app left is forgotten when the app is disconnected (web/app/server/connections/forget.mjs, ended.mjs):
// everything held only because of it, nothing of the person's, of another app or of another person; a batch at a time,
// twice if need be, and on from where a stopped server left it.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMemoryDb } from './fakes/mongo-memory.mjs'
import { agentIdOf, leave, naming, ownWork } from './fakes/connected-app.mjs'
import { createForgetter, RECEIPT_REACHES_MS } from '../web/app/server/connections/forget.mjs'
import { createEndedConnections, ENDED_COLLECTION, LEASE_MS, LOOK_MS, SETTLE_MS, SINCE, WAIT_MS } from '../web/app/server/connections/ended.mjs'
import { connectionOf, madeThrough } from '../web/app/server/connections/connection-id.mjs'
import { DRAFT_QUIET_MS, endedBecause, KEEPING_MS, MEANT, PUT_OUT } from '../web/app/server/connections/why.mjs'
import { createAgentTasks, SLATEBOX_AGENT } from '../web/app/server/agents/agentTasks.mjs'
import { forgetAppInEnterprise } from '../enterprise/server/forget-app.mjs'

const COLLECTIONS = ['slateOperationRuns', 'apiIdempotencyRecords', 'execRuns', 'execConfirmations', 'mcpSlateViews', 'exportFiles', 'oauthRefreshFamily', 'oauthRequests', 'pendingChatCards', 'agentPresence', 'agentSuggestions', 'agentTasks', 'agentSlateControls', 'slateEmailInvites', 'projectReorgs', 'courseDrafts', 'courseResources', 'placeHandoffs', 'slateEvents', 'recipeInstances']
const OWN = ['slates', 'comments', 'slateAccess', 'slatePresentations', 'libraryItems', 'auditEvents']
const CALM = { warn() {} }
// settings.connections.forgetOnEnd, as the server's own code reads it
async function withSwitch(on, fn) {
  const before = globalThis.Meteor
  globalThis.Meteor = { settings: { connections: { forgetOnEnd: on } } }
  try { return await fn() } finally { globalThis.Meteor = before }
}

function setup({ batch, now = Date.now, ...options } = {}) {
  const rows = createMemoryDb()
  const db = { collection: (name) => rows[name] }
  const collection = (name) => db.collection(name)
  const released = []
  const previews = []
  const forget = createForgetter({
    collection, agentIdOf, now, batch,
    releaseUploads: async (keys) => { released.push(...keys) },
    removePreviewSlates: async (ids) => { previews.push(...ids) },
    more: () => [forgetAppInEnterprise],
    ...options,
  })
  return { db, collection, forget, released, previews }
}
const all = async (db, names) => Object.fromEntries(await Promise.all(names.map(async (name) => [name, (await db.collection(name).find({}).toArray()).sort((a, b) => (a._id < b._id ? -1 : 1))])))
const missing = async (db, rows) => { const out = []; for (const [name, _id] of rows) if (!(await db.collection(name).findOne({ _id }))) out.push(`${name}/${_id}`); return out }
const named = (rows) => rows.map(([name, _id]) => `${name}/${_id}`)

test('one app goes; the same person\'s other app, the other person and everybody\'s work stay as they are', async () => {
  const { db, forget } = setup()
  await ownWork(db, { userId: 'ana', slateId: 'slate1' })
  await ownWork(db, { userId: 'ben', slateId: 'slate2' })
  const muse = await leave(db, { tokenId: 'appA', userId: 'ana', slateId: 'slate1' })
  const others = [
    await leave(db, { tokenId: 'appB', userId: 'ana', slateId: 'slate1' }),
    await leave(db, { tokenId: 'appC', userId: 'ben', slateId: 'slate1' }),
    await leave(db, { tokenId: 'appD', userId: 'ben', slateId: 'slate2' }),
  ]
  const work = await all(db, OWN)
  const theirs = async () => {
    const rows = await all(db, COLLECTIONS.filter((name) => name !== 'agentSlateControls'))
    return Object.fromEntries(Object.entries(rows).map(([name, list]) => [name, list.filter((row) => !String(row._id).includes('appA'))]))
  }
  const before = await theirs()

  await forget({ tokenId: 'appA', userId: 'ana' })

  assert.deepEqual((await missing(db, muse.gone)).sort(), named(muse.gone).sort(), 'what was only the app\'s is gone')
  assert.deepEqual(await missing(db, muse.kept), [], 'what somebody else needs is still there')
  assert.deepEqual(await naming(db, COLLECTIONS, 'appA'), [], 'and nothing names the connection any more')
  assert.deepEqual(await theirs(), before)
  assert.deepEqual(await all(db, OWN), work)
  const controls = await db.collection('agentSlateControls').findOne({ _id: 'slate1' })
  assert.deepEqual(Object.keys(controls.modes).sort(), others.slice(0, 2).map((one) => one.agentId).sort(), 'only its own switch went')
})

test('what stays loses the app\'s name with its id, and keeps the rest', async () => {
  const { db, forget } = setup()
  await leave(db, { tokenId: 'appA', userId: 'ana', name: 'Some App' })
  await forget({ tokenId: 'appA', userId: 'ana' })
  const get = (name, _id) => db.collection(name).findOne({ _id })
  const kept = await get('agentSuggestions', 'kept-appA')
  assert.deepEqual(kept.items.map((item) => item.op.text), ['somebody kept this'])
  assert.equal(kept.folds.length, 0)
  assert.ok(kept.agentRemovedAt)
  const task = await get('agentTasks', 'shared-appA')
  assert.deepEqual([task.askedBy.label, task.log.map((entry) => entry.by), task.claim, task.status], ['An agent', ['An agent', 'A teammate'], null, 'submitted'])
  const save = await get('slateEvents', 'slate1:appA')
  assert.deepEqual([save.revision, save.actor, save.notes], [3, { kind: 'agent', userId: 'ana' }, ['n1']])
  const invite = await get('slateEmailInvites', 'sent-appA')
  assert.deepEqual([invite.state, invite.by, 'key' in invite], ['sent', {}, false])
  assert.deepEqual((await get('projectReorgs', 'applied-appA')).moves, [1])
  assert.deepEqual((await get('recipeInstances', 'recipe-appA')).repoSync, { viaAgent: 'agent', on: true })
  for (const name of COLLECTIONS) for (const row of await db.collection(name).find({}).toArray()) assert.equal(JSON.stringify(row).includes('Some App'), false, `${name}/${row._id}`)
})

test('run twice, or for a connection that left nothing: no change the second time', async () => {
  const { db, forget } = setup()
  await leave(db, { tokenId: 'appA', userId: 'ana' })
  await forget({ tokenId: 'appA', userId: 'ana' })
  const once = await all(db, COLLECTIONS)
  await forget({ tokenId: 'appA', userId: 'ana' }, { final: true })
  await forget({ tokenId: 'neverSeen', userId: 'ana' }, { final: true })
  assert.deepEqual(await all(db, COLLECTIONS), once)
})

test('stopped at any point, the next run finishes it', async () => {
  // how many times it breathes on one whole run
  let beats = 0
  const whole = setup()
  await leave(whole.db, { tokenId: 'appA', userId: 'ana' })
  await whole.forget({ tokenId: 'appA', userId: 'ana' }, { beat: async () => { beats += 1 } })
  const end = await all(whole.db, COLLECTIONS)
  assert.ok(beats > 10, `${beats} places to stop`)
  const shape = (rows) => JSON.stringify(rows, (key, value) => (['at', 'createdAt', 'expiresAt', 'sentAt', 'publishedAt', 'updatedAt', 'agentRemovedAt', 'until'].includes(key) ? 'time' : value))
  for (let stopAt = 1; stopAt <= beats; stopAt += 1) {
    const { db, forget } = setup()
    await leave(db, { tokenId: 'appA', userId: 'ana' })
    let n = 0
    await assert.rejects(forget({ tokenId: 'appA', userId: 'ana' }, { beat: async () => { n += 1; if (n === stopAt) throw new Error('the server went') } }), /the server went/)
    await forget({ tokenId: 'appA', userId: 'ana' })
    assert.equal(shape(await all(db, COLLECTIONS)), shape(end), `stopped at ${stopAt}`)
  }
})

test('a batch at a time: no delete or change names more rows than the batch, and it breathes between', async () => {
  const { db, collection } = setup()
  for (let i = 0; i < 25; i += 1) {
    await collection('slateOperationRuns').insertOne({ _id: `r${i}`, tokenId: 'appA', userId: 'ana', slateId: 'slate1', createdAt: new Date(0) })
    await collection('slateEvents').insertOne({ _id: `e${i}`, slateId: 'slate1', actor: { tokenId: 'appA', tokenName: 'A' } })
  }
  let most = 0
  const watched = (name) => {
    const real = db.collection(name)
    const seen = (query) => { if (query?._id?.$in) most = Math.max(most, query._id.$in.length) }
    return { ...real, deleteMany: (query) => { seen(query); return real.deleteMany(query) }, updateMany: (query, update) => { seen(query); return real.updateMany(query, update) } }
  }
  let beats = 0
  await createForgetter({ collection: watched, agentIdOf, batch: 10 })({ tokenId: 'appA', userId: 'ana' }, { beat: async () => { beats += 1 } })
  assert.equal(most, 10)
  assert.ok(beats >= 6)
  assert.equal((await collection('slateOperationRuns').find({}).toArray()).length, 0)
  assert.equal((await collection('slateEvents').find({ 'actor.tokenId': 'appA' }).toArray()).length, 0)
})

test('a receipt still on its way to an open canvas loses its words at once and goes on the last pass', async () => {
  const { db, forget } = setup()
  const now = new Date()
  await leave(db, { tokenId: 'appA', userId: 'ana', at: now })
  // a version it restored: a page that has not read it yet saves by which notes that changed (slate-versions/restored.mjs)
  const restored = { all: 1, notes: ['n1'], removed: [], settings: [] }
  await db.collection('slateOperationRuns').updateOne({ _id: 'run-appA' }, { $set: { restored } })
  await forget({ tokenId: 'appA', userId: 'ana' })
  const rows = await db.collection('slateOperationRuns').find({}).toArray()
  assert.deepEqual(rows.map((row) => row._id).sort(), ['ours-run-appA', 'run-appA'])
  assert.deepEqual(rows.find((row) => row._id === 'run-appA').restored, restored)
  assert.equal(rows.some((row) => 'input' in row || 'undo' in row), false, 'nothing to undo with, none of its words')
  const task = await db.collection('agentTasks').findOne({ _id: 'ours-appA' })
  assert.deepEqual([task.status, task.text, task.log, task.claim], ['canceled', 'The app that asked for this was disconnected.', [], null])
  await forget({ tokenId: 'appA', userId: 'ana' }, { final: true })
  assert.deepEqual(await naming(db, COLLECTIONS, 'appA'), [])
  assert.equal((await db.collection('slateOperationRuns').find({}).toArray()).length, 0)
  assert.equal(Boolean(await db.collection('agentTasks').findOne({ _id: 'ours-appA' })), false)
  assert.ok(RECEIPT_REACHES_MS < SETTLE_MS, 'the last pass comes after the receipts stopped being young')
})

test('pictures of a suggestion nobody kept are released, those of a kept one are not; preview slates of a draft go', async () => {
  const { db, forget, released, previews } = setup()
  const agentId = await agentIdOf('appA', 'slate1')
  const picture = (key) => `https://cdn.example.com/uploads/${key}`
  const { uploadKeysIn } = await import('../web/app/server/common/upload-removal.mjs')
  const [one, two] = [picture('ana/one.png'), picture('ana/two.png')]
  await db.collection('agentSuggestions').insertOne({ _id: 's', agentId, ownerId: 'ana', slateId: 'slate1', rev: 1, folds: [], items: [{ id: 'a', state: 'kept', op: { image: one } }, { id: 'b', state: 'waiting', op: { image: two } }] })
  await db.collection('courseDrafts').insertOne({ _id: 'd', userId: 'ana', tokenId: 'appA', preview: { slateIds: ['p1', 'p2'] } })
  await forget({ tokenId: 'appA', userId: 'ana' })
  assert.deepEqual(released, [...uploadKeysIn([two])])
  assert.deepEqual(previews, ['p1', 'p2'])
})

test('a file the person\'s own draft still uses stays, and an app\'s draft somebody else worked on is theirs', async () => {
  const { db, forget } = setup()
  await db.collection('courseResources').insertOne({ _id: 'page', userId: 'ana', tokenId: 'appA', text: 'x' })
  await db.collection('courseDrafts').insertOne({ _id: 'mine', userId: 'ana', resources: [{ resourceId: 'page' }] })
  await forget({ tokenId: 'appA', userId: 'ana' })
  assert.deepEqual(await db.collection('courseResources').findOne({ _id: 'page' }), { _id: 'page', userId: 'ana', text: 'x' })
  assert.ok(await db.collection('courseDrafts').findOne({ _id: 'mine' }))
})

test('it never runs without a connection and a person', async () => {
  const { forget } = setup()
  for (const [tokenId, userId] of [[null, 'ana'], ['', 'ana'], [{ $ne: null }, 'ana'], ['session:x', 'ana'], ['appA', null], ['appA', { $ne: 1 }]]) await assert.rejects(forget({ tokenId, userId }), /needs a connection/)
})

test('only an app\'s connection is stamped on what it makes: not a person, our agent, a recipe or a chat', () => {
  assert.equal(connectionOf({ kind: 'agent', tokenId: 'abcDEF123' }), 'abcDEF123')
  return withSwitch(true, () => {
    assert.deepEqual(madeThrough({ kind: 'agent', tokenId: 'abcDEF123' }), { tokenId: 'abcDEF123' })
    for (const principal of [null, { kind: 'user', userId: 'ana' }, { kind: 'agent', tokenId: 'chat:1' }, { kind: 'agent', tokenId: 'agent:slatebox:1' }, { kind: 'agent', firstParty: true, tokenId: 'abc' }]) assert.deepEqual(madeThrough(principal), {})
  })
})

test('switched off, nothing that is stored names a connection, nor why one ended', async () => {
  const app = { kind: 'agent', tokenId: 'abcDEF123' }
  const asked = async () => {
    const rows = createMemoryDb()
    const tasks = createAgentTasks({ collection: rows.agentTasks, newId: () => 't1' })
    await tasks.create({ slate: { _id: 'slate1', shareId: 's' }, text: 'Do this', by: { label: 'Some App', userId: 'ana', tokenId: 'abcDEF123' } })
    return JSON.stringify(await rows.agentTasks.find({}).toArray())
  }
  for (const [on, says] of [[false, 0], [undefined, 0], ['true', 0], [true, 1]]) {
    await withSwitch(on, async () => {
      assert.equal(Object.keys(madeThrough(app)).length, says)
      assert.equal(Object.keys(endedBecause(MEANT)).length, says)
      assert.equal((await asked()).includes('abcDEF123'), Boolean(says))
    })
  }
})

// ---------------------------------------------------------------- when it runs

function clocked(options = {}) {
  let at = Date.now()
  const now = () => at
  const base = setup({ now, ...options })
  const ended = (holder, more = {}) => createEndedConnections({ collection: base.collection, forget: base.forget, holder, now, log: CALM, ...more })
  return { ...base, now, ended, wait: (ms) => { at += ms } }
}
const token = (_id, userId, more = {}) => ({ _id, userId, kind: 'oauth', name: 'Some App', revokedAt: null, ...more })
const meant = (at) => ({ revokedAt: at, forgetWhy: MEANT })

test('a connection somebody meant to end is forgotten at once and once more after the calls under way have settled', async () => {
  const { db, ended, wait, now } = clocked()
  const server = ended('one')
  await server.run()
  await db.collection('slateApiTokens').insertOne(token('appA', 'ana'))
  await db.collection('slateApiTokens').insertOne(token('appB', 'ana'))
  await leave(db, { tokenId: 'appA', userId: 'ana' })
  const other = await leave(db, { tokenId: 'appB', userId: 'ana' })
  assert.deepEqual(await server.run(), { queued: 0, passes: 0, stopped: 0 }, 'nothing while both are connected')
  wait(1000)
  await db.collection('slateApiTokens').updateOne({ _id: 'appA' }, { $set: meant(now()) })
  assert.deepEqual(await server.run(), { queued: 1, passes: 1, stopped: 0 })
  assert.deepEqual(await naming(db, COLLECTIONS, 'appA'), [])
  // a call that was already running writes its receipt now
  await db.collection('slateOperationRuns').insertOne({ _id: 'late', tokenId: 'appA', userId: 'ana', slateId: 'slate1', createdAt: new Date(now()) })
  assert.equal((await server.run()).passes, 0, 'not due yet')
  wait(SETTLE_MS)
  assert.equal((await server.run()).passes, 1)
  assert.deepEqual(await naming(db, COLLECTIONS, 'appA'), [])
  assert.equal(Boolean(await db.collection('slateOperationRuns').findOne({ _id: 'late' })), false)
  assert.equal((await db.collection(ENDED_COLLECTION).find({}).toArray()).length, 0)
  assert.ok((await db.collection('slateApiTokens').findOne({ _id: 'appA' })).forgottenAt)
  assert.deepEqual(await missing(db, [...other.gone, ...other.kept]), [])
  assert.deepEqual(await server.run(), { queued: 0, passes: 0, stopped: 0 }, 'and it is never taken up again')
})

test('apps disconnected before this ran first are left as they are, unless the server\'s owner says otherwise', async () => {
  const { db, ended, now } = clocked()
  await db.collection('slateApiTokens').insertOne(token('earlierApp', 'ana', { revokedAt: now() - WAIT_MS - 86400000 }))
  await leave(db, { tokenId: 'earlierApp', userId: 'ana' })
  assert.equal((await ended('one').run()).queued, 0)
  assert.ok(await db.collection('systemSettings').findOne({ _id: SINCE }))
  assert.ok((await naming(db, COLLECTIONS, 'earlierApp')).length > 10)
  assert.equal((await ended('one', { earlier: true }).run()).passes, 1)
  assert.deepEqual(await naming(db, COLLECTIONS, 'earlierApp'), [])
})

test('a personal token turned off is a key change, not an app leaving: nothing is removed', async () => {
  const { db, ended, now, wait } = clocked()
  await ended('one').run()
  wait(1000)
  await db.collection('slateApiTokens').insertOne({ _id: 'sbx', userId: 'ana', name: 'my script', revokedAt: now() })
  await leave(db, { tokenId: 'sbx', userId: 'ana' })
  assert.equal((await ended('one').run()).queued, 0)
})

test('a deleted account\'s connections are queued before their rows go, and only its own', async () => {
  const { db, ended, wait } = clocked()
  const server = ended('one')
  for (const row of [token('appA', 'ana'), { _id: 'sbx', userId: 'ana', revokedAt: null }, token('appB', 'ben')]) await db.collection('slateApiTokens').insertOne(row)
  for (const [tokenId, userId] of [['appA', 'ana'], ['sbx', 'ana'], ['appB', 'ben']]) await leave(db, { tokenId, userId })
  assert.equal(await server.accountEnding('ana'), 2)
  assert.equal(await server.accountEnding('ana'), 2, 'twice is once')
  await db.collection('slateApiTokens').deleteMany({ userId: 'ana' })
  assert.equal((await server.run()).passes, 2)
  wait(SETTLE_MS)
  assert.equal((await server.run()).passes, 2)
  assert.deepEqual([...await naming(db, COLLECTIONS, 'appA'), ...await naming(db, COLLECTIONS, 'sbx')], [])
  assert.ok((await naming(db, COLLECTIONS, 'appB')).length > 10)
  assert.equal(await server.accountEnding(undefined), 0)
})

test('two servers: one does it; when that one goes half way the other takes over once its hold lapses', async () => {
  const { db, collection, forget, ended, now, wait } = clocked()
  let hang
  const stuck = createEndedConnections({ collection, forget: () => { hang = true; return new Promise(() => {}) }, holder: 'one', now, log: CALM })
  await ended('two').run()
  wait(1000)
  await db.collection('slateApiTokens').insertOne(token('appA', 'ana', meant(now())))
  await leave(db, { tokenId: 'appA', userId: 'ana' })
  stuck.run()
  while (!hang) await new Promise((resolve) => { setImmediate(resolve) })
  assert.equal((await ended('two').run()).passes, 0, 'held by the first')
  wait(LEASE_MS + 1)
  assert.equal((await ended('two').run()).passes, 1)
  assert.deepEqual(await naming(db, COLLECTIONS, 'appA'), [])
  assert.equal(typeof forget, 'function')
})

test('an error leaves it queued and it is tried again; the log says the kind of error only', async () => {
  const lines = []
  const { db, collection, forget, now, wait } = clocked()
  let fail = true
  const server = createEndedConnections({ collection, forget: async (...given) => { if (fail) throw Object.assign(new Error('note words here'), { code: 11600 }); return forget(...given) }, holder: 'one', now, log: { warn: (line) => lines.push(line) } })
  await server.run()
  wait(1000)
  await db.collection('slateApiTokens').insertOne(token('appA', 'ana', meant(now())))
  await leave(db, { tokenId: 'appA', userId: 'ana' })
  assert.deepEqual(await server.run(), { queued: 1, passes: 0, stopped: 1 })
  assert.equal(lines.length, 1)
  assert.doesNotMatch(lines[0], /note words|appA|ana\b/)
  fail = false
  assert.equal((await server.run()).passes, 0, 'not at once')
  wait(60_000)
  assert.equal((await server.run()).passes, 1)
  assert.deepEqual(await naming(db, COLLECTIONS, 'appA'), [])
})

// ---------------------------------------------------------------- when nobody meant it: the wait

const everything = async (db, tokenId) => (await naming(db, COLLECTIONS, tokenId)).length
// connected at the start, ended a second later, by a door that says `why` or nothing
async function endedApp({ why = null, clientId = 'client1', ...options } = {}) {
  const world = clocked()
  const server = world.ended('one', options)
  await server.run()
  const connect = (_id, more = {}) => world.db.collection('slateApiTokens').insertOne(token(_id, 'ana', { clientId, createdAt: world.now(), ...more }))
  await connect('appA')
  const left = await leave(world.db, { tokenId: 'appA', userId: 'ana' })
  world.wait(1000)
  const end = (_id, more = {}) => world.db.collection('slateApiTokens').updateOne({ _id }, { $set: { revokedAt: world.now(), ...more } })
  await end('appA', why ? { forgetWhy: why } : {})
  const rows = () => world.db.collection(ENDED_COLLECTION).find({}).toArray()
  return { ...world, server, left, connect, end, rows }
}

test('nobody meant it: nothing goes for 7 days, then everything does', async () => {
  for (const why of [null, PUT_OUT]) {
    const { db, server, wait, left, rows } = await endedApp({ why })
    const before = await everything(db, 'appA')
    assert.deepEqual(await server.run(), { queued: 1, passes: 0, stopped: 0 })
    for (let day = 0; day < 6; day += 1) { wait(86400000); assert.equal((await server.run()).passes, 0) }
    assert.equal(await everything(db, 'appA'), before)
    assert.deepEqual(await missing(db, [...left.gone, ...left.kept]), [])
    wait(86400000)
    assert.equal((await server.run()).passes, 1)
    assert.deepEqual(await naming(db, COLLECTIONS, 'appA'), [])
    wait(SETTLE_MS)
    assert.equal((await server.run()).passes, 1)
    assert.deepEqual(await rows(), [])
  }
})

test('the same person connects the same app again in that time: nothing goes, and all of it goes with that later connection', async () => {
  for (const more of [{}, { clientId: 'registered-again' }]) {
    const { db, server, wait, connect, end, rows } = await endedApp()
    const before = await everything(db, 'appA')
    await server.run()
    wait(86400000)
    await connect('appB', more)
    await leave(db, { tokenId: 'appB', userId: 'ana' })
    wait(LOOK_MS)
    await server.run()
    assert.deepEqual(await rows(), [], 'it waits no longer')
    wait(30 * 86400000)
    assert.equal((await server.run()).passes, 0)
    assert.equal(await everything(db, 'appA'), before, 'a month later it is all still there')
    await end('appB', { forgetWhy: MEANT })
    await server.run()
    assert.deepEqual([await everything(db, 'appA'), await everything(db, 'appB')], [0, 0], 'Disconnect means both')
    wait(SETTLE_MS)
    await server.run()
    assert.deepEqual(await rows(), [])
  }
})

test('another connection of the same app that was made before and stands keeps it; one that ended or lapsed does not', async () => {
  const older = (now, more) => ({ createdAt: now - 86400000, refreshExpiresAt: now + 60 * 86400000, ...more })
  const { db, server, wait, connect, end, rows, now } = await endedApp()
  await connect('appB', older(now()))
  const before = await everything(db, 'appA')
  await server.run()
  wait(WAIT_MS + LOOK_MS)
  assert.equal((await server.run()).passes, 0)
  assert.deepEqual(await rows(), [], 'it waits no longer')
  assert.equal(await everything(db, 'appA'), before)
  // the one that kept it ends without anybody's Disconnect: both wait, and both go
  await end('appB')
  await server.run()
  assert.equal(await everything(db, 'appA'), before)
  wait(WAIT_MS)
  await server.run()
  assert.equal(await everything(db, 'appA'), 0)
  for (const more of [{ revokedAt: 1 }, { refreshExpiresAt: 1 }]) {
    const other = await endedApp()
    await other.connect('appB', older(other.now(), more))
    other.wait(WAIT_MS)
    await other.server.run()
    assert.equal(await everything(other.db, 'appA'), 0, JSON.stringify(more))
  }
})

test('a course draft that is being written is left until it has been quiet, with the page read for it; then both go', async () => {
  const { db, server, wait, end, connect, now } = await endedApp()
  await connect('appC', { clientId: 'client3', name: 'A Third App' })
  await db.collection('courseDrafts').insertOne({ _id: 'd', userId: 'ana', tokenId: 'appC', rev: 4, updatedAt: new Date(now()), resources: [{ resourceId: 'page' }] })
  await db.collection('courseResources').insertOne({ _id: 'page', userId: 'ana', tokenId: 'appC', text: 'x' })
  await end('appC', { forgetWhy: MEANT })
  const there = async () => [Boolean(await db.collection('courseDrafts').findOne({ _id: 'd' })), Boolean(await db.collection('courseResources').findOne({ _id: 'page' }))]
  await server.run()
  assert.deepEqual(await there(), [true, true])
  await db.collection('courseDrafts').updateOne({ _id: 'd' }, { $set: { rev: 5, updatedAt: new Date(now() + SETTLE_MS - 1) } })
  wait(SETTLE_MS)
  assert.equal((await server.run()).stopped, 1, 'still being written: tried again')
  assert.deepEqual(await there(), [true, true])
  for (let i = 0; i < 4; i += 1) { wait(DRAFT_QUIET_MS); await server.run() }
  assert.deepEqual(await there(), [false, false])
  assert.equal(await db.collection(ENDED_COLLECTION).findOne({ _id: 'appC' }), null)
})

test('another app, another person’s or an app without a name does not keep it', async () => {
  const { db, server, wait, connect } = await endedApp()
  await connect('other', { clientId: 'client2', name: 'Another App' })
  await db.collection('slateApiTokens').insertOne(token('bens', 'ben', { clientId: 'client1', createdAt: Date.now() + 5000 }))
  wait(WAIT_MS)
  assert.equal((await server.run()).passes, 1)
  assert.equal(await everything(db, 'appA'), 0)
  const w = clocked()
  const one = w.ended('one')
  await one.run()
  await w.db.collection('slateApiTokens').insertOne(token('x', 'ana', { clientId: 'c1', name: 'An MCP app', createdAt: w.now(), revokedAt: w.now() + 1 }))
  await leave(w.db, { tokenId: 'x', userId: 'ana' })
  await w.db.collection('slateApiTokens').insertOne(token('y', 'ana', { clientId: 'c2', name: 'An MCP app', createdAt: w.now() + 5 }))
  w.wait(WAIT_MS + 10)
  assert.equal((await one.run()).passes, 1, 'two apps that gave no name are not one app')
})

test('somebody who was put out and is let in again keeps it; whose sign-in ended another way does not by that alone', async () => {
  let back = false
  const { db, server, wait, rows } = await endedApp({ why: PUT_OUT, isBack: async (connection) => { assert.equal(connection.userId, 'ana'); return back } })
  const before = await everything(db, 'appA')
  await server.run()
  wait(3 * 86400000)
  await server.run()
  back = true
  wait(LOOK_MS)
  await server.run()
  assert.deepEqual(await rows(), [])
  wait(30 * 86400000)
  await server.run()
  assert.equal(await everything(db, 'appA'), before)
  const other = await endedApp({ isBack: async () => true })
  other.wait(WAIT_MS)
  assert.equal((await other.server.run()).passes, 1)
})

test('it waits, and then the account is deleted: it goes at once', async () => {
  const { db, server } = await endedApp()
  await server.run()
  assert.ok(await everything(db, 'appA'))
  await server.accountEnding('ana')
  await db.collection('slateApiTokens').deleteMany({ userId: 'ana' })
  assert.equal((await server.run()).passes, 1)
  assert.equal(await everything(db, 'appA'), 0)
})

test('a server that stops during the wait loses nothing: another one goes on', async () => {
  const { db, server, ended, wait } = await endedApp()
  await server.run()
  wait(WAIT_MS)
  assert.equal((await ended('two').run()).passes, 1)
  assert.equal(await everything(db, 'appA'), 0)
})

// ---------------------------------------------------------------- races

const suggestion = (more) => ({ slateId: 'slate1', ownerId: 'ana', rev: 1, folds: [], items: [{ id: 'i', kind: 'add', state: 'pending', nodeId: 'n', node: { options: { text: 'words' } } }], ...more })

test('a suggestion somebody is keeping right now is left alone; the last pass waits until that is over', async () => {
  const { db, collection, forget } = setup()
  const agentId = await agentIdOf('appA', 'slate1')
  await collection('agentSuggestions').insertOne(suggestion({ _id: 'keeping', agentId, keepingAt: new Date() }))
  await collection('agentSuggestions').insertOne(suggestion({ _id: 'waiting', agentId }))
  await forget({ tokenId: 'appA', userId: 'ana' })
  assert.deepEqual((await collection('agentSuggestions').find({}).toArray()).map((row) => row._id), ['keeping'])
  await assert.rejects(forget({ tokenId: 'appA', userId: 'ana' }, { final: true }), /being kept/, 'the queue tries again')
  // the Keep that never came to an end
  await collection('agentSuggestions').updateOne({ _id: 'keeping' }, { $set: { keepingAt: new Date(Date.now() - KEEPING_MS - 1) } })
  await forget({ tokenId: 'appA', userId: 'ana' }, { final: true })
  assert.deepEqual(await naming(db, COLLECTIONS, agentId), [])
})

test('a suggestion somebody keeps between the read and the delete is never deleted', async () => {
  const { db } = setup()
  const agentId = await agentIdOf('appA', 'slate1')
  const actions = db.collection('agentSuggestions')
  await actions.insertOne(suggestion({ _id: 's', agentId }))
  let kept = false
  // the Keep of a server without the mark, or one that settles right here: it moves the rev and nothing else can tell
  const watched = (name) => (name !== 'agentSuggestions' ? db.collection(name) : {
    ...actions,
    find: actions.find,
    findOne: async (query, options) => {
      const doc = await actions.findOne(query, options)
      if (doc && !kept) { kept = true; await actions.updateOne({ _id: 's' }, { $set: { 'items.0.state': 'kept' }, $inc: { rev: 1 } }) }
      return doc
    },
  })
  await createForgetter({ collection: watched, agentIdOf })({ tokenId: 'appA', userId: 'ana' })
  assert.equal((await actions.findOne({ _id: 's' }))?.items[0].state, 'kept')
})

test('what our own agent still saves for the app after the first pass goes with the last one', async () => {
  const { db, server, wait, now } = await endedApp({ why: MEANT })
  await server.run()
  const ours = 'agent:slatebox:ours-appA'
  await db.collection('agentSuggestions').insertOne(suggestion({ _id: 'late', agentId: await agentIdOf(ours, 'slate1') }))
  await db.collection('slateOperationRuns').insertOne({ _id: 'lateRun', tokenId: ours, userId: 'ana', slateId: 'slate1', createdAt: new Date(now()) })
  wait(SETTLE_MS)
  assert.equal((await server.run()).passes, 1)
  assert.equal(await db.collection('agentSuggestions').findOne({ _id: 'late' }), null)
  assert.equal(await db.collection('slateOperationRuns').findOne({ _id: 'lateRun' }), null)
})

test('what the person wrote in a task the app asked for stays; a button’s words are not theirs', async () => {
  const { db, collection, forget } = setup()
  const asked = { by: 'Some App', userId: 'ana', tokenId: 'appA', kind: 'asked', text: 'Do this' }
  const task = (_id, log, more = {}) => collection('agentTasks').insertOne({ _id, slateId: 'slate1', askedBy: { userId: 'ana', label: 'Some App', tokenId: 'appA' }, assignedBy: 'ana', assignee: 'any', status: 'submitted', text: 'Do this', claim: null, rev: 1, log: [asked, ...log], ...more })
  await task('written', [{ by: 'Ana', userId: 'ana', kind: 'message', text: 'Use the green one, not the blue one' }])
  await task('done', [{ by: 'Ana', userId: 'ana', kind: 'handoff', text: 'Handed to any agent: my own long instructions' }], { status: 'completed' })
  await task('pressed', [{ by: 'Ana', userId: 'ana', kind: 'approved', text: 'Approved' }, { by: SLATEBOX_AGENT.label, kind: 'message', text: 'Done' }])
  for (const final of [false, true]) {
    await forget({ tokenId: 'appA', userId: 'ana' }, { final })
    const rows = (await collection('agentTasks').find({}).toArray()).sort((a, b) => (a._id < b._id ? -1 : 1))
    assert.deepEqual(rows.map((row) => [row._id, row.status, row.log.map((entry) => entry.text)]), [
      ['done', 'completed', ['Handed to any agent: my own long instructions']],
      ['written', 'canceled', ['Use the green one, not the blue one']],
    ])
    assert.deepEqual(await naming(db, ['agentTasks'], 'appA'), [])
    assert.doesNotMatch(JSON.stringify(rows), /Some App|Do this/)
  }
})
