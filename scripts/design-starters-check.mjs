// What a set of design starters must pass before it joins web/app/imports/api/common/library-designs/index.mjs:
//   node --import ./scripts/one-engine.mjs scripts/design-starters-check.mjs [starter or set files]
// Each file exports a starter as its default, or lists of them (a set-*.mjs). With no file, the ones that have joined.
// Prints every fault in words and answers 1 when there is one.
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { DESIGN_STARTERS } from '../web/app/imports/api/common/library-designs/index.mjs'
import { designStarter } from '../web/app/imports/api/common/library-designs/kit.mjs'
import { checkStarter } from './design-starters-rules.mjs'

const files = process.argv.slice(2)
let faults = 0
const check = async (name, starter, made = false) => {
  const found = []
  try {
    // too many search words stop designStarter: say so, and still check the pages
    if (!made) try { designStarter(starter) } catch (error) { found.push(error.message); starter = { ...starter, synonyms: [] } }
    found.push(...await checkStarter(made ? starter : designStarter(starter)))
  } catch (error) { found.push(`could not be drawn: ${String(error.message).slice(0, 300)}`) }
  faults += found.length
  console.log(`${name}: ${found.length ? `${found.length} faults` : 'keeps every rule'}${found.map((fault) => `\n  ${fault}`).join('')}`)
}
for (const starter of files.length ? [] : DESIGN_STARTERS) await check(starter.slug, starter, true)
for (const file of files) {
  const starters = Object.values(await import(pathToFileURL(resolve(file)))).flat().filter((starter) => starter?.slug && starter.pages)
  if (!starters.length) { faults++; console.log(`${file}: exports no starter`) }
  for (const starter of starters) await check(starter.slug, starter)
}
process.exitCode = faults ? 1 : 0
