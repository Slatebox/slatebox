// npm run doctor and npm run engine:link (scripts/doctor.mjs, scripts/engine-link.mjs) on throwaway
// checkouts: the doctor names a missing, split or dirty engine; engine:link points both links of a
// checkout at one build, keeps a real install aside instead of deleting it, and leaves a node_modules
// that belongs to another worktree alone.
import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readlinkSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { diagnose } from './doctor.mjs'
import { linkEngine } from './engine-link.mjs'

function sandbox(t) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'slatebox-engine-link-')))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const engine = (name, build) => {
    const at = join(dir, name)
    mkdirSync(join(at, 'dist'), { recursive: true })
    writeFileSync(join(at, 'package.json'), JSON.stringify({ name: 'slateboxjs', version: '4.1.0' }))
    if (build) writeFileSync(join(at, 'dist/BUILD.json'), JSON.stringify({ name: 'slateboxjs', version: '4.1.0', branch: 'main', builtAt: '2026-12-11T00:00:00Z', ...build }))
    return at
  }
  const checkout = join(dir, 'checkout')
  mkdirSync(join(checkout, 'web/app'), { recursive: true })
  const link = (where, to) => {
    mkdirSync(join(checkout, where), { recursive: true })
    symlinkSync(to, join(checkout, where, 'slateboxjs'), 'dir')
  }
  return { dir, engine, checkout, link }
}

test('the doctor: one build is fine; a split, a missing app engine and a dirty build are each named', (t) => {
  const s = sandbox(t)
  const a = s.engine('engine-a', { commit: 'aaaaaaaa11', dirty: false })
  const b = s.engine('engine-b', { commit: 'bbbbbbbb22', dirty: false })
  assert.match(diagnose(s.checkout).problems.join('\n'), /the app has no slateboxjs/)
  s.link('web/app/node_modules', a)
  s.link('node_modules', a)
  assert.deepEqual(diagnose(s.checkout).problems, [])
  assert.match(diagnose(s.checkout).lines[0], /4\.1\.0 aaaaaaaa \(main/)
  rmSync(join(s.checkout, 'node_modules/slateboxjs'))
  s.link('node_modules', b)
  assert.match(diagnose(s.checkout).problems.join('\n'), /two slateboxjs builds: run `npm run engine:link/)
  const dirty = s.engine('engine-dirty', { commit: 'cccccccc33', dirty: true })
  rmSync(join(s.checkout, 'web/app/node_modules/slateboxjs'))
  s.link('web/app/node_modules', dirty)
  assert.match(diagnose(s.checkout).problems.join('\n'), /dirty tree/)
})

test('engine:link points both links at one build and keeps a real install aside', (t) => {
  const s = sandbox(t)
  const a = s.engine('engine-a', { commit: 'aaaaaaaa11', dirty: false })
  s.link('node_modules', s.engine('engine-b', { commit: 'bbbbbbbb22', dirty: false }))
  mkdirSync(join(s.checkout, 'web/app/node_modules/slateboxjs/dist'), { recursive: true })
  const { linked, refused, report } = linkEngine({ root: s.checkout, engineDir: a })
  assert.equal(linked.length, 2)
  assert.deepEqual(refused, [])
  assert.equal(readlinkSync(join(s.checkout, 'node_modules/slateboxjs')), a)
  assert.equal(readlinkSync(join(s.checkout, 'web/app/node_modules/slateboxjs')), a)
  assert.ok(readdirSync(join(s.checkout, 'web/app/node_modules')).some((name) => name.startsWith('slateboxjs.before-engine-link-')), 'the real install is kept aside')
  assert.deepEqual(report.problems, [])
  assert.throws(() => linkEngine({ root: s.checkout, engineDir: join(s.dir, 'nowhere') }), /not an engine/)
})

test("engine:link leaves another worktree's node_modules alone", (t) => {
  const s = sandbox(t)
  const a = s.engine('engine-a', { commit: 'aaaaaaaa11', dirty: false })
  const b = s.engine('engine-b', { commit: 'bbbbbbbb22', dirty: false })
  const other = join(s.dir, 'other-worktree/web/app/node_modules')
  mkdirSync(other, { recursive: true })
  symlinkSync(b, join(other, 'slateboxjs'), 'dir')
  symlinkSync(other, join(s.checkout, 'web/app/node_modules'), 'dir')
  const { refused } = linkEngine({ root: s.checkout, engineDir: a })
  assert.deepEqual(refused, [join(s.checkout, 'web/app/node_modules')])
  assert.equal(readlinkSync(join(other, 'slateboxjs')), b, 'the other worktree keeps its engine')
  assert.equal(readlinkSync(join(s.checkout, 'node_modules/slateboxjs')), a, 'this checkout\'s own node_modules is linked')
  assert.ok(existsSync(join(s.checkout, 'node_modules')))
})
