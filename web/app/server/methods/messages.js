/* eslint-disable no-await-in-loop */
/* eslint-disable no-restricted-syntax */
// methods
import { Meteor } from 'meteor/meteor'
import { Accounts } from 'meteor/accounts-base'
import { check, Match } from 'meteor/check'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Random } from 'meteor/random'
import AuthManager from '../../imports/api/common/AuthManager'
import CONSTANTS from '../../imports/api/common/constants'
import { Audit, Comments, Messages, Organizations } from '../../imports/api/common/models'
import { priorityMessageOf } from '../../imports/api/common/priority-messages.mjs'
import { audienceLabel, audienceOf, sentRow } from '../../imports/api/common/priority-messages-admin.mjs'
import { withMembers } from '../teams/memberships.mjs'
import { mentionRecipients } from './mention-recipients.mjs'
import { apartFrom } from '../blocks/meteor'
import { inSlateTeam, outsidersView, seesTeamList, SHOWN_FIELDS, VIEWER_FIELDS } from '../common/slate-people.mjs'
import { mentionWords } from '../common/outside-names.mjs'
import { outsideComments } from '../common/outside-names-meteor'
import { isStudentAccount } from '../../imports/api/common/classroom.mjs'
import { isInstanceAdmin } from '../permissions'
import { cleanProjectKey } from '../../imports/api/common/project-link-key.mjs'
import { canCommentSlate, canReadComments, findSlate } from '../common/slate-access'
import { shownName } from '../../imports/api/common/person-name.mjs'

const method = {}
// How many recipients are written to the database at once; how many sends the sent list shows.
const SEND_BATCH = 500
const SENT_LIST_MAX = 50
// How many people the drawer's "@" list asks about at once.
const MENTIONS_ASKED = 20

// Whom this author's mention of `named` tells on this slate, and whom of the people they were offered after "@" it does not:
// the slate's name and the comment's words go only to someone who may read the slate's comments now, a teammate too.
// → { told, missed }. missed holds only people this author was offered; any other id gets the same answer whether or not
// there is such a person.
async function mentionsOf(author, slate, named) {
  const membersOf = async (orgId, ids) => (await Meteor.users.find(withMembers(orgId, { _id: { $in: ids } }), { fields: { _id: 1 } }).fetchAsync()).map((u) => u._id)
  const commentersOf = async (ids) => {
    const wrote = (await Comments.find({ slateId: slate._id, createdByUserId: { $in: ids } }, { fields: { createdByUserId: 1 } }).fetchAsync()).map((c) => c.createdByUserId)
    // a guest is offered to nobody and has no bell to read
    return wrote.length ? (await Meteor.users.find({ _id: { $in: [...new Set(wrote)] }, isAnonymous: { $ne: true } }, { fields: { _id: 1 } }).fetchAsync()).map((u) => u._id) : []
  }
  const among = (ids, teams) => mentionRecipients({ authorId: author._id, teams, named: ids, slate, membersOf, apartFrom, commentersOf })
  const recipients = await among(named, isStudentAccount(author) ? [] : [author.orgId, ...(seesTeamList(author, slate.orgId) ? [slate.orgId] : [])])
  const reads = await Promise.all(recipients.map((id) => canReadComments(id, slate, { inPage: true })))
  const told = recipients.filter((_, i) => reads[i])
  const kept = recipients.filter((_, i) => !reads[i])
  if (!kept.length) return { told, missed: [] }
  // offered: the list of a team they may see, or as one of the slate's own people, by name (slate-people.mjs)
  const lists = []
  if (seesTeamList(author, author.orgId) && await AuthManager.userHasClaim(author._id, [CONSTANTS.claims.canViewUsers._id], undefined, { inTeam: author.orgId ?? null })) lists.push(author.orgId)
  if (slate.orgId !== author.orgId && seesTeamList(author, slate.orgId)) lists.push(slate.orgId)
  const offered = new Set((await Promise.all(lists.map((orgId) => membersOf(orgId, kept)))).flat())
  const here = await among(kept.filter((id) => !offered.has(id)), [])
  if (here.length) for (const one of await Meteor.users.find({ _id: { $in: here } }, { fields: SHOWN_FIELDS }).fetchAsync()) if (outsidersView(one)) offered.add(one._id)
  return { told, missed: kept.filter((id) => offered.has(id)) }
}

const AUTHOR_FIELDS = { ...VIEWER_FIELDS, profile: 1, emails: 1 }

// The drawer's "@" list, before anyone is picked: which of these people cannot read this slate's comments, so a mention would
// not tell them. Only someone who may comment there asks, and only about people they were offered. → { cannot: [ids] }
method[CONSTANTS.methods.messages.mentionAccess] = async function mentionAccess(opts) {
  check(opts, { slateId: String, ids: Match.Where((ids) => Match.test(ids, [String]) && ids.length <= MENTIONS_ASKED), projectKey: Match.Maybe(String) })
  const author = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: AUTHOR_FIELDS })
  const slate = author && await findSlate({ slateId: opts.slateId })
  if (!slate || !await canCommentSlate(author._id, slate, { projectKey: cleanProjectKey(opts.projectKey), inPage: true })) return { cannot: [] }
  return { cannot: (await mentionsOf(author, slate, opts.ids)).missed }
}

// After its author posts or edits a comment, the mention messages are made again from the stored comment, while they may
// comment on the slate (mentionsOf). → { missed: [ids] }: the people they were offered who were not told, for the page to say
// so; who else was told, or whether an id is anyone at all, is never in the answer.
method[CONSTANTS.methods.messages.recreateMessagesForComment] = async function recreateMessagesForComment(opts) {
  check(opts, Match.ObjectIncluding({ commentId: String, text: Match.Maybe(String), projectKey: Match.Maybe(String) }))
  const author = this.userId && await Meteor.users.findOneAsync(this.userId, { fields: AUTHOR_FIELDS })
  if (!author) return null
  const comment = await Comments.findOneAsync({ _id: opts.commentId, createdByUserId: author._id })
  const slate = comment && await findSlate({ slateId: comment.slateId })
  if (!slate || !await canCommentSlate(author._id, slate, { projectKey: cleanProjectKey(opts.projectKey), inPage: true })) return null
  await Messages.removeAsync({ commentId: comment._id })
  const { told, missed } = await mentionsOf(author, slate, comment.mentionedTeamMembers)
  const userName = shownName(author) || author.emails?.[0]?.address?.split('@')[0] || 'Someone'
  const slateName = slate.options?.name || 'a slate'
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
  return { missed }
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

DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.messages.mentionAccess, userId: (userId) => Boolean(userId) }, 60, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.messages.sendPriority, userId: (userId) => Boolean(userId) }, 30, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.messages.priority.send, userId: (userId) => Boolean(userId) }, 10, 60000)
DDPRateLimiter.addRule({ type: 'method', name: CONSTANTS.methods.messages.priority.sent, userId: (userId) => Boolean(userId) }, 30, 60000)

Meteor.methods(method)
