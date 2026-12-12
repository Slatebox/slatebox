// One engine per test run (MIT, test support).
//
// The app bundles the slateboxjs copy that web/app/package.json resolves. A test under scripts/ that
// imports `slateboxjs/...` would otherwise resolve the root node_modules copy, which on a dev machine
// is often a different build (a linked checkout, a scratch build). The engine keeps per-copy state
// (the workshop rules registry, rulebook hooks), so a test that loads rules through one copy and then
// calls server code that reads the other copy sees "board rules have not loaded" (2026-12-11 audit:
// 188 Mac failures in conversation, projects, library and courses).
//
// Every root `node --test` suite loads this with `--import ./scripts/one-engine.mjs`; node --test passes
// execArgv on to each test file's child process, so one flag per suite covers every file.
// scripts/check-suites.test.mjs keeps that true, and scripts/one-engine.test.mjs runs first in the
// suites that load board rules so a split shows up as one clear failure.
//
// module.registerHooks arrived in Node 22.15. The published packages promise Node 22.13 (llms.txt),
// and their CI jobs run there, so the hook is read off the namespace (a named import is a
// SyntaxError on 22.13). Without it there is nothing to unify when the app has no engine of its own
// or both copies are the same file; two different copies stop the run with the fix.
import * as nodeModule from 'node:module'
import { existsSync, realpathSync } from 'node:fs'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const app = join(root, 'web/app')
export const appParent = pathToFileURL(join(app, 'package.json')).href

const marker = Symbol.for('slatebox.oneEngine')

// The app's engine directory (a real dir or a linked checkout), as a file URL prefix. A linked engine
// checkout imports its peers (react, …) from the app, as the app's bundler resolves them.
function appEngineDir() {
  const link = join(app, 'node_modules/slateboxjs')
  if (!existsSync(link)) return null
  try {
    return pathToFileURL(realpathSync(link) + sep).href
  } catch {
    return null
  }
}

export const isEngineSpecifier = specifier => specifier === 'slateboxjs' || specifier.startsWith('slateboxjs/')

const { createRequire } = nodeModule
const registerHooks = nodeModule.registerHooks

// The realpath of the root node_modules engine (what a test under scripts/ resolves), or null.
function rootEngineDir() {
  const link = join(root, 'node_modules/slateboxjs')
  try {
    return existsSync(link) ? realpathSync(link) + sep : null
  } catch {
    return null
  }
}

// What to do on a Node without registerHooks: 'none' (no app engine), 'same' (one copy) or 'split'.
export function withoutHooks({ engineDir = appEngineDir(), rootEngine = rootEngineDir() } = {}) {
  if (!engineDir) return 'none'
  const appCopy = engineDir.startsWith('file:') ? fileURLToPath(engineDir) : engineDir
  if (!rootEngine || rootEngine === appCopy) return 'same'
  return 'split'
}

export const NEEDS_HOOKS = 'Node >= 22.15 needed to unify two slateboxjs copies; run npm run engine:link'

if (!globalThis[marker] && typeof registerHooks !== 'function') {
  if (withoutHooks() === 'split') throw new Error(NEEDS_HOOKS)
  globalThis[marker] = { appParent, engineDir: appEngineDir(), hooks: false }
} else if (!globalThis[marker]) {
  const engineDir = appEngineDir()
  const appRequire = createRequire(appParent)
  let resolvingForApp = false
  globalThis[marker] = { appParent, engineDir, hooks: true }
  registerHooks({
    resolve(specifier, context, next) {
      if (isEngineSpecifier(specifier) && !resolvingForApp) {
        // require() resolves from the parent module's paths, not parentURL, so it gets the app's
        // require.resolve; import gets the default resolver with the app as its parent.
        if (context.conditions?.includes('require') && !context.conditions.includes('import')) {
          resolvingForApp = true // appRequire.resolve runs these hooks again
          try {
            return { url: pathToFileURL(appRequire.resolve(specifier)).href, shortCircuit: true }
          } finally {
            resolvingForApp = false
          }
        }
        return next(specifier, { ...context, parentURL: appParent })
      }
      try {
        return next(specifier, context)
      } catch (error) {
        const fromEngine = engineDir && context.parentURL?.startsWith(engineDir)
        if (fromEngine && (error?.code === 'ERR_MODULE_NOT_FOUND' || error?.code === 'MODULE_NOT_FOUND') && !specifier.startsWith('.') && !specifier.startsWith('/'))
          return next(specifier, { ...context, parentURL: appParent })
        throw error
      }
    },
  })
}
