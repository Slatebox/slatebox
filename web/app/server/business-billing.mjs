// Slatebox Business bought in the app: a team owner or admin pays for the whole team, per member,
// monthly or yearly. Pure apart from the injected Stripe client and store; the Meteor glue is
// server/methods/business.js.
//
// Nothing about the price is written here. The two Stripe prices are named in settings
// (settings.payments.business.monthly / .yearly, price ids made by the owner in Stripe), and the
// amount people see in the sheet is the one Stripe returns for them. Without both ids Business is
// not on sale in the app and people talk to us (business/catalog.mjs BUSINESS_CONTACT_URL).
//
// organizations.business is written from the subscription, read fresh from Stripe, the same way
// users.pro is (pro-billing.mjs): a webhook only records state, so a retried or late event never
// grants twice, and a write from an older read never replaces a newer one. A membership written by
// staff for a contract (no source, or source 'contract') is never overwritten while it runs.
//
// Payments run only on Slatebox Cloud by its signed Cloud key (server/cloud-lock.mjs): the Meteor
// glue never builds a Stripe client elsewhere, so nothing here runs on a self-hosted server.
import { randomUUID } from 'node:crypto'
import { HELD_STATUSES, PRO_GRACE_MS, chargePaidAnInvoice, proActive, refundTargetOfInvoice } from './pro-billing.mjs'
import { educationActive } from '../imports/api/education/entitlement.mjs'
import { isStaffMode } from '../imports/api/education/staff-mode.mjs'
import { SHEET_INTEGRATION, attemptPart, checkUi, checkoutMinute, sessionAnswer, sessionUi } from './pay-attempt.mjs'
import { cancelUnlinked, probeMetadata, reportUnlinked } from './unlinked-subscriptions.mjs'
import { isMemberOf } from './teams/memberships.mjs'
import { businessActive } from '../imports/api/business/membership.mjs'
import { BUSINESS_PRICES } from '../imports/api/business/catalog.mjs'

export const BUSINESS_INTERVALS = Object.freeze(['month', 'year'])
const SETTING_OF = Object.freeze({ month: 'monthly', year: 'yearly' })
const PRICE_ID = /^price_[A-Za-z0-9_]+$/
const LIVE_STATUSES = new Set(['active', 'trialing'])
export const BUSINESS_CHECKOUT_MINUTES = 30

export const BUSINESS_COPY = Object.freeze({
  notOnSale: 'Slatebox Business is not sold in the app on this server. Talk to us about Business.',
  unavailable: 'Slatebox Business is not available on this server.',
  noTeam: 'Make a team first, then get Slatebox Business for it.',
  notAdmin: 'Only an owner or admin of the team can get or change Slatebox Business.',
  already: 'Your team already has Slatebox Business. Manage it on the team page.',
  contract: 'Your team has Slatebox Business through an agreement with us. Write to us to change it.',
  none: 'Your team has no Slatebox Business to manage here.',
  notYours: 'This payment is not for your team.',
  ended: 'The team this was for has been deleted, and Slatebox Business has ended with it.',
  endedRefunded: 'The team this was for has been deleted, so Slatebox Business has ended and the payment goes back to your card.',
  invalid: 'This payment link is not valid.',
  priceProblem: 'Slatebox Business cannot be bought just now. Try again later.',
})

const idOf = value => (typeof value === 'string' ? value : value?.id ?? null)
const ms = seconds => (Number.isFinite(seconds) ? seconds * 1000 : null)

/** The configured price ids: { month, year } (each a price_ id or null). */
export function businessPriceIds(settings) {
  const named = settings?.payments?.business || {}
  return Object.fromEntries(BUSINESS_INTERVALS.map(interval => {
    const id = named[SETTING_OF[interval]]
    return [interval, typeof id === 'string' && PRICE_ID.test(id.trim()) ? id.trim() : null]
  }))
}

/** On sale in the app: both prices named in settings. Otherwise "Talk to us" as before. */
export function businessOnSale(settings) {
  const ids = businessPriceIds(settings)
  return Boolean(ids.month && ids.year)
}

/**
 * A Stripe price as read, checked against what it must be for Business: recurring at the interval,
 * per member (licensed, per unit, a unit amount), active. The amount itself is whatever Stripe
 * says: it is shown in the sheet as read. → problem string | null
 */
export function checkBusinessPrice(price, interval) {
  if (!price) return 'missing'
  if (price.active === false) return 'inactive'
  if (price.type && price.type !== 'recurring') return 'not recurring'
  if (price.recurring?.interval !== interval || (price.recurring?.interval_count ?? 1) !== 1) return 'interval'
  if (price.recurring?.usage_type && price.recurring.usage_type !== 'licensed') return 'usage'
  if (price.billing_scheme && price.billing_scheme !== 'per_unit') return 'scheme'
  if (!Number.isInteger(price.unit_amount) || price.unit_amount <= 0) return 'amount'
  if (typeof price.currency !== 'string' || !price.currency) return 'currency'
  return null
}

/**
 * Whether Stripe's price differs from the figure the pricing page states (catalog.mjs
 * BUSINESS_PRICES): the server alerts so the page is brought in line. It never changes what is
 * shown or charged: that is Stripe's amount.
 */
export function pricingPageDiffers(price, interval) {
  const stated = BUSINESS_PRICES.find(p => p.interval === interval)
  if (!stated || !price) return false
  return price.currency !== 'usd' || price.unit_amount !== stated.unitAmountPerSeat
}

