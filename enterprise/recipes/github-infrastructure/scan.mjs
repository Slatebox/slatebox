// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// A repository's infrastructure facts at a commit, as cheaply as GitHub allows (as the code recipe's
// scan.mjs): the same commit as last time, no call; a later one, 1 compare and 1 contents call per
// changed infrastructure file (at most 60); otherwise 1 tarball call with only the infrastructure
// files (extract.mjs infraPath), files over 1 MB skipped. Facts are names only, kept in the ledger.
import { MAX_PATH, matchAny } from '/imports/api/common/architecture/glob.mjs'
import { infraFacts, infraPath } from './extract.mjs'

export const INFRA_SCAN = Object.freeze({ incrementalFiles: 60, v: 1 })
export const infraConfigKey = (config = {}) => JSON.stringify({ include: config.include || [], exclude: config.exclude || [], v: INFRA_SCAN.v })

/** Whether the scan reads this path for these settings. */
export function wantedInfra(path, config = {}) {
  if (path.length > MAX_PATH || !infraPath(path)) return false
  if (config.exclude?.length && matchAny(config.exclude, path)) return false
  if (config.include?.length && !matchAny(config.include, path)) return false
  return true
}

/** → { sha, configKey, facts, mode: 'same'|'incremental'|'full', changed, skipped } */
export async function infraFactsAt(github, repo, sha, { config = {}, stored = null } = {}) {
  const configKey = infraConfigKey(config)
  if (stored && stored.sha === sha && stored.configKey === configKey) return { ...stored, mode: 'same', changed: [], skipped: [] }
  if (stored?.sha && stored.configKey === configKey) {
    const cmp = await github.compare(repo, stored.sha, sha).catch((error) => {
      if (error?.code === 'not_found') return null
      throw error
    })
    // behind (a branch moved back): GitHub lists no files from where the two meet, so read it whole
    if (cmp && cmp.status !== 'diverged' && cmp.status !== 'behind' && !cmp.truncated) {
      const relevant = cmp.files.filter((f) => wantedInfra(f.path, config) || (f.previous && wantedInfra(f.previous, config)))
      if (relevant.length <= INFRA_SCAN.incrementalFiles) {
        const facts = { ...stored.facts }
        for (const f of relevant) {
          if (f.previous) delete facts[f.previous]
          if (f.status === 'removed' || !wantedInfra(f.path, config)) {
            delete facts[f.path]
            continue
          }
          const text = await github.contents(repo, f.path, sha)
          const got = text === null ? null : infraFacts(f.path, text)
          if (got && Object.keys(got).length) facts[f.path] = got
          else delete facts[f.path]
        }
        return { sha, configKey, facts, mode: 'incremental', changed: relevant.map((f) => f.path), skipped: [] }
      }
    }
  }
  const facts = {}
  const take = (path, text) => {
    if (!wantedInfra(path, config)) return
    const got = infraFacts(path, text)
    if (Object.keys(got).length) facts[path] = got
    else delete facts[path]
  }
  // each file as it is unpacked, where the session can (its text is not kept), else all of them after
  const { files, skipped } = await github.tarball(repo, sha, { want: (path) => wantedInfra(path, config), each: take })
  for (const [path, text] of files) take(path, text)
  return { sha, configKey, facts, mode: 'full', changed: [], skipped: (skipped || []).map((s) => s.path).slice(0, 50) }
}
