// Turning video on in a running call asks the one who pays for that call, until it ends: also when a team's balance pays, and
// when the slate has gone to another team meanwhile. The real method and meter, on an in-memory database; the call provider is
// answered here.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/call-own-payer.test.mjs
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const { Meteor, db } = meteor
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => true, requireCloudLicense() {} })
Meteor.settings.metering = { enabled: true }
Meteor.settings.daily = { apiKey: 'daily-key' }
const provider = async (url, options) => {
  const { name } = options?.body ? JSON.parse(options.body) : {}
  return new Response(JSON.stringify({ url: `https://rooms.example/${name}`, name, privacy: 'private', token: 't' }), { status: 200, headers: { 'content-type': 'application/json' } })
}
const realFetch = globalThis.fetch
globalThis.fetch = provider
after(() => { globalThis.fetch = realFetch })
meteor.mock('node-fetch', { default: provider })
await import('../web/app/server/methods/slates.js')
await import('../web/app/server/methods/daily.js')
const { startCall } = await import('../web/app/server/metering/calls.mjs')
const { dayKey, monthKey } = await import('../web/app/server/metering/policy.mjs')
const { poolMonthKey } = await import('../web/app/server/metering/pool.mjs')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')

// ana is in A and B, and started a voice call on a slate of A. rich: who has a balance ('A', 'B', 'ana'). seats: the teams that
// have Business; gone: those whose month is used up; used:
// what ana has included is used up.
async function world({ payer, route = 'balance', rich = [], now = 'B', slateIn = 'A', more = {}, teams = ['A', 'B'], seats = [], gone = [], used = false }) {
  meteor.resetDb()
  await db.organizations.insertMany(['A', 'B'].map((_id) => ({ _id, name: `Team ${_id}`, ...(seats.includes(_id) && { business: { source: 'stripe', status: 'active', stripeStatus: 'active', members: 2, subscriptionId: `sub_${_id}`, customerId: `cus_${_id}`, currentPeriodStart: Date.now() - 864e6, currentPeriodEnd: Date.now() + 864e6, fetchedAt: Date.now() } }) })))
  const over = [...gone.map((team) => poolMonthKey(team, Date.now())), ...(used ? [`user:ana:${monthKey(Date.now())}`, `user:ana:${dayKey(Date.now())}`] : [])]
  if (over.length) await db.meterTotals.insertMany(over.map((_id) => ({ _id, freeMicros: 9e9, aiMicros: 9e9, videoMinutes: 9e6, voiceMinutes: 9e6 })))
  await db.users.insertMany(['ana', 'bo'].map((_id) => ({
    _id, isAnonymous: false, orgId: now, teams: teams.map((orgId) => ({ orgId, via: 'invite' })),
    emails: [{ address: `${_id}@x.example`, verified: true }], services: { password: { bcrypt: 'x' } }, profile: { firstName: _id },
  })))
  for (const one of rich) await db.wallets.insertOne({ _id: one === 'ana' ? 'user:ana' : `org:${one}`, balanceMicros: 50_000_000, frozen: false, updated: 1 })
  await db.slates.insertOne({ _id: 'sheet', shareId: 'sharesheet', userId: 'ana', orgId: slateIn, options: { id: 'sheet', name: 'Plan', isPublic: true }, nodes: [] })
  await db.slateAccess.insertOne({ _id: 'g', slateId: 'sheet', type: 'public', userId: null, owningUserId: 'ana', slateAccessPermissionId: 'EDIT', accessKey: 'k' })
  const call = startCall({ callId: 'call1', shareId: 'sharesheet', starterId: 'ana', decision: { ok: true, route, kind: 'voice', payer, ...more }, now: Date.now() })
  await db.huddleCalls.insertOne({ ...call, participants: ['ana', 'bo'], roomUrl: 'https://rooms.example/r' })
}
const video = (userId = 'ana') => meteor.call(CONSTANTS.methods.daily.useVideo, { userId, connection: { id: 'c1', clientAddress: '127.0.0.1', httpHeaders: {}, onClose() {} } }, { callId: 'call1' })
  .then((answer) => answer.mode, (error) => ({ code: error.error, words: error.reason, pay: error.details?.pay ?? null }))
const A = { type: 'org', id: 'A' }

test('a call a team\'s balance pays for gets video, whoever turns it on', async () => {
  for (const who of ['ana', 'bo']) for (const now of ['A', 'B', null]) {
    await world({ payer: A, rich: ['A'], now })
    assert.equal(await video(who), 'video', `${who}, ${now} open`)
  }
})

test('the slate has gone to another team since: the team that pays for the call is asked, not the new one', async () => {
  await world({ payer: A, rich: ['A'], slateIn: 'B' })
  assert.equal(await video(), 'video')
  await world({ payer: A, rich: ['B'], slateIn: 'B' })
  assert.notEqual(await video(), 'video', 'B has a balance, and it does not pay for this call')
})

test('she has left the team since: its balance pays for this call until it ends', async () => {
  await world({ payer: A, rich: ['A'], teams: ['B'] })
  assert.equal(await video(), 'video')
})

test('a call on a Business seat stays on that team\'s hours', async () => {
  const onB = { payer: { type: 'user', id: 'ana' }, route: 'free', seats: ['A', 'B'], more: { pool: { id: 'B', members: 2 } } }
  await world({ ...onB, gone: ['A'] })
  assert.equal(await video(), 'video')
  await world({ ...onB, gone: ['B'] })
  assert.notEqual(await video(), 'video', 'A has hours left, and this call is not on them')
})

test('a call on her own balance asks that one alone', async () => {
  await world({ payer: { type: 'user', id: 'ana' }, rich: ['ana'] })
  assert.equal(await video(), 'video')
  await world({ payer: { type: 'user', id: 'ana' }, rich: ['A', 'B'] })
  assert.notEqual(await video(), 'video')
})

test('a team\'s empty balance is not made up for by the balance of the one who started the call', async () => {
  await world({ payer: A, rich: ['ana'], used: true })
  assert.notEqual(await video(), 'video', 'her own balance does not pay for a call of team A')
  await world({ payer: A, rich: ['ana', 'A'], used: true })
  assert.equal(await video(), 'video', 'with something on A\'s balance it goes on')
})

test('refused: only the one who started it reads what to do; the others that it carries on as voice', async () => {
  await world({ payer: A, rich: [], used: true })
  const others = await video('bo')
  assert.deepEqual(others, { code: 'huddle-video', words: 'Video is not available for this call. It carries on as voice.', pay: null })
  const starter = await video('ana')
  assert.match(starter.words, /The call carries on as voice\.$/)
  assert.notEqual(starter.code, 'huddle-video')
  // read from her own account: asked for the team that pays, she would be told to confirm an address that is confirmed
  assert.deepEqual([starter.code, starter.pay?.action], ['calls-month', 'topup'], 'what to do')
})
