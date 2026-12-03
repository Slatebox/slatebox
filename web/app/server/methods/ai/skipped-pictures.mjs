// The welcome kinds build every chart and diagram from notes (shapes, labels, icons, lines) and are never offered
// raw SVG any more (generation-kinds-data.mjs). A model that still sends a note drawn as SVG (templateDetails) gets
// that note left out, never silently: the server logs it and the conversation says so in plain words.
export const SKIPPED_PICTURE_WORDS = 'A picture was skipped.'

/** The notes of a response that came as raw SVG pictures (templateDetails), which are not drawn. */
export function skippedPictureNotes(notes) {
  return (Array.isArray(notes) ? notes : []).filter((note) => note && typeof note === 'object' && note.templateDetails)
}

/** The log line for skipped pictures: how many, and which kind of slate asked (no note content). */
export function skippedPictureLog(count, { kind = null, conversation = null, shareId = null } = {}) {
  return `[welcome] ${count} picture${count === 1 ? '' : 's'} the model drew as raw SVG skipped ${JSON.stringify({ kind, conversation, shareId })}`
}
