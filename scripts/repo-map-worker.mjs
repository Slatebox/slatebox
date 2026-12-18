// The reader of public repositories (/map) as one file: server/repo-map/worker.mjs and everything it imports, bundled by
// esbuild into web/app/private/repo-map/worker.cjs, which the server runs in a worker thread (server/repo-map/scan.mjs).
// A worker cannot import from Meteor's own bundle, so it is given its source whole.
//
//   node scripts/repo-map-worker.mjs          checks the bundle is up to date
//   node scripts/repo-map-worker.mjs --write  remakes it (after a change to anything it holds)
//
// --write runs esbuild ESBUILD_VERSION through npx (no dependency of the app). The check needs no esbuild: it compares
// the hash of every source file the bundle was made from with the files now. scripts/repo-map-worker.test.mjs runs it.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ESBUILD_VERSION = '0.25.12'
const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'web/app')
export const ENTRY = join(app, 'server/repo-map/worker.mjs')
export const TARGET = join(app, 'private/repo-map/worker.cjs')

/** Every source file the entry reaches by its relative imports, sorted. */
export function sources(entry = ENTRY) {
  const seen = new Set()
  const walk = (file) => {
    if (seen.has(file)) return
    seen.add(file)
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(/(?:from|import)\s+'(\.[^']+)'/g)) walk(resolve(file, '..', spec))
  }
  walk(entry)
  return [...seen].sort()
}
export function stamp() {
  const hash = createHash('sha256')
  for (const file of sources()) hash.update(relative(app, file)).update('\0').update(readFileSync(file)).update('\0')
  return hash.digest('hex').slice(0, 24)
}
export const recorded = () => {
  try { return readFileSync(TARGET, 'utf8').match(/^\/\/ sources: ([0-9a-f]+)$/m)?.[1] ?? null } catch { return null }
}

export function write() {
  const dir = mkdtempSync(join(tmpdir(), 'repo-map-worker-'))
  try {
    const out = join(dir, 'worker.cjs')
    execFileSync('npx', ['--yes', `esbuild@${ESBUILD_VERSION}`, ENTRY, '--bundle', '--format=cjs', '--platform=node', '--target=node20', '--minify-syntax', '--minify-whitespace', '--legal-comments=none', '--log-level=warning', `--outfile=${out}`], { cwd: app, stdio: ['ignore', 'inherit', 'inherit'] })
    writeFileSync(TARGET, [
      '// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).',
      '// Made by scripts/repo-map-worker.mjs from server/repo-map/worker.mjs: do not edit by hand.',
      `// sources: ${stamp()}`,
      readFileSync(out, 'utf8'),
    ].join('\n'))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--write')) write()
  const ok = recorded() === stamp()
  console.log(ok ? 'private/repo-map/worker.cjs is up to date' : 'private/repo-map/worker.cjs is out of date: run node scripts/repo-map-worker.mjs --write')
  if (!ok) process.exitCode = 1
}
