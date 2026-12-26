// A live run that tested nothing is no green run (run-live.mjs, live-counts.mjs). The files it runs here are made for the
// test and never open the address they are given.
import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const dir = mkdtempSync(join(tmpdir(), 'live-counts-'))
after(() => rmSync(dir, { recursive: true, force: true }))

const file = (name, body) => { const path = join(dir, `${name}.test.mjs`); writeFileSync(path, `import test from 'node:test'\n${body}\n`); return path }
const RAN = file('ran', "test('one that runs', () => {})")
const SKIPPED = file('skipped', "test('first', { skip: 'needs a built app' }, () => {})\ntest('second', { skip: 'needs a built app' }, () => {})")
const EMPTY = file('empty', '')
const SOME = file('some', "test('one that runs', () => {})\ntest('one that waits', { skip: 'needs a provider' }, () => {})")
const INSIDE = file('inside', "test('holds two', async (t) => { await t.test('a', { skip: 'needs a built app' }, () => {}); await t.test('b', { skip: 'needs a built app' }, () => {}) })")
const RED = file('red', "test('one that fails', () => { throw new Error('red') })")

function live(files, options = '') {
  const { NODE_TEST_CONTEXT, ...env } = process.env // a run inside a test run starts anew
  const { status, stdout, stderr } = spawnSync(process.execPath, ['scripts/run-live.mjs', ...files], { cwd: root, encoding: 'utf8', timeout: 120000, env: { ...env, SLATEBOX_APP_URL: 'http://127.0.0.1:1', NODE_OPTIONS: options } })
  return { status, stdout, stderr }
}

test('a file that ran its tests is green, and nothing more is said', () => {
  const { status, stdout, stderr } = live([RAN])
  assert.equal(status, 0, stderr)
  assert.match(stdout, /one that runs/)
  assert.doesNotMatch(stderr, /nothing was tested|skipped:/)
})

test('a file whose tests were all skipped is red, with how many and why, also beside a green one', () => {
  for (const files of [[SKIPPED], [RAN, SKIPPED], [RAN, INSIDE]]) {
    const { status, stderr } = live(files)
    assert.equal(status, 1, stderr)
    assert.match(stderr, /(skipped|inside)\.test\.mjs: nothing was tested: 2 skipped, reason: needs a built app/)
    assert.doesNotMatch(stderr, /ran\.test\.mjs: nothing/)
  }
})

test('a file that ran no test is red: an empty one, and one whose tests a name pattern leaves out', () => {
  for (const [path, options] of [[EMPTY, ''], [RAN, '--test-name-pattern=nobody']]) {
    const { status, stderr } = live([path], options)
    assert.equal(status, 1, stderr)
    assert.match(stderr, /nothing was tested: 0 tests ran/)
  }
})

test('a file that skipped some of its tests stays green and names them', () => {
  const { status, stderr } = live([SOME])
  assert.equal(status, 0, stderr)
  assert.match(stderr, /some\.test\.mjs: skipped: one that waits \(needs a provider\)/)
})

test('a failing test keeps the run red', () => {
  const { status, stderr } = live([RED])
  assert.equal(status, 1, stderr)
  assert.doesNotMatch(stderr, /nothing was tested/)
})
