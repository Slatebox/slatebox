// Whose a launch is when its name reads as another person's than the last launch of the same id, without Meteor (meteor.js
// wires it).
//
// The name of each id's last launch is kept beside it (accounts.mjs ltiNameUpdate). A launch with a name that reads as somebody
// else's, by the roster's own rule (roster/reconcile.mjs), opens nothing until it is said who it is:
//   the same person   an administrator says so (Admin > Integration apps): the account opens under the new name
//   a new person      an administrator says so, or the person themselves: their launches get an account of their own, and the
//                     account from before stays as it is, without this way in
// A launch with the name from before answers it too. An LMS that sends no name says nothing.
//
// The question is kept on the account (services.lti.asks: { id, ask, first, last, at }). `ask` names the id with that name, so
// an answer counts for the name that was read, not for a later one.
import { createHash } from 'node:crypto'
import { anotherStaff, anotherStudent } from '../roster/reconcile.mjs'
import { ltiAccountKey, ltiLaunchName, ltiNameUpdate, withoutId } from './accounts.mjs'

export const ASKS_SHOWN = 100
const askOf = (id, { first, last }) => createHash('sha256').update(JSON.stringify([id, first, last])).digest('hex').slice(0, 32)
const full = ({ first, last } = {}) => [first, last].filter(Boolean).join(' ')
const at = (list, id) => (list || []).find((one) => one.id === id) || null

/** An account that is no longer an id's: it keeps no grade link and no class the LMS shared for that id. Raw collections. */
export const createLeave = ({ grades, classes }) => async (userId, platformId, sub) => {
  await grades.deleteMany({ userId, platformId, sub })
  await classes.updateMany({ platformId, teacherIds: userId }, { $pull: { teacherIds: userId } })
}

/** users: the raw collection of accounts · leave(userId, platformId, sub): what the LMS shared for the id goes from that account */
export function createLaunchNames({ users, leave = async () => {}, now = Date.now }) {
  /** → null when the launch opens this account, else the question that waits. user: with services.lti */
  async function asks(user, launch, platform) {
    const id = ltiAccountKey(platform, launch)
    const name = ltiLaunchName(launch)
    const waiting = at(user.services?.lti?.asks, id)
    if (!name) return waiting?.ask || null
    const kept = at(user.services?.lti?.names, id)
    if (!kept || !(launch.role === 'student' ? anotherStudent : anotherStaff)(kept, name)) return null
    const ask = askOf(id, name)
    if (waiting?.ask !== ask) {
      await users.updateOne({ _id: user._id, 'services.lti.ids': id }, [
        { $set: { 'services.lti.asks': { $concatArrays: [withoutId('asks', id), [{ $literal: { id, ask, ...name, at: new Date(now()) } }]] } } },
      ])
    }
    return ask
  }

  /** The name this launch gave is the account's: kept, and a question about the id is answered. */
  async function keep(launch, platform, userId) {
    const update = ltiNameUpdate(platform, launch, now())
    if (update) await users.updateOne({ _id: userId, 'services.lti.ids': ltiAccountKey(platform, launch) }, update)
  }

  /** What waits for an administrator, the longest first: [{ ask, platformId, now, was }] */
  async function list(platformIds) {
    const rows = await users.find({ 'services.lti.asks.ask': { $exists: true } }, { projection: { 'services.lti.asks': 1, 'services.lti.names': 1 } }).limit(ASKS_SHOWN).toArray()
    return rows
      .flatMap(({ services: { lti } }) => lti.asks.map((one) => ({ ask: one.ask, platformId: one.id.split('|')[0], now: full(one), was: full(at(lti.names, one.id)), at: one.at })))
      .filter((one) => platformIds.includes(one.platformId))
      .sort((a, b) => a.at - b.at)
      .map(({ at: _at, ...one }) => one)
  }

  /** → { userId, platformId } of the account that was asked about, or null when the question is gone (answered, or another name since) */
  async function answer(ask, same) {
    if (typeof ask !== 'string' || !ask) return null
    const user = await users.findOne({ 'services.lti.asks.ask': ask }, { projection: { 'services.lti.asks': 1 } })
    const one = user?.services.lti.asks.find((row) => row.ask === ask)
    if (!one) return null
    const { id, first, last } = one
    const [platformId, ...sub] = id.split('|')
    const done = await users.updateOne({ _id: user._id, 'services.lti.asks.ask': ask }, same
      ? [{ $set: { 'services.lti.names': { $concatArrays: [withoutId('names', id), [{ $literal: { id, first, last, at: new Date(now()) } }]] }, 'services.lti.asks': withoutId('asks', id) } }]
      : { $pull: { 'services.lti.ids': id, 'services.lti.names': { id }, 'services.lti.asks': { id } } })
    if (done.modifiedCount !== 1) return null
    if (!same) await leave(user._id, platformId, sub.join('|'))
    return { userId: user._id, platformId }
  }

  return { asks, keep, list, answer }
}
