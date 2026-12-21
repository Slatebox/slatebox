// The Classes page (server/roster/service.mjs) tells a teacher which of their classes went to someone else, until they
// close the line. Sparse: most classes never change hands.
// What a roster ended and may give back (projects/left-shares.mjs, sharing/named-access.mjs), by person and by the day it
// ends: sparse too.
export default [
  ['rosterClasses', { 'movedFrom.userId': 1 }, { sparse: true }],
  ['projects', { 'leftShares.userId': 1 }, { sparse: true }],
  ['projects', { 'leftShares.until': 1 }, { sparse: true }],
  ['slateAccess', { endedUntil: 1 }, { sparse: true }],
]
