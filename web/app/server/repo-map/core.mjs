// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// The maps this server keeps: one for a repository and a commit, whoever asked for it and however often it is looked
// at. A visit never stores anything; only a commit nobody has asked about before is read. One reading at a time for each
// repository (across servers, by a lease on its row), at most a few at once on a server, and so many an hour for an
// address and a minute and a day for everyone. No Meteor: collections, clock, reader and quota are passed in.
import { gunzipSync, gzipSync } from 'node:zlib'
import { MAP_VERSION } from '../../imports/api/common/repo-map/map.mjs'
import { repoKey } from '../../imports/api/common/repo-map/address.mjs'
import { isBlocked, MAP_QUOTAS } from '../../imports/api/common/repo-map/setting.mjs'
import { SourceError } from './git-source.mjs'

const MIN = 60_000
const DAY = 24 * 60 * MIN
export const KEEP = Object.freeze({
  // a kept map is shown at once; whether the repository has moved on is asked after this long, behind the page
  fresh: 10 * MIN,
  // why a repository has no map, before it is asked again (too large: until it changes, or a day)
  wrong: { not_found: 5 * MIN, empty: 10 * MIN, too_large: DAY, busy: MIN, offline: 20_000, failed: 2 * MIN },
  days: 21,
  // a kept map is not shown past this long with no word from GitHub that its repository is still public
  unchecked: 7 * DAY,
  lease: 45_000,
  running: 3,
  inMemory: 60,
  bytes: 900_000,
})

const keyOf = (repo) => `repo:${repoKey(repo)}`
const mapId = (repo, sha) => `map:${repoKey(repo)}@${sha}:${MAP_VERSION}`
const pack = (value) => gzipSync(Buffer.from(JSON.stringify(value)))
const unpack = (data) => JSON.parse(gunzipSync(Buffer.isBuffer(data) ? data : Buffer.from(data.buffer || data), { maxOutputLength: 20_000_000 }).toString('utf8'))

/**
 * rows: the collection kept (a repository's row { _id: 'repo:…', repo, sha, branch, checkedAt, problem, busyUntil }, a
 * map's { _id: 'map:…', data }); head(at), scan(at); quota: createWindowQuota's; addressKey(address): a keyed hash, never
 * the address; blocked(), quotas(): the operator's settings now; onMade(): counts one.
 */
