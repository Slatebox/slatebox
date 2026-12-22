// Runs the recipes' own suites through the reader's process (MIT, test support): with this loaded, every import of a recipe
// that reads a repository's files gets one whose run goes through enterprise/server/recipes/reading/host.mjs, as on the
// server. A suite must pass both ways (test:recipes-github runs them here, test:recipe-reading there).
//   node --import ./scripts/one-engine.mjs --import ./scripts/enterprise-resolve.mjs --import ./scripts/recipes-in-reader.mjs --test <files>
import { registerHooks } from 'node:module'
import './enterprise-resolve.mjs'

const reading = new URL('../enterprise/server/recipes/reading/', import.meta.url).href
const RECIPE = /\/enterprise\/recipes\/github-(?:architecture|infrastructure|pr-impact|mermaid-sync)\/index\.mjs$/

registerHooks({
  load(url, context, next) {
    if (!RECIPE.test(url)) return next(url, context)
    return { format: 'module', shortCircuit: true, source: `
      import run from './run.mjs'
      import manifest from './manifest.mjs'
      import { createRepoReader } from '${reading}host.mjs'
      import program from '${reading}generated/program.mjs'
      import { createTurns } from '/server/apart/turns.mjs'
      const free = () => createTurns({ most: 50, perPerson: 50 })
      const reader = createRepoReader({ program: async () => program, turns: { living: free(), working: free() }, spare: () => 9999 })
      export default Object.freeze({ manifest, run: (ctx) => reader.run({ manifest, run }, ctx, { person: 'test' }) })` }
  },
})
