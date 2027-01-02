// The page worker as one file: server/common/page-worker.mjs and everything it imports, bundled into
// web/app/private/page-reader/worker.cjs, which server/common/page-pool.mjs runs in a worker thread.
//
//   node scripts/page-worker.mjs          checks the bundle is up to date
//   node scripts/page-worker.mjs --write  remakes it (after a change to anything it holds)
//
// How it is made and checked: scripts/reader-bundle.mjs. scripts/page-readers.test.mjs runs the check.
import { join } from 'node:path'
import { app, readerBundle } from './reader-bundle.mjs'

export const ENTRY = join(app, 'server/common/page-worker.mjs')
export const TARGET = join(app, 'private/page-reader/worker.cjs')
export const { sources, stamp, recorded, write, check } = readerBundle({
  entry: ENTRY, target: TARGET, script: 'scripts/page-worker.mjs',
  instead: { 'slateboxjs/operations': join(app, 'server/apart/no-engine.mjs') }, // (a page is read here, nothing is drawn: as in repo-reading-program.mjs)
  header: [
    '// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).',
    '// Made by scripts/page-worker.mjs from server/common/page-worker.mjs: do not edit by hand.',
  ],
})
check(import.meta.url)
