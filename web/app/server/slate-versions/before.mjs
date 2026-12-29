// How many versions stay of a slate as it was right before an earlier one was put back (core.mjs BEFORE: whoever restores has those of
// theirs). They go after three days (server/indexes/sweeps.mjs), and before that when there are too many. Without Meteor.

/** The `most` each person has of a slate, `bytes` of text of all of them together, and `outer`, which nobody's first or newest is an exception to. */
export const BEFORE_LIMITS = Object.freeze({ most: 3, bytes: 20_000_000, outer: 60_000_000 })

/**
 * Which of a slate's go, of rows { _id, created, bytes, userId }: the ids. Each person's first (what stood there before they tried one
 * version after another) and newest stay past the first two limits; of those between, the one goes that came soonest after the one before
 * it, since tries come seconds apart and work does not. A slate never holds more than `outer`: then the oldest go, whoever's they are,
 * except the newest of all and the first of the slate's owner (`owner`: their id).
 */
export function beforeToDrop(rows, owner = null) {
  const own = new Map()
  for (const row of [...rows].sort((a, b) => a.created - b.created || (a._id < b._id ? -1 : 1))) own.set(row.userId, [...own.get(row.userId) ?? [], row])
  const drop = []
  let together = rows.reduce((sum, row) => sum + (row.bytes ?? 0), 0)
  const go = (row) => {
    const theirs = own.get(row.userId)
    theirs.splice(theirs.indexOf(row), 1)
    together -= row.bytes ?? 0
    drop.push(row._id)
  }
  const between = (theirs) => theirs.slice(1, -1).map((row, i) => [row.created - theirs[i].created, row])
  const soonest = (some) => some.reduce((least, one) => (one[0] < least[0] ? one : least))[1]
  for (const theirs of own.values()) while (theirs.length > BEFORE_LIMITS.most) go(soonest(between(theirs)))
  for (let middles; together > BEFORE_LIMITS.bytes && (middles = [...own.values()].flatMap(between)).length;) go(soonest(middles))
  const ownersFirst = own.get(owner)?.[0]
  const left = [...own.values()].flat().sort((a, b) => a.created - b.created)
  for (const row of left.slice(0, -1)) if (row !== ownersFirst && together > BEFORE_LIMITS.outer) go(row)
  return drop
}

/** snapshots: the raw collection; kept: core.mjs BEFORE. → (slate): takes away what is too many of them. */
export const createBeforeTrim = ({ snapshots, kept }) => async (slate) => {
  const drop = beforeToDrop(await snapshots.find({ slateId: slate._id, kept }, { projection: { bytes: 1, created: 1, userId: 1 } }).toArray(), slate.userId)
  if (drop.length) await snapshots.deleteMany({ _id: { $in: drop } })
}