/** What the sheet shows for a price: the amount per member, read from Stripe. */
export const offerOfPrice = (price, interval) => ({ interval, unitAmount: price.unit_amount, currency: price.currency })

/**
 * Whether a team member has joined: an invitation creates the account at once (team-invitations.mjs),
 * with no password, an unconfirmed address and no sign-in. A member who confirmed the address (the
 * enrollment link does), set a password or has signed in has accepted. A disabled account (turned off
 * over SCIM, server/scim) is no member to pay for.
 */
export function acceptedMember(user) {
  if (!user || user.isAnonymous === true || user.isDisabled === true || !user.emails?.[0]?.address) return false
  if (user.emails[0].verified === true) return true
  if (user.services?.password?.bcrypt || user.services?.password?.argon2) return true
  return Array.isArray(user.services?.resume?.loginTokens) && user.services.resume.loginTokens.length > 0
}

/**
 * Whether a member's own Slatebox Pro is being moved into this team's Business (moveBuyerPro): the
 * buyer chose "End my Pro now" at checkout, and the move for that same Pro subscription has started.
 */
const movingIntoTeam = (user, orgId) => {
  const move = user?.pro?.moveToBusiness
  return Boolean(orgId && move && move.orgId === orgId && move.proSubscriptionId && move.proSubscriptionId === user.pro.subscriptionId)
}

/**
 * Whether the team pays a seat for this member: one who has joined (acceptedMember), unless their
 * own Slatebox Pro is live. Their Pro already pays for their agent and calls, and the team's pool
 * leaves them out while it runs (metering/pool.mjs teamPool), so a seat would buy them nothing:
 * no double billing. A member whose Pro is being moved into this team is a seat from then on.
 * A verified teacher or staff member (free Slatebox Pro for education) is no seat either, and a student account
 * (Slatebox Classes) is never a seat. Staff educator mode (staff-mode.mjs) changes no team's bill: still a seat.
 */
export function billableMember(user, { orgId = null, now = Date.now() } = {}) {
  if (!acceptedMember(user)) return false
  // a student account (Slatebox Classes) is never a seat: a school is never billed for its students
  if (user.classroom?.student === true) return false
  if (movingIntoTeam(user, orgId)) return true
  // Slatebox staff's educator mode (source 'staff') is a preview, never a reason to stop paying a seat
  return !proActive(user.pro, now) && !(educationActive(user.education, now) && !isStaffMode(user.education))
}

/**
 * The people a team pays for: members who have joined, with an account of their own, and without
 * a live Pro of their own (billableMember). Guests are never counted, nor invitations not yet
 * accepted (the team page says so); at least 1. include: a member counted whatever their Pro (the
 * buyer at checkout who chose to end their Pro: they are a seat once it ends, moments later).
 */
export function billableMembers(users, { orgId = null, now = Date.now(), include = null } = {}) {
  const counted = (users || []).filter(u => billableMember(u, { orgId, now }) || (include && u?._id === include && acceptedMember(u)))
  return Math.max(1, counted.length)
}

// The Mongo fields billableMember reads (methods/business.js countMembers).
export const MEMBER_FIELDS = Object.freeze({
  isAnonymous: 1, isDisabled: 1, emails: 1, 'classroom.student': 1, 'services.password.bcrypt': 1, 'services.password.argon2': 1, 'services.resume.loginTokens.when': 1,
  'pro.status': 1, 'pro.hold': 1, 'pro.currentPeriodEnd': 1, 'pro.subscriptionId': 1, 'pro.moveToBusiness.orgId': 1, 'pro.moveToBusiness.proSubscriptionId': 1,
  'education.status': 1, 'education.expiresAt': 1, 'education.source': 1,
})

/** Whether this person may buy or change Business for their team: its owner, or an admin of it. */
// admin: a team owner's or admin's right has one rule (server/common/team-person.js managesTeam)
export const mayManageBusiness = ({ user, admin }) => Boolean(user?.orgId && admin === true)

/** Where a team stands: 'none' | 'contract' (written by staff, running) | 'stripe' (bought here, held). */
export function businessSource(org, now = Date.now()) {
  const business = org?.business
  if (!business || typeof business !== 'object') return 'none'
  if (business.source === 'stripe') return HELD_STATUSES.has(business.stripeStatus) ? 'stripe' : 'none'
  return businessActive(org, now) ? 'contract' : 'none'
}

// The idempotency key: per team, interval, member count, mode and attempt (the sheet's UUID).
// A checkout that also ends the buyer's Pro is keyed apart (its metadata differs).
export const businessCheckoutKey = (orgId, interval, members, now, { ui = 'hosted', attemptId, endPro = null } = {}) =>
  `business:${orgId}:${interval}:${members}:${checkUi(ui)}:${attemptPart(attemptId, now)}${endPro ? ':end-pro' : ''}`

/**
 * The Checkout Session for Business: the team's members at the price per member, paid from the
 * first day, tax added by Stripe Tax where applicable. The team (orgId) is in the metadata of the
 * session and of the subscription, so the webhook finds the team without the browser.
 *
 * endPro: the buyer's own Pro subscription id (users.pro.subscriptionId, read by the server, never
 * from the browser), when they chose to end their Pro with this purchase: once Business is on, the
 * webhook ends that Pro and puts its unused time on the team's account (moveBuyerPro). The team keeps
 * its own customer: the buyer's personal Pro customer is never the team's, so no team admin ever
 * sees the buyer's own card or receipts.
 */
