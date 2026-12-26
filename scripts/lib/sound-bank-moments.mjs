// The moments every set of transition sounds is measured at, and a talk of thirty moves.
export const MOMENTS = Object.freeze({
  'way lift': { part: 'way', kind: 'lift', ms: 1450 }, 'land lift': { part: 'land', kind: 'lift', ms: 1450 },
  'way move': { part: 'way', kind: 'move', ms: 1400 }, 'land move': { part: 'land', kind: 'move', ms: 1400 },
  'way settle': { part: 'way', kind: 'settle', ms: 1250 }, 'land settle': { part: 'land', kind: 'settle', ms: 1250 },
  open: { part: 'open' }, bell: { part: 'bell' },
})
/** Into 3D, across and back, thirty moves with 2.4 s from one to the next: more often than anybody presses. */
export function thirty() {
  const kinds = ['lift', 'move', 'move', 'move', 'settle'], ms = { lift: 1450, move: 1400, settle: 1250 }
  return { seconds: 74, moves: Array.from({ length: 30 }, (_, k) => { const kind = kinds[k % 5]; return { at: 200 + 2400 * k, kind, ms: ms[kind], size: 0.35 + 0.6 * ((k * 7) % 10) / 10, side: Math.sin(k * 2.1), hops: kind === 'lift' && k % 10 === 0 ? 3 : 0 } }) }
}
