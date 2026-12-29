/* eslint-disable no-underscore-dangle */
/* eslint-disable func-names */
import { Meteor } from 'meteor/meteor'
import { Match } from 'meteor/check'
import { canEditSlate, canReadComments, canReadSlate, canReadTalk, findSlate } from './common/slate-access'
// a slate's subscriptions stop when its sharing no longer lets this person read it (link end dates too)
import { followViewer, keepSlateEditing, keepSlateManaged, keepSlateReadable, keepTeamOpen } from './link-protection/live-recheck-meteor'
import { onlyKnown } from './common/known-answer.mjs'
import { askingPerson } from './common/known-read'
import { namedAccess, PERSON_FIELDS } from './sharing/named-access-meteor'
import { slateAccessSelector } from './sharing/access-publication.mjs'
import { teamFieldsFor } from './teams/shown-team.mjs'
import { appliesToCanvas, OPENED_BEFORE, runFields, runsSince } from '../imports/api/common/slate-operation-runs.mjs'
import { readOpening } from './common/opening-note-meteor'
import CONSTANTS from '../imports/api/common/constants'
import { SESSION_USER_FIELDS } from '../imports/api/common/account-kind.mjs'
import {
  Tags,
  Messages,
  Slates,
  Collaboration,
  SlateOperationRuns,
  Organizations,
  Claims,
  Permissions,
  SlateAccess,
  Comments,
  ApprovalRequests,
  IconPacks,
  AIContent,
  Transcripts,
  OrganizationSettings,
} from '../imports/api/common/models'
import { templateCategories } from './bootstrap/template-categories.mjs'
import { iconPacksSelector } from './icon-packs/visible.mjs'
import AuthManager from '../imports/api/common/AuthManager'
import { MEMBER_ROW_FIELDS, inTeam, memberRow } from './teams/invited-rows.mjs'
import { memberSelector } from './teams/memberships.mjs'
import { TEAM_PEOPLE } from '../imports/api/common/team-people.mjs'
import { publicationLimit } from './publication-limits.mjs'
import { publishPeople } from './common/publish-people.mjs'
import { publishShownComments, SAVED_EDIT } from './common/outside-names.mjs'
import { chatReader, commentsReader, followReader } from './common/outside-names-meteor'
import { managesTeam } from './common/team-person'
import { kitRead } from './methods/organization-settings-core.mjs'
import { placeInTeam, publishPeopleByRight, publishSlatePeople, SHOWN_FIELDS, VIEWER_FIELDS } from './common/slate-people.mjs'
import { cleanProjectKey } from '../imports/api/common/project-link-key.mjs'
import { checkCopies } from './learn/check-copy-meteor.js'
import { waitsForNotes } from './learn/waits-for-notes.js'

// Every one answers whoever asks: rows to follow, or this.ready(). A page that is back in a new session shows nothing new
// until each of its subscriptions has answered, so one that returns null alone keeps it as it was for good
// (scripts/meteor-publications.test.mjs asks them all).

// Every .find( here has a limit, finds by _id, or says on its line why it is bounded ("// bounded: <why>"), and
// every selector has an index (server/indexes): scripts/publication-bounds.test.mjs and
// scripts/publication-indexes.test.mjs keep both true.

// Who may see a team's people (canViewUsers), and the watch that ends such a list with that right or the team.
const seesTeamPeople = (userId, orgId) => AuthManager.userHasClaim(userId, [CONSTANTS.claims.canViewUsers._id], undefined, { inTeam: orgId })
// A refusal is watched too (want false): it ends once the right is there, and the page asks again (a role changed as taken
// away and given back would otherwise leave the list empty until a reload).
const keepTeamPeople = (sub, orgId, want = true) => keepTeamOpen(sub, orgId, { name: 'sees its people', right: seesTeamPeople, want })
// agentPresence.forSlate: the agents saving to a slate, for anyone who may read it.
import './presence/publication'
// agentSuggestions.forSlate: what agents suggest on a slate, drawn live as ghosts on every screen.
import './agents/suggestions-publication'
// learn.inFlight: how many courses the person has in flight, for the menu's My courses (2).
import './learn/in-flight'