export function businessCheckoutParams({ orgId, userId, email, customerId = null, priceId, members, baseUrl, ui = 'hosted', endPro = null, probe = false, now = Date.now() }) {
  // probe: our own probe's checkout (unlinked-subscriptions.mjs), so its test-mode subscription never
  // alerts once the probe removes its team
  const metadata = { product: 'business', orgId, userId, ...(endPro && { endPro }), ...probeMetadata(probe) }
  const buyer = customerId ? { customer: customerId, customer_update: { address: 'auto', name: 'auto' } } : { customer_email: email }
  const back = `${baseUrl}/team?business={CHECKOUT_SESSION_ID}`
  return {
    ...(checkUi(ui) === 'elements' && { ui_mode: 'elements' }),
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: members }],
    ...buyer,
    client_reference_id: orgId,
    metadata,
    subscription_data: { metadata: { ...metadata } },
    payment_method_collection: 'always',
    automatic_tax: { enabled: true },
    billing_address_collection: 'auto',
    expires_at: checkoutMinute(now) * 60 + (BUSINESS_CHECKOUT_MINUTES + 1) * 60,
    ...(ui === 'elements'
      ? { return_url: back, integration_identifier: SHEET_INTEGRATION }
      : { success_url: back, cancel_url: `${baseUrl}/team` }),
  }
}

/** Makes the Business session. → { ui:'elements', clientSecret, sessionId } | { ui:'hosted', url, sessionId } */
export async function startBusinessCheckout({ stripe }, { orgId, userId, email, customerId = null, price, interval, members, baseUrl, ui = 'hosted', attemptId, inApp, endPro = null, probe = false, now = Date.now() }) {
  const mode = sessionUi(ui, inApp)
  const key = businessCheckoutKey(orgId, interval, members, now, { ui: mode, attemptId, endPro })
  const params = businessCheckoutParams({ orgId, userId, email, customerId, priceId: price.id, members, baseUrl, ui: mode, endPro, probe, now })
  return sessionAnswer(mode, await stripe.checkout.sessions.create(params, { idempotencyKey: key }))
}

// A team moved in from a self-hosted server pays for everyone moving before the move starts
// (licenses/server-upgrade.mjs): the seats bought stay the floor for this long while the moved people
// accept their invitations, so the member count below does not cut them the minute the payment lands.
export const MOVE_HOLD_DAYS = 14

/** The seats a moved team's subscription keeps as a floor (moveSeats until moveHoldUntil), else 0. */
export function moveSeatFloor(sub, now = Date.now()) {
  const seats = Number.parseInt(sub?.metadata?.moveSeats, 10)
  const until = Number.parseInt(sub?.metadata?.moveHoldUntil, 10)
  if (!Number.isInteger(seats) || seats < 1 || !Number.isInteger(until) || until * 1000 <= now) return 0
  return Math.min(seats, 10_000)
}

/**
 * Whether a subscription is Business: its metadata says so, or one of its prices is a configured
 * Business price. The one-click upgrade of a self-hosted server (metadata product 'onprem', sold at the same
 * prices) is never Business: it is an on-prem license (licenses/server-upgrade.mjs).
 */
export function isBusinessSubscription(sub, priceIds = {}) {
  if (sub?.metadata?.product === 'onprem') return false
  if (sub?.metadata?.product === 'business') return true
  const ids = new Set(Object.values(priceIds).filter(Boolean))
  return (sub?.items?.data || []).some(item => ids.has(idOf(item.price)))
}

/**
 * organizations.business, written from the subscription as just read. status 'active' while Stripe
 * says active or trialing, until the period end plus the same grace Pro has (a renewal webhook can
 * arrive a little late); 'past_due' while a payment is retried; 'ended' after.
 */
export function businessFromSubscription(sub, fetchedAt) {
  const item = sub.items?.data?.[0] || {}
  const currentPeriodEnd = ms(sub.current_period_end ?? item.current_period_end)
  let status = 'ended'
  if (LIVE_STATUSES.has(sub.status)) status = 'active'
  else if (sub.status === 'past_due' || sub.status === 'unpaid') status = 'past_due'
  return {
    status,
    source: 'stripe',
    until: status === 'active' && Number.isFinite(currentPeriodEnd) ? currentPeriodEnd + PRO_GRACE_MS : null,
    stripeStatus: sub.status,
    subscriptionId: sub.id,
    customerId: idOf(sub.customer),
    itemId: item.id ?? null,
    priceId: idOf(item.price),
    interval: item.price?.recurring?.interval ?? null,
    members: Number.isInteger(item.quantity) ? item.quantity : null,
    currentPeriodEnd,
    cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end),
    endedAt: ms(sub.ended_at) ?? null,
    created: ms(sub.created),
    startedBy: sub.metadata?.userId ?? null,
    fetchedAt,
  }
}

/**
 * Whether a read of Stripe taken at fetchedAt may be written over what the team holds: never over a
 * running staff-written contract, never over a newer read. The Mongo store applies the same rule in
 * its update filter (methods/business.js writeBusiness).
 */
export function mayWriteBusiness(stored, fetchedAt, now = Date.now()) {
  if (!stored || typeof stored !== 'object') return true
  if (stored.source !== 'stripe') return !businessActive({ business: stored }, now)
  return !Number.isFinite(stored.fetchedAt) || stored.fetchedAt < fetchedAt
}

