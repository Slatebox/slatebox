// How much memory a namespace lets one Slatebox pod use, read before the installer raises a limit nobody asked it to raise.
// A StatefulSet takes the old pod away before it makes the new one: a pod the namespace refuses would leave a running
// Slatebox down. Pure: targets/k8s.mjs reads the cluster.

const UNITS = { '': 1, m: 1e-3, k: 1e3, M: 1e6, G: 1e9, T: 1e12, P: 1e15, E: 1e18, Ki: 2 ** 10, Mi: 2 ** 20, Gi: 2 ** 30, Ti: 2 ** 40, Pi: 2 ** 50, Ei: 2 ** 60 }

/** A Kubernetes quantity ("2Gi", "1500M", "2147483648", "2e9") in Mi; null when it is not one. */
export function quantityMi(value) {
  const match = /^([0-9]+(?:\.[0-9]*)?|\.[0-9]+)(?:(m|[kMGTPE]|[KMGTPE]i)|[eE]([+-]?[0-9]+))?$/.exec(String(value ?? '').trim())
  if (!match) return null
  return (Number(match[1]) * (match[3] ? 10 ** Number(match[3]) : UNITS[match[2] ?? ''])) / 2 ** 20
}

const sum = (containers, which) => containers.reduce((total, container) => total + (quantityMi(container.resources?.[which]?.memory) ?? 0), 0)

/** Does a quota count a pod like ours: it runs without an end, has memory requests, and names no priority class? */
function countsUs(quota) {
  const scopes = [...(quota.spec?.scopes ?? []).map(scopeName => ({ scopeName, operator: 'Exists' })), ...(quota.spec?.scopeSelector?.matchExpressions ?? [])]
  return !scopes.some(({ scopeName, operator }) => ['Terminating', 'BestEffort', 'CrossNamespacePodAffinity'].includes(scopeName) || (scopeName === 'PriorityClass' && ['In', 'Exists'].includes(operator)))
}

/**
 * The largest memory limit, in Mi, the namespace allows the first of `containers` (the app; the others keep theirs), and
 * which kind of rule says so: { allowed, by }. No rule: { allowed: Infinity }. null when a rule cannot be read.
 *   items       the namespace's ResourceQuota and LimitRange objects
 *   containers  the pod's containers as they will be made
 *   pod         the pod that runs now and goes first (its memory comes back), or null
 */
export function memoryRoom(items, containers, pod = null) {
  const [app, ...others] = containers
  const beside = sum(others, 'limits')
  const request = quantityMi(app.resources.requests.memory)
  let room = { allowed: Infinity }
  let unknown = false
  const rule = (by, value, from = amount => amount) => {
    if (value === undefined || value === null) return
    const amount = quantityMi(value)
    if (amount === null) { unknown = true; return }
    const allowed = from(amount)
    if (allowed < room.allowed) room = { allowed, by }
  }
  const counted = pod && !['Succeeded', 'Failed'].includes(pod.status?.phase) ? sum(pod.spec?.containers ?? [], 'limits') : 0
  for (const item of items) {
    if (item.kind === 'ResourceQuota' && countsUs(item)) {
      const used = item.status?.used?.['limits.memory']
      const taken = used === undefined ? 0 : quantityMi(used)
      if (taken === null) unknown = true
      rule('quota', item.status?.hard?.['limits.memory'] ?? item.spec?.hard?.['limits.memory'], hard => hard - Math.max(0, taken - counted) - beside)
    }
    if (item.kind !== 'LimitRange') continue
    for (const limit of item.spec?.limits ?? []) {
      if (limit.type === 'Container') {
        rule('range', limit.max?.memory)
        rule('range', limit.maxLimitRequestRatio?.memory, ratio => request * ratio * 2 ** 20)
      }
      if (limit.type === 'Pod') {
        rule('range', limit.max?.memory, max => max - beside)
        rule('range', limit.maxLimitRequestRatio?.memory, ratio => (request + sum(others, 'requests')) * ratio * 2 ** 20 - beside)
      }
    }
  }
  return unknown ? null : room
}

const gb = mi => String(Math.max(0, Math.floor((mi / 1024) * 10 + 1e-9) / 10))

/** The plan's sentence when the namespace has no room for what Slatebox needs. */
export const noRoom = ({ allowed, by }, wanted) =>
  `This namespace allows ${gb(allowed)} GB for Slatebox. It needs ${gb(quantityMi(wanted))} GB: raise its ${by === 'quota' ? 'memory quota' : 'memory limit (LimitRange)'}.`

/** The plan's sentence when an install runs and the namespace's rules cannot be read: what stays, and the two ways on. */
export const rulesUnread = (kept, wanted, install) =>
  `The installer can't read this namespace's memory rules, so Slatebox keeps its limit of ${gb(quantityMi(kept))} GB. It needs ${gb(quantityMi(wanted))} GB: run ${install} --answers <file> with "size: { memory: ${wanted} }" in the file (the pod then asks its node for that much too), or let this account list resourcequotas and limitranges and run this again.`
