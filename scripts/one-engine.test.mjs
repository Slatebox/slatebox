// Guard: one slateboxjs per test run. Runs first in the suites that load board rules
// (conversation, projects, library, courses), so two engine copies show up as one clear failure
// with the fix, not as dozens of "board rules have not loaded" errors further down.
//
// A test under scripts/ loads the rules through the engine it resolves; server modules under
// web/app/server read the rules registry of the engine *they* resolve. The registry lives in the
// engine module, so the two must be the same file (scripts/one-engine.mjs makes them so).
import assert from 'node:assert/strict'
import test from 'node:test'
import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SINGLE_FILE, diagnose, diagnoseInstall } from './doctor.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const FIX = 'two slateboxjs copies: run `npm run engine:link -- <engineDir>` and run node --test with --import ./scripts/one-engine.mjs'

const resolveFrom = parent => {
  try {
    return realpathSync(createRequire(join(root, parent, 'x.mjs')).resolve('slateboxjs/workshops'))
  } catch (error) {
    return `unresolved (${error.code || error.message})`
  }
}

// The engine package dir holding a resolved file, and its BUILD stamp for the message.
function enginePackage(file) {
  for (let dir = dirname(file); dir !== dirname(dir); dir = dirname(dir)) {
    const pkg = join(dir, 'package.json')
    if (existsSync(pkg) && JSON.parse(readFileSync(pkg, 'utf8')).name === 'slateboxjs') return dir
  }
  return null
}
const stamp = dir => {
  try {
    const build = JSON.parse(readFileSync(join(dir, 'dist/BUILD.json'), 'utf8'))
    return `${build.commit?.slice(0, 8)}${build.dirty ? ' dirty' : ''}`
  } catch {
    return 'no BUILD.json'
  }
}

// A worktree with a shadow or partial install fails here once, with the fix, instead of as scattered
// "cannot find package" and "does not provide an export" errors in the files after it (scripts/doctor.mjs).
test('this checkout has its own installs and an engine for the app (npm run doctor)', () => {
  const { app } = diagnose(root)
  const { problems } = diagnoseInstall(root)
  assert.ok(app.real, 'the app has no slateboxjs: run `npm run engine:link -- <engineDir>`')
  assert.deepEqual(problems, [], `npm run doctor lists what to fix; ${SINGLE_FILE}`)
})

test('the one-engine resolve hook is loaded', () => {
  assert.ok(globalThis[Symbol.for('slatebox.oneEngine')], `${FIX} (this run has no one-engine hook)`)
})

test('scripts/ and web/app/server resolve the same slateboxjs', () => {
  const fromScripts = resolveFrom('scripts')
  const fromServer = resolveFrom('web/app/server')
  const describe = file => (file.startsWith('/') ? `${file} [${stamp(enginePackage(file))}]` : file)
  assert.equal(fromScripts, fromServer, `${FIX}\n  scripts/        -> ${describe(fromScripts)}\n  web/app/server/ -> ${describe(fromServer)}`)
})

test('board rules loaded by a test are the rules the server reads', async () => {
  await import('slateboxjs/workshops/rules')
  const testSide = await import('slateboxjs/workshops')
  // The server's own ESM entry for slateboxjs/workshops, resolved from web/app/server.
  const serverFile = resolveFrom('web/app/server')
  const dir = serverFile.startsWith('/') ? enginePackage(serverFile) : null
  assert.ok(dir, `${FIX} (web/app/server cannot resolve slateboxjs: ${serverFile})`)
  const entry = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).exports['./workshops'].import
  const serverSide = await import(pathToFileURL(join(dir, entry)).href)
  for (const kind of ['axis', 'pipeline', 'budget']) {
    assert.equal(testSide.workshopRulesLoaded(kind), true, `the rules import did not register ${kind}`)
    assert.equal(serverSide.workshopRulesLoaded(kind), true, `${FIX} (rules for ${kind} loaded in the test's copy, not the server's)`)
  }
})
