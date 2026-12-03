// The pay funnel's server side (imports/api/common/growth.mjs PAY_STEPS): what a Checkout session the processor
// tells us about was for, and which funnel step it is. Pure: stripeHooks.js records the product beside the event id
// (stripeEvents), and hands the step to the growth funnel (growthPay), which counts it once a day per account.
//
// A session is made as soon as the pay sheet opens a payable pane (sheet-machine.mjs: open → preparing → the server's
// pro.checkout / business.checkout / wallet.createTopUp / pro.cardSession), and again for each change of interval or
// amount. Each runs out unpaid ~31 minutes later (expires_at), so checkout.session.expired mostly means "the sheet was
// opened, or its interval changed, and nobody paid": it is not a failed payment. A session our own probe or audit walk
// made carries metadata probe '1' (unlinked-subscriptions.mjs probeMetadata): its steps are marked, never counted.

const PLANS = new Set(['pro', 'business'])

/** What a Checkout session was for: 'pro' | 'business' | 'topup' | 'card' | null (none of ours). Reads metadata only. */
export function checkoutProduct(session) {
  const meta = session?.metadata || {}
  if (PLANS.has(meta.product)) return meta.product
  if (typeof meta.walletId === 'string' && meta.walletId) return 'topup'
  if (meta.purpose === 'pro-card') return 'card'
  return null
}

const COMPLETED = new Set(['checkout.session.completed', 'checkout.session.async_payment_succeeded'])
const PAID = new Set(['paid', 'no_payment_required'])

/**
 * The funnel step a processor event is, for Pro and Business: → { userId, step, plan, probe } | null. Completed only once the
 * session is complete and paid (an async method still processing is paid at its async_payment_succeeded); expired
 * when it ran out unpaid.
 * userId: the buyer the session names (metadata.userId, set by our own checkout params).
 */
export function payFunnelStep(event) {
  const session = event?.data?.object
  const plan = checkoutProduct(session)
  const userId = session?.metadata?.userId
  if (!PLANS.has(plan) || typeof userId !== 'string' || !userId) return null
  const probe = session?.metadata?.probe === '1'
  if (COMPLETED.has(event.type) && session.status === 'complete' && PAID.has(session.payment_status)) return { userId, step: 'checkout-completed', plan, probe }
  if (event.type === 'checkout.session.expired') return { userId, step: 'checkout-expired', plan, probe }
  return null
}
