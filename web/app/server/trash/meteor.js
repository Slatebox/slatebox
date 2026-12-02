// The Meteor side of the trash (core.mjs): its collection, the service on the real stores, what
// goes when a slate is deleted for good, and the hourly sweep that deletes slates kept 30 days.
// Delete (deleteOwnedSlate, methods/slates.js) puts a slate here; trash.list, trash.restore,
// trash.purge and trash.purgeAll (actions/slate-trash.mjs) are the Trash page's and an agent's doors.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Mongo, MongoInternals } from 'meteor/mongo'
import {
  AgentTasks,
  Comments,
  Messages,
  Projects,
  SlateAccess,
  SlatePresentations,
  SlateSnapshots,
  Slates,
  Transcripts,
} from '../../imports/api/common/models'
import { slateProjectRoleOf } from '../projects/access-meteor'
import { releaseUploadsOfDocs } from '../upload-removal'
import { removeSuggestionsOfSlateIds } from '../agents/suggestions-removal'
import { SlateLinkSecrets, SlateLinkUnlocks } from '../link-protection/meteor'
import { audit } from '../audit/recorder.mjs'
import { createTrash, purgeSelectors } from './core.mjs'

// One row per deleted slate, with the slate as it was ({ slate }): read by nothing that lists or
// opens slates. The upload sweep reads it, so a picture on a slate in the trash is kept.
export const SlateTrash = new Mongo.Collection('slateTrash')

// The collections purgeSelectors names (core.mjs).
const PURGED = {
  slateLinkSecrets: SlateLinkSecrets,
  slateLinkUnlocks: SlateLinkUnlocks,
  slateAccess: SlateAccess,
  messages: Messages,
  comments: Comments,
  agentTasks: AgentTasks,
  slateSnapshots: SlateSnapshots,
  transcripts: Transcripts,
  slatePresentations: SlatePresentations,
}

const target = (row) => ({ type: 'slate', id: row.shareId || row._id, name: row.name || 'Untitled slate' })

export const trash = createTrash({
  slates: Slates.rawCollection(),
  trash: SlateTrash.rawCollection(),
  withTransaction: (action) =>
    MongoInternals.defaultRemoteCollectionDriver().mongo.client.withSession((session) => session.withTransaction(() => action(session))),
  projectRoleOf: (board, user, { token = false } = {}) => slateProjectRoleOf(board, user, { token }),
  projectExists: async (projectId) => Boolean(await Projects.findOneAsync({ _id: projectId }, { fields: { _id: 1 } })),
  async ownedProjectIds(userId) {
    const drives = await Projects.find({ ownerId: userId, parentId: null }, { fields: { _id: 1 } }).fetchAsync()
    if (!drives.length) return []
    const rows = await Projects.find({ rootId: { $in: drives.map((drive) => drive._id) } }, { fields: { _id: 1 } }).fetchAsync()
    return [...new Set([...drives.map((drive) => drive._id), ...rows.map((row) => row._id)])]
  },
  // An agent's or recipe's task on the slate stops: there is no slate to work on.
  onTrashed: (row) => AgentTasks.removeAsync({ slateId: row._id }),
  onRestored: (row) => audit.record({ action: 'slate.restored', target: target(row), slateId: row.shareId || row._id, ...(row.orgId && { orgId: row.orgId }) }),
  // What Delete used to remove at once, now when the 30 days are over (or the person deletes it for good).
  async onPurge(row, principal) {
    await audit.record({
      action: 'slate.purged',
      target: target(row),
      slateId: row.shareId || row._id,
      ...(row.orgId && { orgId: row.orgId }),
      ...(!principal && { actor: { kind: 'system' } }),
    })
    // the slate's pictures: removed after the grace period when no other slate shows them
    await releaseUploadsOfDocs([row.slate])
    // what agents suggested on it, and what enterprise code kept of it (removal-hooks.mjs)
    await removeSuggestionsOfSlateIds([row._id])
    // its sharing, chat (by the slate's id and by its share id), comments, transcripts and versions
    for (const { collection, selector } of purgeSelectors(row)) await PURGED[collection].removeAsync(selector)
  },
})

/** An account or a team is deleted: every slate of theirs in the trash goes for good, now. */
export async function purgeTrashOf(userId) {
  if (typeof userId !== 'string' || !userId) return 0
  const rows = await trash.ofOwner(userId)
  for (const row of rows) await trash.purgeRow(row)
  return rows.length
}

// Empty the trash (trash.purgeAll) from the Trash page: a few calls a minute per person and per
// connection (a token's calls are counted by the action registry's limiter).
const emptyTrash = (name) => name === 'trash.purgeAll'
DDPRateLimiter.addRule({ type: 'method', name: emptyTrash, userId: (userId) => Boolean(userId) }, 5, 60000)
DDPRateLimiter.addRule({ type: 'method', name: emptyTrash, connectionId: () => true }, 5, 60000)

let sweeping = null
function sweepSoon() {
  if (sweeping) return sweeping
  sweeping = (async () => {
    // a few batches an hour at most; the rest waits for the next hour
    for (let batch = 0; batch < 10 && await trash.sweep(50) === 50; batch += 1);
  })()
    .catch((error) => console.log('[trash] sweep failed; it runs again within the hour', { name: error?.name })) // eslint-disable-line no-console
    .finally(() => { sweeping = null })
  return sweeping
}

Meteor.startup(async () => {
  await SlateTrash.rawCollection().createIndex({ userId: 1, trashedAt: -1 })
  await SlateTrash.rawCollection().createIndex({ projectId: 1 })
  await SlateTrash.rawCollection().createIndex({ purgeAt: 1 })
  await SlateTrash.rawCollection().createIndex({ shareId: 1 })
  // an address opened by a slate's url name finds it in the trash (trash.lookup)
  await SlateTrash.rawCollection().createIndex({ 'slate.options.url_name': 1 }, { sparse: true })
  Meteor.setTimeout(sweepSoon, 5 * 60 * 1000)
  Meteor.setInterval(sweepSoon, 60 * 60 * 1000)
})
