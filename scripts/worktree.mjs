#!/usr/bin/env node
// A worktree that can run the suites, in under a minute (MIT, dev support):
//   npm run wt -- <path> [--ref <ref>] [--engine <sha>] [--engine-repo <dir>] [--no-fetch]
//
// 1. git worktree add --detach <path> <ref> (default: the remote's main, fetched first).
// 2. Real installs, not links: root and web/app node_modules are APFS clones (cp -c; a reflink copy
//    elsewhere) of a cache at ~/.cache/slatebox-modules keyed by each lockfile's hash (and the Node
//    major, platform and arch). On a miss, npm ci --ignore-scripts runs once and fills the cache.
//    web/app installs in a staging folder there, because its slateboxjs is file:../../../slateboxjs-v2,
//    a path relative to where the checkout sits.
// 3. One engine: a detached worktree of the engine repo at ~/.cache/slatebox-engine/<sha> (outside
//    the engine repo), built once per sha (npm run build stamps dist/BUILD.json with that sha, clean).
//    Default sha: the engine's origin/main, which is what the next ship consumes.
// 4. npm run engine:link to that engine, then npm run doctor. Exits 1 unless the doctor says
//    "one engine: ok" and "installs: ok".
//
// Every side effect goes through `io`, so scripts/worktree.test.mjs runs it with a fake fs and git.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const USAGE = 'usage: npm run wt -- <path> [--ref <ref>] [--engine <sha>] [--engine-repo <dir>] [--no-fetch]'
const COMPLETE = '.complete.json'

/** argv (after the script) → { path, ref, engine, engineRepo, fetch } */
export function parseArgs(argv) {
  const out = { path: null, ref: null, engine: null, engineRepo: null, fetch: true }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    const value = () => {
      const next = argv[++i]
      if (!next || next.startsWith('--')) throw new Error(`${arg} needs a value\n${USAGE}`)
      return next
    }
    if (arg === '--ref') out.ref = value()
    else if (arg === '--engine') out.engine = value()
    else if (arg === '--engine-repo') out.engineRepo = value()
    else if (arg === '--no-fetch') out.fetch = false
    else if (arg.startsWith('--')) throw new Error(`unknown option ${arg}\n${USAGE}`)
    else if (out.path) throw new Error(`one path only\n${USAGE}`)
    else out.path = arg
  }
  if (!out.path) throw new Error(USAGE)
  return out
}

/**
 * The cache key of one lockfile: its contents, the Node major, platform and arch (native modules differ).
 * The project's own version is left out: a release bumps it in the lockfile but installs nothing new.
 */
export function cacheKey(lockText, { platform, arch, nodeVersion }) {
  const major = String(nodeVersion).replace(/^v/, '').split('.')[0]
  let text = lockText
  try {
    const lock = JSON.parse(lockText)
    delete lock.version
    if (lock.packages?.['']) delete lock.packages[''].version
    text = JSON.stringify(lock)
  } catch {}
  return createHash('sha256').update(`slatebox-modules v1\n${platform}-${arch}-node${major}\n`).update(text).digest('hex').slice(0, 16)
}

/** The node_modules folders an install of this lockfile makes, relative to its root ('node_modules' first). */
export function modulesDirs(lock) {
  const dirs = new Set(['node_modules'])
  for (const key of Object.keys(lock?.packages || {})) {
    if (!key || key.startsWith('node_modules/') || key.startsWith('../') || key.startsWith('/')) continue
    const at = key.indexOf('/node_modules/')
    if (at > 0 && !key.slice(0, at).includes('node_modules')) dirs.add(key.slice(0, at) + '/node_modules')
  }
  return [...dirs]
}

/** The copy command: clonefile on macOS (copy-on-write, real directories), a reflink copy elsewhere. */
export const cloneCommand = platform => (platform === 'darwin' ? ['cp', '-cR'] : ['cp', '-R', '--reflink=auto'])

const NPM_CI = ['ci', '--ignore-scripts', '--no-audit', '--no-fund']

