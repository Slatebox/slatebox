// When a connection is over, and that what it left is forgotten (forget.mjs). MIT, runs without Meteor
// (scripts/forget-app.test.mjs, scripts/forget-app-doors.test.mjs); meteor.js is the Meteor side and runs it only while
// settings.connections.forgetOnEnd is on (why.mjs).
//
// Many doors end one: the person's Disconnect, the app itself (/oauth/revoke, apiTokens.revoke), a copied sign-in,
// a phone signed out, leaving or being removed from a team, single sign-on or directory sync ending an account. Each only
// sets revokedAt on the slateApiTokens row, so the row is what is read here: a door added later is covered with nothing
// to remember. A deleted account loses its rows, so account removal calls accountEnding first, for every row it has.
//
// What was meant goes at once (forgetWhy 'meant', why.mjs, and a deleted account). Everything else waits WAIT_MS: an app
// signs itself out, an answer lost on the way and a refresh token sent again end a connection too, and nobody asked for anything to go. While
// it waits it is looked at every LOOK_MS. The same person has the same app connected still (another connection of it, made
// before or after), or somebody who was put out is back: nothing is removed, and what the app left goes when that other
// connection is over.
//
// endedConnections holds what is still to do, one row per connection:
//   { _id: tokenId, userId, why: 'meant' | 'put-out' | 'ended' | 'account', endedAt, pass: 0 | 1 | 2, dueAt, tries,
//     goesAt?, tasks?, holder?, heldUntil?, error? }
// Pass 0 is the wait. Pass 1 removes. Pass 2 runs SETTLE_MS later, for what a call already under way wrote after pass 1
// (tasks: the ids of the app's tasks that pass 1 removed, by which what our own agent did for them is found), then the row
// goes and the token row says forgottenAt. A run that stops half way (a server that goes, a database error) leaves the
// row; its lease lapses and the next run starts the pass again.
import { MEANT, PUT_OUT } from './why.mjs'

export const ENDED_COLLECTION = 'endedConnections'
export const SETTLE_MS = 20 * 60_000
export const LEASE_MS = 2 * 60_000
/** How long what an app left waits when nobody meant it to go. */
export const WAIT_MS = 7 * 24 * 3600_000
export const LOOK_MS = 3600_000
export const SINCE = 'connections-forgotten-since'
const RETRY_MS = [60_000, 5 * 60_000, 30 * 60_000, 3 * 3600_000]
const DUPLICATE = 11000
/** What an app that gives no name is called (oauth/core.mjs): two of those are not one app. */
const UNNAMED = 'An MCP app'
const CONNECTION = { _id: 1, userId: 1, orgId: 1, clientId: 1, name: 1, createdAt: 1, revokedAt: 1, refreshExpiresAt: 1, forgetWhy: 1 }

// An app that registers itself has a new client id each time it is connected, so its name counts as well.
const sameApp = (a, b) => Boolean((a.clientId && a.clientId === b.clientId) || (a.name && a.name !== UNNAMED && a.name === b.name))

/**
 * collection(name), forget({ tokenId, userId }, { final, beat, tasks, remember }), holder: this server's name.
 * isBack(connection): somebody who was put out is let in again (async).
 * earlier: also forget the apps that were disconnected before this first ran (settings.connections.forgetEarlier).
 */
