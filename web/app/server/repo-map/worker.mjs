// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// One repository read and mapped, in a thread of its own: it downloads, unpacks and parses what strangers wrote, so it
// has its own heap, none of the server's environment, and is ended when its time is up, whatever it is doing. This file
// is the source; scripts/repo-map-worker.mjs bundles it (with what it imports) into private/repo-map/worker.cjs, which
// is what the server runs (scan.mjs). Nothing of the repository is ever run.
import { parentPort, workerData } from 'node:worker_threads'
import { SourceError, openRepo } from './git-source.mjs'
import { planMap } from '../../imports/api/common/repo-map/map.mjs'
import { cardOf, layoutOf } from '../../imports/api/common/repo-map/layout.mjs'

export async function readMap(at, { deadline, open = openRepo, limits } = {}) {
  const t0 = Date.now()
  const repo = await open(at, { deadline, ...(limits && { limits }) })
  const plan = planMap({ repo: at.repo, sha: at.sha, branch: at.branch, paths: [...repo.paths.keys()] })
  const { files } = await repo.read(plan.read)
  const t1 = Date.now()
  const map = plan.finish(files, { truncated: repo.truncated })
  const layouts = map.boxes.length ? { wide: layoutOf(map, 'wide'), tall: layoutOf(map, 'tall'), card: cardOf(map) } : null
  return { map, layouts, ms: { read: t1 - t0, draw: Date.now() - t1 } }
}

if (parentPort && workerData?.at) {
  readMap(workerData.at, { deadline: workerData.deadline })
    .then((value) => parentPort.postMessage({ ok: true, value }))
    .catch((error) => parentPort.postMessage({ ok: false, code: error instanceof SourceError ? error.code : 'failed', message: String(error?.message || error).slice(0, 300) }))
}