// opts.slateId: the Share window's slate. Someone who may manage its sharing (sharing/link-owner.js, as slateAccess.get
// asks) gets every open row of that slate too, whoever's id they carry: rows an import or a handover left under another
// owner's id, or a slate in a project they manage, are what the slate's visitors are given, so the window shows them. It
// stops once they may not (keepSlateManaged): the page asks again, and is sent their own rows.
Meteor.publish(CONSTANTS.publications.slateAccess, async function (opts) {
  if (this.userId) {
    // never an ended row, nor one of a team they are out of already (sharing/named-access.mjs)
    const user = await Meteor.users.findOneAsync(this.userId, { fields: PERSON_FIELDS })
    const former = await namedAccess.formerRowIds(user)
    const slateId = typeof opts?.slateId === 'string' ? opts.slateId : null
    const managedSlateId = slateId && await keepSlateManaged(this, slateId) ? slateId : null
    // bounded: this person's own access rows, and the rows of the one slate they manage
    return SlateAccess.find(slateAccessSelector({ userId: this.userId, former, managedSlateId }))
  }
  this.ready()
  return null
})

Meteor.publish(CONSTANTS.publications.tags, function ({ types } = {}) {
  if (this.userId && Array.isArray(types) && types.every(type => typeof type === 'string')) {
    const others = types.filter(type => type !== 'template')
    const kinds = [{ type: { $in: others } }]
    if (types.includes('template')) {
      kinds.push({ type: 'template', title: { $in: templateCategories.map(tag => tag.title) } })
    }
    return Tags.find({ $or: kinds }) // bounded: the seeded tag catalog (bootstrap/all.js)
  }
  this.ready()
  return null
})

// Sends sub what query finds of agent rows on this slate, for as long as its person may read what is said there. The page
// can't ask for a part of its request again as it does for a whole feed: rows that left because no answer came are given
// back here, once there is one and it is a yes (asked again after these waits, the last one from then on).
const ROWS_BACK_MS = [5000, 10000, 20000, 30000]
async function showWhileReadable(sub, slate, query) {
  let over = false
  let timer = null
  sub.onStop(() => { over = true; Meteor.clearTimeout(timer) })
  const show = async () => {
    const sent = new Set()
    const handle = await AIContent.find(query).observeChangesAsync({ // bounded: one agent request's rows (aid) on one slate
      added(id, fields) { sent.add(id); sub.added('aiContent', id, fields) },
      changed(id, fields) { sub.changed('aiContent', id, fields) },
      removed(id) { if (sent.delete(id)) sub.removed('aiContent', id) },
    })
    sub.onStop(() => handle.stop())
    await keepSlateReadable(sub, slate, {
      inPage: true,
      may: canReadComments,
      end() {
        handle.stop()
        for (const id of sent) sub.removed('aiContent', id)
        sent.clear()
        askAgain(0)
      },
    })
  }
  const askAgain = (times) => {
    if (over) return
    timer = Meteor.setTimeout(async () => {
      let may = null // not known
      try {
        may = await onlyKnown(async () => {
          const now = await findSlate({ slateId: slate._id })
          return Boolean(now) && canReadComments(sub.userId, now, { inPage: true })
        })
        if (may && !over) await show()
      } catch { may = null }
      if (may === null) askAgain(times + 1)
    }, ROWS_BACK_MS[Math.min(times, ROWS_BACK_MS.length - 1)])
  }
  await show()
}

Meteor.publish(
  CONSTANTS.publications.aiContent,
  async function (aid, isConversation) {
    if (this.userId && typeof aid === 'string' && aid) {
      // An agent request's rows are its owner's, or the slate's for whoever may read that slate: the aid alone is
      // not a key (edges A3, 2026-12-13; the method side checks the same, openai.js checkConversationTarget).
      const others = await AIContent.find({ aid, userId: { $ne: this.userId } }, { fields: { slateShareId: 1 }, limit: 200 }).fetchAsync()
      const shown = isConversation ? { aid, aiDerived: true } : { aid }
      // other people's rows on a slate leave the page when this person may no longer read it; their own stay
      for (const shareId of new Set(others.map(row => row.slateShareId).filter(id => typeof id === 'string' && id))) {
        const slate = await findSlate({ shareId })
        // (not to someone who still waits for the notes of a quiz on it: learn/check-copy.mjs)
        if (slate && await waitsForNotes(this.userId, slate)) continue
        if (slate && await canReadComments(this.userId, slate, { inPage: true })) await showWhileReadable(this, slate, { ...shown, slateShareId: shareId, userId: { $ne: this.userId } })
      }
      return AIContent.find({ ...shown, userId: this.userId }) // bounded: one agent request's rows (aid)
    }
    this.ready()
    return null
  }
)

