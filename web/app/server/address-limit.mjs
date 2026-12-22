// How many requests one caller may make to a route in a window, and how many everyone may make together,
// counted in memory per server process. The caller is found by metering/client-address.mjs, the one reader
// of addresses. MIT, pure (scripts/request-address.test.mjs).
//
// The two parts answer different things. perAddress is fairness: one address can be a whole school, an
// office, or a vendor whose servers call for all of its customers, so it fits those. everyone is
// protection: the work one process does for a route, however many addresses ask. A request refused by its
// own address never counts toward everyone, so one caller cannot use up the rest's share. From `busy` on, only
// addresses that have made few requests (a twentieth of their own limit) still get in, up to `everyone`: a handful
// of callers at their limits then shut out themselves, not the person who comes to sign in.
import { requestBucket, widerBucket } from './metering/client-address.mjs'
import { noteRefusal } from './limit-refusals.mjs'

const MAX_KEYS = 20_000
// An IPv6 /48 holds 65,536 of the /64 networks an address is counted by: all of them together get this many times one's limit.
export const WIDER = 4
export const FEW = 20

/**
 * → take(key) → { ok: true, back } | { ok: false, by: 'address' | 'everyone', retryAfter (seconds) }. name: in the log of
 * refusals. back(), once: this one does not count after all (for a limit on what went wrong, when it went well).
 */
export function createAddressLimit({ name = null, perAddress, everyone = Infinity, busy = everyone, windowMs = 60_000, now = Date.now, maxKeys = MAX_KEYS }) {
  const seen = new Map()
  let all = { start: -Infinity, count: 0 }
  const refuse = (by, start, at) => {
    if (name) noteRefusal(`${name} (${by})`)
    return { ok: false, by, retryAfter: Math.max(1, Math.ceil((start + windowMs - at) / 1000)) }
  }
  const rowOf = (key, at) => {
    let row = seen.get(key)
    if (!row || at - row.start >= windowMs) {
      // oldest first: windows start in the order they were set, so a flood of keys only ever drops the oldest
      seen.delete(key)
      row = { start: at, count: 0 }
      seen.set(key, row)
      while (seen.size > maxKeys) seen.delete(seen.keys().next().value)
    }
    return row
  }
  return function take(key) {
    const at = now()
    const row = rowOf(key, at)
    if (row.count >= perAddress) return refuse('address', row.start, at)
    const network = widerBucket(key)
    const wider = network && rowOf(network, at)
    if (wider && wider.count >= perAddress * WIDER) return refuse('address', wider.start, at)
    if (at - all.start >= windowMs) all = { start: at, count: 0 }
    if (all.count >= everyone || (all.count >= busy && row.count >= Math.ceil(perAddress / FEW))) return refuse('everyone', all.start, at)
    row.count += 1
    if (wider) wider.count += 1
    all.count += 1
    const counted = [row, wider, all].filter(Boolean)
    return { ok: true, back: () => { for (const one of counted.splice(0)) one.count -= 1 } }
  }
}

/** The same for a request: (req) → true when it is over a limit. options: createAddressLimit's. */
export function createRequestLimit(options) {
  const take = createAddressLimit(options)
  return (req) => !take(requestBucket(req)).ok
}
