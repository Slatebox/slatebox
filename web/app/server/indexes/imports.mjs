// The rows a team's import wrote (server/team-export), found by that import: when a moved team's seat is taken, and when the
// team or a person's account ends (never-arrived.mjs). Only those rows are in these indexes; all others never cost them.
const imported = { teamImportId: { $exists: true } }

export default [
  ...['comments', 'slateSnapshots', 'slateAccess', 'slatePresentations', 'slatePresentationConversations']
    .map((collection) => [collection, { teamImportId: 1 }, { name: 'imported_rows', partialFilterExpression: imported }]),
  ['comments', { createdByUserId: 1 }, { name: 'imported_comment_author', partialFilterExpression: imported }],
]