export function createRepoMaps({ rows, head, scan, quota, addressKey = (a) => a, blocked = () => new Set(), quotas = () => MAP_QUOTAS, now = Date.now, keep = KEEP, onMade = () => {}, log = () => {} }) {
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

  /** Asks GitHub for the newest commit and reads it when it is new. → { state: 'ready' | 'problem', ... } */
  async function refresh(at, address) {
    const _id = keyOf(at.repo)
    const until = now() + keep.lease
    let known = false
    // one at a time for a repository, whichever server: the row is leased
    try {
      const row = await rows.findOneAndUpdate(
        { _id, $or: [{ busyUntil: { $exists: false } }, { busyUntil: null }, { busyUntil: { $lt: now() } }] },
        { $set: { busyUntil: until }, $setOnInsert: { repo: at.repo, expiresAt: new Date(now() + DAY) } },
        { upsert: true, returnDocument: 'after', includeResultMetadata: false },
      )
      if (!row) return { state: 'working' }
      known = Boolean(row.sha)
    } catch (error) {
      if (error?.code === 11000) return { state: 'working' }
      throw error
    }
    const settle = (fields) => rows.updateOne({ _id }, { $set: { ...fields, busyUntil: null, checkedAt: now(), expiresAt: new Date(now() + (fields.sha === null ? 1 : keep.days) * DAY) } })
    const refused = async (code, retryAfter) => {
      await rows.updateOne({ _id }, { $set: { busyUntil: null } })
      return { state: 'problem', code, retryAfter: retryAfter || 10 }
    }
    try {
      // asking GitHub about a repository this server does not know: cheap, so four times as many as readings
      if (!known) {
        const limits = quotas()
        const mine = await quota.take(`repo-look:${addressKey(address)}`, [{ count: 4 * limits.perAddressHour, seconds: 3600 }])
        const all = mine.allowed ? await quota.take('repo-look:all', [{ count: 4 * limits.perMinute, seconds: 60 }]) : mine
        if (!all.allowed) return await refused(mine.allowed ? 'crowded' : 'many', all.retryAfter)
      }
      const found = await head(at)
      if (isBlocked(blocked(), found)) {
        await settle({ problem: 'blocked', sha: null })
        return { state: 'problem', code: 'blocked' }
      }
      const have = await kept(found.repo, found.sha)
      if (!have) {
        // only a reading counts against an address: a map this server has is free to look at
        const limits = quotas()
        const mine = await quota.take(`repo-map:${addressKey(address)}`, [{ count: limits.perAddressHour, seconds: 3600 }, { count: limits.perAddressDay, seconds: 86400 }])
        const all = mine.allowed ? await quota.take('repo-map:all', [{ count: limits.perMinute, seconds: 60 }, { count: limits.perDay, seconds: 86400 }]) : mine
        if (!all.allowed || running >= keep.running) return await refused(mine.allowed ? 'crowded' : 'many', all.retryAfter)
        running += 1
        let value
        try {
          value = await scan(found)
        } finally {
          running -= 1
        }
        value = { ...value, madeAt: now() }
        const data = pack(value)
        if (data.length > keep.bytes) throw new SourceError('too_large')
        const id = mapId(found.repo, found.sha)
        await rows.updateOne({ _id: id }, { $set: { data, key: repoKey(found.repo), expiresAt: new Date(now() + keep.days * DAY) } }, { upsert: true })
        // the commit before is not kept: an address shows the newest
        await rows.deleteMany({ key: repoKey(found.repo), _id: { $ne: id } })
        remember(id, value)
        onMade(value)
      }
      await settle({ repo: found.repo, sha: found.sha, branch: found.branch, problem: null, okAt: now() })
      return { state: 'ready', repo: found.repo, value: await kept(found.repo, found.sha) }
    } catch (error) {
      const code = error instanceof SourceError ? error.code : 'failed'
      if (code === 'failed') log('[repo-map]', at.repo, error?.message)
      // a map already kept stays up when GitHub does not answer; one whose repository is gone or went private does not
      const gone = ['not_found', 'empty'].includes(code)
      const row = await rows.findOne({ _id })
      await settle(gone ? { problem: code, sha: null } : { problem: code })
      if (gone && row?.sha) await rows.deleteMany({ key: repoKey(row.repo) })
      return { state: 'problem', code }
    }
  }
  /** One refresh for a repository on this server: callers share it. */
  function once(at, address) {
    const key = repoKey(at.repo)
    if (!going.has(key)) going.set(key, refresh(at, address).catch((error) => { log('[repo-map]', at.repo, error?.message); return { state: 'problem', code: 'failed' } }).finally(() => going.delete(key)))
    return going.get(key)
  }

  /**
   * A repository's map as it stands: what is kept, at once; else made now, waiting at most waitMs.
   * → { state: 'ready', repo, value } | { state: 'working' } | { state: 'problem', code, retryAfter? }
   */
  async function get(at, { address = '', waitMs = 0 } = {}) {
    if (isBlocked(blocked(), at)) return { state: 'problem', code: 'blocked' }
    const row = await rows.findOne({ _id: keyOf(at.repo) })
    const age = now() - (row?.checkedAt || 0)
    if (row?.sha) {
      if (isBlocked(blocked(), { repo: row.repo, owner: row.repo.split('/')[0] })) return { state: 'problem', code: 'blocked' }
      const value = now() - (row.okAt || 0) < keep.unchecked ? await kept(row.repo, row.sha) : null
      if (value) {
        if (age > (row.problem ? keep.wrong[row.problem] || keep.fresh : keep.fresh)) once(at, address)
        return { state: 'ready', repo: row.repo, value }
      }
    } else if (row?.problem && row.problem !== 'blocked' && age < (keep.wrong[row.problem] ?? MIN)) return { state: 'problem', code: row.problem }
    const made = once(at, address)
    if (!waitMs) return { state: 'working' }
    let timer
    const late = new Promise((resolve) => { timer = setTimeout(() => resolve({ state: 'working' }), waitMs) })
    const answer = await Promise.race([made, late])
    clearTimeout(timer)
    return answer
  }

  /** A kept map only: nothing is read (a picture, a copy). → { repo, value } or null */
  async function peek(at) {
    if (isBlocked(blocked(), at)) return null
    const row = await rows.findOne({ _id: keyOf(at.repo) })
    if (!row?.sha || now() - (row.okAt || 0) >= keep.unchecked || isBlocked(blocked(), { repo: row.repo, owner: row.repo.split('/')[0] })) return null
    const value = await kept(row.repo, row.sha)
    return value ? { repo: row.repo, value } : null
  }

  /** Deletes what is kept of blocked repositories (at start, so a new entry in the setting takes effect whole). */
  async function dropBlocked() {
    for (const entry of blocked()) {
      const match = entry.includes('/') ? entry : { $gte: `${entry}/`, $lt: `${entry}0` }
      await rows.deleteMany({ key: match })
      await rows.deleteMany({ _id: entry.includes('/') ? `repo:${entry}` : { $gte: `repo:${entry}/`, $lt: `repo:${entry}0` } })
    }
  }
  return { get, peek, dropBlocked }
}

export async function ensureRepoMapIndexes(rows) {
  await rows.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  await rows.createIndex({ key: 1 }, { sparse: true })
}