/**
 * The price-mismatch alert, at most once per price, amount and window (a day by default), so a
 * difference left for a while does not alert on every price read.
 * → (key: string) => boolean  true when this one may alert now
 */
export function alertOnce({ now = () => Date.now(), windowMs = 86_400_000 } = {}) {
  const sent = new Map()
  return key => {
    const at = now()
    const last = sent.get(key)
    if (last !== undefined && at - last < windowMs) return false
    sent.set(key, at)
    return true
  }
}

/** What the team page and its agents see about the team's Business, or null. */
export function businessSummary(org, now = Date.now()) {
  const business = org?.business
  const source = businessSource(org, now)
  if (source === 'none') return business?.source === 'stripe' ? { active: false, source: 'stripe', status: business.status } : null
  if (source === 'contract') return { active: true, source: 'contract', until: business.until ?? null }
  const iso = value => (Number.isFinite(value) ? new Date(value).toISOString() : null)
  const active = businessActive(org, now)
  return {
    active,
    source: 'stripe',
    status: business.status,
    interval: business.interval ?? null,
    members: business.members ?? null,
    renewsOn: active && !business.cancelAtPeriodEnd ? iso(business.currentPeriodEnd) : null,
    endsOn: active && business.cancelAtPeriodEnd ? iso(business.currentPeriodEnd) : null,
    cancelAtPeriodEnd: Boolean(business.cancelAtPeriodEnd),
    pastDue: business.status === 'past_due',
  }
}

/**
 * deps: { stripe, store, alert(text), now(), priceIds: { month, year }, changeId?() }
 * store: { findOrg({ orgId, subscriptionId, customerId }) → { _id, business } | null,
 *          writeBusiness(orgId, fields, fetchedAt, { over? }) → { written: boolean, previous: business | null }
 *            (mayWriteBusiness as one atomic update, or over the subscription named `over`, one just
 *            cancelled as a duplicate; previous: what the team held just before),
 *          countMembers(orgId) → number (billableMembers), audit(entry),
 *          teamDeleted?(orgId) → when this server began to delete that team, or null }
 */
// fetchedAt is when the read of Stripe STARTED (as in pro-billing.mjs syncSubscription).
export async function syncBusinessSubscription(deps, subscriptionId, { orgId = null, sub: given = null, fetchedAt: givenAt = null } = {}) {
  const { stripe, store, alert, now } = deps
  if (given && givenAt == null) throw new Error('syncBusinessSubscription: pass fetchedAt (taken before the read) with sub')
  const fetchedAt = given ? givenAt : now()
  const sub = given || await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] })
  if (!isBusinessSubscription(sub, deps.priceIds)) return { kind: null }
  const customerId = idOf(sub.customer)
  const org = await store.findOrg({ orgId: sub.metadata?.orgId || orgId, subscriptionId: sub.id, customerId })
  if (!org) {
    // of a team that this server has deleted: ended at once, so nobody pays on for it (business of a deleted team, below)
    const begunAt = HELD_STATUSES.has(sub.status) && sub.metadata?.orgId ? await store.teamDeleted?.(sub.metadata.orgId) : null
    const ended = begunAt ? await endOfDeletedTeam(deps, sub, begunAt).catch(() => null) : null
    if (ended) return { kind: 'business', handled: true, org: null, unlinked: ended }
    // unlinked-subscriptions.mjs: a held one alerts (once a day, plain words, Admin link); an ended
    // one or a probe's test-mode one does not
    const unlinked = await reportUnlinked(deps, { kind: 'business', sub, customerId, held: HELD_STATUSES.has(sub.status) })
    return { kind: 'business', handled: true, org: null, unlinked }
  }
  const stored = org.business
  if (stored?.source === 'stripe' && stored.subscriptionId && stored.subscriptionId !== sub.id) {
    // an older subscription that has ended never replaces the one the team holds
    if (!HELD_STATUSES.has(sub.status)) return { kind: 'business', handled: true, ignored: 'ended' }
    // two held at once (two admins paid in a race): the later one is cancelled at once and refunded
    const duplicate = await settleDuplicate(deps, org._id, sub, stored.subscriptionId)
    if (duplicate) return { kind: 'business', handled: true, duplicate }
  }
  if (stored && stored.source !== 'stripe' && businessActive(org, now()) && HELD_STATUSES.has(sub.status)) {
    // staff wrote a contract for this team: it stays; the paid subscription is looked at by hand
    await alert(`A Slatebox Business subscription was paid for a team with a contract: ${sub.id} (team ${org._id}). The contract stays; refund or cancel the subscription by hand.`)
    return { kind: 'business', handled: true, ignored: 'contract' }
  }
  const { written, previous } = await store.writeBusiness(org._id, businessFromSubscription(sub, fetchedAt), fetchedAt)
  // The race the read above cannot see: two first webhooks for two subscriptions both found the
  // team empty. Whichever write comes second sees the other one (previous, or the team as it now
  // stands when its own write was refused) and settles it at once: the older stays, the newer is
  // cancelled and refunded.
  const other = written ? previous : (await store.findOrg({ orgId: org._id }))?.business
  if (other?.source === 'stripe' && other.subscriptionId && other.subscriptionId !== sub.id && HELD_STATUSES.has(sub.status) && HELD_STATUSES.has(other.stripeStatus)) {
    const duplicate = await settleDuplicate(deps, org._id, sub, other.subscriptionId)
    if (duplicate) return { kind: 'business', handled: true, duplicate }
  }
  if (!written) {
    // refused for a reason other than a newer read of this same subscription (a contract that is
    // still running, or a store that could not match the team): a paid team without Business must
    // never go unnoticed
    const newer = other?.source === 'stripe' && other.subscriptionId === sub.id && Number.isFinite(other.fetchedAt) && other.fetchedAt >= fetchedAt
    if (!newer && HELD_STATUSES.has(sub.status)) {
      await alert(`A paid Slatebox Business subscription could not be recorded on its team: ${sub.id} (team ${org._id}, team holds ${other?.source || 'nothing'}${other?.status ? ' ' + other.status : ''}). Look at it by hand: the team is charged without Business.`)
    }
  }
  return { kind: 'business', handled: true, org: org._id, written, sub }
}

