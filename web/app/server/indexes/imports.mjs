// The rows a team's import wrote (server/team-export), found by that import: when a moved team's seat is taken, and when the
// team ends (slateless-rows.mjs). Only those rows are in these indexes; all others never cost them.
// Over 100,000 rows each, one row in ten imported, the seven took 1.5 s together (versions of 20 kB: 1.2 s), and MongoDB went on
// answering: no read or write waited longer than 11 ms.
const imported = { teamImportId: { $exists: true } }

export default [
  ...['comments', 'slateSnapshots', 'slateAccess', 'slatePresentations', 'slatePresentationConversations']
    .map((collection) => [collection, { teamImportId: 1 }, { name: 'imported_rows', partialFilterExpression: imported }]),
  // what is left without a slate when a team or an account ends: a team's share rows, a person's comments
  ['slateAccess', { orgId: 1 }, { name: 'access_team', sparse: true }],
  ['comments', { createdByUserId: 1 }, { name: 'comment_author', sparse: true }],
]
