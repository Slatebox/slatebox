// Slatebox Business bought in the app: what the team page and the sheet show (offer), checkout,
// the return page's confirm, renewal, receipts and card in Stripe's portal, and the Mongo store the
// webhook writes through. Rules in ../business-billing.mjs. Prices are Stripe's, named in
// settings.payments.business.monthly / .yearly; nothing here holds an amount.
import { Meteor } from 'meteor/meteor'
import { singleton } from '../singleton'
import { Accounts } from 'meteor/accounts-base'
import { check, Match } from 'meteor/check'
import { Random } from 'meteor/random'
import CONSTANTS from '../../imports/api/common/constants'
import { managesTeam } from '../common/team-person'
import { Audit, Organizations } from '../../imports/api/common/models'
import { BUSINESS_CONTACT_URL } from '../../imports/api/business/catalog.mjs'
import { PRICING_URL } from '../../imports/api/common/contact.mjs'
import {
  BUSINESS_COPY, BUSINESS_INTERVALS, MEMBER_FIELDS, afterBusinessSync, alertOnce, billableMembers, billedThroughStripe, signInRecounter, businessOnSale, businessPriceIds, businessSource, businessSummary, checkBusinessPrice,
  handleBusinessEvent, matchBusinessMembers, mayManageBusiness, offerOfPrice, pricingPageDiffers, proCreditPreview, setBusinessRenewal, startBusinessCheckout, syncBusinessSubscription,
} from '../business-billing.mjs'
import { HELD_STATUSES, proActive } from '../pro-billing.mjs'
import { probeBuyer, reportUnlinked } from '../unlinked-subscriptions.mjs'
import { noteUnlinked } from '../admin/unlinked-meteor'
import { asMethodError, inAppOn, stripeClient } from './wallet'
import { alert, meterOn } from '../metering/meteor'
import { paymentsOn, requireCloudLicense } from '../cloud-lock-meteor'
import { classroomRefusal } from '../../imports/api/common/classroom.mjs'
import { growthPay } from '../growth/meteor'
import { MEMBERSHIP_FIELDS, memberSelector } from '../teams/memberships.mjs'
import { requireNamedTeam } from '../teams/named-team-meteor'
import { UNVERIFIED_REFUSALS, teamAllows } from '../../imports/ui/components/teams/team-verify.mjs'

const orgs = () => Organizations.rawCollection()
const TEAM_DELETED = 'team-deleted'

// Mongo store for business-billing.mjs.
export const businessStore = {
  async findOrg({ orgId, subscriptionId, customerId }) {
    const fields = { projection: { business: 1 } }
    return (subscriptionId && await orgs().findOne({ 'business.subscriptionId': subscriptionId }, fields))
      || (orgId && await orgs().findOne({ _id: orgId }, fields))
      || (customerId && await orgs().findOne({ 'business.customerId': customerId }, fields))
      || null
  },
  // mayWriteBusiness as one atomic update filter: never over a running contract, never over a
  // newer read. A contract's `until` may be a Date or a time in ms (membership.mjs): Mongo never
  // compares a Date with a number, so both are matched. → { written, previous } (previous: the
  // business the team held just before this write, for the race in syncBusinessSubscription)
  async writeBusiness(orgId, fields, fetchedAt, { over = null } = {}) {
    const now = Date.now()
    const result = await orgs().findOneAndUpdate({
      _id: orgId,
      $or: [
        { business: null },
        // a subscription just cancelled as a duplicate (syncBusinessSubscription) gives way to the one kept
        ...(over ? [{ 'business.source': 'stripe', 'business.subscriptionId': over }] : []),
        { 'business.source': 'stripe', $or: [{ 'business.fetchedAt': { $lt: fetchedAt } }, { 'business.fetchedAt': null }] },
        { 'business.source': { $ne: 'stripe' }, $or: [{ 'business.status': { $ne: 'active' } }, { 'business.until': { $lte: now } }, { 'business.until': { $lte: new Date(now) } }] },
      ],
    }, { $set: { business: fields } }, { projection: { business: 1 }, returnDocument: 'before', includeResultMetadata: false })
    // older drivers wrap the document in { value }
    const before = result && Object.hasOwn(result, 'ok') && Object.hasOwn(result, 'value') ? result.value : result
    return { written: Boolean(before), previous: before?.business ?? null }
  },
  // members who have joined: invitations not yet accepted are not billed, nor members with live Pro
  // of their own (billableMember). include: a member counted whatever their Pro (the buyer ending it).
  // Counted by membership (server/teams), so a member's switch between their teams never changes a team's seats.
  async countMembers(orgId, { include = null } = {}) {
    const members = await Meteor.users.rawCollection().find(memberSelector(orgId), { projection: MEMBER_FIELDS }).toArray()
    return billableMembers(members, { orgId, include })
  },
  audit: entry => Audit.insertAsync({ ...entry, created: Date.now() }),
  // whether this server deleted that team (noteTeamDeleted): never guessed from a team it does not find
  // → when that deletion began, or null
  teamDeleted: async orgId => (await Audit.findOneAsync({ type: TEAM_DELETED, orgId }, { fields: { begunAt: 1 } }))?.begunAt ?? null,
}

