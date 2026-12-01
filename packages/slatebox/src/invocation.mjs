// How the person started this command, so every command it tells them to run next works as typed.
// `npx slatebox install` puts no `slatebox` on the PATH: its hints must say `npx slatebox status`,
// or the very next step after an install is "command not found". A global install
// (npm i -g slatebox) keeps the bare `slatebox status`.
import { fileURLToPath } from 'node:url'

const HERE = fileURLToPath(import.meta.url)

// npx (and `npm create slatebox`, `npm exec slatebox`) run the package from npm's _npx cache.
const inNpxCache = path => /[\\/]_npx[\\/]/.test(String(path || ''))

/**
 * 'npx slatebox' when this run came through npx (npm sets npm_command=exec; the package itself
 * then lives under npm's _npx cache, which also covers `npm create slatebox`), else 'slatebox'.
 */
export function detectRunAs(env = {}, paths = []) {
  if (env.npm_command === 'exec') return 'npx slatebox'
  if (paths.some(inNpxCache)) return 'npx slatebox'
  return 'slatebox'
}

const defaultPaths = () => [HERE, process.argv[1]]

let current = detectRunAs(process.env, defaultPaths())

/** Set once per run from the run's own environment (main() in cli.mjs). */
export function setRunAs(env, paths = defaultPaths()) {
  current = detectRunAs(env || {}, paths)
  return current
}

/** The command to print before a subcommand: `${runAs()} status`. */
export const runAs = () => current
