/* eslint-disable no-console */
import { handleWalletEvent } from './wallet-stripe.mjs'
import { stripeClient, walletIo } from './methods/wallet'
import { handleBilling, handleSetup } from './methods/pro'
import app from './expressApp'
import { StripeEvents } from '../imports/api/common/models'
import { cloudOn } from './cloud-lock-meteor'
import { growthPay, growthTopUp } from './growth/meteor'
import { checkoutProduct, payFunnelStep } from './pay-funnel.mjs'
import { serverUpgradeNow } from './licenses/meteor'

// Slatebox Pro subscriptions, then top-up payments, refunds and disputes, then card changes (setup sessions). The inbound
// body supplies only the event id: the event is read back from this installation's Stripe account
// before anything is used, and Pro's state is read fresh from Stripe (pro-billing.mjs).
app.post('/stripehooks', async (req, res) => {
  // payments run only on Slatebox Cloud by its Cloud key (cloud-lock.mjs): elsewhere there is no
  // payment endpoint, so a self-hosted server never records a Stripe event, whatever its settings
  if (!cloudOn()) return res.status(404).json({ ok: false, error: 'cloud_only' })
  const id = req.body?.id
  if (typeof id !== 'string' || !/^evt_[A-Za-z0-9]+$/.test(id)) {
    return res.status(400).json({ ok: false })
  }
  if (await StripeEvents.findOneAsync({ _id: id }, { fields: { _id: 1 } })) {
    return res.json({ ok: true })
  }
  let client
  let stripeEvent
  try {
    client = stripeClient()
    stripeEvent = await client.events.retrieve(id)
  } catch (err) {
    return res.status(err.statusCode === 404 ? 400 : 503).json({ ok: false })
  }
  const recordOnce = (collection, doc) => collection.rawCollection().updateOne(
    { _id: id }, { $setOnInsert: doc }, { upsert: true }
  )
  try {
    // A paid checkout is read again with its payment (so a later refund knows the charge), and a
    // card change with its setup intent (the new card).
    if (/^checkout\.session\./.test(stripeEvent.type)) {
      stripeEvent = { ...stripeEvent, data: { object: await client.checkout.sessions.retrieve(stripeEvent.data.object.id, { expand: ['payment_intent', 'setup_intent'] }) } }
    }
    // A self-hosted server's own upgrade first (its on-prem license: licenses/server-upgrade.mjs), sold
    // at Business's prices but never Business; then Pro; whatever it does not take (top-ups) goes to
    // the wallet; then card changes.
    const upgrade = serverUpgradeNow()
    const onprem = upgrade ? await upgrade.handleEvent(stripeEvent) : { handled: false }
    const billing = onprem.handled ? onprem : await handleBilling(stripeEvent)
    const wallet = billing.handled ? billing : await handleWalletEvent(stripeEvent, walletIo)
    // a top-up credited to a person's own balance: the growth funnel may count a prompt it followed as converted
    if (wallet.credited) growthTopUp(stripeEvent.data?.object?.metadata?.walletId)
    const result = wallet.handled ? wallet : await handleSetup(stripeEvent)
    // a Checkout session's event keeps what it was for (pro, business, topup, card), so an expired one can be told apart
    const product = /^checkout\.session\./.test(stripeEvent.type) ? checkoutProduct(stripeEvent.data?.object) : null
    const recorded = await recordOnce(StripeEvents, { type: stripeEvent.type, created: stripeEvent.created, handled: result.handled, ...(product && { product }) })
    // the pay funnel: a Pro or Business session paid, or run out unpaid (pay-funnel.mjs), counted only by the delivery
    // that recorded the event, so a retried or concurrent delivery of the same event is never counted twice
    const funnel = recorded?.upsertedCount === 1 ? payFunnelStep(stripeEvent) : null
    if (funnel) growthPay(funnel.userId, funnel.step, funnel.plan, { probe: funnel.probe })
  } catch (err) {
    console.error('Stripe event handling failed', id, err.message)
    return res.status(503).json({ ok: false })
  }
  res.status(200).json({ ok: true })
})
