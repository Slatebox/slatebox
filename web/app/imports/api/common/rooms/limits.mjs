// Join by phone's rate limits: sliding windows held in memory per server process. No address is ever stored: the
// caller passes an address bucket (ipBucket) and it lives only in these maps until its window passes.
//
//   typed join     300 a minute per address bucket, 1,000 a minute per server
//   wrong code     30 a minute per address bucket, 200 a minute per server
//   A lecture hall or conference shares one network (one /24 or /64), so the bucket limits are sized for a
//   room full of real people joining at once (coordinator 2026-12-03; were 10 and 5). Guessing stays
//   impractical: a code is one of about 7e8, so 30 wrong tries a minute per bucket is about 1.6e7 years
//   per bucket to try them all, and the server caps bound every bucket together, wrong
//   codes well below joins, so tries spread over many networks stay slow.
//   #k join        none of these (the link secret is 128 bits; guessing it is not a thing)
//   per seat       20 answer changes a minute, 1 reaction a second, 3 questions per 5 minutes
// Pure (no I/O); now is passed in for tests.

export const ROOM_LIMITS = Object.freeze({
  typedJoin: Object.freeze({ limit: 300, windowMs: 60 * 1000 }),
  serverJoin: Object.freeze({ limit: 1000, windowMs: 60 * 1000 }),
  wrongCode: Object.freeze({ limit: 30, windowMs: 60 * 1000 }),
  serverWrongCode: Object.freeze({ limit: 200, windowMs: 60 * 1000 }),
  answerChange: Object.freeze({ limit: 20, windowMs: 60 * 1000 }),
  reaction: Object.freeze({ limit: 1, windowMs: 1000 }),
  question: Object.freeze({ limit: 3, windowMs: 5 * 60 * 1000 }),
})
// Keys kept before a sweep drops the ones whose windows have passed (bounds memory under a flood).
const SWEEP_AT = 50000

/** A sliding window: take(key, now) → { ok, retryAfterMs } and counts the hit when ok. */
export function createSlidingWindow({ limit, windowMs }) {
  const hits = new Map()
  const live = (list, now) => {
    while (list.length && list[0] <= now - windowMs) list.shift()
    return list
  }
  function sweep(now) {
    for (const [key, list] of hits) if (!live(list, now).length) hits.delete(key)
  }
  function take(key, now = Date.now()) {
    if (hits.size > SWEEP_AT) sweep(now)
    const list = live(hits.get(key) || [], now)
    if (list.length >= limit) {
      hits.set(key, list)
      return { ok: false, retryAfterMs: list[0] + windowMs - now }
    }
    list.push(now)
    hits.set(key, list)
    return { ok: true, retryAfterMs: 0 }
  }
  /** Whether key is at its limit now, without counting. */
  const full = (key, now = Date.now()) => live(hits.get(key) || [], now).length >= limit
  return { take, full, size: () => hits.size }
}

/** The bucket an address is counted in: an IPv4 /24 or an IPv6 /64 (people behind one school or office NAT). */
export function ipBucket(address) {
  const ip = String(address || '').trim().replace(/^::ffff:/i, '')
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) return `${ip.split('.').slice(0, 3).join('.')}.0/24`
  if (ip.includes(':')) {
    const [head] = ip.split('::')
    const groups = ip.includes('::') ? head.split(':').filter(Boolean) : ip.split(':')
    return `${[...groups, '0', '0', '0', '0'].slice(0, 4).join(':')}::/64`.toLowerCase()
  }
  return 'unknown'
}

/** One server's room limits. */
export function createRoomLimits(limits = ROOM_LIMITS) {
  const windows = Object.fromEntries(Object.entries(limits).map(([name, rule]) => [name, createSlidingWindow(rule)]))
  const allow = { ok: true, retryAfterMs: 0 }
  return {
    /**
     * A join. via 'link' (#k) skips the limits; via 'code' counts against the address bucket and the server.
     * A refused join is not counted against the server.
     */
    join({ via, bucket, now = Date.now() }) {
      if (via === 'link') return allow
      if (windows.wrongCode.full(bucket, now)) return { ok: false, retryAfterMs: windows.wrongCode.take(bucket, now).retryAfterMs }
      if (windows.serverWrongCode.full('server', now)) return { ok: false, retryAfterMs: windows.serverWrongCode.take('server', now).retryAfterMs }
      const own = windows.typedJoin.take(bucket, now)
      if (!own.ok) return own
      return windows.serverJoin.take('server', now)
    },
    /** A typed code that matched no room: past wrongCode, joins by code stop for that bucket; past serverWrongCode, for this server (a scanned QR code still joins). */
    wrongCode({ bucket, now = Date.now() }) {
      const own = windows.wrongCode.take(bucket, now)
      return own.ok ? windows.serverWrongCode.take('server', now) : own
    },
    answerChange: ({ seat, now = Date.now() }) => windows.answerChange.take(seat, now),
    reaction: ({ seat, now = Date.now() }) => windows.reaction.take(seat, now),
    question: ({ seat, now = Date.now() }) => windows.question.take(seat, now),
  }
}
