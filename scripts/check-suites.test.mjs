// The test:* suites are the only thing the post-ship runner and the ship preflight run, so they must
// name every test file, name only files that exist, and load one engine (2026-12-11 audit:
// presentation-quality.test.mjs ran in no suite; four suites mixed two slateboxjs copies on the Mac).
//
// 1. every scripts/**/*.test.mjs, and every web/app/scripts/test-*.mjs, is named (or globbed) by a test:* script in the
//    root or web/app package.json (2026-12-30: three of the app's own checks ran in none);
// 2. every file a test:* script names exists (a glob matches at least one file);
// 3. every root `node --test` run (from the repo root) loads `--import ./scripts/one-engine.mjs`;
//    a package test (packages/*/test, integrations/*/test) that imports the app's server code
//    (web/app/server/**) resolves its slateboxjs specifiers through the app (createRequire on
//    web/app/package.json) or loads one-engine, since its own `node --test` has no --import;
// 4. the suites that load board rules run scripts/one-engine.test.mjs first;
// 5. scripts/one-engine.mjs never names registerHooks in a static import (Node 22.13, the floor the
//    published packages promise and their CI jobs run, lacks it: a named import is a SyntaxError
//    that fails every root suite before one test runs, as GitHub CI did 34 of 40 runs to 2026-12-12);
// 6. every package or integration with a test/ directory is run by a root test:* suite;
// 7. every node test line imports only the known starters, names its test files after --test, and no file twice;
// 8. a root suite without enterprise-resolve reaches, through the files of scripts/, only packages a clean root has
//    (2026-12-28: a reader of PDFs asked for the app's pdf-lib; linked packages hid it until the release machine ran it).
// 9. a root suite whose files reach one of the app's root paths ('/server/...') loads enterprise-resolve, or the file never loads
//    (2026-12-30: whole-requests.test.mjs ran no case by its suite's line; by hand everybody had given it the resolver).
import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, globSync, readFileSync } from 'node:fs'
import { isBuiltin } from 'node:module'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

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

test('every scripts/**/*.test.mjs and web/app/scripts/test-*.mjs is in a test:* suite', () => {
  const orphans = globSync(['scripts/**/*.test.mjs', 'web/app/scripts/test-*.mjs'], { cwd: root, exclude: name => name.includes('node_modules') })
    .filter(file => !named.has(file))
    .sort()
  assert.deepEqual(orphans, [], 'add each file to a test:* suite in package.json, one of web/app in web/app/package.json (the post-ship runner runs only suites)')
})

test('every file a test:* suite names exists', () => {
  assert.deepEqual(missing, [], 'a suite names a file that is not there (renamed or deleted?)')
})

// A bad package.json merge can drop `--test` into the middle of the file list or name a file twice;
// Node then runs only the first file and treats the rest as arguments, so the suite passes without
// running (2026-12-23: a union merge doubled test:pages/offline/sign-out and misplaced --test).
test('every test:* suite puts --test before its test files and names none twice', () => {
  const broken = []
  for (const suite of suites)
    for (const step of suite.steps) {
      if (!/^node\s/.test(step.text) || !/\s--test(\s|$)/.test(step.text)) continue
      const files = namedFiles(step.text)
      const counts = {}
      for (const f of files) counts[f] = (counts[f] || 0) + 1
      const twice = Object.entries(counts).filter(([, n]) => n > 1).map(([f]) => f)
      if (twice.length) broken.push(`${suite.name}: names twice: ${twice.join(', ')}`)
      const tests = files.filter(f => /\.test\.mjs$/.test(f))
      if (tests.length) {
        const testAt = step.text.indexOf('--test')
        const firstTestAt = step.text.indexOf(tests[0])
        if (testAt < 0 || testAt > firstTestAt) broken.push(`${suite.name}: --test must come before the test files`)
      }
    }
  assert.deepEqual(broken, [], 'a test:* script dropped --test into its file list or named a file twice (a bad merge)')
})

