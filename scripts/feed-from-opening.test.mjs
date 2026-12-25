// From where the page of someone who may only read a slate is sent its saved edits (server/publications.js slateOperationRuns):
// from where they opened it, as the server told them then (server/common/opening-note.mjs).
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/feed-from-opening.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'
import { createOpeningNotes, OPENING_LIFE_MS } from '../web/app/server/common/opening-note.mjs'
import { askWhileOpen } from '../web/app/imports/api/common/slate-operation-runs.mjs'

meteor.Meteor.settings.public = { ...meteor.Meteor.settings.public }
meteor.mock('server/exec/meteor', { createMeteorExec: () => ({}), ensureExecCollections() {}, execLimits: () => ({}), readSlateByShareId: async () => null, audienceOf: async () => null })
await import('../web/app/server/publications.js')
await import('../web/app/server/methods/slates.js')
const { db } = meteor

const PAGE = 'page-one-of-this-test'
const note = (id) => ({ options: { id, text: id, xPos: 0, yPos: 0, width: 100, height: 60 }, relationships: { associations: [] } })
const run = (revision, more = {}) => ({ _id: `run-${revision}`, slateShareId: 'share-s', revision, createdAt: revision, plan: { message: 'x', operations: [{ kind: 'add_nodes' }] }, ...more })
/** The slate's next revision, saved by an agent (or by a person, whose words the live room brings). */
const saved = async (revision, by = 'agent') => {
  await db.slates.updateOne({ _id: 's' }, { $set: { revision } })
  if (by === 'agent') await db.slateOperationRuns.insertOne(run(revision))
}

beforeEach(async () => {
  meteor.resetDb()
  const person = (_id, orgId) => ({ _id, orgId, isAnonymous: false, teams: [{ orgId, via: 'invite' }], profile: { firstName: _id } })
  await db.users.insertMany([person('owner', 'A'), person('reader', 'B'), person('other', 'B')])
  await db.slates.insertMany([
    { _id: 's', shareId: 'share-s', userId: 'owner', orgId: 'A', revision: 5, sharingRevision: 1, nodes: [note('n')], options: { id: 's', name: 'Plan', isUnlisted: true } },
    { _id: 't', shareId: 'share-t', userId: 'owner', orgId: 'A', revision: 1, sharingRevision: 1, nodes: [note('n')], options: { id: 't', name: 'Other', isUnlisted: true } },
  ])
  await db.slateAccess.insertMany(['s', 't'].map((slateId) => ({ _id: `link-${slateId}`, slateId, type: 'unlisted', userId: null, accessKey: `KEY-${slateId}`, slateAccessPermissionId: 'READ' })))
  await db.slateOperationRuns.insertMany([run(2), run(5)])
})

const as = (userId, connection = `conn-${userId}`) => ({ ...(userId && { userId }), connection: { id: connection, clientAddress: '127.0.0.1' } })
const open = (userId, { page = PAGE, share = 'share-s', connection } = {}) => meteor.call('slates.open', as(userId, connection), { shareId: share, page })
const feed = (userId, revision, more, connection) => meteor.subscribe('slateOperationRuns', as(userId, connection), 'share-s', { revision }, ...(more ? [more] : []))
const ids = async (...asked) => (await feed(...asked)).docs.map((doc) => doc._id)
const refused = async (...asked) => {
  try { return { ids: await ids(...asked) } } catch (error) { if (error.error !== 'opened-before') throw error; return error.details }
}

test('a reader is sent what was saved since they opened the slate, whatever revision they ask from', async () => {
  for (const who of ['reader', null]) {
    const { opening } = await open(who)
    assert.deepEqual(await ids(who, 5, { page: PAGE, opening }), [], 'nothing yet')
    assert.deepEqual(await ids(who, 0, { page: PAGE, opening: undefined }), [], 'an earlier release: from now')
    assert.deepEqual(await ids(who, 0), [])
    assert.deepEqual((await meteor.subscribe('slateOperationRuns', as(who), 'share-s', 0)).docs, [], 'a time')
    assert.deepEqual(await refused(who, 0, { page: PAGE, opening }), { behind: true }, 'an earlier revision than its own')
    for (const none of [null, '', 'x', { $ne: null }, opening.replace(/^5/, '1')]) assert.deepEqual(await refused(who, 5, { page: PAGE, opening: none }), { behind: false }, String(none))
  }
})

test('a page that slept, or lost its connection, is sent everything since it opened the slate', async () => {
  const { opening } = await open('reader')
  await saved(6)
  await saved(7, 'person')
  await saved(8)
  assert.deepEqual(await ids('reader', 5, { page: PAGE, opening }, 'another-connection'), ['run-6', 'run-8'])
  assert.deepEqual(await ids('reader', 7, { page: PAGE, opening }), ['run-6', 'run-8'], 'all of them, also one it says it has')
  // told anew at 8, by what it says it has: it lacks one, it has all, or only a person's own work came between (the live room's)
  const later = (await open('reader')).opening
  assert.deepEqual(await refused('reader', 6, { page: PAGE, opening: later }), { behind: true })
  assert.deepEqual(await ids('reader', 8, { page: PAGE, opening: later }), [])
  await saved(9, 'person')
  const last = (await open('reader')).opening
  await saved(10)
  assert.deepEqual(await ids('reader', 8, { page: PAGE, opening: last }), ['run-10'])
})

test('a board\'s own edits are not missed: they come another way', async () => {
  await db.slates.updateOne({ _id: 's' }, { $set: { revision: 7 } })
  await db.slateOperationRuns.insertMany([run(6, { _id: 'workshop-6' }), run(7, { plan: { operations: [{ kind: 'add_component' }] } })])
  assert.deepEqual(await refused('reader', 5, { page: PAGE, opening: null }), { behind: false })
  await saved(8)
  assert.deepEqual(await refused('reader', 5, { page: PAGE, opening: null }), { behind: true })
})

