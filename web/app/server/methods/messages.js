/* eslint-disable no-await-in-loop */
/* eslint-disable no-restricted-syntax */
// methods
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Random } from 'meteor/random'
import CONSTANTS from '../../imports/api/common/constants'
import { Audit, Comments, Messages, Organizations, Slates } from '../../imports/api/common/models'
import { priorityMessageOf } from '../../imports/api/common/priority-messages.mjs'
import { audienceLabel, audienceOf, sentRow } from '../../imports/api/common/priority-messages-admin.mjs'
import { withMembers } from '../teams/memberships.mjs'
import { mentionRecipients } from './mention-recipients.mjs'
import { inSlateTeam, seesTeamList, VIEWER_FIELDS } from '../common/slate-people.mjs'
import { mentionWords } from '../common/outside-names.mjs'
import { outsideComments } from '../common/outside-names-meteor'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { isInstanceAdmin } from '../permissions'
import { cleanProjectKey } from '../../imports/api/common/project-link-key.mjs'
import { canCommentSlate, canReadSlate, findSlate } from '../common/slate-access'
import { shownName } from '../../imports/api/common/person-name.mjs'

const method = {}
// How many recipients are written to the database at once; how many sends the sent list shows.
const SEND_BATCH = 500
const SENT_LIST_MAX = 50

// After its author posts or edits a comment, the mention messages are made again from the stored comment:
// while they may comment on the slate, the recipients are the people it names whom its author may name (mention-recipients.mjs), the
// text is its text. Answers true, whoever was told and however many: the answer is never a way to ask who is in a team.
method[CONSTANTS.methods.messages.recreateMessagesForComment] = async function recreateMessagesForComment(opts) {
  check(opts, Match.ObjectIncluding({ commentId: String, text: Match.Maybe(String), projectKey: Match.Maybe(String) }))
  const author = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: { ...VIEWER_FIELDS, profile: 1, emails: 1 } })
  if (!author) return null
  const comment = await Comments.findOneAsync({ _id: opts.commentId, createdByUserId: author._id })
  const placed = comment && await findSlate({ slateId: comment.slateId })
  const ownRight = Boolean(placed) && await canCommentSlate(author._id, placed)
  if (!ownRight && !(placed && await canCommentSlate(author._id, placed, { projectKey: cleanProjectKey(opts.projectKey) }))) return null
  await Messages.removeAsync({ commentId: comment._id })
  const slate = await Slates.findOneAsync({ _id: comment.slateId }, { fields: { 'options.name': 1, orgId: 1, userId: 1 } })
  const recipients = await mentionRecipients({
    authorId: author._id,
    teams: isStudentAccount(author) ? [] : [author.orgId, ...(seesTeamList(author, slate?.orgId) ? [slate.orgId] : [])],
    named: comment.mentionedTeamMembers,
    slate,
    membersOf: async (orgId, ids) => (await Meteor.users.find(withMembers(orgId, { _id: { $in: ids } }), { fields: { _id: 1 } }).fetchAsync()).map((u) => u._id),
    commentersOf: async (ids) => {
      const wrote = (await Comments.find({ slateId: comment.slateId, createdByUserId: { $in: ids } }, { fields: { createdByUserId: 1 } }).fetchAsync()).map((c) => c.createdByUserId)
      // a guest is offered to nobody and has no bell to read; someone the slate is no longer shared with reads none of it
      const people = wrote.length ? await Meteor.users.find({ _id: { $in: [...new Set(wrote)] }, isAnonymous: { $ne: true } }, { fields: { _id: 1 } }).fetchAsync() : []
      const told = []
      for (const { _id } of people) if (await canReadSlate(_id, placed)) told.push(_id)
      return told
    },
  })
  // Someone who comments by a project's link alone tells only people who can open the slate themselves: the message holds
  // the slate's name and the comment's words, and never the link.
  const told = []
  for (const userId of recipients) if (ownRight || await canReadSlate(userId, placed)) told.push(userId)
  const userName = shownName(author) || author.emails?.[0]?.address?.split('@')[0] || 'Someone'
  const slateName = slate?.options?.name || 'a slate'
  const text = typeof opts.text === 'string' ? opts.text.slice(0, 5000) : comment.text
  const note = `[${slateName}] from ${userName}: ${text}`
  // to someone outside the slate's team, with the names they see there (common/outside-names.mjs)
  const people = told.length ? await Meteor.users.find({ _id: { $in: told } }, { fields: VIEWER_FIELDS }).fetchAsync() : []
  const inside = new Set(people.filter((one) => inSlateTeam(one, slate) || seesTeamList(one, author.orgId)).map((one) => one._id))
  let outsideNote = null
  const noteFor = async (userId) => {
    if (inside.has(userId)) return note
    if (outsideNote === null) {
      const [seen] = await outsideComments(slate)([comment])
      outsideNote = `[${slateName}] from ${seen.createdByUserName}: ${mentionWords(seen.text).slice(0, 5000)}`
    }
    return outsideNote
  }
  for (const userId of told) {
    await Messages.insertAsync({
      timestamp: new Date().valueOf(),
      commentId: comment._id,
      userId,
      text: await noteFor(userId),
      read: false,
      priority: 5,
      slateId: comment.slateId,
      nodeId: comment.nodeId,
      type: CONSTANTS.messageTypes.system,
      action: {
        type: CONSTANTS.messageActionTypes.slate,
        toolTip: `Go to the slate to reply to this comment`,
      },
    })
  }
  return true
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

