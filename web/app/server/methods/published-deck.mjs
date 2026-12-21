// Which published deck a slate's /present link plays (methods/presentations.js publishedDeckOf), without Meteor.
// Publishing asks for the edit right on the slate and marks the deck with the slate it was published for
// (publishedFor). A marked deck plays until someone who may edit the slate takes it down or publishes another,
// whatever becomes of its author's own access. A deck without the mark plays while its author may edit the slate, or could
// but for having left its team (common/slate-access.js deckAuthorMayKeep).

/** Whether the deck was published for the slate it presents by someone who could edit that slate then. */
export const publishedByEditor = (row) => row?.isPublished === true && typeof row.publishedFor === 'string' && row.publishedFor !== '' && row.publishedFor === row.slateShareId

/** The deck the link plays: the first of rows (newest first) that may. mayKeep(userId) → deckAuthorMayKeep on this slate. */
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
