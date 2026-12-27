// A version put back on a slate with a board: its ordinary notes come back and the board stays as it is, on the canvas
// (ui/components/slate/SlateSnapshots.jsx) and on the server (server/slate-versions/core.mjs).
import { isAnswersNote } from './rooms/layout.mjs'

const idOf = (note) => note?.options?.id

/** The ids a board's cards go by: a card's own, and that of the note it was made from. */
export const cardIds = (workshops) =>
  new Set(workshops.flatMap((workshop) => (workshop?.cards ?? []).flatMap((card) => [card?.id, card?.noteId])).filter((id) => typeof id === 'string'))

/**
 * The slate's notes with a version's put back: a note of the version as it was then, a note made since kept, and no note
 * that is a card on the board now (`cards`), so nothing is there twice.
 */
export function notesPutBack(now, version, cards = new Set()) {
  const back = version.filter((note) => idOf(note) && !cards.has(idOf(note)))
  const ids = new Set(back.map(idOf))
  return [...back, ...now.filter((note) => !ids.has(idOf(note)))]
}

/** A version holds no answers people sent (server/slate-versions/erased.mjs): those there now stay. */
export const withAnswersOf = (now, version) => notesPutBack(now.filter((note) => isAnswersNote(idOf(note))), version)