// What may follow --import: the starters, never a test file. Node runs a file there before the tests, and a test file put
// there by a merge also moves the real starter into the program's place, so the line runs nothing and exits 0
// (2026-12-24: test:presentation read `--import ./scripts/present-link.test.mjs scripts/one-engine.mjs --test …`).
export const STARTERS = ['one-engine.mjs', 'enterprise-resolve.mjs', 'recipes-in-reader.mjs']
/** What is wrong with one `node … --test …` step, by its words in order: [] when nothing. */
export function lineProblems(text) {
  const words = text.replace(/\$\(|\)/g, ' ').split(/\s+/).filter(Boolean), out = []
  const testAt = words.findIndex((word) => word === '--test')
  words.forEach((word, at) => {
    const imported = word === '--import' ? words[at + 1] : word.startsWith('--import=') ? word.slice('--import='.length) : null
    if (imported != null && !STARTERS.includes(String(imported).split('/').at(-1))) out.push(`--import ${imported} is not a starter (${STARTERS.join(', ')})`)
    if (/\.test\.(c|m)?js$/.test(word) && (testAt < 0 || at < testAt)) out.push(`${word} stands before --test`)
  })
  const seen = new Set()
  for (const word of words.filter((one) => /\.(c|m)?js$/.test(one) && !one.startsWith('-'))) {
    if (seen.has(word)) out.push(`${word} is named twice`)
    seen.add(word)
  }
  return out
}

test('every test:* line imports only starters, names its test files after --test, and none twice', () => {
  const broken = []
  for (const suite of suites)
    for (const step of suite.steps)
      if (/^node\s/.test(step.text) && /\s--(test|import)(\s|=|$)/.test(step.text)) broken.push(...lineProblems(step.text).map((problem) => `${suite.name}: ${problem}`))
  assert.deepEqual(broken, [], 'a test:* line would run nothing, or something twice (a bad merge of these long lines?)')
})

test('every root node --test run loads one engine', () => {
  const lacking = []
  for (const suite of suites.filter(s => !s.name.startsWith('web/app ')))
    for (const step of suite.steps)
      if (step.cwd === root && /^node\s/.test(step.text) && /\s--test(\s|$)/.test(step.text) && !step.text.includes(IMPORT))
        lacking.push(suite.name)
  assert.deepEqual(lacking, [], `add ${IMPORT} after \`node\` (two slateboxjs copies otherwise split the board rules)`)
})

// The packages `file` and the scripts it imports ask for by name, as [package, file that asks]. `read(path)` gives a file's
// text, or null. TypeScript reads the imports, so code in a string or a pattern is none. An import(…) isn't
// counted: a test may set up its own loader before it.
export function packagesReached(file, read, seen = new Set([file])) {
  const out = []
  for (const { moduleSpecifier } of ts.createSourceFile(file, read(file) ?? '', ts.ScriptTarget.Latest, false, ts.ScriptKind.JS).statements) {
    const name = moduleSpecifier?.text
    if (!name) continue
    if (name.startsWith('.')) {
      const next = join(dirname(file), name)
      if (!next.startsWith('scripts/') || seen.has(next) || read(next) == null) continue
      seen.add(next)
      out.push(...packagesReached(next, read, seen))
    } else if (/^(@[\w.-]+\/)?[\w.-]+(\/|$)/.test(name) && !isBuiltin(name)) out.push([name.split('/').slice(0, name[0] === '@' ? 2 : 1).join('/'), file])
  }
  return out
}

