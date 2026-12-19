// How many requests one caller may make to a route in a window, and how many everyone may make together,
// counted in memory per server process. The caller is found by metering/client-address.mjs, the one reader
// of addresses. MIT, pure (scripts/request-address.test.mjs).
//
// The two parts answer different things. perAddress is fairness: one address can be a whole school, an
// office, or a vendor whose servers call for all of its customers, so it fits those. everyone is
// protection: the work one process does for a route, however many addresses ask. A request refused by its
// own address never counts toward everyone, so one caller cannot use up the rest's share.
import { requestBucket } from './metering/client-address.mjs'

const MAX_KEYS = 20_000

/** → take(key) → { ok: true } | { ok: false, by: 'address' | 'everyone', retryAfter (seconds) } */
export function createAddressLimit({ perAddress, everyone = Infinity, windowMs = 60_000, now = Date.now, maxKeys = MAX_KEYS }) {
  const seen = new Map()
  let all = { start: -Infinity, count: 0 }
  const refuse = (by, start, at) => ({ ok: false, by, retryAfter: Math.max(1, Math.ceil((start + windowMs - at) / 1000)) })
  return function take(key) {
    const at = now()
    let row = seen.get(key)
    if (!row || at - row.start >= windowMs) {
      // oldest first: windows start in the order they were set, so a flood of keys only ever drops the oldest
      seen.delete(key)
      row = { start: at, count: 0 }
      seen.set(key, row)
      while (seen.size > maxKeys) seen.delete(seen.keys().next().value)
    }
    if (row.count >= perAddress) return refuse('address', row.start, at)
    if (at - all.start >= windowMs) all = { start: at, count: 0 }
    if (all.count >= everyone) return refuse('everyone', all.start, at)
    row.count += 1
    all.count += 1
    return { ok: true }
  }
}

/** The same for a request: (req) → true when it is over a limit. options: createAddressLimit's. */
export function createRequestLimit(options) {
  const take = createAddressLimit(options)
  return (req) => !take(requestBucket(req)).ok
}
