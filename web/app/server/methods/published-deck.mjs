// Which published deck a slate's /present link plays (methods/presentations.js publishedDeckOf), without Meteor.
// Publishing asks for the edit right on the slate and marks the deck with the slate it was published for
// (publishedFor). A marked deck plays until someone who may edit the slate takes it down or publishes another,
// whatever becomes of its author's own access. A deck without the mark plays while its author may edit the slate, or could
// but for having left its team (common/slate-access.js deckAuthorMayKeep).
import { withoutMadeUp } from '../../imports/api/common/lines-before.mjs'
import { PUBLISHED_AS } from '../../imports/api/common/presentation-private.mjs'

// What visitors see changes on Publish alone. Publish marks the row (PUBLISHED_AS), and the first change after
// it keeps beside that what visitors play, as it is stored then; they go on playing that until the next Publish. A row without a
// mark went up before there was one: it plays as it always did, and its steps' words, which nobody ever saw, stay unseen.
//   PUBLISHED_AS: { generation: the row's snapshotGeneration, by which a mark an earlier publishing left is known,
//                   words: whether its steps' words stand over the stage, kept: { viewpoints, deck?, direction?, style?, and what is said of them } }

/** What a visitor plays of a row beside its drawing and its copy of the slate, which only Publish writes. */
const PLAYED = Object.freeze(['viewpoints', 'deck', 'direction', 'style', 'timetable'])
// (and what the row says of those: which lines somebody wrote, and how good they are)
const SAID_OF_IT = Object.freeze(['viewpointsManuallyChanged', 'quality', 'automatic'])
const played = (row, keys = PLAYED) => Object.fromEntries(keys.filter((key) => row?.[key] !== undefined).map((key) => [key, row[key]]))
const markOf = (row, as = row?.[PUBLISHED_AS]) => (as && as.generation === (row.snapshotGeneration ?? null) ? as : null)
/** The mark Publish writes. generation: the snapshotGeneration written with it. */
export const publishedNow = (generation) => ({ generation, words: true })
/** What a move to another server takes of a row's mark (team-export): { words, kept? } where it still counts, else null. as: its field PUBLISHED_AS. */
export const markToTake = (row, as) => { const mark = row?.isPublished === true ? markOf(row, as) : null; return mark && { words: mark.words === true, ...(mark.kept && { kept: played(mark.kept, [...PLAYED, ...SAID_OF_IT]) }) } }
// What a presentation nobody published has none of (presentations.js withdrawVersion).
const UP = Object.freeze(['isPublished', 'isPublic', 'publishedFor', 'publishedAt', 'snapshotGeneration', PUBLISHED_AS, 'imageUrl', 'imageWidth', 'imageHeight'])
/** A row as a presentation of its owner's that is published nowhere. */
export const publishedNowhere = (row) => { const rest = { ...row }; for (const key of UP) delete rest[key]; return rest }
/**
 * A published row changed since, as two presentations, where a file has no room for one with both (team-export): what its visitors
 * play, published under its own id, and the change as another of the same person's, published nowhere. mark: markToTake's; version: the change's.
 */
export function publishedAndChanged(row, { words, kept }, version) {
  const published = { ...row }, changed = { ...row, _id: `${row._id}-changed`, version, name: `${String(row.name || 'Presentation').slice(0, 1900)} (latest changes)`, changesOf: row._id }
  for (const key of [...PLAYED, ...SAID_OF_IT]) delete published[key]
  for (const key of UP) delete changed[key]
  return [{ ...published, ...kept, [PUBLISHED_AS]: { words } }, changed]
}
/** The mark such a row gets where it arrives, before anything is published there (it has no snapshotGeneration yet). kept: what its visitors played, read as the row itself was, or null. */
export const markBrought = ({ words, kept = null }) => ({ generation: null, words: words === true, ...(kept && { kept: played(kept, [...PLAYED, ...SAID_OF_IT]) }) })
/** A published row as its visitors play it. as: its field PUBLISHED_AS. `stepWords`: whether its steps' words stand over the stage. */
export function asVisitorsPlay(row, as) {
  const mark = markOf(row, as), rest = { ...row }
  delete rest[PUBLISHED_AS]
  if (mark?.kept) { for (const key of [...PLAYED, ...SAID_OF_IT]) delete rest[key]; Object.assign(rest, mark.kept) }
  return { ...rest, ...(mark?.words && { stepWords: true }) }
}
/** What a change (`fields`: those it writes or takes away) to a stored row has to write beside them, so that its visitors go on playing what was published; null for nothing. */
export function keepsForVisitors(row, fields) {
  if (row?.isPublished !== true || !fields.some((key) => PLAYED.includes(key))) return null
  const mark = markOf(row)
  return mark?.kept ? null : { [PUBLISHED_AS]: { generation: row.snapshotGeneration ?? null, words: mark?.words === true, kept: played(row, [...PLAYED, ...SAID_OF_IT]) } }
}
/** Whether a published row was changed since it was published: Present offers to publish it again. as: its field PUBLISHED_AS. */
export const changedSincePublished = (row, as) => { const kept = row?.isPublished === true && markOf(row, as)?.kept; return Boolean(kept) && JSON.stringify(played(kept)) !== JSON.stringify(played(row)) }

