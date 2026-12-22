// One open payment per purchase (2026-12-21). Session creation is idempotent per attempt (pay-attempt.mjs), so a second
// attempt at the same thing (the page reloaded, another tab, a window that broke) made a second session, and both could be
// charged. Now the last session made for a purchase is remembered, and a new one is made only once Stripe says the last one
// was not charged and no longer can be: Stripe closes (expires) it, which it refuses to do for one that was paid. Anything
// else, Stripe not answering included, is refused with 'pay-open'. Pure: Stripe and the store are passed in.
//
//   a purchase   'pro:<user>', 'topup:<wallet>:<user>', 'business:<team>'
//   store        { take(purchase, token, now) → the row | null while another call has it, keep(purchase, token, { key,
//                at, sessionId }, now) → false when the row was taken over, free(purchase, token), read(purchase) → row | null }
import { payError } from './pay-attempt.mjs'

export const PAY_OPEN = "Your payment may still be going through. We're checking."
const PAY_BUSY = 'Another payment is being opened. Nothing was charged. Try again in a moment.'
// a call that stopped half way gives the purchase up after this long
export const HOLD_MS = 30_000
// a bank payment takes days to clear; the row goes by itself after this
export const KEEP_MS = 14 * 86_400_000

const ENDED = new Set(['canceled', 'incomplete_expired'])
const REFUSED = new Set(['requires_payment_method', 'canceled'])

/** How a session stands: 'open' (not paid, still can be) | 'under-way' | 'paid' | 'none' (not charged, and it never will be). */
export function standing(session) {
  if (!session || session.status === 'expired') return 'none'
  if (session.status !== 'complete') return 'open'
  const { subscription, payment_intent: intent } = session
  if (session.mode === 'subscription') {
    if (!subscription?.status || subscription.status === 'incomplete') return 'under-way'
    return ENDED.has(subscription.status) ? 'none' : 'paid'
  }
  if (session.payment_status !== 'unpaid') return 'paid'
  return REFUSED.has(intent?.status) ? 'none' : 'under-way'
}

async function look(stripe, sessionId) {
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent', 'subscription'] })
    return { session, how: standing(session) }
  } catch (error) {
    if (error?.statusCode === 404 || error?.code === 'resource_missing') return { session: null, how: 'none' }
    throw error
  }
}

/** Closes a session so that it can never be charged, and says how it stands. Stripe decides: a paid one is not closed. */
async function shut(stripe, sessionId) {
  try {
    return { session: await stripe.checkout.sessions.expire(sessionId), how: 'none' }
  } catch {
    return look(stripe, sessionId)
  }
}

/** Whether the session is closed now, for good. */
export const closeSession = async (stripe, sessionId) => (await shut(stripe, sessionId)).how === 'none'

const openError = (sessionId) => Object.assign(payError('pay-open', PAY_OPEN), { details: { sessionId } })

/**
 * Makes a purchase's session, when no other one of its can be charged. key: the attempt's idempotency key; the same one again
 * is the same session. make(at): makes it; at is when the attempt was first made, so that a later call sends the processor
 * the same words under the same key. finished(session): a paid one that is over and done, so another may be bought (a top-up in the balance).
 */
export async function onePayment({ stripe, store, now = Date.now, newToken, wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms) }) }, { purchase, key, finished = async () => false, make }) {
  const token = newToken()
  let row = await store.take(purchase, token, now())
  // another call for the same purchase (a double click, a second tab): its turn first
  for (let i = 0; !row && i < 40; i += 1) {
    await wait(200)
    row = await store.take(purchase, token, now())
  }
  if (!row) throw payError('pay-busy', PAY_BUSY)
  let kept = false
  let at = now()
  try {
    if (row.sessionId) {
      const same = row.key === key
      if (same) at = row.at ?? at
      let last
      try {
        last = same ? await look(stripe, row.sessionId) : await shut(stripe, row.sessionId)
      } catch {
        throw openError(row.sessionId)
      }
      const over = last.how === 'none' || (same && last.how === 'open') || (last.how === 'paid' && await finished(last.session))
      if (!over) throw openError(row.sessionId)
    }
    const answer = await make(at)
    kept = await store.keep(purchase, token, { key, at, sessionId: answer.sessionId }, now())
    if (!kept) {
      // too slow: another call took the purchase over, so this session must never be paid
      await stripe.checkout.sessions.expire(answer.sessionId)
      throw payError('pay-busy', PAY_BUSY)
    }
    return answer
  } finally {
    if (!kept) await store.free(purchase, token)
  }
}

/**
 * What a confirm method answers while its payment is not on the account: 'uncharged' (nothing was charged and nothing can be)
 * or 'pending'. close: the person waits to pay again, so one still open is closed first; only the purchase's own session.
 */
export async function pendingStatus({ stripe, store }, { purchase, session, close = false }) {
  let how = session.status === 'complete' ? (await look(stripe, session.id)).how : standing(session)
  if (how === 'open' && close && (await store.read(purchase))?.sessionId === session.id) how = (await shut(stripe, session.id)).how
  return how === 'none' ? 'uncharged' : 'pending'
}

/** The rows in Mongo. rows() → the raw collection, its index made on first use. */
export function mongoOpenPayments(rows) {
  let ready = null
  const collection = async () => {
    ready ||= rows().createIndex({ endsAt: 1 }, { expireAfterSeconds: 0 }).catch(() => { ready = null })
    await ready
    return rows()
  }
  const endsAt = (now) => new Date(now + KEEP_MS)
  return {
    async take(purchase, token, now) {
      try {
        const result = await (await collection()).findOneAndUpdate(
          { _id: purchase, $or: [{ hold: null }, { holdAt: { $lt: now - HOLD_MS } }] },
          { $set: { hold: token, holdAt: now, endsAt: endsAt(now) } },
          { upsert: true, returnDocument: 'after', includeResultMetadata: false },
        )
        // older drivers wrap the document in { value }
        return result && Object.hasOwn(result, 'ok') && Object.hasOwn(result, 'value') ? result.value : result
      } catch (error) {
        if (error?.code === 11000) return null
        throw error
      }
    },
    async keep(purchase, token, { key, at, sessionId }, now) {
      const result = await (await collection()).updateOne({ _id: purchase, hold: token }, { $set: { key, at, sessionId, endsAt: endsAt(now) }, $unset: { hold: '', holdAt: '' } })
      return result.matchedCount === 1
    },
    free: async (purchase, token) => { await (await collection()).updateOne({ _id: purchase, hold: token }, { $unset: { hold: '', holdAt: '' } }) },
    read: async (purchase) => (await collection()).findOne({ _id: purchase }),
  }
}
