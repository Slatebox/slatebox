// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
//
// One repository read and mapped, in a process of its own: it downloads, unpacks and parses what strangers wrote, so it
// has its own memory, none of the server's environment, and is ended when its time is up, whatever it is doing. This file
// is the source; scripts/repo-map-worker.mjs bundles it (with what it imports) into private/repo-map/worker.cjs, which
// is what the server runs (scan.mjs). Nothing of the repository is ever run.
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

// the job is put before the program on its input (scan.mjs); a test that imports this file sets none
const job = globalThis.repoMapJob
if (job?.at) {
  const answer = (reply) => process.stdout.write(JSON.stringify(reply), () => process.exit(0))
  // (what a file holds would not fit: the same repository would not fit a minute later either)
  const full = (error) => /allocation failed|out of memory|Invalid (?:string|array|typed array) length|Cannot create a string longer/i.test(error?.message || '')
  readMap(job.at, { deadline: job.deadline })
    .then((value) => answer({ ok: true, value }))
    .catch((error) => answer({ ok: false, code: error instanceof SourceError ? error.code : full(error) ? 'too_large' : 'failed', retryAfter: error?.retryAfter || 0, refused: Boolean(error?.refused), message: String(error?.message || error).slice(0, 300) }))
}
