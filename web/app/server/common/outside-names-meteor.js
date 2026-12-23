// The accounts behind outside-names.mjs: comments as one person may read them (publications.js, the comments actions).
import { Meteor } from 'meteor/meteor'
import { Comments } from '../../imports/api/common/models'
import { createOutsideComments, NAME_FIELDS } from './outside-names.mjs'
import { inSlateTeam, VIEWER_FIELDS } from './slate-people.mjs'

const findUsers = (ids) => Meteor.users.find({ _id: { $in: ids } }, { fields: NAME_FIELDS }).fetchAsync()

/** → shown(rows) for someone outside the slate's team (createOutsideComments). slate: { _id, userId, orgId } */
export const outsideComments = (slate, viewerId = null) => createOutsideComments({
  slate, viewerId, findUsers,
  wroteHere: async (ids) => (await Comments.find({ slateId: slate._id, createdByUserId: { $in: ids } }, { fields: { createdByUserId: 1 } }).fetchAsync()).map((row) => row.createdByUserId),
})

/** → shown(rows) for this reader, or null for someone in the slate's team, who reads the rows as they are. */
export async function commentsReader(slate, readerId) {
  const reader = readerId ? await Meteor.users.findOneAsync({ _id: readerId }, { fields: VIEWER_FIELDS }) : null
  return inSlateTeam(reader, slate) ? null : outsideComments(slate, readerId ?? null)
}
