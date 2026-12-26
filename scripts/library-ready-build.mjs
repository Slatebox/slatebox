// The library's catalog presentations as a server stores them, made once while the self-hosted image is built, so that
// a first start only stores them (web/app/server/library/ready-decks.mjs; self-host/Dockerfile, library-snapshot):
//
//   node scripts/library-ready-build.mjs --out <dir>
//
// Once as a server with 3D on makes them and once as one with 3D off does, the held ones too. Which of them a server
// seeds is decided there.
import { mkdirSync, realpathSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { CATALOG_DECKS } from '../web/app/imports/api/common/library-decks/index.mjs'
import { LIBRARY_TALKS } from '../web/app/imports/api/common/library-talks/index.mjs'
import { drawnDeck } from '../web/app/server/library/catalog-decks.mjs'
import { READY_FORMAT, readySet } from '../web/app/server/library/ready-decks.mjs'

/** → { decks, bytes } */
export function buildReady({ out, apply }) {
  const sets = {}
  let bytes = 0
  for (const [on, entries] of [['1', [...CATALOG_DECKS, ...LIBRARY_TALKS]], ['0', CATALOG_DECKS]]) {
    process.env.SLATEBOX_3D = on // (what the server's own switch reads, solids/flag.mjs)
    const set = readySet()
    mkdirSync(path.join(out, set), { recursive: true })
    sets[set] = {}
    for (const entry of entries) {
      const { hash, sizeBytes, preview, content } = drawnDeck(entry, apply)
      writeFileSync(path.join(out, set, `${entry.slug}.json`), JSON.stringify(content()))
      sets[set][entry.slug] = { hash, sizeBytes, preview }
      bytes += sizeBytes
    }
  }
  writeFileSync(path.join(out, 'index.json'), JSON.stringify({ format: READY_FORMAT, ...sets }, null, 1) + '\n')
  return { with3d: Object.keys(sets['3d']).length, flat: Object.keys(sets.flat).length, bytes }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === realpathSync(process.argv[1])) {
  const at = process.argv.indexOf('--out')
  if (at < 0 || !process.argv[at + 1]) throw new Error('Usage: library-ready-build.mjs --out <dir>')
  const { applyPlanToJSON } = createRequire(new URL('../web/app/package.json', import.meta.url))('slateboxjs/operations')
  const made = buildReady({ out: path.resolve(process.argv[at + 1]), apply: applyPlanToJSON })
  console.log(`[library-ready] ${made.with3d} presentations with 3D, ${made.flat} without, ${(made.bytes / 1e6).toFixed(1)} MB`)
}
