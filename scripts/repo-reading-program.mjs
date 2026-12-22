// The reader of the files a person sends to be drawn, as one committed file the server gives to a process of its own:
//   components   web/app/server/apart/component-reader.mjs → web/app/private/apart/components.cjs
//
//   node scripts/repo-reading-program.mjs          checks it is up to date
//   node scripts/repo-reading-program.mjs --write  remakes it (after a change to anything it holds)
//
// How it is made and checked: scripts/reader-bundle.mjs. scripts/apart-readings.test.mjs runs the check.
import { join } from 'node:path'
import { app, readerBundle } from './reader-bundle.mjs'

const script = 'scripts/repo-reading-program.mjs'
export const components = readerBundle({
  entry: join(app, 'server/apart/component-reader.mjs'), target: join(app, 'private/apart/components.cjs'), script,
  header: [
    '// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).',
    `// Made by ${script} from server/apart/component-reader.mjs: do not edit by hand.`,
  ],
})
components.check(import.meta.url)