// Business of a team this server deleted. Read from Stripe again first: the deletion itself may have ended it meanwhile, and
// then nothing is left to do. A payment made since the deletion began goes back; an earlier one may have been used, so a
// person decides about it. → 'ended' | 'ended-with-team' | 'alerted'
async function endOfDeletedTeam(deps, { id }, begunAt) {
  const { stripe, store } = deps
  const sub = await stripe.subscriptions.retrieve(id, { expand: ['items.data.price'] })
  if (!HELD_STATUSES.has(sub.status)) return 'ended'
  const { refunded, alreadyRefunded, paidEarlier } = await cancelUnlinked({ stripe, refundTargetOfInvoice }, id, { paidSince: begunAt.getTime() })
  await store.audit({ type: 'business-ended-team-deleted', orgId: sub.metadata.orgId, subscriptionId: id, refunded: refunded || alreadyRefunded })
  if (!paidEarlier) return 'ended-with-team'
  return reportUnlinked(deps, { kind: 'business', sub: { ...sub, status: 'canceled' }, held: true })
}

// Two held subscriptions for one team: the older stays and is (re)written, the newer is cancelled
// and refunded. → the cancelled subscription's id, or null when the other one is not held.
async function settleDuplicate(deps, orgId, sub, otherId) {
  const { stripe, store, now } = deps
  const other = await stripe.subscriptions.retrieve(otherId, { expand: ['items.data.price'] }).catch(() => null)
  if (!other || !HELD_STATUSES.has(other.status)) return null
  const [keep, drop] = (other.created ?? 0) <= (sub.created ?? 0) ? [other, sub] : [sub, other]
  await cancelDuplicate(deps, drop, orgId)
  const at = now()
  const kept = await stripe.subscriptions.retrieve(keep.id, { expand: ['items.data.price'] })
  // over: the cancelled one may be replaced whatever its read time (two reads in the same ms tie)
  await store.writeBusiness(orgId, businessFromSubscription(kept, at), at, { over: drop.id })
  return drop.id
}

async function cancelDuplicate({ stripe, store, alert }, sub, orgId) {
  const key = 'business-duplicate:' + sub.id
  if (sub.status !== 'canceled') {
    await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false }, { idempotencyKey: key + ':cancel' })
  }
  const invoiceId = idOf(sub.latest_invoice)
  const invoice = invoiceId ? await stripe.invoices.retrieve(invoiceId, { expand: ['payments.data.payment.payment_intent'] }) : null
  const target = invoice?.amount_paid > 0 ? refundTargetOfInvoice(invoice) : null
  if (target) await stripe.refunds.create({ ...target, metadata: { requestId: key, product: 'business' } }, { idempotencyKey: key })
  await store.audit({ type: 'business-duplicate-cancelled', orgId, subscriptionId: sub.id })
  await alert(`A second Slatebox Business subscription was canceled and refunded: ${sub.id} (team ${orgId}).`)
}

/**
 * How a quantity change is charged. Monthly: prorated on the next invoice (create_prorations).
 * Yearly: members added are invoiced at once for the rest of the year (always_invoice), so a team
 * does not add people in month two and pay for them only at the yearly renewal; members removed
 * become a prorated credit on the next invoice (create_prorations), never a refund.
 */
export const prorationFor = (interval, from, to) => (interval === 'year' && to > from ? 'always_invoice' : 'create_prorations')

/**
 * Keeps the subscription's quantity equal to the team's members: a member who joins or leaves
 * changes the quantity (prorationFor). Runs from the webhook (every Business event, and
 * invoice.upcoming before a renewal), after an invite is accepted, after a removal, and on the
 * server's periodic check. The quantity compared is the one Stripe has now (read here, or the
 * subscription the webhook just read), not the one last recorded, so a change made while a webhook
 * is on its way is never missed or doubled. Each change has its own id in the idempotency key: a
 * change back and forth (3 → 4 → 3 → 4) is never taken for a replay.
 * → { changed: boolean, from?, to? }
 */
