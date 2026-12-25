// A new slate's share id (or id, asId): random, and taken by nothing that keeps one. Meteor-free:
//   random()                 a fresh candidate (Random.hexString(10) on the server)
//   taken(candidate, asId)   whether a slate, a sharing link, a slate in the trash or a slate deleted
//                            for good (server/deleted-slates) has it (methods/slates.js)
// A taken candidate is drawn again, as the same kind of id it was asked for.
export const SHARE_ID_TRIES = 20
/** Whether this is an address as the server gives a new slate one (Random.hexString(10)). */
export const givenShareId = (shareId) => /^[0-9a-f]{10}$/.test(shareId)

export function createShareIdGenerator({ random, taken }) {
  return async function attempt(asId = false) {
    for (let tries = 0; tries < SHARE_ID_TRIES; tries += 1) {
      const candidate = random()
      if (!await taken(candidate, asId)) return candidate
    }
    throw new Error('No free share id after ' + SHARE_ID_TRIES + ' tries.')
  }
}
