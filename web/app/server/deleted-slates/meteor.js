// The Meteor side of the record of slates deleted for good (core.mjs): its collection and the
// service on the real store. Every path that deletes a slate for good goes through it before the
// slate's document is removed: the trash's purge (server/trash/meteor.js), removing a teammate
// (methods/team-member-slates.js), deleting a team (methods/organizations.js), deleting an account
// (methods/users.js) and a roster account's delete (roster/meteor.js). A first save (methods/slates.js),
// opening an address (slates.open) and the workshop creators refuse an id or share id it holds.
// Its indexes (the TTL on deletedAt, the share id) are declared in server/indexes/sweeps.mjs.
import { Mongo, MongoInternals } from 'meteor/mongo'
import { Slates } from '../../imports/api/common/models'
import { createDeletedSlates } from './core.mjs'
import { removeSuggestionsOfSlateIds } from '../agents/suggestions-removal'

// One row per slate deleted for good: { _id: the slate's id, shareId, deletedAt }. Ids only.
export const DeletedSlates = new Mongo.Collection('deletedSlates')

const raw = (name) => MongoInternals.defaultRemoteCollectionDriver().mongo.db.collection(name)
export const deletedSlates = createDeletedSlates({ deleted: DeletedSlates.rawCollection(), parts: raw })

/**
 * Deletes for good the slates the selector finds, each recorded first, then everything held by their ids (core.mjs
 * removeForGood), and every agent's suggestions on them.
 */
export async function deleteSlatesForGood(selector) {
  const removed = await deletedSlates.removeForGood(Slates.rawCollection(), selector)
  if (removed.length) await removeSuggestionsOfSlateIds(removed.map((row) => row._id))
  return removed
}
