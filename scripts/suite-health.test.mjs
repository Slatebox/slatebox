// The checks that keep the suites honest on every machine (2026-12-13): one-engine.mjs on a Node without
// registerHooks, SUITE_REQUIRE_MONGO turning a "no MongoDB" skip into a failure, and the doctor's install checks
// (shadow node_modules, missing web/app dependencies, how to run one file with its suite's flags).
import assert from 'node:assert/strict'
import test from 'node:test'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { NEEDS_HOOKS, withoutHooks } from './one-engine.mjs'
import { mongoSkip } from './rooms-mongo.mjs'
import { diagnoseInstall, foreignModules, missingDeps, singleFileCommand } from './doctor.mjs'

test('without registerHooks: nothing to do with no app engine or one copy; two copies stop the run', () => {
  const a = '/e/one/'
  assert.equal(withoutHooks({ engineDir: null, rootEngine: a }), 'none')
  assert.equal(withoutHooks({ engineDir: pathToFileURL(a).href, rootEngine: a }), 'same')
  assert.equal(withoutHooks({ engineDir: pathToFileURL(a).href, rootEngine: null }), 'same')
  assert.equal(withoutHooks({ engineDir: pathToFileURL(a).href, rootEngine: '/e/two/' }), 'split')
  assert.match(NEEDS_HOOKS, /Node >= 22\.15 .*npm run engine:link/)
})

test('SUITE_REQUIRE_MONGO=1 makes a "no MongoDB" skip a failure; otherwise the reason passes through', () => {
  assert.equal(mongoSkip('no MongoDB', {}), 'no MongoDB')
  assert.equal(mongoSkip(false, { SUITE_REQUIRE_MONGO: '1' }), false)
  assert.throws(() => mongoSkip('no MongoDB (set SLATEBOX_TEST_MONGOD)', { SUITE_REQUIRE_MONGO: '1' }), /SUITE_REQUIRE_MONGO=1, but no MongoDB/)
})

test('doctor: a node_modules linked into another checkout is named; one inside this checkout is not', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'slatebox-doctor-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const here = join(dir, 'here')
  const other = join(dir, 'other')
  mkdirSync(join(here, 'web/app'), { recursive: true })
  mkdirSync(join(here, 'own_modules'), { recursive: true })
  mkdirSync(join(other, 'web/app/node_modules'), { recursive: true })
  symlinkSync(join(other, 'web/app/node_modules'), join(here, 'web/app/node_modules'))
  symlinkSync(join(here, 'own_modules'), join(here, 'node_modules'))
  assert.match(foreignModules(here, join(here, 'web/app/node_modules')), /web\/app\/node_modules links to .*other.* \(another checkout\)/)
  assert.equal(foreignModules(here, join(here, 'node_modules')), null)
  assert.equal(foreignModules(here, join(here, 'missing')), null)
  const { problems } = diagnoseInstall(here, { ls: () => ({ dependencies: { react: {}, jsdom: { missing: true } } }) })
  assert.deepEqual(problems.map((p) => p.replace(/ links to .*\(/, ' links to (')), [
    'web/app/node_modules links to (another checkout): make worktrees with `npm run wt -- <path>`, which gives each its own installs and engine from a cache, or run npm ci --prefix web/app in this checkout',
    'web/app lacks 1 dependency (jsdom): run npm ci --prefix web/app',
  ])
})

test('doctor: missing dependencies come from npm ls; a web/app without node_modules is named', (t) => {
  assert.deepEqual(missingDeps({ dependencies: { b: { missing: true }, a: { missing: true }, c: { version: '1.0.0' }, slateboxjs: { invalid: true } } }), ['a', 'b'])
  assert.deepEqual(missingDeps(null), [])
  const dir = mkdtempSync(join(tmpdir(), 'slatebox-doctor-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  mkdirSync(join(dir, 'web/app'), { recursive: true })
  assert.deepEqual(diagnoseInstall(dir, { ls: () => null }).problems, ['web/app has no node_modules: make worktrees with `npm run wt -- <path>`, which gives each its own installs and engine from a cache, or run npm ci --prefix web/app'])
})

test('doctor: one file runs with the flags of the suite that names it', () => {
  const scripts = {
    build: 'node x.mjs scripts/a.test.mjs',
    'test:one': 'node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test --test-concurrency=1 scripts/a.test.mjs scripts/b.test.mjs',
    'test:two': 'npm test --prefix packages/x && node --import ./scripts/one-engine.mjs --test scripts/c.test.mjs',
  }
  assert.deepEqual(singleFileCommand('scripts/b.test.mjs', scripts), {
    suite: 'test:one',
    command: 'node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test --test-concurrency=1 scripts/b.test.mjs',
  })
  assert.deepEqual(singleFileCommand('scripts/c.test.mjs', scripts), { suite: 'test:two', command: 'node --import ./scripts/one-engine.mjs --test scripts/c.test.mjs' })
  assert.equal(singleFileCommand('scripts/z.test.mjs', scripts), null)
})
