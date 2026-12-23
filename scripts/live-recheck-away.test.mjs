// What is open of a project while the database cannot be read, or one part of it cannot, and no notice of a change arrives
// (web/app/server/link-protection/live-recheck.mjs passProjects, projects/project-prints.mjs): on the real sharing rules, with
// the in-memory database (scripts/meteor-stubs.mjs) and a clock moved by hand.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/live-recheck-away.test.mjs
import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({ service: {} }), execLimits: () => ({}), ensureExecCollections() {} }) // the sealed runner is not needed either

// The clock and the waits of the code under test, moved by hand; the regular pass is looked at every ten seconds, as it is live
let at = Date.now()
Date.now = () => at
const { db, Meteor } = meteor
const timers = new Set()
Meteor.setTimeout = (fn, ms) => { const one = { fn, at: at + ms }; timers.add(one); return one }
Meteor.clearTimeout = (one) => { timers.delete(one) }

const { ANSWER_MS, PASS_AGAIN_MS, UNANSWERED_MS } = await import('../web/app/server/link-protection/live-recheck.mjs')
const { keepProjectList, keepProjectOpen, recheckSize } = await import('../web/app/server/link-protection/live-recheck-meteor.js')
const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
const { projectAccess } = await import('../web/app/server/projects/access-meteor.js')
const { onlyKnown } = await import('../web/app/server/common/known-answer.mjs')

const settle = async () => { for (let i = 0; i < 40; i += 1) await new Promise((resolve) => { setImmediate(resolve) }) }
let look = at
async function pass(ms) {
  const until = at + ms
  await settle()
  for (;;) {
    const next = [...timers].sort((a, b) => a.at - b.at)[0]
    if (Math.min(next?.at ?? Infinity, look) > until) break
    if (next && next.at <= look) {
      at = Math.max(at, next.at)
      timers.delete(next)
      next.fn()
    } else {
      at = Math.max(at, look)
      look += 10_000
      regularPass.look().catch(() => {})
    }
    await settle()
  }
  at = until
}

beforeEach(async (t) => {
  t.mock?.method(console, 'warn', () => {})
  meteor.resetDb()
  await db.users.insertMany([{ _id: 'owner', orgId: 'team1' }, { _id: 'ben', orgId: 'team1' }, { _id: 'cat', orgId: 'team1' }])
})
afterEach(() => { meteor.resetDb() })

const EVERY = ['slates', 'slateAccess', 'users', 'permissions', 'projects', 'projectAccess', 'rosterIdentities', 'rosterClasses', 'rosterConnections', 'organizations', 'guestViews']
const FAILS = { fails: async () => { throw new Error('not read') }, 'never answers': () => new Promise(() => {}) }
/** Every read of these collections fails, or never answers. → the way back */
function without(names, how) {
  const kept = names.flatMap((name) => ['find', 'findOne'].map((read) => [name, read, db[name][read]]))
  const cursor = { toArray: FAILS[how], next: FAILS[how], sort: () => cursor, limit: () => cursor, project: () => cursor }
  for (const [name, read] of kept) db[name][read] = read === 'find' ? () => cursor : FAILS[how]
  return () => { for (const [name, read, fn] of kept) db[name][read] = fn }
}
/** ben, whose grant goes without a notice, and cat, who keeps hers: each has the project and the list of theirs open. */
async function twoReaders() {
  await db.projects.insertOne({ _id: 'D', rootId: 'D', parentId: null, ownerId: 'owner', orgId: 'team1', name: 'Plans', sharingRevision: 0 })
  await db.projectAccess.insertMany(['ben', 'cat'].map((userId) => ({ _id: `g ${userId}`, projectId: 'D', kind: 'user', userId, role: 'viewer', orgId: null })))
  await db.rosterConnections.insertOne({ _id: 'k', source: 'csv', scope: 'district', ownerUserId: 'owner', adminUserIds: [] })
  await db.rosterIdentities.insertMany(['ben', 'cat'].map((userId) => ({ _id: `r ${userId}`, connectionId: 'k', externalId: userId, userId, role: 'teacher' })))
  const asks = { page: (userId) => projectAccess.roleFor({ _id: userId }, 'D'), list: async (userId) => (await projectAccess.readableDriveIds({ _id: userId })).includes('D') }
  const all = []
  const asked = []
  await Promise.all(['ben', 'cat'].flatMap((userId) => Object.entries(asks).map(async ([what, ask]) => {
    const one = { userId, what, at: null, stops: [], stop() { one.at ??= Date.now() }, onStop: (fn) => one.stops.push(fn) }
    all.push(one)
    const again = () => { asked.push(userId); return ask(userId) }
    await (what === 'page' ? keepProjectOpen(one, 'D', again) : keepProjectList(one, 'all', ['D'], again))
  })))
  assert.ok(all.every((one) => !one.at), 'open to begin with')
  asked.length = 0
  return { all, asked, asks, leave: () => all.forEach((one) => one.stops.forEach((fn) => fn())) }
}