/**
 * From which revision a reader's page is sent the saved edits: { revision }, or { error: { behind } } when the page is to
 * open the slate again first (its note does not count any more). behind: it lacks an edit saved since what it has
 * (`since`), so what it shows is read anew.
 */
async function readFrom(call, shareId, slate, since, opts) {
  const now = (await Slates.findOneAsync({ _id: slate._id }, { fields: { revision: 1 } }))?.revision ?? 0
  if (opts?.opening === undefined) return { revision: now }
  const opened = await readOpening(call, slate, { note: opts.opening, page: opts.page })
  const has = Number.isInteger(since?.revision) && since.revision >= 0 ? since.revision : 0
  if (opened !== null && opened <= has) return { revision: opened }
  const missed = await SlateOperationRuns.find({ slateShareId: shareId, revision: { $gt: has, $lte: opened ?? now } },
    { fields: { 'plan.operations.kind': 1, wordsGone: 1 }, sort: { revision: 1 }, limit: 200 }).fetchAsync()
  const behind = missed.length === 200 || missed.some((run) => run.wordsGone || appliesToCanvas(run))
  return opened === null || behind ? { error: { behind } } : { revision: opened }
}

Meteor.publish(
  CONSTANTS.publications.slateOperationRuns,
  async function (shareId, since, opts) {
    if (typeof shareId !== 'string' || !shareId) {
      this.ready()
      return null
    }
    // Every open canvas that may read the slate is sent the agent's saved edits and draws them
    // itself, a visitor with no account too (they used to wait for an account holder's canvas to
    // pass them on through the room). Only an editor is sent the words the person gave the agent.
    // opts.projectKey: a project link's key the page was opened with, at the role the link gives now.
    // opts.opening, opts.page: what slates.open told this page of where it began (common/opening-note.mjs).
    const slate = await findSlate({ shareId })
    const byLink = { projectKey: cleanProjectKey(opts?.projectKey), inPage: true }
    const canEdit = await canEditSlate(this.userId, slate, byLink)
    if (!canEdit && !await canReadSlate(this.userId, slate, { architectureLink: true, ...byLink })) {
      this.ready()
      return null
    }
    // An editor who may only read it from now on is sent no more of the words: this ends, and the page asks again as a reader.
    await keepSlateReadable(this, slate, { architectureLink: true, ...byLink, ...(canEdit && { may: canEditSlate }) })
    // Likewise a reader who may edit from now on: the page asks again, and is sent the words too.
    if (!canEdit) await keepSlateEditing(this, slate, false, byLink)
    // Someone who may only read it follows the slate from where they opened it, whatever they ask for. One of an earlier
    // release does not say where that was: from now on (it loads itself anew for the new release).
    let from = since
    if (!canEdit) {
      from = await readFrom(this, shareId, slate, since, opts)
      if (from.error) { this.error(new Meteor.Error(OPENED_BEFORE, 'The slate is opened again.', from.error)); return undefined }
    }
    // An edit it lacks may be too old to be drawn from its receipt (server/edit-receipts.mjs): the page reads the slate anew.
    if (await SlateOperationRuns.findOneAsync({ ...runsSince(shareId, from), wordsGone: true }, { fields: { _id: 1 } })) {
      this.error(new Meteor.Error(OPENED_BEFORE, 'The slate is opened again.', { behind: true }))
      return undefined
    }
    const runs = SlateOperationRuns.find(runsSince(shareId, from), { fields: runFields(canEdit) }) // bounded: one slate's runs after the revision the canvas loaded
    // Outside the slate's team: what to draw, without the edit's own line (it may name whose agent it came from). An edit
    // is drawn as it arrives, so those sent already are not sent again.
    const names = await followReader(this, slate)
    const name = CONSTANTS.publications.slateOperationRuns
    // (a run may hold its plan twice: common/run-plan.mjs)
    const said = (fields, key) => (fields[key] ? { [key]: { ...fields[key], message: SAVED_EDIT } } : {})
    const shown = (fields) => (names.team() ? fields : { ...fields, ...said(fields, 'plan'), ...said(fields, 'fullPlan') })
    // A quiz: nothing for someone who still waits for its notes, as they have no seat in its live room (learn/check-copy.mjs).
    // Asked at each edit, since they answer, or a board starts to keep notes back, while the slate is open.
    // (one after another, in the order they were saved, and all there were before the page is told that it has them)
    const sent = new Set()
    let last = Promise.resolve()
    const inTurn = (send) => { last = last.then(send).catch((error) => console.error('[slateOperationRuns] an edit was not sent:', error?.message)) }
    const handle = await runs.observeChangesAsync({
      added: (id, fields) => inTurn(async () => {
        if (!canEdit && await waitsForNotes(this.userId, slate)) return
        sent.add(id)
        this.added(name, id, shown(fields))
      }),
      changed: (id, fields) => inTurn(() => { if (sent.has(id)) this.changed(name, id, shown(fields)) }),
      removed: (id) => inTurn(() => { if (sent.delete(id)) this.removed(name, id) }),
    })
    this.onStop(() => handle.stop())
    await last
    this.ready()
    return undefined
  }
)

