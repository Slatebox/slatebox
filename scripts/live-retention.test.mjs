// What Slatebox Live keeps about a call, and when it goes (enterprise/server/live/retention.mjs,
// transcripts.mjs): a transcript carries its team's retention (a TTL index deletes it then); the
// sweep deletes a call's transcript, ledger, notes, receipts and opt-out page once its team's
// retention as it is now has passed, and never touches the slate; a call kept with none forgets its
// ledger as it ends; deleting a slate or an account takes their calls' records with them.
// Run with --import ./scripts/enterprise-resolve.mjs.
import test from 'node:test'
import assert from 'node:assert/strict'
import { STALE_AFTER_MS, accountRemoved, forgetCall, slatesRemoved, sweepRetention } from '../enterprise/server/live/retention.mjs'
import { createTranscriptService, createTranscriptWriter, ensureTranscriptIndexes } from '../enterprise/server/live/transcripts.mjs'
import { createLiveStore, LIVE_COLLECTIONS } from '../enterprise/server/live/store.mjs'
import { retentionOf } from '../enterprise/server/live/team-settings.mjs'
import { LiveError } from '../enterprise/server/live/open.mjs'
import { liveConfig } from '../enterprise/live/config.mjs'
import { addRemovalHooks, removalHooks } from '../web/app/server/removal-hooks.mjs'
import { createMemoryCollection } from './fakes/mongo-memory.mjs'

const DAY = 86400_000
const NOW = Date.parse('2026-11-29T12:00:00Z')
const person = (userId) => ({ kind: 'person', userId })

function liveWorld() {
  const collections = {}
  const store = createLiveStore((name) => (collections[name] ||= createMemoryCollection(name)), { now: () => NOW })
  // the slate is in its own collection: the sweep and the hooks are given no way to it
  const slates = createMemoryCollection('slates')
  return { store, collections, slates }
}

// a call that ended `ago` ms before NOW, with a line of each record kind
async function call(store, id, { ago, orgId = 'team1', userId = 'ana', slateId = 'slate-1', state = 'ended', retentionDays = 30 } = {}) {
  const endedAt = new Date(NOW - ago)
  await store.sessions.insertOne({ _id: id, userId, slateId, orgId, state, startedAt: new Date(endedAt - 30 * 60_000), endedAt: state === 'ended' ? endedAt : null, lastTickAt: endedAt, minutes: 30, source: 'device' })
  const writer = createTranscriptWriter({ collection: store.transcripts, sessionId: id, slateId, orgId, retentionDays, runId: 'r1', now: () => endedAt.getTime() })
  await writer.add({ final: true, text: `What was said in ${id}.`, speakerLabel: 'Speaker 1', t0: 0, t1: 1000 })
  await store.ledger.insertOne({ _id: `${id}:point:a`, sessionId: id, key: 'point:a', text: 'a paraphrase' })
  await store.notes.insertOne({ _id: `${id}:${slateId}:n1`, instanceId: id, slateId, noteId: 'n1', kind: 'note' })
  await store.receipts.insertOne({ _id: `${id}:w1`, sessionId: id, windowSeq: 1, ledgerBefore: [{ key: 'point:a', text: 'a paraphrase' }], recap: { summary: 'x' } })
  await store.rosterRows.insertOne({ _id: `page-${id}`, sessionId: id, labels: ['Speaker 1'], out: [], open: false })
}
const left = async (store, id) => ({
  transcripts: await store.transcripts.countDocuments({ sessionId: id }),
  ledger: await store.ledger.countDocuments({ sessionId: id }),
  notes: await store.notes.countDocuments({ instanceId: id }),
  receipts: await store.receipts.countDocuments({ sessionId: id }),
  roster: await store.rosterRows.countDocuments({ sessionId: id }),
})
const none = { transcripts: 0, ledger: 0, notes: 0, receipts: 0, roster: 0 }
const all = { transcripts: 1, ledger: 1, notes: 1, receipts: 1, roster: 1 }

test('a transcript carries its retention, and the collection has a TTL index on expiresAt', async () => {
  const made = []
  const fake = { createIndex: async (fields, options) => { made.push([fields, options]) } }
  await ensureTranscriptIndexes(fake)
  assert.deepEqual(made[0], [{ expiresAt: 1 }, { expireAfterSeconds: 0 }])
  const { store } = liveWorld()
  await call(store, 'c1', { ago: 0, retentionDays: 7 })
  const row = await store.transcripts.findOne({ sessionId: 'c1' })
  assert.equal(row.expiresAt.getTime(), NOW + 7 * DAY)
  assert.equal(LIVE_COLLECTIONS.transcripts, 'liveTranscripts')
  // the store makes it with the rest
  const indexes = []
  const { store: s2, collections } = liveWorld()
  collections.liveTranscripts.createIndex = async (fields, options) => { indexes.push([fields, options]) }
  await s2.ensureIndexes()
  assert.ok(indexes.some(([f, o]) => f.expiresAt === 1 && o?.expireAfterSeconds === 0))
})

