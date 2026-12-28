// Builds the eight 3D talks of their own (web/app/imports/api/common/library-talks/) into files: <folder>/<slug>.json, each
// { slate, deck }, the slate as Slatebox stores one and the deck as Present plays it. The same notes in the same order
// every time, so two builds can be compared.
// Run: npm run talks -- <folder>    (or: node --import ./scripts/one-engine.mjs scripts/build-talks.mjs <folder>)
import { mkdirSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'

const { applyPlanToJSON } = await import(createRequire(new URL('../web/app/package.json', import.meta.url)).resolve('slateboxjs/operations'))
const folder = process.argv[2] && resolve(process.argv[2])
if (!folder) { console.error('Give a folder: npm run talks -- <folder>'); process.exit(1) }
mkdirSync(folder, { recursive: true })
for (const talk of LIBRARY_TALKS) {
  const { slate, deck } = talk.build(applyPlanToJSON)
  writeFileSync(join(folder, `${talk.slug}.json`), `${JSON.stringify({ slate, deck })}\n`)
  console.log(`${talk.slug}: ${slate.nodes.length} notes, ${deck.steps.length} steps, ${deck.steps.filter((step) => step.lift).length} in 3D`)
}
