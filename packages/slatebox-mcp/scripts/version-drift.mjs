#!/usr/bin/env node
// Has slatebox-mcp changed since its last release without a new version? (agent reach 2026-12-13, B3)
//
// slatebox-mcp 0.22.1 was tagged 2026-12-08; by 2026-12-12 the package had changed in 17 files (create_presentation from
// a topic, three more methods, the tool text cleanup) and still said 0.22.1, so stdio users (the MCP registry, Glama,
// `npx -y slatebox-mcp`, the self-host installer) ran the old package under the same number as the new code.
//
// This compares the package with its last `slatebox-mcp@X.Y.Z` tag reachable from HEAD: when the files that are
// published (or that decide what is published) differ and package.json still names the tag's version, it warns. It
// never fails a ship (the shipping policy wants no new gates): it prints one line and exits 0. The release itself
// is `ship --release slatebox-mcp:<bump>` (docs/releasing.md), which moves the version, server.json, the README, the
// hosted server's version (web/app/server/mcp/mcp-release.json) and the installer's pin.
//
//   node packages/slatebox-mcp/scripts/version-drift.mjs [--json]
//
// The launch watch runs it; so may any preflight. Run from anywhere inside the repository.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const TAG_PREFIX = 'slatebox-mcp@'
export const PACKAGE_DIR = 'packages/slatebox-mcp'
// What is not the package: its tests, its changelog (a note is not a change), and this script.
export const NOT_PACKAGE = Object.freeze(['test', 'CHANGELOG.md', 'scripts'])

/**
 * The report. `git(args)` runs git at the repository root and answers its stdout (it throws when git fails);
 * `version` is package.json's version now.
 * → { status: 'ok' | 'drift' | 'no-tag', version, tag, files: [path], message }
 */
export function driftReport({ git, version }) {
  let tag = ''
  try { tag = git(['describe', '--tags', '--abbrev=0', '--match', `${TAG_PREFIX}[0-9]*`, 'HEAD']).trim() } catch { tag = '' }
  if (!tag) return { status: 'no-tag', version, tag: null, files: [], message: `slatebox-mcp ${version}: no ${TAG_PREFIX}* tag is reachable from HEAD, nothing to compare.` }
  const tagged = tag.slice(TAG_PREFIX.length)
  const files = git(['diff', '--name-only', tag, 'HEAD', '--', PACKAGE_DIR, ...NOT_PACKAGE.map((p) => `:(exclude)${PACKAGE_DIR}/${p}`)])
    .split('\n').map((line) => line.trim()).filter(Boolean)
  if (!files.length) return { status: 'ok', version, tag, files, message: `slatebox-mcp ${version}: unchanged since ${tag}.` }
  if (version !== tagged) return { status: 'ok', version, tag, files, message: `slatebox-mcp ${version}: ${files.length} files changed since ${tag}, and the version has moved.` }
  return {
    status: 'drift',
    version,
    tag,
    files,
    message: `warning: slatebox-mcp changed in ${files.length} file${files.length === 1 ? '' : 's'} since ${tag} and still says ${version}. ` +
      'stdio users get the old package under this number. Release it: ship --release slatebox-mcp:minor --release slatebox:patch.',
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
  const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  const { version } = JSON.parse(readFileSync(`${root}/${PACKAGE_DIR}/package.json`, 'utf8'))
  const report = driftReport({ git, version })
  if (process.argv.includes('--json')) console.log(JSON.stringify(report))
  else (report.status === 'drift' ? console.warn : console.log)(report.message)
}
