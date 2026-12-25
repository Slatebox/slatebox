// A guest signs in on the page their slate is open on (Continue with Google in its own window). Meteor runs the page's feeds
// again as the account at that moment, before the slates have come over: every one of them ends empty and follows nothing, so
// the board stayed empty and nobody could be seen until a reload. The hand-over runs them once more when it has brought the
// slates. The real server method and the real feeds, over the in-memory database.
import assert from 'node:assert/strict'
import { after, beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

meteor.mock('sharp', { default: () => { throw new Error('sharp is not loaded in this test') } })
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({ service: {} }), execLimits: () => ({}), ensureExecCollections() {} })
await import('../web/app/server/presence/publication.js')
await import('../web/app/server/agents/suggestions-publication.js')
await import('../web/app/server/methods/creative-slates.js')
await import('../web/app/server/methods/guest-handover.js')
const { regularPass } = await import('../web/app/server/link-protection/regular-pass-meteor.js')
const { db } = meteor
after(() => { regularPass.stop(); meteor.resetDb() }) // (every feed left open ends: one waits a day for an agent to go)

const SHARE = 'shareg'
const FEEDS = ['creativeSlates.state', 'slates.presentationState', 'agentSuggestions.forSlate', 'agentPresence.forSlate']
const opened = () => new Promise((done) => { setTimeout(done, 330) }) // (feeds that open together are read together, a moment later)

beforeEach(async () => {
  meteor.resetDb()
  await db.users.insertMany([
    { _id: 'guest', isAnonymous: true, createdAt: new Date(0), services: { resume: { loginTokens: [{ hashedToken: 'hashed:tok' }] } } },
    { _id: 'member', isAnonymous: false, createdAt: new Date(0) }, { _id: 'other', isAnonymous: false, createdAt: new Date(0) },
  ])
  await db.slates.insertOne({ _id: 'slate-g', shareId: SHARE, userId: 'guest', nodes: [], options: { name: 'Plan', isPrivate: true },
    creative: { revision: 0, model: { kind: 'moon-gallery', hung: [] } } })
  await db.agentPresence.insertOne({ _id: 'p1', slateId: 'slate-g', agentKey: 'a', label: 'Agent', status: 'live', targets: [], updatedAt: new Date(), expiresAt: new Date(Date.now() + 86_400_000) })
})

// One page's connection: its feeds and who it is. setUserId as ddp-server 3.6 does it: every feed ends and is run again as
// the account given, also when that is the account it already was. One that ended by an error or by its own stop() is gone from
// the page for good: only a refusal by ready() can come back.
function connection(userId) {
  const page = { userId, feeds: new Map(), runs: 0 }
  const run = async (name) => { try { page.feeds.set(name, await meteor.subscribe(name, { userId: page.userId }, SHARE)) } catch { page.feeds.delete(name) } }
  page.setUserId = async (id) => {
    page.runs += 1
    page.userId = id
    for (const name of page.feeds.size ? [...page.feeds.keys()] : FEEDS) {
      const was = page.feeds.get(name)
      if (was?.stopped?.()) page.feeds.delete(name)
      else { was?.stop(); await run(name) }
    }
    await opened()
  }
  page.shows = () => FEEDS.filter((name) => [...(page.feeds.get(name)?.page.keys() ?? [])].some((id) => id !== 'clock'))
  page.bring = (token = 'tok', ...more) => meteor.Meteor.server.method_handlers.get('users.handOverGuest').call(
    { userId: page.userId, connection: { id: 'c' }, unblock() {}, setUserId: page.setUserId }, token, ...more)
  return page
}

test('the board and everything else open on the slate is back once the slates have come over, with no reload', async () => {
  const page = connection('guest')
  await page.setUserId('guest')
  assert.deepEqual(page.shows(), FEEDS, 'as the guest')
  await page.setUserId('member')
  assert.deepEqual(page.shows(), [], 'signed in, the slate still the guest\'s')
  assert.equal((await page.bring()).moved, 1)
  assert.deepEqual(page.shows(), FEEDS, 'as the member')
  assert.equal(page.userId, 'member')
})

test('the same when it was done before and only the answer was lost', async () => {
  const first = connection('member')
  await first.bring()
  const page = connection('member')
  for (const name of FEEDS) page.feeds.set(name, { page: new Map(), stop() {} })
  assert.equal((await page.bring('tok', 'guest')).reason, 'done')
  assert.deepEqual(page.shows(), FEEDS)
})

test('nothing came over: nothing is run again, and somebody else is shown nothing', async () => {
  const page = connection('other')
  await page.setUserId('other')
  assert.deepEqual([(await page.bring('unknown')).moved, page.runs], [0, 1])
  await connection('member').bring()
  assert.deepEqual([(await page.bring('tok', 'guest')).reason, page.runs], ['no-guest', 1])
  await page.setUserId('other')
  assert.deepEqual(page.shows(), [])
})
