// Pro → Business, one path (owner ask 2026-12-02): a Slatebox Pro subscriber names a team (if they
// have none), picks monthly or yearly, sees the unused Pro time Stripe credits, and pays in the same
// sheet. After the payment their own Pro ends without a refund to the card, and its unused time
// becomes a credit on the TEAM's account (never the buyer's own customer), so nobody pays twice; a
// member with their own live Pro is no Business seat. No network: Stripe and Mongo are in memory.
//
//   node --import ./scripts/enterprise-resolve.mjs --test scripts/business-upgrade.test.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  MEMBER_FIELDS, MOVE_STALE_MS, acceptedMember, afterBusinessSync, billableMember, billableMembers, businessCheckoutKey, businessCheckoutParams,
  handleBusinessEvent, leftoverCredit, mayWriteBusiness, moveBuyerPro, proCreditPreview, startBusinessCheckout, unusedCredit,
} from '../web/app/server/business-billing.mjs'
import { PRO_GRACE_MS, proActive, proActiveFlipped } from '../web/app/server/pro-billing.mjs'
import { inPool, teamPool } from '../web/app/server/metering/pool.mjs'
import { liveAccess } from '../enterprise/server/live/entitlement.mjs'
import { teamSecurityOn } from '../web/app/imports/api/common/team-security.mjs'
import {
  BUSINESS_BRINGS, TEAM_STEP, businessFine, businessMoveLabel, proMemberNote, proMoveCopy, teamCreditLine,
} from '../web/app/imports/ui/components/billing/pay/pay-copy.mjs'

const NOW = Date.UTC(2026, 11, 2, 12)
const DAY = 86_400_000
const sec = ms => Math.floor(ms / 1000)
const IDS = { month: 'price_biz_month', year: 'price_biz_year' }
const ATTEMPT = '1b4e28ba-2fa1-4d3b-a3f5-ef19b5a7633b'
const app = new URL('../web/app/', import.meta.url).pathname
const read = file => readFileSync(app + file, 'utf8')

const joined = (id, more = {}) => ({ _id: id, emails: [{ address: `${id}@x.test`, verified: true }], ...more })
const livePro = (more = {}) => ({ status: 'active', subscriptionId: 'sub_pro', customerId: 'cus_me', currentPeriodEnd: NOW + 20 * DAY, interval: 'month', ...more })

const bizPrice = (interval = 'month') => ({
  id: IDS[interval], object: 'price', active: true, type: 'recurring', billing_scheme: 'per_unit', currency: 'usd',
  unit_amount: interval === 'year' ? 8000 : 800, recurring: { interval, interval_count: 1, usage_type: 'licensed' },
})
const bizSub = (id, { orgId = 'org1', status = 'active', quantity = 1, endPro = 'sub_pro', userId = 'buyer', created = NOW } = {}) => ({
  id, object: 'subscription', status, customer: 'cus_team', created: sec(created), cancel_at_period_end: false,
  metadata: { product: 'business', orgId, userId, ...(endPro && { endPro }) },
  items: { data: [{ id: 'si_' + id, quantity, price: bizPrice('month'), current_period_start: sec(created), current_period_end: sec(created + 30 * DAY) }] },
  latest_invoice: 'in_' + id,
})
const proSub = (more = {}) => ({ id: 'sub_pro', object: 'subscription', status: 'active', customer: 'cus_me', schedule: null, ...more })

