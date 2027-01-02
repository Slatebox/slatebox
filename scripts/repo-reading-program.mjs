// The readers of a repository's files for a person, and of a large diagram, each as one committed file the server gives
// to a process of its own:
//   recipes      enterprise/server/recipes/reading/reader.mjs → generated/program.mjs beside it (enterprise code: a module that
//                exports its text, since web/app/private is MIT)
//   components   web/app/server/apart/component-reader.mjs → web/app/private/apart/components.cjs
//   diagrams     web/app/server/apart/diagram-reader.mjs → web/app/private/apart/diagrams.cjs
//   files        web/app/server/apart/file-reader.mjs → web/app/private/apart/files.cjs
//
//   node scripts/repo-reading-program.mjs          checks they are up to date
//   node scripts/repo-reading-program.mjs --write  remakes them (after a change to anything they hold)
//
// How they are made and checked: scripts/reader-bundle.mjs. scripts/recipe-reading.test.mjs and scripts/apart-readings.test.mjs run the checks.
import { join } from 'node:path'
import { app, readerBundle, root } from './reader-bundle.mjs'

const script = 'scripts/repo-reading-program.mjs'
// (none of them holds the engine)
const instead = { 'slateboxjs/operations': join(app, 'server/apart/no-engine.mjs') }
export const recipes = readerBundle({
  entry: join(root, 'enterprise/server/recipes/reading/reader.mjs'), target: join(root, 'enterprise/server/recipes/reading/generated/program.mjs'), script,
  instead,
  header: [
    '// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).',
    '// Not MIT: see enterprise/README.md.',
    '/* eslint-disable */',
    `// Made by ${script} from reader.mjs: do not edit by hand.`,
  ],
  // (a line for each statement the bundler ends with a line break, so a change shows as the lines it changes)
  wrap: (code) => `export default [\n${code.split('\n').map((line) => `${JSON.stringify(line)},`).join('\n')}\n].join('\\n')\n`,
})
const open = (from) => [
  '// Copyright (c) 2026 Slatebox LLC and Slatebox contributors. MIT License (LICENSE at the repository root).',
  `// Made by ${script} from server/apart/${from}: do not edit by hand.`,
]
export const components = readerBundle({
  entry: join(app, 'server/apart/component-reader.mjs'), target: join(app, 'private/apart/components.cjs'), script, header: open('component-reader.mjs'),
})
export const diagrams = readerBundle({
  entry: join(app, 'server/apart/diagram-reader.mjs'), target: join(app, 'private/apart/diagrams.cjs'), script, header: open('diagram-reader.mjs'),
  instead,
})
export const files = readerBundle({
  entry: join(app, 'server/apart/file-reader.mjs'), target: join(app, 'private/apart/files.cjs'), script, header: open('file-reader.mjs'),
  instead,
})
recipes.check(import.meta.url)
components.check(import.meta.url)
diagrams.check(import.meta.url)
files.check(import.meta.url)
