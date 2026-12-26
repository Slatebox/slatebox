// The library's catalog presentations, made ready while the image is built. What a server makes of them depends on
// one thing of its own, whether 3D is on (no date, address, id or language; scripts/library-ready.test.mjs), yet drawing
// all 21 at a first start took 2.4 GB of short-lived memory, on servers that have 1 GB. The self-hosted image keeps what they come to in
// /opt/slatebox/library-ready (scripts/library-ready-build.mjs, self-host/Dockerfile), and the seeder stores it
// (catalog-decks.mjs). Everywhere else, and for a file that is missing or damaged, the server draws them itself.
//
//   index.json              { format, 3d: { <slug>: { hash, sizeBytes, preview } }, flat: { ... } }
//   3d/<slug>.json          the version's content where 3D is on (the 3D talks are here only)
//   flat/<slug>.json        and where it is off
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { contentHash } from './snapshot.mjs'

export const READY_FORMAT = 'slatebox-library-ready-1'
export const readySet = (on = solidsHere()) => (on ? '3d' : 'flat')
export const readyDir = (env = process.env) => env.SLATEBOX_LIBRARY_READY_DIR || '/opt/slatebox/library-ready'

/** → (slug) => { hash, sizeBytes, preview, content() } or null. content() reads the file; null when it is not what the index says. */
export function readyDecks({ dir = readyDir(), set = readySet() } = {}) {
  let decks = {}
  try {
    const index = JSON.parse(readFileSync(path.join(dir, 'index.json'), 'utf8'))
    if (index.format === READY_FORMAT) decks = index[set] || {}
  } catch { /* none here: the server draws them itself */ }
  return (slug) => {
    if (!Object.hasOwn(decks, slug)) return null
    const { hash, sizeBytes, preview } = decks[slug]
    return {
      hash, sizeBytes, preview,
      content() {
        try {
          const content = JSON.parse(readFileSync(path.join(dir, set, `${slug}.json`), 'utf8'))
          return contentHash(content) === hash ? content : null
        } catch {
          return null
        }
      },
    }
  }
}