const RESTED_ON = ['projects', 'projectAccess', 'users', 'permissions', 'rosterIdentities', 'rosterClasses', 'rosterConnections', 'organizations']
for (const name of RESTED_ON) {
  for (const how of Object.keys(FAILS)) {
    test(`a reading of ${name} ${how} while the rest is read, and a grant goes without a notice: over in about a minute, and who may stay stays`, async (t) => {
      const w = await twoReaders()
      await db.projectAccess.deleteOne({ _id: 'g ben' })
      const back = without([name], how)
      t.after(back)
      // whose own question can be read without it: theirs is answered
      const known = new Map()
      for (const one of w.all) {
        onlyKnown(() => w.asks[one.what](one.userId)).then(() => known.set(one, true), () => {})
        await settle()
      }
      const takes = how === 'fails' ? 0 : ANSWER_MS
      const from = Date.now()
      // the first pass comes within half a minute, or a little more: it is looked at every ten seconds
      await pass(30_000 + takes + PASS_AGAIN_MS + takes + UNANSWERED_MS + ANSWER_MS)
      for (const one of w.all) {
        const stays = one.userId === 'cat' && known.has(one)
        assert.equal(Boolean(one.at), !stays, `${one.userId} ${one.what}`)
        if (one.at && known.has(one)) assert.ok(one.at - from <= 30_000 + takes + PASS_AGAIN_MS + takes + 1000, `${one.what}: ${(one.at - from) / 1000} s`)
      }
      w.leave()
    })
  }
}

for (const how of Object.keys(FAILS)) {
  test(`the whole database ${how} for more than three minutes: nobody is asked and nothing ends, and within one try after it is back whoever may no longer is out`, async (t) => {
    const w = await twoReaders()
    await db.projectAccess.deleteOne({ _id: 'g ben' })
    const back = without(EVERY, how)
    t.after(back)
    await pass(200_000)
    assert.deepEqual([w.asked, w.all.filter((one) => one.at)], [[], []])
    back()
    await pass(2 * ANSWER_MS + PASS_AGAIN_MS + 1000)
    assert.deepEqual(w.all.filter((one) => one.at).map((one) => one.userId), ['ben', 'ben'])
    w.leave()
  })
}

test('one reading that fails once, and everything is read again after: nobody is asked', async (t) => {
  const w = await twoReaders()
  let fail = 1
  const { find } = db.organizations
  let failed = 0
  db.organizations.find = (...args) => { if (fail) { fail -= 1; failed += 1; throw new Error('not read') } return find.apply(db.organizations, args) }
  t.after(() => { db.organizations.find = find })
  await pass(100_000)
  assert.deepEqual([failed, w.asked], [1, []])
  w.leave()
  assert.deepEqual(recheckSize(), { seats: 0, watches: 0, waiting: 0, working: 0 })
})

