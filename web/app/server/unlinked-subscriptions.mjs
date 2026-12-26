// Paid subscriptions Slatebox cannot place: a Pro subscription with no account, a Business
// subscription with no team. No Meteor import (unit-tested in scripts/unlinked-subscriptions.test.mjs);
// the Mongo store and the Admin methods are server/admin/unlinked-meteor.js, the card
// imports/ui/pages/admin/UnlinkedSubscriptions.jsx.
//
// Who is told:
// - a subscription someone is still paying for (held: active, trialing, past due, unpaid) alerts the
//   administrators once a day at most (admin-alerts.mjs keys it by subscription), in plain words, with
//   the ids in the details and a link to Admin › Unlinked subscriptions, where it is cancelled and
//   refunded, or marked handled;
// - one that has ended alerts no one: nobody is charged for it any more (an account or team removed
//   ends its subscription first, and Stripe's webhook for that ending arrives after the removal);
// - our own probes are never alerted: a Stripe TEST-mode subscription whose metadata (or its
//   customer's) says probe '1'. Checkouts started by a probe (?probe=1 traffic kept on the account as
//   firstTouch.probe, a user agent with PROBE_UA_MARK, or a probe .invalid address) carry that mark.
//   A live-mode subscription is always alerted, mark or no mark: real money is never hidden.
import { probeFromHeaders } from '../imports/api/common/growth.mjs'
import { probeAddress } from '../imports/api/common/signin-methods.mjs'

export const UNLINKED_URL = '/admin#unlinked-subscriptions'
export const PROBE_MARK = Object.freeze({ probe: '1' })

const idOf = value => (typeof value === 'string' ? value : value?.id ?? null)

/** Whether the person starting a checkout is one of our own probes. */
export function probeBuyer({ user = null, headers = null } = {}) {
  if (user?.firstTouch?.probe === true) return true
  if (probeAddress(user?.emails?.[0]?.address)) return true
  return probeFromHeaders(headers)
}

/** The metadata a probe's checkout (and its subscription, and a customer made for it) carries. */
export const probeMetadata = probe => (probe ? { ...PROBE_MARK } : {})

/** Whether a subscription is a probe's test-mode one (never in live mode). */
export function probeSubscription(sub) {
  if (sub?.livemode !== false) return false
  return sub?.metadata?.probe === '1' || (typeof sub?.customer === 'object' && sub.customer?.metadata?.probe === '1')
}

const WORDS = Object.freeze({
  pro: { text: 'A paid Slatebox Pro subscription is not linked to any account.', owner: 'account' },
  business: { text: 'A paid Slatebox Business subscription is not linked to any team.', owner: 'team' },
})

/** The alert for an unlinked subscription: plain headline, ids in the details, the Admin link. */
export function unlinkedAlert(kind, sub, customerId = idOf(sub?.customer)) {
  const words = WORDS[kind] || WORDS.pro
  const parts = [
    `Subscription ${sub.id}`,
    customerId ? `customer ${customerId}` : null,
    sub.status ? `status ${sub.status}` : null,
    sub.livemode === false ? 'Stripe test mode' : null,
    sub.metadata?.userId ? `started by account ${sub.metadata.userId}` : null,
    kind === 'business' && sub.metadata?.orgId ? `for team ${sub.metadata.orgId}` : null,
  ].filter(Boolean)
  return {
    key: `unlinked:${kind}:${sub.id}`,
    text: words.text,
    details: `${parts.join(' · ')}. Cancel and refund it, or mark it handled, in Admin › Unlinked subscriptions.`,
    url: UNLINKED_URL,
  }
}

/** What Admin keeps about one: the record deps.noteUnlinked keeps (admin/unlinked-meteor.js). */
export function unlinkedRecord(kind, sub, customerId, now) {
  return {
    _id: `${kind}:${sub.id}`,
    kind,
    subscriptionId: sub.id,
    customerId: customerId ?? null,
    status: sub.status ?? null,
    livemode: sub.livemode !== false,
    startedBy: sub.metadata?.userId ?? null,
    orgId: sub.metadata?.orgId ?? null,
    seenAt: now,
  }
}

/**
 * A subscription Slatebox could not place. deps: { alert(input), noteUnlinked?(record), now() }.
 * held: whether its status is still one someone pays for (pro-billing.mjs HELD_STATUSES).
 * → 'probe' | 'ended' | 'alerted'
 */
export async function reportUnlinked(deps, { kind, sub, customerId = idOf(sub?.customer), held }) {
  if (probeSubscription(sub)) return 'probe'
  if (!held) return 'ended'
  await deps.noteUnlinked?.(unlinkedRecord(kind, sub, customerId, deps.now ? deps.now() : Date.now()))
  await deps.alert(unlinkedAlert(kind, sub, customerId))
  return 'alerted'
}

/** Stripe's dashboard page for a subscription, in the mode it was made in. */
export function stripeSubscriptionUrl(subscriptionId, livemode = true) {
  return `https://dashboard.stripe.com/${livemode ? '' : 'test/'}subscriptions/${encodeURIComponent(subscriptionId)}`
}

/**
 * Admin › Cancel and refund: ends an unlinked subscription at once and refunds its latest paid
 * invoice in full (nobody got what it paid for). Safe to press twice (idempotency keys; a payment
 * already refunded is reported, not an error). deps: { stripe, refundTargetOfInvoice(invoice) }.
 * paidSince (ms): a payment made before it stays, and paidEarlier says so.
 * → { cancelled: boolean, refunded: boolean, alreadyRefunded: boolean, paidEarlier?: true }
 */
export async function cancelUnlinked({ stripe, refundTargetOfInvoice }, subscriptionId, { paidSince = null } = {}) {
  const key = `unlinked:${subscriptionId}`
  const sub = await stripe.subscriptions.retrieve(subscriptionId)
  let cancelled = false
  if (sub.status !== 'canceled' && sub.status !== 'incomplete_expired') {
    await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false }, { idempotencyKey: `${key}:cancel` })
    cancelled = true
  }
  const invoiceId = idOf(sub.latest_invoice)
  const invoice = invoiceId ? await stripe.invoices.retrieve(invoiceId, { expand: ['payments.data.payment.payment_intent'] }) : null
  const target = invoice?.amount_paid > 0 ? refundTargetOfInvoice(invoice) : null
  if (!target) return { cancelled, refunded: false, alreadyRefunded: false }
  // (Stripe counts in whole seconds)
  if (paidSince !== null && !((invoice.status_transitions?.paid_at ?? 0) >= Math.floor(paidSince / 1000))) return { cancelled, refunded: false, alreadyRefunded: false, paidEarlier: true }
  try {
    await stripe.refunds.create({ ...target, metadata: { requestId: key, product: 'unlinked' } }, { idempotencyKey: `${key}:refund` })
    return { cancelled, refunded: true, alreadyRefunded: false }
  } catch (error) {
    if (error?.code === 'charge_already_refunded') return { cancelled, refunded: false, alreadyRefunded: true }
    throw error
  }
}