test('the sweep removes a call\'s transcript, ledger, notes, receipts and opt-out page past retention, and leaves the slate as it is', async () => {
  const { store, slates } = liveWorld()
  await slates.insertOne({ _id: 'slate-1', nodes: [{ id: 'n1', text: 'Ship Friday' }], revision: 12 })
  const before = JSON.stringify(await slates.findOne({ _id: 'slate-1' }))
  await call(store, 'old', { ago: 31 * DAY })
  await call(store, 'recent', { ago: 2 * DAY })
  await call(store, 'running', { ago: 0, state: 'open' })
  const out = await sweepRetention({ store, retentionOf: async () => 30, now: NOW })
  assert.equal(out.swept, 1)
  assert.deepEqual(await left(store, 'old'), none)
  assert.deepEqual(await left(store, 'recent'), all, 'a call still within its retention keeps everything')
  assert.deepEqual(await left(store, 'running'), all, 'a running call is never swept')
  assert.equal(JSON.stringify(await slates.findOne({ _id: 'slate-1' })), before, 'the slate is untouched')
  const row = await store.sessions.findOne({ _id: 'old' })
  assert.ok(row.sweptAt instanceof Date, 'the session row stays (no words), marked swept')
  assert.equal(row.minutes, 30)
  // the next pass does not look at it again
  assert.equal((await sweepRetention({ store, retentionOf: async () => 30, now: NOW })).swept, 0)
})

test('a team that lowers its retention has older calls swept at the next pass; 0 sweeps every ended call', async () => {
  const { store } = liveWorld()
  await call(store, 'a', { ago: 5 * DAY, orgId: 'team1' })
  await call(store, 'b', { ago: 5 * DAY, orgId: 'team2' })
  await call(store, 'c', { ago: 60_000, orgId: 'team3' })
  const teams = { team1: { retentionDays: 3 }, team2: { retentionDays: 30 }, team3: { retentionDays: 0 } }
  const out = await sweepRetention({ store, retentionOf: async (row) => retentionOf([teams[row.orgId]], liveConfig({})), now: NOW })
  assert.equal(out.swept, 2)
  assert.deepEqual(await left(store, 'a'), none, '3 days: gone')
  assert.deepEqual(await left(store, 'b'), all, '30 days: kept')
  assert.deepEqual(await left(store, 'c'), none, '0 days: gone at once')
})

test('a session whose server stopped ticking a day ago counts as ended', async () => {
  const { store } = liveWorld()
  await call(store, 'dead', { ago: STALE_AFTER_MS + 60_000, state: 'open' })
  assert.equal((await sweepRetention({ store, retentionOf: async () => 0, now: NOW })).swept, 1)
  assert.deepEqual(await left(store, 'dead'), none)
})

test('a call kept with no transcript forgets its ledger and the paraphrases in its receipts as it ends', async () => {
  const { store } = liveWorld()
  await call(store, 'z', { ago: 0 })
  await forgetCall(store, 'z')
  const after = await left(store, 'z')
  assert.equal(after.ledger, 0)
  assert.equal(after.transcripts, 0)
  const receipt = await store.receipts.findOne({ sessionId: 'z' })
  assert.deepEqual(receipt.ledgerBefore, [])
  assert.equal(receipt.recap, undefined)
  assert.equal(after.notes, 1, 'which notes are the agent\'s stays, so its own notes are never mistaken for a person\'s')
})

