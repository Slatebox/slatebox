// Whether a slate changed enough since its last version for a new one (slates.createSnapshot): the share of letter pairs
// the two texts have in common, blanks aside (the Sørensen-Dice coefficient), is under SAME. Read in turns (turns.mjs), in
// the same small table whatever the slate's size: other requests are answered while two large versions are compared.
import { inTurns, oneAtATime } from '../common/turns.mjs'

/** Two texts this alike are the same version. */
export const SAME = 0.998

const STEP = 1 << 18
// Every pair of letters below 512 has a place of its own; other pairs may share one, which can only make two texts look
// a little more alike.
const PLACES = 1 << 18
const placeOf = (one, two) => (one < 512 && two < 512 ? one * 512 + two : (Math.imul(one * 65536 + two, 0x9e3779b1) >>> 14))
const isBlank = (code) => code === 32 || (code >= 9 && code <= 13) || (code >= 160 && /\s/.test(String.fromCharCode(code)))

// Goes over a text's pairs of letters, blanks left out, in steps; returns how many letters it has.
function* pairs(text, onPair) {
  let letters = 0
  let before = -1
  for (let from = 0; from < text.length; from += STEP) {
    const to = Math.min(text.length, from + STEP)
    for (let i = from; i < to; i += 1) {
      const code = text.charCodeAt(i)
      if (isBlank(code)) continue
      if (letters) onPair(placeOf(before, code))
      before = code
      letters += 1
    }
    yield
  }
  return letters
}

/** How alike two texts are, from 0 to 1, as steps (imports/api/common/steps.mjs). */
export function* likeness(one, other) {
  if (one === other) return 1
  const places = new Int32Array(PLACES)
  const letters = yield* pairs(one, (place) => { places[place] += 1 })
  let shared = 0
  const others = yield* pairs(other, (place) => {
    if (places[place] <= 0) return
    places[place] -= 1
    shared += 1
  })
  if (!letters && !others) return 1
  if (letters < 2 || others < 2) return 0 // (one letter alone is no pair)
  return (2 * shared) / (letters + others - 2)
}

/**
 * Keeps `text` as a slate's newest version when it changed enough since the last one. last(): that one's text, or
 * undefined; insert(): stores this one. One at a time for each slate, so the same version sent twice is kept once.
 */
export const keepVersion = (slateId, text, { last, insert }) =>
  oneAtATime(`version ${slateId}`, async () => {
    if ((await inTurns(likeness(text, (await last()) ?? ''))) < SAME) await insert()
  })