/**
 * Puts real node_modules for one lockfile into `checkout`, from the cache (a hit) or from one npm ci
 * that also fills the cache (a miss). kind: 'root' and 'engine' install in place on a miss; 'app'
 * (web/app) installs in a staging folder in the cache. → { hit, entry, key, dirs }
 */
export function ensureModules({ kind, checkout, lockRel, cacheRoot, io }) {
  const appDir = dirname(join(checkout, lockRel))
  const lockText = io.readFile(join(checkout, lockRel))
  const lock = JSON.parse(lockText)
  const key = cacheKey(lockText, io)
  const entry = join(cacheRoot, `${kind}-${key}`)
  const [cp, ...cpArgs] = cloneCommand(io.platform)
  const clone = (from, to) => {
    io.mkdir(dirname(to))
    io.run(cp, [...cpArgs, from, to])
  }
  let hit = io.exists(join(entry, COMPLETE))
  let installedInPlace = false
  if (!hit) {
    const partial = `${entry}.partial-${io.pid}`
    io.rm(partial)
    io.mkdir(partial)
    let dirs
    if (kind === 'app') {
      dirs = ['node_modules']
      const stageApp = join(partial, 'stage/checkout/web/app')
      io.mkdir(stageApp)
      for (const file of ['package.json', 'package-lock.json', '.npmrc'])
        if (io.exists(join(appDir, file))) io.writeFile(join(stageApp, file), io.readFile(join(appDir, file)))
      // A file: dependency points outside the checkout; give npm ci a stand-in made from the lockfile.
      const pkg = JSON.parse(io.readFile(join(appDir, 'package.json')))
      for (const spec of Object.values({ ...pkg.dependencies, ...pkg.devDependencies, ...pkg.optionalDependencies })) {
        if (typeof spec !== 'string' || !spec.startsWith('file:')) continue
        const rel = spec.slice('file:'.length)
        const target = resolve(stageApp, rel)
        if (relative(partial, target).startsWith('..')) throw new Error(`web/app's ${spec} points outside the staging folder`)
        const locked = lock.packages?.[rel] || {}
        io.mkdir(target)
        io.writeFile(join(target, 'package.json'), JSON.stringify({ name: locked.name, version: locked.version, license: locked.license, dependencies: locked.dependencies || {} }, null, 2))
      }
      io.log(`  ${kind}: cache miss (${key}), npm ci --ignore-scripts in a staging folder`)
      io.run('npm', NPM_CI, { cwd: stageApp })
      io.rename(join(stageApp, 'node_modules'), join(partial, 'node_modules'))
      io.rm(join(partial, 'stage'))
    } else {
      dirs = modulesDirs(lock)
      io.log(`  ${kind}: cache miss (${key}), npm ci --ignore-scripts`)
      io.run('npm', NPM_CI, { cwd: appDir })
      installedInPlace = true
      for (const dir of dirs) if (io.exists(join(appDir, dir))) clone(join(appDir, dir), join(partial, dir))
    }
    io.writeFile(join(partial, COMPLETE), JSON.stringify({ kind, key, lockRel, dirs: dirs.filter(dir => io.exists(join(partial, dir))), at: io.now() }, null, 2))
    try {
      io.rename(partial, entry)
    } catch (error) {
      // Another worktree filled the same entry first: keep theirs.
      if (!io.exists(join(entry, COMPLETE))) throw error
      io.rm(partial)
    }
  } else io.log(`  ${kind}: cache hit (${key})`)
  const { dirs } = JSON.parse(io.readFile(join(entry, COMPLETE)))
  if (!installedInPlace)
    for (const dir of dirs) {
      if (io.exists(join(appDir, dir))) throw new Error(`${join(appDir, dir)} exists already: give npm run wt a new path`)
      clone(join(entry, dir), join(appDir, dir))
    }
  return { hit, entry, key, dirs }
}

