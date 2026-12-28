// The captured share pictures of Slatebox's own presentations (presentation-og.mjs): a still of each deck's first step
// as it plays, with the title band laid over it, captured by scripts/presentation-og-capture.mjs from a running app and
// kept in private/library-og/ (<slug>.png, and presentations.json: slug → { source, title }).
//
// A still is served only while it is fresh: the deck's source (its drawing operations and steps for a catalog deck, its
// slate and look for a showcase deck; where 3D is on, also what it is told with there) and its title are the ones it was
// captured from. A deck changed since gets the
// drawn cover until its still is captured again, so a picture never shows a deck that is no longer there.
import { createHash } from 'node:crypto'
import { CATALOG_DECKS } from '../../imports/api/common/library-decks/index.mjs'
import { SHOWCASE_BOARDS } from '../../imports/api/common/library-decks/showcase-boards.mjs'
import { SHOWCASE_TALKS } from '../../imports/api/common/library-talks/index.mjs'
import { solidsHere } from '../../imports/api/common/solids/flag.mjs'
import { showcasePresentations } from './showcase/presentations.mjs'

export const STILLS_DIR = 'library-og'
export const STILLS_MANIFEST = `${STILLS_DIR}/presentations.json`

const hash = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 32)

/**
 * A built-in deck's source fingerprint (what its still was captured from), or null for any other slug. Where 3D is on a deck
 * opens otherwise than where it is off (its `build.opens`, else a showcase's telling's). The fingerprint is of what opens here,
 * so a still of the one form is never served for the other; there it is of the opening alone, all a still shows, and a
 * change to a later step leaves the still as it is.
 */
export function deckSource(slug, on = solidsHere()) {
  const catalog = CATALOG_DECKS.find((entry) => entry.slug === slug)
  const look = catalog && { background: catalog.background, motionStyle: catalog.motionStyle ?? null, decor: catalog.decor ?? null }
  if (on && catalog?.build?.opens) return hash({ ...look, opens: catalog.build.opens() })
  if (catalog) return hash({ background: catalog.background, ops: catalog.ops(), steps: catalog.steps, motionStyle: look.motionStyle, decor: look.decor })
  const showcase = showcasePresentations.find((entry) => entry.slug === slug)
  const telling = showcase && on && [...SHOWCASE_TALKS, ...SHOWCASE_BOARDS].find((entry) => entry.slug === slug)
  if (telling) return hash({ background: telling.background ?? null, opens: telling.build.opens() })
  if (showcase) return hash({ slate: showcase.slate, look: showcase.look ?? null })
  return null
}

/** Every built-in deck's slug, title and source fingerprint (what the capture script writes). */
export function builtinDecks() {
  return [...CATALOG_DECKS, ...showcasePresentations].map((entry) => ({ slug: entry.slug, title: entry.title, source: deckSource(entry.slug) }))
}

/** Whether a manifest entry is fresh for this deck and title. */
export function stillIsFresh(manifest, slug, title) {
  const entry = manifest?.[slug]
  if (!entry?.source) return false
  return entry.source === deckSource(slug) && (title === undefined || entry.title === title)
}

/**
 * readFile(path under private/) → Buffer | null. → still(item) → the PNG bytes of a fresh still for the item, or null.
 * The manifest and each deck's fingerprint are read once.
 */
export function createStills({ readFile }) {
  let manifest = null
  const fresh = new Map()
  return async (item) => {
    if (!item?.slug) return null
    if (manifest === null) {
      try { manifest = JSON.parse(String(await readFile(STILLS_MANIFEST) || '{}')) } catch { manifest = {} }
    }
    const key = `${item.slug}:${item.title}`
    if (!fresh.has(key)) fresh.set(key, stillIsFresh(manifest, item.slug, item.title))
    if (!fresh.get(key)) return null
    try { return (await readFile(`${STILLS_DIR}/${item.slug}.png`)) || null } catch { return null }
  }
}
