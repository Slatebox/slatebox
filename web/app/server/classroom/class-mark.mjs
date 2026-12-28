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
export const MADE_FROM = Object.freeze(['copy', 'library', 'infographic', 'learn-build', 'learn-publish', 'import', 'copied-notes'])

/** The one that counts of several: a class slate's, then unknown, then neither. */
export const strongest = (...marks) => (marks.includes(true) ? true : marks.includes('unsure') ? 'unsure' : false)

/**
 * What a slate carries once notes of another are put on it. Both are what a copy of each would carry (outside-search.mjs copyMark):
 * own, the slate's they come to, and taken, the slate's they are from. null: nothing changes. from: the classes the words are of, or
 * null where one side's are not all known: then nobody is named as their teacher.
 */
export function markWith(own, taken) {
  if (!taken?.classCopy) return null
  if (taken.classCopy !== true) return { classCopy: taken.classCopy, from: null }
  const theirs = own?.classCopy ? own.classCopyFrom : []
  return { classCopy: true, from: theirs && taken.classCopyFrom ? [...new Set([...theirs, ...taken.classCopyFrom])] : null }
}

/**
 * Writes a mark on a slate (slates: the collection): unknown never stands in for a class slate's. from: of which classes, where all
 * of them are known, or null. They are added to the ones it has by then: two people may bring words of two classes at one moment,
 * and one the slate has without a name stays without.
 */
export async function writeMark(slates, slateId, classCopy = true, from = null) {
  const unnamed = { $set: { classCopy }, $unset: { classCopyFrom: '' } }
  if (classCopy !== true) return slates.updateOne({ _id: slateId, classCopy: { $ne: true } }, unnamed)
  if (!from) return slates.updateOne({ _id: slateId }, unnamed)
  // (a slate goes from no mark to unknown to a class's, never back: each is asked for in that order, so none slips through between)
  const steps = [
    [{ classCopy: { $nin: [true, 'unsure'] } }, { $set: { classCopy, classCopyFrom: from } }],
    [{ classCopy: 'unsure' }, unnamed],
    [{ classCopy: true, classCopyFrom: { $exists: true } }, { $addToSet: { classCopyFrom: { $each: from } } }],
  ]
  for (const [is, change] of steps) {
    // eslint-disable-next-line no-await-in-loop
    const done = await slates.updateOne({ _id: slateId, ...is }, change)
    if (done.matchedCount) return done
  }
  return null
}

/**
 * Notes of one slate are about to come onto another (their ids): it carries what those carry before they are on it.
 * copyMark, mark: outside-search-meteor.js classCopyMark, markClassCopy. One that can't be read just now throws, and nothing comes.
 */
export async function carryMark({ from, to, copyMark, mark }) {
  const taken = await copyMark?.({ slateId: from })
  const both = taken?.classCopy ? markWith(await copyMark({ slateId: to }), taken) : null
  if (both) await mark(to, both.classCopy, both.from)
}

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
