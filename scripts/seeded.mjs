// Random numbers for tests, the same ones for the same seed (mulberry32: 4,294,967,296 numbers before the first comes again).
// A generator that multiplies by a large number without Math.imul loses its low digits and soon goes round in a small circle.

/** seed → a function that gives the next number, from 0 up to 1. */
export function mulberry32(seed) {
  let at = seed >>> 0
  return () => {
    at = (at + 0x6D2B79F5) >>> 0
    let t = Math.imul(at ^ (at >>> 15), 1 | at)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Numbers of their own for one part of a test, so that it draws the same whatever the parts beside it do. */
export const apart = (random) => mulberry32(random() * 4294967296)

/** The body of a test that draws: body(random, t). It starts from `usual`, or from SEED=…; a test that fails says from which. */
export const seeded = (usual, body, given = process.env.SEED) => async (t) => {
  const seed = given ? Number(given) : usual
  if (!Number.isInteger(seed)) throw new Error(`SEED is a whole number, not ${given}`)
  try { await body(mulberry32(seed), t) } catch (error) {
    t.diagnostic(`it drew from seed ${seed}: SEED=${seed} gives the same again`)
    throw error
  }
}
