// The collections the hourly and daily sweeps read (trash, upload removal, team import purge, feedback keep-until),
// moved from their Meteor.startup blocks. The sweeps themselves run on one server at a time (server/singleton.js).
export default [
  // trash: a person's trash newest first, a drive's, what is due, by share id and by url name (trash.lookup)
  ['slateTrash', { userId: 1, trashedAt: -1 }],
  ['slateTrash', { projectId: 1 }],
  ['slateTrash', { purgeAt: 1 }],
  ['slateTrash', { shareId: 1 }],
  ['slateTrash', { 'slate.options.url_name': 1 }, { sparse: true }],
  // uploads waiting to be removed, by when they are due
  ['uploadRemovals', { dueAt: 1 }],
  // team import and transfer (server/team-export)
  ['teamImportMap', { importId: 1, section: 1 }],
  ['teamImports', { state: 1, updatedAt: 1 }],
  ['teamTransferTickets', { expiresAt: 1 }, { expireAfterSeconds: 7 * 86400 }],
  // feedback: the review queue, keep-until dates, a person's, repeats by text and by address
  ['feedback', { status: 1, createdAt: -1 }],
  ['feedback', { deleteAfter: 1 }, { expireAfterSeconds: 0 }],
  ['feedback', { userId: 1 }],
  ['feedback', { textHash: 1, createdAt: -1 }],
  ['feedback', { addressHash: 1, createdAt: -1 }],
  ['feedbackShots', { deleteAfter: 1 }, { expireAfterSeconds: 0 }],
]
