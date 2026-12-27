// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// POST /infra/k8s/snapshots: where a cluster's reporter sends what it read. Outbound from the
// cluster only; Slatebox never connects in. Checked in this order, the first failure answers:
//   429 too many refused tokens from one address (10 minutes)   401 no token, or not a live one
//   413 over 4 MB   400 not JSON, or not a snapshot this server reads
//   429 a second snapshot within a minute for one cluster (Retry-After)
//   202 { counts, nextInSeconds }: kept as that cluster's latest snapshot (the one before is replaced)
// What is kept is the allowlist (sanitize.mjs), never what was sent. The token is never logged,
// stored or echoed; log lines name the connection and the outcome only.
// Framework-free: routes.mjs passes the headers and a body reader in and writes the answer out. The
// body is read only after the token checks out, so a caller without one never makes the server take
// in 4 MB.
import { sanitizeSnapshot } from './sanitize.mjs'

export const INTAKE_LIMITS = Object.freeze({ bodyBytes: 4 * 1024 * 1024, minIntervalMs: 60_000, badAuthPerWindow: 20, badAuthWindowMs: 10 * 60_000, suggestedSeconds: 300 })

const answer = (status, body, headers = {}) => ({ status, body, headers })
const header = (headers, name) => {
  const want = name.toLowerCase()
  for (const [key, value] of Object.entries(headers || {})) if (key.toLowerCase() === want) return Array.isArray(value) ? value[0] : value
  return undefined
}

/** deps: { connections (connections.mjs), store: { connections, snapshots }, clock, limits, log } */
export function createIntake({ connections, store, clock = Date.now, limits = INTAKE_LIMITS, log = () => {}, held = async () => false }) {
  // refused tokens per address, in memory (each pod its own: a bound, not an exact count)
  const refusals = new Map()
  const refusedRecently = (ip, now) => {
    const row = refusals.get(ip)
    return Boolean(row && now - row.since < limits.badAuthWindowMs && row.count >= limits.badAuthPerWindow)
  }
  const refuse = (ip, now) => {
    const row = refusals.get(ip)
    if (!row || now - row.since >= limits.badAuthWindowMs) refusals.set(ip, { since: now, count: 1 })
    else row.count += 1
    if (refusals.size > 10_000) refusals.delete(refusals.keys().next().value)
  }

  async function handle({ headers = {}, rawBody, ip = '' }) {
    const now = clock()
    if (refusedRecently(ip, now)) return answer(429, { error: { code: 'rate_limited', message: 'Too many refused tokens from this address. Try again later.' } }, { 'Retry-After': String(Math.ceil(limits.badAuthWindowMs / 1000)) })
    const auth = String(header(headers, 'authorization') || '')
    const token = /^Bearer [^\s]+$/.test(auth) ? auth.slice(7) : ''
    const known = token ? await connections.authenticate(token) : null
    // held(ownerId): what this account has connected stands still (a student account's): its reporter is told nothing more
    const connection = known && !(await held(known.ownerId)) ? known : null
    if (!connection) {
      refuse(ip, now)
      log({ kind: 'k8s_snapshot_refused', code: 'bad_token' })
      return answer(401, { error: { code: 'bad_token', message: 'This reporter token is not valid. Install the reporter again from Slatebox.' } })
    }
    const got = typeof rawBody === 'function' ? await rawBody() : rawBody
    const body = Buffer.isBuffer(got) ? got : Buffer.from(String(got ?? ''))
    if (body.length > limits.bodyBytes) return answer(413, { error: { code: 'too_large', message: 'The snapshot is over 4 MB.' } })
    let parsed
    try {
      parsed = JSON.parse(body.toString('utf8'))
    } catch {
      return answer(400, { error: { code: 'bad_snapshot', message: 'The body is not JSON.' } })
    }
    let clean
    try {
      clean = sanitizeSnapshot(parsed)
    } catch (error) {
      return answer(400, { error: { code: 'bad_snapshot', message: error?.code === 'bad_snapshot' ? error.message : 'The body is not a snapshot.' } })
    }
    // one snapshot a minute for one cluster, claimed atomically (any number of pods)
    const claimed = await store.connections.findOneAndUpdate(
      { _id: connection._id, state: { $ne: 'revoked' }, $or: [{ lastSnapshotAt: null }, { lastSnapshotAt: { $lt: new Date(now - limits.minIntervalMs) } }] },
      { $set: { lastSnapshotAt: new Date(now), state: 'active', lastCounts: clean.counts } },
    )
    const row = claimed && 'value' in claimed && !('_id' in claimed) ? claimed.value : claimed
    if (!row) return answer(429, { error: { code: 'rate_limited', message: 'One snapshot a minute for one cluster.' } }, { 'Retry-After': String(Math.ceil(limits.minIntervalMs / 1000)) })
    const json = JSON.stringify(clean.snapshot)
    await store.snapshots.updateOne({ _id: connection._id }, { $set: { receivedAt: new Date(now), json, bytes: json.length, counts: clean.counts } }, { upsert: true })
    log({ kind: 'k8s_snapshot', connectionId: connection._id, bytes: body.length, ...(clean.dropped.length && { dropped: clean.dropped }) })
    return answer(202, { counts: clean.counts, nextInSeconds: limits.suggestedSeconds })
  }

  return { handle }
}
