// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).
// Moved out of enterprise/ and relicensed to MIT by Slatebox LLC on 2026-11-30, so the
// architecture GitHub Action (Slatebox/architecture-action) can use it.
//
// A repository's facts at a commit, as cheaply as GitHub allows (catalog B0):
//   - the same commit as last time: no call
//   - a commit after the last one: 1 compare, then 1 contents call per changed file the scan reads
//     (at most 100), unless a context file changed (package.json, go.mod, CODEOWNERS, ...) or the
//     compare is truncated: then a full scan
//   - otherwise: 1 tarball call, only the paths the scan reads, files over 1 MB skipped
// Facts are paths and names (never file bodies), kept in the recipe's ledger between runs.
// github.at, where the session has one, is told of each context file as it is read (context.mjs readContext).
import { contextPath, patchContext } from './context.mjs'
import { extractFacts, extractsFromPath, openScan, wantedPath } from './model.mjs'

export const SCAN_LIMITS = Object.freeze({ incrementalFiles: 100 })
// v2 (2026-12-01): the evidence extractors (Dockerfiles, entry points, Meteor names, env key names,
// hosts, READMEs when readDocs is on) read files v1 facts lack: one full scan after the upgrade.
// v3 (2026-12-06): docs pages' titles and links, docs-site and plugin manifests, package descriptions.
export const scanConfigKey = (config = {}) => JSON.stringify({ include: config.include || [], exclude: config.exclude || [], ...(config.readDocs && { readDocs: true }), v: 3 })

const readsContext = (path, config) => Boolean(path) && contextPath(path) && wantedPath(path, config)
/** The changes to some context files (each { path, previous, status }), read at a commit, as patchContext takes them. */
async function contextChanges(github, repo, files, sha, config) {
  const changes = []
  for (const f of files) {
    if (f.previous) changes.push({ path: f.previous, text: null })
    changes.push({ path: f.path, text: f.status === 'removed' || !readsContext(f.path, config) ? null : await github.contents(repo, f.path, sha) })
  }
  return changes
}

/**
 * github: ctx.vendor.github; stored: { sha, configKey, facts, context } or null.
 * → { sha, configKey, facts, context, mode: 'same'|'incremental'|'full', changed: [paths], commits: [{ sha, message }], skipped }
 */
export async function factsAt(github, repo, sha, { config = {}, stored = null } = {}) {
  const configKey = scanConfigKey(config)
  if (stored && stored.sha === sha && stored.configKey === configKey) return { ...stored, mode: 'same', changed: [], commits: [], skipped: [] }
  if (stored?.sha && stored.configKey === configKey) {
    // A commit GitHub no longer has (history rewritten): a full scan instead.
    const cmp = await github.compare(repo, stored.sha, sha).catch((error) => {
      if (error?.code === 'not_found') return null
      throw error
    })
    if (!cmp) return { ...(await fullScan(github, repo, sha, config)), configKey, commits: [], changed: [] }
    const relevant = cmp.files.filter((f) => wantedPath(f.path, config) || (f.previous && wantedPath(f.previous, config)))
    let context = stored.context
    const contextFiles = relevant.filter((f) => readsContext(f.path, config) || readsContext(f.previous, config))
    if (contextFiles.length && contextFiles.length <= 20 && relevant.length <= SCAN_LIMITS.incrementalFiles && !cmp.truncated)
      context = patchContext(stored.context, await contextChanges(github, repo, contextFiles, sha, config), github.at)
    // behind: the commit asked for is older than the one kept (a pull request's base, a branch moved
    // back). GitHub compares from where the two meet, so it lists no files: the kept facts would be
    // taken as the older commit's. A full read instead.
    if (context && cmp.status !== 'diverged' && cmp.status !== 'behind' && !cmp.truncated && relevant.length <= SCAN_LIMITS.incrementalFiles) {
      const facts = { ...stored.facts }
      for (const f of relevant) {
        if (f.previous) delete facts[f.previous]
        if (f.status === 'removed') {
          delete facts[f.path]
          continue
        }
        if (!wantedPath(f.path, config) || (contextPath(f.path) && !extractsFromPath(f.path, config))) continue
        const text = await github.contents(repo, f.path, sha)
        if (text === null) delete facts[f.path]
        else facts[f.path] = extractFacts(f.path, text, config)
      }
      return { sha, configKey, facts, context, mode: 'incremental', changed: relevant.map((f) => f.path), commits: cmp.commits, skipped: [] }
    }
    const full = await fullScan(github, repo, sha, config)
    return { ...full, configKey, commits: cmp.commits, changed: cmp.files.map((f) => f.path) }
  }
  return { ...(await fullScan(github, repo, sha, config)), configKey, commits: [], changed: [] }
}

async function fullScan(github, repo, sha, config) {
  // each file as it is unpacked, where the session can (its text is not kept), else all of them after
  const scan = openScan(config)
  const { files, skipped } = await github.tarball(repo, sha, { want: (path) => wantedPath(path, config), each: scan.take })
  for (const [path, text] of files) scan.take(path, text)
  const { facts, context } = scan.finish(github.at)
  return { sha, facts, context, mode: 'full', skipped: skipped.map((s) => s.path).slice(0, 50) }
}

/** A pull request's head: the base ({ facts, context }) with its changed files read again at the head. → { facts, context, read, unread } */
export async function headFacts(github, repo, base, files, headSha, { config = {}, maxFiles = 60 } = {}) {
  const facts = { ...base.facts }
  const read = []
  const unread = []
  // Context files the pull request changes (a new package.json, CODEOWNERS): read at the head.
  const changes = await contextChanges(github, repo, files.filter((f) => readsContext(f.path, config) || readsContext(f.previous, config)).slice(0, 20), headSha, config)
  const context = changes.length ? patchContext(base.context, changes, github.at) ?? base.context : base.context
  for (const f of files) {
    if (f.previous) delete facts[f.previous]
    if (f.status === 'removed') {
      delete facts[f.path]
      continue
    }
    if (!wantedPath(f.path, config) || contextPath(f.path)) continue
    if (read.length >= maxFiles) {
      // past the cap: the file counts by its path only (its module is touched; its imports unknown)
      unread.push(f.path)
      if (!facts[f.path]) facts[f.path] = extractFacts(f.path, '', config)
      continue
    }
    const text = await github.contents(repo, f.path, headSha)
    read.push(f.path)
    if (text === null) delete facts[f.path]
    else facts[f.path] = extractFacts(f.path, text, config)
  }
  return { facts, context, read, unread }
}