// One Stripe account and one Mongo in memory: the buyer (users.pro), the team (organizations.business).
function world({ pro = livePro(), proStripe = proSub(), credit = -412, teamMembers = null } = {}) {
  let clock = NOW
  const subs = new Map([['sub_pro', proStripe]])
  const calls = { cancels: [], previews: [], balance: [], releases: [], updates: [], syncs: [], alerts: [], audits: [] }
  const balances = new Map([['cus_team', []]])
  let failCredit = 0
  const stripe = {
    subscriptions: {
      async retrieve(id) { if (!subs.has(id)) throw Object.assign(new Error('No such subscription'), { statusCode: 404 }); return structuredClone(subs.get(id)) },
      async cancel(id, params, opts) { calls.cancels.push({ id, params, key: opts?.idempotencyKey }); Object.assign(subs.get(id), { status: 'canceled', ended_at: sec(clock) }); return structuredClone(subs.get(id)) },
      async update(id, params, opts) { calls.updates.push({ id, params, key: opts?.idempotencyKey }); const s = subs.get(id); if (params.items) s.items.data[0].quantity = params.items[0].quantity; return structuredClone(s) },
    },
    subscriptionSchedules: { async release(id, _p, opts) { calls.releases.push({ id, key: opts?.idempotencyKey }); const s = subs.get('sub_pro'); if (s.schedule === id) s.schedule = null; return { id, status: 'released' } } },
    invoices: {
      async createPreview(params) {
        calls.previews.push(params)
        return { currency: 'usd', subtotal: credit, total_excluding_tax: credit, total: credit - 30, lines: { data: [{ amount: credit }] } }
      },
    },
    customers: {
      async listBalanceTransactions(id) { return { data: structuredClone(balances.get(id) || []) } },
      async createBalanceTransaction(id, params, opts) {
        if (failCredit > 0) { failCredit -= 1; throw new Error('Stripe is not answering') }
        // Stripe's idempotency: the same key within 24 hours answers the first result
        const list = balances.get(id)
        const again = list.find(t => t.key === opts?.idempotencyKey)
        if (again) return again
        const t = { id: 'cbtxn_' + (list.length + 1), ...structuredClone(params), key: opts?.idempotencyKey }
        list.push(t)
        calls.balance.push({ id, params, key: opts?.idempotencyKey })
        return t
      },
      async retrieve(id) { return { id, currency: 'usd', balance: (balances.get(id) || []).reduce((sum, t) => sum + t.amount, 0) } },
    },
  }
  const people = new Map([['buyer', { _id: 'buyer', orgId: 'org1', ...joined('buyer'), pro: structuredClone(pro) }]])
  const teams = new Map([['org1', { _id: 'org1', business: null }]])
  const proMove = {
    async findUser(id) { return people.has(id) ? structuredClone(people.get(id)) : null },
    async claim(id, proSubscriptionId, record, { staleBefore }) {
      const p = people.get(id)?.pro
      if (!p || p.subscriptionId !== proSubscriptionId) return false
      const m = p.moveToBusiness
      const free = !m || m.proSubscriptionId !== proSubscriptionId || (m.state === 'moving' && m.at < staleBefore)
      if (!free) return false
      p.moveToBusiness = structuredClone(record)
      return true
    },
    async finish(id, proSubscriptionId, fields) {
      const p = people.get(id)?.pro
      if (p?.moveToBusiness?.proSubscriptionId === proSubscriptionId) Object.assign(p.moveToBusiness, fields)
    },
    async syncPro(subscriptionId, userId) {
      calls.syncs.push({ subscriptionId, userId })
      const s = subs.get(subscriptionId)
      Object.assign(people.get(userId).pro, { status: s.status })
    },
  }
  const store = {
    async findOrg({ orgId, subscriptionId, customerId }) {
      const all = [...teams.values()]
      const hit = (subscriptionId && all.find(o => o.business?.subscriptionId === subscriptionId)) || (orgId && teams.get(orgId)) || (customerId && all.find(o => o.business?.customerId === customerId))
      return hit ? structuredClone(hit) : null
    },
    async writeBusiness(orgId, fields, fetchedAt) {
      const org = teams.get(orgId)
      if (!org || !mayWriteBusiness(org.business, fetchedAt, clock)) return { written: false, previous: null }
      const previous = org.business ? structuredClone(org.business) : null
      org.business = structuredClone(fields)
      return { written: true, previous }
    },
    // the Mongo count, over the people in memory (methods/business.js countMembers)
    async countMembers(orgId, { include = null } = {}) {
      const members = teamMembers ? teamMembers() : [...people.values()].filter(u => u.orgId === orgId)
      return billableMembers(members, { orgId, now: clock, include })
    },
    async audit(entry) { calls.audits.push(entry) },
  }
  const deps = { stripe, store, alert: async text => { calls.alerts.push(text) }, now: () => clock, priceIds: IDS, changeId: () => 'chg', proMove }
  return { deps, subs, people, teams, calls, balances, failCreditOnce: () => { failCredit = 1 }, tick: ms => { clock += ms } }
}

// ---------- the seat rule: no double billing ----------

test('a member with their own live Pro is no Business seat; ended, past-due, held or never-Pro members are', () => {
  const at = { now: NOW, orgId: 'org1' }
  assert.equal(billableMember(joined('a'), at), true)
  assert.equal(billableMember(joined('b', { pro: livePro() }), at), false, 'live Pro pays for them already')
  assert.equal(billableMember(joined('c', { pro: livePro({ status: 'canceled' }) }), at), true)
  assert.equal(billableMember(joined('d', { pro: livePro({ status: 'past_due' }) }), at), true, 'a payment problem is no live Pro')
  assert.equal(billableMember(joined('e', { pro: livePro({ hold: 'dispute' }) }), at), true, 'a dispute hold is no live Pro')
  assert.equal(billableMember(joined('f', { pro: livePro({ currentPeriodEnd: NOW - PRO_GRACE_MS - 1 }) }), at), true, 'run out past the grace')
  assert.equal(billableMember(joined('g', { pro: livePro({ cancelAtPeriodEnd: true }) }), at), false, 'still live until it ends')
  assert.equal(billableMember({ emails: [{ address: 'invited@x.test', verified: false }] }, at), false, 'an invitation not accepted, as before')
  // the move into this team counts them from the checkout on; a move into another team, or an old move, does not
  const moving = joined('h', { pro: livePro({ moveToBusiness: { orgId: 'org1', proSubscriptionId: 'sub_pro', state: 'moving' } }) })
  assert.equal(billableMember(moving, at), true)
  assert.equal(billableMember(moving, { now: NOW, orgId: 'org2' }), false)
  const stale = joined('i', { pro: livePro({ subscriptionId: 'sub_pro_new', moveToBusiness: { orgId: 'org1', proSubscriptionId: 'sub_pro', state: 'done' } }) })
  assert.equal(billableMember(stale, at), false, 'Pro bought again later is live Pro again, whatever an older move says')
})

