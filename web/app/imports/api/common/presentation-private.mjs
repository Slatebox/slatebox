// What a presentation row keeps for the server alone: the id of the owner of the slate it was made from (sourceOwnerId),
// for the rule on what happens to it when that person's slate or account goes. It is never in an answer: every read
// through the collection leaves it out (models.js, on the server), and the few raw reads that send rows on leave it out
// by name (PRESENTATION_HIDDEN).
export const SOURCE_OWNER = 'sourceOwnerId'
export const PRESENTATION_HIDDEN = Object.freeze({ [SOURCE_OWNER]: 0 })

/**
 * The options of a read of presentations, with the server's own fields left out: none named (every field) or only some
 * left out → those and sourceOwnerId left out; some named (only those) → as asked, so a server read may name it.
 */
export const presentationReadOptions = (options) => hiddenReadOptions(options, PRESENTATION_HIDDEN)

// A slate's mark that a student touched it (roster/student-marks.mjs): the server's alone too.
// the nameless student mark (roster/student-marks.mjs), and whose a held slate was (roster/held-slates.mjs)
export const SLATE_HIDDEN = Object.freeze({ studentTouched: 0, heldOwnerId: 0, held: 0 })
export const slateReadOptions = (options) => hiddenReadOptions(options, SLATE_HIDDEN)

/** The same for any collection: hidden, the fields its rows keep for the server alone ({ name: 0 }). */
export function hiddenReadOptions(options, hidden) {
  const given = options && typeof options === 'object' ? options : {}
  const key = given.projection ? 'projection' : 'fields'
  const fields = given[key]
  if (!fields || typeof fields !== 'object' || !Object.keys(fields).length) return { ...given, [key]: { ...hidden } }
  const named = Object.entries(fields).some(([field, on]) => field !== '_id' && on !== 0 && on !== false)
  return named ? given : { ...given, [key]: { ...fields, ...hidden } }
}

/** A row with the server's own fields taken off (a row read some other way, before it goes out). */
export function withoutHidden(row) {
  if (!row || typeof row !== 'object' || !(SOURCE_OWNER in row)) return row
  const { [SOURCE_OWNER]: _hidden, ...rest } = row
  return rest
}

/**
 * A slate's fields only the server uses: the nameless student mark, and whose a held slate was (roster/held-slates.mjs).
 * A slate row read raw (not through the Slates wrapper) has them taken off before it goes to a browser or an agent.
 */
export const SLATE_SERVER_ONLY = Object.freeze(Object.keys(SLATE_HIDDEN))
export function slateWithoutServerFields(row) {
  if (!row || typeof row !== 'object' || !SLATE_SERVER_ONLY.some((field) => field in row)) return row
  const rest = { ...row }
  for (const field of SLATE_SERVER_ONLY) delete rest[field]
  return rest
}
