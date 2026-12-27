// What a photo's tools ask of the open canvas: each thing a person does to a photo is one Undo.

const engineOf = (slate) => slate?.v2 ?? slate

/**
 * What was changed a moment ago is a step of its own, and what comes now is the next one. The engine takes edits that follow each
 * other within half a second for one step, as a slider makes many: a photo cut out and swapped at once went back in one Undo.
 */
export const nextStep = (slate) => { engineOf(slate)?.undoRedo?.flushPending?.() }

/** Packages as one edit of this person's: drawn here, shared and saved. Another picture on a note (a swap, a cut-out) is the next step. */
export function sendEdit(slate, packages) {
  if (packages.some(({ type }) => type === 'onNodeImageChanged')) nextStep(slate)
  // all local invocations go through collab
  slate.collab.invoke(packages)
  // saves the collab doc for other slates to observe
  slate.collab.send(packages)
}
