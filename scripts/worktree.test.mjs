// npm run wt (scripts/worktree.mjs) against a fake fs and fake git/npm: the first worktree fills the
// install and engine caches (npm ci once per lockfile, one engine build per sha); the next one only
// clones. web/app installs in a staging folder (its file:../../../slateboxjs-v2 never reaches outside
// the cache), and an unclean doctor fails the command.
import assert from 'node:assert/strict'
import test from 'node:test'
import { dirname, join } from 'node:path'
import { USAGE, cacheKey, cloneCommand, makeWorktree, modulesDirs, parseArgs } from './worktree.mjs'

const SHA = 'e'.repeat(40)
const ROOT_LOCK = JSON.stringify({ packages: { '': {}, 'node_modules/react': {}, 'node_modules/slatebox-mcp': { link: true, resolved: 'packages/slatebox-mcp' }, 'packages/slatebox-mcp/node_modules/zod': {} } })
const APP_LOCK = JSON.stringify({ packages: { '': {}, 'node_modules/react-dom': {}, 'node_modules/slateboxjs': { link: true, resolved: '../../../slateboxjs-v2' }, '../../../slateboxjs-v2': { name: 'slateboxjs', version: '3.1.3', license: 'MIT', dependencies: { '@svgdotjs/svg.js': '3.2.8' } } } })
const APP_PKG = JSON.stringify({ name: 'slatebox-app', dependencies: { 'react-dom': '19.0.0', slateboxjs: 'file:../../../slateboxjs-v2' } })
const ENGINE_LOCK = JSON.stringify({ packages: { '': {}, 'node_modules/vite': {} } })

/** A fake machine: files (path → text), directories, and the commands run. */
function machine({ doctor = 'one engine: ok\ninstalls: ok\n' } = {}) {
  const files = new Map()
  const dirs = new Set(['/'])
  const calls = []
  const mkdir = path => {
    for (let at = path; !dirs.has(at); at = dirname(at)) dirs.add(at)
  }
  const write = (path, text) => {
    mkdir(dirname(path))
    files.set(path, text)
  }
  const under = (path, base) => path === base || path.startsWith(base + '/')
  const move = (from, to, copy) => {
    for (const dir of [...dirs]) if (under(dir, from)) dirs.add(to + dir.slice(from.length))
    for (const [path, text] of [...files]) if (under(path, from)) files.set(to + path.slice(from.length), text)
    mkdir(to)
    if (!copy) remove(from)
  }
  const remove = path => {
    for (const dir of [...dirs]) if (under(dir, path)) dirs.delete(dir)
    for (const file of [...files.keys()]) if (under(file, path)) files.delete(file)
  }
  const io = {
    platform: 'darwin',
    arch: 'arm64',
    nodeVersion: 'v26.8.1',
    pid: 4242,
    env: {},
    cwd: '/scratch',
    appRepo: '/src/app',
    mainCheckout: '/src/app',
    modulesCache: '/home/.cache/slatebox-modules',
    engineCache: '/home/.cache/slatebox-engine',
    now: () => '2026-12-14T00:00:00.000Z',
    clock: () => 0,
    log: () => {},
    exists: path => files.has(path) || dirs.has(path),
    readFile: path => {
      if (!files.has(path)) throw Object.assign(new Error(`ENOENT ${path}`), { code: 'ENOENT' })
      return files.get(path)
    },
    writeFile: write,
    mkdir,
    rename: (from, to) => {
      if (io.exists(to)) throw Object.assign(new Error(`EEXIST ${to}`), { code: 'EEXIST' })
      move(from, to)
    },
    rm: remove,
    run: (cmd, args, { cwd } = {}) => {
      calls.push({ cmd, args, cwd })
      const line = [cmd, ...args].join(' ')
      if (line === 'git -C /src/app remote') return 'community\norigin\n'
      if (line.startsWith('git -C /src/app fetch')) return ''
      if (line.startsWith('git -C /src/app worktree add --detach ')) {
        const path = args[5]
        write(join(path, 'package.json'), '{}')
        write(join(path, 'package-lock.json'), ROOT_LOCK)
        write(join(path, 'packages/slatebox-mcp/package.json'), '{}')
        write(join(path, 'web/app/package.json'), APP_PKG)
        write(join(path, 'web/app/package-lock.json'), APP_LOCK)
        return ''
      }
      if (line === 'git -C /src/slateboxjs fetch --quiet origin main') return ''
      if (line === 'git -C /src/slateboxjs rev-parse --verify --quiet origin/main^{commit}') return SHA + '\n'
      if (line.startsWith('git -C /src/slateboxjs worktree add --detach ')) {
        write(join(args[5], 'package-lock.json'), ENGINE_LOCK)
        return ''
      }
      if (line.startsWith('git -C /src/slateboxjs worktree move ')) return move(args[4], args[5]), ''
      if (line === 'npm ci --ignore-scripts --no-audit --no-fund') {
        const lock = JSON.parse(files.get(join(cwd, 'package-lock.json')))
        for (const dir of modulesDirs(lock)) write(join(cwd, dir, '.package-lock.json'), '{}')
        if (cwd.endsWith('web/app')) {
          // npm links the file: dependency; it must be there (the staging stand-in).
          assert.ok(files.has(join(cwd, '../../../slateboxjs-v2/package.json')), 'npm ci sees the file: dependency')
          write(join(cwd, 'node_modules/react-dom/package.json'), '{}')
        }
        return ''
      }
      if (line === 'npm run build') return write(join(cwd, 'dist/BUILD.json'), JSON.stringify({ commit: SHA, dirty: false })), ''
      if (cmd === 'cp') {
        assert.deepEqual(args.slice(0, -2), ['-cR'])
        const [from, to] = args.slice(-2)
        assert.ok(!io.exists(to), `cp target ${to} is new`)
        return move(from, to, true), ''
      }
      if (line.startsWith('node scripts/engine-link.mjs ')) return ''
      if (line === 'node scripts/doctor.mjs') return doctor
      throw new Error(`unexpected command: ${line} (cwd ${cwd})`)
    },
  }
  write('/src/slateboxjs/.git/HEAD', 'ref: refs/heads/main')
  return { io, files, dirs, calls }
}

