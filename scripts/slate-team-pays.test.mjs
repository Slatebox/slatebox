// Somebody in several teams: an agent request, a call and Live on a slate of one of them are paid for by that team, not by
// the one they have open at the moment (another tab may have switched it). Their own allowance, balance and Business seat
// come first. Anywhere else, and without a slate: the team the page shows.
// The real meter, on an in-memory database; nothing here asks a model.
// Run: node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test scripts/slate-team-pays.test.mjs
import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { meteor } from './meteor-stubs.mjs'

const { Meteor, db } = meteor
meteor.mock('server/cloud-lock-meteor', { cloudOn: () => true, paymentsOn: () => true, requireCloudLicense() {} })
Meteor.settings.metering = { enabled: true }
const { routeFor, refusalError, seatFor } = await import('../web/app/server/metering/meteor.js')
const { runAIAction } = await import('../web/app/server/metering/context.mjs')
const { workOn } = await import('../web/app/server/teams/working-on.mjs')
const { tokenWords } = await import('../web/app/server/metering/paying-team.mjs')
const { payerOf } = await import('../web/app/server/metering/paying-team-meteor.js')
const { default: CONSTANTS } = await import('../web/app/imports/api/common/constants.js')
const { withAuditContext } = await import('../web/app/server/audit/recorder.mjs')

const seat = (team) => ({ source: 'stripe', status: 'active', stripeStatus: 'active', subscriptionId: `sub_${team}`, customerId: `cus_${team}`, currentPeriodEnd: Date.now() + 86_400_000, members: 2, fetchedAt: Date.now() })
// ana is in A and B; C is a team she is not in. now: the team she has open. rich: the teams with a balance. seats: Business.
async function world({ now = 'B', rich = ['A', 'B', 'C'], seats = [], user = {} } = {}) {
  meteor.resetDb()
  await db.organizations.insertMany(['A', 'B', 'C'].map((_id) => ({ _id, name: `Team ${_id}`, ...(seats.includes(_id) && { business: seat(_id) }) })))
  await db.users.insertOne({
    _id: 'ana', isAnonymous: false, orgId: now, teams: [{ orgId: 'A', via: 'invite', joinedAt: new Date(1000) }, { orgId: 'B', via: 'invite', joinedAt: new Date(2000) }],
    emails: [{ address: 'ana@x.example', verified: true }], services: { password: { bcrypt: 'x' } }, ...user,
  })
  for (const team of rich) await db.wallets.insertOne({ _id: `org:${team}`, balanceMicros: 5_000_000, frozen: false, updated: 1 })
  await db.projects.insertMany([{ _id: 'pA', orgId: 'A', ownerId: 'bea' }, { _id: 'pNone', ownerId: 'ana' }])
  await db.slates.insertMany([
    { _id: 'sA', shareId: 'inA', orgId: 'A', userId: 'bea' }, { _id: 'sB', shareId: 'inB', orgId: 'B', userId: 'bea' },
    { _id: 'sC', shareId: 'inC', orgId: 'C', userId: 'cem' }, { _id: 'sMine', shareId: 'mine', userId: 'ana' },
    { _id: 'sTheirs', shareId: 'theirs', userId: 'cem' }, { _id: 'sDrive', shareId: 'drive', projectId: 'pA', userId: 'bea' },
  ])
}
const ana = () => db.users.findOne({ _id: 'ana' })
const payer = async (about) => workOn(about, async () => (await payerOf(await ana())).orgId)
const page = (id) => ({ userId: 'ana', connection: { id, clientAddress: '127.0.0.1', onClose() {} } })
beforeEach(() => world())

test('a request on a slate is paid by that slate\'s team, whichever team is open in another tab', async () => {
  for (const now of ['A', 'B']) {
    await world({ now })
    assert.equal(await payer({ shareId: 'inA' }), 'A', `open: ${now}`)
    assert.equal(await payer({ slateId: 'sB' }), 'B', `open: ${now}`)
    assert.equal(await payer({ shareId: 'drive' }), 'A', 'a slate in a team\'s project')
    assert.equal(await payer({ projectId: 'pA' }), 'A')
  }
})

