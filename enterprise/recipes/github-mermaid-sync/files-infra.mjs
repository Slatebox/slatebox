// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Sync to GitHub's infra layout: Living architecture: infrastructure's views of one repository, in
// its folder (docs/architecture/infra/ by default):
//   infra-overview/<repo>   overview.mmd
//   infra-cluster/<c>       clusters/<c>.mmd
//   infra-deploys/<repo>    deploys.mmd
//   infra-runtime           runtime.mmd
//   infra-drift             drift.md (a board, one way)
// each diagram with its page (.md) beside it. Live cloud connections stay read-only: only these views,
// drawn from the repository's own files (and what the clouds list), are written back.
import { kindFiles, normalFolder, slugText } from '../../common/recipes/repo-sync.mjs'
import { slateMapRows } from './files-generic.mjs'

const STEMS = Object.freeze({ 'infra-overview': 'overview', 'infra-deploys': 'deploys', 'infra-runtime': 'runtime', 'infra-drift': 'drift' })
const ORDER = Object.freeze(['infra-overview', 'infra-cluster', 'infra-deploys', 'infra-runtime', 'infra-drift'])

/**
 * The files one repository's infrastructure views keep. slateMap: the instance's; shareIdOf:
 * Map<slateId, shareId>; isPublic(shareId) → whether that slate is public.
 * → [{ shareId, role, key?, kind, file, page?, name, public }]
 */
export function infraFilesFor({ repo, slateMap = {}, shareIdOf = new Map(), folder = 'docs/architecture/infra/', diagramFormat = 'mmd', pages = true, isPublic = () => false, names = new Map() }) {
  const dir = normalFolder(folder)
  const rows = slateMapRows(slateMap)
    .filter((r) => ORDER.includes(r.role))
    // a repository's own overview and deploys; every cluster, the runtime map and drift
    .filter((r) => !['infra-overview', 'infra-deploys'].includes(r.role) || r.key === repo)
    .sort((a, b) => ORDER.indexOf(a.role) - ORDER.indexOf(b.role) || `${a.key}`.localeCompare(`${b.key}`))
  const out = []
  const used = new Set()
  for (const r of rows) {
    const shareId = shareIdOf.get(r.slateId)
    if (!shareId || out.some((f) => f.shareId === shareId)) continue
    const kind = r.role === 'infra-drift' ? 'board' : 'diagram'
    let stem = r.role === 'infra-cluster' ? `clusters/${slugText(r.key, 60) || 'cluster'}` : STEMS[r.role]
    if (used.has(stem)) stem = `${stem}-${shareId.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8)}`
    used.add(stem)
    const [main, page] = kindFiles(kind, { diagramFormat, pages })
    out.push({ shareId, role: r.role, ...(r.key && { key: r.key }), kind, file: `${dir}${stem}.${main}`, ...(page && { page: `${dir}${stem}.${page}` }), name: String(names.get(shareId) || r.role).slice(0, 120), public: isPublic(shareId) === true })
  }
  return out
}