test('the count: at least one; the buyer who ends their Pro is counted at checkout', () => {
  const team = [joined('owner', { pro: livePro() }), joined('m1'), joined('m2', { pro: livePro({ subscriptionId: 'sub_m2' }) })]
  assert.equal(billableMembers(team, { now: NOW, orgId: 'org1' }), 1)
  assert.equal(billableMembers(team, { now: NOW, orgId: 'org1', include: 'owner' }), 2, 'the buyer ending their Pro is a seat')
  assert.equal(billableMembers([joined('solo', { pro: livePro() })], { now: NOW }), 1, 'a team of one with Pro still pays one seat')
  assert.equal(billableMembers([{ _id: 'x', emails: [{ address: 'x@x.test', verified: false }] }], { include: 'x' }), 1, 'include never counts an invitation')
  // Mongo reads every field the rule needs
  for (const field of ['pro.status', 'pro.hold', 'pro.currentPeriodEnd', 'pro.subscriptionId', 'pro.moveToBusiness.orgId', 'pro.moveToBusiness.proSubscriptionId']) assert.equal(MEMBER_FIELDS[field], 1, field)
  assert.equal(acceptedMember(team[0]), true)
})

test('the pool agrees with the seat rule: live Pro draws on Pro, a member without it draws on the team', () => {
  const org = { _id: 'org1', business: { status: 'active', source: 'stripe', stripeStatus: 'active', until: NOW + 30 * DAY, members: 2 } }
  assert.equal(teamPool({ user: { _id: 'a', orgId: 'org1', pro: livePro() }, org, now: NOW }), null)
  assert.deepEqual(teamPool({ user: { _id: 'a', orgId: 'org1', pro: livePro({ status: 'canceled' }) }, org, now: NOW }), { id: 'org1', members: 2 })
  assert.equal(inPool({ id: 'a' }, { id: 'org1', members: 2 }).creditShare, 1)
})

test('a Pro write that turns live Pro on or off has the team count its seats again', () => {
  assert.equal(proActiveFlipped(livePro(), { status: 'canceled' }, NOW), true)
  assert.equal(proActiveFlipped(null, livePro(), NOW), true)
  assert.equal(proActiveFlipped(livePro(), { fetchedAt: NOW }, NOW), false)
  assert.equal(proActiveFlipped(livePro(), { cancelAtPeriodEnd: true }, NOW), false, 'stop renewing changes nothing yet')
  const glue = read('server/methods/pro.js')
  assert.match(glue, /if \(before\?\.orgId && proActiveFlipped\(before\.pro, fields\)\) membersChanged\(before\.orgId\)/)
  assert.match(read('server/methods/business.js'), /return billableMembers\(members, \{ orgId, include \}\)/)
})

// ---------- the checkout ----------

test('the checkout carries the buyer\'s own Pro id (read by the server) and keeps the team\'s own customer', async () => {
  const params = businessCheckoutParams({ orgId: 'org1', userId: 'buyer', email: 'b@x.test', priceId: IDS.month, members: 2, baseUrl: 'https://app.example', endPro: 'sub_pro', now: NOW })
  assert.deepEqual(params.metadata, { product: 'business', orgId: 'org1', userId: 'buyer', endPro: 'sub_pro' })
  assert.deepEqual(params.subscription_data.metadata, params.metadata)
  assert.equal(params.customer_email, 'b@x.test', 'a new team customer, never the buyer\'s Pro customer')
  assert.equal(params.customer, undefined)
  assert.deepEqual(params.line_items, [{ price: IDS.month, quantity: 2 }])
  assert.equal(businessCheckoutParams({ orgId: 'org1', userId: 'buyer', email: 'b@x.test', priceId: IDS.month, members: 1, baseUrl: 'https://app.example', now: NOW }).metadata.endPro, undefined)
  // keyed apart: unticking "End my Pro" is a different session even in the same minute
  assert.notEqual(businessCheckoutKey('org1', 'month', 1, NOW, { endPro: 'sub_pro' }), businessCheckoutKey('org1', 'month', 1, NOW))
  assert.equal(businessCheckoutKey('org1', 'month', 1, NOW, { attemptId: ATTEMPT }), `business:org1:month:1:hosted:${ATTEMPT}`, 'without it, the key is as before')
  const w = world()
  const sessions = []
  w.deps.stripe.checkout = { sessions: { async create(p, o) { sessions.push({ p, o }); return { id: 'cs_test_1', client_secret: 'sec' } } } }
  await startBusinessCheckout(w.deps, { orgId: 'org1', userId: 'buyer', email: 'b@x.test', price: bizPrice('year'), interval: 'year', members: 2, baseUrl: 'https://app.example', ui: 'elements', attemptId: ATTEMPT, inApp: true, endPro: 'sub_pro', now: NOW })
  assert.equal(sessions[0].p.metadata.endPro, 'sub_pro')
  assert.match(sessions[0].o.idempotencyKey, /:end-pro$/)
  // the method: a Boolean from the browser, the id from the caller's own account, only for live Pro, the buyer counted
  const glue = read('server/methods/business.js')
  assert.match(glue, /check\(endPro, Boolean\)/)
  assert.match(glue, /const ending = endPro && proActive\(user\.pro\) && HELD_STATUSES\.has\(user\.pro\.status\) \? user\.pro\.subscriptionId : null/)
  assert.match(glue, /countMembers\(org\._id, \{ include: ending \? user\._id : null \}\)/)
  assert.match(glue, /const \{ user, org \} = await teamManager\(\)/, 'only an owner or admin checks out')
  assert.match(glue, /customerId: org\.business\?\.customerId \?\? null/, 'the team\'s customer, never users.pro.customerId')
  assert.doesNotMatch(glue, /customerId: user\.pro/)
})

