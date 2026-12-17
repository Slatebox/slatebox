// Slatebox Cloud's side of the self-hosted server's one-click upgrade (owner, 2026-12-16). A paired
// server (Slatebox Cloud Connect: every request signed by the server's own key) asks Cloud for an
// in-app payment; the self-hosted server holds no Stripe keys and no card ever touches it. MIT, runs
// without Meteor (scripts/server-upgrade.test.mjs); the routes are enterprise/server/connect-hub
// (routes.mjs), the Meteor glue server/licenses/meteor.js.
//
// Two purchases, both at the Slatebox Business prices in settings.payments.business (the amount shown
// and charged is Stripe's: nothing here names one):
//   server  "Upgrade this server": seats = the server's billable people, as the server counts them.
//           The paid subscription (metadata product 'onprem') becomes an on-prem license: kind
//           'on-prem', seats, term, bound to the server's verified address, signed with Slatebox
//           LLC's key (enterprise-license.mjs signLicense), recorded with source 'purchase'. The
//           server fetches it (confirm, then license() for renewals) and checks it offline.
//   move    "Move your team": Business seats for everyone moving (metadata product 'business', the
//           paired Cloud team as orgId), so Business itself (business-billing.mjs) holds it. The
//           server starts its move only once confirm() says the session is paid. The seats bought
//           are a floor for MOVE_HOLD_DAYS (moveSeatFloor) while the moved people accept their
//           invitations, so Business's member count does not cut them the minute the payment lands.
// Seat changes later (seats()) prorate through Stripe. Every answer is UpgradeError with words.
import { HELD_STATUSES } from '../pro-billing.mjs'
import { SHEET_INTEGRATION, attemptPart, checkoutMinute, isAttemptId } from '../pay-attempt.mjs'
import { BUSINESS_INTERVALS, MOVE_HOLD_DAYS, businessPriceIds, checkBusinessPrice, moveSeatFloor, offerOfPrice, prorationFor } from '../business-billing.mjs'
import { hostOf } from '../enterprise-license.mjs'
import { businessActive } from '../../imports/api/business/membership.mjs'

export { MOVE_HOLD_DAYS, moveSeatFloor }
export const UPGRADE_KINDS = Object.freeze(['server', 'move'])
export const UPGRADE_PRODUCT = Object.freeze({ server: 'onprem', move: 'business' })
export const MAX_SEATS = 10_000
export const UPGRADE_CHECKOUT_MINUTES = 30
const DAY = 86_400_000
const SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]+$/
const idOf = (value) => (typeof value === 'string' ? value : value?.id ?? null)
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10)

export const UPGRADE_WORDS = Object.freeze({
  notOnSale: 'Slatebox Cloud cannot take this payment just now. Nothing was charged.',
  kind: 'Ask for a server upgrade or a team move.',
  interval: 'Pick monthly or yearly.',
  seats: `The number of people must be between 1 and ${MAX_SEATS}.`,
  attempt: 'This payment cannot be started. Close it and try again.',
  session: 'This payment is not one this server started.',
  notYours: 'This payment is for another server.',
  noLicense: 'This server has no paid upgrade yet.',
  covered: 'Your team on Slatebox Cloud already has Slatebox Business.',
  already: 'This server is already upgraded. Its number of people is kept in step each day.',
})

export class UpgradeError extends Error {
  constructor(status, code, message) {
    super(message)
    this.status = status
    this.code = code
  }
}

/** What the server asks for, checked: { kind, interval, seats, attemptId }. */
export function cleanUpgradeAsk(body) {
  const kind = body?.kind
  if (!UPGRADE_KINDS.includes(kind)) throw new UpgradeError(400, 'invalid_request', UPGRADE_WORDS.kind)
  const interval = body?.interval
  if (!BUSINESS_INTERVALS.includes(interval)) throw new UpgradeError(400, 'invalid_request', UPGRADE_WORDS.interval)
  const seats = body?.seats
  if (!Number.isInteger(seats) || seats < 1 || seats > MAX_SEATS) throw new UpgradeError(400, 'invalid_request', UPGRADE_WORDS.seats)
  const attemptId = body?.attemptId
  if (!isAttemptId(attemptId)) throw new UpgradeError(400, 'invalid_request', UPGRADE_WORDS.attempt)
  return { kind, interval, seats, attemptId }
}

