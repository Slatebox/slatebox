// Quiz results that came with a moved team (learnMovedResults): the scores people had on the server the team left.
//
// They are what a file said, so they are kept apart from the attempts made here (server/learn/attempts.mjs): nothing that
// grades, counts attempts, tracks a course or issues a certificate reads this collection. Only the person they are about
// sees them, and that person can delete each one:
// - signed in, once the address the result came for (kept with each one) is confirmed on their account (mine, remove);
// - from the link in their invitation, without an account, for as long as nobody accepted (byLink, removeByLink): it went to
//   that address, so it works whatever address their account has by then.
// No Meteor here: the wiring is server/team-export/moved-results-meteor.js.
import { createHash, randomBytes } from 'node:crypto'
import { isOwnAccount } from './invite.mjs'

const hash = (token) => createHash('sha256').update(String(token)).digest('hex')
/** The most one person's results may be in one move. */
export const RESULTS_A_PERSON = 2000
/**
 * Where a result first came from, as one word: the same for the same attempt in every file of that team, so one that came
 * twice is shown once. moved: what the file says of one that had moved before ({ key }); d: its record.
 */
export function resultKey(moved, instance, d) {
  if (moved) return typeof moved.key === 'string' && /^[0-9a-f]{64}$/.test(moved.key) ? moved.key : null
  return hash(JSON.stringify([String(instance ?? ''), d.slateId, d.boardId, d.personId, d.n, d.submittedAt]))
}
const TOKEN = /^[A-Za-z0-9_-]{20,100}$/
/** The addresses on an account, in lower case: { confirmed, claimed }, claimed being those nobody confirmed. */
export function addressesOf(user) {
  const all = (user?.emails || []).filter((own) => typeof own?.address === 'string').map((own) => [own.address.trim().toLowerCase(), own.verified === true])
  const confirmed = all.filter(([, yes]) => yes).map(([address]) => address)
  return { confirmed, claimed: all.map(([address]) => address).filter((address) => !confirmed.includes(address)) }
}
/** The moment 12 months before `at`, by the calendar (a year with a leap day is a day longer). docs/team-export.md names this limit. */
export function twelveMonthsBefore(at) {
  const then = new Date(at)
  const day = then.getUTCDate()
  then.setUTCFullYear(then.getUTCFullYear() - 1)
  if (then.getUTCDate() !== day) then.setUTCDate(0) // February 29
  return then
}
const iso = (value) => (value ? new Date(value).toISOString() : null)

/** What the person reads of one: never where it is kept, nor whose it is. */
const view = (row) => ({
  id: row._id, title: row.title || 'Quiz', score: row.score, max: row.max, attempt: row.n, byAgent: row.via === 'agent',
  submittedAt: iso(row.submittedAt), from: row.source || null,
})

/**
 * collection: learnMovedResults; users: the accounts (the driver's collections).
 */