// ---------- the credit Stripe previews ----------

test('the credit is Stripe\'s preview of the unused time, before tax; none for a trial, a payment problem or a hold', async () => {
  const w = world({ credit: -412 })
  assert.deepEqual(await proCreditPreview(w.deps, livePro()), { creditCents: 412, currency: 'usd' })
  assert.deepEqual(w.calls.previews[0], { customer: 'cus_me', subscription: 'sub_pro', subscription_details: { cancel_now: true, proration_behavior: 'create_prorations' } })
  for (const pro of [livePro({ status: 'trialing' }), livePro({ status: 'past_due' }), livePro({ hold: 'dispute' }), null, { status: 'active' }]) {
    assert.deepEqual(await proCreditPreview(w.deps, pro), { creditCents: 0, currency: 'usd' }, JSON.stringify(pro))
  }
  assert.equal(w.calls.previews.length, 1, 'no Stripe call when there is nothing to credit')
  assert.equal(unusedCredit({ total_excluding_tax: -4167, subtotal: -4167, total: -4500 }), 4167, 'yearly: before tax')
  assert.equal(unusedCredit({ subtotal: -300 }), 300)
  assert.equal(unusedCredit({ lines: { data: [{ amount: -120 }, { amount: -30 }] } }), 150)
  assert.equal(unusedCredit({ total_excluding_tax: 200 }), 0, 'nothing owed back')
  assert.equal(unusedCredit(null), 0)
})

// ---------- the move after payment ----------

test('after payment the buyer\'s Pro ends (no card refund) and its unused time is a credit on the TEAM\'s account', async () => {
  const w = world({ credit: -412 })
  w.subs.set('sub_biz', bizSub('sub_biz'))
  const out = await moveBuyerPro(w.deps, w.subs.get('sub_biz'))
  assert.deepEqual(out, { moved: true, creditCents: 412 })
  assert.deepEqual(w.calls.cancels, [{ id: 'sub_pro', params: { invoice_now: false, prorate: false }, key: 'pro-to-business:sub_pro:cancel' }])
  assert.equal(w.calls.balance.length, 1)
  const [credit] = w.calls.balance
  assert.equal(credit.id, 'cus_team', 'the team\'s customer, never the buyer\'s Pro customer')
  assert.equal(credit.params.amount, -412)
  assert.equal(credit.params.currency, 'usd')
  assert.equal(credit.params.metadata.proSubscriptionId, 'sub_pro')
  assert.equal(credit.key, 'pro-to-business:sub_pro:credit')
  const move = w.people.get('buyer').pro.moveToBusiness
  assert.equal(move.state, 'done')
  assert.equal(move.orgId, 'org1')
  assert.equal(move.creditCents, 412)
  assert.deepEqual(w.calls.syncs, [{ subscriptionId: 'sub_pro', userId: 'buyer' }], 'the account shows the end at once')
  assert.equal(w.people.get('buyer').pro.status, 'canceled')
  assert.ok(w.calls.audits.some(a => a.type === 'pro-moved-to-business' && a.creditCents === 412 && a.orgId === 'org1'))
  // the team's next payment: the credit is on the team's account
  assert.equal((await w.deps.stripe.customers.retrieve('cus_team')).balance, -412)
})

test('a replayed webhook, or the return page and the webhook both: one cancel, one credit', async () => {
  const w = world()
  w.subs.set('sub_biz', bizSub('sub_biz'))
  await moveBuyerPro(w.deps, w.subs.get('sub_biz'))
  assert.deepEqual(await moveBuyerPro(w.deps, w.subs.get('sub_biz')), { moved: false, reason: 'done' })
  assert.equal(w.calls.cancels.length, 1)
  assert.equal(w.calls.balance.length, 1)
  // a credit already on the team's account (after Stripe's 24-hour idempotency) is never added twice
  const w2 = world()
  w2.subs.set('sub_biz', bizSub('sub_biz'))
  w2.balances.get('cus_team').push({ id: 'cbtxn_old', amount: -412, metadata: { proSubscriptionId: 'sub_pro' } })
  await moveBuyerPro(w2.deps, w2.subs.get('sub_biz'))
  assert.equal(w2.calls.balance.length, 0)
  assert.equal(w2.people.get('buyer').pro.moveToBusiness.state, 'done')
})