test('the root suites ask only for packages a clean root has', () => {
  const clean = JSON.parse(readFileSync(join(root, 'package-lock.json'), 'utf8')).packages
  const texts = new Map()
  const read = (file) => {
    if (!texts.has(file)) texts.set(file, /\.(c|m)?js$/.test(file) && existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : null)
    return texts.get(file)
  }
  const lacking = new Set()
  let files = 0
  for (const suite of suites.filter((one) => !one.name.startsWith('web/app ')))
    for (const step of suite.steps) {
      if (step.cwd !== root || !/^node\s/.test(step.text) || !/\s--test(\s|$)/.test(step.text) || step.text.includes('enterprise-resolve.mjs')) continue
      for (const file of namedFiles(step.text).flatMap((token) => globSync(token, { cwd: root }))) {
        files++
        // slateboxjs comes from the app, by one-engine
        for (const [name, asks] of packagesReached(file, read)) if (name !== 'slateboxjs' && !clean[`node_modules/${name}`]) lacking.add(`${name} in ${asks} (${suite.name}: ${file})`)
      }
    }
  assert.ok(files > 500, `only ${files} files looked at`)
  assert.deepEqual([...lacking].sort(), [], "ask web/app for its packages: createRequire(new URL('../web/app/package.json', import.meta.url))('…')")
})

/** The first of the app's root paths ('/server/...') that `file` reaches by its imports, as 'path in file', or null. An import(…) isn't counted. */
export function rootPathReached(file, read, seen = new Map()) {
  if (seen.has(file)) return seen.get(file)
  seen.set(file, null)
  for (const { moduleSpecifier } of ts.createSourceFile(file, read(file) ?? '', ts.ScriptTarget.Latest, false, ts.ScriptKind.JS).statements) {
    const name = moduleSpecifier?.text
    const found = !name ? null : /^\/(server|imports|client)\//.test(name) ? `${name} in ${file}` : name.startsWith('.') ? rootPathReached(join(dirname(file), name), read, seen) : null
    if (found) {
      seen.set(file, found)
      return found
    }
  }
  return null
}

test('a root suite that reaches the app\'s root paths loads the resolver for them', () => {
  const read = (file) => (/\.(c|m)?js$/.test(file) && existsSync(join(root, file)) ? readFileSync(join(root, file), 'utf8') : null)
  const seen = new Map(), lacking = []
  for (const suite of suites.filter((one) => !one.name.startsWith('web/app ')))
    for (const step of suite.steps) {
      if (step.cwd !== root || !/^node\s/.test(step.text) || !/\s--test(\s|$)/.test(step.text) || step.text.includes('enterprise-resolve.mjs')) continue
      for (const file of namedFiles(step.text).flatMap((token) => globSync(token, { cwd: root }))) {
        const found = rootPathReached(file, read, seen)
        if (found) lacking.push(`${suite.name}: ${file} reaches ${found}`)
      }
    }
  assert.deepEqual(lacking, [], 'add --import ./scripts/enterprise-resolve.mjs to that suite: without it the file fails to load and runs no case')
  const files = { 'a.mjs': "import './b.mjs'\n", 'b.mjs': "import { x } from '/server/x.mjs'\n", 'c.mjs': "const y = () => import('/server/x.mjs')\n" }
  assert.deepEqual(['a.mjs', 'c.mjs'].map((file) => rootPathReached(file, (one) => files[one])), ['/server/x.mjs in b.mjs', null])
})