test('on a slate of a team she is not in, or in no team, the team she has open pays, as without a slate', async () => {
  for (const now of ['A', 'B']) {
    await world({ now })
    for (const about of [{ shareId: 'inC' }, { shareId: 'theirs' }, { shareId: 'mine' }, { shareId: 'gone' }, null]) assert.equal(await payer(about), now, JSON.stringify(about))
  }
  await world({ now: null })
  assert.equal(await payer({ shareId: 'inC' }), null, 'never the slate\'s team, which she is not in')
})

test('without a slate the team the page shows pays, though another tab made another one current; a page says it for itself alone', async () => {
  await meteor.call('teams.pageShows', page('tab-1'), 'A')
  await meteor.call('teams.pageShows', page('tab-2'), 'B')
  meteor.methods.set('test.payer', async (shareId) => payer(shareId ? { shareId } : null))
  assert.equal(await meteor.call('test.payer', page('tab-1')), 'A')
  assert.equal(await meteor.call('test.payer', page('tab-2')), 'B')
  assert.equal(await meteor.call('test.payer', page('tab-1'), 'inB'), 'B', 'the slate goes before the page')
  await meteor.call('teams.pageShows', page('tab-3'), 'C')
  assert.equal(await meteor.call('test.payer', page('tab-3')), null, 'a team she is not in is never taken from what a page says')
  assert.equal(await meteor.call('teams.pageShows', { ...page('tab-4'), userId: null }, 'A'), false)
})

test('a token made in one team is paid by it alone', async () => {
  const as = (teamId, about) => withAuditContext({ principal: { userId: 'ana', tokenId: 'tok1', teamId }, recorded: [], pending: [] }, () => payer(about))
  assert.equal(await as('B', null), 'B')
  assert.equal(await as('B', { shareId: 'inB' }), 'B')
  assert.equal(await as('B', { shareId: 'inA' }), null, 'she is in the slate\'s team, and the token is of another')
  assert.equal(await as('B', { shareId: 'inC' }), 'B')
  await usedUp()
  const said = await withAuditContext({ principal: { userId: 'ana', tokenId: 'tok1', teamId: 'B' }, recorded: [], pending: [] }, () => route({ shareId: 'inA' }))
  assert.ok(said.message.endsWith(tokenWords('Team A')), said.message)
})

async function route(about, { kind = 'ai' } = {}) {
  return workOn(about, async () => {
    const user = await ana()
    const { decision } = await routeFor({ user, kind, feature: kind === 'video' ? 'call' : 'lane-chat', estimateMicros: 20_000, minutes: 30 })
    return decision
  })
}
test('a request without a person is refused first, whatever is asked for and wherever: nothing begins, and nothing is counted', async () => {
  const { COPY } = await import('../web/app/server/metering/policy.mjs'), { GUEST_AGENT_REASON } = await import('../web/app/imports/api/common/guest-save.mjs')
  const kinds = [['ai', 'workshop'], ['ai', 'generation'], ['ai', 'interview'], ['imageSearch', 'image-search'], ['imageGeneration', 'image-generation'], ['voice', 'call'], ['video', 'call']]
  for (const about of [null, { shareId: 'inA' }, { shareId: 'theirs' }]) for (const user of [null, undefined]) for (const [kind, feature] of kinds) {
    const { decision } = await workOn(about, () => routeFor({ user, kind, feature, estimateMicros: 20_000, minutes: 30 }))
    assert.deepEqual([decision.ok, decision.code, decision.message], [false, 'guest', kind === 'voice' || kind === 'video' ? COPY.guestCall : COPY.guestAI], `${kind} ${feature}`)
  }
  // a guest has what guests have, as before: the agent's few free requests, never a picture or a call
  const guest = { _id: 'gus', isAnonymous: true }
  for (const [kind, feature] of kinds) {
    const { decision } = await routeFor({ user: guest, kind, feature, estimateMicros: 20_000, minutes: 30 })
    if (kind === 'ai' && feature !== 'interview') assert.deepEqual([decision.ok, decision.allowance?.tier, decision.payer?.id], [true, 'guest', 'gus'], feature)
    else assert.deepEqual([decision.ok, decision.code], [false, 'guest'], `${kind} ${feature}`)
  }
  // the whole way: the meter refuses before any of the request's own work, for no account and for one that is gone
  let began = 0
  for (const who of [{}, { userId: 'gone' }]) for (const feature of ['workshop', 'lane-chat', 'welcome', 'generation', 'presentation', 'image-search']) {
    await assert.rejects(runAIAction({ feature, ...(feature === 'image-search' && { kind: 'imageSearch' }), ...who }, async () => { began += 1 }), (error) => error.error === 'guest' && error.reason === GUEST_AGENT_REASON, feature)
  }
  assert.equal(began, 0)
  assert.equal(await db.meterTotals.countDocuments({}), 0)
})

