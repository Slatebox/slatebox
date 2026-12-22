// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The maps this server keeps: one for a repository and a commit, whoever asked for it and however often it is looked
// at. A visit never stores anything; only a commit nobody has asked about before is read. One reading at a time for each
// repository (across servers, by a lease on its row), one at a time on a server, so many an hour for an address, and
// a steady rate for all servers together (pace.mjs): past it a repository gets a place in a line, kept on its row, and the
// page says how long. No Meteor: collections, clock, reader, quota and pace are passed in.
import { gunzipSync, gzipSync } from 'node:zlib'
import { MAP_VERSION } from '../../imports/api/common/repo-map/map.mjs'
import { repoKey, repoOf } from '../../imports/api/common/repo-map/address.mjs'
import { blockKeyOf, blockKeysOf, isBlocked, MAP_QUOTAS } from '../../imports/api/common/repo-map/setting.mjs'
import { SourceError } from './git-source.mjs'
import { createPace } from './pace.mjs'

const MIN = 60_000
const DAY = 24 * 60 * MIN
/** Why a repository's map is taken down: GitHub says it is not there for the public. */
export const GONE = Object.freeze(['not_found', 'closed', 'empty'])
export const KEEP = Object.freeze({
  // a kept map is shown as it is this long; after it, a visit asks GitHub whether the repository is still there and has
  // moved on (and a visitor may ask for that after `again`)
  fresh: 6 * 60 * MIN,
  again: 10 * MIN,
  // why a repository has no map, before it is asked again (too large: until it changes, or a day)
  wrong: { not_found: 10 * MIN, closed: 60 * MIN, empty: 10 * MIN, too_large: DAY, busy: 0, offline: 20_000, failed: 2 * MIN, no_room: 2 * MIN },
  days: 21,
  // a kept map is not shown past this long with no word from GitHub that its repository is still public
  unchecked: 3 * DAY,
  // a place in the line is kept this long after its time comes
  hold: 10 * MIN,
  // a reading waits this long for a server with memory to spare, then its visitor is told (a browser is kept on one server)
  held: 2 * MIN,
  // a map made ahead of time is looked at again after this long (before it is too old to show)
  ahead: 2 * DAY,
  lease: 45_000,
  running: 1,
  inMemory: 60,
  bytes: 900_000,
})

const keyOf = (repo) => `repo:${repoKey(repo)}`
const mapId = (repo, sha) => `map:${repoKey(repo)}@${sha}:${MAP_VERSION}`
const pack = (value) => gzipSync(Buffer.from(JSON.stringify(value)))
// (the driver's Binary holds a Buffer)
const bytesOf = (data) => (ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : Buffer.from(data.buffer))
const unpack = (data) => JSON.parse(gunzipSync(bytesOf(data), { maxOutputLength: 20_000_000 }).toString('utf8'))

/**
 * rows: the collection kept (a repository's row { _id: 'repo:…', repo, sha, branch, checkedAt, problem, busyUntil,
 * queueAt }, a map's { _id: 'map:…', data }, a removal's { _id: 'block:…' }); head(at), scan(at); quota: createWindowQuota's;
 * addressKey(address): a hash, never the address, or null for one that stands for many people; blocked(), quotas(): the
 * operator's settings now; room(): whether this server has the memory for a reading now; onMade(): counts one.
 */