// A package test file that loads the app's server modules, and the bare slateboxjs imports in it.
export const IMPORTS_APP_SERVER = /(?:import\s*\(|from\s)[^\n;]*(?:web\/app\/server\/|["'`]server\/)/
export const BARE_ENGINE_IMPORT = /(?:from\s*|import\s*\(\s*)["'`]slateboxjs(?:\/[^"'`]*)?["'`]/g
export function engineSplitRisk(text) {
  if (!text.includes('web/app') || !IMPORTS_APP_SERVER.test(text) || text.includes('one-engine.mjs')) return []
  return [...text.matchAll(BARE_ENGINE_IMPORT)].map(m => m[0])
}

test('package tests that load the app server resolve slateboxjs through the app', () => {
  const files = globSync('{packages,integrations}/*/test/**/*.{js,mjs,cjs}', { cwd: root, exclude: name => name.includes('node_modules') })
  const risky = files.flatMap(file => engineSplitRisk(readFileSync(join(root, file), 'utf8')).map(spec => `${file}: ${spec}`))
  assert.deepEqual(risky, [], 'use createRequire(web/app/package.json) for slateboxjs here (the root copy can be a different build than the app server reads)')
})

// The CI app jobs read the root .nvmrc; the app (Meteor's bundled Node) is web/app/.nvmrc. One version.
test('the root .nvmrc names the app\'s Node (web/app/.nvmrc)', () => {
  const read = (file) => readFileSync(join(root, file), 'utf8').trim()
  assert.equal(read('.nvmrc'), read('web/app/.nvmrc'), 'CI would test the app on another Node: make the two .nvmrc files match')
})

// The registerHooks names a module may import statically from node:module.
export const STATIC_REGISTER_HOOKS = /import\s*\{[^}]*\bregisterHooks\b[^}]*\}\s*from\s*["'](?:node:)?module["']/
test('one-engine.mjs loads on Node 22.13 (no static registerHooks import)', () => {
  assert.doesNotMatch(readFileSync(join(root, 'scripts/one-engine.mjs'), 'utf8'), STATIC_REGISTER_HOOKS,
    "read registerHooks off `import * as nodeModule from 'node:module'`: Node 22.13 has no such export")
})

// Every package or integration test directory, and whether a root suite runs it.
export function unrunPackages(dirs, rootScripts) {
  const text = Object.values(rootScripts).join('\n')
  const names = (pattern) => new RegExp(pattern).test(text)
  const esc = (v) => v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return dirs
    .filter(({ dir, name }) => !names(`(^|[\\s/'"=])${esc(dir)}([\\s/'"]|$)`) && !(name && names(`--workspace[= ]${esc(name)}(\\s|$)`)))
    .map(d => d.dir)
}

test('every package and integration with tests is run by a root suite', () => {
  const dirs = globSync('{packages,integrations}/*/test', { cwd: root }).map(test => {
    const dir = test.replace(/\/test$/, '')
    const manifest = join(root, dir, 'package.json')
    return { dir, name: existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')).name : null }
  })
  const tests = Object.fromEntries(scriptsOf('.'))
  assert.deepEqual(unrunPackages(dirs, tests), [], 'add a root test:* script that runs it (the post-ship runner runs only root suites)')
})

test('the suites that load board rules run the one-engine guard first', () => {
  const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).scripts
  for (const name of RULES_SUITES) {
    const first = namedFiles(pkg[name]).find(file => file.endsWith('.test.mjs'))
    assert.equal(first, 'scripts/one-engine.test.mjs', `${name} should start with scripts/one-engine.test.mjs`)
  }
})

test('the checks catch what they claim to', () => {
  // the --import line: a test file in a starter's place (701622135d's line), a test file before --test, a file twice
  assert.deepEqual(lineProblems('node --import ./scripts/present-link.test.mjs scripts/one-engine.mjs --test scripts/a.test.mjs scripts/b.test.mjs'), [
    '--import ./scripts/present-link.test.mjs is not a starter (one-engine.mjs, enterprise-resolve.mjs, recipes-in-reader.mjs)',
    './scripts/present-link.test.mjs stands before --test',
  ])
  assert.deepEqual(lineProblems('node --import ./scripts/one-engine.mjs scripts/a.test.mjs --test scripts/b.test.mjs'), ['scripts/a.test.mjs stands before --test'])
  assert.deepEqual(lineProblems('node --import ./scripts/one-engine.mjs --test scripts/a.test.mjs scripts/a.test.mjs'), ['scripts/a.test.mjs is named twice'])
  assert.deepEqual(lineProblems('node --import=./scripts/x.mjs --test scripts/a.test.mjs'), ['--import ./scripts/x.mjs is not a starter (one-engine.mjs, enterprise-resolve.mjs, recipes-in-reader.mjs)'])
  assert.deepEqual(lineProblems('node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --test --test-concurrency=1 scripts/a.test.mjs $(ls test/*.test.js)'), [])
  // 3: a package test loading the app server through a bare slateboxjs import is a split risk.
  const appTest = 'const app = new URL("../../../web/app/", import.meta.url)\nconst x = await import(new URL("server/a.mjs", app))\n'
  assert.deepEqual(engineSplitRisk(appTest + 'const { c } = await import("slateboxjs/catalog")'), ['import("slateboxjs/catalog"'])
  assert.deepEqual(engineSplitRisk(appTest + "import { c } from 'slateboxjs/operations'"), ["from 'slateboxjs/operations'"])
  assert.deepEqual(engineSplitRisk(appTest + 'const { c } = requireApp("slateboxjs/catalog")'), [])
  assert.deepEqual(engineSplitRisk('// spec: web/app/server/actions/generated/openapi.json\nimport x from "slateboxjs"'), [])
  // 8: a package is found through the scripts between, by its own name; a string, the app's files and Node's own are not.
  const some = {
    'scripts/a.test.mjs': "import test from 'node:test'\nimport { read } from './lib/read.mjs'\nimport x from '../web/app/server/x.mjs'\nconst page = `\nimport { atom } from 'jotai'\n`\nassert.match(page, /^import a from '@mui\\/icons-material'$/m)",
    'scripts/lib/read.mjs': "import fs from 'fs/promises'\nimport './../a.test.mjs'\nexport { a } from '@scope/two/deep.js'\nimport 'pdf-lib'\nconst b = await import('jotai')",
    'web/app/server/x.mjs': "import y from 'of-the-app'",
  }
  assert.deepEqual(packagesReached('scripts/a.test.mjs', (file) => some[file] ?? null), [['@scope/two', 'scripts/lib/read.mjs'], ['pdf-lib', 'scripts/lib/read.mjs']])
  // 5: a named registerHooks import fails; reading it off the namespace passes.
  assert.match("import { createRequire, registerHooks } from 'node:module'", STATIC_REGISTER_HOOKS)
  assert.match('import {registerHooks} from "module"', STATIC_REGISTER_HOOKS)
  assert.doesNotMatch("import * as nodeModule from 'node:module'\nconst registerHooks = nodeModule.registerHooks", STATIC_REGISTER_HOOKS)
  // 6: a package is run when a root script names its directory or its workspace.
  const dirs = [{ dir: 'integrations/zapier', name: 'zapier-slatebox' }, { dir: 'packages/slatebox-mcp', name: 'slatebox-mcp' }]
  assert.deepEqual(unrunPackages(dirs, { 'test:mcp': 'npm test --workspace slatebox-mcp' }), ['integrations/zapier'])
  assert.deepEqual(unrunPackages(dirs, { 'test:mcp': 'npm test --workspace slatebox-mcp-x' }), ['integrations/zapier', 'packages/slatebox-mcp'])
  assert.deepEqual(unrunPackages([{ dir: 'packages/slatebox', name: 'slatebox' }], { 'test:mcp': 'npm test --prefix packages/slatebox-mcp' }), ['packages/slatebox'])
  assert.deepEqual(unrunPackages(dirs, { 'test:zapier': 'npm test --prefix integrations/zapier', 'test:mcp': 'npm test --workspace=slatebox-mcp' }), [])
  // A suite run from a package directory is that package's business; only root runs need the import.
  assert.deepEqual(steps('cd packages/x && node --test $(ls test/*.test.js)', '/r').map(s => s.cwd), ['/r/packages/x'])
  assert.deepEqual(namedFiles(`node ${IMPORT} --test --test-concurrency=1 scripts/a.test.mjs $(ls test/*.test.js | grep -v b)`), [
    './scripts/one-engine.mjs',
    'scripts/a.test.mjs',
    'test/*.test.js',
  ])
})
