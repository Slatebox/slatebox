// Reactions: six fixed kinds, counted in 2-second buckets per room. Nothing is stored per seat (a seat's 1/s limit
// lives in limits.mjs, in memory). The big screen shows each finished bucket's counts as a short burst. Pure.

export const REACTIONS = Object.freeze([
  Object.freeze({ key: 'like', label: 'Like', symbol: '\u{1F44D}' }),
  Object.freeze({ key: 'love', label: 'Love it', symbol: '❤️' }),
  Object.freeze({ key: 'laugh', label: 'Funny', symbol: '\u{1F602}' }),
  Object.freeze({ key: 'clap', label: 'Applause', symbol: '\u{1F44F}' }),
  Object.freeze({ key: 'wow', label: 'Wow', symbol: '\u{1F62E}' }),
  Object.freeze({ key: 'think', label: 'Not sure', symbol: '\u{1F914}' }),
])
export const REACTION_KEYS = Object.freeze(REACTIONS.map((reaction) => reaction.key))
export const REACTION_BUCKET_MS = 2000
// Finished buckets kept for the feed to pick up; older ones are dropped.
const KEEP_BUCKETS = 5

export const isReaction = (key) => REACTION_KEYS.includes(key)
export const reactionBucket = (now) => Math.floor(now / REACTION_BUCKET_MS)
const emptyCounts = () => Object.fromEntries(REACTION_KEYS.map((key) => [key, 0]))

/** One room's reaction counter: add(key, now) counts one; finished(now) gives the buckets that are over. */
export function createReactionCounter() {
  const buckets = new Map()
  function add(key, now = Date.now()) {
    if (!isReaction(key)) return false
    const bucket = reactionBucket(now)
    if (!buckets.has(bucket)) buckets.set(bucket, emptyCounts())
    buckets.get(bucket)[key] += 1
    for (const old of buckets.keys()) if (old < bucket - KEEP_BUCKETS) buckets.delete(old)
    return true
  }
  /** Buckets that ended before now, oldest first, each { bucket, at, counts }, and removes them. */
  function take(now = Date.now()) {
    const current = reactionBucket(now)
    const done = [...buckets.keys()].filter((bucket) => bucket < current).sort((a, b) => a - b)
    return done.map((bucket) => {
      const counts = buckets.get(bucket)
      buckets.delete(bucket)
      return { bucket, at: bucket * REACTION_BUCKET_MS, counts }
    })
  }
  return { add, take, size: () => buckets.size }
}
