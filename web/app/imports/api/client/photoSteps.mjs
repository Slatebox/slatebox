// What a photo's tools ask of the open canvas: each thing a person does to a photo is one Undo, and is worked out from the place
// the photo is stored at.

const engineOf = (slate) => slate?.v2 ?? slate

/**
 * What was changed a moment ago is a step of its own, and what comes now is the next one. The engine takes edits that follow each
 * other within half a second for one step, as a slider makes many: a photo cut out and swapped at once went back in one Undo.
 */
export const nextStep = (slate) => { engineOf(slate)?.undoRedo?.flushPending?.() }

/** Packages as one edit of this person's: drawn here, shared and saved. Another picture on a note (a swap, a cut-out) is a step of its own. */
export function sendEdit(slate, packages) {
  const picture = packages.some(({ type }) => type === 'onNodeImageChanged')
  if (picture) nextStep(slate)
  // all local invocations go through collab
  slate.collab.invoke(packages)
  // saves the collab doc for other slates to observe
  slate.collab.send(packages)
  // (and it is over with that: what is done to the note right after it, Delete too, is taken back without it)
  if (picture) nextStep(slate)
}

/**
 * A note's options with the place it is stored at. A note somebody moves glides there on the canvas, and until it arrives its own
 * options say how far it has come: a shape worked out from that would keep the photo half way.
 */
export function standing(node) {
  const { options, _glide: going } = node ?? {}
  return going && !going.cancelled ? { ...options, x: going.x, y: going.y, xPos: going.x, yPos: going.y } : options
}
