// What a slate, or a library item, keeps when it was made from another one, for the server alone (outside-search.mjs reads it; no
// page, export or answer names it): slates.classCopy and libraryItems.fromClassSlate.
//   true       made from a class slate
//   'unsure'   made from something nobody can tell this of any more
//   false      (items only) asked when it was saved, and it was not
// slates.classCopyFrom beside a true: of which classes the words are (class-slates.mjs placeOf), where all of them are known. Whoever
// teaches those is their teacher (outside-apps.mjs); with none named nobody is.
// Pure.

// The writers (the save log's source) that put something on a slate which stood somewhere else before. Each asks for the mark of what
// it puts there and then names itself to the save core with classChecked: true, which its row in the log keeps. A row of theirs
// without it was written before anybody asked, or by one that does not ask: the slate is of unknown origin (outside-search.mjs).
export const MADE_FROM = Object.freeze(['copy', 'library', 'infographic', 'learn-build', 'learn-publish', 'import'])

/** The one that counts of several: a class slate's, then unknown, then neither. */
export const strongest = (...marks) => (marks.includes(true) ? true : marks.includes('unsure') ? 'unsure' : false)

/**
 * What a copy of a library item carries: what the item says of itself; for one saved before items said it, what its slate says
 * (markOf({ shareId }) → { classCopy }), and with no slate to ask it is unknown. Slatebox's own hold nobody's words.
 */
export async function itemMark(item, markOf = null) {
  if (item?.fromClassSlate !== undefined) return item.fromClassSlate
  if (!item || item.origin === 'builtin') return false
  if (!item.sourceShareId) return 'unsure'
  return (await markOf?.({ shareId: item.sourceShareId }))?.classCopy ?? false
}

/** A course draft's: what it kept, and unknown for one made from a slate before drafts kept it. */
export const draftMark = (draft) => draft?.fromClassSlate ?? (draft?.resources?.some((one) => one?.kind === 'slate') ? 'unsure' : false)
