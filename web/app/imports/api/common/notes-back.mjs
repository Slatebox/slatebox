// A version put back, on the canvas (ui/components/slate/SlateSnapshots.jsx) and on the server (server/slate-versions/core.mjs):
// one kept before a save took notes away (server/slate-versions/emptied.mjs) brings back those notes and touches nothing that stands.
import { isAnswersNote, isQuestionsNote } from './rooms/layout.mjs'
import { withBack } from './save-diff.mjs'

const idOf = (note) => note?.options?.id
const linesOf = (note) => (Array.isArray(note?.relationships?.associations) ? note.relationships.associations : [])

/** The ids a board's cards go by: a card's own, and that of the note it was made from. */
export const cardIds = (workshops) =>
  new Set(workshops.flatMap((workshop) => (workshop?.cards ?? []).flatMap((card) => [card?.id, card?.noteId])).filter((id) => typeof id === 'string'))

/** Of the notes that went (`gone`, their ids), those the version can bring back: not here again, and no card on a board now (`cards`). */
export function comingBack(now, version, gone, cards = new Set()) {
  const [here, went] = [new Set(now.map(idOf)), new Set(gone)]
  return version.map(idOf).filter((id) => went.has(id) && !here.has(id) && !cards.has(id))
}

/** The slate's notes with those back, each over the note it lay over; a line only where both its ends are there. The rest is as it is now. */
export function notesPutBack(now, version, gone, cards) {
  const back = new Set(comingBack(now, version, gone, cards))
  const there = new Set([...now.map(idOf), ...back])
  const joins = (on, line) => [on, line?.childId, line?.parentId].every((id) => !id || there.has(id))
  const held = new Map([...back].map((id) => [id, []]))
  for (const note of version) for (const line of linesOf(note)) {
    const on = idOf(note)
    if (joins(on, line)) for (const end of new Set([line?.childId, line?.parentId])) if (end !== on) held.get(end)?.push({ on, line })
  }
  let after = null
  const missing = version.flatMap((note) => {
    const [id, under] = [idOf(note), after]
    if (there.has(id)) after = id
    if (!back.has(id)) return []
    const own = linesOf(note)
    return [{ note: own.length ? { ...note, relationships: { ...note.relationships, associations: own.filter((line) => joins(id, line)) } } : note, after: under, lines: held.get(id) }]
  })
  return withBack(now, missing)
}

/**
 * The notes beside a slate's boards as a version had them. `cards`: what is a card now, which stays one; `were`: what was a card then, and
 * stays where it is as a note now. A line stays where its ends are.
 */
export function besidePutBack(now, version, cards, were = new Set()) {
  const then = new Set(version.map(idOf))
  const notes = [...version.filter((note) => idOf(note) && !cards.has(idOf(note))), ...now.filter((note) => were.has(idOf(note)) && !then.has(idOf(note)) && !cards.has(idOf(note)))]
  const there = new Set(notes.map(idOf))
  // (an end this slate never had as a note is a card's, or a point's: the canvas knows)
  const known = new Set([...then, ...now.map(idOf)])
  const joins = (line) => [line?.childId, line?.parentId].every((id) => !id || there.has(id) || !known.has(id))
  return withAnswersOf(now, notes.map((note) => (linesOf(note).every(joins) ? note : { ...note, relationships: { ...note.relationships, associations: linesOf(note).filter(joins) } })))
}

const NO_NOTES = /"nodes":\s*\[\s*\]/
/** Whether a version's text is a slate without a single note. (Read whole only where it may be.) */
export function holdsNoNotes(text) {
  if (typeof text !== 'string' || !NO_NOTES.test(text)) return false
  try { return JSON.parse(text).nodes?.length === 0 } catch { return false }
}

/** A signed-off version has all that was signed, results too, and not the questions people sent: those there now stay. */
export function withQuestionsOf(now, version) {
  const ids = new Set(version.map(idOf))
  return [...version, ...now.filter((note) => isQuestionsNote(idOf(note)) && !ids.has(idOf(note)))]
}

/** A version holds no answers people sent (server/slate-versions/erased.mjs): those there now stay. */
export function withAnswersOf(now, version) {
  const ids = new Set(version.map(idOf))
  return [...version.filter(idOf), ...now.filter((note) => isAnswersNote(idOf(note)) && !ids.has(idOf(note)))]
}
