// A slate's versions while people and agents work on it: the first save in every ten minutes keeps the slate as it was
// before that save. Each of the last three hours' versions stays, then one an hour, for three days
// (server/indexes/sweeps.mjs). Without Meteor (server/slate-save.js wires the real stores and calls keep() after each
// save is written).
//
// Like the versions kept before a slate is emptied (emptied.mjs) such a version is the slate's, not a person's: whoever
// looks after the slate sees it and a student does not (emptied-for.mjs), it holds nothing people sent from
// their phones, and it goes with the slate. Put back, it is the whole slate as it was. On a slate with a board it holds what lies
// beside the board, and brings back that alone: what changed on the boards is told by itself (server/board-changes).
// Keeping never holds up a save and never fails one.
import { createHash } from 'node:crypto'
import { UNLOGGED_SOURCES } from '../audit/slate-entries.mjs'
import { inTurns } from '../common/turns.mjs'
import { cardsThen, notesIn, placeOf, tookMost, versionText } from './emptied.mjs'

/** `kept` on a version made here. */
export const AUTO = 'auto'
/** The most a version's text takes, in bytes: MongoDB holds 16 MB a row. */
export const VERSION_MAX = 16_000_000
const digest = (text) => createHash('sha256').update(text).digest('hex')
const HOUR = 3_600_000
/** One version in `everyMs`, all of them for `allMs` and then one an hour, `most` of a slate at a time (three days without a pause are 87), and `bytes` of text together. After a failure the next try waits `againMs`. */
export const AUTO_LIMITS = Object.freeze({ everyMs: 600_000, allMs: 3 * HOUR, most: 90, bytes: 40_000_000, againMs: 60_000 })
// how many slates a server remembers having looked after in these ten minutes; one forgotten costs a look at its last version
const REMEMBERED = 20_000
// At a limit the one goes that is missed least: the time between its neighbors, which counts more in the last three hours and on the
// third day back than in between.
const THIRD_DAY = 48 * HOUR
const worth = (age) => (age < AUTO_LIMITS.allMs ? 24 : age > THIRD_DAY ? 4 : 1)

/** Which of the versions made here go, of rows { _id, created, bytes }: the ids. The newest always stays, and the oldest beside it as long as two are within the limits. */
export function versionsToDrop(rows, now) {
  const left = [...rows].sort((a, b) => a.created - b.created)
  const drop = []
  const go = (i) => drop.push(...left.splice(i, 1).map((row) => row._id))
  // older than three hours: the first of each hour stays
  const hourOf = (row) => Math.floor(row.created / HOUR)
  for (let i = left.length - 2; i > 0; i -= 1) if (now - left[i].created >= AUTO_LIMITS.allMs && hourOf(left[i]) === hourOf(left[i - 1])) go(i)
  let bytes = left.reduce((sum, row) => sum + (row.bytes ?? 0), 0)
  while (left.length > 1 && (left.length > AUTO_LIMITS.most || bytes > AUTO_LIMITS.bytes)) {
    let [least, at] = [Infinity, 0]
    for (let i = 1; i < left.length - 1; i += 1) {
      const missed = (left[i + 1].created - left[i - 1].created) * worth(now - left[i].created)
      if (missed < least) [least, at] = [missed, i]
    }
    bytes -= left[at].bytes ?? 0
    go(at)
  }
  return drop
}

/** snapshots, slates: raw collections. seen(slate): whether anybody may ever see such a version (emptied-for.mjs). → keep(change), told of every save; what it answers is for tests, and it never rejects. */
export function createAutoKeeper({ snapshots, slates, seen = async () => true, now = Date.now, onError = () => {} }) {
  // slate → the ten minutes it was last looked after in, and when it is tried again in them, after a failure. They start at another moment for each slate, so the versions of all
  // slates being worked on are not made at the same time.
  const done = new Map()
  const windowOf = (id, at) => Math.floor((at + parseInt(digest(id).slice(0, 8), 16) % AUTO_LIMITS.everyMs) / AUTO_LIMITS.everyMs)

  async function keepNow(slate, window) {
    if (!await seen(slate)) return false
    // (its id says which ten minutes: two servers that save the slate at once keep one version)
    const _id = digest(`${AUTO} ${slate._id} ${window}`).slice(0, 32)
    if (await snapshots.findOne({ _id }, { projection: { _id: 1 } })) return false
    const snapshot = await inTurns(versionText(slate))
    const bytes = Buffer.byteLength(snapshot)
    if (bytes > VERSION_MAX) return false // (not looked at again in these ten minutes)
    const print = digest(snapshot)
    const [mine, place, cards] = [{ slateId: slate._id, userId: null, kept: AUTO }, placeOf(slate), cardsThen(slate)]
    const last = await snapshots.findOne({ ...mine, ...place }, { sort: { created: -1 }, projection: { print: 1 } })
    // nothing in it changed since the last one: that one stays for three days from now
    if (last?.print === print) {
      await snapshots.updateOne({ _id: last._id }, { $set: { created: new Date(now()), rev: slate.revision ?? 0, ...cards } })
      return false
    }
    try {
      await snapshots.insertOne({ _id, slateId: slate._id, kept: AUTO, ...place, ...cards, snapshot, print, bytes, notes: notesIn(slate), rev: slate.revision ?? 0, created: new Date(now()) })
    } catch (error) {
      if (error?.code === 11000) return false
      throw error
    }
    // deleted for good meanwhile: nothing of it stays
    if (!await slates.findOne({ _id: slate._id }, { projection: { _id: 1 } })) {
      await snapshots.deleteOne({ _id })
      return false
    }
    const drop = versionsToDrop(await snapshots.find(mine, { projection: { created: 1, bytes: 1 } }).toArray(), now())
    if (drop.length) await snapshots.deleteMany({ _id: { $in: drop } })
    return true
  }

  return async function keep(change) {
    const id = change?.slate?._id
    // (what the slate's owner replaced by an earlier version is kept for them already: core.mjs BEFORE)
    if (!id || change.kind !== 'saved' || (change.source === 'restore' && change.actor?.userId === change.slate.userId) || UNLOGGED_SOURCES.includes(change.source)) return false
    const window = windowOf(id, now())
    const was = done.get(id)
    if (was?.window === window && now() < was.again) return false
    const remember = (again) => { done.delete(id); done.set(id, { window, again }); if (done.size > REMEMBERED) done.delete(done.keys().next().value) }
    try {
      // an empty slate is no version (nor is a board with nothing beside it), and one being emptied is kept as such (emptied.mjs)
      if (!notesIn(change.slate) || tookMost(change)) return false
      remember(Infinity)
      return await keepNow(change.slate, window)
    } catch (error) {
      // a later save tries again
      remember(now() + AUTO_LIMITS.againMs)
      onError(error, id)
      return false
    }
  }
}
