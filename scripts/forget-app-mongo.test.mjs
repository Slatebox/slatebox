// Forgetting a disconnected app on a real MongoDB with the indexes the server declares: the same rows go as over the
// in-memory database, and no step reads a whole large collection. Skips where there is no mongod (rooms-mongo.mjs).
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { agentIdOf, leave, naming, ownWork } from './fakes/connected-app.mjs'
import { mongoUnavailable, openDatabase } from './rooms-mongo.mjs'
import { createEndedConnections, ENDED_COLLECTION, SETTLE_MS } from '../web/app/server/connections/ended.mjs'
import { createForgetter } from '../web/app/server/connections/forget.mjs'
import { ALL_INDEXES, SWITCHED_INDEXES } from '../web/app/server/indexes/all.mjs'
import { ensureIndexes } from '../web/app/server/indexes/ensure.mjs'
import { forgetAppInEnterprise } from '../enterprise/server/forget-app.mjs'
import { FORGOTTEN } from './fixtures/connection-records.mjs'

const skip = mongoUnavailable()
// kept for minutes or days, one row per something a person set up, or indexed by its own code at start
// (exec/audit.mjs, presence/agentPresence.mjs, oauth/meteor.js), which this test does not run
const SMALL = ['execConfirmations', 'mcpSlateViews', 'exportFiles', 'placeHandoffs', 'recipeInstances', 'systemSettings', 'agentPresence', 'execRuns', 'oauthRefreshFamily', 'agentSlateControls', ENDED_COLLECTION]
let database
before(async () => { if (!skip) database = await openDatabase('slatebox_forget_') })
after(async () => { await database?.close() })

const stages = (plan, out = []) => { if (plan?.stage) out.push(plan.stage); for (const part of [plan?.inputStage, plan?.queryPlan, ...(plan?.inputStages || [])]) if (part) stages(part, out); return out }

test('two apps of one person and one of another: only the one that ended is forgotten, by indexed reads', { skip }, async () => {
  const { db } = database
  await ensureIndexes({ collection: (name) => db.collection(name), specs: [...ALL_INDEXES, ...SWITCHED_INDEXES.connections], log: { log() {}, warn() {}, error() {} } })
  await db.collection('courseDrafts').createIndex({ userId: 1, createdAt: -1 }) // learn/public-builder-meteor.js
  const reads = []
  const watched = (name) => new Proxy(db.collection(name), {
    get(target, key) {
      const value = target[key]
      if (typeof value !== 'function') return value
      if (['find', 'findOne', 'updateMany', 'deleteMany'].includes(key)) return (query, ...rest) => { reads.push([name, query]); return target[key](query, ...rest) }
      return value.bind(target)
    },
  })
  let at = Date.now()
  const forget = createForgetter({ collection: watched, agentIdOf, now: () => at, batch: 2, more: () => [forgetAppInEnterprise] })
  const server = createEndedConnections({ collection: watched, forget, holder: 'one', now: () => at, log: { warn: (line) => assert.fail(line) } })
  await server.begin()
  await ownWork(db, { userId: 'ana' })
  const left = {}
  for (const [tokenId, userId] of [['appA', 'ana'], ['appB', 'ana'], ['appC', 'ben']]) {
    await db.collection('slateApiTokens').insertOne({ _id: tokenId, userId, kind: 'oauth', name: 'Some App', tokenHash: tokenId, revokedAt: null })
    left[tokenId] = await leave(db, { tokenId, userId })
  }
  at += 1000
  await db.collection('slateApiTokens').updateOne({ _id: 'appA' }, { $set: { revokedAt: at, forgetWhy: 'meant' } })
  assert.deepEqual(await server.run(), { queued: 1, passes: 1, stopped: 0 })
  at += SETTLE_MS
  assert.deepEqual(await server.run(), { queued: 0, passes: 1, stopped: 0 })
  assert.deepEqual(await naming(db, FORGOTTEN, 'appA'), [])
  for (const [name, _id] of left.appA.gone) assert.equal(await db.collection(name).countDocuments({ _id }), 0, `${name}/${_id}`)
  for (const [name, _id] of [...left.appA.kept, ...left.appB.gone, ...left.appB.kept, ...left.appC.gone, ...left.appC.kept]) assert.equal(await db.collection(name).countDocuments({ _id }), 1, `${name}/${_id}`)
  assert.equal(await db.collection(ENDED_COLLECTION).countDocuments({}), 0)
  assert.equal((await db.collection('slateApiTokens').findOne({ _id: 'appA' })).forgottenAt, at)

  const whole = new Set()
  for (const [name, query] of reads) {
    if (query._id?.$in) continue
    const { queryPlanner } = await db.collection(name).find(query).explain('queryPlanner')
    if (stages(queryPlanner.winningPlan).includes('COLLSCAN')) whole.add(name)
  }
  assert.deepEqual([...whole].filter((name) => !SMALL.includes(name)), [], 'read whole')
})