export function createEndedConnections({ collection, forget, holder, isBack = async () => false, earlier = false, now = Date.now, limit = 200, pause = async () => {}, log = console }) {
  const queue = () => collection(ENDED_COLLECTION)
  const tokens = () => collection('slateApiTokens')

  async function put(row) {
    try {
      await queue().insertOne(row)
    } catch (error) {
      if (error?.code !== DUPLICATE) throw error
      // it waited, and now somebody means it
      if (row.pass === 1) await queue().updateOne({ _id: row._id, pass: 0 }, { $set: { pass: 1, why: row.why, dueAt: row.dueAt, tries: 0 } })
    }
  }
  const atOnce = ({ _id, userId, endedAt = now(), why }) => put({ _id, userId, why, endedAt, pass: 1, dueAt: now(), tries: 0 })
  const inAWhile = ({ _id, userId, endedAt, why }) => put({ _id, userId, why, endedAt, pass: 0, dueAt: endedAt + LOOK_MS, goesAt: endedAt + WAIT_MS, tries: 0 })

  // The first server that runs this writes when that was, once: what ended before is left as it is.
  let since = null
  async function sinceWhen() {
    if (earlier) return 1
    if (since === null) {
      await collection('systemSettings').updateOne({ _id: SINCE }, { $setOnInsert: { at: now() } }, { upsert: true }).catch((error) => { if (error?.code !== DUPLICATE) throw error })
      since = (await collection('systemSettings').findOne({ _id: SINCE })).at
    }
    return since
  }

  /** Every connected app that ended and is not queued yet → how many were queued. */
  async function discover() {
    const rows = await tokens().find({ kind: 'oauth', revokedAt: { $gte: await sinceWhen() }, forgetQueuedAt: null }, { projection: { _id: 1, userId: 1, revokedAt: 1, forgetWhy: 1 }, limit }).toArray()
    for (const row of rows) {
      const ended = { _id: row._id, userId: row.userId, endedAt: row.revokedAt }
      if (row.forgetWhy === MEANT) await atOnce({ ...ended, why: MEANT })
      else await inAWhile({ ...ended, why: row.forgetWhy === PUT_OUT ? PUT_OUT : 'ended' })
      await tokens().updateOne({ _id: row._id }, { $set: { forgetQueuedAt: now() } })
    }
    return rows.length
  }

  /** An account is being removed: every connection and token it has, before their rows go. */
  async function accountEnding(userId) {
    if (typeof userId !== 'string' || !userId) return 0
    const rows = await tokens().find({ userId }, { projection: { _id: 1 } }).toArray()
    for (const { _id } of rows) await atOnce({ _id, userId, why: 'account' })
    return rows.length
  }

  // This person's connections of the same app that are not forgotten yet.
  async function others(connection, selector) {
    const rows = await tokens().find({ userId: connection.userId, kind: 'oauth', forgottenAt: null, ...selector }, { projection: CONNECTION }).toArray()
    return rows.filter((row) => row._id !== connection._id && sameApp(row, connection))
  }

  // Whether a connection stands: not ended, and not lapsed (nobody used it for as long as a sign-in lasts).
  const stands = (two) => !two.revokedAt && !(two.refreshExpiresAt <= now())

  // Whether what a waiting connection left is kept after all.
  async function isKept(row) {
    const connection = await tokens().findOne({ _id: row._id }, { projection: CONNECTION })
    if (!connection) return false
    if ((await others(connection, {})).some((two) => two.createdAt > row.endedAt || stands(two))) return true
    return row.why === PUT_OUT && Boolean(await isBack(connection))
  }

  // A connection is forgotten: so is what the same app left on this person's earlier ones, which waited or was kept only
  // because this one stood then or came after them. Not while a third connection of the app keeps them as well.
  async function earlierOnes(row) {
    const connection = await tokens().findOne({ _id: row._id }, { projection: CONNECTION })
    if (!connection) return
    for (const one of await others(connection, { revokedAt: { $gt: 0 }, forgetQueuedAt: { $gt: 0 } })) {
      if (!(one.revokedAt < connection.createdAt || one.revokedAt < connection.revokedAt)) continue
      const keeping = (await others(one, {})).filter((two) => two.createdAt > one.revokedAt || two.revokedAt > one.revokedAt || stands(two))
      if (keeping.every((two) => two._id === connection._id)) await atOnce({ _id: one._id, userId: one.userId, endedAt: one.revokedAt, why: row.why })
    }
  }

  const claim = () => queue().findOneAndUpdate(
    { dueAt: { $lte: now() }, $or: [{ heldUntil: null }, { heldUntil: { $lte: now() } }] },
    { $set: { holder, heldUntil: now() + LEASE_MS } },
    { sort: { dueAt: 1 }, returnDocument: 'after', includeResultMetadata: false },
  )

  /** → 'waited' | 'passes' | 'stopped' */
  async function work(row) {
    const mine = { _id: row._id, holder }
    const free = { holder: '', heldUntil: '' }
    let renewed = now()
    const beat = async () => {
      if (now() - renewed > LEASE_MS / 4) {
        renewed = now()
        if (!(await queue().updateOne(mine, { $set: { heldUntil: now() + LEASE_MS } })).matchedCount) throw new Error('another server took this over')
      }
      await pause()
    }
    try {
      if (row.pass === 0) {
        const waiting = { ...mine, pass: 0 }
        if (await isKept(row)) {
          if ((await queue().deleteOne(waiting)).deletedCount) await tokens().updateOne({ _id: row._id }, { $set: { forgetKeptAt: now() } })
          return 'waited'
        }
        if (now() < row.goesAt) {
          await queue().updateOne(waiting, { $set: { dueAt: Math.min(row.goesAt, now() + LOOK_MS) }, $unset: free })
          return 'waited'
        }
        await queue().updateOne(waiting, { $set: { pass: 1 } })
      }
      const final = row.pass === 2
      if (!final) await earlierOnes(row)
      await forget({ tokenId: row._id, userId: row.userId }, {
        final,
        beat,
        tasks: row.tasks || [],
        remember: async (taskId) => { if (!(await queue().updateOne(mine, { $addToSet: { tasks: taskId } })).matchedCount) throw new Error('another server took this over') },
      })
      if (final) {
        await tokens().updateOne({ _id: row._id }, { $set: { forgottenAt: now() } })
        await earlierOnes(row)
        await queue().deleteOne(mine)
      } else await queue().updateOne(mine, { $set: { pass: 2, dueAt: now() + SETTLE_MS, tries: 0 }, $unset: { ...free, error: '' } })
      return 'passes'
    } catch (error) {
      // the message may name a slate or hold a note's words: its kind only
      log.warn?.(`[connections] forgetting an ended connection stopped (${error?.name || 'Error'}${error?.code ? ` ${error.code}` : ''}); it is tried again`)
      await queue().updateOne(mine, { $set: { dueAt: now() + RETRY_MS[Math.min(row.tries || 0, RETRY_MS.length - 1)], error: String(error?.code || error?.name || 'Error').slice(0, 60) }, $inc: { tries: 1 }, $unset: free })
      return 'stopped'
    }
  }

  let running = null
  let again = false
  async function round() {
    const done = { queued: 0, passes: 0, stopped: 0 }
    do {
      again = false
      let found
      do {
        found = await discover()
        done.queued += found
      } while (found >= limit)
      for (let row = await claim(); row; row = await claim()) {
        const did = await work(row)
        if (did !== 'waited') done[did] += 1
      }
    } while (again)
    return done
  }

  /** Queue what ended and do what is due. One at a time in a server; asked for while it runs, it looks once more. */
  function run() {
    if (running) again = true
    else running = round().finally(() => { running = null })
    return running
  }

  /** At start: write down that this server forgets from now on, before the first app is disconnected. */
  const begin = async () => { await sinceWhen() }

  return { begin, discover, accountEnding, run }
}
