// Rate limit for calls made with a token, kept in the database so every app process counts
// the same calls. Two windows per minute: one for the token and one for the account behind
// it (tokens are free to make, so a per-token limit alone is no limit). The tighter one
// answers; the caller sees it in the RateLimit headers and, when refused, in Retry-After.
// A visitor (no token) is counted by address, at a lower rate, and all visitors together (everyVisitor), so
// callers with many addresses cannot read without end. Past everyVisitor an address with few reads that minute
// (fewReads) still gets in, up to everyVisitorMost, so a few busy callers never close public slates to the rest. An agent with a token is never counted by address: a
// vendor's servers call for all of its customers from a few.
// Actions that reach outside addresses (openWorld: an outside agent's server) are also counted per
// account whoever calls (a signed-in page too), at a much lower rate, so Slatebox never becomes a
// relay that floods someone else's server.
import { widerBucket } from '../metering/client-address.mjs'
import { WIDER } from '../address-limit.mjs'
import { noteRefusal } from '../limit-refusals.mjs'

export const RATE_LIMITS = Object.freeze({ perToken: 120, perAccount: 240, perAddress: 60, everyVisitor: 1200, everyVisitorMost: 6000, fewReads: 5, perAccountOpenWorld: 20, windowSeconds: 60 })

// placeOf(bucket) → what a visitor's address is counted under in the database (metering/address-store.mjs: a keyed hash)
export function createRateLimiter({ collection, now = Date.now, limits = RATE_LIMITS, placeOf = (bucket) => bucket }) {
  const windowMs = limits.windowSeconds * 1000
  async function count(id, expiresAt) {
    const doc = await collection.findOneAndUpdate(
      { _id: id },
      { $inc: { count: 1 }, $setOnInsert: { expiresAt } },
      { upsert: true, returnDocument: 'after', includeResultMetadata: false }
    )
    return doc?.count ?? 1
  }
  return {
    limits,
    async take(principal, { openWorld = false } = {}) {
      const at = now()
      const window = Math.floor(at / windowMs)
      const resetAt = (window + 1) * windowMs
      const expiresAt = new Date(resetAt + windowMs)
      const resetSeconds = Math.max(1, Math.ceil((resetAt - at) / 1000))
      if (openWorld && principal.userId) {
        const limit = limits.perAccountOpenWorld ?? RATE_LIMITS.perAccountOpenWorld
        const left = limit - (await count(`open:${principal.userId}:${window}`, expiresAt))
        if (left < 0 || principal.kind !== 'agent') return { allowed: left >= 0, limit, remaining: Math.max(0, left), resetSeconds }
      }
      if (principal.kind === 'visitor') {
        const limit = limits.perAddress ?? RATE_LIMITS.perAddress
        const own = await count(`address:${await placeOf(principal.address)}:${window}`, expiresAt)
        const left = limit - own
        const refused = (by) => {
          noteRefusal(`public reads (${by})`)
          return { allowed: false, limit, remaining: 0, resetSeconds }
        }
        if (left < 0) return refused('address')
        const network = widerBucket(principal.address)
        if (network && (await count(`address:${await placeOf(network)}:${window}`, expiresAt)) > limit * WIDER) return refused('address')
        // counted only when the address itself is let in: one address cannot use up everyone's
        const most = own <= RATE_LIMITS.fewReads ? 'everyVisitorMost' : 'everyVisitor'
        if ((await count(`address:every:${window}`, expiresAt)) > (limits[most] ?? RATE_LIMITS[most])) return refused('everyone')
        return { allowed: true, limit, remaining: left, resetSeconds }
      }
      const [byToken, byAccount] = await Promise.all([
        count(`token:${principal.tokenId}:${window}`, expiresAt),
        count(`account:${principal.userId}:${window}`, expiresAt),
      ])
      const tokenLeft = limits.perToken - byToken
      const accountLeft = limits.perAccount - byAccount
      const tighter = tokenLeft <= accountLeft
        ? { limit: limits.perToken, left: tokenLeft }
        : { limit: limits.perAccount, left: accountLeft }
      return {
        allowed: tighter.left >= 0,
        limit: tighter.limit,
        remaining: Math.max(0, tighter.left),
        resetSeconds: Math.max(1, Math.ceil((resetAt - at) / 1000)),
      }
    },
  }
}

/**
 * A per-person allowance over longer windows (an hour, a day), kept in the same collection so
 * every app process counts the same calls: a feature takes one each time it runs, whoever calls
 * (the page, the person's agents and their personal tokens all count against the one person).
 * windows: [{ count, seconds }]; a count that is not a positive integer is no limit. A refused call
 * is given back, so trying again while refused never pushes the next window further away.
 * → take(key, windows) → { allowed: true } | { allowed: false, limit, seconds, retryAfter }; count(key, seconds); giveBack(key, seconds)
 */
export function createWindowQuota({ collection, now = Date.now }) {
  return {
    async take(key, windows = []) {
      const at = now()
      const taken = []
      let refused = null
      for (const { count, seconds } of windows) {
        if (!Number.isSafeInteger(count) || count <= 0 || !Number.isSafeInteger(seconds) || seconds <= 0) continue
        const ms = seconds * 1000
        const slot = Math.floor(at / ms)
        const resetAt = (slot + 1) * ms
        const id = `quota:${key}:${seconds}:${slot}`
        const doc = await collection.findOneAndUpdate(
          { _id: id },
          { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(resetAt + ms) } },
          { upsert: true, returnDocument: 'after', includeResultMetadata: false }
        )
        taken.push(id)
        if ((doc?.count ?? 1) > count) {
          refused = { limit: count, seconds, retryAfter: Math.max(1, Math.ceil((resetAt - at) / 1000)) }
          break
        }
      }
      if (!refused) return { allowed: true }
      await Promise.all(taken.map((id) => collection.updateOne({ _id: id }, { $inc: { count: -1 } }).catch(() => {})))
      return { allowed: false, ...refused }
    },
    // How many were taken in the window running now (none: 0), for words such as "2 left today".
    async count(key, seconds) {
      const slot = Math.floor(now() / (seconds * 1000))
      const doc = await collection.findOne({ _id: `quota:${key}:${seconds}:${slot}` })
      return Math.max(0, doc?.count || 0)
    },
    // Gives one back in the window running now: a take that a later check refused (a guest's build whose
    // network address had none left), so the person's own count is not spent on nothing.
    async giveBack(key, seconds) {
      const slot = Math.floor(now() / (seconds * 1000))
      await collection.updateOne({ _id: `quota:${key}:${seconds}:${slot}`, count: { $gt: 0 } }, { $inc: { count: -1 } }).catch(() => {})
    },
  }
}
