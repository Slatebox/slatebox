// A drawing that came to nothing: the one button that goes on from there. The meter's refusal has its own way (Get Pro, a
// balance, save your work), else the same words are asked again. One place for the slate's card and the runner's notice.
export function drawingWayOn(drawing, payAction) {
  const again = typeof drawing?.retry === 'function' ? { label: 'Try again', run: drawing.retry } : null
  if (!drawing?.refusal) return again
  return payAction(drawing.refusal, { from: 'draft', retry: drawing.retry, reason: drawing.text }) ?? again
}

/** Whether the agent asked the person something back instead of drawing: the card has a place to answer, not Try again. */
export const asksPerson = (drawing) => drawing?.state === 'nothing' && drawing.answered === true && !drawing.refusal
  && typeof drawing.ask === 'function' && /[?\uff1f\u061f\u037e\u055e]/.test(drawing.text ?? '')

/** The person's first words, what the agent asked and their answer, as the one request that goes out now. */
export const withAnswer = (drawing, answer) => `${drawing.words}\n${String(drawing.text).trim()} ${String(answer).trim()}`

/**
 * The note a kind begins with, when the drawing ended in a question: it goes again, so that the question stands on an empty
 * slate. Only while it is the slate's one note and nobody changed its words. Its id, or null.
 */
export function noteOfNothing(drawing, notes) {
  const [only, ...more] = notes ?? []
  const made = drawing?.firstNote
  return made && only && !more.length && only.options?.id === made.id && String(only.options.text ?? '').trim() === String(made.text ?? '').trim() ? made.id : null
}
