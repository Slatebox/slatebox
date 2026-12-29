// Today's free agent requests are used up: what a person reads under Ask Slatebox (meter.agentAllowance), and an agent in their
// account. Where something of theirs pays for the next request they read what pays, and never that they should buy something;
// where nothing does, what they can do, as before. On a slate it is what pays on that slate (who pays: slate-team-pays.test.mjs).
// The real meter, on an in-memory database; nothing here asks a model.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/used-up-words.test.mjs
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const { Meteor, db } = meteor
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => true, requireCloudLicense() {} })
Meteor.settings.metering = { enabled: true, proRequiredFrom: 'now' }
const { routeFor } = await import('../web/app/server/metering/meteor.js')
const { CANVAS_ASK_METER } = await import('../web/app/server/metering/canvas-ask.mjs')
const { AGENT_FIELD, DEFAULT_AGENT_ALLOWANCE, agentLeftWords, agentPaidOnWords } = await import('../web/app/server/metering/agent-allowance.mjs')
const { dayKey } = await import('../web/app/server/metering/policy.mjs')
const { workOn } = await import('../web/app/server/teams/working-on.mjs')

const PER_DAY = DEFAULT_AGENT_ALLOWANCE.memberPerDay, MUCH = 5_000_000
const seat = (team) => ({ source: 'stripe', status: 'active', stripeStatus: 'active', subscriptionId: `sub_${team}`, customerId: `cus_${team}`, currentPeriodEnd: Date.now() + 86_400_000, members: 2, fetchedAt: Date.now() })
// ana is in A and B and has B open; C is a team she is not in. money: whose balance holds what.
async function world({ money = {}, seats = [], used = PER_DAY, user = {} } = {}) {
  meteor.resetDb()
  await db.organizations.insertMany(['A', 'B', 'C'].map((_id) => ({ _id, name: `Team ${_id}`, ...(seats.includes(_id) && { business: seat(_id) }) })))
  await db.users.insertOne({
    _id: 'ana', isAnonymous: false, orgId: 'B', teams: [{ orgId: 'A', via: 'invite', joinedAt: new Date(1000) }, { orgId: 'B', via: 'invite', joinedAt: new Date(2000) }],
    emails: [{ address: 'ana@x.example', verified: true }], services: { password: { bcrypt: 'x' } }, ...user,
  })
  for (const [id, balanceMicros] of Object.entries(money)) await db.wallets.insertOne({ _id: id, balanceMicros, frozen: false, updated: 1 })
  await db.slates.insertMany([{ _id: 'sA', shareId: 'inA', orgId: 'A', userId: 'bea' }, { _id: 'sB', shareId: 'inB', orgId: 'B', userId: 'bea' }, { _id: 'sC', shareId: 'inC', orgId: 'C', userId: 'cem' }])
  await db.meterTotals.insertOne({ _id: `user:ana:${dayKey(Date.now())}`, [AGENT_FIELD]: used })
}
const page = () => ({ userId: 'ana', connection: { id: `c${Math.random()}`, clientAddress: '203.0.113.9', httpHeaders: {}, onClose() {} } })
const said = async (shareId) => (await meteor.call('meter.agentAllowance', page(), ...(shareId ? [shareId] : []))).words
/** What the next request in Ask Slatebox would really be paid from. */
const paid = (shareId) => workOn({ shareId }, async () => (await routeFor({ user: await db.users.findOne({ _id: 'ana' }), kind: 'ai', ...CANVAS_ASK_METER })).decision)
const USED = `You've used today's ${PER_DAY} free agent requests. They come back tomorrow`

test('a balance pays for the next request: she reads which one, and nothing to buy', async () => {
  await world({ money: { 'user:ana': MUCH, 'org:A': MUCH, 'org:B': MUCH } })
  for (const shareId of ['inA', 'inB', 'inC', undefined]) assert.equal(await said(shareId), `${USED}. Until then your balance pays.`, String(shareId))
  await world({ money: { 'org:A': MUCH, 'org:B': MUCH } })
  assert.equal(await said('inA'), `${USED}. Until then Team A's balance pays.`)
  for (const shareId of ['inB', 'inC', undefined]) assert.equal(await said(shareId), `${USED}. Until then Team B's balance pays.`, String(shareId))
})

test('nothing of hers pays there: she reads what she can do, as before', async () => {
  const buys = new RegExp(`^${USED.replaceAll('.', '\\.')}, or keep going now with Slatebox Pro, .*or a balance`)
  await world({ money: { 'org:B': MUCH } })
  assert.match(await said('inA'), buys, 'the slate is Team A\'s, which has none')
  assert.equal(await said('inB'), `${USED}. Until then Team B's balance pays.`)
  await world({ money: { 'user:ana': 500 } })
  assert.match(await said('inB'), buys, 'too small for a request')
  await world({ money: { 'org:C': MUCH } })
  assert.match(await said('inC'), buys, 'a team she is not in never pays, and is never named')
})

