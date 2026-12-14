#!/usr/bin/env node
// Whether this checkout can run the suites (MIT, dev support). Prints where root
// node_modules/slateboxjs and web/app/node_modules/slateboxjs really point and each build's stamp
// (dist/BUILD.json: commit, dirty). Exit 1 when the app's engine is missing, when the two are different
// builds, when the app's engine was built from a dirty tree, when web/app lacks a dependency, or when a
// node_modules here is a link into another checkout (a shadow install: packages it lacks, or another
// version, resolve from somewhere else). `npm run engine:link -- <engineDir>` points both engine links at
// one build; `npm run wt -- <path>` makes a worktree with its own installs and engine (scripts/worktree.mjs).
//   npm run doctor
//   npm run doctor -- scripts/some.test.mjs   (also prints how to run that one file with its suite's flags)
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, realpathSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')

/** One link → { link, real, build } (real null when it is missing or dangling). */
export function engineAt(link) {
  let real = null
  try {
    real = realpathSync(link)
  } catch {}
  let build = null
  if (real && existsSync(join(real, 'dist/BUILD.json'))) {
    try {
      build = JSON.parse(readFileSync(join(real, 'dist/BUILD.json'), 'utf8'))
    } catch {}
  }
  return { link, real, build }
}

/** → { lines, problems } for the two engine links of a checkout. */
export function diagnose(base = root) {
  const app = engineAt(join(base, 'web/app/node_modules/slateboxjs'))
  const top = engineAt(join(base, 'node_modules/slateboxjs'))
  const stamp = ({ real, build }) => (!real ? 'MISSING' : build ? `${build.version} ${String(build.commit).slice(0, 8)}${build.dirty ? ' DIRTY' : ''} (${build.branch || 'no branch'}, ${build.builtAt || '?'})` : 'no dist/BUILD.json')
  const lines = [`web/app (bundled, used by tests): ${app.real || app.link}\n  ${stamp(app)}`, `root:                            ${top.real || top.link}\n  ${stamp(top)}`]
  const problems = []
  if (!app.real) problems.push('the app has no slateboxjs: run `npm run engine:link -- <engineDir>`')
  else if (app.build?.dirty) problems.push('the app\'s engine was built from a dirty tree: rebuild it from a clean commit')
  if (app.real && top.real && app.real !== top.real && app.build?.commit !== top.build?.commit)
    problems.push('two slateboxjs builds: run `npm run engine:link -- <engineDir>` so root tools see the same engine')
  return { lines, problems, app, top }
}

/** A node_modules that is a link to a directory outside `base` (another worktree's install), or null. */
export function foreignModules(base, modules) {
  let stat
  try {
    stat = lstatSync(modules)
  } catch {
    return null
  }
  if (!stat.isSymbolicLink()) return null
  let real
  try {
    real = realpathSync(modules)
  } catch {
    return `${relative(base, modules)} is a dangling link`
  }
  const rel = relative(realpathSync(base), real)
  return rel.startsWith('..') || rel.startsWith(sep) ? `${relative(base, modules)} links to ${real} (another checkout)` : null
}

/** web/app's direct dependencies npm reports missing, from `npm ls --depth=0 --json` output. */
export function missingDeps(lsJson) {
  const deps = (lsJson && lsJson.dependencies) || {}
  return Object.entries(deps).filter(([, info]) => info && info.missing).map(([name]) => name).sort()
}

// A linked install is the slow-npm-ci shortcut; npm run wt (scripts/worktree.mjs) gives a worktree real
// installs (APFS clones of a cache keyed by the lockfiles) and one clean engine in under a minute.
export const WT_FIX = 'make worktrees with `npm run wt -- <path>`, which gives each its own installs and engine from a cache'

/** → { problems } for the checkout's own installs: web/app's dependencies and shadow node_modules. */
export function diagnoseInstall(base = root, { ls = listAppDeps } = {}) {
  const problems = []
  for (const modules of [join(base, 'node_modules'), join(base, 'web/app/node_modules')]) {
    const foreign = foreignModules(base, modules)
    if (foreign) problems.push(`${foreign}: ${WT_FIX}, or run npm ci${modules.includes('web/app') ? ' --prefix web/app' : ''} in this checkout`)
  }
  if (!existsSync(join(base, 'web/app/node_modules'))) problems.push(`web/app has no node_modules: ${WT_FIX}, or run npm ci --prefix web/app`)
  else {
    const missing = missingDeps(ls(base))
    if (missing.length) problems.push(`web/app lacks ${missing.length} dependenc${missing.length === 1 ? 'y' : 'ies'} (${missing.slice(0, 8).join(', ')}${missing.length > 8 ? ', …' : ''}): run npm ci --prefix web/app`)
  }
  return { problems }
}

function listAppDeps(base) {
  try {
    return JSON.parse(execFileSync('npm', ['ls', '--prefix', join(base, 'web/app'), '--depth=0', '--json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 16 * 1024 * 1024 }))
  } catch (error) {
    // npm ls exits 1 when anything is missing or invalid, and still prints the JSON
    try {
      return JSON.parse(error.stdout)
    } catch {
      return null
    }
  }
}

export const SINGLE_FILE = 'run one test file with its suite\'s flags (--import ./scripts/one-engine.mjs, enterprise-resolve, …): `npm run doctor -- <file>` prints the command'

/** The command that runs one test file the way its root suite does, or null when no suite names it. */
export function singleFileCommand(file, scripts) {
  for (const [name, command] of Object.entries(scripts)) {
    if (!(name === 'test' || name.startsWith('test:')) || !command.split(/\s+/).includes(file)) continue
    const run = command.split(/&&|\|\||;/).map(part => part.trim()).find(part => part.split(/\s+/).includes(file))
    const at = run && run.indexOf(' --test')
    if (!run || !run.startsWith('node ') || at < 0) continue
    const flags = run.slice(0, at).trim()
    const concurrency = /--test-concurrency=\S+/.exec(run)
    return { suite: name, command: `${flags} --test${concurrency ? ' ' + concurrency[0] : ''} ${file}` }
  }
  return null
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { lines, problems } = diagnose()
  const install = diagnoseInstall()
  console.log(lines.join('\n'))
  for (const problem of [...problems, ...install.problems]) console.log(`! ${problem}`)
  if (!problems.length) console.log('one engine: ok')
  if (!install.problems.length) console.log('installs: ok')
  const scripts = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts
  for (const file of process.argv.slice(2)) {
    const found = singleFileCommand(file, scripts)
    console.log(found ? `${file} (${found.suite}):\n  ${found.command}` : `! ${file}: no root test:* suite names it`)
  }
  if (process.argv.length <= 2) console.log(SINGLE_FILE)
  process.exitCode = problems.length || install.problems.length ? 1 : 0
}
