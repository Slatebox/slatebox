// A note and a card trading places is shown at once and is real once the server has taken it (creativeSlates.play). Which
// notes wait for that answer, so that a page that closes meanwhile saves its person's other changes without them.
const held = new WeakMap()

/** `change` as the board hands it over (useWorkshopOnCanvas.js), `answer` the promise of what the server said. */
export function holdTrade(engine, change, answer) {
  const id = change?.cardToNote?.noteId ?? change?.noteToCard?.noteId
  if (!engine || !id) return
  if (!held.has(engine)) held.set(engine, new Map())
  const notes = held.get(engine)
  notes.set(id, (notes.get(id) ?? 0) + 1)
  const done = () => { if (notes.get(id) > 1) notes.set(id, notes.get(id) - 1); else notes.delete(id) }
  answer.then(done, done)
}

/** The ids of the notes in a trade the server has not answered yet. */
export const heldTrades = engine => new Set(held.get(engine)?.keys())
