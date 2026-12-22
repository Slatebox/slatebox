// launch-indexes-001 (2026-12-03): the indexes a first visit to a shared slate reads by. Measured on TEST (explain,
// executionStats): each of these reads scanned the whole collection.
//   slates       { shareId }                        findSlate by share id, about ten times per visit. Cloud has had
//                                                   this index (as shareId_1) since before the move: kept as it is.
//   comments     { slateId, timestamp }             a slate's comments, newest first (comments publication)
//   messages     { userId, type, timestamp }        a person's own system and agent messages
//   messages     { slateShareId, type, timestamp }  one slate's chat
//   slateAccess  { userId } and { owningUserId }    the slateAccess publication's own sides ($or; a managed slate's rows: indexes/slates.mjs)
//   guestViews   { guestCollaboratorId, slateId }   a guest's receipt for a slate it worked on
export const LAUNCH_INDEXES = Object.freeze([
  { collection: 'slates', key: { shareId: 1 }, name: 'launch_shareId' },
  { collection: 'comments', key: { slateId: 1, timestamp: -1 }, name: 'launch_slate_comments' },
  { collection: 'messages', key: { userId: 1, type: 1, timestamp: -1 }, name: 'launch_own_messages' },
  { collection: 'messages', key: { slateShareId: 1, type: 1, timestamp: -1 }, name: 'launch_slate_chat' },
  { collection: 'slateAccess', key: { userId: 1 }, name: 'launch_access_user' },
  { collection: 'slateAccess', key: { owningUserId: 1 }, name: 'launch_access_owner' },
  { collection: 'guestViews', key: { guestCollaboratorId: 1, slateId: 1 }, name: 'launch_guest_receipt' },
])

export default LAUNCH_INDEXES.map(({ collection, key, name }) => [collection, key, { name }])