test('deleting a slate or an account removes their calls\' transcripts, ledgers and receipts, through the app\'s removal hooks', async () => {
  const { store } = liveWorld()
  await call(store, 's1', { ago: 0, slateId: 'slate-1', userId: 'ana' })
  await call(store, 's2', { ago: 0, slateId: 'slate-2', userId: 'ben' })
  await call(store, 's3', { ago: 0, slateId: 'slate-3', userId: 'ana' })
  await store.usage.insertOne({ _id: 'live:user:ana:2026-11', milli: 5000 })
  await store.usage.insertOne({ _id: 'live:user:ben:2026-11', milli: 5000 })
  addRemovalHooks({ slatesRemoved: (ids) => slatesRemoved(store, ids), accountRemoved: (userId) => accountRemoved(store, userId) })
  await removalHooks.slatesRemoved(['slate-2'])
  assert.deepEqual(await left(store, 's2'), none)
  assert.equal(await store.sessions.countDocuments({ _id: 's2' }), 0)
  assert.deepEqual(await left(store, 's1'), all)
  await removalHooks.accountRemoved('ana')
  assert.deepEqual(await left(store, 's1'), none, 'every call ana started, on any slate')
  assert.deepEqual(await left(store, 's3'), none)
  assert.equal(await store.sessions.countDocuments({ userId: 'ana' }), 0)
  assert.equal(await store.usage.countDocuments({ _id: 'live:user:ana:2026-11' }), 0)
  assert.equal(await store.usage.countDocuments({ _id: 'live:user:ben:2026-11' }), 1)
  // a listener that fails never stops the deletion
  addRemovalHooks({ slatesRemoved: async () => { throw new Error('down') } })
  const warn = console.warn
  console.warn = () => {}
  try {
    await removalHooks.slatesRemoved(['slate-9'])
  } finally {
    console.warn = warn
  }
})

test('live.transcript.get and delete: the starter and the team\'s admins only; delete is recorded, never with words', async () => {
  const { store } = liveWorld()
  await call(store, 'c1', { ago: 0, userId: 'ana', orgId: 'team1' })
  const users = { ana: { _id: 'ana', orgId: 'team1' }, boss: { _id: 'boss', orgId: 'team1', isOrgOwner: true }, peer: { _id: 'peer', orgId: 'team1' }, other: { _id: 'other', orgId: 'team2', isOrgOwner: true } }
  const entries = []
  const service = createTranscriptService({
    transcripts: store.transcripts, sessions: store.sessions, person: async (id) => ({ user: users[id] || null }),
    isTeamAdmin: async (id, orgId) => users[id]?.orgId === orgId && users[id].isOrgOwner === true,
    slateOf: async () => ({ shareId: 'share-1', name: 'Launch' }), audit: async (entry) => entries.push(entry),
  })
  const got = await service.get(person('ana'), { sessionId: 'c1' })
  assert.deepEqual(got.lines.map((l) => l.text), ['What was said in c1.'])
  assert.equal((await service.get(person('boss'), { sessionId: 'c1' })).lines.length, 1)
  for (const who of ['peer', 'other']) {
    const error = await service.get(person(who), { sessionId: 'c1' }).catch((e) => e)
    assert.ok(error instanceof LiveError && error.status === 404, who)
    assert.ok((await service.delete(person(who), { sessionId: 'c1' }).catch((e) => e)) instanceof LiveError, who)
  }
  const listed = await service.list(person('boss'), { orgId: 'team1' })
  assert.equal(listed.sessions[0].transcript, true)
  assert.equal((await service.list(person('peer'), { orgId: 'team1' }).catch((e) => e)).status, 403)
  assert.deepEqual(await service.delete(person('boss'), { sessionId: 'c1' }), { sessionId: 'c1', deleted: 1 })
  assert.equal(await store.transcripts.countDocuments({ sessionId: 'c1' }), 0)
  assert.equal(entries.length, 1)
  assert.equal(entries[0].action, 'live.transcript.deleted')
  assert.deepEqual(entries[0].details, {})
  assert.doesNotMatch(JSON.stringify(entries[0]), /What was said/)
  assert.equal((await service.list(person('ana'))).sessions[0].transcript, false)
})

test('a call\'s transcript is read by its team\'s owner or admin now', async () => {
  // isTeamAdmin is the one rule (server/common/team-person.js managesTeam): someone off a school's roster may still
  // carry the flag in the class team they held
  const sessions = { findOne: async () => ({ _id: 'call1', userId: 'someone', orgId: 'team1', slateId: 'x' }) }
  const transcripts = { find: () => ({ toArray: async () => [{ text: 'hello' }] }), countDocuments: async () => 1 }
  const flagOnly = createTranscriptService({ transcripts, sessions, person: async (id) => ({ user: { _id: id, orgId: 'team1', isOrgOwner: true } }), isTeamAdmin: async () => false })
  await assert.rejects(flagOnly.get({ kind: 'person', userId: 'left-teacher' }, { sessionId: 'call1' }))
  const now = createTranscriptService({ transcripts, sessions, person: async (id) => ({ user: { _id: id, orgId: 'team1' } }), isTeamAdmin: async () => true })
  assert.equal((await now.get({ kind: 'person', userId: 'owner-now' }, { sessionId: 'call1' })).sessionId, 'call1')
})