test('a Business seat in her other team pays: she can go on, and is not told to buy', async () => {
  await world({ seats: ['A'] })
  assert.equal((await paid('inB')).ok, true)
  assert.equal(await said('inB'), `${USED}. You can keep going now.`)
})

test('what she reads is what is so, for every balance on every slate', async () => {
  const small = [500, MUCH]
  for (const own of [0, ...small]) for (const a of [0, ...small]) for (const b of [0, ...small]) for (const shareId of ['inA', 'inB', 'inC']) {
    await world({ money: { ...(own && { 'user:ana': own }), ...(a && { 'org:A': a }), ...(b && { 'org:B': b }) } })
    const next = await paid(shareId), words = await said(shareId), what = JSON.stringify({ own, a, b, shareId })
    assert.equal(/keep going now with/.test(words), !next.ok, what)
    if (next.ok) assert.ok(words.includes(next.payer.type === 'user' ? 'your balance pays' : `Team ${next.payer.id}'s balance pays`), `${what}: ${words}`)
  }
})

test('with some left, for a guest, and where free use is stopped, the words stay', async () => {
  await world({ money: { 'user:ana': MUCH }, used: PER_DAY - 2 })
  assert.equal(await said('inB'), 'You have 2 free agent requests left today.')
  await world({ user: { isAnonymous: true, orgId: null, teams: [], emails: [] } })
  assert.match(await said('inB'), /Save your work/)
  await world({ money: { 'user:ana': MUCH }, user: { freeStopped: true } })
  assert.equal(await said('inB'), 'Free agent requests are not available on this account.')
})

test('with an email not confirmed she reads how to get more free ones first, then what pays until then', async () => {
  const more = PER_DAY - DEFAULT_AGENT_ALLOWANCE.unconfirmedPerDay, begins = `You've used today's ${DEFAULT_AGENT_ALLOWANCE.unconfirmedPerDay} free agent requests. Confirm your email to get ${more} more today.`
  const user = { emails: [{ address: 'ana@x.example', verified: false }] }
  await world({ money: { 'org:B': MUCH }, user })
  assert.equal(await said('inB'), `${begins} Until then Team B's balance pays.`)
  assert.equal(await said('inA'), `${begins} Past those, keep going with Slatebox Pro, $5 a month, or a balance.`, 'nothing pays there: as before')
})

test('an own key pays today and tomorrow: nothing says that free requests take over again', () => {
  const words = agentPaidOnWords({ tier: 'member', perDay: PER_DAY, payer: 'your own key', ownKey: true, settings: { agentAllowance: DEFAULT_AGENT_ALLOWANCE } })
  assert.equal(words, `You've used today's ${PER_DAY} free agent requests. Your own key pays for what you ask.`)
})

test('a frozen balance of her own is passed over for her team\'s', async () => {
  await world({ money: { 'user:ana': MUCH, 'org:B': MUCH } })
  await db.wallets.updateOne({ _id: 'user:ana' }, { $set: { frozen: true } })
  assert.equal(await said('inB'), `${USED}. Until then Team B's balance pays.`)
})

// everybody who may comment on a slate reads its chat: whose money there is stays out of it
test('the slate\'s own chat names nobody\'s balance after the last free request', () => {
  const openai = readFileSync(new URL('../web/app/server/methods/openai.js', import.meta.url), 'utf8')
  const notice = openai.slice(openai.indexOf('async function agentLeftNotice('), openai.indexOf('const method = {}'))
  assert.match(notice, /text: agentLeftWords\(left, \{ network: action\.agentAllowance\.network === true \}\),/)
  assert.doesNotMatch(openai, /agentAllowanceFor|agentPaidOnWords/)
  assert.equal(agentLeftWords(0), 'You have no free agent requests left today. They come back tomorrow.')
})

test('both conversations ask about the slate they are on', () => {
  const ui = (path) => readFileSync(new URL(`../web/app/imports/ui/components/${path}`, import.meta.url), 'utf8')
  for (const file of ['NativeCanvasConversation.jsx', 'workshop/WorkshopConversation.jsx']) assert.match(ui(file), /=\s?useAgentLeft\(shareId\)/, file)
  assert.match(ui('billing/useAgentLeft.js'), /callAsync\(CONSTANTS\.methods\.meter\.agentAllowance, shareId\)/)
})