test('a failure between the end of Pro and the credit: a person is told, and the next try finishes it once', async () => {
  const w = world({ credit: -412 })
  w.subs.set('sub_biz', bizSub('sub_biz'))
  w.failCreditOnce()
  await assert.rejects(moveBuyerPro(w.deps, w.subs.get('sub_biz')), /not answering/)
  assert.equal(w.calls.cancels.length, 1, 'Pro ended')
  assert.equal(w.calls.balance.length, 0, 'no credit yet')
  assert.match(w.calls.alerts[0], /stopped part way.*sub_pro.*org1.*412/)
  assert.equal(w.people.get('buyer').pro.moveToBusiness.state, 'moving')
  // the webhook is retried (Pro is canceled by now): the recorded credit is added, Pro not cancelled again
  const again = await moveBuyerPro(w.deps, w.subs.get('sub_biz'))
  assert.deepEqual(again, { moved: true, creditCents: 412 })
  assert.equal(w.calls.cancels.length, 1)
  assert.equal(w.calls.balance.length, 1)
  assert.equal(w.calls.balance[0].params.amount, -412, 'the credit read before the end, not a new preview of a canceled Pro')
})

test('two servers at once: one moves it, the other is told to try later; a crashed move is taken over once stale', async () => {
  const w = world()
  w.subs.set('sub_biz', bizSub('sub_biz'))
  w.people.get('buyer').pro.moveToBusiness = { orgId: 'org1', businessSubscriptionId: 'sub_biz', proSubscriptionId: 'sub_pro', teamCustomerId: 'cus_team', creditCents: 412, currency: 'usd', state: 'moving', at: NOW }
  await assert.rejects(moveBuyerPro(w.deps, w.subs.get('sub_biz')), err => err.retry === true)
  assert.equal(w.calls.cancels.length, 0)
  w.tick(MOVE_STALE_MS + 1)
  assert.equal((await moveBuyerPro(w.deps, w.subs.get('sub_biz'))).moved, true)
  assert.equal(w.calls.balance.length, 1)
})

test('nothing moves without a paid Business, for a Pro that is not the buyer\'s current one, or a Pro not live', async () => {
  const w = world()
  w.subs.set('sub_inc', bizSub('sub_inc', { status: 'incomplete' }))
  assert.deepEqual(await moveBuyerPro(w.deps, w.subs.get('sub_inc')), { moved: false, reason: 'business-not-on' })
  // the metadata names an older Pro (bought again since): never cancelled
  w.subs.set('sub_biz', bizSub('sub_biz', { endPro: 'sub_old' }))
  assert.equal((await moveBuyerPro(w.deps, w.subs.get('sub_biz'))).reason, 'not-current')
  // the buyer stopped Pro in between and it ran out (canceled in Stripe)
  const w2 = world({ proStripe: proSub({ status: 'canceled' }) })
  w2.subs.set('sub_biz', bizSub('sub_biz'))
  assert.equal((await moveBuyerPro(w2.deps, w2.subs.get('sub_biz'))).reason, 'pro-not-live')
  // a Pro on another customer than the account's (never someone else's)
  const w3 = world({ proStripe: proSub({ customer: 'cus_someone_else' }) })
  w3.subs.set('sub_biz', bizSub('sub_biz'))
  assert.equal((await moveBuyerPro(w3.deps, w3.subs.get('sub_biz'))).reason, 'pro-not-live')
  // no metadata, or no proMove wired (a test deploy without it): nothing
  assert.equal((await moveBuyerPro(w.deps, bizSub('sub_x', { endPro: null }))).moved, false)
  assert.equal((await moveBuyerPro({ ...w.deps, proMove: null }, w.subs.get('sub_biz'))).moved, false)
  for (const x of [w, w2, w3]) { assert.equal(x.calls.cancels.length, 0); assert.equal(x.calls.balance.length, 0) }
  assert.ok(w.calls.audits.some(a => a.type === 'pro-move-skipped' && a.reason === 'not-current'))
})

test('a buyer who left the team before Business came on keeps their Pro; its unused time never goes to that team', async () => {
  const w = world()
  w.people.get('buyer').orgId = 'org_other'
  w.subs.set('sub_biz', bizSub('sub_biz'))
  assert.deepEqual(await moveBuyerPro(w.deps, w.subs.get('sub_biz')), { moved: false, reason: 'not-in-team' })
  assert.equal(w.calls.cancels.length, 0)
  assert.equal(w.calls.balance.length, 0)
  assert.equal(w.people.get('buyer').pro.status, 'active')
  assert.equal(w.people.get('buyer').pro.moveToBusiness, undefined, 'nothing claimed')
  assert.ok(w.calls.audits.some(a => a.type === 'pro-move-skipped' && a.reason === 'not-in-team'))
  // a move already started (Pro ended, credit not yet written) is finished even so: never a Pro ended for nothing
  const w2 = world()
  w2.subs.set('sub_biz', bizSub('sub_biz'))
  w2.failCreditOnce()
  await assert.rejects(moveBuyerPro(w2.deps, w2.subs.get('sub_biz')))
  w2.people.get('buyer').orgId = 'org_other'
  assert.equal((await moveBuyerPro(w2.deps, w2.subs.get('sub_biz'))).moved, true)
  assert.equal(w2.calls.balance.length, 1)
})