// The buyer's Pro, moved into the team's Business (business-billing.mjs moveBuyerPro): claimed on the
// person's account (users.pro.moveToBusiness) so one server does it, and shown on the account through
// Pro's own sync (methods/pro.js hands it over: setProSync).
let proSync = null
export const setProSync = fn => { proSync = fn }
const users = () => Meteor.users.rawCollection()
export const proMoveStore = {
  findUser: userId => users().findOne({ _id: userId }, { projection: { ...MEMBERSHIP_FIELDS, pro: 1 } }),
  async claim(userId, proSubscriptionId, record, { staleBefore }) {
    const result = await users().updateOne({
      _id: userId,
      'pro.subscriptionId': proSubscriptionId,
      $or: [
        { 'pro.moveToBusiness': null },
        { 'pro.moveToBusiness.proSubscriptionId': { $ne: proSubscriptionId } },
        { 'pro.moveToBusiness.proSubscriptionId': proSubscriptionId, 'pro.moveToBusiness.state': 'moving', 'pro.moveToBusiness.at': { $lt: staleBefore } },
      ],
    }, { $set: { 'pro.moveToBusiness': record } })
    return result.modifiedCount === 1
  },
  finish: (userId, proSubscriptionId, fields) => users().updateOne(
    { _id: userId, 'pro.moveToBusiness.proSubscriptionId': proSubscriptionId },
    { $set: Object.fromEntries(Object.entries(fields).map(([k, v]) => [`pro.moveToBusiness.${k}`, v])) },
  ),
  syncPro: (subscriptionId, userId) => proSync?.(subscriptionId, userId),
}

export const businessDeps = () => ({
  stripe: stripeClient(), store: businessStore, alert, noteUnlinked, now: () => Date.now(), priceIds: businessPriceIds(Meteor.settings), proMove: proMoveStore,
})

// Payments run only on Slatebox Cloud by its Cloud key, with a Stripe key (cloud-lock.mjs), and the meter on.
const cloudReady = () => paymentsOn() && meterOn()

// The webhook's first stop (stripeHooks.js, via methods/pro.js handleBilling): Business, else Pro.
export async function handleBusiness(event) {
  if (!cloudReady()) return { handled: false }
  return handleBusinessEvent(event, businessDeps())
}

/** After the team's members change (an invitation accepted, a removal): the subscription follows. Never throws. */
export function membersChanged(orgId, { delayMs = 0, recordedFirst = false } = {}) {
  if (!orgId || !cloudReady() || !businessOnSale(Meteor.settings)) return
  Meteor.setTimeout(() => {
    matchBusinessMembers(businessDeps(), orgId, { recordedFirst })
      .catch(error => console.error('Business member count update failed', orgId, error.message)) // eslint-disable-line no-console
  }, delayMs)
}

// The periodic check (one server): every team billed through Stripe, once an hour, catches any change the
// immediate calls missed (a member removed from another server, a failed update).
Meteor.startup(() => {
  if (!cloudReady() || !businessOnSale(Meteor.settings)) return
  singleton('business.memberCheck', 60 * 60_000, async () => {
    const billed = await orgs().find({ 'business.source': 'stripe', 'business.stripeStatus': { $in: ['active', 'trialing', 'past_due'] } }, { projection: { _id: 1 } }).toArray()
    if (!cloudReady()) return
    for (const org of billed) {
      await matchBusinessMembers(businessDeps(), org._id)
        .catch(error => console.error('Business member count check failed', org._id, error.message)) // eslint-disable-line no-console
    }
  })
})

