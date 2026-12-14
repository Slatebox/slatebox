// npm run doctor (scripts/doctor.mjs) on what npm run wt makes: an install cloned from the cache with
// clonefile (cp -c) is a real directory of this checkout and passes; a symlink into another checkout
// (the old shortcut) still fails, and the fix it names is npm run wt.
import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { lstatSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { WT_FIX, diagnoseInstall, foreignModules } from './doctor.mjs'

// The copy npm run wt makes: clonefile on APFS, a reflink (or plain copy) elsewhere.
const cloneArgs = process.platform === 'darwin' ? ['-cR'] : ['-R', '--reflink=auto']

test('doctor: a clonefile copy of a cached install passes; a symlink to the same install fails and names npm run wt', (t) => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'slatebox-doctor-clone-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const cache = join(dir, 'cache/app')
  mkdirSync(join(cache, 'react'), { recursive: true })
  writeFileSync(join(cache, 'react/package.json'), '{"name":"react","version":"19.0.0"}')
  const here = join(dir, 'here')
  mkdirSync(join(here, 'web/app'), { recursive: true })
  execFileSync('cp', [...cloneArgs, cache, join(here, 'web/app/node_modules')])
  execFileSync('cp', [...cloneArgs, cache, join(here, 'node_modules')])
  assert.ok(!lstatSync(join(here, 'web/app/node_modules')).isSymbolicLink(), 'the clone is a real directory')
  assert.equal(foreignModules(here, join(here, 'web/app/node_modules')), null)
  assert.equal(foreignModules(here, join(here, 'node_modules')), null)
  const ok = () => ({ dependencies: { react: { version: '19.0.0' } } })
  assert.deepEqual(diagnoseInstall(here, { ls: ok }).problems, [])

  const linked = join(dir, 'linked')
  mkdirSync(join(linked, 'web/app'), { recursive: true })
  symlinkSync(cache, join(linked, 'web/app/node_modules'), 'dir')
  assert.match(foreignModules(linked, join(linked, 'web/app/node_modules')), /web\/app\/node_modules links to .*cache\/app \(another checkout\)/)
  const { problems } = diagnoseInstall(linked, { ls: ok })
  assert.equal(problems.length, 1)
  assert.ok(problems[0].endsWith(`: ${WT_FIX}, or run npm ci --prefix web/app in this checkout`), problems[0])
  assert.match(WT_FIX, /npm run wt -- <path>/)
})