/** Whether somebody's words for a step stand over the stage for who presents it, and not yet for its visitors: it was published before they did. */
export function wordsUnseen(row, as) {
  if (row?.isPublished !== true || row.showNarrative === false || row.deck?.steps?.length || markOf(row, as)?.words) return false
  const steps = withoutMadeUp(row).viewpoints ?? row.viewpoints
  return Array.isArray(steps) && steps.some((step) => step?.layout !== 'focus' && String(step?.narrative ?? '').trim())
}

/** Whether the deck was published for the slate it presents by someone who could edit that slate then. */
export const publishedByEditor = (row) => row?.isPublished === true && typeof row.publishedFor === 'string' && row.publishedFor !== '' && row.publishedFor === row.slateShareId

/**
 * The order a slate's published decks are read in: the one published last first, by the database's own clock
 * (publishedAt). Decks published before that was kept come after, the newest first.
 */
export const PUBLISHED_ORDER = Object.freeze({ publishedAt: -1, updated: -1, timestamp: -1, _id: -1 })

/**
 * The published decks whose place another has taken: publishing puts the new version up first and takes these down after,
 * so for a moment, or when that failed, both are marked. rows: a slate's published decks in PUBLISHED_ORDER. One has lost
 * its place to a deck published later when both are the same person's, or when its author may no longer edit the slate;
 * another editor's own stays theirs. mayEdit(userId) → whether they may edit the slate.
 */
export async function replacedDecks(rows, mayEdit = () => true) {
  const replaced = []
  for (const [index, row] of rows.entries()) {
    const later = rows.slice(0, index).filter((one) => one.publishedAt)
    if (later.some((one) => one.userId === row.userId) || (later.length && !await mayEdit(row.userId))) replaced.push(row)
  }
  return replaced
}

/** The deck the link plays: the first of rows (PUBLISHED_ORDER) that may. mayKeep(userId) → deckAuthorMayKeep on this slate. */
export async function playingDeck(rows, slate, mayKeep) {
  for (const row of rows) {
    if (publishedByEditor(row) || row.userId === slate.userId || await mayKeep(row.userId)) return row
  }
  return null
}

/**
 * Someone is about to lose their place in a team or a class: the decks of theirs that a link plays for their own access get
 * the mark, so the links stay up. One that plays nothing now is left as it is. Asked before anything of their access ends.
 * → how many were marked
 */
export async function keepPublished(userId, { presentations, slates, mayKeep }) {
  if (typeof userId !== 'string' || !userId) return 0
  let marked = 0
  const rows = await presentations.find({ userId, isPublished: true, publishedFor: { $exists: false } }, { projection: { _id: 1, slateShareId: 1 } }).toArray()
  for (const row of rows) {
    const slate = row.slateShareId && await slates.findOne({ shareId: row.slateShareId }, { projection: { _id: 1, userId: 1, orgId: 1, shareId: 1, options: 1, projectId: 1, sharingRevision: 1 } })
    if (!slate || (slate.userId !== userId && !await mayKeep(userId, slate))) continue
    await presentations.updateOne({ _id: row._id, isPublished: true }, { $set: { publishedFor: row.slateShareId } })
    marked += 1
  }
  return marked
}