// A member who accepts an invitation joins the bill (invitations are not billed until then): a
// sign-in checks the team's quantity, only for a team billed through Stripe, and at most once per
// ten minutes per team (signInRecounter): never a read of every member on every sign-in.
// matchBusinessMembers changes nothing when it matches; the hourly check above catches the rest.
const recountAfterSignIn = signInRecounter({
  run: orgId => membersChanged(orgId, { recordedFirst: true }),
  setTimer: (fn, ms) => Meteor.setTimeout(fn, ms),
})
Accounts.onLogin(({ user }) => {
  if (!user?.orgId || user.isAnonymous || !cloudReady() || !businessOnSale(Meteor.settings)) return
  orgs().findOne({ _id: user.orgId }, { projection: { 'business.source': 1, 'business.stripeStatus': 1 } })
    .then(org => { if (billedThroughStripe(org)) recountAfterSignIn(user.orgId) })
    .catch(error => console.error('Business sign-in check failed', user.orgId, error.message)) // eslint-disable-line no-console
})

// Both prices read from Stripe by id (10 minutes in memory) and checked for shape; the amount is Stripe's.
const priceCache = new Map()
// the "differs from the pricing page" alert: once a day per price and amount, not on every read
const mismatchAlert = alertOnce()
async function businessPrice(stripe, interval) {
  const id = businessPriceIds(Meteor.settings)[interval]
  if (!id) throw new Meteor.Error('business-not-on-sale', BUSINESS_COPY.notOnSale)
  const hit = priceCache.get(id)
  if (hit && hit.until > Date.now()) return hit.price
  const price = await stripe.prices.retrieve(id).catch(() => null)
  const problem = checkBusinessPrice(price, interval)
  if (problem) {
    await alert(`Slatebox Business checkout refused: the Stripe price ${id} (settings.payments.business) is not usable (${problem}).`)
    throw new Meteor.Error('business-unavailable', BUSINESS_COPY.priceProblem)
  }
  if (pricingPageDiffers(price, interval) && mismatchAlert(`${id}:${price.unit_amount}:${price.currency}`)) {
    await alert(`The Stripe price ${id} for Slatebox Business (${interval}) is ${price.unit_amount} ${price.currency}, not what the pricing page states. The sheet shows and charges Stripe's amount; bring the pricing page in line (the figures in business/catalog.mjs, then pro-figures).`)
  }
  priceCache.set(id, { price, until: Date.now() + 10 * 60_000 })
  return price
}

const managed = async run => {
  try {
    return await run()
  } catch (error) {
    throw asMethodError(error)
  }
}

// check: what the caller's own current team must pass before anything is read about it (teamManager)
async function teamMember(check = () => {}) {
  const user = await Meteor.userAsync()
  if (!user || user.isAnonymous) throw new Meteor.Error('sign-in', 'Sign in to get Slatebox Business for your team.')
  // a student account (Slatebox Classes) is never offered Business, and never buys it
  const student = classroomRefusal(user, 'payments')
  if (student) throw new Meteor.Error('classroom_blocked', student)
  check(user.orgId)
  if (!user.orgId) throw new Meteor.Error('business-no-team', BUSINESS_COPY.noTeam)
  const org = await Organizations.findOneAsync({ _id: user.orgId }, { fields: { business: 1, name: 1 } })
  if (!org) throw new Meteor.Error('business-no-team', BUSINESS_COPY.noTeam)
  const admin = await managesTeam(user._id, user.orgId)
  return { user, org, manager: mayManageBusiness({ user, admin }) }
}

// teamId: the team the page shows (null: none). Money moves only for that one (teams/named-team.mjs).
async function teamManager(teamId) {
  const who = await teamMember(current => requireNamedTeam(current, teamId))
  if (!who.manager) throw new Meteor.Error('business-not-admin', BUSINESS_COPY.notAdmin)
  return who
}

const readSession = async (stripe, sessionId) => {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) throw new Meteor.Error('invalid', BUSINESS_COPY.invalid)
  try {
    return await stripe.checkout.sessions.retrieve(sessionId)
  } catch (error) {
    if (error?.statusCode === 404 || error?.code === 'resource_missing') throw new Meteor.Error('invalid', BUSINESS_COPY.invalid)
    throw error
  }
}