export function createMovedResults({ collection, users, now = Date.now, random = randomBytes }) {
  const rows = async (selector) => (await collection.find(selector).toArray()).sort((a, b) => new Date(b.submittedAt) - new Date(a.submittedAt) || (a._id < b._id ? -1 : 1))

  // The same attempt can come with two moves of one team (its key): the one that came last is shown, and all of them go when it is deleted.
  const newest = (list) => {
    const last = new Map()
    for (const row of list) if (row.key && !(new Date(last.get(row.key)?.importedAt || 0) > new Date(row.importedAt))) last.set(row.key, row)
    return list.filter((row) => !row.key || last.get(row.key) === row)
  }

  // Someone who claimed their placeholder accepted with it, and a mover whose address was not confirmed yet took their seat:
  // a result is theirs once the address it came for is confirmed on their account.
  async function settle(user) {
    const addresses = addressesOf(user).confirmed
    if (addresses.length) await collection.updateMany({ userId: user._id, acceptedAt: null, address: { $in: addresses } }, { $set: { acceptedAt: new Date(now()) } })
  }
  async function person(userId) {
    const user = typeof userId === 'string' && userId ? await users.findOne({ _id: userId }, { projection: { emails: 1, isAnonymous: 1, importPlaceholder: 1 } }) : null
    if (!user || user.isAnonymous) return null
    await settle(user)
    return user
  }
  // What waits for the address an invitation goes to.
  const waiting = (placeholder) => ({ userId: placeholder._id, acceptedAt: null, address: placeholder.importPlaceholder?.email || '' })
  // What waits behind a link: the results that came for the address it was sent to. null once they are accepted, or that
  // address is confirmed on the account (then they are on its profile), and for a link that was never sent.
  async function behind(token) {
    if (typeof token !== 'string' || !TOKEN.test(token)) return null
    const user = await users.findOne({ 'importPlaceholder.results.tokenHash': hash(token) }, { projection: { emails: 1, importPlaceholder: 1 } })
    if (!user) return null
    const { address } = user.importPlaceholder.results
    if (addressesOf(user).confirmed.includes(address) || (await collection.findOne({ userId: user._id, address, acceptedAt: { $ne: null } }, { projection: { _id: 1 } }))) return null
    return { userId: user._id, address, acceptedAt: null }
  }
  // a place in a moved team that nobody has made their own yet (invite.mjs isOwnAccount)
  const notTheirsYet = async (userId) => {
    const user = typeof userId === 'string' && userId ? await users.findOne({ _id: userId }, { projection: { emails: 1, services: 1, importPlaceholder: 1 } }) : null
    return Boolean(user?.importPlaceholder) && !isOwnAccount(user)
  }
  const remove = async (selector, id) => {
    if (id !== null && (typeof id !== 'string' || !id)) return { removed: 0 }
    const one = id === null ? null : await collection.findOne({ ...selector, _id: id })
    if (id !== null && !one) return { removed: 0 }
    const { deletedCount } = await collection.deleteMany({ ...selector, ...(one && (one.key ? { key: one.key } : { _id: id })) })
    return { removed: one ? 1 : deletedCount }
  }

  return {
    /** Someone signed in with an account a move made: what came for the address they confirmed is theirs from now on, also when they change that address before looking. */
    async signedIn(user) {
      if (user?.importPlaceholder) await person(user._id)
    },
    /** Someone confirmed an address on their account: what came for it is theirs from now on. */
    async addressConfirmed(userId) {
      await person(userId)
    },
    /** The signed-in person's moved results, newest first. */
    async mine(userId) {
      const user = await person(userId)
      return user ? newest(await rows({ userId: user._id, acceptedAt: { $ne: null } })).map(view) : []
    },
    /** Addresses on their account that results wait for and nobody confirmed yet. */
    async toConfirm(userId) {
      const user = await person(userId)
      const { claimed } = addressesOf(user)
      if (!claimed.length) return []
      return [...new Set((await rows({ userId: user._id, acceptedAt: null, address: { $in: claimed } })).map((row) => row.address))]
    },
    /** Deletes one of theirs by its id, or all of them (id null). */
    async remove(userId, id) {
      const user = await person(userId)
      return user ? remove({ userId: user._id, acceptedAt: { $ne: null } }, id) : { removed: 0 }
    },
    /** A new link's token for an invitation, or null when no results wait for that person. Kept by hash only. */
    async linkFor(placeholder) {
      if (!(await collection.findOne(waiting(placeholder), { projection: { _id: 1 } }))) return null
      // their 12 months (sweep) start with the first invitation; asking again does not start them over
      await collection.updateMany({ ...waiting(placeholder), invitedAt: null }, { $set: { invitedAt: new Date(now()) } })
      const token = random(32).toString('base64url')
      await users.updateOne({ _id: placeholder._id }, { $set: { 'importPlaceholder.results': { tokenHash: hash(token), address: placeholder.importPlaceholder.email } } })
      return token
    },
    /** The results waiting behind a link, or null when it is wrong or they are accepted. Changes nothing. */
    async byLink(token) {
      const theirs = await behind(token)
      return theirs ? (await rows(theirs)).map(view) : null
    },
    async removeByLink(token, id) {
      const theirs = await behind(token)
      return theirs ? remove(theirs, id) : null
    },
    /** How many scores wait for someone of a moved team who has not accepted: a removal from the team deletes them, and says so first. */
    async waitingFor(userId) {
      return (await notTheirsYet(userId)) ? collection.countDocuments({ userId, acceptedAt: null }) : 0
    },
    /** Someone was taken out of the team before they accepted: what waited for them goes, and so does the link to it. */
    async takenOut(userId) {
      if (!(await notTheirsYet(userId))) return { removed: 0 }
      await users.updateOne({ _id: userId }, { $unset: { 'importPlaceholder.results': 1 } })
      return { removed: (await collection.deleteMany({ userId, acceptedAt: null })).deletedCount }
    },
    /** Slates deleted for good take the results of their quizzes. */
    slatesRemoved: async (ids) => ({ removed: (await collection.deleteMany({ slateId: { $in: ids } })).deletedCount }),
    /** A deleted account takes its own. */
    accountRemoved: async (userId) => ({ removed: (await collection.deleteMany({ userId: String(userId) })).deletedCount }),
    /** Deletes the results nobody accepted within 12 months of the first invitation, or of the move when nobody was invited. */
    async sweep() {
      const limit = { $lt: twelveMonthsBefore(now()) }
      const old = { acceptedAt: null, $or: [{ invitedAt: limit }, { invitedAt: null, importedAt: limit }] }
      // someone who claimed their account and never looked has accepted: theirs stay
      for (const id of new Set((await collection.find(old, { projection: { userId: 1 } }).toArray()).map((row) => row.userId))) await person(id)
      return { removed: (await collection.deleteMany(old)).deletedCount }
    },
  }
}