export function createRepoMaps({ rows, head, scan, quota, addressKey = (a) => a, blocked = () => new Set(), quotas = () => MAP_QUOTAS, now = Date.now, keep = KEEP, pace = createPace({ rows, now, perHour: () => quotas().perHour }), room = () => true, onMade = () => {}, log = () => {} }) {
  const memory = new Map()
  const going = new Map()
  let running = 0

  const remember = (id, value) => {
    memory.delete(id)
    memory.set(id, value)
    if (memory.size > keep.inMemory) memory.delete(memory.keys().next().value)
    return value
  }
  async function kept(repo, sha) {
    if (!sha) return null
    const id = mapId(repo, sha)
    if (memory.has(id)) return remember(id, memory.get(id))
    const row = await rows.findOne({ _id: id })
    if (!row) return null
    try {
      const value = unpack(row.data)
      // looked at still: kept on (written at most once a day)
      if (row.expiresAt - now() < (keep.days - 1) * DAY) rows.updateMany({ _id: { $in: [id, keyOf(repo)] } }, { $set: { expiresAt: new Date(now() + keep.days * DAY) } }).catch(() => {})
      return remember(id, value)
    } catch {
      return null
    }
  }

  /** Whether an owner asked for no map of any of these: the setting's list, and what an administrator took out since. */
  async function isOut(...ats) {
    if (ats.some((at) => isBlocked(blocked(), at))) return true
    return Boolean(await rows.findOne({ _id: { $in: ats.flatMap(blockKeysOf) } }))
  }
  const named = (repo) => ({ repo, owner: repo.split('/')[0] })

  const inLine = (row) => Boolean(row?.queueAt && now() < row.queueAt + keep.hold)
  const waiting = (row) => ({ state: 'working', wait: Math.max(1, Math.ceil((row.queueAt - now()) / 1000)) })
  const problem = (code, ms = 0) => ({ state: 'problem', code, ...(ms && { retryAfter: Math.ceil(ms / 1000) }) })

  /**
   * Asks GitHub for the newest commit and reads it when it is new. paid: its place was taken already (prepare).
   * → { state: 'ready' | 'working' | 'problem', ... }
   */
  async function refresh(at, address, { paid = false } = {}) {
    const _id = keyOf(at.repo)
    let row = await rows.findOne({ _id })
    const paused = await pace.paused()
    if (paused) return problem('busy', paused)
    const known = Boolean(row?.sha)
    const placed = !known && inLine(row)
    if (placed && now() < row.queueAt) return waiting(row)

    // A question about a repository this server does not know costs its asker one of theirs, and is asked for before
    // anything is stored: names nobody has must not fill the database.
    const key = await addressKey(address)
    const { perAddressHour, perAddressDay, perDay } = quotas()
    const mine = key === null ? [] : [[`repo-map:${key}`, [{ count: perAddressHour, seconds: 3600 }, { count: perAddressDay, seconds: DAY / 1000 }]]]
    const all = [...mine, ['repo-map:all', [{ count: perDay, seconds: DAY / 1000 }]]]
    const taken = []
    const giveBack = async () => { for (const [k, windows] of taken) for (const w of windows) await quota.giveBack(k, w.seconds) }
    if (!known && !placed && !paid) for (const [k, windows] of all) {
      const got = await quota.take(k, windows)
      if (!got.allowed) {
        await giveBack()
        return problem(k === 'repo-map:all' ? 'full' : 'many', got.retryAfter * 1000)
      }
      taken.push([k, windows])
    }

    // one at a time for a repository, whichever server: the row is leased
    try {
      row = await rows.findOneAndUpdate(
        { _id, $or: [{ busyUntil: { $exists: false } }, { busyUntil: null }, { busyUntil: { $lt: now() } }] },
        { $set: { busyUntil: now() + keep.lease }, $setOnInsert: { repo: at.repo, expiresAt: new Date(now() + DAY) } },
        { upsert: true, returnDocument: 'after', includeResultMetadata: false },
      )
    } catch (error) {
      if (error?.code !== 11000) throw error
      row = null
    }
    if (!row) {
      await giveBack()
      return { state: 'working' }
    }
    const free = (fields = {}) => rows.updateOne({ _id }, { $set: { ...fields, busyUntil: null } })
    const settle = (fields) => rows.updateOne({ _id }, { $set: { queueAt: null, heldAt: null, ...fields, busyUntil: null, checkedAt: now(), expiresAt: new Date(now() + (fields.sha === null ? 1 : keep.days) * DAY) } })
    let cost = paid || placed ? 1 : 0
    try {
      if (known && !paid) {
        // a look for changes is never worth anyone's place: it waits for a quiet moment, and the map stays up
        // (it takes what a reading costs, and gives most of it back when there is no new commit)
        cost = 1
        if (!(await pace.spare(cost))) return await free().then(() => ({ state: 'working' }))
      } else if (!cost) {
        const got = await pace.place()
        if (got.paused || got.full) {
          await giveBack()
          await free()
          return got.paused ? problem('busy', got.paused) : problem('full', got.full)
        }
        cost = 1
        if (got.wait) {
          const queueAt = now() + got.wait
          await free({ queueAt })
          return waiting({ queueAt })
        }
      }
      // no memory here for a reading now: its place is kept, and whichever server is asked next takes it
      const hold = async () => {
        const heldAt = row.heldAt || now()
        if (now() - heldAt > keep.held) {
          await settle({ problem: 'no_room' })
          return problem('no_room', keep.wrong.no_room)
        }
        const queueAt = now() + 8000
        await free({ queueAt, heldAt })
        return waiting({ queueAt })
      }
      if (!known && (running >= keep.running || !room())) return await hold()

      const found = await head(at)
      const gone = async () => {
        await settle({ problem: 'blocked', sha: null })
        await rows.deleteMany({ key: repoKey(found.repo) })
        return problem('blocked')
      }
      if (await isOut(found)) return await gone()
      const have = await kept(found.repo, found.sha)
      if (have && cost === 1) await pace.back(0.8)
      if (!have) {
        // a new commit, and no memory for a reading here now: the map of the one before stays up
        if (known && (running >= keep.running || !room())) {
          await free({ okAt: now() })
          return { state: 'working' }
        }
        running += 1
        let value
        try {
          value = await scan(found)
        } catch (error) {
          // the memory went to something else: as when there was none to begin with
          if (error?.code !== 'no_room') throw error
          if (!known) return await hold()
          await free({ okAt: now() })
          return { state: 'working' }
        } finally {
          running -= 1
        }
        value = { ...value, madeAt: now() }
        const data = pack(value)
        if (data.length > keep.bytes) throw new SourceError('too_large')
        // (taken out while it was read)
        if (await isOut(at, found)) return await gone()
        const id = mapId(found.repo, found.sha)
        await rows.updateOne({ _id: id }, { $set: { data, key: repoKey(found.repo), expiresAt: new Date(now() + keep.days * DAY) } }, { upsert: true })
        // the commit before is not kept: an address shows the newest
        await rows.deleteMany({ key: repoKey(found.repo), _id: { $ne: id } })
        remember(id, value)
        onMade(value)
      }
      await settle({ repo: found.repo, sha: found.sha, branch: found.branch, problem: null, okAt: now() })
      await pace.answered()
      return { state: 'ready', repo: found.repo, value: await kept(found.repo, found.sha) }
    } catch (error) {
      const code = error instanceof SourceError ? error.code : 'failed'
      if (code === 'failed') log('[repo-map]', at.repo, error?.message)
      let wait = 0
      if (code === 'busy' || error?.refused) wait = await pace.refused((error.retryAfter || 0) * 1000)
      // a map already kept stays up when GitHub does not answer; one whose repository is gone or went private does not
      const gone = GONE.includes(code)
      if (gone && cost === 1) await pace.back(0.8)
      const was = await rows.findOne({ _id })
      await settle(gone ? { problem: code, sha: null } : { problem: code })
      if (gone && was?.sha) await rows.deleteMany({ key: repoKey(was.repo) })
      return problem(code, wait)
    }
  }
  /** One refresh for a repository on this server: callers share it. */
  function once(at, address, options) {
    const key = repoKey(at.repo)
    if (!going.has(key)) going.set(key, refresh(at, address, options).catch((error) => { log('[repo-map]', at.repo, error?.message); return problem('failed') }).finally(() => going.delete(key)))
    return going.get(key)
  }
  /** What a refresh answers within waitMs, else { state: 'working' }. */
  async function within(made, waitMs) {
    if (!waitMs) return { state: 'working' }
    let timer
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ state: 'working' }), waitMs) })
    const answer = await Promise.race([made, late])
    clearTimeout(timer)
    return answer
  }

  /**
   * A repository's map as it stands: what is kept, at once; else made now, waiting at most waitMs. check: the visitor
   * asks whether it has changed.
   * → { state: 'ready', repo, value } | { state: 'working', wait? (seconds in the line) } | { state: 'problem', code, retryAfter? }
   */
  async function get(at, { address = '', waitMs = 0, check = false } = {}) {
    const row = await rows.findOne({ _id: keyOf(at.repo) })
    if (await isOut(at, ...(row?.repo ? [named(row.repo)] : []))) return problem('blocked')
    const age = now() - (row?.checkedAt || 0)
    if (row?.sha) {
      const value = now() - (row.okAt || 0) < keep.unchecked ? await kept(row.repo, row.sha) : null
      if (value) {
        const old = { state: 'ready', repo: row.repo, value }
        if (age <= (check ? keep.again : row.problem ? Math.max(keep.again, keep.wrong[row.problem] || 0) : keep.fresh)) return old
        // a repository that has gone is not shown once more: its visitor waits a moment for the answer
        const answer = await within(once(at, address), waitMs)
        return answer.state === 'ready' || GONE.includes(answer.code) || answer.code === 'blocked' ? answer : old
      }
      // too long with no word, or its map has expired: as one this server does not know
      await rows.updateOne({ _id: row._id, sha: row.sha }, { $set: { sha: null } })
    } else if (inLine(row) && now() < row.queueAt) return waiting(row)
    else if (!inLine(row) && row?.problem && row.problem !== 'blocked' && age < (keep.wrong[row.problem] ?? MIN)) return problem(row.problem)
    return within(once(at, address), waitMs)
  }

  /**
   * Makes one map of a list ahead of time, or looks again at one made long ago, when nobody waits for a place.
   * → the repository, or null when there is nothing to do or no quiet moment
   */
  async function prepare(list) {
    for (const entry of list) {
      const [owner, name] = String(entry).split('/')
      const at = repoOf(owner, name ?? '')
      if (!at) continue
      const row = await rows.findOne({ _id: keyOf(at.repo) })
      if (row?.sha && now() - (row.okAt || 0) < keep.ahead) continue
      if (inLine(row) || row?.busyUntil > now() || (!row?.sha && row?.problem && now() - row.checkedAt < DAY)) continue
      if (await isOut(at)) continue
      if (running >= keep.running || !room() || !(await pace.spare(1))) return null
      await once(at, null, { paid: true })
      return at.repo
    }
    return null
  }

  /** A kept map only: nothing is read (a picture, a copy). → { repo, value } or null */
  async function peek(at) {
    const row = await rows.findOne({ _id: keyOf(at.repo) })
    if (!row?.sha || now() - (row.okAt || 0) >= keep.unchecked || (await isOut(at, named(row.repo)))) return null
    const value = await kept(row.repo, row.sha)
    return value ? { repo: row.repo, value } : null
  }

  /** Deletes what is kept of one entry: 'owner/name', or 'owner' for all of an owner's. */
  async function drop(entry) {
    const whole = !entry.includes('/')
    const row = whole ? null : await rows.findOne({ _id: `repo:${entry}` })
    await rows.deleteMany({ key: whole ? { $gte: `${entry}/`, $lt: `${entry}0` } : entry })
    // (asked for by its old name: the map is kept under the name it has now)
    if (row?.repo) await rows.deleteMany({ key: repoKey(row.repo) })
    await rows.deleteMany({ _id: whole ? { $gte: `repo:${entry}/`, $lt: `repo:${entry}0` } : `repo:${entry}` })
  }
  /** At start, so a new entry in the setting takes effect whole. */
  async function dropBlocked() {
    for (const entry of blocked()) await drop(entry)
  }
  /** Takes a repository or an owner out, or lets it in again: on every server from the next request. → the entry, or null */
  async function block(entry, { out = true, by = null } = {}) {
    const key = blockKeyOf(entry)
    if (!key) return null
    const word = key.slice('block:'.length)
    if (!out) await rows.deleteMany({ _id: key })
    else {
      // (a renamed one is taken out under both its names)
      const renamed = word.includes('/') ? (await rows.findOne({ _id: `repo:${word}` }))?.repo : null
      for (const w of new Set([word, ...(renamed ? [repoKey(renamed)] : [])])) {
        await rows.updateOne({ _id: `block:${w}` }, { $set: { taken: w, by, at: now() } }, { upsert: true })
        await drop(w)
      }
    }
    return word
  }
  return { get, peek, prepare, isOut, block, dropBlocked }
}
