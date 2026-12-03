// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Slatebox cluster reporter: runs in one small pod, reads the cluster with its ServiceAccount
// (GET only, through kube-client.mjs; the ClusterRole allows get/list/watch and nothing else), and
// posts a snapshot OUT to Slatebox every few minutes. Nothing connects in to it: it opens no port.
// Its one write is that POST, to SLATEBOX_SNAPSHOT_URL, with its own token (SLATEBOX_TOKEN, from
// its Secret as an env var). It never logs the token, and never reads Secrets.
//   SLATEBOX_SNAPSHOT_URL      https://<server>/infra/k8s/snapshots (https only)
//   SLATEBOX_TOKEN             sbk8s.<connection>.<secret>
//   SLATEBOX_CLUSTER_NAME      the name given in Slatebox
//   SLATEBOX_INTERVAL_SECONDS  300 by default (at least 60)
/* eslint-disable no-console */
import { collect } from '../../server/infra/kubernetes/collect.mjs'
import { inClusterClient } from '../../server/infra/kubernetes/kube-client.mjs'

export const REPORTER_LIMITS = Object.freeze({ bodyBytes: 4 * 1024 * 1024 - 64 * 1024, minIntervalSeconds: 60, timeoutMs: 30_000 })
// what goes first when a snapshot is too large to send
const SHED_ORDER = ['configmaps', 'persistentvolumeclaims', 'nodes', 'daemonsets']

export function snapshotUrl(text) {
  let url
  try {
    url = new URL(text)
  } catch {
    throw new Error('SLATEBOX_SNAPSHOT_URL is not a URL.')
  }
  const local = url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)
  if (url.protocol !== 'https:' && !local) throw new Error('SLATEBOX_SNAPSHOT_URL must use https.')
  if (url.pathname !== '/infra/k8s/snapshots' || url.search || url.username || url.password) throw new Error('SLATEBOX_SNAPSHOT_URL must be <server>/infra/k8s/snapshots.')
  return url.href
}

/** The snapshot as a body under the size cap: drops the least useful lists first, and says so. */
export function fitBody(snapshot, { bodyBytes = REPORTER_LIMITS.bodyBytes } = {}) {
  let body = JSON.stringify(snapshot)
  const shed = { ...snapshot, items: { ...snapshot.items }, truncated: { ...(snapshot.truncated || {}) } }
  for (const key of SHED_ORDER) {
    if (Buffer.byteLength(body) <= bodyBytes) break
    shed.items[key] = []
    shed.truncated[key] = true
    body = JSON.stringify(shed)
  }
  if (Buffer.byteLength(body) > bodyBytes) throw new Error('The snapshot is too large to send even without ConfigMaps, claims, nodes and DaemonSets.')
  return body
}

/** One POST to Slatebox → { status, retryAfterSeconds } */
export async function send({ url, token, body, fetchImpl = fetch, timeoutMs = REPORTER_LIMITS.timeoutMs }) {
  const res = await fetchImpl(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, 'User-Agent': 'slatebox-k8s-reporter/0.1.0' },
    body,
    redirect: 'error',
    signal: AbortSignal.timeout(timeoutMs),
  })
  const retry = Number(res.headers?.get?.('retry-after'))
  return { status: res.status, retryAfterSeconds: Number.isFinite(retry) && retry > 0 ? retry : null }
}

/** One read-and-send. deps: { get, url, token, clusterName, fetchImpl, clock } */
export async function runOnce({ get, url, token, clusterName, fetchImpl, clock = Date.now }) {
  const snapshot = await collect(get, { clusterName, clock })
  return send({ url, token, body: fitBody(snapshot), fetchImpl })
}

export async function main(env = process.env) {
  const url = snapshotUrl(env.SLATEBOX_SNAPSHOT_URL)
  const token = String(env.SLATEBOX_TOKEN || '').trim()
  if (!/^sbk8s\.[a-f0-9]{24}\.[A-Za-z0-9_-]{43}$/.test(token)) throw new Error('SLATEBOX_TOKEN is missing or not a reporter token. Install the reporter again from Slatebox.')
  const interval = Math.max(REPORTER_LIMITS.minIntervalSeconds, Number(env.SLATEBOX_INTERVAL_SECONDS) || 300)
  const client = inClusterClient({ env })
  const clusterName = String(env.SLATEBOX_CLUSTER_NAME || '').slice(0, 100)
  let stopping = false
  for (const signal of ['SIGTERM', 'SIGINT']) process.on(signal, () => { stopping = true; process.exit(0) })
  while (!stopping) {
    let wait = interval
    try {
      const out = await runOnce({ get: client.get, url, token, clusterName })
      if (out.status === 401) console.error('[reporter] Slatebox refused the token. Disconnected? Install the reporter again from Slatebox.')
      else if (out.status >= 400) console.error(`[reporter] Slatebox answered ${out.status}.`)
      else console.log(`[reporter] snapshot sent (${out.status}).`)
      if (out.retryAfterSeconds) wait = Math.max(wait, out.retryAfterSeconds)
      if (out.status === 401) wait = Math.max(wait, 3600)
    } catch (error) {
      console.error('[reporter] this round failed:', String(error?.message || error).slice(0, 200))
    }
    // a little jitter so many clusters do not send at once
    await new Promise((resolve) => setTimeout(resolve, (wait + Math.floor(Math.random() * 15)) * 1000))
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error('[reporter]', String(error?.message || error).slice(0, 300))
    process.exit(1)
  })
}