// recordedFirst: compare with the recorded count first and read Stripe only when it differs (a
// sign-in, which happens often; the periodic check and the webhook always compare with Stripe).
export async function matchBusinessMembers(deps, orgId, { sub: given = null, recordedFirst = false } = {}) {
  const { stripe, store } = deps
  const org = await store.findOrg({ orgId })
  const business = org?.business
  if (!business || business.source !== 'stripe' || !business.subscriptionId || !business.itemId) return { changed: false }
  // an ended subscription is not changed; a cancelled one keeps its quantity to the end
  if (!LIVE_STATUSES.has(business.stripeStatus) && business.stripeStatus !== 'past_due') return { changed: false }
  let to = await store.countMembers(orgId)
  if (!Number.isInteger(to) || to < 1) return { changed: false }
  if (recordedFirst && to === business.members) return { changed: false }
  const sub = given?.id === business.subscriptionId ? given : await stripe.subscriptions.retrieve(business.subscriptionId, { expand: ['items.data.price'] })
  if (!LIVE_STATUSES.has(sub.status) && sub.status !== 'past_due') return { changed: false }
  const item = (sub.items?.data || []).find(i => i.id === business.itemId) || sub.items?.data?.[0]
  const from = Number.isInteger(item?.quantity) ? item.quantity : business.members
  // a team just moved in keeps the seats it paid for while its people accept (moveSeatFloor)
  to = Math.max(to, moveSeatFloor(sub, deps.now ? deps.now() : Date.now()))
  if (!item?.id || to === from) return { changed: false }
  const interval = item.price?.recurring?.interval ?? business.interval
  const changeId = deps.changeId ? deps.changeId() : randomUUID()
  await stripe.subscriptions.update(business.subscriptionId, {
    items: [{ id: item.id, quantity: to }],
    proration_behavior: prorationFor(interval, from, to),
  }, { idempotencyKey: `business-members:${business.subscriptionId}:${from}:${to}:${changeId}` })
  await store.audit({ type: 'business-members-changed', orgId, subscriptionId: business.subscriptionId, from, to })
  return { changed: true, from, to }
}

/** "Stop renewing" (renew false) and "Keep Business" (renew true), for the team's own subscription. */
export async function setBusinessRenewal(deps, { org, renew, attemptId = null }) {
  const { stripe } = deps
  const business = org?.business
  if (business?.source !== 'stripe' || !business.subscriptionId || !HELD_STATUSES.has(business.stripeStatus)) {
    throw Object.assign(new Error(BUSINESS_COPY.none), { error: 'business-none', reason: BUSINESS_COPY.none })
  }
  const fetchedAt = deps.now()
  const key = `business-renewal:${business.subscriptionId}:${renew ? 'keep' : 'stop'}:${attemptPart(attemptId, fetchedAt)}`
  const sub = await stripe.subscriptions.update(business.subscriptionId, { cancel_at_period_end: !renew }, { idempotencyKey: key })
  await deps.store.writeBusiness(org._id, businessFromSubscription(sub, fetchedAt), fetchedAt)
  await deps.store.audit({ type: renew ? 'business-renewal-kept' : 'business-renewal-stopped', orgId: org._id, subscriptionId: business.subscriptionId })
  return { cancelAtPeriodEnd: Boolean(sub.cancel_at_period_end) }
}

// ---------- Pro → Business: the buyer's own Pro ends, its unused time goes to the team ----------

// A move left half done (a crash between the steps) may be taken over after this long.
export const MOVE_STALE_MS = 5 * 60_000

/**
 * What the buyer's live Pro has left, before tax, if it ended now: Stripe's own preview of the
 * cancellation with proration (never our sums). 0 for a trial, a payment problem or a dispute hold:
 * nothing unused was paid for. → { creditCents, currency }
 */
export async function proCreditPreview({ stripe }, pro) {
  if (!pro?.subscriptionId || !pro.customerId || pro.hold || pro.status !== 'active') return { creditCents: 0, currency: 'usd' }
  const invoice = await stripe.invoices.createPreview({
    customer: pro.customerId,
    subscription: pro.subscriptionId,
    subscription_details: { cancel_now: true, proration_behavior: 'create_prorations' },
  })
  return { creditCents: unusedCredit(invoice), currency: invoice?.currency || 'usd' }
}

/** The credit in a cancellation preview: the amount below zero before tax, else 0. */
export function unusedCredit(invoice) {
  if (!invoice) return 0
  const lines = (invoice.lines?.data || []).reduce((sum, line) => sum + (Number.isInteger(line?.amount) ? line.amount : 0), 0)
  const net = Number.isInteger(invoice.total_excluding_tax) ? invoice.total_excluding_tax : (Number.isInteger(invoice.subtotal) ? invoice.subtotal : lines)
  return net < 0 ? -net : 0
}

/**
 * The buyer chose "End my Pro now" (metadata.endPro) and the team's Business is on: their Pro ends
 * at once without a refund to the card, and its unused time (Stripe's preview, before tax) becomes a
 * credit on the TEAM's customer, which comes off the team's next Business payment. The two
 * customers stay apart. Safe to run again (the webhook retries, the return page's confirm): the
 * move is claimed on the person's account first (pro.moveToBusiness), the cancel and the credit
 * have idempotency keys, and a credit already on the team's account is never added twice.
 *
 * deps.proMove: { findUser(userId) → { _id, orgId, isOrgOwner, teams, pro } | null,
 *                 claim(userId, proSubscriptionId, record, { staleBefore }) → boolean (atomic: only one runs),
 *                 finish(userId, proSubscriptionId, fields) , syncPro(subscriptionId, userId) }
 * → { moved: boolean, reason?, creditCents? }
 */