test('a pending switch at renewal is let go before the preview and the end', async () => {
  const w = world({ proStripe: proSub({ schedule: 'sub_sched_1' }) })
  w.subs.set('sub_biz', bizSub('sub_biz'))
  await moveBuyerPro(w.deps, w.subs.get('sub_biz'))
  assert.deepEqual(w.calls.releases, [{ id: 'sub_sched_1', key: 'release:sub_sched_1' }])
  assert.equal(w.calls.cancels.length, 1)
})

test('the webhook: a paid checkout with endPro turns Business on, moves the Pro, and the buyer stays a seat', async () => {
  const w = world()
  w.subs.set('sub_biz', bizSub('sub_biz', { quantity: 1 }))
  const out = await handleBusinessEvent({ type: 'checkout.session.completed', data: { object: { mode: 'subscription', subscription: 'sub_biz', metadata: { product: 'business', orgId: 'org1' } } } }, w.deps)
  assert.equal(out.handled, true)
  assert.equal(w.teams.get('org1').business.status, 'active')
  assert.equal(w.calls.cancels.length, 1, 'the buyer\'s Pro ended')
  assert.equal(w.calls.balance.length, 1)
  assert.deepEqual(w.calls.updates, [], 'the quantity (1, the buyer) already matches: no change back and forth')
  // the person now draws on the team: the pool, and Listen to a call on Business
  const buyer = w.people.get('buyer')
  assert.equal(proActive(buyer.pro, NOW), false)
  const org = w.teams.get('org1')
  assert.deepEqual(teamPool({ user: buyer, org, now: NOW }), { id: 'org1', members: 1 })
  const cloud = { public: { edition: 'cloud' } }
  assert.equal(liveAccess({ settings: cloud, user: buyer, org, now: NOW, cloud: true }).plan, 'business')
  assert.equal(liveAccess({ settings: cloud, user: { ...buyer, pro: livePro() }, org, now: NOW, cloud: true }).plan, 'pro', 'before the move: Pro')
  assert.equal(teamSecurityOn({ settings: cloud, org, now: NOW, cloud: true }), true, 'SSO, SCIM and the activity log unlock for the team')
})

test('without "End my Pro": Pro keeps running and the buyer is no seat; at least one seat is paid', async () => {
  const w = world()
  w.subs.set('sub_biz', bizSub('sub_biz', { endPro: null, quantity: 1 }))
  await handleBusinessEvent({ type: 'customer.subscription.created', data: { object: w.subs.get('sub_biz') } }, w.deps)
  assert.equal(w.calls.cancels.length, 0)
  assert.equal(w.people.get('buyer').pro.status, 'active')
  assert.equal(await w.deps.store.countMembers('org1'), 1)
})

test('another member with live Pro joins: the quantity stays; when their Pro ends, it goes up by one', async () => {
  const w = world()
  w.people.get('buyer').pro = livePro({ status: 'canceled' })
  w.people.set('m2', { _id: 'm2', orgId: 'org1', ...joined('m2'), pro: livePro({ subscriptionId: 'sub_m2', customerId: 'cus_m2' }) })
  w.subs.set('sub_biz', bizSub('sub_biz', { endPro: null, quantity: 1 }))
  await handleBusinessEvent({ type: 'customer.subscription.created', data: { object: w.subs.get('sub_biz') } }, w.deps)
  assert.deepEqual(w.calls.updates, [], 'member 2 has their own Pro: still one seat')
  // member 2's Pro ends (Stop renewing, then the period runs out); Pro's webhook flips it and the team recounts
  const before = structuredClone(w.people.get('m2').pro)
  w.people.get('m2').pro.status = 'canceled'
  assert.equal(proActiveFlipped(before, { status: 'canceled' }, NOW), true)
  const { matchBusinessMembers } = await import('../web/app/server/business-billing.mjs')
  assert.deepEqual(await matchBusinessMembers(w.deps, 'org1'), { changed: true, from: 1, to: 2 })
})

