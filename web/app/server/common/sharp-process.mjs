// The process sharp runs in, for a picture (picture-worker.mjs) or a drawing (render-svg.mjs): no environment (no settings, no
// keys), a small heap, a low priority, and a limit on its memory that the system keeps. Past that an allocation fails and this
// process ends, never the app.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { setPriority } from 'node:os'
import { dirname, join } from 'node:path'

// In megabytes of writable address space, which is what Linux counts (RLIMIT_DATA). At rest the process has about 370 of it,
// nearly all of it stacks it never touches, and 70 in use: so it can use about 550 at most. (macOS does not keep this limit.)
export const DATA_LIMIT_MB = 850
const MB = 1024 * 1024
/** What a process of it may take: at rest, and at most. */
export const REST_BYTES = 70 * MB
export const MOST_BYTES = 490 * MB

// The directory whose node_modules holds sharp: the Meteor server bundle's npm folder, or (outside
// Meteor, in the unit tests) the nearest one above this process's working directory.
function sharpHome() {
  const serverDir = globalThis.__meteor_bootstrap__?.serverDir
  const candidates = []
  if (serverDir) candidates.push(join(serverDir, 'npm'))
  for (let dir = process.cwd(); ; dir = dirname(dir)) {
    candidates.push(dir, join(dir, 'web', 'app'))
    if (dirname(dir) === dir) break
  }
  const home = candidates.find((dir) => existsSync(join(dir, 'node_modules', 'sharp', 'package.json')))
  if (!home) throw Object.assign(new Error('The image renderer is not installed.'), { code: 'unavailable' })
  return home
}

/** The writable address space, in bytes, of a process that may take `most`. */
export const dataLimit = (most = MOST_BYTES) => DATA_LIMIT_MB * MB - (MOST_BYTES - most)

/** A process that runs `code` with sharp at hand. most: the most bytes it may take; over: so many past that before an allocation fails (for one that watches itself). options: spawn's. */
export function startSharp(code, { heapMB, most = MOST_BYTES, over = 0, args = [], env = {}, ...options }) {
  const command = [process.execPath, `--max-old-space-size=${heapMB}`, '-e', code, ...args]
  if (process.platform === 'linux') command.unshift('/bin/sh', '-c', 'ulimit -d "$0" && exec "$@"', String(Math.round((dataLimit(most) + over) / 1024)))
  const child = spawn(command[0], command.slice(1), { cwd: sharpHome(), env: { PATH: process.env.PATH || '', ...env }, ...options })
  try { setPriority(child.pid, 10) } catch { /* lowering the priority is best effort */ }
  return child
}