export async function moveBuyerPro(deps, sub) {
  const { stripe, store, alert, now, proMove } = deps
  const proSubscriptionId = sub?.metadata?.endPro
  const userId = sub?.metadata?.userId
  const orgId = sub?.metadata?.orgId
  if (!proMove || !proSubscriptionId || !userId || !orgId) return { moved: false, reason: 'none' }
  if (!LIVE_STATUSES.has(sub.status)) return { moved: false, reason: 'business-not-on' }
  const user = await proMove.findUser(userId)
  const pro = user?.pro
  const record = pro?.moveToBusiness
  const resumed = record?.proSubscriptionId === proSubscriptionId && record.businessSubscriptionId === sub.id
  if (resumed && record.state === 'done') return { moved: false, reason: 'done' }
  // the Pro named at checkout must still be the person's own
  if (!pro || pro.subscriptionId !== proSubscriptionId) {
    await store.audit({ type: 'pro-move-skipped', reason: 'not-current', orgId, userId, subscriptionId: sub.id, proSubscriptionId })
    return { moved: false, reason: 'not-current' }
  }
  let move = record
  if (!resumed) {
    // the buyer must still be in the team (whichever of their teams they are switched to): one who left or was removed before Business came on keeps
    // their Pro, and its unused time never goes to a team they are not in (a move already started
    // is finished: its Pro has ended)
    if (!isMemberOf(user, orgId)) {
      await store.audit({ type: 'pro-move-skipped', reason: 'not-in-team', orgId, userId, subscriptionId: sub.id, proSubscriptionId })
      return { moved: false, reason: 'not-in-team' }
    }
    const proSub = await stripe.subscriptions.retrieve(proSubscriptionId)
    if (!proSub || idOf(proSub.customer) !== pro.customerId || !LIVE_STATUSES.has(proSub.status)) {
      await store.audit({ type: 'pro-move-skipped', reason: 'pro-not-live', orgId, userId, subscriptionId: sub.id, proSubscriptionId })
      return { moved: false, reason: 'pro-not-live' }
    }
    // a pending switch at renewal (pro-manage.mjs) is let go first: the preview and the end are of the subscription as it runs
    const scheduleId = idOf(proSub.schedule)
    if (scheduleId) await stripe.subscriptionSchedules.release(scheduleId, {}, { idempotencyKey: `release:${scheduleId}` })
    const { creditCents, currency } = await proCreditPreview(deps, { ...pro, status: proSub.status })
    move = { orgId, businessSubscriptionId: sub.id, proSubscriptionId, teamCustomerId: idOf(sub.customer), creditCents, currency, state: 'moving', at: now() }
  } else {
    move = { ...record, at: now() }
  }
  if (!await proMove.claim(userId, proSubscriptionId, move, { staleBefore: now() - MOVE_STALE_MS })) {
    // another server is moving it right now: the webhook is retried later and finds it done
    throw Object.assign(new Error('The Pro move is running elsewhere.'), { retry: true })
  }
  try {
    const current = await stripe.subscriptions.retrieve(proSubscriptionId)
    if (current?.status !== 'canceled') {
      await stripe.subscriptions.cancel(proSubscriptionId, { invoice_now: false, prorate: false }, { idempotencyKey: `pro-to-business:${proSubscriptionId}:cancel` })
    }
    if (move.creditCents > 0) {
      const listed = await stripe.customers.listBalanceTransactions(move.teamCustomerId, { limit: 100 })
      const already = (listed?.data || []).some(t => t?.metadata?.proSubscriptionId === proSubscriptionId)
      if (!already) {
        await stripe.customers.createBalanceTransaction(move.teamCustomerId, {
          amount: -move.creditCents,
          currency: move.currency,
          description: 'Unused Slatebox Pro time',
          metadata: { product: 'business', reason: 'pro-moved-to-business', orgId, userId, proSubscriptionId, businessSubscriptionId: sub.id },
        }, { idempotencyKey: `pro-to-business:${proSubscriptionId}:credit` })
      }
    }
    await proMove.finish(userId, proSubscriptionId, { state: 'done', doneAt: now() })
  } catch (error) {
    // let the next try take over at once (the webhook is retried), and tell a person
    await proMove.finish(userId, proSubscriptionId, { state: 'moving', at: 0 }).catch(() => {})
    await alert(`Moving a Slatebox Pro into Business stopped part way: Pro ${proSubscriptionId} (account ${userId}), team ${orgId}, credit ${move.creditCents} ${move.currency}. It is tried again with the next webhook; look at it by hand if this repeats. (${error.message})`)
    throw error
  }
  await store.audit({ type: 'pro-moved-to-business', orgId, userId, subscriptionId: sub.id, proSubscriptionId, creditCents: move.creditCents, currency: move.currency })
  // users.pro shows the end at once (the Pro webhook does the same, in any order)
  await Promise.resolve(proMove.syncPro?.(proSubscriptionId, userId)).catch(() => {})
  return { moved: true, creditCents: move.creditCents }
}

/**
 * After a Business subscription was read and written: the buyer's Pro move (once the team holds
 * this subscription and it is on), then the member count. The webhook and the return page's
 * confirm both run it.
 */
export async function afterBusinessSync(deps, out) {
  if (!out?.org) return
  if (out.sub?.metadata?.endPro && LIVE_STATUSES.has(out.sub.status)) {
    const team = await deps.store.findOrg({ orgId: out.org })
    if (team?.business?.subscriptionId === out.sub.id) await moveBuyerPro(deps, out.sub)
  }
  await matchBusinessMembers(deps, out.org, { sub: out.sub })
}

/**
 * When a team's Business ends: any credit still on the team's account (unused Pro time moved in, a
 * member removed from a yearly plan) is not lost silently. A person is told, to refund it by hand.
 * → the credit in cents (0 when none)
 */