/** Her free requests for today are used up. */
const usedUp = async () => {
  const { dayKey, monthKey } = await import('../web/app/server/metering/policy.mjs')
  await db.meterTotals.insertMany([dayKey(Date.now()), monthKey(Date.now())].map((key) => ({ _id: `user:ana:${key}`, freeMicros: 9e9, aiMicros: 9e9, aiActions: 9e6 })))
}
test('the balance that is charged is the slate\'s team\'s; where only another team of hers has one she is refused and reads whose it is and what to do', async () => {
  await usedUp()
  const paid = await route({ shareId: 'inA' })
  assert.equal(paid.ok, true, paid.message)
  assert.equal(paid.payer?.id, 'A')
  await world({ rich: ['B'] }); await usedUp()
  const no = await route({ shareId: 'inA' })
  assert.equal(no.ok, false)
  // she may top up team B, not team A: she asks its owner, and once she is its admin she does it herself
  const admin = (orgId) => db.permissions.insertOne({ _id: `ana-${orgId}`, userId: 'ana', orgId, claimId: CONSTANTS.claims.admin._id })
  await admin('B')
  assert.ok((await route({ shareId: 'inA' })).message.endsWith('This slate belongs to Team A, and Team A has no balance left. Ask its owner to top it up, or use your own.'), no.message)
  await admin('A')
  assert.ok((await route({ shareId: 'inA' })).message.endsWith('This slate belongs to Team A, and Team A has no balance left. Top up Team A, or use your own.'))
  for (const shareId of ['inB', 'inC', 'theirs', 'mine']) assert.equal((await route({ shareId })).payer?.id, 'B', shareId)
  // a balance on hold, or too low, is not called empty; with no other team open, nothing is added
  await db.wallets.insertOne({ _id: 'org:A', balanceMicros: 5_000_000, frozen: true, updated: 1 })
  assert.match((await route({ shareId: 'inA' })).message, /and Team A's balance is on hold\. Write to us, or use your own\.$/)
  await db.permissions.deleteMany({})
  assert.match((await route({ shareId: 'inA' })).message, /on hold\. Ask its owner to write to us, or use your own\.$/)
  await db.wallets.updateOne({ _id: 'org:A' }, { $set: { balanceMicros: 1, frozen: false } })
  assert.match((await route({ shareId: 'inA' })).message, /and Team A's balance is too low for this\. Ask its owner to top it up, or use your own\.$/)
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'A' } })
  assert.doesNotMatch((await route({ shareId: 'inA' })).message, /belongs to/)
})