// Their own packs first, never cut; then other people's visible packs by name, up to 500 in all (icon-packs/visible.mjs).
Meteor.publish(CONSTANTS.publications.iconPacks, async function () {
  if (this.userId) {
    const user = await askingPerson(this.userId)
    // the team's packs are among them
    if (user?.orgId) await keepTeamOpen(this, user.orgId)
    // bounded: iconPacksSelector passes a limit on each read (500 in all)
    const selector = await iconPacksSelector((query, options) => IconPacks.find(query, options).fetchAsync(), { userId: this.userId, orgId: user?.orgId })
    return IconPacks.find(selector, { fields: { icons: 0 }, sort: { name: 1 } }) // bounded: the person's own packs (live, a person's few), then others by _id up to 500 in all
  }
  this.ready()
  return null
})

// The guest flag travels with the signed-in account on every page (a universal publication, sent
// with the login itself), not only with the 'me' subscription: a page whose 'me' had stopped kept
// the account without its flag, and the sign-in page took that guest for a member (owner report
// 2026-12-02; imports/api/common/account-kind.mjs).
Meteor.publish(null, function sessionAccountFlag() {
  if (!this.userId) return this.ready()
  return Meteor.users.find({ _id: this.userId }, { fields: { ...SESSION_USER_FIELDS } })
})

Meteor.publish(CONSTANTS.publications.users.me, function () {
  return Meteor.users.find(
    { _id: this.userId },
    {
      fields: {
        isAnonymous: 1,
        // a new address waiting to be confirmed, and that what is on the account waits for a look
        'pendingEmail.address': 1,
        'pendingEmail.endsAt': 1,
        addressNotice: 1,
        'accountHold.since': 1,
        clientId: 1,
        orgId: 1,
        isOrgOwner: 1,
        createdAt: 1,
        roles: 1,
        // free Slatebox Pro for teachers and staff (Profile › Education): never the school address's hash
        'education.status': 1,
        'education.track': 1,
        'education.domain': 1,
        'education.source': 1,
        'education.verifiedAt': 1,
        'education.expiresAt': 1,
      },
    }
  )
})

Meteor.publish(CONSTANTS.publications.shareableSlate, async function (slateId) {
  const user = await Meteor.userAsync()
  if (user) {
    return Slates.find({ _id: slateId, userId: Meteor.userId() }, { fields: { recentTouches: 0 } })
  }
  this.ready()
  return null
})

// Whether this person may be sent a row of their bell: a comment's words and its slate's name only while they may read that slate's comments, asked
// when the row is sent, not only when it was written. One slate is asked once in a while of ten seconds.
const bellReader = (userId) => {
  const asked = new Map()
  const mayRead = (slateId) => {
    const known = asked.get(slateId)
    if (known && Date.now() - known.at < 10_000) return known.answer
    const answer = findSlate({ slateId }).then((slate) => canReadComments(userId, slate, { inPage: true })).catch((error) => {
      console.error('[messages] publication', error?.message)
      asked.delete(slateId)
      return false
    })
    asked.set(slateId, { at: Date.now(), answer })
    return answer
  }
  return async (row) => !row.commentId || mayRead(row.slateId)
}

