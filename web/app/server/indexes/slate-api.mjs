// Slate API tokens and the agent's saved edits (slate-operation-runs.mjs). Moved from server/startup.js.
export default [
  ['slateApiTokens', { tokenHash: 1 }, { unique: true }],
  ['slateApiTokens', { userId: 1, createdAt: -1 }],
  ['slateOperationRuns', { slateShareId: 1, createdAt: 1 }],
  // the runs a canvas is sent: those after the revision it loaded (runsSince)
  ['slateOperationRuns', { slateShareId: 1, revision: 1 }],
  // which runs replaced something on these notes (server/replaced-values.mjs among): most runs keep no such record
  ['slateOperationRuns', { slateShareId: 1, 'replaced.id': 1 }, { partialFilterExpression: { 'replaced.id': { $exists: true } } }],
  // what was put back since a page last had the slate (slate-versions/meteor.js restoredVersions): few runs are a restore
  ['slateOperationRuns', { slateId: 1, 'restored.all': 1 }, { partialFilterExpression: { 'restored.all': { $exists: true } } }],
  // run receipts expire 90 days after they are saved, and their words are taken out after three (runKept, edit-receipts.mjs)
  ['slateOperationRuns', { expiresAt: 1 }, { expireAfterSeconds: 0 }],
  ['slateOperationRuns', { wordsUntil: 1 }, { sparse: true }],
  ['slateOperationRuns', { tokenId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } }],
  // the registered-client clean-up (server/oauth/client-housekeeping.mjs) asks for each registered client's
  // connections and waiting sign-ins, and walks the clients by age
  ['slateApiTokens', { clientId: 1, kind: 1 }, { partialFilterExpression: { clientId: { $type: 'string' } } }],
  ['oauthRequests', { clientId: 1 }],
  ['oauthCodes', { clientId: 1 }],
  ['oauthClients', { createdAt: 1 }],
]
