/**
 * What the presenter shows once its slate is back at its original (PresentSlate.jsx handleStyleRevert).
 * stage: the slate's copy without the notes a board still hides (stageCopy.mjs), or null when no board hides any. Then the
 * words kept with the original may give the answer away, so they are not shown as they are: the reverted presentation is
 * saved, and its steps are read again as its presenter may see them (openAgain → its steps, or null).
 * look: { deck, direction, style } as reverted. save: null while there is no saved presentation. show(what) goes over what the
 * page has. → what saving answered; an error of it is thrown on, and by then the stage is the clean one.
 */
export async function showReverted({ stage, snapshot, look, save = null, openAgain, show }) {
  if (!stage) {
    show({ slateJSON: snapshot, deckLook: look, viewpoints: look.deck.steps })
    return save ? save() : null
  }
  if (!save) {
    // (nothing is stored that these empty lines could replace)
    const steps = look.deck.steps.map((step) => ({ ...step, narrative: '', kicker: '' }))
    show({ slateJSON: stage, deckLook: { ...look, deck: { ...look.deck, steps }, direction: null }, viewpoints: steps })
    return null
  }
  let saved
  try {
    saved = await save()
  } catch (error) {
    show({ slateJSON: stage })
    throw error
  }
  if (!await openAgain({ slateJSON: stage })) show({ slateJSON: stage })
  return saved
}
