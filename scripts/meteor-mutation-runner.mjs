// The runner of the meteor-mutations*.test.mjs files: each holds a part of the guards and their tests (so that a change
// to a file it names reaches it), and runs it here. For each guard: the server file loads with that guard taken out
// (meteor-stubs.mjs SLATEBOX_METEOR_MUTATION, nothing on disk changes) and its test file must fail.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import test, { suite } from 'node:test'
import { replicaSetUnavailable } from './mongo-replset.mjs'

// A refused call ends on a whole step of 150 ms (server/actions/same-time.mjs; named-things.test.mjs holds that, at its true
// length). A test that asks hundreds of refused calls waits a minute and a half of it, 49 times over here: these files run
// with a step of 1 ms, and each is shown to be green with that alone.
const SHORT_STEP = { file: 'server/actions/same-time.mjs', find: 'export const SAME_ANSWER_MS = 150', replace: 'export const SAME_ANSWER_MS = 1' }
const MANY_REFUSALS = ['project-link-same-as-slate', 'project-link-facilitation']
const withShortStep = (testFile, changes) => (MANY_REFUSALS.includes(testFile) && !changes.some(({ file }) => file === SHORT_STEP.file) ? [...changes, SHORT_STEP] : changes)

const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'web/app')

// run each test file as a plain script (it exits non-zero when a test fails)
function runMutated(testFile, changes) {
  return new Promise((resolve) => {
    // (a test file without the Meteor stand-ins gets them for the file they load changed)
    const stubs = /meteor-stubs\.mjs/.test(readFileSync(join(root, `scripts/${testFile}.test.mjs`), 'utf8')) ? [] : ['--import', './scripts/enterprise-resolve.mjs', '--import', './scripts/meteor-stubs.mjs']
    const child = spawn(process.execPath, ['--import', './scripts/one-engine.mjs', ...stubs, `scripts/${testFile}.test.mjs`], {
      cwd: root,
      env: { ...process.env, SLATEBOX_METEOR_MUTATION: JSON.stringify(changes), NODE_TEST_CONTEXT: '' },
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let out = ''
    child.stdout.on('data', (chunk) => { out += chunk })
    child.stderr.on('data', (chunk) => { out += chunk })
    child.on('close', (code) => resolve({ code, out }))
  })
}

const label = (find) => find.split('\n').map((line) => line.trim()).filter(Boolean).join(' ').slice(0, 90)

const goesRed = ([testFile, file, find, replace]) => {
  test(`${testFile} goes red without: ${file} ${label(find)}`, { skip: testFile.endsWith('-mongo') && replicaSetUnavailable('ATTESTATIONS_MONGO_PORT') }, async () => {
    const source = readFileSync(join(app, file), 'utf8')
    assert.equal(source.split(find).length - 1, 1, `the guard should occur once in ${file}`)
    const { code, out } = await runMutated(testFile, withShortStep(testFile, [{ file, find, replace }]))
    assert.ok(out.includes(`meteor-stubs: mutated ${file}`), `${file}, with the guard taken out, was not loaded`)
    assert.notEqual(code, 0, `scripts/${testFile}.test.mjs passed with the guard taken out:\n${out.slice(-1500)}`)
    // the child's own report says some test failed (not a load error)
    assert.match(out, /(# fail|ℹ fail) [1-9]/, out.slice(-1500))
    assert.doesNotMatch(out, /(# fail|ℹ fail) 0\b/)
  })
}

// Every entry is a process of its own, 1 to 20 seconds long: one after another they held a release up for 15 minutes on a
// machine with 28 cores (2026-12-24). They run a quarter of the cores at once, six at most, the slow test files first, so
// that none of them is left alone at the end. What a test file opens is its own (stand-ins, or a port the system gives),
// but for the ones on a real database: that server may be one they share (ATTESTATIONS_MONGO_PORT), so they go one by one.
const AT_ONCE = Math.min(6, Math.max(1, Math.floor(availableParallelism() / 4)))
const SLOW_FIRST = ['live-recheck-publications', 'live-recheck-pass', 'project-link-comments', 'role-change', 'meteor-publications', 'followed-feeds'] // 6 to 14 seconds each
const onDatabase = ([testFile]) => testFile.endsWith('-mongo')
const turn = ([testFile]) => (SLOW_FIRST.includes(testFile) ? SLOW_FIRST.indexOf(testFile) : SLOW_FIRST.length)

// The guards are in PARTS files that node --test runs side by side, so each runs its share of the cores at once.
export const PARTS = 3
const MINE = Math.max(1, Math.round(AT_ONCE / PARTS))

/** The tests of one part: each guard taken out, its test file must go red. */
export function mutationSuites(mutations) {
  for (const testFile of MANY_REFUSALS.filter((one) => mutations.some(([each]) => each === one))) {
    test(`${testFile} is green with the short step alone`, async () => {
      const { code, out } = await runMutated(testFile, [SHORT_STEP])
      assert.ok(out.includes(`meteor-stubs: mutated ${SHORT_STEP.file}`), out.slice(-1500))
      assert.equal(code, 0, out.slice(-1500))
    })
  }
  suite('without its guard, several at a time', { concurrency: MINE }, () => {
    mutations.filter((entry) => !onDatabase(entry)).sort((a, b) => turn(a) - turn(b)).forEach(goesRed)
  })
  suite('without its guard, on a database, one at a time', { concurrency: 1 }, () => {
    mutations.filter(onDatabase).forEach(goesRed)
  })
}
