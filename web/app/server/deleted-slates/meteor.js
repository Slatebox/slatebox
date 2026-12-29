// The Meteor side of the record of slates deleted for good (core.mjs): its collection and the
// service on the real store. Every path that deletes a slate for good goes through it before the
// slate's document is removed: the trash's purge (server/trash/meteor.js), removing a teammate
// (methods/team-member-slates.js), deleting a team (methods/organizations.js), deleting an account
// (methods/users.js) and a roster account's delete (roster/meteor.js). A first save (methods/slates.js),
// opening an address (slates.open) and the workshop creators refuse an id or share id it holds.
// Its indexes (the TTL on deletedAt, the share id) are declared in server/indexes/sweeps.mjs.
import { Mongo, MongoInternals } from 'meteor/mongo'
import { Slates } from '../../imports/api/common/models'
import { openedRows } from '../slates-opened/store'
import { removePresentationsMadeFrom } from '../methods/presentation-removal'
import { createDeletedSlates } from './core.mjs'
import { removeSuggestionsOfSlateIds } from '../agents/suggestions-removal'

// One row per slate deleted for good: { _id: the slate's id, shareId, deletedAt, projectId }. Ids only.
export const DeletedSlates = new Mongo.Collection('deletedSlates')

const raw = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
// (what is remembered of a slate a new-slate page made goes with it: server/slates-opened)
export const deletedSlates = createDeletedSlates({ deleted: DeletedSlates.rawCollection(), parts: raw, users: raw('users'), onRecorded: (rows) => openedRows.forgetSlates(rows), removePresentations: removePresentationsMadeFrom })

/**
 * A slate that was deleted, as far as whom it was open to: { projectId, userId } in the trash, { projectId } deleted for good,
 * or null when that is not known.
 */
export async function deletedSlate(shareId) {
  const kept = await raw('slateTrash').findOne({ shareId }, { projection: { _id: 1, projectId: 1, userId: 1 } })
  if (kept) return kept
  const gone = await DeletedSlates.rawCollection().findOne({ shareId }, { projection: { _id: 1, projectId: 1 } })
  return gone?.projectId ? gone : null
}

/**
 * Deletes for good the slates the selector finds, each recorded first, then everything held by their ids (core.mjs
 * removeForGood), and every agent's suggestions on them.
 */
export async function deleteSlatesForGood(selector) {
  const removed = await deletedSlates.removeForGood(Slates.rawCollection(), selector)
  if (removed.length) await removeSuggestionsOfSlateIds(removed.map((row) => row._id))
  return removed
}
