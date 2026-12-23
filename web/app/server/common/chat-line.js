// A line a browser posts in a slate's chat (permissions.js Messages.allow): the writer's own, or the one that says an
// agent request could not start, on a slate they may comment on. Its author is set here from the account that sent it: the
// name in what the browser sends is never kept.
import { Meteor } from 'meteor/meteor'
import { shortName } from '../../imports/api/common/short-name.mjs'
import { canCommentSlate, findSlate } from './slate-access'

const AGENT = 'Slatebox AI'

/** → whether it may be stored. The validator is given the row that is then stored (allow-deny), so its author is set on it. */
export async function acceptChatLine(userId, doc) {
  if (doc.userId !== userId && doc.userId !== 'ai') return false
  if (!await canCommentSlate(userId, await findSlate({ shareId: doc.slateShareId }), { inPage: true })) return false
  doc.author = doc.userId === 'ai' ? AGENT // eslint-disable-line no-param-reassign
    : shortName(await Meteor.users.findOneAsync(userId, { fields: { isAnonymous: 1, profile: 1, emails: 1 } }))
  return true
}
