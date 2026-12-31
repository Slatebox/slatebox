// Every package-lock.json of the repo holds all that its package.json asks for, read from the files alone (no network).
// npm versions differ here: 11.19 writes a lock without a package that only a peer asks for and calls it good, and 11.12
// on the build machine then refuses `npm ci` ("Missing: … from lock file"; integrations/zapier, 2026-12-31). Cure: make
// the lock with the build machine's npm (`npm install --package-lock-only --ignore-scripts`), never by hand.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
const tracked = execFileSync('git', ['-C', root, 'ls-files', '-z'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).split('\0')
const locks = tracked.filter((path) => /(^|\/)package-lock\.json$/.test(path))
// The folders that hold one beside the repo's own, by name, so that a change elsewhere does not choose this test (scripts/changed-tests.mjs).
const HOLDERS = ['integrations/zapier', 'packages/n8n-nodes-slatebox', 'web/app']
const KINDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']

/** Where node would find `name` from the package at `from`: the nearest node_modules at or above it. */
function found(packages, from, name) {
  for (let at = from; ; at = at.includes('/') ? at.slice(0, at.lastIndexOf('/')) : '') {
    if (!at.endsWith('node_modules') && packages[`${at ? `${at}/` : ''}node_modules/${name}`]) return true
    if (!at) return false
  }
}

/** What a lock lacks: a package some entry asks for (an optional peer may be absent), or a manifest it no longer copies.
 * `manifest(folder)` is the package.json there, or null for a folder
 * outside the repo: the engine beside the app is only linked, and its packages lie in its own folder. */
export function gaps(packages, manifest) {
  const out = []
  for (const [at, entry] of Object.entries(packages)) {
    if (entry.link) {
      if (!packages[entry.resolved]) out.push(`${at}: its folder ${entry.resolved} is not in the lock`)
      continue
    }
    const own = !/(^|\/)node_modules\//.test(at)
    const now = own ? manifest(at) : null
    if (own && !now) continue
    if (now) {
      for (const kind of KINDS) if (JSON.stringify(Object.entries(now[kind] ?? {}).sort()) !== JSON.stringify(Object.entries(entry[kind] ?? {}).sort())) out.push(`${at || 'the package itself'}: ${kind} differ from its package.json`)
    }
    for (const kind of KINDS) {
      if (kind === 'devDependencies' && !own) continue
      for (const name of Object.keys(entry[kind] ?? {})) {
        if (kind === 'peerDependencies' && entry.peerDependenciesMeta?.[name]?.optional) continue
        if (!found(packages, at, name)) out.push(`${at || 'the package itself'} asks for ${name} (${kind}), and the lock has none`)
      }
    }
  }
  return out
}

test('the repo has lock files to read, and each stands in a folder named above', () => {
  assert.deepEqual(locks.map(dirname).filter((folder) => folder !== '.').sort(), HOLDERS)
  assert.ok(locks.includes('package-lock.json'))
})

for (const path of locks) {
  test(`${path} is complete for its package.json`, () => {
    const lock = read(path)
    assert.ok(lock.lockfileVersion >= 3, 'an old kind of lock: make it again with npm')
    assert.deepEqual(gaps(lock.packages, (at) => { const file = join(dirname(path), at, 'package.json'); return file.startsWith('..') ? null : read(file) }), [])
  })
}

test('a lock that lacks one is seen: a peer, a dependency, a changed package.json, a folder; an optional peer is not', () => {
  const manifest = { dependencies: { a: '1' } }
  const whole = { '': manifest, 'node_modules/a': { dependencies: { b: '1' }, peerDependencies: { c: '1', d: '1' }, peerDependenciesMeta: { d: { optional: true } } }, 'node_modules/a/node_modules/b': {}, 'node_modules/c': {} }
  const without = (name) => Object.fromEntries(Object.entries(whole).filter(([at]) => at !== name))
  assert.deepEqual(gaps(whole, () => manifest), [])
  assert.match(gaps(without('node_modules/c'), () => manifest).join(), /asks for c \(peerDependencies\)/)
  assert.match(gaps(without('node_modules/a/node_modules/b'), () => manifest).join(), /asks for b \(dependencies\)/)
  assert.match(gaps(whole, () => ({ dependencies: { a: '2' } })).join(), /dependencies differ/)
  assert.deepEqual(gaps({ ...whole, '../engine': { dependencies: { z: '1' } } }, (at) => (at ? null : manifest)), [])
  assert.match(gaps({ ...whole, 'node_modules/w': { link: true, resolved: 'packages/w' } }, () => manifest).join(), /packages\/w is not in the lock/)
})
