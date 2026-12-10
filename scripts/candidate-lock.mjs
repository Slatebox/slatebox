// The Cloud image's app lock: the committed web/app/package-lock.json with only SlateboxJS swapped for the engine
// tarball the ship packs (roscoe-k8s scripts/slatebox-ship.sh). MIT, plain Node.
//
// Why: the ship used to delete the lock and let `npm install --package-lock-only` resolve every dependency afresh, so
// each image took whatever was newest in every range at build time, not what the repository tested. On 2026-12-09 a
// ship died on a 404 for miniget 4.2.9, published six minutes earlier (the lock says 4.2.3). Now the lock is kept: npm
// resolves only the engine and anything new it brings, and `verify` refuses a lock in which any other locked package
// moved. The image installs it with `npm ci` (web/Dockerfile), which fails when the lock and package.json disagree.
//
//   node scripts/candidate-lock.mjs prepare <appRoot> <tarball>                  before `npm install --package-lock-only`
//   node scripts/candidate-lock.mjs verify <appRoot> <committedLock> <version>   after it
import { readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ENGINE = 'node_modules/slateboxjs'

// The engine's own rows: the link to the sibling checkout ('../../../slateboxjs-v2...') and the installed copy.
const engineRow = (key) => key === ENGINE || key.startsWith(`${ENGINE}/`) || key.startsWith('..')

/** The manifest and lock pointed at the tarball, every other locked row as committed. → { manifest, lock } */
export function prepareLock(manifest, lock, tarball) {
  if (!/^slateboxjs-[^/\\]+\.tgz$/.test(tarball || '')) throw new Error(`not an engine tarball name: ${tarball}`)
  if (!lock?.packages) throw new Error('the lock has no packages (lockfileVersion 2 or 3 expected)')
  const nextManifest = structuredClone(manifest)
  nextManifest.dependencies = { ...nextManifest.dependencies, slateboxjs: `file:./${tarball}` }
  const nextLock = structuredClone(lock)
  for (const key of Object.keys(nextLock.packages)) if (engineRow(key)) delete nextLock.packages[key]
  if (nextLock.packages['']?.dependencies) nextLock.packages[''].dependencies.slateboxjs = `file:./${tarball}`
  return { manifest: nextManifest, lock: nextLock }
}

/**
 * Every committed row (but the engine's) that the staged lock dropped or changed. → [{ key, was, now }] ([] = none).
 * New rows are allowed: they are what the engine tarball brings.
 */
export function lockDrift(committed, staged) {
  const drift = []
  for (const [key, row] of Object.entries(committed?.packages || {})) {
    if (key === '' || engineRow(key)) continue
    const next = staged?.packages?.[key]
    const was = row.link ? `link:${row.resolved}` : row.version
    if (!next) drift.push({ key, was, now: null })
    else if ((next.link ? `link:${next.resolved}` : next.version) !== was || (row.integrity && next.integrity !== row.integrity))
      drift.push({ key, was, now: next.link ? `link:${next.resolved}` : next.version })
  }
  return drift
}

/** The staged lock installs the tarball built as `version`, not a link. → null, or what is wrong. */
export function engineProblem(staged, version) {
  const row = staged?.packages?.[ENGINE]
  if (!row) return 'the lock has no slateboxjs'
  if (row.link) return `slateboxjs is still a link (${row.resolved})`
  if (row.version !== version) return `the lock has slateboxjs ${row.version}, expected ${version}`
  return null
}

function main(argv) {
  const read = (file) => JSON.parse(readFileSync(file, 'utf8'))
  const write = (file, data) => writeFileSync(file, JSON.stringify(data, null, 2) + '\n')
  const [mode, appRoot, a, b] = argv
  if (mode === 'prepare' && appRoot && a) {
    const out = prepareLock(read(join(appRoot, 'package.json')), read(join(appRoot, 'package-lock.json')), a)
    write(join(appRoot, 'package.json'), out.manifest)
    write(join(appRoot, 'package-lock.json'), out.lock)
    console.log(`package.json and package-lock.json point at ${a}; every other locked version kept`)
    return 0
  }
  if (mode === 'verify' && appRoot && a && b) {
    const staged = read(join(appRoot, 'package-lock.json'))
    const problem = engineProblem(staged, b)
    const drift = lockDrift(read(a), staged)
    if (problem) console.error(problem)
    if (drift.length) {
      console.error(`${drift.length} locked package(s) moved from the committed lock (nothing may resolve afresh at build time):`)
      for (const row of drift.slice(0, 20)) console.error(`  ${row.key}: ${row.was} -> ${row.now ?? 'removed'}`)
    }
    if (problem || drift.length) return 1
    const added = Object.keys(staged.packages).filter((key) => key && !engineRow(key) && !read(a).packages[key]).length
    console.log(`lock kept: slateboxjs ${b}, every committed version unchanged${added ? `, ${added} new row(s) from the engine` : ''}`)
    return 0
  }
  console.error('usage: candidate-lock.mjs prepare <appRoot> <tarball> | verify <appRoot> <committedLock> <version>')
  return 2
}

const invoked = (() => { try { return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url)) } catch { return false } })()
if (invoked) process.exitCode = main(process.argv.slice(2))
