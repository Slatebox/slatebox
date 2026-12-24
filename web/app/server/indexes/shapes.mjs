// The shape library (server/shapes): a drawing taken out of someone's drawings can be brought back for 30 days, then its row
// goes. Each person's places in the last hour (drawing-places.mjs) go two hours after the last one was taken.
import { PLACE_MS } from '../shapes/drawing-places.mjs'
import { REMOVED_KEPT_MS } from '../shapes/removed-kept.mjs'

export default [
  ['shapes', { removedAt: 1 }, { expireAfterSeconds: REMOVED_KEPT_MS / 1000 }],
  ['drawingPlaces', { touchedAt: 1 }, { expireAfterSeconds: 2 * PLACE_MS / 1000 }],
]
