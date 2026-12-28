// What a presentation row keeps for the server alone, never in an answer: every read through the collection leaves it out
// (models.js, on the server), and the few raw reads that send rows on leave it out by name (PRESENTATION_HIDDEN).
// The id of the owner of the slate it was made from (sourceOwnerId): on rows from before December 2026 only. Nothing writes
// or reads it now; it goes with that person's account (server/account-data/private-rows.mjs).
export const SOURCE_OWNER = 'sourceOwnerId'
// And the lines a published deck leaves out because a board hides the answer they give (server/methods/hidden-decks.mjs): its
// owner's, back in the deck once the board is answered. { ids: the notes hidden then, words: the deck's fields as they were }
export const HELD_WORDS = 'heldWords'
// A new mark at every save of a deck's words, so one that began before another's end starts again (methods/presentations.js saveDeck).
export const SAVE_MARK = 'saveMark'
// What replaced a hidden line, by its mark, for a page that still has the mark (methods/hidden-decks.mjs).
export const REWRITTEN = 'rewrittenLines'
// The look a deck had before its first style, whole: what the slate keeps of it for "Revert to original" may have hidden lines blank.
export const BEFORE_STYLE = 'beforeStyle'
// What the steps of the slate's original are called, for a deck that put on its first style before steps had names (original-names.mjs).
// Its owner gets it with their decks (methods/presentations.js forPlayer), nobody else.
export const ORIGINAL_NAMES = 'originalNames'
// How a published presentation went up, and, once it was changed since, what its visitors go on playing (methods/published-deck.mjs).
export const PUBLISHED_AS = 'publishedAs'
// The steps a person took off, or showed other notes on, as they were: what Undo gives back (step-changes.mjs keptGone).
export const GONE_STEPS = 'goneSteps'
export const PRESENTATION_HIDDEN = Object.freeze({ [SOURCE_OWNER]: 0, [HELD_WORDS]: 0, [SAVE_MARK]: 0, [REWRITTEN]: 0, [BEFORE_STYLE]: 0, [ORIGINAL_NAMES]: 0, [PUBLISHED_AS]: 0, [GONE_STEPS]: 0 })

/**
 * The options of a read of presentations, with the server's own fields left out: none named (every field) or only some
 * left out → those and sourceOwnerId left out; some named (only those) → as asked, so a server read may name it.
 */
export const presentationReadOptions = (options) => hiddenReadOptions(options, PRESENTATION_HIDDEN)

// A slate's mark that a student touched it (roster/student-marks.mjs): the server's alone too.
// the nameless student mark (roster/student-marks.mjs), and whose a held slate was (roster/held-slates.mjs),
// and that it is a copy of a class slate, and of which classes (classroom/outside-search.mjs classCopy, classCopyFrom),
// and that it went with a class its teacher ended (server/sharing/ended-class.mjs),
// and what kinds of slate it is, as the lists filter by them (slate-kinds.mjs)
// the names of saves that changed nothing (server/slate-save-core.mjs emptySaves): a file from here never has them, for an older install counts them into its check
export const SLATE_HIDDEN = Object.freeze({ studentTouched: 0, classCopy: 0, classCopyFrom: 0, heldOwnerId: 0, held: 0, wentWithClass: 0, kindMark: 0, emptySaves: 0 })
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
  if (!row || typeof row !== 'object' || !Object.keys(PRESENTATION_HIDDEN).some((key) => key in row)) return row
  const rest = Object.fromEntries(Object.entries(row).filter(([key]) => !(key in PRESENTATION_HIDDEN)))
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
