// The test:* suites are the only thing the post-ship runner and the ship preflight run, so they must
// name every test file, name only files that exist, and load one engine (2026-12-11 audit:
// presentation-quality.test.mjs ran in no suite; four suites mixed two slateboxjs copies on the Mac).
//
// 1. every scripts/**/*.test.mjs is named (or globbed) by a test:* script in the root or web/app
//    package.json;
// 2. every file a test:* script names exists (a glob matches at least one file);
// 3. every root `node --test` run (from the repo root) loads `--import ./scripts/one-engine.mjs`;
// 4. the suites that load board rules run scripts/one-engine.test.mjs first.
import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const IMPORT = '--import ./scripts/one-engine.mjs'
const RULES_SUITES = ['test:conversation', 'test:projects', 'test:library', 'test:courses']

const scriptsOf = dir => Object.entries(JSON.parse(readFileSync(join(root, dir, 'package.json'), 'utf8')).scripts)
  .filter(([name]) => name === 'test' || name.startsWith('test:'))

// Each script split into shell steps, with the directory each step runs in.
export function steps(command, cwd) {
  const out = []
  for (const part of command.split(/&&|\|\||;/).map(s => s.trim()).filter(Boolean)) {
    const cd = part.match(/^cd\s+(\S+)$/)
    if (cd) cwd = join(cwd, cd[1])
    else out.push({ cwd, text: part })
  }
  return out
}

// File paths a step names: tokens ending in .mjs/.js/.cjs that are not flags (inside $( … ) too).
export const namedFiles = text =>
  text.replace(/\$\(|\)/g, ' ').split(/\s+/).filter(t => /\.(c|m)?js$/.test(t) && !t.startsWith('-') && !t.includes('='))

const suites = [
  ...scriptsOf('.').map(([name, command]) => ({ name, steps: steps(command, root) })),
  ...scriptsOf('web/app').map(([name, command]) => ({ name: 'web/app ' + name, steps: steps(command, join(root, 'web/app')) })),
]

const named = new Set()
const missing = []
for (const suite of suites)
  for (const step of suite.steps)
    for (const token of namedFiles(step.text)) {
      const matches = token.includes('*') ? globSync(token, { cwd: step.cwd }) : existsSync(join(step.cwd, token)) ? [token] : []
      if (!matches.length) missing.push(`${suite.name}: ${token}`)
      for (const file of matches) named.add(relative(root, join(step.cwd, file)))
    }

test('every scripts/**/*.test.mjs is in a test:* suite', () => {
  const orphans = globSync('scripts/**/*.test.mjs', { cwd: root, exclude: name => name.includes('node_modules') })
    .filter(file => !named.has(file))
    .sort()
  assert.deepEqual(orphans, [], 'add each file to a test:* suite in package.json (the post-ship runner runs only suites)')
})

test('every file a test:* suite names exists', () => {
  assert.deepEqual(missing, [], 'a suite names a file that is not there (renamed or deleted?)')
})

test('every root node --test run loads one engine', () => {
  const lacking = []
  for (const suite of suites.filter(s => !s.name.startsWith('web/app ')))
    for (const step of suite.steps)
      if (step.cwd === root && /^node\s/.test(step.text) && /\s--test(\s|$)/.test(step.text) && !step.text.includes(IMPORT))
        lacking.push(suite.name)
  assert.deepEqual(lacking, [], `add ${IMPORT} after \`node\` (two slateboxjs copies otherwise split the board rules)`)
})

test('the suites that load board rules run the one-engine guard first', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts
  for (const name of RULES_SUITES) {
    const first = namedFiles(pkg[name]).find(file => file.endsWith('.test.mjs'))
    assert.equal(first, 'scripts/one-engine.test.mjs', `${name} should start with scripts/one-engine.test.mjs`)
  }
})

test('the checks catch what they claim to', () => {
  // A suite run from a package directory is that package's business; only root runs need the import.
  assert.deepEqual(steps('cd packages/x && node --test $(ls test/*.test.js)', '/r').map(s => s.cwd), ['/r/packages/x'])
  assert.deepEqual(namedFiles(`node ${IMPORT} --test --test-concurrency=1 scripts/a.test.mjs $(ls test/*.test.js | grep -v b)`), [
    './scripts/one-engine.mjs',
    'scripts/a.test.mjs',
    'test/*.test.js',
  ])
})