/** The idempotency key: per server, purchase, interval, seats and attempt (the sheet's UUID). */
export const upgradeCheckoutKey = ({ installId, kind, interval, seats, attemptId, now }) => `upgrade:${installId}:${kind}:${interval}:${seats}:${attemptPart(attemptId, now)}`

/**
 * The Checkout Session (ui_mode 'elements': the payment fields drawn in the server's own sheet).
 * install: the paired server's row (connect-hub installs.mjs): _id, orgId, origin (verified when paired).
 */
export function upgradeCheckoutParams({ kind, install, priceId, seats, email = null, userId = null, now = Date.now() }) {
  const host = hostOf(install.origin)
  const common = { orgId: install.orgId, installId: install._id, ...(userId && { userId }) }
  const metadata = kind === 'server'
    ? { product: UPGRADE_PRODUCT.server, ...common, host, seats: String(seats) }
    : { product: UPGRADE_PRODUCT.move, ...common, fromInstall: install._id, moveSeats: String(seats), moveHoldUntil: String(Math.floor((now + MOVE_HOLD_DAYS * DAY) / 1000)) }
  return {
    ui_mode: 'elements',
    mode: 'subscription',
    line_items: [{ price: priceId, quantity: seats }],
    ...(email && { customer_email: email }),
    client_reference_id: kind === 'server' ? install._id : install.orgId,
    metadata,
    subscription_data: { metadata: { ...metadata } },
    payment_method_collection: 'always',
    automatic_tax: { enabled: true },
    billing_address_collection: 'auto',
    expires_at: checkoutMinute(now) * 60 + (UPGRADE_CHECKOUT_MINUTES + 1) * 60,
    return_url: `${install.origin}/?upgrade={CHECKOUT_SESSION_ID}`,
    integration_identifier: SHEET_INTEGRATION,
  }
}

/** Whether a Stripe object says it is a server upgrade (its own metadata, or its subscription's copied onto an invoice). */
export function saysServerUpgrade(object) {
  const meta = object?.metadata?.product ? object.metadata : (object?.parent?.subscription_details?.metadata || object?.subscription_details?.metadata)
  return meta?.product === UPGRADE_PRODUCT.server
}

/**
 * The on-prem license a paid server subscription is worth, or null when it is not one or not held.
 * The key covers the paid period; enterprise-license.mjs adds its grace after, so a late renewal is
 * never an outage.
 */
export function licensePayloadFromSubscription(sub, { licensee = 'Slatebox server', now = Date.now() } = {}) {
  if (sub?.metadata?.product !== UPGRADE_PRODUCT.server || !HELD_STATUSES.has(sub.status)) return null
  const item = sub.items?.data?.[0] || {}
  const periodEnd = (sub.current_period_end ?? item.current_period_end) * 1000
  const host = sub.metadata.host
  if (!Number.isFinite(periodEnd) || !host) return null
  const seats = Number.isInteger(item.quantity) ? item.quantity : Number.parseInt(sub.metadata.seats, 10)
  return {
    id: `onprem_${sub.id}`,
    licensee: String(licensee).slice(0, 120),
    kind: 'on-prem',
    seats: Number.isInteger(seats) && seats > 0 ? seats : 1,
    term: item.price?.recurring?.interval === 'year' ? 'year' : 'month',
    issuedAt: ymd(now),
    expiresAt: ymd(Math.max(now, periodEnd - 1)),
    hosts: [host],
    install: sub.metadata.installId || null,
  }
}

/**
 * @param {object} deps
 * @param {object} deps.stripe        Cloud's Stripe client
 * @param {{ findOne, find, updateOne }} deps.licenses   the enterpriseLicenses collection (raw)
 * @param {(payload: object) => Promise<string>} deps.sign   signs a key with Slatebox LLC's key
 * @param {() => object} deps.settings   server settings (settings.payments.business)
 * @param {() => string|null} deps.publishableKey   Cloud's Stripe publishable key (public by design)
 * @param {(orgId: string) => Promise<{ email?: string|null, userId?: string|null, name?: string, business?: object|null }>} deps.teamOf
 * @param {(subscriptionId: string, orgId: string) => Promise<void>} [deps.syncBusiness]   Business's own sync, for a move
 */
