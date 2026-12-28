// Guests who start from a shared link, counted apart from guests who come from nowhere. MIT, pure.
//
// A guest account is free to make, so one network address may start only a few (metering/limits.mjs: 30 in 10 minutes).
// But a class of 35 opens its teacher's link from the school's one address. So a start that names a link the server
// finds open (a slate, a link with a password, a project's link, a published library item or course) has its own count:
//   - 400 in 10 minutes: ten classes of 35 starting together (350), and some who try twice;
//   - 3,000 in a day: those ten classes in each of eight lessons (2,800), and some over.
// A link proves only that there is something to open: a public slate or course is open to anyone. So these numbers are
// themselves the bound on abuse, and unlike the 30 they are kept in the database, the same for every server. A guest
// brings no more free agent use either: that is counted per address whatever the number of guests (agent-allowance.mjs).
import { widerBucket } from '../metering/client-address.mjs'
import { WIDER } from '../address-limit.mjs'
import { noteRefusal } from '../limit-refusals.mjs'

export const LINK_GUESTS = Object.freeze([{ count: 400, seconds: 600 }, { count: 3000, seconds: 86_400 }])

/**
 * quota: actions/rate-limit.mjs createWindowQuota; hash(bucket) → what the address is kept as (address-store.mjs).
 * → take(bucket) → null, or { retryAfter } (seconds) when this address has started too many. No bucket: not counted.
 */
export function createLinkGuestLimit({ quota, hash, windows = LINK_GUESTS, note = noteRefusal }) {
  return async function take(bucket) {
    if (!bucket) return null
    const network = widerBucket(bucket)
    const key = `link-guests:${await hash(bucket)}`
    const own = await quota.take(key, windows)
    // an IPv6 /48 holds many networks: all of them together get four times one's, as everywhere
    const out = own.allowed && network ? await quota.take(`link-guests:${await hash(network)}`, windows.map((w) => ({ ...w, count: w.count * WIDER }))) : own
    if (out.allowed) return null
    // its neighbors used the network up: none of this one's own count is spent on a refusal
    if (own.allowed) await Promise.all(windows.map((w) => quota.giveBack(key, w.seconds)))
    note('guests from a link')
    return { retryAfter: out.retryAfter }
  }
}

/**
 * Whether what a visitor named opens for someone with no account.
 * deps: slate(id) → what openSlateRole answers with no person, gate(key) → { gate }, project(key), library(id) → found or null,
 * shared(id) → whether that shared link is on and offers a copy
 */
export function createLinkCheck({ slate, gate, project, library, shared = async () => false }) {
  const opens = {
    slate: async (id) => Boolean((await slate(id))?.slate),
    // only a password stands between them and the slate; one past its end date opens nothing
    link: async (id) => (await gate(id))?.gate === 'password',
    project: async (id) => Boolean(await project(id)),
    library: async (id) => Boolean(await library(id)),
    shared: async (id) => (await shared(id)) === true,
  }
  return async (from) => (Object.hasOwn(opens, from?.kind) ? opens[from.kind](from.id) : false)
}
