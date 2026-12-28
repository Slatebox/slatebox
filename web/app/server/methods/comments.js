// methods
import { Meteor } from 'meteor/meteor'
import { check, Match } from 'meteor/check'
import CONSTANTS from '../../imports/api/common/constants'
import { Comments, Messages } from '../../imports/api/common/models'
import { cleanProjectKey } from '../../imports/api/common/project-link-key.mjs'
import { canCommentSlate, canEditSlate, canReadSlate, findSlate } from '../common/slate-access'
import { mayRemoveOthersComments } from '../common/comment-removal'

const method = {}
// as long as comments.add takes (server/actions/comments.mjs)
const COMMENT_LENGTH = 4000

// Posting, resolving and removing one comment are the registry's comments.* actions
// (server/actions/comments.mjs). projectKey: the project link's key the page was opened with, checked
// at each call like theirs; without one, the link they came by before counts (projects/arrivals.mjs).

// The drawer's save of the writer's own comment: its words, and whom it names. Their right to comment is asked again.
method[CONSTANTS.methods.comments.saveOwn] = async function saveOwn(opts) {
  check(opts, { commentId: String, text: Match.Maybe(String), mentionedTeamMembers: Match.Maybe([String]), projectKey: Match.Maybe(String) })
  const comment = this.userId && await Comments.findOneAsync({ _id: opts.commentId, createdByUserId: this.userId })
  if (!comment || !await canCommentSlate(this.userId, await findSlate({ slateId: comment.slateId }), { projectKey: cleanProjectKey(opts.projectKey), inPage: true }))
    throw new Meteor.Error(403, 'You can no longer comment on this slate, so the comment was not changed.')
  const text = opts.text?.trim()
  if (opts.text !== undefined && opts.text !== null && !text) throw new Meteor.Error(400, 'Write the comment.')
  if (text?.length > COMMENT_LENGTH) throw new Meteor.Error(400, `A comment holds up to ${COMMENT_LENGTH} characters.`)
  return Comments.updateAsync({ _id: comment._id }, { $set: {
    ...(text && { text, resolved: false }),
    mentionedTeamMembers: [...new Set(opts.mentionedTeamMembers ?? [])].slice(0, 50),
  } })
}

// Whether the drawer shows Delete on other people's comments: the caller's own right on this slate, now (comments.remove
// asks again). A slate they cannot open answers as one where they have none.
method['comments.mayRemoveOthers'] = async function mayRemoveOthers(opts) {
  check(opts, { slateId: String, projectKey: Match.Maybe(String) })
  const slate = this.userId ? await findSlate({ slateId: opts.slateId }) : null
  return Boolean(slate) && await canReadSlate(this.userId, slate, { projectKey: cleanProjectKey(opts.projectKey), inPage: true }) && mayRemoveOthersComments(this.userId, slate)
}

// The cascade when a comment note is deleted from the canvas: whoever may edit the slate removes
// that note's comments and their notifications.
method[CONSTANTS.methods.comments.removeForDeletedNote] = async function removeForDeletedNote(opts) {
  check(opts, { slateId: String, nodeId: String, projectKey: Match.Maybe(String) })
  if (!this.userId || !await canEditSlate(this.userId, await findSlate({ slateId: opts.slateId }), { projectKey: cleanProjectKey(opts.projectKey), inPage: true }))
    throw new Meteor.Error(403, 'Only someone who may edit this slate can remove its comments.')
  const removeComments = await Comments.removeAsync({ slateId: opts.slateId, nodeId: opts.nodeId })
  const removeMessages = await Messages.removeAsync({ slateId: opts.slateId, nodeId: opts.nodeId })
  return { removeComments, removeMessages }
}

Meteor.methods(method)