// System and AI messages are the subscriber's own; chat is one slate's, and only for a slate the
// subscriber can read. The newest first, up to publicationLimit (opts.limit asks for more).
Meteor.publish(CONSTANTS.publications.messages, async function (opts) {
  if (!this.userId || !Match.test(opts, Match.ObjectIncluding({ types: [String], slateShareId: Match.Maybe(String), limit: Match.Maybe(Match.Integer) }))) return this.ready()
  const msearch = { type: { $in: opts.types } }
  let kind = 'messages.own'
  let follow = null
  if (
    opts.types.includes(CONSTANTS.messageTypes.system) ||
    opts.types.includes(CONSTANTS.messageTypes.ai)
  ) {
    msearch.userId = this.userId
  } else if (opts.types.includes(CONSTANTS.messageTypes.chat)) {
    // Chat is scoped to one canvas; without a slate nothing is published.
    const slate = opts.slateShareId ? await findSlate({ shareId: opts.slateShareId }) : null
    if (!slate || !await canReadTalk(this.userId, slate, { inPage: true })) {
      return this.ready()
    }
    await keepSlateReadable(this, slate, { inPage: true, may: canReadTalk })
    msearch.slateShareId = opts.slateShareId
    kind = 'messages.chat'
    follow = (again) => followReader(this, slate, chatReader, again)
  } else {
    msearch.userId = this.userId
  }
  const cursor = Messages.find(msearch, { sort: { timestamp: -1 }, limit: publicationLimit(kind, opts.limit) })
  return publishShownComments(this, { name: 'messages', cursor, ...(follow ? { follow } : { mayShow: bellReader(this.userId) }) })
})

// Comments of one slate (optionally one note), for whoever may read them (canReadComments: anyone who can read that slate,
// except by a project's link for viewing): the newest first, up to publicationLimit (filter.limit asks for more).
// projectKey: a project link's key the page was opened with.
Meteor.publish(CONSTANTS.publications.comments, async function (filter) {
  if (!Match.test(filter, Match.ObjectIncluding({ slateId: String, nodeId: Match.Maybe(String), limit: Match.Maybe(Match.Integer), projectKey: Match.Maybe(String) }))) return this.ready()
  const slate = await findSlate({ slateId: filter.slateId })
  const byLink = { projectKey: cleanProjectKey(filter.projectKey), inPage: true }
  if (!await canReadComments(this.userId, slate, byLink)) return this.ready()
  await keepSlateReadable(this, slate, { ...byLink, may: canReadComments })
  const query = { slateId: filter.slateId }
  if (filter.nodeId) query.nodeId = filter.nodeId
  // (what a deleted note said is asked for with the list, which tells it to whoever may edit: comments.list)
  const cursor = Comments.find(query, { fields: { noteWords: 0, noteWordsAt: 0 }, sort: { timestamp: -1 }, limit: publicationLimit('comments', filter.limit) })
  // A quiz: no comment on a note this person still waits for (learn/check-copy.mjs), asked as the page opens.
  const boards = await Slates.findOneAsync({ _id: slate._id }, { fields: { creative: 1, boards: 1, projectId: 1 } })
  const held = boards && await checkCopies.hiddenFrom(boards, await Meteor.users.findOneAsync(this.userId ?? '', { fields: { isAnonymous: 1 } }), { canEdit: () => canEditSlate(this.userId, slate, byLink) })
  return publishShownComments(this, { name: 'comments', cursor, follow: (again) => followReader(this, slate, commentsReader, again),
    ...(held && { mayShow: (row) => !held.has(row.nodeId) }) })
})

