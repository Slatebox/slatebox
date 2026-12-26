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

const root = fileURLToPath(new URL('..', import.meta.url))
const app = join(root, 'web/app')

// run each test file as a plain script (it exits non-zero when a test fails)
function runMutated(testFile, mutation) {
  return new Promise((resolve) => {
    // (a test file without the Meteor stand-ins gets them for the file they load changed)
    const stubs = /meteor-stubs\.mjs/.test(readFileSync(join(root, `scripts/${testFile}.test.mjs`), 'utf8')) ? [] : ['--import', './scripts/enterprise-resolve.mjs', '--import', './scripts/meteor-stubs.mjs']
    const child = spawn(process.execPath, ['--import', './scripts/one-engine.mjs', ...stubs, `scripts/${testFile}.test.mjs`], {
      cwd: root,
      env: { ...process.env, SLATEBOX_METEOR_MUTATION: JSON.stringify(mutation), NODE_TEST_CONTEXT: '' },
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
    const { code, out } = await runMutated(testFile, { file, find, replace })
    assert.match(out, /meteor-stubs: mutated/, 'the mutated file was not loaded')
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
  suite('without its guard, several at a time', { concurrency: MINE }, () => {
    mutations.filter((entry) => !onDatabase(entry)).sort((a, b) => turn(a) - turn(b)).forEach(goesRed)
  })
  suite('without its guard, on a database, one at a time', { concurrency: 1 }, () => {
    mutations.filter(onDatabase).forEach(goesRed)
  })
}
