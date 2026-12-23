// The feeds a canvas page keeps open on its slate (what agents suggest, where they work), run as Meteor runs them: what
// the regular pass (web/app/server/link-protection/regular-pass.mjs) does for each when no notice of a change comes.
import assert from 'node:assert/strict'
import { after, afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({ service: {} }), execLimits: () => ({}), ensureExecCollections() {} }) // the sealed runner is not needed either
await import('../web/app/server/presence/publication.js')
await import('../web/app/server/agents/suggestions-publication.js')
const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
const { db } = meteor
// the stand-in database gives its observers no changes: every notice is lost here

const wait = (ms) => new Promise((done) => { setTimeout(done, ms) })
const opened = () => wait(330) // the feeds that open together are read together, a moment later
const now = Date.now
const said = console.error
let ahead = 0
const halfMinute = async () => { ahead += 31_000; await regularPass.look(); await wait(20) }

beforeEach(async () => {
  Date.now = () => now() + ahead
  meteor.resetDb()
  await db.users.insertMany([{ _id: 'owner', orgId: 'team1' }, { _id: 'ben', orgId: 'team2' }])
  await db.slates.insertOne({ _id: 'slate-s', shareId: 'share-s', userId: 'owner', nodes: [], options: { name: 'Plan', isPrivate: true } })
  await db.slateAccess.insertOne({ _id: 'g', slateId: 'slate-s', type: 'private', userId: 'ben', owningUserId: 'owner', slateAccessPermissionId: 'EDIT', accessKey: 'k' })
  await db.agentPresence.insertOne({ _id: 'p1', slateId: 'slate-s', agentKey: 'a', label: 'Agent', status: 'live', targets: [], updatedAt: new Date(Date.now()), expiresAt: new Date(Date.now() + 86_400_000) })
})
after(() => setTimeout(() => process.exit(process.exitCode ?? 0), 50).unref()) // the server's own timers stay
afterEach(() => { Date.now = now; console.error = said })

async function page(name) {
  const rows = new Map()
  const stops = []
  const feed = { userId: 'ben', added: (_c, id, fields) => rows.set(id, fields), changed: (_c, id, fields) => rows.set(id, { ...rows.get(id), ...fields }), removed: (_c, id) => rows.delete(id), ready() {}, stop() {}, onStop: (fn) => stops.push(fn) }
  await meteor.Meteor.server.publish_handlers.get(name).call(feed, 'share-s')
  return { rows, stop: () => stops.forEach((fn) => fn()) }
}

for (const [name, own, shown] of [['agentSuggestions.forSlate', 'agentSuggestions', 'controls'], ['agentPresence.forSlate', 'agentPresence', 'a']]) {
  // how often the feed reads its own rows, and a way to make that fail
  const reading = (t) => {
    const { find } = db[own]
    const seen = { count: 0, failing: false }
    db[own].find = (...args) => { seen.count += 1; if (seen.failing) throw new Error('database away'); return find.apply(db[own], args) }
    t.after(() => { db[own].find = find })
    return seen
  }

  test(`${name}: a right that ends with its notice lost empties the feed at the next pass`, async () => {
    const before = regularPass.size()
    const one = await page(name)
    await opened()
    assert.ok(one.rows.has(shown))
    await halfMinute()
    assert.ok(one.rows.has(shown), 'nothing changed')
    await db.slateAccess.deleteOne({ _id: 'g' })
    await halfMinute()
    assert.equal(one.rows.has(shown), false)
    one.stop()
    await wait(0)
    assert.equal(regularPass.size(), before, 'a page that closed is watched no more')
  })

  test(`${name}: a question that could not be read is asked again at the next pass`, async (t) => {
    const one = await page(name)
    await opened()
    const seen = reading(t)
    await db.slateAccess.updateOne({ _id: 'g' }, { $set: { slateAccessPermissionId: 'READ' } })
    seen.failing = true
    console.error = () => {}
    await halfMinute()
    assert.ok(seen.count > 0, 'asked')
    seen.failing = false
    seen.count = 0
    await halfMinute()
    assert.ok(seen.count > 0, 'asked again, though nothing has changed since')
    seen.count = 0
    await halfMinute()
    assert.equal(seen.count, 0, 'and quiet once it was read')
    one.stop()
  })

  test(`${name}: asked once more as it opens only when the slate was shared anew since it was read`, async (t) => {
    await db.slates.updateOne({ _id: 'slate-s' }, { $set: { sharingRevision: 4 } })
    const same = await page(name)
    await wait(20)
    const seen = reading(t)
    await opened()
    assert.equal(seen.count, 0)
    const moved = await page(name)
    await db.slates.updateOne({ _id: 'slate-s' }, { $inc: { sharingRevision: 1 } })
    await wait(20)
    seen.count = 0
    await opened()
    assert.ok(seen.count > 0)
    same.stop()
    moved.stop()
  })
}