// Who an audience is (priority-messages.mjs audienceOf): { label, selector } for Meteor.users, or a Meteor.Error.
// Guests (no account) and turned-off accounts never get one.
const REAL = { isAnonymous: { $ne: true }, isDisabled: { $ne: true } }
async function resolveAudience(input) {
  let audience
  try {
    audience = audienceOf(input)
  } catch (error) {
    throw new Meteor.Error('invalid', error.message)
  }
  if (audience.kind === 'everyone') return { audience, label: audienceLabel(audience), selector: REAL }
  if (audience.kind === 'team') {
    const team = await Organizations.findOneAsync({ _id: audience.id }, { fields: { _id: 1, name: 1 } })
    if (!team) throw new Meteor.Error('not-found', 'No team has that id.')
    return { audience, label: audienceLabel(audience, team.name), selector: withMembers(team._id, REAL) }
  }
  const person = audience.id.includes('@')
    ? await Accounts.findUserByEmail(audience.id, { fields: { _id: 1 } })
    : await Meteor.users.findOneAsync({ _id: audience.id }, { fields: { _id: 1 } })
  if (!person) throw new Meteor.Error('not-found', 'No account has that id or email address.')
  return { audience: { kind: 'person', id: person._id }, label: audienceLabel(audience, audience.id), selector: { _id: person._id }, personId: person._id }
}

const requireAdmin = async (userId) => {
  if (!userId || !(await isInstanceAdmin(userId))) throw new Meteor.Error(403, 'Only a server administrator can send a priority message.')
}

// The one audit row of a send (the sent list reads it).
async function auditSend(adminId, resolved, template, { sendId, sent, messageId = null, stopped = false }) {
  await Audit.insertAsync({
    type: 'priority-message',
    userId: adminId,
    sendId,
    audience: resolved.audience,
    label: resolved.label,
    recipients: sent,
    title: template.title,
    ...(template.action && { url: template.action.url }),
    ...(resolved.personId && { to: resolved.personId, messageId }),
    ...(stopped && { stopped: true }),
    created: Date.now(),
  })
}

