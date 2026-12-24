// The hourly limit on drawings and custom outlines, held before a model is asked: each request takes one of the person's
// places in the last hour, and only a request that takes one goes on. A place is taken in one conditional write on the
// person's own document, so requests side by side, on any number of servers sharing the database, never take more than the
// limit (counting finished drawings let 60 at once through a limit of 20). A place is free again an hour after it was
// taken, so one left by a server that died comes back by itself; one whose request never reached a model is given back.
// Its own limit, not the meter's: a server with no meter has it too.
export const PLACE_MS = 60 * 60 * 1000

const isDuplicate = (error) => error?.code === 11000

/**
 * places: a MongoDB collection (updateOne, findOne), one small document per person: { _id: userId, taken: [{ id, at }], touchedAt }.
 * → { take(userId) → { giveBack() } or null at the limit; room(userId) → whether a place is free now, taking none }
 */
export function createDrawingPlaces({ places, perHour, newId, now = () => new Date() }) {
  async function take(userId) {
    if (!(perHour > 0)) return null
    const at = now()
    const id = newId()
    await places.updateOne({ _id: userId }, { $pull: { taken: { at: { $lte: new Date(at.getTime() - PLACE_MS) } } } })
    // The last place still empty is the whole condition: checked and filled in the same write.
    const open = { _id: userId, [`taken.${perHour - 1}`]: { $exists: false } }
    const fill = { $push: { taken: { id, at } }, $set: { touchedAt: at } }
    let filled
    try {
      filled = await places.updateOne(open, fill, { upsert: true })
    } catch (error) {
      if (!isDuplicate(error)) throw error
      // The document is there: every place is taken, or another request made it a moment ago.
      filled = await places.updateOne(open, fill)
    }
    if (!filled.matchedCount && !filled.upsertedCount) return null
    return { giveBack: () => places.updateOne({ _id: userId }, { $pull: { taken: { id } } }) }
  }
  async function room(userId) {
    const since = now().getTime() - PLACE_MS
    const taken = (await places.findOne({ _id: userId }))?.taken ?? []
    return taken.filter(({ at }) => at.getTime() > since).length < perHour
  }
  return { take, room }
}

/** The same limit in this process alone, for a service with no database (a test, a script): never no limit. */
export function createMemoryPlaces({ perHour, now = () => new Date() }) {
  const people = new Map()
  return {
    room: async (userId) => (people.get(userId) ?? []).filter((place) => place.at > now().getTime() - PLACE_MS).length < perHour,
    async take(userId) {
      const at = now().getTime()
      const taken = (people.get(userId) ?? []).filter((place) => place.at > at - PLACE_MS)
      people.set(userId, taken)
      if (taken.length >= perHour) return null
      const place = { at }
      taken.push(place)
      return { giveBack: async () => { people.set(userId, (people.get(userId) ?? []).filter((other) => other !== place)) } }
    },
  }
}

/**
 * Run one request in a place: none left is the refusal, before anything is asked. work(sent) calls sent() once a model
 * may have been asked; a request that ends in an error before that gives its place back. One that was sent keeps it,
 * whatever came of it: it cost money.
 */
export async function inPlace(places, userId, refuse, work) {
  const place = await places.take(userId)
  if (!place) throw refuse()
  let sent = false
  try {
    return await work(() => { sent = true })
  } catch (error) {
    // not given back is only a place fewer until the hour is up
    if (!sent) await Promise.resolve(place.giveBack()).catch((failure) => console.error('[shapes] a place was not given back', failure?.message)) // eslint-disable-line no-console
    throw error
  }
}