test('a Business seat is hers whichever team is open and whichever slate she works on, the slate\'s team\'s first', async () => {
  const pool = async (about) => workOn(about, async () => (await seatFor(await ana()))?.id ?? null)
  await world({ now: 'B', seats: ['A'] })
  for (const about of [{ shareId: 'inA' }, { shareId: 'inB' }, { shareId: 'inC' }, { shareId: 'theirs' }, null]) assert.equal(await pool(about), 'A', JSON.stringify(about))
  await world({ now: 'B', seats: ['A', 'B'] })
  assert.equal(await pool({ shareId: 'inA' }), 'A')
  assert.equal(await pool({ shareId: 'inB' }), 'B')
  assert.equal(await pool({ shareId: 'inC' }), 'B', 'the page\'s')
  await world({ now: 'A', seats: ['C'] })
  assert.equal(await pool({ shareId: 'inC' }), null, 'no seat in a team she is not in')
})

test('what a request calls inside is paid by the same team, though it moves on to another slate', async () => {
  await db.users.updateOne({ _id: 'ana' }, { $set: { orgId: 'B' } })
  await workOn({ shareId: 'inA' }, () => runAIAction({ feature: 'lane-chat', userId: 'ana' }, async () => {
    assert.equal(await payer({ shareId: 'inB' }), 'A')
  }))
})

test('the pay sheet tops up the team she has open, so it is offered only where that team pays', async () => {
  await db.permissions.insertMany(['A', 'B'].map((orgId) => ({ _id: `p${orgId}`, userId: 'ana', orgId, claimId: CONSTANTS.claims.admin._id })))
  const pay = async (about) => workOn(about, async () => (await refusalError(await ana(), 'balance', 'No balance.', { wallet: 'team' })).details.pay)
  assert.deepEqual(await pay({ shareId: 'inB' }), { action: 'topup', wallet: 'team' })
  assert.notEqual((await pay({ shareId: 'inA' })).wallet, 'team')
})

test('every combination: a seat, own credits and own balance are never lost, and a team\'s balance is only that of the slate\'s team, or of the open one where she is not in it', async () => {
  const { poolMonthKey } = await import('../web/app/server/metering/pool.mjs')
  const teamOf = { inA: 'A', drive: 'A', inB: 'B', inC: 'C' }
  const spent = { freeMicros: 9e9, aiMicros: 9e9, aiActions: 9e6, videoMinutes: 9e6 }
  for (const seats of [[], ['A'], ['B'], ['A', 'B']]) for (const now of ['A', 'B']) for (const rich of [[], ['A'], ['B'], ['A', 'B']]) for (const gone of [[], ['A'], ['A', 'B']]) {
    await world({ now, seats, rich })
    for (const team of gone.filter((one) => seats.includes(one))) await db.meterTotals.insertOne({ _id: poolMonthKey(team, Date.now()), ...spent })
    const left = seats.filter((team) => !gone.includes(team))
    for (const shareId of ['inA', 'inB', 'inC', 'drive', 'mine', 'theirs', null]) for (const kind of ['ai', 'video']) {
      const what = JSON.stringify({ seats, now, rich, gone, shareId, kind })
      const answer = await route(shareId && { shareId }, { kind })
      if (left.length) assert.equal(answer.pool && left.includes(answer.pool.id), true, `${what}: a seat with something left goes before any balance`)
      if (answer.payer?.type === 'org') {
        const pays = ['A', 'B'].includes(teamOf[shareId]) ? teamOf[shareId] : now
        assert.equal(answer.payer.id, pays, what)
      }
      // refused though the open team's balance would have paid: only on a slate of another team of hers
      if (!answer.ok && kind === 'ai' && rich.includes(now)) assert.ok(['A', 'B'].includes(teamOf[shareId]) && teamOf[shareId] !== now && !rich.includes(teamOf[shareId]), what)
      // the team she has open gives her no seat: what everybody has free stays hers, as it was
      if (kind === 'ai' && !seats.includes(now)) assert.equal(answer.ok, true, what)
    }
  }
  // nothing free left, her own balance: it pays on every slate
  await world({ rich: [] }); await usedUp()
  await db.wallets.insertOne({ _id: 'user:ana', balanceMicros: 5_000_000, frozen: false, updated: 1 })
  for (const shareId of ['inA', 'inC', 'theirs', null]) assert.equal((await route(shareId && { shareId })).payer?.type, 'user', String(shareId))
})