Meteor.publish(
  CONSTANTS.publications.collaboration,
  async function (_slateIds, _slateInstanceIds, asOfDate) {
    if (!Match.test(_slateIds, [String]) || !Match.test(_slateInstanceIds, [String]) || !Match.test(asOfDate, Number) || _slateIds.length > 20) return this.ready()
    const readable = []
    for (const shareId of _slateIds) {
      // the drawing's live edits: a Living architecture slate anyone with the link opens too
      const slate = await findSlate({ shareId })
      if (!await canReadSlate(this.userId, slate, { architectureLink: true, inPage: true })) continue
      readable.push(shareId)
      await keepSlateReadable(this, slate, { architectureLink: true, inPage: true })
    }
    // the date in the table is GREATER THAN or equal to the last saved date
    return Collaboration.find({ // bounded: at most 20 readable slates, only the edits after the canvas's last save
      $and: [
        { slateId: { $in: readable } },
        { dated: { $gt: asOfDate } },
        { instanceId: { $nin: _slateInstanceIds } },
      ],
    })
  }
)

// A person's own team.
Meteor.publish(CONSTANTS.publications.organizations, async function () {
  const user = await askingPerson(this.userId, VIEWER_FIELDS)
  const fields = teamFieldsFor(user, user?.orgId)
  // (ends, and is asked again, when they are in it another way: a full member after a class, or the reverse)
  if (fields) await keepTeamOpen(this, user.orgId, { name: `in it as ${placeInTeam(user, user.orgId)}`, right: async (userId, orgId) => teamFieldsFor(await askingPerson(userId, VIEWER_FIELDS), orgId) === fields })
  // A team import waiting for confirmation (hidden: true) is shown to no one (server/team-export).
  if (fields) return Organizations.find({ _id: user.orgId, hidden: { $ne: true } }, { fields })
  this.ready()
  return null
})

Meteor.publish(CONSTANTS.publications.orgUsers, async function () {
  const user = await askingPerson(this.userId)
  if (user?.orgId && await seesTeamPeople(user._id, user.orgId)) {
    await keepTeamPeople(this, user.orgId)
    // Teammates' names only, never the rest of their profile (the first-slate answer is a fact in
    // their About you, which only they see). The person's own row is already theirs in full (the
    // default user publication and users.me); naming it here too would let these narrower fields
    // replace their own profile on the client.
    // A teammate may be in other teams too (server/teams): everyone in the team is here, whichever
    // team is their current one, and nothing says which other teams they are in (no orgId, no
    // teams). Who owns the team and who it turned off come with teamPeople, below.
    return publishPeople(this, Meteor.users.find( // bounded: one team's people, names only
      { $and: [inTeam(user.orgId), { _id: { $ne: user._id } }] },
      {
        fields: {
          'profile.firstName': 1,
          'profile.lastName': 1,
          isAnonymous: 1,
          createdAt: 1,
          emails: 1,
        },
      }
    ))
  }
  if (user?.orgId) await keepTeamPeople(this, user.orgId, false)
  this.ready()
  return null
})

// The people of the person's current team as the team sees them (server/teams memberships.mjs
// asMemberOf): { _id, orgId (this team), isOrgOwner, isDisabled, isIn (whether anybody ever got in to
// the account, a yes or no and nothing of how: teams/invited-rows.mjs gotIn) } in the client-only collection
// teamPeople, one row per member, the person's own included; never which other teams they are in.
// For whoever may see the team's people (canViewUsers), as orgUsers.
Meteor.publish(TEAM_PEOPLE, async function teamPeople() {
  const user = await askingPerson(this.userId)
  if (!user?.orgId) return this.ready()
  if (!(await seesTeamPeople(user._id, user.orgId))) {
    await keepTeamPeople(this, user.orgId, false)
    return this.ready()
  }
  const orgId = user.orgId
  await keepTeamPeople(this, orgId)
  const row = (doc) => memberRow(doc, orgId)
  // bounded: one team's people, a few fields each; the row above is all that is sent
  const handle = await Meteor.users.find(inTeam(orgId), { fields: MEMBER_ROW_FIELDS }).observeAsync({
    added: (doc) => this.added(TEAM_PEOPLE, doc._id, row(doc)),
    changed: (doc) => this.changed(TEAM_PEOPLE, doc._id, row(doc)),
    removed: (doc) => this.removed(TEAM_PEOPLE, doc._id),
  })
  this.onStop(() => handle.stop())
  this.ready()
  return undefined
})

