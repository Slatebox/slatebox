// The Cloud image's app lock (scripts/candidate-lock.mjs) and the image's install (web/Dockerfile, self-host/Dockerfile):
// the committed lock decides every version but the engine's, so a package published minutes before a build can neither
// break nor change it (2026-12-09: a ship died on a 404 for miniget 4.2.9 while the lock said 4.2.3).
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFile } from 'node:fs/promises'
import { engineProblem, lockDrift, prepareLock } from './candidate-lock.mjs'

const TGZ = 'slateboxjs-3.1.3+local.fd7b65a4.20261210T1500Z.tgz'
const STAMP = '3.1.3+local.fd7b65a4.20261210T1500Z'
const committed = () => ({
  name: 'slatebox', lockfileVersion: 3,
  packages: {
    '': { dependencies: { miniget: '^4.2.2', slateboxjs: 'file:../../../slateboxjs-v2' } },
    '../../../slateboxjs-v2': { name: 'slateboxjs', version: '3.1.3', dependencies: { '@svgdotjs/svg.js': '3.2.8' } },
    '../../../slateboxjs-v2/node_modules/vite': { version: '7.0.0', dev: true },
    'node_modules/slateboxjs': { resolved: '../../../slateboxjs-v2', link: true },
    'node_modules/miniget': { version: '4.2.3', resolved: 'https://registry.npmjs.org/miniget/-/miniget-4.2.3.tgz', integrity: 'sha512-old' },
    'node_modules/sax': { version: '1.4.1', integrity: 'sha512-sax' },
  },
})
const manifest = () => ({ name: 'slatebox', dependencies: { miniget: '^4.2.2', slateboxjs: 'file:../../../slateboxjs-v2' } })

test('prepare: only the engine rows go; the manifest and the root row point at the tarball; the inputs are left alone', () => {
  const lock = committed(); const pkg = manifest()
  const out = prepareLock(pkg, lock, TGZ)
  assert.equal(out.manifest.dependencies.slateboxjs, `file:./${TGZ}`)
  assert.equal(out.lock.packages[''].dependencies.slateboxjs, `file:./${TGZ}`)
  assert.deepEqual(Object.keys(out.lock.packages).sort(), ['', 'node_modules/miniget', 'node_modules/sax'])
  assert.deepEqual(out.lock.packages['node_modules/miniget'], committed().packages['node_modules/miniget'], 'kept as committed')
  assert.deepEqual([lock, pkg], [committed(), manifest()], 'no input mutated')
  assert.throws(() => prepareLock(pkg, lock, '../evil.tgz'), /not an engine tarball/)
  assert.throws(() => prepareLock(pkg, { lockfileVersion: 1 }, TGZ), /no packages/)
})

test('verify: a lock npm resolved afresh (the old ship: lock deleted) is refused; the kept lock passes with the engine\'s new rows', () => {
  const staged = prepareLock(manifest(), committed(), TGZ).lock
  staged.packages['node_modules/slateboxjs'] = { version: STAMP, resolved: `file:${TGZ}`, integrity: 'sha512-engine' }
  staged.packages['node_modules/@svgdotjs/svg.js'] = { version: '3.2.8' }
  assert.deepEqual(lockDrift(committed(), staged), [])
  assert.equal(engineProblem(staged, STAMP), null)

  const fresh = structuredClone(staged)
  fresh.packages['node_modules/miniget'] = { version: '4.2.9', integrity: 'sha512-new' }
  delete fresh.packages['node_modules/sax']
  assert.deepEqual(lockDrift(committed(), fresh), [
    { key: 'node_modules/miniget', was: '4.2.3', now: '4.2.9' },
    { key: 'node_modules/sax', was: '1.4.1', now: null },
  ])
  const repacked = structuredClone(staged)
  repacked.packages['node_modules/sax'].integrity = 'sha512-other'
  assert.equal(lockDrift(committed(), repacked).length, 1, 'same version, other bytes: moved')
})

test('verify: the engine must be the stamped tarball, not the link or another version', () => {
  assert.match(engineProblem(committed(), STAMP), /still a link/)
  assert.match(engineProblem({ packages: {} }, STAMP), /no slateboxjs/)
  assert.match(engineProblem({ packages: { 'node_modules/slateboxjs': { version: '3.1.3' } } }, STAMP), /expected 3\.1\.3\+local/)
})

test('the images install the app with npm ci and no fallback to npm install', async () => {
  for (const file of ['../web/Dockerfile', '../self-host/Dockerfile']) {
    const text = await readFile(new URL(file, import.meta.url), 'utf8')
    // whole steps, continuation lines included: a fallback anywhere in the step that installs counts
    const steps = text.replace(/\\\n/g, ' ').split('\n').filter((line) => line.startsWith('RUN '))
    assert.ok(steps.some((line) => /meteor npm ci\b/.test(line)), `${file}: meteor npm ci`)
    assert.ok(!steps.some((line) => /meteor npm ci\b/.test(line) && /\|\||;|\bset \+e\b/.test(line)), `${file}: a failed npm ci must stop the step`)
    assert.ok(!steps.some((line) => line.includes('build-app-npm-dependencies.sh')), `${file}: not meteor-base's ci || install script`)
  }
})