/** The engine repo: --engine-repo, $SLATEBOX_ENGINE_REPO, or slateboxjs / slateboxjs-v2 beside the app's main checkout. */
export function findEngineRepo({ engineRepo, mainCheckout, env, io }) {
  const candidates = engineRepo ? [engineRepo] : env.SLATEBOX_ENGINE_REPO ? [env.SLATEBOX_ENGINE_REPO] : ['slateboxjs', 'slateboxjs-v2'].map(name => join(dirname(mainCheckout), name))
  const found = candidates.find(dir => io.exists(join(dir, '.git')))
  if (!found) throw new Error(`no engine repo (looked at ${candidates.join(', ')}): pass --engine-repo <dir> or set SLATEBOX_ENGINE_REPO`)
  return found
}

/** --engine <sha or ref>, or the engine's origin/main; → a full commit sha. */
export function resolveEngineSha({ engine, engineRepo, fetch, io }) {
  const git = (...args) => io.run('git', ['-C', engineRepo, ...args]).trim()
  const verify = ref => {
    try {
      return git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`)
    } catch {
      return ''
    }
  }
  if (engine && verify(engine)) return verify(engine)
  if (fetch) {
    try {
      git('fetch', '--quiet', 'origin', ...(engine ? [] : ['main']))
    } catch {
      io.log('  engine: fetch failed (offline?): using what the engine repo has')
    }
  }
  const sha = verify(engine || 'origin/main')
  if (!sha) throw new Error(`the engine repo ${engineRepo} has no commit ${engine || 'origin/main'}`)
  return sha
}

const readBuild = (io, dir) => {
  try {
    return JSON.parse(io.readFile(join(dir, 'dist/BUILD.json')))
  } catch {
    return null
  }
}

/** A built engine at <engineCache>/<sha>, made once per sha. → { dir, hit } */
export function ensureEngine({ sha, engineRepo, engineCache, modulesCache, io }) {
  const dir = join(engineCache, sha)
  const built = build => build && build.commit === sha && build.dirty === false
  if (built(readBuild(io, dir))) {
    io.log(`  engine: cache hit (${sha.slice(0, 8)})`)
    return { dir, hit: true }
  }
  if (io.exists(dir)) throw new Error(`${dir} exists but holds no clean build of ${sha.slice(0, 8)}: remove it with git -C ${engineRepo} worktree remove --force ${dir}`)
  const partial = `${dir}.partial-${io.pid}`
  io.mkdir(engineCache)
  io.log(`  engine: building ${sha.slice(0, 8)} (once per sha)`)
  io.run('git', ['-C', engineRepo, 'worktree', 'add', '--detach', partial, sha])
  try {
    ensureModules({ kind: 'engine', checkout: partial, lockRel: 'package-lock.json', cacheRoot: modulesCache, io })
    io.run('npm', ['run', 'build'], { cwd: partial })
    if (!built(readBuild(io, partial))) throw new Error(`the engine build at ${partial} did not stamp a clean ${sha.slice(0, 8)} in dist/BUILD.json`)
    io.run('git', ['-C', engineRepo, 'worktree', 'move', partial, dir])
  } catch (error) {
    if (!built(readBuild(io, dir))) {
      io.log(`  engine: build failed; left at ${partial} to read (remove with git -C ${engineRepo} worktree remove --force ${partial})`)
      throw error
    }
    // Another worktree built the same sha first: use theirs, drop ours.
    io.run('git', ['-C', engineRepo, 'worktree', 'remove', '--force', partial])
  }
  return { dir, hit: false }
}

/** The ref a new worktree starts from: --ref, else <remote>/main (community, the app's GitHub remote, then origin). */
export function defaultRef({ ref, appRepo, fetch, io }) {
  if (ref) return ref
  const remotes = io.run('git', ['-C', appRepo, 'remote']).split(/\s+/).filter(Boolean)
  const remote = ['community', 'origin'].find(name => remotes.includes(name))
  if (!remote) return 'HEAD'
  if (fetch) {
    try {
      io.run('git', ['-C', appRepo, 'fetch', '--quiet', remote, 'main'])
    } catch {
      io.log(`  fetch ${remote} main failed (offline?): using the last fetched ${remote}/main`)
    }
  }
  return `${remote}/main`
}

/** The whole command. → { path, ref, engineDir, doctor } */
export function makeWorktree(options, io) {
  const started = io.clock()
  const step = label => io.log(`[${((io.clock() - started) / 1000).toFixed(1)}s] ${label}`)
  const appRepo = io.appRepo
  const path = resolve(io.cwd, options.path)
  if (io.exists(path)) throw new Error(`${path} exists: npm run wt makes a new worktree`)
  const ref = defaultRef({ ref: options.ref, appRepo, fetch: options.fetch, io })
  step(`git worktree add --detach ${path} ${ref}`)
  io.run('git', ['-C', appRepo, 'worktree', 'add', '--detach', path, ref])
  step('installs')
  ensureModules({ kind: 'root', checkout: path, lockRel: 'package-lock.json', cacheRoot: io.modulesCache, io })
  ensureModules({ kind: 'app', checkout: path, lockRel: 'web/app/package-lock.json', cacheRoot: io.modulesCache, io })
  const engineRepo = findEngineRepo({ engineRepo: options.engineRepo, mainCheckout: io.mainCheckout, env: io.env, io })
  const sha = resolveEngineSha({ engine: options.engine, engineRepo, fetch: options.fetch, io })
  step(`engine ${sha.slice(0, 8)} from ${engineRepo}`)
  const { dir: engineDir } = ensureEngine({ sha, engineRepo, engineCache: io.engineCache, modulesCache: io.modulesCache, io })
  step('npm run engine:link')
  io.run('node', ['scripts/engine-link.mjs', engineDir], { cwd: path })
  step('npm run doctor')
  let doctor
  try {
    doctor = io.run('node', ['scripts/doctor.mjs'], { cwd: path })
  } catch (error) {
    doctor = String(error.stdout || error.message)
  }
  io.log(doctor.trimEnd())
  const clean = /^one engine: ok$/m.test(doctor) && /^installs: ok$/m.test(doctor)
  if (!clean) throw new Error(`the doctor is not clean in ${path} (read its report above)`)
  step(`ready: cd ${path} && git switch -c <branch>`)
  return { path, ref, engineDir, doctor }
}

/** The real io: node:fs and child processes. */
export function realIo({ root }) {
  const commonDir = execFileSync('git', ['-C', root, 'rev-parse', '--path-format=absolute', '--git-common-dir'], { encoding: 'utf8' }).trim()
  const cache = join(homedir(), '.cache')
  return {
    platform: process.platform,
    arch: process.arch,
    nodeVersion: process.version,
    pid: process.pid,
    env: process.env,
    cwd: process.env.INIT_CWD || process.cwd(),
    appRepo: root,
    mainCheckout: dirname(commonDir),
    modulesCache: process.env.SLATEBOX_MODULES_CACHE || join(cache, 'slatebox-modules'),
    engineCache: process.env.SLATEBOX_ENGINE_CACHE || join(cache, 'slatebox-engine'),
    now: () => new Date().toISOString(),
    clock: () => Date.now(),
    log: message => console.log(message),
    exists: path => existsSync(path),
    readFile: path => readFileSync(path, 'utf8'),
    writeFile: (path, text) => writeFileSync(path, text),
    mkdir: path => mkdirSync(path, { recursive: true }),
    rename: (from, to) => renameSync(from, to),
    // Only paths npm run wt made under its caches (a .partial-<pid> folder or a staging folder).
    rm: path => {
      const inside = [process.env.SLATEBOX_MODULES_CACHE || join(cache, 'slatebox-modules'), process.env.SLATEBOX_ENGINE_CACHE || join(cache, 'slatebox-engine')]
        .some(base => path.startsWith(base + sep))
      if (!inside || !/\.partial-\d+(\/stage)?$/.test(path)) throw new Error(`refusing to remove ${path}`)
      rmSync(path, { recursive: true, force: true })
    },
    run: (cmd, args, { cwd } = {}) => {
      // stderr streams through (npm ci and the build are slow; their progress shows); stdout is returned.
      return execFileSync(cmd, args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 64 * 1024 * 1024 })
    },
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..')
  try {
    makeWorktree(parseArgs(process.argv.slice(2)), realIo({ root }))
  } catch (error) {
    console.error(`! ${error.message}`)
    process.exitCode = 1
  }
}
