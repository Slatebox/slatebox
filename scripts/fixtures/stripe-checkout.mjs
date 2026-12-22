// Stripe Checkout as far as "one charge per purchase" needs it, in memory (test support; no network, no key): sessions made
// once per idempotency key, closed (expired) only while they are open, and charged only while they are open.
const fail = (message, more) => Object.assign(new Error(message), more)

export function standInCheckout() {
  const sessions = new Map()
  const keys = new Map()
  const calls = { create: 0, expire: 0, retrieve: 0 }
  const charges = []
  const world = { sessions, calls, charges, down: false, onCreate: null }
  const up = () => { if (world.down) throw fail('connect ETIMEDOUT', { type: 'StripeConnectionError' }) }
  const get = (id) => sessions.get(id) || (() => { throw fail(`No such checkout.session: ${id}`, { statusCode: 404, code: 'resource_missing' }) })()
  world.stripe = { checkout: { sessions: {
    async create(params, { idempotencyKey } = {}) {
      up()
      if (world.onCreate) await world.onCreate()
      const said = JSON.stringify(params)
      const before = keys.get(idempotencyKey)
      if (before) {
        if (before.said !== said) throw fail('Keys for idempotent requests can only be used with the same parameters.', { type: 'StripeIdempotencyError' })
        return { ...before.answer }
      }
      calls.create += 1
      const id = `cs_test_${sessions.size + 1}`
      const session = { id, client_secret: `${id}_secret`, mode: params.mode, metadata: params.metadata, client_reference_id: params.client_reference_id, status: 'open', payment_status: 'unpaid', payment_intent: null, subscription: null }
      sessions.set(id, session)
      keys.set(idempotencyKey, { said, answer: { ...session } })
      return { ...session }
    },
    async retrieve(id) { up(); calls.retrieve += 1; return structuredClone(get(id)) },
    async expire(id) {
      up()
      calls.expire += 1
      const session = get(id)
      if (session.status !== 'open') throw fail('Only Checkout Sessions with a status in ["open"] can be expired.', { statusCode: 400 })
      session.status = 'expired'
      return structuredClone(session)
    },
  } } }
  /** The person's card, sent. how: 'paid', or 'processing' (a bank payment that clears later). */
  world.charge = (id, how = 'paid') => {
    const session = get(id)
    if (session.status !== 'open') throw fail('This Checkout Session has expired.')
    charges.push(id)
    session.status = 'complete'
    session.payment_status = how === 'paid' ? 'paid' : 'unpaid'
    if (session.mode === 'subscription') session.subscription = { id: `sub_${id}`, status: how === 'paid' ? 'active' : 'incomplete', metadata: session.metadata }
    else session.payment_intent = { id: `pi_${id}`, status: how === 'paid' ? 'succeeded' : 'processing' }
    return structuredClone(session)
  }
  return world
}

/** The openPayments rows with the same one-write rules as server/open-payments.mjs mongoOpenPayments. */
export function memoryOpenPayments(holdMs = 30_000) {
  const rows = new Map()
  return {
    rows,
    async take(purchase, token, now) {
      const row = rows.get(purchase) || {}
      if (row.hold && row.holdAt >= now - holdMs) return null
      rows.set(purchase, { ...row, hold: token, holdAt: now })
      return { ...rows.get(purchase) }
    },
    async keep(purchase, token, { key, at, sessionId }) {
      if (rows.get(purchase)?.hold !== token) return false
      rows.set(purchase, { key, at, sessionId })
      return true
    },
    async free(purchase, token) { const row = rows.get(purchase); if (row?.hold === token) rows.set(purchase, { key: row.key, at: row.at, sessionId: row.sessionId }) },
    read: async (purchase) => rows.get(purchase) || null,
  }
}