// The people offered after "@" in the comments of a public or unlisted team slate, names only: to someone in the
// slate's team who has another team open, the team; to anyone else (no account, a guest, another team's person, a
// student account), only the people the slate itself shows: its owner and who commented (common/slate-people.mjs).
Meteor.publish(CONSTANTS.publications.orgUsersForGuest, async function (opts) {
  if (!Match.test(opts, Match.ObjectIncluding({ slateId: String }))) return this.ready()
  const slate = await findSlate({ slateId: opts.slateId })
  // An unlisted slate behind a link password or end date: only for whoever it is open to.
  if (slate?.orgId && (slate.options?.isPublic || (slate.options?.isUnlisted && await canReadSlate(this.userId, slate)))) {
    await keepSlateReadable(this, slate)
    return publishPeopleByRight(this, {
      orgId: slate.orgId,
      // a page left open follows its person out of the team, or in
      watchViewer: (changed) => followViewer(this, slate, changed),
      team: (part) => publishPeople(part, Meteor.users.find( // bounded: one team's people, names only
        memberSelector(slate.orgId),
        { fields: { 'profile.firstName': 1, 'profile.lastName': 1, isAnonymous: 1 } }
      )),
      others: (part) => publishSlatePeople(part, {
        ownerId: slate.userId,
        // the comments this person is sent (publications.comments)
        comments: Comments.find({ slateId: slate._id }, { fields: { createdByUserId: 1 }, sort: { timestamp: -1 }, limit: publicationLimit('comments') }),
        findUser: (id) => Meteor.users.findOneAsync({ _id: id }, { fields: SHOWN_FIELDS }),
      }),
    })
  }
  this.ready()
  return null
})

Meteor.publish(CONSTANTS.publications.claims, async function () {
  const user = await askingPerson(this.userId, { isMasterUser: 1 })
  if (user) {
    if (user.isMasterUser) {
      return Claims.find({}, { disableOplog: true }) // bounded: the fixed claims catalog
    }
    return Claims.find({ _id: { $ne: 'uberMensch' } }, { disableOplog: true }) // bounded: the fixed claims catalog
  }
  this.ready()
  return null
})

Meteor.publish(CONSTANTS.publications.permissions, async function () {
  const user = await askingPerson(this.userId)
  if (user?.orgId) {
    await keepTeamOpen(this, user.orgId)
    return Permissions.find({ orgId: user.orgId }, { disableOplog: true }) // bounded: one team's grants
  }
  this.ready()
  return null
})

Meteor.publish(
  CONSTANTS.publications.approvalRequests,
  function (type, slateId) {
    if (this.userId && typeof type === 'string' && typeof slateId === 'string') {
      return ApprovalRequests.find({ type, slateId, userId: this.userId }) // bounded: one person's requests on one slate
    }
    this.ready()
    return null
  }
)

// One slate's transcript, the newest lines first, up to publicationLimit (opts.limit asks for more).
Meteor.publish(CONSTANTS.publications.transcripts, async function (opts) {
  const slateShareId = opts?.slateShareId
  const asked = Number.isInteger(opts?.limit) ? opts.limit : undefined
  const slate = this.userId && typeof slateShareId === 'string' ? await findSlate({ shareId: slateShareId }) : null
  if (slate && await canReadTalk(this.userId, slate, { inPage: true })) {
    await keepSlateReadable(this, slate, { inPage: true, may: canReadTalk })
    return Transcripts.find({ slateShareId }, { sort: { timestamp: -1 }, limit: publicationLimit('transcripts', asked) })
  }
  this.ready()
  return null
})

const readsKit = async (userId, orgId, user = null) =>
  kitRead(user ?? await askingPerson(userId, VIEWER_FIELDS), orgId, await managesTeam(userId, orgId))
Meteor.publish('organizationSettings', async function () {
  const user = await askingPerson(this.userId, VIEWER_FIELDS)
  const may = await onlyKnown(() => readsKit(this.userId, user?.orgId, user))
  if (may) {
    // ends, and is asked again, when what they may read of it is another (made an admin, or a full member after a class)
    await keepTeamOpen(this, user.orgId, { name: `reads its look (${may.as})`, right: async (userId, orgId) => (await readsKit(userId, orgId))?.as === may.as })
    return OrganizationSettings.find(may.query, { ...(may.fields && { fields: may.fields }) }) // bounded: one team's settings
  }
  this.ready()
  return null
})
