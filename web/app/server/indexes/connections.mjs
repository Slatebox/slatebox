// What a connected app left, found by its connection when it ends (server/connections/forget.mjs). Sparse or partial:
// most rows of most of these collections were made by a person and name no connection. Made only on a server where
// connections.forgetOnEnd is on (SWITCHED_INDEXES in all.mjs): nearly all of them are on collections that are in use everywhere.
export default [
  // connections that ended (revokedAt is a time then, null before): read every minute
  ['slateApiTokens', { revokedAt: 1 }, { partialFilterExpression: { revokedAt: { $gt: 0 } } }],
  ['endedConnections', { dueAt: 1 }],
  ['slateOperationRuns', { tokenId: 1 }],
  ['apiIdempotencyRecords', { subject: 1 }],
  ['agentSuggestions', { ownerId: 1 }],
  ['agentTasks', { 'askedBy.tokenId': 1 }, { sparse: true }],
  ['agentTasks', { 'claim.key': 1 }, { sparse: true }],
  ['agentTasks', { 'log.tokenId': 1 }, { sparse: true }],
  ['oauthRequests', { tokenId: 1 }, { sparse: true }],
  ['pendingChatCards', { 'by.tokenId': 1 }, { sparse: true }],
  ['slateEmailInvites', { 'by.tokenId': 1 }, { sparse: true }],
  ['projectReorgs', { tokenId: 1 }, { sparse: true }],
  ['projectReorgs', { requestBy: 1 }, { sparse: true }],
  ['courseDrafts', { tokenId: 1 }, { sparse: true }],
  ['courseResources', { tokenId: 1 }, { sparse: true }],
  ['slateEvents', { 'actor.tokenId': 1 }, { sparse: true }],
]
