// npm run browser:all (scripts/browser-all.mjs) leaves no browser test file out unsaid: every *.spec.mjs is either in
// its run or on the short list with a reason, a new one is in by itself, and a file that ran nothing is a failure.
import assert from 'node:assert/strict'
import test from 'node:test'
import { execFileSync } from 'node:child_process'
import { existsSync, globSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ALONE, APP_IMPORTS, browserFiles, MINUTES_OF, neededBy, NOT_RUN, planOf, SETUP_OF, textOf, WHEN_GIVEN } from './lib/browser-files.mjs'
import { SETUPS } from './lib/browser-app.mjs'
import { readReport, verdictOf } from './browser-all.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const files = browserFiles()
const everything = Object.fromEntries(Object.values(WHEN_GIVEN).map(({ option }) => [option, 'given']))

test('every browser test file is run by browser:all or on its list with a reason', () => {
  assert.equal(JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts['browser:all'], 'node scripts/browser-all.mjs')
  const { run, left } = planOf(files, { given: everything })
  const known = new Set([...run, ...left].map(({ name }) => name))
  // wherever in the repository it stands: only scripts/ itself is read by the command
  const there = globSync('{scripts,enterprise,packages,integrations,self-host,web/app/{imports,server,client}}/**/*.spec.{mjs,js,ts}', { cwd: root, exclude: (path) => /(^|\/)(node_modules|local|dist)$/.test(typeof path === 'string' ? path : path.name) })
  const missed = there.filter((path) => path !== `scripts/${basename(path)}` || !known.has(basename(path, '.spec.mjs')))
  assert.deepEqual(missed, [], 'npm run browser:all runs scripts/*.spec.mjs: move the file there, or name it in scripts/lib/browser-files.mjs with the reason')
  assert.deepEqual(left.map(({ name }) => name), Object.keys(NOT_RUN).sort())
  assert.ok(left.length <= 8, 'the list of files that cannot run stays short')
  for (const { name, why } of [...left, ...Object.values(WHEN_GIVEN)]) assert.match(why, /^needs .{10,}/, `${name}: say what it needs`)
})

test('a new file is in by itself, and its own needs are looked at', () => {
  const dir = mkdtempSync(join(tmpdir(), 'browser-files-'))
  try {
    writeFileSync(join(dir, 'brand-new.spec.mjs'), "const KEY = process.env.SOME_ACCOUNT || ''\ntest.skip(!KEY, 'needs an account')\n")
    const names = browserFiles(dir)
    assert.deepEqual(planOf(names).run.map(({ name, setup }) => [name, setup]), [['brand-new', 'usual']])
    assert.deepEqual(neededBy(textOf('brand-new', pathToFileURL(`${dir}/`))), ['SOME_ACCOUNT'])
  } finally { rmSync(dir, { recursive: true }) }
})

test('no file in the run skips itself for want of something its start does not give', () => {
  const at = Object.fromEntries(['app', 'relay', 'mongo', 'control', 'mcp', 'model', 'shapes', 'cloud', 'before', 'behind'].map((name, n) => [name, 46000 + n]))
  const always = ['SLATEBOX_CHROMIUM', 'SLATEBOX_LIVE_MONGO_URL', 'SLATEBOX_MARK_PAID', 'SLATEBOX_MONGO', 'SLATEBOX_ORIGIN', 'SLATEBOX_PROMOTE', 'SLATEBOX_RELAY']
  const starter = readFileSync(new URL('./lib/browser-app.mjs', import.meta.url), 'utf8')
  for (const name of always) assert.ok(starter.includes(` ${name}: `), `${name} is not given by the starter`)
  const wanting = planOf(files, { given: everything }).run.flatMap(({ name, setup }) => {
    const gives = [...always, ...Object.keys(SETUPS[setup].spec?.(at) ?? {})]
    return neededBy(textOf(name)).filter((need) => !gives.includes(need)).map((need) => `${name}: ${need}`)
  })
  assert.deepEqual(wanting, [], 'give it in a start of its own (SETUPS in scripts/lib/browser-app.mjs), or put the file on NOT_RUN with the reason')
  // the way needs are read finds the ones there are
  assert.deepEqual(neededBy(textOf('invite-connected')), ['SLATEBOX_MCP', 'SLATEBOX_PROMOTE'])
})

test('the lists name files and starts that are there', () => {
  for (const list of [Object.keys(NOT_RUN), Object.keys(WHEN_GIVEN), Object.keys(SETUP_OF), Object.keys(MINUTES_OF), ALONE, APP_IMPORTS]) assert.deepEqual(list.filter((name) => !files.includes(name)), [])
  for (const [name, setups] of Object.entries(SETUP_OF)) for (const setup of setups) assert.ok(SETUPS[setup], `${name}: no start called ${setup}`)
  const used = new Set(planOf(files, { given: everything }).run.map(({ setup }) => setup))
  assert.deepEqual(Object.keys(SETUPS).filter((setup) => !used.has(setup)), [], 'a start nothing uses')
})

test('what is not given is left out by name, and a wrong name is an error', () => {
  const { run, left } = planOf(files)
  for (const name of Object.keys(WHEN_GIVEN)) { assert.ok(!run.some((job) => job.name === name)); assert.ok(left.some((one) => one.name === name)) }
  assert.throws(() => planOf(files, { only: ['no-such-file'] }), /no such browser test file: no-such-file/)
})

test('a file whose tests all skipped is NOT RUN, and so is one with no test', () => {
  const spec = (title, status) => ({ title, tests: [{ status, results: [{ status: status === 'skipped' ? 'skipped' : 'passed' }] }] })
  const verdict = (specs, exit = 0, errors = []) => verdictOf({ report: readReport({ suites: [{ title: 'a.spec.mjs', specs }], errors }), exit })
  assert.equal(verdict([spec('a', 'expected'), spec('b', 'skipped')]), 'passed')
  assert.equal(verdict([spec('a', 'skipped'), spec('b', 'skipped')]), 'NOT RUN')
  assert.equal(verdict([]), 'NOT RUN')
  assert.equal(verdict([spec('a', 'expected'), spec('b', 'unexpected')], 1), 'FAILED')
  assert.equal(verdict([spec('a', 'expected'), spec('b', 'flaky')]), 'FAILED')
  assert.equal(verdict([], 1, [{ message: 'Error: No tests found.' }]), 'FAILED')
  assert.equal(verdict([spec('a', 'expected')], 1, [{ message: 'Timed out waiting 240s for the test suite to run' }]), 'TOO LONG')
  assert.equal(verdictOf({ report: null, exit: 1 }), 'FAILED')
  assert.equal(verdictOf({ report: null, exit: 1, late: true }), 'TOO LONG')
  assert.deepEqual(readReport({ suites: [{ title: 'a.spec.mjs', suites: [{ title: 'on a phone', specs: [spec('b', 'unexpected')] }] }] }).red, ['on a phone › b'])
})

test('without a build it says so and starts nothing', () => {
  const said = (args) => { try { return execFileSync(process.execPath, [join(root, 'scripts/browser-all.mjs'), ...args], { encoding: 'utf8', stdio: 'pipe' }) } catch (error) { return `${error.status} ${error.stderr}` } }
  assert.match(said([]), /^2 browser-all: which build\?/)
  assert.match(said([join(root, 'scripts')]), /^2 browser-all: .* is not a built app/)
  const list = said(['--list'])
  for (const name of files) assert.ok(list.includes(`${name} (`) || list.includes(`  ${name}: needs `), `${name} is not in the list`)
  assert.ok(existsSync(join(root, 'scripts/lib/no-outside.cjs')))
})