// business.prices' answer, kept a minute: anyone may ask, so a price Stripe refuses is not looked up (and alerted)
// on every page view. Stripe's own read is cached 10 minutes (businessPrice).
let publicPrices = { until: 0, answer: null }

Meteor.methods({
  // Business's prices for anyone, a guest or someone signed out included (growth tick 64): the team page's sign-up wall
  // and the sign-in page a "Get Slatebox Business" link opens say what Business costs before there is an account or a
  // team. Only Stripe's amounts, nothing about a person or a team. → { prices: [{ interval, unitAmount, currency }] },
  // or null where Business is not sold here (or a price can't be used: the sheet then offers "Talk to us").
  async [CONSTANTS.methods.business.prices]() {
    requireCloudLicense()
    if (!cloudReady() || !businessOnSale(Meteor.settings)) return null
    if (publicPrices.until > Date.now()) return publicPrices.answer
    let answer = null
    try {
      const stripe = stripeClient()
      answer = { prices: await Promise.all(BUSINESS_INTERVALS.map(async (interval) => offerOfPrice(await businessPrice(stripe, interval), interval))) }
    } catch {
      answer = null
    }
    publicPrices = { until: Date.now() + 60_000, answer }
    return answer
  },

  // The team page and the sheet: whether Business is sold here, the amounts Stripe has for it, the
  // team's members and where the team stands. → { teamId, onSale, manager, members, prices, summary, contactUrl, pricingUrl }
  //
  // Also, for the caller: membersWithYou (the count if the caller's own Pro ends with this purchase),
  // pro (the caller's live Pro: { active, interval, cancelAtPeriodEnd, endsOn, creditCents, currency },
  // creditCents only for an owner or admin about to buy, from Stripe's preview), and credit (what the
  // team's account holds toward its next payment, for an owner or admin, Business bought here).
  async [CONSTANTS.methods.business.offer]() {
    requireCloudLicense()
    const { user, org, manager } = await teamMember()
    const summary = businessSummary(org)
    const live = proActive(user.pro)
    const base = {
      // the team all of this is about: what the page sends back with a payment or a change
      teamId: org._id,
      onSale: false, manager, members: await businessStore.countMembers(org._id), membersWithYou: await businessStore.countMembers(org._id, { include: user._id }),
      prices: [], summary, contactUrl: BUSINESS_CONTACT_URL, pricingUrl: PRICING_URL,
      pro: live ? { active: true, interval: user.pro.interval ?? null, cancelAtPeriodEnd: Boolean(user.pro.cancelAtPeriodEnd), endsOn: Number.isFinite(user.pro.currentPeriodEnd) ? new Date(user.pro.currentPeriodEnd).toISOString() : null, creditCents: null, currency: null } : null,
      credit: null,
    }
    if (!cloudReady() || !businessOnSale(Meteor.settings)) return base
    const stripe = stripeClient()
    if (manager && summary?.source === 'stripe' && org.business?.customerId) {
      const customer = await stripe.customers.retrieve(org.business.customerId).catch(() => null)
      if (Number.isInteger(customer?.balance) && customer.balance < 0) base.credit = { cents: -customer.balance, currency: customer.currency || 'usd' }
    }
    if (live && manager && businessSource(org) === 'none') {
      const preview = await proCreditPreview({ stripe }, user.pro).catch(() => null)
      if (preview) Object.assign(base.pro, preview)
    }
    try {
      const prices = []
      for (const interval of BUSINESS_INTERVALS) prices.push(offerOfPrice(await businessPrice(stripe, interval), interval))
      return { ...base, onSale: true, prices }
    } catch (error) {
      // a price that cannot be used (alerted above): the team page offers "Talk to us" instead
      return base
    }
  },

  // ui 'elements' → { ui, clientSecret, sessionId }; 'hosted' → { ui, url, sessionId }. attemptId: the sheet's UUID v4.
  // endPro: the caller's own live Pro ends once Business is on, its unused time credited to the team
  // (business-billing.mjs moveBuyerPro). The Pro is the caller's own, read here: never an id from the browser.
  async [CONSTANTS.methods.business.checkout]({ interval, ui = 'hosted', attemptId, endPro = false, teamId } = {}) {
    check(interval, Match.OneOf('month', 'year'))
    check(ui, Match.OneOf('elements', 'hosted'))
    check(attemptId, Match.Maybe(String))
    check(endPro, Boolean)
    check(teamId, Match.Maybe(String))
    requireCloudLicense()
    if (!cloudReady()) throw new Meteor.Error('business-unavailable', BUSINESS_COPY.unavailable)
    if (!businessOnSale(Meteor.settings)) throw new Meteor.Error('business-not-on-sale', BUSINESS_COPY.notOnSale)
    const { user, org } = await teamManager(teamId)
    // the buyer's own address confirmed first, unless they already pay for Pro with a card (teams/team-verify.mjs)
    if (!teamAllows(user.emails?.[0]?.verified === true ? 'member' : 'unverified', { proActive: proActive(user.pro) }).payBusiness) {
      throw new Meteor.Error('unverified', UNVERIFIED_REFUSALS.business)
    }
    const source = businessSource(org)
    if (source === 'stripe') throw new Meteor.Error('business-already', BUSINESS_COPY.already)
    if (source === 'contract') throw new Meteor.Error('business-contract', BUSINESS_COPY.contract)
    const stripe = stripeClient()
    const price = await businessPrice(stripe, interval)
    const ending = endPro && proActive(user.pro) && HELD_STATUSES.has(user.pro.status) ? user.pro.subscriptionId : null
    // our own probe or audit walk: the session's metadata says so, and the funnel leaves it out
    const probe = probeBuyer({ user, headers: this.connection?.httpHeaders })
    const session = await managed(async () => startBusinessCheckout({ stripe }, {
      orgId: org._id, userId: user._id, email: user.emails?.[0]?.address, customerId: org.business?.customerId ?? null,
      price, interval, members: await businessStore.countMembers(org._id, { include: ending ? user._id : null }),
      baseUrl: Meteor.settings.public.baseUrl, ui, attemptId, inApp: inAppOn(), endPro: ending, now: Date.now(), probe,
    }))
    // the pay funnel: a session was made (the sheet makes one as soon as it opens Get Business)
    growthPay(user._id, 'checkout-started', 'business', { probe })
    return session
  },

  // The return page asks until the subscription is on the team (the webhook usually arrives first). → { status }
  async [CONSTANTS.methods.business.confirm]({ sessionId } = {}) {
    check(sessionId, String)
    requireCloudLicense()
    if (!cloudReady()) throw new Meteor.Error('business-unavailable', BUSINESS_COPY.unavailable)
    const deps = businessDeps()
    const me = await Meteor.userAsync()
    const session = me && !me.isAnonymous ? await readSession(deps.stripe, sessionId) : null
    // their own purchase, for a team that is gone meanwhile: it ends (syncBusinessSubscription), and they read that
    if (session?.metadata?.product === 'business' && session.metadata.userId === me._id && session.metadata.orgId
      && !await Organizations.findOneAsync({ _id: session.metadata.orgId }, { fields: { _id: 1 } })) {
      if (session.status !== 'complete' || !session.subscription) return { status: 'pending' }
      const out = await syncBusinessSubscription(deps, typeof session.subscription === 'string' ? session.subscription : session.subscription.id)
      if (out.unlinked === 'ended-with-team') return { status: 'ended', reason: BUSINESS_COPY.endedRefunded }
      return out.unlinked === 'ended' ? { status: 'ended', reason: BUSINESS_COPY.ended } : { status: 'pending' }
    }
    const { org } = await teamMember()
    if (session.metadata?.product !== 'business' || session.metadata?.orgId !== org._id) throw new Meteor.Error('invalid', BUSINESS_COPY.notYours)
    if (session.status !== 'complete' || !session.subscription) return { status: 'pending' }
    const subscriptionId = typeof session.subscription === 'string' ? session.subscription : session.subscription.id
    const out = await syncBusinessSubscription(deps, subscriptionId, { orgId: org._id })
    // the buyer's Pro move and the seat count, as the webhook does (either may come first; both are safe to repeat)
    await afterBusinessSync(deps, out).catch(error => console.error('Business confirm: Pro move or seat count failed', org._id, error.message)) // eslint-disable-line no-console
    const fresh = await Organizations.findOneAsync({ _id: org._id }, { fields: { business: 1 } })
    return { status: businessSummary(fresh)?.active && fresh.business.source === 'stripe' ? 'active' : 'pending' }
  },

  // "Stop renewing" (renew false) and "Keep Business" (renew true). attemptId: a UUID v4 per tap.
  async [CONSTANTS.methods.business.renewal]({ renew, attemptId, teamId } = {}) {
    check(renew, Boolean)
    check(teamId, Match.Maybe(String))
    check(attemptId, Match.Maybe(String))
    requireCloudLicense()
    if (!cloudReady()) throw new Meteor.Error('business-unavailable', BUSINESS_COPY.unavailable)
    const { org } = await teamManager(teamId)
    return managed(() => setBusinessRenewal(businessDeps(), { org, renew, attemptId }))
  },

  // Stripe's customer portal for the team's card and receipts (settings.stripe.businessPortalConfiguration, if set).
  async [CONSTANTS.methods.business.portal]({ teamId } = {}) {
    check(teamId, Match.Maybe(String))
    requireCloudLicense()
    if (!cloudReady()) throw new Meteor.Error('business-unavailable', BUSINESS_COPY.unavailable)
    const { org } = await teamManager(teamId)
    if (org.business?.source !== 'stripe' || !org.business.customerId) throw new Meteor.Error('business-none', BUSINESS_COPY.none)
    const configuration = Meteor.settings.stripe?.businessPortalConfiguration
    const session = await stripeClient().billingPortal.sessions.create({
      customer: org.business.customerId, return_url: `${Meteor.settings.public.baseUrl}/team`, ...(configuration && { configuration }),
    })
    return { url: session.url }
  },
})

