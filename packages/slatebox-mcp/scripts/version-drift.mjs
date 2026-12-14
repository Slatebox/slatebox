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
//
// Agent surface audit 2026-12-14 (C5): the installer drifted the same way. npm's slatebox@0.7.3 pins slatebox-mcp
// 0.23.2 while main's 0.7.3 pins 0.23.3, so `npx slatebox exec` ran the older client under the same number. The
// script now reports every package in PACKAGES (slatebox-mcp, then the installer packages/slatebox), each against its
// own tag.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

export const TAG_PREFIX = 'slatebox-mcp@'
export const PACKAGE_DIR = 'packages/slatebox-mcp'
// What is not the package: its tests, its changelog (a note is not a change), and this script.
export const NOT_PACKAGE = Object.freeze(['test', 'CHANGELOG.md', 'scripts'])

// Each package this checks, with its tag, its directory, what is not the package, and the release that fixes a drift.
export const PACKAGES = Object.freeze([
  Object.freeze({ name: 'slatebox-mcp', tagPrefix: TAG_PREFIX, dir: PACKAGE_DIR, notPackage: NOT_PACKAGE, release: 'ship --release slatebox-mcp:minor --release slatebox:patch' }),
  // the installer: package.json carries its slatebox-mcp pin, so a moved pin under the same version is a drift
  Object.freeze({ name: 'slatebox', tagPrefix: 'slatebox@', dir: 'packages/slatebox', notPackage: Object.freeze(['test', 'CHANGELOG.md']), release: 'ship --release slatebox:patch' }),
])

/**
 * The report. `git(args)` runs git at the repository root and answers its stdout (it throws when git fails);
 * `version` is package.json's version now.
 * → { status: 'ok' | 'drift' | 'no-tag', version, tag, files: [path], message }
 */
export function driftReport({ git, version, pkg = PACKAGES[0] }) {
  const { name, tagPrefix, dir, notPackage, release } = pkg
  let tag = ''
  try { tag = git(['describe', '--tags', '--abbrev=0', '--match', `${tagPrefix}[0-9]*`, 'HEAD']).trim() } catch { tag = '' }
  if (!tag) return { package: name, status: 'no-tag', version, tag: null, files: [], message: `${name} ${version}: no ${tagPrefix}* tag is reachable from HEAD, nothing to compare.` }
  const tagged = tag.slice(tagPrefix.length)
  const files = git(['diff', '--name-only', tag, 'HEAD', '--', dir, ...notPackage.map((p) => `:(exclude)${dir}/${p}`)])
    .split('\n').map((line) => line.trim()).filter(Boolean)
  if (!files.length) return { package: name, status: 'ok', version, tag, files, message: `${name} ${version}: unchanged since ${tag}.` }
  if (version !== tagged) return { package: name, status: 'ok', version, tag, files, message: `${name} ${version}: ${files.length} files changed since ${tag}, and the version has moved.` }
  return {
    package: name,
    status: 'drift',
    version,
    tag,
    files,
    message: `warning: ${name} changed in ${files.length} file${files.length === 1 ? '' : 's'} since ${tag} and still says ${version}. ` +
      `${name === 'slatebox' ? 'npx slatebox users' : 'stdio users'} get the old package under this number. Release it: ${release}.`,
  }
}

/** Every package's report; `versionOf(pkg)` answers that package's package.json version now. */
export const driftReports = ({ git, versionOf }) => PACKAGES.map((pkg) => driftReport({ git, version: versionOf(pkg), pkg }))

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim()
  const git = (args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
  const versionOf = (pkg) => JSON.parse(readFileSync(`${root}/${pkg.dir}/package.json`, 'utf8')).version
  const reports = driftReports({ git, versionOf })
  if (process.argv.includes('--json')) console.log(JSON.stringify(reports))
  else for (const report of reports) (report.status === 'drift' ? console.warn : console.log)(report.message)
}