const commands = (calls, match) => calls.filter(({ cmd, args }) => match([cmd, ...args].join(' ')))

test('parseArgs: a path and the options; a missing path or an unknown option is refused with the usage', () => {
  assert.deepEqual(parseArgs(['/s/wt-x']), { path: '/s/wt-x', ref: null, engine: null, engineRepo: null, fetch: true })
  assert.deepEqual(parseArgs(['/s/wt-x', '--ref', 'community/main', '--engine', 'abc123', '--no-fetch']), { path: '/s/wt-x', ref: 'community/main', engine: 'abc123', engineRepo: null, fetch: false })
  assert.throws(() => parseArgs([]), new RegExp(USAGE.replace(/[[\]]/g, '.')))
  assert.throws(() => parseArgs(['/s/x', '--engin', 'a']), /unknown option --engin/)
  assert.throws(() => parseArgs(['/s/x', '--engine']), /--engine needs a value/)
})

test('cacheKey: the lockfile, the Node major, platform and arch pick the entry; a Node minor or a release version bump does not', () => {
  const at = { platform: 'darwin', arch: 'arm64', nodeVersion: 'v26.8.1' }
  const key = cacheKey(ROOT_LOCK, at)
  assert.match(key, /^[0-9a-f]{16}$/)
  assert.equal(cacheKey(ROOT_LOCK, { ...at, nodeVersion: 'v26.9.0' }), key)
  // A release bumps the project's own version in the lockfile; the installs are the same.
  const bump = text => { const lock = JSON.parse(text); lock.version = '9.9.9'; lock.packages[''] = { ...lock.packages[''], version: '9.9.9' }; return JSON.stringify(lock, null, 2) }
  assert.equal(cacheKey(bump(ROOT_LOCK), at), key)
  const moved = JSON.parse(ROOT_LOCK)
  moved.packages['node_modules/react'] = { version: '19.0.1' }
  assert.notEqual(cacheKey(JSON.stringify(moved), at), key)
  assert.notEqual(cacheKey(ROOT_LOCK, { ...at, nodeVersion: 'v24.1.0' }), key)
  assert.notEqual(cacheKey(ROOT_LOCK, { ...at, platform: 'linux' }), key)
})

test('modulesDirs and cloneCommand: workspace node_modules come along; clonefile on macOS, reflink elsewhere', () => {
  assert.deepEqual(modulesDirs(JSON.parse(ROOT_LOCK)), ['node_modules', 'packages/slatebox-mcp/node_modules'])
  assert.deepEqual(modulesDirs(JSON.parse(APP_LOCK)), ['node_modules'])
  assert.deepEqual(cloneCommand('darwin'), ['cp', '-cR'])
  assert.deepEqual(cloneCommand('linux'), ['cp', '-R', '--reflink=auto'])
})