test('two Business subscriptions for one team: the Pro moves only with the one kept', async () => {
  const w = world()
  w.subs.set('sub_first', bizSub('sub_first', { endPro: null, created: NOW - 60_000 }))
  w.subs.set('sub_second', bizSub('sub_second', { created: NOW }))
  w.deps.stripe.invoices.retrieve = async id => ({ id, amount_paid: 800, payments: { data: [{ status: 'paid', payment: { payment_intent: 'pi_' + id } }] } })
  w.deps.stripe.refunds = { async create() { return { id: 're_1' } } }
  await handleBusinessEvent({ type: 'customer.subscription.created', data: { object: w.subs.get('sub_first') } }, w.deps)
  await handleBusinessEvent({ type: 'customer.subscription.created', data: { object: w.subs.get('sub_second') } }, w.deps)
  assert.equal(w.teams.get('org1').business.subscriptionId, 'sub_first')
  assert.equal(w.subs.get('sub_second').status, 'canceled', 'the later one is cancelled and refunded')
  assert.deepEqual(w.calls.cancels.map(c => c.id), ['sub_second'], 'the buyer\'s Pro was not ended by a refunded duplicate')
  assert.equal(w.calls.balance.length, 0)
  // and afterBusinessSync never moves for a subscription the team does not hold
  await afterBusinessSync(w.deps, { org: 'org1', sub: bizSub('sub_other') })
  assert.equal(w.calls.balance.length, 0)
})

test('when Business ends with credit left on the team\'s account, a person is told to refund it', async () => {
  const w = world()
  w.balances.get('cus_team').push({ id: 'cbtxn_1', amount: -250 })
  assert.equal(await leftoverCredit(w.deps, { customerId: 'cus_team', orgId: 'org1' }), 250)
  assert.match(w.calls.alerts[0], /ended for team org1.*credit of 250 usd.*Refund it by hand/)
  w.balances.get('cus_team').length = 0
  assert.equal(await leftoverCredit(w.deps, { customerId: 'cus_team', orgId: 'org1' }), 0)
  assert.equal(w.calls.alerts.length, 1)
  // through the webhook
  const w2 = world()
  w2.balances.get('cus_team').push({ id: 'cbtxn_1', amount: -90 })
  w2.subs.set('sub_biz', bizSub('sub_biz', { endPro: null }))
  await handleBusinessEvent({ type: 'customer.subscription.created', data: { object: w2.subs.get('sub_biz') } }, w2.deps)
  Object.assign(w2.subs.get('sub_biz'), { status: 'canceled', ended_at: sec(NOW) })
  w2.tick(1000)
  await handleBusinessEvent({ type: 'customer.subscription.deleted', data: { object: w2.subs.get('sub_biz') } }, w2.deps)
  assert.equal(w2.teams.get('org1').business.status, 'ended')
  assert.ok(w2.calls.alerts.some(a => /credit of 90 usd/.test(a)))
})

// ---------- the screens ----------