export function createServerUpgrade({ stripe, licenses, sign, settings, publishableKey, teamOf, syncBusiness = async () => {}, audit = () => {}, now = Date.now }) {
  const auditRow = (entry) => Promise.resolve(audit({ ...entry, at: new Date(now()) })).catch(() => {})
  const onSale = () => {
    const ids = businessPriceIds(settings())
    return ids.month && ids.year && publishableKey() ? ids : null
  }

  async function priceFor(interval) {
    const ids = onSale()
    if (!ids) throw new UpgradeError(503, 'not_on_sale', UPGRADE_WORDS.notOnSale)
    const price = await stripe.prices.retrieve(ids[interval]).catch(() => null)
    if (checkBusinessPrice(price, interval)) throw new UpgradeError(503, 'not_on_sale', UPGRADE_WORDS.notOnSale)
    return price
  }

  /** What the server's sheet shows before a payment: Stripe's amounts, per person. */
  async function prices() {
    return { prices: await Promise.all(BUSINESS_INTERVALS.map(async (interval) => offerOfPrice(await priceFor(interval), interval))) }
  }

  /** A checkout for this server. → { clientSecret, sessionId, publishableKey, offer } | { covered: true } */
  async function checkout(install, body) {
    const ask = cleanUpgradeAsk(body)
    const team = await teamOf(install.orgId)
    // A move into a team that already has Business needs no second payment.
    if (ask.kind === 'move' && team?.business && businessActive({ business: team.business }, now())) return { covered: true, message: UPGRADE_WORDS.covered }
    // A server that already has a live upgrade is never sold a second subscription (two tabs, a stale sheet).
    if (ask.kind === 'server') {
      const held = await current(install)
      if (held && HELD_STATUSES.has(held.status)) throw new UpgradeError(409, 'already_upgraded', UPGRADE_WORDS.already)
    }
    const price = await priceFor(ask.interval)
    const params = upgradeCheckoutParams({ kind: ask.kind, install, priceId: price.id, seats: ask.seats, email: team?.email || null, userId: team?.userId || null, now: now() })
    const session = await stripe.checkout.sessions.create(params, { idempotencyKey: upgradeCheckoutKey({ installId: install._id, ...ask, now: now() }) })
    await auditRow({ type: 'server-upgrade-checkout', installId: install._id, orgId: install.orgId, kind: ask.kind, seats: ask.seats, interval: ask.interval })
    return { clientSecret: session.client_secret, sessionId: session.id, publishableKey: publishableKey(), offer: { ...offerOfPrice(price, ask.interval), seats: ask.seats } }
  }

  const shown = (row) => (row ? { key: row.key, licenseId: row._id, seats: row.seats, term: row.term, expiresAt: row.expiresAt, status: row.status } : null)

  /** The license row for a server subscription, written from Stripe as just read (never from an older read). */
  async function sync(subscriptionId, { sub: given = null } = {}) {
    const fetchedAt = now()
    const sub = given || (await stripe.subscriptions.retrieve(subscriptionId, { expand: ['items.data.price'] }))
    if (sub?.metadata?.product !== UPGRADE_PRODUCT.server) return null
    const _id = `onprem_${sub.id}`
    const existing = await licenses.findOne({ _id })
    const team = await teamOf(sub.metadata.orgId).catch(() => null)
    const payload = licensePayloadFromSubscription(sub, { licensee: team?.name || team?.email || 'Slatebox server', now: now() })
    let fields
    if (payload) {
      // the same seats and period keep the key already issued (no new key on every event)
      const same = existing?.key && existing.seats === payload.seats && existing.expiresAt === payload.expiresAt && existing.term === payload.term && !existing.revokedAt
      fields = {
        key: same ? existing.key : await sign(payload),
        seats: payload.seats,
        term: payload.term,
        hosts: payload.hosts,
        issuedAt: same ? existing.issuedAt : payload.issuedAt,
        expiresAt: payload.expiresAt,
        revokedAt: null,
      }
    } else fields = { revokedAt: existing?.revokedAt || new Date(now()) }
    const row = {
      ...fields,
      kind: 'on-prem',
      source: 'purchase',
      userId: sub.metadata.userId || null,
      orgId: sub.metadata.orgId || null,
      installId: sub.metadata.installId || null,
      subscriptionId: sub.id,
      status: sub.status,
      fetchedAt,
    }
    try {
      await licenses.updateOne({ _id, $or: [{ fetchedAt: { $lte: fetchedAt } }, { fetchedAt: { $exists: false } }] }, { $set: row, $setOnInsert: { createdAt: new Date(now()) } }, { upsert: true })
    } catch (error) {
      // a newer read was written first: it stands
      if (error?.code !== 11000) throw error
    }
    if (!existing || existing.seats !== row.seats || Boolean(existing.revokedAt) !== Boolean(row.revokedAt))
      await auditRow({ type: row.revokedAt ? 'server-license-ended' : 'server-license-issued', licenseId: _id, installId: row.installId, orgId: row.orgId, seats: row.seats })
    return licenses.findOne({ _id })
  }

  async function ownSession(install, sessionId) {
    if (typeof sessionId !== 'string' || !SESSION_ID.test(sessionId)) throw new UpgradeError(400, 'invalid_request', UPGRADE_WORDS.session)
    const session = await stripe.checkout.sessions.retrieve(sessionId).catch(() => null)
    if (!session) throw new UpgradeError(404, 'not_found', UPGRADE_WORDS.session)
    const meta = session.metadata || {}
    if (meta.installId !== install._id) throw new UpgradeError(403, 'not_yours', UPGRADE_WORDS.notYours)
    return session
  }

  /**
   * After the sheet's payment: whether Stripe says it is paid. Never the browser's word. A paid server
   * upgrade answers its license key; a paid move answers paid, and the server starts the move.
   * → { paid: false, status } | { paid: true, kind: 'server', license } | { paid: true, kind: 'move', seats }
   */
  async function confirm(install, body) {
    const session = await ownSession(install, body?.sessionId)
    const paid = session.status === 'complete' && ['paid', 'no_payment_required'].includes(session.payment_status) && Boolean(session.subscription)
    if (!paid) return { paid: false, status: session.status || 'open' }
    const subscriptionId = idOf(session.subscription)
    if (session.metadata.product === UPGRADE_PRODUCT.server) return { paid: true, kind: 'server', license: shown(await sync(subscriptionId)) }
    await syncBusiness(subscriptionId, session.metadata.orgId)
    return { paid: true, kind: 'move', seats: Number.parseInt(session.metadata.moveSeats, 10) || null }
  }

  async function current(install) {
    const rows = await licenses.find({ installId: install._id, source: 'purchase', kind: 'on-prem', revokedAt: null }).toArray()
    return rows.filter((row) => row.key).sort((a, b) => String(b.expiresAt).localeCompare(String(a.expiresAt)))[0] || null
  }

  /** This server's current license (its renewals land here): → { license } with null when none. */
  async function license(install) {
    return { license: shown(await current(install)) }
  }

  /** New seat count for this server's upgrade (people added or removed): prorated by Stripe. */
  async function seats(install, body) {
    const to = body?.seats
    if (!Number.isInteger(to) || to < 1 || to > MAX_SEATS) throw new UpgradeError(400, 'invalid_request', UPGRADE_WORDS.seats)
    const row = await current(install)
    if (!row?.subscriptionId) throw new UpgradeError(404, 'not_found', UPGRADE_WORDS.noLicense)
    const sub = await stripe.subscriptions.retrieve(row.subscriptionId, { expand: ['items.data.price'] })
    const item = sub.items?.data?.[0]
    if (!item?.id || !HELD_STATUSES.has(sub.status)) throw new UpgradeError(409, 'not_found', UPGRADE_WORDS.noLicense)
    if (item.quantity !== to) {
      const interval = item.price?.recurring?.interval || row.term
      await stripe.subscriptions.update(sub.id, { items: [{ id: item.id, quantity: to }], proration_behavior: prorationFor(interval, item.quantity, to) }, { idempotencyKey: `upgrade-seats:${sub.id}:${item.quantity}:${to}:${checkoutMinute(now())}` })
    }
    return { license: shown(await sync(sub.id)) }
  }

  /** One Stripe event: → { handled: true } for a server upgrade, { handled: false } otherwise (Business, Pro, top-ups go on). */
  async function handleEvent(event) {
    const object = event?.data?.object || {}
    const type = event?.type || ''
    let subscriptionId = null
    if (/^checkout\.session\./.test(type)) subscriptionId = object.mode === 'subscription' && saysServerUpgrade(object) ? idOf(object.subscription) : null
    else if (/^customer\.subscription\./.test(type)) subscriptionId = saysServerUpgrade(object) ? object.id : null
    else if (/^invoice\./.test(type)) subscriptionId = saysServerUpgrade(object) ? idOf(object.subscription) ?? idOf(object.parent?.subscription_details?.subscription) : null
    if (!subscriptionId) return { handled: false }
    await sync(subscriptionId)
    return { handled: true }
  }

  return { onSale: () => Boolean(onSale()), prices, checkout, confirm, license, seats, sync, handleEvent }
}