test('a cache miss runs npm ci once per lockfile and builds the engine once; the next worktree only clones', () => {
  const { io, files, dirs, calls } = machine()
  const first = makeWorktree(parseArgs(['wt-a']), io)
  assert.equal(first.path, '/scratch/wt-a')
  assert.equal(first.ref, 'community/main')
  assert.equal(first.engineDir, `/home/.cache/slatebox-engine/${SHA}`)
  const ci = commands(calls, line => line.startsWith('npm ci'))
  assert.deepEqual(ci.map(c => c.cwd), [
    '/scratch/wt-a', // root, in place
    `/home/.cache/slatebox-modules/app-${cacheKey(APP_LOCK, io)}.partial-4242/stage/checkout/web/app`, // web/app, staged
    `/home/.cache/slatebox-engine/${SHA}.partial-4242`, // the engine's own install, in its worktree
  ])
  assert.equal(commands(calls, line => line === 'npm run build').length, 1)
  assert.ok(commands(calls, line => line.startsWith(`git -C /src/slateboxjs worktree move /home/.cache/slatebox-engine/${SHA}.partial-4242 /home/.cache/slatebox-engine/${SHA}`)).length)
  // The staged stand-in for file:../../../slateboxjs-v2 comes from the lockfile, inside the cache.
  assert.ok(![...files.keys()].some(path => path.includes('slateboxjs-v2') && !path.startsWith('/home/.cache/')), 'nothing written beside the worktree')
  assert.ok(![...dirs].some(path => path.includes('.partial-')), 'no partial cache entry is left behind')
  for (const dir of ['node_modules', 'packages/slatebox-mcp/node_modules', 'web/app/node_modules/react-dom']) assert.ok(dirs.has(`/scratch/wt-a/${dir}`), `wt-a has ${dir}`)
  assert.deepEqual(commands(calls, line => line.startsWith('node ')).map(c => [c.args[0], c.cwd]), [
    ['scripts/engine-link.mjs', '/scratch/wt-a'],
    ['scripts/doctor.mjs', '/scratch/wt-a'],
  ])
  assert.equal(commands(calls, line => line.startsWith('node scripts/engine-link.mjs'))[0].args[1], first.engineDir)

  calls.length = 0
  makeWorktree(parseArgs(['/scratch/wt-b']), io)
  assert.equal(commands(calls, line => line.startsWith('npm ')).length, 0, 'a hit runs no npm ci and no engine build')
  assert.equal(commands(calls, line => line.includes('slateboxjs worktree add')).length, 0, 'the engine worktree is reused')
  assert.deepEqual(commands(calls, line => line.startsWith('cp ')).map(c => c.args.at(-1)), [
    '/scratch/wt-b/node_modules',
    '/scratch/wt-b/packages/slatebox-mcp/node_modules',
    '/scratch/wt-b/web/app/node_modules',
  ])
  assert.ok(dirs.has('/scratch/wt-b/web/app/node_modules/react-dom'), 'wt-b has its own web/app install')
})

test('the command fails when the doctor is not clean, and when the path exists', () => {
  const { io } = machine({ doctor: 'installs: ok\n! two slateboxjs builds\n' })
  assert.throws(() => makeWorktree(parseArgs(['wt-c']), io), /the doctor is not clean in \/scratch\/wt-c/)
  assert.throws(() => makeWorktree(parseArgs(['wt-c']), io), /\/scratch\/wt-c exists/)
})

test('--engine names the sha; --engine-repo and SLATEBOX_ENGINE_REPO say where the engine repo is', () => {
  const { io, calls } = machine()
  io.run = (run => (cmd, args, opts) => {
    const line = [cmd, ...args].join(' ')
    if (line === 'git -C /src/slateboxjs rev-parse --verify --quiet abc1234^{commit}') return SHA + '\n'
    return run(cmd, args, opts)
  })(io.run)
  makeWorktree(parseArgs(['wt-d', '--engine', 'abc1234', '--ref', 'community/main']), io)
  assert.equal(commands(calls, line => line.includes(' fetch ')).length, 0, '--ref and a known --engine fetch nothing')
  assert.throws(() => makeWorktree(parseArgs(['wt-e', '--engine-repo', '/nowhere']), io), /no engine repo \(looked at \/nowhere\)/)
  io.env = { SLATEBOX_ENGINE_REPO: '/elsewhere' }
  assert.throws(() => makeWorktree(parseArgs(['wt-f']), io), /no engine repo \(looked at \/elsewhere\)/)
})
