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
// resource in a region the person did not pick for that cloud.
const norm = (name) => `${name ?? ''}`.toLowerCase().replace(/[^a-z0-9]+/g, '')
const kindGroup = (kind) => (kind === 'cache' ? 'database' : kind)
export const DRIFT_LIMITS = Object.freeze({ items: 80 })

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
  const usedLive = new Set()
  for (const l of answered) {
    const kinds = new Set((l.kinds || []).map(kindGroup))
    const partial = new Set((l.partial || []).map(kindGroup))
    const regions = (l.regions || []).map((r) => `${r}`.toLowerCase())
    const unseen = (d) => partial.has(kindGroup(d.kind)) || Boolean(regions.length && d.region && !regions.includes(`${d.region}`.toLowerCase()))
    const running = (l.resources || []).map((r, k) => ({ ...r, at: `${l.provider}#${k}` }))
    for (const d of declared.filter((x) => x.provider === l.provider && kinds.has(kindGroup(x.kind)))) {
      const names = new Set([norm(d.name), norm(d.tfName)].filter(Boolean))
      const hit = running.find((r) => !usedLive.has(r.at) && kindGroup(r.kind) === kindGroup(d.kind) && names.has(norm(r.name)))
      if (hit) {
        usedLive.add(hit.at)
        matched.set(d.key, hit)
      } else if (!unseen(d)) items.push({ key: `drift:missing:${d.key}`, type: 'missing', provider: l.provider, kind: d.kind, name: d.name, repo: d.repo, env: d.env ?? null, resourceKey: d.key, file: d.file ?? null })
    }
    for (const r of running) {
      if (usedLive.has(r.at)) continue
      // only what a diagram is about (a cloud's own default network is not drift)
      if (r.kind === 'network' && /default/i.test(r.name)) continue
      items.push({ key: `drift:unmanaged:${l.provider}:${r.kind}:${norm(r.name) || r.id}`, type: 'unmanaged', provider: l.provider, kind: r.kind, name: r.name || r.id, region: r.region ?? null, id: r.id ?? null })
    }
  }
  const unique = items.filter((x, k, all) => all.findIndex((y) => y.key === x.key) === k)
  return { items: unique.slice(0, DRIFT_LIMITS.items), more: Math.max(0, unique.length - DRIFT_LIMITS.items), matched, checked }
}
