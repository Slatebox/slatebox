// A guest asked for twice is one guest. A page that made a guest may never get the answer (a connection lost, or one
// that stopped without saying so: imports/api/common/start-wait.mjs), and then asks again, as Meteor itself does after
// every reconnect. The page names the start with a secret of its own (`startKey`), the guest's id comes from it, and
// asking again answers the guest already made instead of a second account.
//
// The key is as good as the guest's session for KEEP_MS, so it is a secret of 32 characters or more, never stored and
// never logged; the id does not give it away (SHA-256). It opens nothing else: only a guest, only one made moments ago,
// never one who has an account or a team by now, or whose slates went to an account.
// Plain Node, no Meteor (common/accounts.js wires it).
import { createHash } from 'node:crypto'

export const START_KEY = /^[A-Za-z0-9_-]{32,128}$/
export const KEEP_MS = 10 * 60 * 1000
// Meteor's own alphabet for ids (Random.id: no look-alikes), 17 characters of it.
const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTWXYZabcdefghijkmnopqrstuvwxyz'

/** The guest's id for a start key. */
export function guestIdOf(startKey) {
  let n = BigInt('0x' + createHash('sha256').update('slatebox guest start:' + startKey).digest('hex'))
  let id = ''
  while (id.length < 17) { id += ALPHABET[Number(n % 55n)]; n /= 55n }
  return id
}

/** (startKey or null, details) → { userId, email }: the guest of that start, made if it is not there. */
export function guestStart({ find, make, freshId, now = () => Date.now() }) {
  return async (startKey, details) => {
    if (!startKey) return make(freshId(), details)
    const id = guestIdOf(startKey)
    const made = async () => {
      const user = await find(id)
      if (!user) return null
      const own = user.isAnonymous === true && !user.orgId && !user.handedOverTo && now() - new Date(user.createdAt).getTime() < KEEP_MS
      return { own, guest: { userId: id, email: user.emails?.[0]?.address } }
    }
    const before = await made()
    // (a start from longer ago, or a guest who has an account by now: a new guest)
    if (before) return before.own ? before.guest : make(freshId(), details)
    try {
      return await make(id, details)
    } catch (error) {
      // the same start, asked twice at once: the other one made it
      const after = await made()
      if (after?.own) return after.guest
      throw error
    }
  }
}