test('the sheet\'s words: Stripe\'s amount only, "agent" not "AI", US spelling, a team step, one way in', () => {
  const copy = proMoveCopy({ active: true, creditCents: 412, currency: 'usd' }, { members: 2 })
  assert.equal(copy.label, 'End my Slatebox Pro now')
  assert.match(copy.on, /\$4\.12 before tax, comes off the team's next payment/)
  assert.equal(copy.today, "Today's payment is for 2 people.")
  assert.match(proMoveCopy({ active: true, creditCents: null }).on, /You stop paying for Pro/)
  assert.match(proMoveCopy({ active: true, cancelAtPeriodEnd: true }).off, /runs until it ends/)
  assert.equal(proMoveCopy(null), null)
  assert.equal(proMoveCopy({ active: false }), null)
  assert.equal(businessMoveLabel({ holding: true }), 'Move to Business for a team')
  assert.equal(businessMoveLabel(), 'Get Business for a team')
  assert.match(proMemberNote({ active: true }).text, /team does not pay for you while it runs/)
  assert.equal(proMemberNote({ active: true }).button, 'Stop renewing my Pro')
  assert.equal(proMemberNote({ active: true, cancelAtPeriodEnd: true, endsOn: '2026-12-22T12:00:00.000Z' }).button, null)
  assert.equal(proMemberNote(null), null)
  // alone: Business's one-member minimum is paid either way, so keeping Pro means paying for both (never "the team does not pay for you")
  const alone = proMoveCopy({ active: true }, { members: 1, alone: true })
  assert.match(alone.off, /Business is paid for at least one member, so while you are the only member, you pay for both/)
  assert.doesNotMatch(alone.off, /does not pay for you/)
  assert.match(proMoveCopy({ active: true, cancelAtPeriodEnd: true }, { alone: true }).off, /at least one member, so until then you pay for both/)
  assert.match(proMoveCopy({ active: true }).off, /does not pay for you while it runs/, 'with others in the team, the buyer is no seat')
  const aloneNote = proMemberNote({ active: true }, { alone: true })
  assert.match(aloneNote.text, /only member, you pay for both/)
  assert.equal(aloneNote.button, 'Stop renewing my Pro')
  for (const text of [alone.off, aloneNote.text]) { assert.doesNotMatch(text, /\bAI\b/); assert.doesNotMatch(text, /Stripe/) }
  assert.equal(teamCreditLine({ cents: 412, currency: 'usd' }), 'Credit on the next payment: $4.12')
  assert.equal(teamCreditLine({ cents: 0 }), null)
  assert.match(businessFine('month'), /Members with their own Slatebox Pro are not counted while it runs/)
  const words = [copy.label, copy.on, copy.off, copy.today, ...Object.values(TEAM_STEP), proMemberNote({ active: true }).text, businessFine('year'), ...BUSINESS_BRINGS.map(b => b.text)]
  for (const text of words) {
    assert.doesNotMatch(text, /\bAI\b/, text)
    assert.doesNotMatch(text, /\b(colour|organis|cancell|licence|favour)/i, text)
    assert.doesNotMatch(text, /Stripe/, text)
  }
})

test('the screens: one path from Pro, the team step in the sheet, the choice on by default, the team page\'s notes', () => {
  const pane = read('imports/ui/components/billing/pay/BusinessPane.jsx')
  assert.match(pane, /const endPro = state\.choice\?\.endPro !== false/, 'on by default')
  assert.match(pane, /err\?\.error === 'business-no-team'/)
  assert.match(pane, /<TeamStep /)
  assert.doesNotMatch(pane, /\$\d/)
  const sheet = read('imports/ui/components/billing/pay/PaySheet.jsx')
  assert.match(sheet, /s\.blocked\?\.code === 'business-no-team'\) body = <TeamStep/)
  assert.match(sheet, /if \(action === 'business'\) return \{ interval: summary\?\.proState\?\.interval === 'year' \? 'year' : 'month', endPro: true \}/)
  const env = read('imports/ui/components/billing/pay/pay-env.js')
  assert.match(env, /endPro: choice\?\.endPro !== false/)
  const step = read('imports/ui/components/billing/pay/TeamStep.jsx')
  assert.match(step, /CONSTANTS\.methods\.organizations\.create/)
  // anyone with an account makes the team (arrival-friction-2); paying waits for a confirmed email or Pro paid with a card
  assert.match(step, /const allowed = useTracker\(\(\) => teamAllows\(wallAccount\(Meteor\.user\(\)\)\)\.makeTeam, \[\]\)/, 'as the team page asks')
  assert.match(pane, /teamAllows\(wallAccount\(Meteor\.user\(\)\), \{ proActive: proPaid, cloud: Meteor\.settings\.public\?\.payments\?\.cloud === true \}\)\.payBusiness/)
  assert.match(pane, /if \(!canPay\) \{[\s\S]*?<VerifyEmailPanel lead=\{VERIFY_WORDS\.business\} \/>/)
  const panel = read('imports/ui/components/billing/ProPanel.jsx')
  assert.match(panel, /open\(\{ action: 'business', choice: \{ interval: pro\?\.interval === 'year' \? 'year' : 'month', endPro: true \} \}\)/)
  assert.match(panel, /data-move-business/)
  assert.doesNotMatch(panel, /Get it on your team page/, 'no more dead end')
  assert.doesNotMatch(panel, /shared AI and call pool/)
  assert.match(read('imports/ui/components/billing/pay/ManagePane.jsx'), /onOpen\('business'\)/)
  const team = read('imports/ui/components/teams/BusinessPanel.jsx')
  assert.match(team, /CONSTANTS\.methods\.pro\.renewal, \{ renew: false/)
  assert.match(team, /teamCreditLine\(offer\.credit\)/)
  // a sole member who keeps Pro is told both are paid (the one-member minimum), on the team page and in the sheet
  assert.match(team, /proMemberNote\(offer\.pro, \{ alone: Boolean\(offer\.pro\?\.active\) && offer\.members === offer\.membersWithYou \}\)/)
  assert.match(pane, /const alone = Boolean\(offer\?\.pro\?\.active\) && offer\?\.members === offer\?\.membersWithYou/)
  assert.match(pane, /proMoveCopy\(offer\?\.pro, \{ [^}]*alone \}\)/)
  // the move reads the buyer's team (moveBuyerPro: not-in-team)
  assert.match(read('server/methods/business.js'), /findUser: userId => users\(\)\.findOne\(\{ _id: userId \}, \{ projection: \{ orgId: 1, pro: 1 \} \}\)/)
  assert.match(team, /nor members with their own Slatebox Pro while it runs/)
  // the server: the preview only for an owner or admin about to buy; the team's credit only for them
  const glue = read('server/methods/business.js')
  assert.match(glue, /if \(live && manager && businessSource\(org\) === 'none'\)/)
  assert.match(glue, /if \(manager && summary\?\.source === 'stripe' && org\.business\?\.customerId\)/)
  // the return page's confirm finishes the move too (either may come first)
  assert.match(glue, /await afterBusinessSync\(deps, out\)/)
})

test('Business stays Cloud only: the sheet never opens on a self-hosted server, and the team step names no price', () => {
  const host = read('imports/ui/components/billing/pay/PaySheetHost.jsx')
  assert.match(host, /if \(!paymentsHere\(\)\) return/)
  for (const text of Object.values(TEAM_STEP)) assert.doesNotMatch(text, /\$|price|per member|\d/, text)
})
