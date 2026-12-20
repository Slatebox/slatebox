// The Meteor side of the record of slates deleted for good (core.mjs): its collection and the
// service on the real store. Every path that deletes a slate for good goes through it before the
// slate's document is removed: the trash's purge (server/trash/meteor.js), removing a teammate
// (methods/team-member-slates.js), deleting a team (methods/organizations.js), deleting an account
// (methods/users.js) and a roster account's delete (roster/meteor.js). A first save (methods/slates.js),
// opening an address (slates.open) and the workshop creators refuse an id or share id it holds.
// Its indexes (the TTL on deletedAt, the share id) are declared in server/indexes/sweeps.mjs.
import { Mongo } from 'meteor/mongo'
import { Slates } from '../../imports/api/common/models'
import { createDeletedSlates } from './core.mjs'

// One row per slate deleted for good: { _id: the slate's id, shareId, deletedAt }. Ids only.
export const DeletedSlates = new Mongo.Collection('deletedSlates')

export const deletedSlates = createDeletedSlates({ deleted: DeletedSlates.rawCollection() })

/** Deletes for good the slates the selector finds, each recorded first (core.mjs removeForGood). */
export const deleteSlatesForGood = (selector) => deletedSlates.removeForGood(Slates.rawCollection(), selector)