test('it is one person\'s, on one page, for one slate, and over once their access changed', async () => {
  const { opening } = await open('reader')
  const mine = { page: PAGE, opening }
  assert.deepEqual(await ids('reader', 5, mine), [])
  assert.deepEqual(await refused('other', 5, mine), { behind: false }, 'another person')
  assert.deepEqual(await refused(null, 5, mine), { behind: false }, 'somebody with no account')
  assert.deepEqual(await refused('reader', 5, { page: 'another-page-of-theirs', opening }), { behind: false })
  assert.deepEqual(await refused('reader', 5, { opening }), { behind: false })
  const elsewhere = (await open('reader', { share: 'share-t' })).opening
  assert.deepEqual(await refused('reader', 5, { page: PAGE, opening: elsewhere }), { behind: false }, 'another slate\'s')
  // the link was switched off, and on again: what was saved meanwhile is read from the slate as it is now
  await db.slates.updateOne({ _id: 's' }, { $set: { 'options.isUnlisted': false, 'options.isPrivate': true }, $inc: { sharingRevision: 1 } })
  assert.deepEqual(await ids('reader', 5, mine), [], 'no access, nothing')
  assert.equal(await open('reader'), null)
  await saved(6)
  await db.slates.updateOne({ _id: 's' }, { $set: { 'options.isUnlisted': true, 'options.isPrivate': false }, $inc: { sharingRevision: 1 } })
  assert.deepEqual(await refused('reader', 5, mine), { behind: true })
})

test('a sign-in that ended takes it along', async () => {
  await db.users.updateOne({ _id: 'reader' }, { $set: { 'services.resume.loginTokens': [{ hashedToken: 'one' }, { hashedToken: 'two' }] } })
  meteor.loginToken('conn-a', 'one')
  meteor.loginToken('conn-b', 'two')
  try {
    const { opening } = await open('reader', { connection: 'conn-a' })
    assert.deepEqual(await ids('reader', 5, { page: PAGE, opening }, 'conn-a'), [])
    assert.deepEqual(await refused('reader', 5, { page: PAGE, opening }, 'conn-b'), { behind: false })
  } finally { meteor.loginToken('conn-a', null); meteor.loginToken('conn-b', null) }
})

test('whoever may edit is answered as before, and a page that does not name itself is told nothing', async () => {
  assert.deepEqual(await ids('owner', 0), ['run-2', 'run-5'])
  assert.deepEqual(await ids('owner', 2, { page: PAGE, opening: null }), ['run-5'])
  for (const page of [undefined, null, 'short', { a: 1 }, 'x'.repeat(65)]) assert.equal('opening' in await meteor.call('slates.open', as('reader'), { shareId: 'share-s', page }), false)
  assert.equal('opening' in (await meteor.call('slates.open', as('reader'), { type: 'mine', limit: 1, skip: 0, page: PAGE })), false, 'a list has none')
})

test('it is over after a day, and a class that opens together is read for at once', async () => {
  let at = 1_000_000, reads = 0
  const notes = createOpeningNotes({ secret: () => 's', now: () => at, gatherMs: 5, prints: async (seats) => { reads += 1; return new Map(seats.map((seat) => [seat, seat.ask.userId])) } })
  const who = (n) => ({ userId: `u${n}`, login: null, page: PAGE })
  const given = await Promise.all(Array.from({ length: 300 }, (_, n) => notes.give('s', who(n), 3)))
  assert.deepEqual([reads, new Set(given).size], [1, 300])
  at += OPENING_LIFE_MS
  assert.equal(await notes.read(given[0], 's', who(0)), 3)
  at += 1
  assert.equal(await notes.read(given[0], 's', who(0)), null)
  at = 999_999
  assert.equal(await notes.read(given[0], 's', who(0)), null, 'from later than now')
  // the names count by themselves, not only through what their access rests on
  const plain = createOpeningNotes({ secret: () => 's', gatherMs: 1, prints: async (seats) => new Map(seats.map((seat) => [seat, 'the same'])) })
  const one = await plain.give('s', who(1), 3)
  assert.deepEqual([await plain.read(one, 's', who(1)), await plain.read(one, 's', who(2)), await plain.read(one, 't', who(1))], [3, null, null])
  const failing = createOpeningNotes({ secret: () => 's', gatherMs: 1, prints: async () => { throw new Error('away') } })
  await assert.rejects(failing.give('s', who(1), 3), /away/)
  await assert.rejects(failing.give('s', who(1), 3), /away/, 'and the next one asks again')
})

test('a page refused again and again waits longer each time', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const asked = [], behind = { error: 'opened-before', details: { behind: false } }
  const settle = async () => { for (let i = 0; i < 10; i += 1) await Promise.resolve() }
  const stop = askWhileOpen((callbacks) => { asked.push(callbacks); return { stop() {} } }, { reopened: async () => true })
  asked[0].onStop(behind)
  await settle()
  assert.equal(asked.length, 2, 'at once')
  for (const ms of [5000, 10000, 20000]) {
    const had = asked.length
    asked.at(-1).onStop(behind)
    await settle()
    t.mock.timers.tick(ms - 1)
    await settle()
    assert.equal(asked.length, had)
    t.mock.timers.tick(1)
    await settle()
    assert.equal(asked.length, had + 1)
  }
  asked.at(-1).onReady()
  asked.at(-1).onStop(behind)
  await settle()
  assert.equal(asked.length, 6, 'at once again after an answer')
  asked.at(-1).onStop(behind)
  stop()
  t.mock.timers.tick(10 * 60_000)
  await settle()
  assert.equal(asked.length, 6, 'not once it has left')
})
