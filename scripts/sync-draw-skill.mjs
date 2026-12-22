#!/usr/bin/env node
// The files skills/draw-diagram carries from the app, byte for byte: the reader that decides whether a diagram opens
// from a link. The skill is installed on its own (npx skills add Slatebox/slatebox), so it cannot import them; with a
// copy of the same files it can never write a link the app refuses. Run after changing any of them:
//   node scripts/sync-draw-skill.mjs          copies them
//   node scripts/sync-draw-skill.mjs --check  exits 1 when a copy differs (scripts/draw-skill.test.mjs)
import { copyFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

export const SHARED = Object.freeze([
  'draw-link/read.mjs', 'draw-link/diagram.mjs',
  'mermaid/parse.mjs', 'mermaid/kinds.mjs', 'mermaid/text.mjs', 'mermaid/errors.mjs', 'mermaid/text-scan.mjs',
  'architecture/roles.mjs', 'architecture/role-icons.mjs',
])
const from = (file) => fileURLToPath(new URL(`../web/app/imports/api/common/${file}`, import.meta.url))
const to = (file) => fileURLToPath(new URL(`../skills/draw-diagram/scripts/reader/${file}`, import.meta.url))

/** The files whose copy in the skill is missing or different. */
export const staleCopies = () => SHARED.filter((file) => !existsSync(to(file)) || !readFileSync(to(file)).equals(readFileSync(from(file))))

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes('--check')) {
    const stale = staleCopies()
    if (stale.length) {
      console.error(`skills/draw-diagram is behind the app: ${stale.join(', ')}. Run node scripts/sync-draw-skill.mjs`)
      process.exit(1)
    }
  } else {
    for (const file of SHARED) {
      mkdirSync(dirname(to(file)), { recursive: true })
      copyFileSync(from(file), to(file))
    }
  }
}