// Writes the message to every recipient (one sendId) and one audit row. → { sendId, sent, messageId? }
async function deliver(adminId, resolved, input) {
  let template
  try {
    template = priorityMessageOf(input, null, Date.now(), {
      system: CONSTANTS.messageTypes.system, link: CONSTANTS.messageActionTypes.link, by: adminId,
    })
  } catch (error) {
    throw new Meteor.Error('invalid', error.message)
  }
  const sendId = Random.id()
  let sent = 0
  let messageId = null
  if (resolved.personId) {
    messageId = await Messages.insertAsync({ ...template, userId: resolved.personId, sendId })
    sent = 1
  } else {
    // a send to many: written in batches, straight to the collection (the bell and the dialog still see them live)
    const raw = Messages.rawCollection()
    let batch = []
    const flush = async () => {
      if (!batch.length) return
      await raw.insertMany(batch, { ordered: false })
      sent += batch.length
      batch = []
    }
    // page through the audience by _id, so a large one is never held in memory at once
    let after = null
    try {
      for (;;) {
        const page = await Meteor.users.find(
          after === null ? resolved.selector : { $and: [resolved.selector, { _id: { $gt: after } }] },
          { fields: { _id: 1 }, sort: { _id: 1 }, limit: SEND_BATCH },
        ).fetchAsync()
        if (!page.length) break
        batch = page.map((user) => ({ ...template, _id: Random.id(), userId: user._id, sendId }))
        await flush()
        after = page[page.length - 1]._id
        if (page.length < SEND_BATCH) break
      }
    } catch (error) {
      // a send that stopped partway is still audited: the people it reached are in the sent list, marked stopped
      if (sent) await auditSend(adminId, resolved, template, { sendId, sent, stopped: true })
      throw error
    }
  }
  if (!sent) throw new Meteor.Error('nobody', 'Nobody is in that audience.')
  await auditSend(adminId, resolved, template, { sendId, sent, messageId })
  return { sendId, sent, ...(messageId && { messageId }) }
}

// A server administrator sends one person (to: their account id or email address) a priority message: a dialog with
// a title, words and, optionally, a page of the app to open, shown to them once (MessageListener.jsx) and kept in
// their bell. → { messageId }
method[CONSTANTS.methods.messages.sendPriority] = async function sendPriority(opts) {
  check(opts, Match.ObjectIncluding({ to: String, title: String, text: String, url: Match.Maybe(String) }))
  await requireAdmin(this.userId)
  const resolved = await resolveAudience({ kind: 'person', id: opts.to })
  const { messageId } = await deliver(this.userId, resolved, opts)
  return { messageId }
}

// Admin › Messages: send a priority message to everyone, a team, or one person. Without confirm it sends nothing and
// answers who would get it ({ label, count }), for the confirm step; with confirm: true it sends.
// → { label, count } | { sendId, sent, label }
method[CONSTANTS.methods.messages.priority.send] = async function sendPriorityTo(opts) {
  check(opts, Match.ObjectIncluding({
    audience: Match.ObjectIncluding({ kind: String, id: Match.Maybe(String) }),
    title: String,
    text: String,
    url: Match.Maybe(String),
    confirm: Match.Maybe(Boolean),
  }))
  await requireAdmin(this.userId)
  // the words are checked before anything is counted or sent
  try {
    priorityMessageOf(opts, null, Date.now())
  } catch (error) {
    throw new Meteor.Error('invalid', error.message)
  }
  const resolved = await resolveAudience(opts.audience)
  if (opts.confirm !== true) {
    const count = await Meteor.users.find(resolved.selector).countAsync()
    return { label: resolved.label, count }
  }
  const { sendId, sent } = await deliver(this.userId, resolved, opts)
  return { sendId, sent, label: resolved.label }
}

// Admin › Messages' sent list: the latest sends, newest first, each with how many recipients have read it.
method[CONSTANTS.methods.messages.priority.sent] = async function sentPriority() {
  await requireAdmin(this.userId)
  const audits = await Audit.find({ type: 'priority-message' }, { sort: { created: -1 }, limit: SENT_LIST_MAX }).fetchAsync()
  const rows = []
  for (const audit of audits) {
    const which = audit.sendId ? { sendId: audit.sendId } : { _id: audit.messageId }
    const read = audit.sendId || audit.messageId ? await Messages.countDocuments({ ...which, read: true }) : 0
    rows.push(sentRow(audit, { read }))
  }
  return rows
}

DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.messages.sendPriority, userId: (userId) => Boolean(userId) }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.messages.priority.send, userId: (userId) => Boolean(userId) }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.messages.priority.sent, userId: (userId) => Boolean(userId) }, 30, 60000)

Meteor.methods(method)
