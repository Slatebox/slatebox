// methods
import { Meteor } from 'meteor/meteor'
import { check } from 'meteor/check'
import CONSTANTS from '../../imports/api/common/constants'
import { Comments, Messages } from '../../imports/api/common/models'
import { canEditSlate, findSlate } from '../common/slate-access'

const method = {}

// Posting, resolving and removing one comment are the registry's comments.* actions
// (server/actions/comments.mjs). This is only the cascade when a comment note is deleted from
// the canvas: whoever may edit the slate removes that note's comments and their notifications.
method[CONSTANTS.methods.comments.removeForDeletedNote] = async function removeForDeletedNote(opts) {
  check(opts, { slateId: String, nodeId: String })
  if (!this.userId || !(await canEditSlate(this.userId, await findSlate({ slateId: opts.slateId }))))
    throw new Meteor.Error(403, 'Only someone who may edit this slate can remove its comments.')
  const removeComments = await Comments.removeAsync({ slateId: opts.slateId, nodeId: opts.nodeId })
  const removeMessages = await Messages.removeAsync({ slateId: opts.slateId, nodeId: opts.nodeId })
  return { removeComments, removeMessages }
}

Meteor.methods(method)
