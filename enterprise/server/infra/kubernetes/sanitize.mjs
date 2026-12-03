// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What the server keeps of a snapshot a reporter sends: the allowlist again, field by field, on the
// reduced shape collect.mjs makes. A key, field or kind not named here is dropped, whatever sent it
// (an old reporter, a changed one, or someone with a stolen connection token). So Secrets, ConfigMap
// data, env values and annotations can never be stored, even if they arrive.
import { RESOURCES, SNAPSHOT_VERSION } from './collect.mjs'

export const SANITIZE_LIMITS = Object.freeze({ perKind: 5000, total: 20000 })

const S = (max = 253) => (v) => (typeof v === 'string' && v ? v.slice(0, max) : undefined)
const I = (v) => (Number.isFinite(v) ? Math.trunc(v) : undefined)
const B = (v) => (typeof v === 'boolean' ? v : undefined)
const LABELS = (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const out = {}
  for (const [key, value] of Object.entries(v).slice(0, 20)) if (typeof value === 'string' && key.length <= 120 && !/^(__proto__|constructor|prototype)$/.test(key)) out[key] = value.slice(0, 63)
  return Object.keys(out).length ? out : undefined
}
const LIST = (each, max = 50) => (v) => (Array.isArray(v) ? v.slice(0, max).map(each).filter((x) => x !== undefined) : undefined)
const OBJ = (schema) => (v) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined
  const out = {}
  for (const [field, check] of Object.entries(schema)) {
    const value = check(v[field])
    if (value !== undefined && !(Array.isArray(value) && !value.length)) out[field] = value
  }
  return Object.keys(out).length ? out : undefined
}
const PORT_OR_NAME = (v) => I(v) ?? S(63)(v)

const WORKLOAD = {
  kind: (v) => (['Deployment', 'StatefulSet', 'DaemonSet'].includes(v) ? v : undefined),
  namespace: S(), name: S(), labels: LABELS, selector: LABELS, templateLabels: LABELS,
  replicas: I, readyReplicas: I, images: LIST(S(300), 20), ports: LIST(I, 20), serviceAccount: S(),
  configMaps: LIST(S()), claims: LIST(S()),
}

export const ITEM_SCHEMAS = Object.freeze({
  namespaces: { name: S(), labels: LABELS },
  nodes: { name: S(), labels: LABELS, providerID: S(300), ready: B, capacity: OBJ({ cpu: S(20), memory: S(20) }), kubeletVersion: S(40) },
  deployments: WORKLOAD,
  statefulsets: WORKLOAD,
  daemonsets: WORKLOAD,
  services: {
    namespace: S(), name: S(), labels: LABELS, type: S(20), selector: LABELS,
    ports: LIST(OBJ({ name: S(63), port: I, targetPort: PORT_OR_NAME, protocol: S(10) }), 20),
    externalName: S(), external: LIST(S(), 5),
  },
  ingresses: { namespace: S(), name: S(), className: S(), hosts: LIST(S(), 20), backends: LIST(OBJ({ host: S(), path: S(200), service: S(), port: PORT_OR_NAME })), tls: B },
  gateways: { namespace: S(), name: S(), className: S(), listeners: LIST(OBJ({ name: S(63), protocol: S(20), port: I, hostname: S() }), 20) },
  configmaps: { namespace: S(), name: S() },
  persistentvolumeclaims: { namespace: S(), name: S(), storageClass: S(), size: S(20), accessModes: LIST(S(30), 4), phase: S(20) },
})

const bad = (message) => Object.assign(new Error(message), { code: 'bad_snapshot' })

/** → { snapshot, counts, dropped } or throws bad_snapshot */
export function sanitizeSnapshot(input, { limits = SANITIZE_LIMITS } = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw bad('The snapshot is an object.')
  if (input.v !== SNAPSHOT_VERSION) throw bad(`This server reads snapshot version ${SNAPSHOT_VERSION}.`)
  if (!input.items || typeof input.items !== 'object') throw bad('The snapshot has no items.')
  const items = {}
  const counts = {}
  const truncated = {}
  const dropped = []
  let total = 0
  for (const key of Object.keys(input.items)) if (!ITEM_SCHEMAS[key]) dropped.push(String(key).slice(0, 40))
  for (const { key } of RESOURCES) {
    const list = Array.isArray(input.items[key]) ? input.items[key] : []
    const check = OBJ(ITEM_SCHEMAS[key])
    const kept = []
    for (const item of list) {
      if (kept.length >= limits.perKind || total >= limits.total) {
        truncated[key] = true
        break
      }
      const clean = check(item)
      if (!clean?.name) continue
      kept.push(clean)
      total += 1
    }
    if (input.truncated?.[key] === true) truncated[key] = true
    items[key] = kept
    counts[key] = kept.length
  }
  const skipped = {}
  for (const { key } of RESOURCES) {
    const reason = input.skipped?.[key]
    if (['not_installed', 'forbidden', 'error'].includes(reason)) skipped[key] = reason
  }
  const snapshot = {
    v: SNAPSHOT_VERSION,
    cluster: OBJ({ name: S(100), version: S(40) })(input.cluster) || {},
    collectedAt: typeof input.collectedAt === 'string' && !Number.isNaN(Date.parse(input.collectedAt)) ? new Date(input.collectedAt).toISOString() : null,
    items,
    ...(Object.keys(truncated).length && { truncated }),
    ...(Object.keys(skipped).length && { skipped }),
  }
  return { snapshot, counts, dropped }
}
