// The hourly look at what slates remember of their last saves (imports/api/common/touches.mjs), also of those nobody opens and those in
// the trash. No Meteor here: touches-meteor.js runs it.
import { tidyTouches } from '../../imports/api/common/touches.mjs'

const BATCH = 100
export const TOUCHES_AT = 'recentTouches.words.lost.at'

/**
 * slates, trash: raw collections. sweep() → how many rows were written. One saved meanwhile is looked at again the next time.
 * It reads by its index or not at all (indexes/sweeps.mjs): where that is not made yet, the look fails and comes again.
 */
export function createTouchTidy({ slates, trash, now = Date.now }) {
  const tidy = async (rows, under) => {
    const [read, field, revision] = [(row) => (under ? row.slate : row), `${under}recentTouches`, `${under}revision`]
    let [done, last] = [0, null]
    for (;;) {
      const some = await rows.find({ [`${under}${TOUCHES_AT}`]: { $gte: 0 }, ...(last !== null && { _id: { $gt: last } }) }, { projection: { [field]: 1, [revision]: 1 }, sort: { _id: 1 }, limit: BATCH, hint: { [`${under}${TOUCHES_AT}`]: 1 } }).toArray() // eslint-disable-line no-await-in-loop
      for (const row of some) {
        const had = read(row)?.recentTouches, touches = tidyTouches(had, now())
        if (touches !== had) done += (await rows.updateOne({ _id: row._id, [revision]: read(row).revision ?? null }, { $set: { [field]: touches } })).matchedCount // eslint-disable-line no-await-in-loop
      }
      if (some.length < BATCH) return done
      last = some.at(-1)._id
    }
  }
  return {
    async sweep() {
      const all = await Promise.allSettled([tidy(slates, ''), tidy(trash, 'slate.')])
      const failed = all.find(({ status }) => status === 'rejected')
      if (failed) throw failed.reason
      return all.reduce((sum, { value }) => sum + value, 0)
    },
  }
}
