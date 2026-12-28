// One of everything Slatebox may keep because of a connected app (test support for scripts/forget-app*.test.mjs): the
// rows as the app's own code writes them, for one connection of one person on one slate.
import { agentKeyFor } from '../../web/app/server/presence/agentPresence.mjs'
import { SLATEBOX_AGENT } from '../../web/app/server/agents/agentTasks.mjs'

export const SECRET = 'forget-app-test-secret'
export const agentIdOf = async (tokenId, slateId) => agentKeyFor(SECRET, tokenId, slateId)

/** What must be gone afterwards, as `collection/_id`; and what must stay, without the app's id. */
export async function leave(db, { tokenId, userId, slateId = 'slate1', name = 'Some App', at = new Date(Date.now() - 3600_000), secretIdOf = agentIdOf }) {
  const agentId = await secretIdOf(tokenId, slateId)
  const later = new Date(at.getTime() + 30 * 86400000)
  const id = (kind) => `${kind}-${tokenId}`
  const gone = []
  const kept = []
  const put = async (into, name_, row) => { await db.collection(name_).insertOne(row); into.push([name_, row._id]) }

  await put(gone, 'slateOperationRuns', { _id: id('run'), userId, tokenId, slateId, slateShareId: slateId, input: 'the words the app sent', plan: [], undo: { ops: [] }, revision: 3, createdAt: at, expiresAt: later })
  await put(gone, 'apiIdempotencyRecords', { _id: id('retry'), subject: tokenId, response: { note: 'an answer' }, createdAt: at })
  await put(gone, 'execRuns', { _id: id('exec'), subject: tokenId, userId, startedAt: at })
  await put(gone, 'execConfirmations', { _id: id('confirm'), subject: tokenId, createdAt: at })
  await put(gone, 'mcpSlateViews', { _id: id('view'), tokenId, slateId })
  await put(gone, 'exportFiles', { _id: id('file'), tokenId, userId })
  await put(gone, 'oauthRefreshFamily', { _id: id('refresh'), tokenId })
  await put(gone, 'oauthRequests', { _id: id('request'), tokenId, userId })
  await put(gone, 'pendingChatCards', { _id: id('card'), userId, by: { tokenId, name } })
  await put(gone, 'agentPresence', { _id: id('pointer'), agentKey: agentId, ownerId: userId, slateId, name })
  await put(gone, 'agentSuggestions', { _id: id('waiting'), agentId, ownerId: userId, slateId, rev: 1, runId: id('run'), folds: [], items: [{ id: 'i1', state: 'waiting', op: { text: 'nobody kept this' } }] })
  await put(gone, 'agentTasks', { _id: id('task'), askedBy: { userId, label: name, tokenId }, status: 'submitted', text: 'Do this', log: [{ at, by: name, kind: 'asked', userId, tokenId }], claim: null, rev: 1 })
  await put(gone, 'agentTasks', { _id: id('ours'), askedBy: { userId, label: name, tokenId }, status: 'working', text: 'Slatebox, do this', log: [{ at, by: name, kind: 'asked', userId, tokenId }], assignedBy: userId, claim: { key: SLATEBOX_AGENT.key, label: SLATEBOX_AGENT.label, until: new Date(Date.now() + 60_000) }, rev: 1 })
  // what our own agent did on that task, under the task's name
  const ours = `agent:slatebox:${id('ours')}`
  const oursId = await secretIdOf(ours, slateId)
  await put(gone, 'slateOperationRuns', { _id: id('ours-run'), userId, tokenId: ours, slateId, slateShareId: slateId, plan: [], revision: 4, createdAt: at, expiresAt: later })
  await put(gone, 'agentSuggestions', { _id: id('ours-waiting'), agentId: oursId, ownerId: userId, slateId, rev: 1, folds: [], items: [{ id: 'i1', state: 'waiting', op: {} }] })
  await put(gone, 'slateEmailInvites', { _id: id('invite'), userId, state: 'pending', key: `${tokenId}:one`, by: { tokenId, name } })
  await put(gone, 'projectReorgs', { _id: id('tidy'), createdBy: userId, tokenId, status: 'proposed', instructions: 'Tidy it' })
  await put(gone, 'courseDrafts', { _id: id('draft'), userId, tokenId, topic: 'A topic', resources: [{ resourceId: id('page') }] })
  await put(gone, 'courseResources', { _id: id('page'), userId, tokenId, text: 'the page it read' })
  await put(gone, 'placeHandoffs', { _id: id('handoff'), userId, by: { tokenId, name } })

  await put(kept, 'agentSuggestions', { _id: id('kept'), agentId, ownerId: userId, slateId, rev: 1, runId: id('run'), folds: [{ item: 'i2' }], items: [{ id: 'i1', state: 'kept', op: { text: 'somebody kept this' } }, { id: 'i2', state: 'waiting', op: { text: 'not this' } }] })
  await put(kept, 'agentTasks', { _id: id('shared'), askedBy: { userId, label: name, tokenId }, status: 'working', text: 'Work of two', log: [{ at, by: name, kind: 'asked', userId, tokenId }, { at, by: 'A teammate', kind: 'note', text: 'mine', userId: 'teammate' }], claim: { key: `token:${tokenId}`, until: new Date(Date.now() + 60_000) }, rev: 1 })
  await put(kept, 'slateEmailInvites', { _id: id('sent'), userId, state: 'sent', key: `${tokenId}:two`, by: { tokenId, name }, sentAt: at })
  await put(kept, 'projectReorgs', { _id: id('applied'), createdBy: userId, tokenId, requestBy: tokenId, requestKey: 'k', fingerprint: 'f', status: 'applied', moves: [1] })
  await put(kept, 'courseDrafts', { _id: id('published'), userId, tokenId, publishedAt: at, itemId: 'item1', resources: [{ resourceId: id('cited') }] })
  await put(kept, 'courseResources', { _id: id('cited'), userId, tokenId, cited: true, text: 'cited by a published course' })
  await put(kept, 'slateEvents', { _id: `${slateId}:${tokenId}`, slateId, revision: 3, at: at.getTime(), actor: { kind: 'agent', userId, tokenId, tokenName: name }, notes: ['n1'] })
  await put(kept, 'recipeInstances', { _id: id('recipe'), userId, repoSync: { viaAgent: tokenId, on: true }, repoSyncConfirm: { subject: tokenId, token: 'x' } })
  const controls = db.collection('agentSlateControls')
  await controls.updateOne({ _id: slateId }, { $set: { [`modes.${agentId}`]: 'direct', [`modeBy.${agentId}`]: userId } }, { upsert: true })
  return { gone, kept, agentId, slateId }
}