export const BUSINESS_END_FAILED = 'We could not end your team\'s Slatebox Business, so the team was not removed. Try again or write to us.'

// Ends the team's Business at once, without a refund of the current period, when the team is
// removed (organizations.delete), the way removing an account ends Pro. Throws if Stripe cannot be
// reached: nothing is removed.
export async function endBusinessForRemoval(orgId) {
  const org = await Organizations.findOneAsync({ _id: orgId }, { fields: { business: 1 } })
  const business = org?.business
  // endedForRemovalAt: ended by an earlier try that stopped before the team was removed, so ended once, not twice
  if (business?.source !== 'stripe' || !business.subscriptionId || business.endedForRemovalAt || ['canceled', 'incomplete_expired'].includes(business.stripeStatus)) return false
  await stripeClient().subscriptions.cancel(business.subscriptionId, { invoice_now: false, prorate: false }, { idempotencyKey: `business-team-removed:${business.subscriptionId}` })
  await Organizations.updateAsync({ _id: orgId, 'business.subscriptionId': business.subscriptionId }, { $set: { 'business.endedForRemovalAt': new Date() } })
  await Audit.insertAsync({ type: 'business-ended-team-removed', orgId, subscriptionId: business.subscriptionId, created: Date.now() })
  return true
}

/** Kept when a team goes, so Business that is confirmed for it afterwards ends (begunAt: a payment since then goes back). */
export async function noteTeamDeleted(orgId, begunAt) {
  if (!cloudReady()) return
  await Audit.rawCollection().updateOne({ type: TEAM_DELETED, orgId }, { $setOnInsert: { _id: Random.id(), begunAt, created: Date.now() } }, { upsert: true })
}

/** business: what the team held as it went. One that is still paid for is ended now. Never throws. */
export async function endBusinessPaidLate(orgId, business) {
  if (!cloudReady() || business?.source !== 'stripe' || !business.subscriptionId || business.endedForRemovalAt || !HELD_STATUSES.has(business.stripeStatus)) return
  const deps = businessDeps()
  try {
    await syncBusinessSubscription(deps, business.subscriptionId, { orgId })
  } catch (error) {
    // Stripe could not be read, and its next event may be the next renewal: a person is told now
    const sub = { id: business.subscriptionId, status: business.stripeStatus, customer: business.customerId, metadata: { product: 'business', orgId, userId: business.startedBy } }
    await reportUnlinked(deps, { kind: 'business', sub, held: true }).catch(() => {})
    console.error('Business of a deleted team was not ended', orgId, error.message) // eslint-disable-line no-console
  }
}
