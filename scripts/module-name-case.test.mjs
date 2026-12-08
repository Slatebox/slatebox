// Two modules in one folder whose names differ only in case (LibraryNext.jsx beside libraryNext.mjs) build on Linux
// but Meteor's bundler refuses the extensionless import of one of them ("Cannot find module"): the library item page
// went blank on TEST v2.17.9 (2026-12-08). No folder of the app holds two names that differ only in case.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { execFileSync } from 'node:child_process'
import { dirname, basename } from 'node:path'

test('no folder holds two module names that differ only in case', () => {
  const root = new URL('..', import.meta.url)
  const files = execFileSync('git', ['ls-files', 'web/app/imports', 'web/app/server', 'web/app/client'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
  const seen = new Map()
  const clashes = []
  for (const file of files) {
    const stem = basename(file).split('.')[0]
    const key = `${dirname(file)}/${stem.toLowerCase()}`
    const had = seen.get(key)
    if (had && had !== stem) clashes.push(`${dirname(file)}: ${had} / ${stem}`)
    else seen.set(key, stem)
  }
  assert.deepEqual(clashes, [])
})
