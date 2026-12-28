// The feeds a canvas page keeps open on its slate (what agents suggest, where they work), run as Meteor runs them: what
// the regular pass (web/app/server/link-protection/regular-pass.mjs) does for each when no notice of a change comes.
import assert from 'node:assert/strict'
import { after, afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({ service: {} }), execLimits: () => ({}), ensureExecCollections() {} }) // the sealed runner is not needed either
await import('../web/app/server/presence/publication.js')
await import('../web/app/server/agents/suggestions-publication.js')
await import('../web/app/server/methods/creative-slates.js')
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
after(() => { regularPass.stop() }) // stop what the test opened; Meteor's stub timers are unref'd, so the process ends on its own
afterEach(() => { Date.now = now; console.error = said })

async function page(name, shareId = 'share-s') {
  const rows = new Map()
  const stops = []
  const feed = { userId: 'ben', added: (_c, id, fields) => rows.set(id, fields), changed: (_c, id, fields) => rows.set(id, { ...rows.get(id), ...fields }), removed: (_c, id) => rows.delete(id), ready() {}, stop() {}, onStop: (fn) => stops.push(fn) }
  await meteor.Meteor.server.publish_handlers.get(name).call(feed, shareId)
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

for (const name of ['agentSuggestions.forSlate', 'agentPresence.forSlate', 'creativeSlates.state']) {
  test(`${name}: a slate that moves out of its reader's project, and nothing else about it changed: over at once, and back with it`, async () => {
    const drive = (_id) => ({ _id, rootId: _id, parentId: null, ownerId: 'owner', orgId: 'team1', name: _id, sharingRevision: 0 })
    await db.projects.insertMany([drive('D'), drive('E')])
    await db.projectAccess.insertOne({ _id: 'pg', projectId: 'D', kind: 'user', userId: 'ben', role: 'editor', orgId: null })
    await db.slateAccess.deleteOne({ _id: 'g' })
    await db.slates.updateOne({ _id: 'slate-s' }, { $set: { projectId: 'D', shareId: 'shares', creative: { revision: 0, model: { kind: 'moon-gallery', hung: [] } } } })
    const one = await page(name, 'shares')
    await opened()
    // (the clock beside the agents' places is only the server's time)
    const rows = () => [...one.rows.keys()].filter((id) => id !== 'clock')
    assert.ok(rows().length > 0, 'open to begin with')
    await db.slates.updateOne({ _id: 'slate-s' }, { $set: { projectId: 'E' } })
    await meteor.observed()
    assert.deepEqual(rows(), [])
    await db.slates.updateOne({ _id: 'slate-s' }, { $set: { projectId: 'D' } })
    await meteor.observed()
    assert.ok(rows().length > 0, 'and there again as soon as it is back')
    one.stop()
  })
}

test('a feed told twice in a row, the first read still running when the second returns at once, is asked again by the next pass if the first read fails', async () => {
  const { followSlate } = await import('../web/app/server/link-protection/slate-marks-meteor.js')
  const { Slates } = await import('../web/app/imports/api/common/models.js')
  await db.slates.insertMany([{ _id: 'race-1', userId: 'owner', sharingRevision: 1 }, { _id: 'race-2', userId: 'owner', sharingRevision: 1 }])
  const find = Slates.find.bind(Slates)
  let told // the slate-marks fallback observer's changed, for the slate followed last
  Slates.find = (...a) => { const c = find(...a); c.observeChangesAsync = async (cb) => { told = cb.changed; return { stop() {} } }; return c }
  const feeds = []
  console.error = () => {}
  try {
    // the shape of presence/publication.js and agents/suggestions-publication.js: one read at a time, a lost read thrown to the caller
    const run = async (slateId, second) => {
      let reads = 0; let running = false; let unread = null; let fail = null
      const refresh = async () => { if (running) return; running = true; try { reads += 1; if (fail) await fail(); unread = null } catch (error) { unread = error } finally { running = false } }
      const refreshed = async () => { await refresh(); if (unread) throw unread }
      const feed = await followSlate({ _id: slateId, sharingRevision: 1 }, ['sharingRevision'], refreshed, { userId: 'ben' })
      feeds.push(feed)
      await opened()
      let breakIt; fail = () => new Promise((_, no) => { breakIt = no })
      const before = reads
      const first = told().catch(() => {}) // the first notice: a read that will fail
      await wait(5)
      if (second) await told().catch(() => {}) // a second notice while the first read is still on its way
      breakIt(new Error('database away')); await first
      fail = null
      await halfMinute() // the next pass
      return reads - before > 1
    }
    assert.equal(await run('race-1', false), true, 'one notice whose read fails: asked again at the next pass')
    assert.equal(await run('race-2', true), true, 'two notices, the first read failing: still asked again at the next pass')
  } finally {
    Slates.find = find
    for (const feed of feeds) feed.stop()
    await wait(5)
  }
})

test('who may edit is sent the marks a Keep sends back, and gets new ones as soon as an agent changes what waits; a reader gets none', async () => {
  const item = (text) => ({ id: 'i1', kind: 'add', state: 'pending', nodeId: 'n1', node: { options: { id: 'n1', text }, relationships: { associations: [] } } })
  const stored = { _id: 'act', slateId: 'slate-s', agentId: 'claude', label: 'Claude', mode: 'suggest', createdAt: new Date(1), items: [item('Send the letter')] }
  await db.agentSuggestions.insertOne(stored)
  const { waitingPrints } = await import('../web/app/server/agents/suggestions.mjs')
  const one = await page('agentSuggestions.forSlate')
  assert.deepEqual(one.rows.get('act').prints, waitingPrints(stored))
  assert.match(one.rows.get('act').prints[0], /^i1[.]/)
  one.stop()
  await db.agentSuggestions.updateOne({ _id: 'act' }, { $set: { items: [item('Cancel the contract')] } })
  const later = await page('agentSuggestions.forSlate')
  assert.notDeepEqual(later.rows.get('act').prints, waitingPrints(stored))
  later.stop()
  await db.slateAccess.updateOne({ _id: 'g' }, { $set: { slateAccessPermissionId: 'READ' } })
  const reader = await page('agentSuggestions.forSlate')
  assert.ok(reader.rows.has('act') && !('prints' in reader.rows.get('act')))
  reader.stop()
})
