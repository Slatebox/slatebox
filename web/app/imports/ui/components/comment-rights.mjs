// Which of a comment's buttons the drawer shows: those the server would accept (server/actions/comments.mjs comments.remove,
// server/methods/comments.js saveOwn), for this slate and not for the person's own team.
//   remove  its author, while they may open the slate; the Slatebox agent's reply, by anyone who may edit the slate;
//           anyone's, by someone who holds "Remove comments" in the slate's team (the server says so: comments.mayRemoveOthers)
//   edit    its author, while they may comment
import { removalWords } from '../../api/common/comment-removal-words.mjs'

/** Whether this person may remove the comment. canEdit: they may edit the slate it is on; others: the server's answer. */
export function mayRemoveComment(comment, { userId, canEdit = false, others = false } = {}) {
  if (!comment || !userId) return false
  if (comment.createdByUserId === userId || others === true) return true
  return canEdit === true && comment.fromAgent === true && comment.createdByUserId === 'slatebox-agent'
}

/** What is asked before another person's comment goes, or null for one's own and the agent's reply, which go at once. */
export function removalQuestion(comment, { userId } = {}) {
  if (!comment || comment.createdByUserId === userId || comment.fromAgent === true) return null
  return removalWords(comment.createdByUserName)
}

/** Whether this person may change the comment's words. mayWrite: they may comment here, with an account. */
export const mayEditComment = (comment, { userId, mayWrite = false } = {}) =>
  Boolean(mayWrite && userId && comment?.createdByUserId === userId)
