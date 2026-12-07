// The wait before a library item plays (/library/<slug>/play, /library/<slug>/slate, the item page's live slate): the
// Slatebox tile mark (SlateLoading.jsx PlayLoading) from the first paint until the first step is drawn, with words a
// screen reader hears ("Loading course"). And the one read of the item those pages share: /play reads it to choose the
// player, and a presentation's player reads it again for its deck, so the second read takes the first's answer
// instead of going to the server again.
import { isInfographicSlate } from './librarySlateModel.mjs'

/** The player's background while it loads (the course and presentation players' own dark ground). */
export const PLAY_BG = '#15110e'
/** The tile mark's strokes on it. */
export const PLAY_INK = '#f6efe3'

/** What a screen reader hears while `item` loads: "Loading course", "Loading infographic", "Loading presentation" or "Loading slate". */
export function loadingLabel(item) {
  if (!item) return 'Loading'
  if (item.kind === 'course') return 'Loading course'
  if (isInfographicSlate(item)) return 'Loading infographic'
  if (item.kind === 'presentation') return 'Loading presentation'
  return 'Loading slate'
}

/** How long one read of an item is shared (ms): long enough for the page that chose the player and the player itself. */
export const SHARED_READ_MS = 30_000

/**
 * One library.get per item at a time: `read(slug)` answers every caller asking for `slug` within SHARED_READ_MS with
 * the same promise (a failed read is not kept: the next caller reads again). `get` is library.get ({ itemId }).
 */
export function sharedItemRead(get, { now = () => Date.now(), ttl = SHARED_READ_MS } = {}) {
  const reads = new Map()
  return function read(slug) {
    const key = String(slug || '')
    const had = reads.get(key)
    if (had && now() - had.at < ttl) return had.promise
    const promise = Promise.resolve().then(() => get({ itemId: slug }))
    reads.set(key, { promise, at: now() })
    promise.catch(() => { if (reads.get(key)?.promise === promise) reads.delete(key) })
    return promise
  }
}