export async function leftoverCredit({ stripe, alert }, { customerId, orgId }) {
  if (!customerId || !stripe.customers?.retrieve) return 0
  const customer = await stripe.customers.retrieve(customerId).catch(() => null)
  const credit = Number.isInteger(customer?.balance) && customer.balance < 0 ? -customer.balance : 0
  if (credit > 0) await alert(`Slatebox Business ended for team ${orgId}, and its account still holds a credit of ${credit} ${customer.currency || 'usd'} (${customerId}). Refund it by hand.`)
  return credit
}

const subscriptionOfInvoice = invoice => idOf(invoice?.subscription) ?? idOf(invoice?.parent?.subscription_details?.subscription)

// Whether an invoice says by itself that it is Business: the subscription's metadata Stripe copies
// onto it, or a line at a configured Business price.
function invoiceSaysBusiness(invoice, priceIds = {}) {
  const meta = invoice?.parent?.subscription_details?.metadata || invoice?.subscription_details?.metadata
  if (meta?.product === 'onprem') return false
  if (meta?.product === 'business') return true
  const ids = new Set(Object.values(priceIds).filter(Boolean))
  return (invoice?.lines?.data || []).some(line => ids.has(idOf(line?.price)) || ids.has(idOf(line?.pricing?.price_details?.price)))
}

/**
 * One Stripe event, before Pro's handler: → { handled: true } for Business, { handled: false }
 * otherwise (Pro, top-ups and cards go on as before).
 */
export async function handleBusinessEvent(event, deps) {
  const { stripe, store, alert } = deps
  const object = event?.data?.object || {}
  const type = event?.type || ''
  if (type === 'checkout.session.completed' || type === 'checkout.session.async_payment_succeeded') {
    if (object.mode !== 'subscription' || !object.subscription || object.metadata?.product !== 'business') return { handled: false }
    const out = await syncBusinessSubscription(deps, idOf(object.subscription), { orgId: object.metadata?.orgId || object.client_reference_id })
    await afterBusinessSync(deps, out)
    return { handled: true }
  }
  if (type === 'charge.refunded' || type === 'charge.dispute.created' || type === 'charge.dispute.closed') {
    const charge = type === 'charge.refunded' ? object : (object.charge ? await stripe.charges.retrieve(idOf(object.charge)) : null)
    const customerId = idOf(charge?.customer)
    const org = customerId ? await store.findOrg({ customerId }) : null
    if (!org || org.business?.source !== 'stripe') return { handled: false }
    if (!await chargePaidAnInvoice(stripe, charge)) return { handled: false }
    await store.audit({ type: `business-${type.replace(/\./g, '-')}`, orgId: org._id, chargeId: charge.id })
    await alert(`A Slatebox Business payment had ${type === 'charge.refunded' ? 'a refund' : `a card dispute (${object.status || 'opened'})`} in Stripe: ${charge.id} (team ${org._id}). Business stays as it is until the subscription changes.`)
    return { handled: true }
  }
  let subscriptionId = null
  if (/^customer\.subscription\./.test(type)) subscriptionId = object.id
  else if (/^invoice\./.test(type)) subscriptionId = subscriptionOfInvoice(object)
  else return { handled: false }
  if (!subscriptionId) return { handled: false }
  // the metadata on the event's own object saves a read for anything that is clearly not Business
  if (/^customer\.subscription\./.test(type) && !isBusinessSubscription(object, deps.priceIds)) return { handled: false }
  const fetchedAt = deps.now()
  let sub
  try {
    sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] })
  } catch (error) {
    // Business's lookup never holds up Pro: an invoice that does not say it is Business goes on
    // to Pro's handler, which reads the subscription itself. A Business event is retried by Stripe.
    if (/^invoice\./.test(type) && !invoiceSaysBusiness(object, deps.priceIds)) return { handled: false }
    throw error
  }
  if (!isBusinessSubscription(sub, deps.priceIds)) return { handled: false, sub, fetchedAt }
  const out = await syncBusinessSubscription(deps, subscriptionId, { sub, fetchedAt })
  await afterBusinessSync(deps, out)
  if (out.org && type === 'customer.subscription.deleted') await leftoverCredit(deps, { customerId: idOf(sub.customer), orgId: out.org })
  return { handled: true }
}

/**
 * Sign-ins on Slatebox Cloud and the member count (round-2 review: every sign-in used to read every
 * member of the team). A sign-in can only add a member to the bill (an invitation accepted), so for
 * a team billed through Stripe the count is checked at most once per windowMs, trailing: the first
 * sign-in in a quiet window checks at once, later ones in the window share one check at its end, so
 * no join is missed and a busy team costs one count per window. Teams not billed through Stripe
 * are never counted on sign-in (the caller checks billedThroughStripe first).
 * → (orgId) => void   run(orgId) does the count; setTimer(fn, ms) and now() are injected.
 */
export function signInRecounter({ run, setTimer, now = () => Date.now(), windowMs = 10 * 60_000 }) {
  const teams = new Map()
  return (orgId) => {
    if (!orgId) return
    const team = teams.get(orgId) || { last: -Infinity, waiting: false }
    teams.set(orgId, team)
    if (team.waiting) return
    team.waiting = true
    setTimer(() => {
      team.waiting = false
      team.last = now()
      run(orgId)
    }, Math.max(0, team.last + windowMs - now()))
  }
}

/** Whether a team's Business is billed through Stripe and still running there (the sign-in check reads only this). */
export const billedThroughStripe = (org) => org?.business?.source === 'stripe' && HELD_STATUSES.has(org.business.stripeStatus)
