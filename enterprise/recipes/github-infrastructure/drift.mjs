// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Drift: what the repositories declare against what the connected clouds list as running, for the
// providers that answered this run (a provider that failed says nothing, so nothing is called missing
// because a cloud did not answer). Two kinds:
//   missing     in a repository, not running ("In the repo, not running")
//   unmanaged   running, in no repository ("Running, not in any repository")
// Matched by provider, kind (a cache and a database compare as one) and name, as people name things:
// case, dashes, dots and underscores aside. Nothing is called missing where the cloud's answer could not
// show it: a kind whose list may go on past what came back (live.partial: a further page, a cap), or a
// resource in a region the person did not pick for that cloud. Nothing is called missing either where
// the repository does not say the name: a name Terraform fills in ("${var.env}-web" is matched as
// "*-web", var.name as anything) or a block that makes any number (count, for_each); those claim what
// they match, and a kind declared under a name we cannot read is never called "not in any repository".
// What a cloud makes on its own for something declared (Kubernetes nodes, volumes and load balancers a
// cluster asks for, a server's own primary IP: live.resources[].auto) is never drift either. A cloud read
// only in some regions (live.regionScoped: AWS, Scaleway) never calls missing a declared resource whose
// region the repository does not say.
// Kubernetes (a connected cluster's reporter): its workloads are compared with the Deployments,
// StatefulSets and DaemonSets the repositories' manifests declare, and the Helm charts they install
// (a chart's workloads are named after it: "*<chart>*"). Only "Running, not in any repository": a manifest
// may be for another cluster, so a workload is never called missing (the reader marks its kind partial).
const norm = (name) => `${name ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '')
const kindGroup = (kind) => (kind === 'cache' ? 'database' : kind)
export const DRIFT_LIMITS = Object.freeze({ items: 80 })
const WORKLOADS = new Set(['Deployment', 'StatefulSet', 'DaemonSet'])

// What a repository runs in Kubernetes, as declared resources of the kubernetes provider: each workload
// its manifests name, and each Helm chart it installs as a name pattern
function k8sDeclared(m) {
  const out = []
  for (const c of m.clusters || []) {
    for (const [ns, list] of Object.entries(c.namespaces || {})) {
      for (const o of (list || []).filter((x) => WORKLOADS.has(x.kind))) out.push({ key: o.key, source: 'k8s', provider: 'kubernetes', kind: 'workload', name: o.name, ns, repo: m.repo, many: true, file: o.file ?? null })
    }
  }
  for (const chart of m.charts || []) out.push({ key: `chart:${m.repo}:${chart.name}`, source: 'helm', provider: 'kubernetes', kind: 'workload', name: chart.name, namePattern: `*${chart.name}*`, repo: m.repo, file: chart.file ?? null })
  return out
}

/**
 * models: the repositories' infrastructure models (model.mjs). live: [{ provider, ok, kinds: [kind],
 * partial?: [kind], regions?: [region], resources: [{ id, kind, name, region, status }] }]. → { items: [{ key, type, provider, kind, name, repo?,
 * env?, region?, resourceKey? }], matched: Map resourceKey → live resource, checked: [provider] }
 */
export function findDrift(models, live) {
  const answered = (live || []).filter((l) => l && l.ok)
  const checked = answered.map((l) => l.provider)
  const matched = new Map()
  const items = []
  const declared = models.flatMap((m) => (m.resources || []).filter((r) => r.source === 'tf' && checked.includes(r.provider)).map((r) => ({ ...r, repo: m.repo })))
  if (checked.includes('kubernetes')) declared.push(...models.flatMap(k8sDeclared))
  const usedLive = new Set()
  // a name pattern ("*-web") as a test on names as norm() leaves them
  const patternOf = (d) => {
    if (!d.namePattern) return null
    const pieces = `${d.namePattern}`.split('*').map(norm)
    return new RegExp(`^${pieces.join('.*')}$`)
  }
  for (const l of answered) {
    const kinds = new Set((l.kinds || []).map(kindGroup))
    const partial = new Set((l.partial || []).map(kindGroup))
    const regions = (l.regions || []).map((r) => `${r}`.toLowerCase())
    const unseen = (d) => partial.has(kindGroup(d.kind)) || Boolean(regions.length && (d.region ? !regions.includes(`${d.region}`.toLowerCase()) : l.regionScoped))
    const running = (l.resources || []).map((r, k) => ({ ...r, at: `${l.provider}#${k}` }))
    const anyName = new Set()
    for (const d of declared.filter((x) => x.provider === l.provider && kinds.has(kindGroup(x.kind)))) {
      const pattern = patternOf(d)
      if (pattern || d.many) {
        // the repository does not say how many or what they are called: what matches is accounted for
        if (pattern && pattern.source === '^.*$') anyName.add(kindGroup(d.kind))
        const names = new Set([norm(d.name), norm(d.tfName)].filter(Boolean))
        const hits = running.filter((r) => !usedLive.has(r.at) && kindGroup(r.kind) === kindGroup(d.kind) && (pattern ? pattern.test(norm(r.name)) : names.has(norm(r.name))))
        for (const r of hits) usedLive.add(r.at)
        if (hits.length) matched.set(d.key, hits[0])
        continue
      }
      const names = new Set([norm(d.name), norm(d.tfName)].filter(Boolean))
      const hit = running.find((r) => !usedLive.has(r.at) && kindGroup(r.kind) === kindGroup(d.kind) && names.has(norm(r.name)))
      if (hit) {
        usedLive.add(hit.at)
        matched.set(d.key, hit)
      } else if (!unseen(d)) items.push({ key: `drift:missing:${d.key}`, type: 'missing', provider: l.provider, kind: d.kind, name: d.name, repo: d.repo, env: d.env ?? null, resourceKey: d.key, file: d.file ?? null })
    }
    for (const r of running) {
      if (usedLive.has(r.at) || r.auto || anyName.has(kindGroup(r.kind))) continue
      // only what a diagram is about (a cloud's own default network is not drift)
      if (r.kind === 'network' && /default/i.test(r.name)) continue
      items.push({ key: `drift:unmanaged:${l.provider}:${r.kind}:${r.ns ? `${norm(r.ns)}/` : ''}${norm(r.name) || r.id}`, type: 'unmanaged', provider: l.provider, kind: r.kind, name: r.name || r.id, region: r.region ?? null, id: r.id ?? null, ...(r.ns && { ns: r.ns }) })
    }
  }
  const unique = items.filter((x, k, all) => all.findIndex((y) => y.key === x.key) === k)
  return { items: unique.slice(0, DRIFT_LIMITS.items), more: Math.max(0, unique.length - DRIFT_LIMITS.items), matched, checked }
}
