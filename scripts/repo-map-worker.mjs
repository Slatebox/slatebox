// The reader of public repositories (/map) as one file: server/repo-map/worker.mjs and everything it imports, bundled by
// esbuild into web/app/private/repo-map/worker.cjs, which the server runs in a process of its own (server/repo-map/scan.mjs).
//
//   node scripts/repo-map-worker.mjs          checks the bundle is up to date
//   node scripts/repo-map-worker.mjs --write  remakes it (after a change to anything it holds)
//
// How it is made and checked: scripts/reader-bundle.mjs. scripts/repo-map-worker.test.mjs runs the check.
import { join } from 'node:path'
import { app, readerBundle } from './reader-bundle.mjs'

export { ESBUILD_VERSION } from './reader-bundle.mjs'
export const ENTRY = join(app, 'server/repo-map/worker.mjs')
export const TARGET = join(app, 'private/repo-map/worker.cjs')
export const { sources, stamp, recorded, write, check } = readerBundle({
  entry: ENTRY, target: TARGET, script: 'scripts/repo-map-worker.mjs',
  header: [
    '// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).',
    '// Made by scripts/repo-map-worker.mjs from server/repo-map/worker.mjs: do not edit by hand.',
  ],
})
check(import.meta.url)
