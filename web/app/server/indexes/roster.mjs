// The Classes page (server/roster/service.mjs) tells a teacher which of their classes went to someone else, until they
// close the line. Sparse: most classes never change hands.
export default [
  ['rosterClasses', { 'movedFrom.userId': 1 }, { sparse: true }],
]
