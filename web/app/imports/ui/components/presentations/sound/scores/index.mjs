// The scores that are fetched one by one, only when one is to be played: the four of score.mjs come with the player itself.
//   loadScore(id) → a promise of the score of that name; what is unknown here plays as what stands in for it (bank-pieces.mjs)
import { standIn } from '../../../../../api/common/bank-pieces.mjs'
import { FIRST_LIGHT, SCORES } from '../score.mjs'

const LATER = {
  'long-dive': () => import('./long-dive.mjs'), 'long-shadow': () => import('./long-shadow.mjs'), 'string-lights': () => import('./string-lights.mjs'),
  switchback: () => import('./switchback.mjs'), 'six-parts': () => import('./six-parts.mjs'), 'cold-aisle': () => import('./cold-aisle.mjs'),
  'three-doors': () => import('./three-doors.mjs'), 'seed-tray': () => import('./seed-tray.mjs'), 'long-orbit': () => import('./long-orbit.mjs'), 'morning-wire': () => import('./morning-wire.mjs'),
}
/** The ids of all our scores, in the bank's order. */
export const SCORE_IDS = Object.freeze([...Object.keys(SCORES), ...Object.keys(LATER)])
export async function loadScore(piece) {
  const id = standIn(piece)
  if (SCORES[id]) return SCORES[id]
  // one that can not be fetched now: the first plays, and nobody waits
  try { return (await LATER[id]()).default } catch { return FIRST_LIGHT }
}
