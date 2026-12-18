// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// How fast all of this installation's servers together may ask GitHub. GitHub counts by address, and a cluster leaves
// by a few, so this is one row in the database, not a count on each server: a steady rate with a small reserve, places in
// a line when the reserve is used, and one pause for all of them when GitHub says it is too much. No Meteor.
const HOUR = 3600_000
export const PACE = Object.freeze({
  reserve: 5, // readings that may start at once when there were none for a while
  line: 15 * 60_000, // a place in the line further away than this is not given
  firstPause: 2 * 60_000, longestPause: 2 * HOUR, // doubled each time GitHub refuses again
})

/** rows: a collection. perHour(): readings an hour, for everyone together. */
export function createPace({ rows, perHour, now = Date.now, limits = PACE }) {
  const _id = 'github:pace'
  // read, decide, write only if nobody wrote in between: no server may take what another just took
  async function change(decide) {
    for (let n = 0; n < 12; n++) {
      const row = await rows.findOne({ _id })
      if (!row) {
        await rows.updateOne({ _id }, { $setOnInsert: { rev: 1, due: 0, until: 0, strikes: 0 } }, { upsert: true }).catch((error) => { if (error?.code !== 11000) throw error })
        continue
      }
      const { set, answer } = decide(row)
      if (!set) return answer
      if (await rows.findOneAndUpdate({ _id, rev: row.rev }, { $set: { ...set, rev: row.rev + 1 } }, { returnDocument: 'after', includeResultMetadata: false })) return answer
    }
    return null
  }
  const step = () => HOUR / perHour()
  const pausedMs = (row) => Math.max(0, (row.until || 0) - now())

  return {
    /** Milliseconds until GitHub may be asked again after it refused, or 0. */
    paused: async () => pausedMs(await rows.findOne({ _id }) || {}),
    /** A place for one reading: milliseconds to wait for it (0: now), or { full } when the line is too long, { paused }. */
    place: () => change((row) => {
      if (pausedMs(row)) return { answer: { paused: pausedMs(row) } }
      const from = Math.max(now(), row.due || 0)
      const wait = Math.max(0, Math.ceil(from - now() - (limits.reserve - 1) * step()))
      if (wait > limits.line) return { answer: { full: wait - limits.line } }
      return { set: { due: from + step() }, answer: { wait } }
    }).then((answer) => answer || { wait: 0, full: 5000 }),
    /** Something that can wait (a look for changes, a map made ahead): only when nobody is in the line. part: of a reading's cost. */
    spare: (part = 1) => change((row) => {
      if (pausedMs(row) || (row.due || 0) > now()) return { answer: false }
      return { set: { due: now() + step() * part }, answer: true }
    }).then(Boolean),
    /** A reading that turned out to need less (a name nobody has, a commit already read). */
    back: (part) => change((row) => ({ set: { due: (row.due || 0) - step() * part }, answer: true })),
    /** GitHub refused: nobody asks for a while, longer each time. → the pause, in milliseconds */
    refused: (retryAfterMs = 0) => change((row) => {
      // (several readings under way are refused together: that is one refusal)
      if (pausedMs(row)) return { answer: pausedMs(row) }
      const pause = Math.min(limits.longestPause, Math.max(limits.firstPause * 2 ** Math.min(row.strikes || 0, 10), retryAfterMs || 0))
      return { set: { until: now() + pause, strikes: (row.strikes || 0) + 1 }, answer: pause }
    }).then((ms) => ms || limits.firstPause),
    /** GitHub answered as it should: the next refusal starts from the shortest pause again, after a quiet hour. */
    answered: async () => {
      const row = await rows.findOne({ _id })
      if (row?.strikes && now() - row.until > HOUR) await change((r) => ({ set: { strikes: 0 }, answer: r }))
    },
  }
}
