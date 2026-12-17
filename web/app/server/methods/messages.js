/* eslint-disable no-await-in-loop */
/* eslint-disable no-restricted-syntax */
// methods
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import CONSTANTS from '../../imports/api/common/constants'
import { Audit, Comments, Messages, Slates } from '../../imports/api/common/models'
import { priorityMessageOf } from '../../imports/api/common/priority-messages.mjs'
import { withMembers } from '../teams/memberships.mjs'
import { isInstanceAdmin } from '../permissions'

const method = {}

// After its author edits a comment, the mention messages are made again from the stored comment:
// the recipients are the teammates it names, the text is its text.
method[CONSTANTS.methods.messages.recreateMessagesForComment] = async function recreateMessagesForComment(opts) {
  check(opts, Match.ObjectIncluding({ commentId: String, text: Match.Maybe(String) }))
  const author = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: { orgId: 1, profile: 1, emails: 1 } })
  if (!author) return null
  const comment = await Comments.findOneAsync({ _id: opts.commentId, createdByUserId: author._id })
  if (!comment) return null
  await Messages.removeAsync({ commentId: comment._id })
  const named = Array.isArray(comment.mentionedTeamMembers) ? comment.mentionedTeamMembers.filter((id) => typeof id === 'string') : []
  const recipients = author.orgId && named.length
    ? await Meteor.users.find(withMembers(author.orgId, { _id: { $in: named } }), { fields: { _id: 1 } }).fetchAsync()
    : []
  let userName = author.emails?.[0]?.address ? ` ${author.emails[0].address.split('@')[0]}` : ''
  if (author.profile?.firstName) userName = ` ${author.profile.firstName} ${author.profile.lastName}`
  const slateName = (await Slates.findOneAsync({ _id: comment.slateId }, { fields: { 'options.name': 1 } }))?.options?.name || 'a slate'
  const text = typeof opts.text === 'string' ? opts.text.slice(0, 5000) : comment.text
  const note = `[${slateName}] from ${userName}: ${text}`
  const updates = []
  for (const u of recipients) {
    updates.push(await Messages.insertAsync({
      timestamp: new Date().valueOf(),
      commentId: comment._id,
      userId: u._id,
      text: note,
      read: false,
      priority: 5,
      slateId: comment.slateId,
      nodeId: comment.nodeId,
      type: CONSTANTS.messageTypes.system,
      action: {
        type: CONSTANTS.messageActionTypes.slate,
        toolTip: `Go to the slate to reply to this comment`,
      },
    }))
  }
  return updates
}

// The bell's "Mark all as read": the caller's own unread notifications (system messages, the set
// the bell counts and lists), in one write. → { marked: number }
method[CONSTANTS.methods.messages.markAllRead] = async function markAllRead() {
  if (!this.userId) throw new Meteor.Error('sign-in', 'Sign in to read your notifications.')
  // through the Meteor collection (not the raw one), so the bell's list updates at once
  const marked = await Messages.updateAsync(
    { userId: this.userId, type: CONSTANTS.messageTypes.system, read: false },
    { $set: { read: true } },
    { multi: true },
  )
  return { marked: marked || 0 }
}

// A server administrator sends one person (to: their account id or email address) a priority message: a dialog with
// a title, words and, optionally, a page of the app to open, shown to them once (MessageListener.jsx) and kept in
// their bell. → { messageId }
method[CONSTANTS.methods.messages.sendPriority] = async function sendPriority(opts) {
  check(opts, Match.ObjectIncluding({ to: String, title: String, text: String, url: Match.Maybe(String) }))
  if (!this.userId || !(await isInstanceAdmin(this.userId))) throw new Meteor.Error(403, 'Only a server administrator can send a priority message.')
  const to = opts.to.trim()
  const recipient = to.includes('@')
    ? await Accounts.findUserByEmail(to, { fields: { _id: 1 } })
    : await Meteor.users.findOneAsync({ _id: to }, { fields: { _id: 1 } })
  if (!recipient) throw new Meteor.Error('not-found', 'No account has that id or email address.')
  let doc
  try {
    doc = priorityMessageOf(opts, recipient._id, Date.now(), {
      system: CONSTANTS.messageTypes.system, link: CONSTANTS.messageActionTypes.link, by: this.userId,
    })
  } catch (error) {
    throw new Meteor.Error('invalid', error.message)
  }
  const messageId = await Messages.insertAsync(doc)
  await Audit.insertAsync({ type: 'priority-message', userId: this.userId, to: recipient._id, messageId, title: doc.title, created: Date.now() })
  return { messageId }
}

DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.messages.sendPriority, userId: (userId) => Boolean(userId) }, 30, 60000)

Meteor.methods(method)
