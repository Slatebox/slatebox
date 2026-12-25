// The Classes page (server/roster/service.mjs) tells a teacher which of their classes went to someone else, until they
// close the line. Sparse: most classes never change hands.
// What a roster ended and may give back (projects/left-shares.mjs, sharing/named-access.mjs), by person and by the day it
// ends: sparse too.
// The slates and trash rows held for a teacher off the roster (roster/held-slates.mjs), by class: every sync asks per
// class, and almost none is held. Sparse.
// Whether a team has classes, asked before a board keeps somebody's first name (roster/board-names.mjs).
export default [
  ['rosterClasses', { orgId: 1 }],
  ['rosterClasses', { 'movedFrom.userId': 1 }, { sparse: true }],
  ['projects', { 'leftShares.userId': 1 }, { sparse: true }],
  ['projects', { 'leftShares.until': 1 }, { sparse: true }],
  ['slateAccess', { endedUntil: 1 }, { sparse: true }],
  ['slates', { 'held.classId': 1 }, { sparse: true }],
  ['slateTrash', { 'held.classId': 1 }, { sparse: true }],
  // the few rows that hold the id of an account being made (service.mjs accountOf), found when an account is deleted
  ['rosterIdentities', { newAccountId: 1 }, { sparse: true }],
  // the few students whose two accounts are being put together (same-after-all.mjs), looked for by every sync and answer
  ['rosterIdentities', { 'joining.at': 1 }, { sparse: true }],
  // accounts deleted a short while ago, the oldest first (late-writes.mjs)
  ['rosterDeletedAccounts', { at: 1 }],
]
