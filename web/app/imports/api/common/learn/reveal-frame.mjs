// The frame around a question's explanation. A question that explains itself once it is answered (a prediction, an
// estimate) keeps a slot for those words at the foot of its frame, of one height: the words come from the server with the
// answer, and only then is it known how many lines they take on this screen. The note grows to its words (the engine); this
// says how far its frame grows with it and what the camera frames then. Pure: the presenter (livePresenter.mjs) asks.

/** The smallest an explanation is read at on a phone, in CSS px. */
export const READ_PX = 14
/** How much of the free screen a phone's stop fills (the presenter's own number for it). */
export const PHONE_FILL = 0.96
/** What stays in view around a stop's box (learnMode.mjs matteRect), in CSS px. */
export const AROUND_PX = 16
/** The margin a frame keeps under its explanation; a wide screen's frame has more, and gives that up before it grows. */
export const FOOT = 20
/** On a wide screen another question may stand 40 under this one: a frame grows this far with its words as they are. */
const WIDE_GROWTH = 24
/** How small a longer explanation is set on a wide screen before its frame grows further (the slate's units: about 16 px at 1440). */
const WIDE_LEAST = 20

/** How much taller the frame gets: slot { height, foot }, the note's room as laid out and the frame's margin under it. */
export const frameGrowth = ({ slot, drawn }) => Math.max(0, Math.ceil(drawn - slot.height - Math.max(0, (slot.foot || 0) - FOOT)))

/** The next smaller size for an explanation on a wide screen, or null: it fits, or it is as small as it gets. */
export const smallerLetters = ({ slot, drawn, letters }) => (frameGrowth({ slot, drawn }) > WIDE_GROWTH && letters - 2 >= WIDE_LEAST ? letters - 2 : null)

/** The page that shows an explanation by itself on a phone. */
export const REVEAL_PAGE = 'explanation'

/**
 * What a stop frames once its explanation is drawn.
 *   box      the stop's own box, as it was laid out; slot: the explanation's note then ({ y, height, foot })
 *   drawn    the note's height with its words in it; letters: their size (both in the slate's units)
 *   stage    a phone's free screen between the strip and the buttons ({ width, height }, CSS px); null on a wider screen
 * → { grow, box, page }: how much taller the frame is, what the stop's rest frames, and on a phone too small to show all of
 *   it with the explanation at READ_PX a page of its own for it: then the rest frames the question and its board, and the
 *   page the explanation with as much of the board over it as there is room for.
 */
export function explainedStop({ box, slot, drawn, letters, stage = null }) {
  const grow = frameGrowth({ slot, drawn })
  const whole = { ...box, height: box.height + grow }
  if (!stage || !(stage.width > 0) || !(stage.height > 0)) return { grow, box: whole, page: null }
  const across = stage.width * PHONE_FILL / box.width
  const high = stage.height * PHONE_FILL
  if (Math.min(across, high / whole.height) * letters >= READ_PX || slot.y - box.y < 1) return { grow, box: whole, page: null }
  const foot = whole.y + whole.height
  const top = Math.min(slot.y, Math.max(box.y, foot - high / across))
  // the question's page ends so far over the explanation that none of its first line shows, cut through
  const over = slot.y - box.y, question = Math.max(over / 2, over - AROUND_PX / Math.min(across, high / over))
  return { grow, box: { ...box, height: question }, page: { ...box, y: top, height: foot - top } }
}

/** The stop (a tour's step) as explainedStop frames it: its box, every rest of its beats, and the explanation's page after them. */
export function explainedStep(step, { box, page }) {
  const had = Array.isArray(step.beats) && step.beats.length ? step.beats : null
  const beats = had || page ? (had || [{ id: 'rest', move: 'zoom', reason: 'arrive', rest: true }]).map((beat) => (beat.rest && (beat.box || page) ? { ...beat, box: { ...box } } : beat)) : null
  if (page) beats.splice(beats.findIndex((beat) => beat.rest) + 1, 0, { id: REVEAL_PAGE, move: 'pan', reason: 'detail', box: { ...page }, page: true, after: true })
  return { ...step, box: { ...box }, ...(beats && { beats }) }
}
