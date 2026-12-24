// What a screen reader hears when a page or a drawing is selected: the engine says a note by its words, and these have none.
/** message: what the engine is about to say; o: the note it says it of. */
export const saidName = (message, o) => {
  const name = o?.page || o?.sbRole === 'background' ? `${o.pageName || 'A page'}, page` : o?.artwork?.title || o?.partName || (o?.image ? 'A photo' : '')
  return name ? message.replace('(unnamed)', name) : message
}
/** An open slate says so from now on (once, whoever asks: the canvas, and Ask Slatebox). */
export function sayNames(engine) {
  if (!engine?.announce || Object.hasOwn(engine, 'announce')) return
  const say = engine.announce.bind(engine)
  engine.announce = (message) => say(engine.selectedNodes?.length === 1 ? saidName(message, engine.selectedNodes[0].options) : message)
}