/** The person's own work, which no disconnect may touch. */
export async function ownWork(db, { userId, slateId = 'slate1' }) {
  const rows = [
    ['slates', { _id: slateId, userId, shareId: `${slateId}-share`, nodes: [{ id: 'n1', text: 'a note', madeByAgent: 'Some App' }], options: { isUnlisted: true } }],
    ['comments', { _id: `comment-${userId}`, slateId, userId, text: 'a comment' }],
    ['slateAccess', { _id: `share-${userId}`, slateId, owner: userId }],
    ['slatePresentations', { _id: `deck-${userId}`, userId, slateShareId: `${slateId}-share` }],
    ['libraryItems', { _id: `course-${userId}`, kind: 'course', authorId: userId, status: 'published' }],
    ['auditEvents', { _id: `audit-${userId}`, orgId: 'team', actor: { userId, kind: 'agent', name: 'Some App' } }],
  ]
  for (const [name, row] of rows) await db.collection(name).insertOne(row)
  return rows
}

/** Every row that still names a connection anywhere, as `collection/_id` (a row's own name here, `kind-tokenId`, is not one). */
export async function naming(db, names, id) {
  const found = []
  for (const name of names) {
    for (const row of await db.collection(name).find({}).toArray()) {
      const { _id, ...rest } = row
      if (JSON.stringify(rest).replaceAll(`"cited-${id}"`, '').includes(id)) found.push(`${name}/${_id}`)
    }
  }
  return found
}
