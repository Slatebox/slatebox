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
 * The note a kind begins with, when nothing was drawn: it goes again, so that what is said about it stands on an empty slate.
 * Only while it is the slate's one note and nobody touched it: its words, its place, its look (look: noteLook as it was made).
 * Its id, or null.
 */
export function noteOfNothing(drawing, notes) {
  const [only, ...more] = notes ?? []
  const made = drawing?.firstNote
  return made && only && !more.length && only.options?.id === made.id && String(only.options.text ?? '').trim() === String(made.text ?? '').trim()
    && (!made.look || untouched(only, made.look)) ? made.id : null
}

/** All a note is: its height, and the rest as one string. */
export function noteLook(note) {
  const { height, ...rest } = note?.v2?.options ?? note?.options ?? {}
  return { height, rest: JSON.stringify(rest) }
}

// A height the engine gave it for its words (once more when their font arrives) is nobody's change: the engine lists those.
function untouched(note, look) {
  const now = noteLook(note)
  return now.rest === look.rest && (now.height === look.height || Boolean(note.v2?._fitted?.includes(now.height)))
}

/**
 * Takes that note off the slate: for everyone on it, and as stored (the room's exe draws a change on this page alone). Its
 * person never made it, so it is no step of theirs: neither Undo nor Redo brings it back.
 * inUse(id): somebody commented on it, or is writing in it (first-note.js).
 */
export async function takeNoteBack(drawing, slate, inUse = () => false) {
  const id = noteOfNothing(drawing, slate?.nodes?.allNodes)
  if (id && !inUse(id)) await slate.v2.othersChange(() => slate.v2.removeNode(id))
}
